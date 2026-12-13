import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const USERS = {
  ownerA: '11111111-1111-4111-8111-111111111101',
  managerA: '11111111-1111-4111-8111-111111111102',
  waiterA: '11111111-1111-4111-8111-111111111103',
  kitchenA: '11111111-1111-4111-8111-111111111104',
  ownerB: '22222222-2222-4222-8222-222222222201',
  waiterB: '22222222-2222-4222-8222-222222222202',
  outsider: '33333333-3333-4333-8333-333333333301',
  platformAdmin: '99999999-9999-4999-8999-999999999901',
};

async function createTestDatabase() {
  const db = new PGlite({ extensions: { pgcrypto } });

  // Provision Supabase baseline schemas, roles, publication, and auth.users stub
  await db.exec(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        CREATE ROLE anon NOLOGIN;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        CREATE ROLE authenticated NOLOGIN;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        CREATE ROLE service_role NOLOGIN;
      END IF;
    END $$;

    CREATE PUBLICATION supabase_realtime;

    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE auth.users (
      id uuid PRIMARY KEY,
      email text NOT NULL UNIQUE,
      email_confirmed_at timestamptz DEFAULT now(),
      raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE OR REPLACE FUNCTION auth.uid()
    RETURNS uuid
    LANGUAGE sql
    STABLE
    AS $$
      SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;

    CREATE OR REPLACE FUNCTION auth.role()
    RETURNS text
    LANGUAGE sql
    STABLE
    AS $$
      SELECT COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), current_user::text);
    $$;

    GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
    GRANT EXECUTE ON FUNCTION auth.role() TO anon, authenticated, service_role;
  `);

  const migrationFiles = [
    '202612050001_core_schema.sql',
    '202612050002_rls_and_security.sql',
    '202612050003_rpcs_and_realtime.sql',
    '202612060004_phase2_business_and_payments.sql',
    '202612060005_phase2_rpcs_storage_and_analytics.sql',
    '202612060006_subscription_entitlements_addons_schema.sql',
    '202612060007_subscription_enforcement_and_lifecycle_rpcs.sql',
    '202612070008_platform_owner_panel_and_security.sql',
  ];

  for (const file of migrationFiles) {
    const sql = await fs.readFile(path.join(ROOT_DIR, 'supabase', 'migrations', file), 'utf8');
    await db.exec(sql);
  }

  return db;
}

async function asAnon(db, fn) {
  return db.transaction(async (tx) => {
    await tx.exec(`
      SET LOCAL ROLE anon;
      SELECT set_config('request.jwt.claim.sub', '', true);
      SELECT set_config('request.jwt.claim.role', 'anon', true);
    `);
    return fn(tx);
  });
}

async function asUser(db, userId, fn) {
  return db.transaction(async (tx) => {
    await tx.exec(`
      SET LOCAL ROLE authenticated;
      SELECT set_config('request.jwt.claim.sub', '${userId}', true);
      SELECT set_config('request.jwt.claim.role', 'authenticated', true);
    `);
    return fn(tx);
  });
}

test('SCANZA Supabase SQL migrations: security, isolation, concurrency & lifecycle suite', async (t) => {
  const db = await createTestDatabase();

  const ctx = {};

  await t.test('1. Seed auth users, two tenants (A & B), staff roles, menu items & customizations', async () => {
    const userInserts = [
      [USERS.ownerA, 'owner.a@scanza.test', 'Owner Alpha'],
      [USERS.managerA, 'manager.a@scanza.test', 'Manager Alpha'],
      [USERS.waiterA, 'waiter.a@scanza.test', 'Waiter Alpha'],
      [USERS.kitchenA, 'kitchen.a@scanza.test', 'Chef Alpha'],
      [USERS.ownerB, 'owner.b@scanza.test', 'Owner Beta'],
      [USERS.waiterB, 'waiter.b@scanza.test', 'Waiter Beta'],
      [USERS.outsider, 'outsider@scanza.test', 'Outsider User'],
      [USERS.platformAdmin, 'admin@scanza.test', 'Platform Admin'],
    ];

    for (const [id, email, fullName] of userInserts) {
      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data)
         VALUES ($1, $2, jsonb_build_object('full_name', $3::text))`,
        [id, email, fullName]
      );
    }

    await db.query(
      `INSERT INTO public.platform_admins (user_id, notes) VALUES ($1, 'super_admin')`,
      [USERS.platformAdmin]
    );

    // Owner A creates Tenant A via production onboarding RPC (5 args)
    const onbA = await asUser(db, USERS.ownerA, async (tx) => {
      const r = await tx.query(
        `SELECT public.create_restaurant_onboarding($1, $2, $3, $4, $5) AS res`,
        ['Bistro Alpha', 'Mumbai', 'Indian Fusion', 'growth', 'monthly']
      );
      return r.rows[0].res;
    });
    ctx.restA = onbA.restaurant.id;
    ctx.slugA = onbA.restaurant.slug;
    assert.equal(ctx.slugA, 'bistro-alpha');

    // Open Tenant A and configure explicit GST/Service Charge rates
    await asUser(db, USERS.ownerA, async (tx) => {
      await tx.query(
        `UPDATE public.restaurants SET status = 'open', gst_rate = 5, service_charge_rate = 10 WHERE id = $1`,
        [ctx.restA]
      );
      await tx.query(
        `INSERT INTO public.restaurant_members (restaurant_id, user_id, role, status, display_name)
         VALUES
           ($1, $2, 'manager', 'active', 'Manager Alpha'),
           ($1, $3, 'waiter', 'active', 'Waiter Alpha'),
           ($1, $4, 'kitchen_staff', 'active', 'Chef Alpha')`,
        [ctx.restA, USERS.managerA, USERS.waiterA, USERS.kitchenA]
      );

      const catRes = await tx.query(
        `INSERT INTO public.menu_categories (restaurant_id, name, display_order, is_active)
         VALUES ($1, 'Mains', 1, true), ($1, 'Hidden Seasonal', 2, false)
         RETURNING id, name`,
        [ctx.restA]
      );
      ctx.catAActive = catRes.rows.find((c) => c.name === 'Mains').id;
      ctx.catAHidden = catRes.rows.find((c) => c.name === 'Hidden Seasonal').id;

      const customizations = [
        {
          id: 'size',
          name: 'Portion Size',
          required: true,
          selectionType: 'single',
          minSelection: 1,
          maxSelection: 1,
          options: [
            { id: 'reg', name: 'Regular', priceDelta: 0, isAvailable: true },
            { id: 'lg', name: 'Large', priceDelta: 50, isAvailable: true },
            { id: 'mega', name: 'Mega SoldOut', priceDelta: 100, isAvailable: false },
          ],
        },
        {
          id: 'addons',
          name: 'Add-ons',
          required: false,
          selectionType: 'multiple',
          minSelection: 0,
          maxSelection: 2,
          options: [
            { id: 'cheese', name: 'Extra Cheese', priceDelta: 30, isAvailable: true },
            { id: 'truffle', name: 'Truffle Oil', priceDelta: 60, isAvailable: true },
            { id: 'herbs', name: 'Fresh Herbs', priceDelta: 20, isAvailable: true },
          ],
        },
      ];

      const itemRes = await tx.query(
        `INSERT INTO public.menu_items (restaurant_id, category_id, name, description, price, is_available, customizations)
         VALUES
           ($1, $2, 'Truffle Pasta', 'Creamy handmade pasta', 200, true, $4::jsonb),
           ($1, $2, 'Out Of Stock Tart', 'Unavailable item', 150, false, '[]'::jsonb),
           ($1, $3, 'Secret Dish', 'In inactive category', 300, true, '[]'::jsonb)
         RETURNING id, name`,
        [ctx.restA, ctx.catAActive, ctx.catAHidden, JSON.stringify(customizations)]
      );
      ctx.itemAPasta = itemRes.rows.find((i) => i.name === 'Truffle Pasta').id;
      ctx.itemAOutOfStock = itemRes.rows.find((i) => i.name === 'Out Of Stock Tart').id;
      ctx.itemAHiddenCat = itemRes.rows.find((i) => i.name === 'Secret Dish').id;

      const tblRes = await tx.query(
        `INSERT INTO public.dining_tables (restaurant_id, table_number, zone, capacity, qr_active, is_active)
         VALUES ($1, 'Table 1', 'Main Dining', 4, true, true)
         RETURNING id, table_number, qr_token, qr_token_version`,
        [ctx.restA]
      );
      ctx.tableA1Id = tblRes.rows[0].id;
      ctx.tableA1Token = tblRes.rows[0].qr_token;
      ctx.tableA1Version = tblRes.rows[0].qr_token_version;
    });

    // Owner B creates Tenant B
    const onbB = await asUser(db, USERS.ownerB, async (tx) => {
      const r = await tx.query(
        `SELECT public.create_restaurant_onboarding($1, $2, $3, $4, $5) AS res`,
        ['Cafe Beta', 'Delhi', 'Artisan Cafe', 'starter', 'monthly']
      );
      return r.rows[0].res;
    });
    ctx.restB = onbB.restaurant.id;
    ctx.slugB = onbB.restaurant.slug;

    await asUser(db, USERS.ownerB, async (tx) => {
      await tx.query(`UPDATE public.restaurants SET status = 'open' WHERE id = $1`, [ctx.restB]);
      await tx.query(
        `INSERT INTO public.restaurant_members (restaurant_id, user_id, role, status, display_name)
         VALUES ($1, $2, 'waiter', 'active', 'Waiter Beta')`,
        [ctx.restB, USERS.waiterB]
      );
      const catB = await tx.query(
        `INSERT INTO public.menu_categories (restaurant_id, name, display_order, is_active)
         VALUES ($1, 'Coffee', 1, true) RETURNING id`,
        [ctx.restB]
      );
      ctx.catB = catB.rows[0].id;
      const itemB = await tx.query(
        `INSERT INTO public.menu_items (restaurant_id, category_id, name, price, is_available)
         VALUES ($1, $2, 'Flat White', 180, true) RETURNING id`,
        [ctx.restB, ctx.catB]
      );
      ctx.itemB = itemB.rows[0].id;
      const tblB = await tx.query(
        `INSERT INTO public.dining_tables (restaurant_id, table_number, zone, capacity, qr_active, is_active)
         VALUES ($1, 'Table 1', 'Main Dining', 2, true, true)
         RETURNING id, qr_token`,
        [ctx.restB]
      );
      ctx.tableB1Id = tblB.rows[0].id;
      ctx.tableB1Token = tblB.rows[0].qr_token;
    });
  });

  await t.test('2. Info disclosure & private schema helper enumeration prevention', async () => {
    for (const fnCall of [
      `SELECT private.is_platform_admin('${USERS.ownerA}'::uuid)`,
      `SELECT private.get_restaurant_role('${ctx.restA}'::uuid, '${USERS.ownerA}'::uuid)`,
      `SELECT private.is_restaurant_member('${ctx.restA}'::uuid, '${USERS.ownerA}'::uuid)`,
      `SELECT private.has_restaurant_role('${ctx.restA}'::uuid, ARRAY['owner'], '${USERS.ownerA}'::uuid)`,
      `SELECT private.is_restaurant_subscription_active('${ctx.restA}'::uuid)`,
      `SELECT private.check_restaurant_plan_limit('${ctx.restA}'::uuid, 'menu_items')`,
    ]) {
      await assert.rejects(
        () => asUser(db, USERS.outsider, (tx) => tx.query(fnCall)),
        /permission denied/i,
        `Outsider must not invoke private helper: ${fnCall}`
      );
      await assert.rejects(
        () => asAnon(db, (tx) => tx.query(fnCall)),
        /permission denied/i,
        `Anon must not invoke private helper: ${fnCall}`
      );
    }

    // Outsider probing Tenant A's subscription via caller-self wrapper always receives false (zero oracle)
    const outsiderSubProbe = await asUser(db, USERS.outsider, (tx) =>
      tx.query(`SELECT public.is_restaurant_subscription_active($1) AS active`, [ctx.restA])
    );
    assert.equal(outsiderSubProbe.rows[0].active, false);

    // Caller-self wrappers work cleanly for own identity
    const selfRole = await asUser(db, USERS.waiterA, (tx) =>
      tx.query(`SELECT public.get_restaurant_role($1) AS r`, [ctx.restA])
    );
    assert.equal(selfRole.rows[0].r, 'waiter');
  });

  await t.test('3. Anon restrictions & cross-tenant RLS / composite-FK / trigger isolation', async () => {
    // Anon cannot read sensitive tables directly
    for (const table of ['dining_tables', 'orders', 'order_items', 'order_status_events', 'service_requests', 'qr_guest_sessions', 'restaurant_members', 'subscriptions', 'activity_logs']) {
      await assert.rejects(
        () => asAnon(db, (tx) => tx.query(`SELECT count(*) FROM public.${table}`)),
        /permission denied/i,
        `Anon must have zero table access to ${table}`
      );
    }

    // Anon cannot insert into restaurants or reviews directly
    await assert.rejects(
      () => asAnon(db, (tx) => tx.query(`INSERT INTO public.reviews (restaurant_id, order_id, overall, food, service, ambience) VALUES ($1, gen_random_uuid(), 5, 5, 5, 5)`, [ctx.restA])),
      /permission denied/i
    );

    // Anon menu SELECT only exposes available items inside active categories of open restaurants
    const anonMenu = await asAnon(db, (tx) =>
      tx.query(`SELECT id FROM public.menu_items WHERE restaurant_id = $1`, [ctx.restA])
    );
    assert.deepEqual(anonMenu.rows.map((r) => r.id), [ctx.itemAPasta]);

    // Owner B cannot see Tenant A's tables, orders, or regenerate Tenant A's QR
    const crossRead = await asUser(db, USERS.ownerB, (tx) =>
      tx.query(`SELECT * FROM public.dining_tables WHERE restaurant_id = $1`, [ctx.restA])
    );
    assert.equal(crossRead.rows.length, 0);

    await assert.rejects(
      () => asUser(db, USERS.ownerB, (tx) => tx.query(`SELECT public.regenerate_table_qr($1)`, [ctx.tableA1Id])),
      /Insufficient permission|Only owners and managers/i
    );

    // Cross-tenant composite FK on menu_items rejects Tenant B category for Tenant A item
    await assert.rejects(
      () => asUser(db, USERS.ownerA, (tx) =>
        tx.query(
          `INSERT INTO public.menu_items (restaurant_id, category_id, name, price) VALUES ($1, $2, 'Hijack', 100)`,
          [ctx.restA, ctx.catB]
        )
      ),
      /violates foreign key constraint|row-level security/i
    );

    // Trigger rejects assigning Tenant B waiter onto Tenant A table
    await assert.rejects(
      () => asUser(db, USERS.ownerA, (tx) =>
        tx.query(`UPDATE public.dining_tables SET assigned_waiter_id = $1 WHERE id = $2`, [USERS.waiterB, ctx.tableA1Id])
      ),
      /Assigned waiter must be an active waiter, manager, or owner/i
    );

    // Owner A cannot directly overwrite qr_token or qr_token_version bypassing regenerate_table_qr()
    await assert.rejects(
      () => asUser(db, USERS.ownerA, (tx) =>
        tx.query(`UPDATE public.dining_tables SET qr_token = 'forgedtoken' WHERE id = $1`, [ctx.tableA1Id])
      ),
      /regenerate_table_qr/i
    );
  });

  await t.test('4. QR validation, rotation, session minting & inactive item filtering', async () => {
    // Missing or bad QR token rejected without exposing restaurant/menu data
    const invalidRes = await asAnon(db, async (tx) => {
      const r = await tx.query(`SELECT public.validate_table_qr($1, 'Table 1', 'bad-token') AS res`, [ctx.slugA]);
      return r.rows[0].res;
    });
    assert.equal(invalidRes.valid, false);
    assert.equal(invalidRes.menuItems, undefined);
    assert.equal(invalidRes.guestSessionToken, undefined);

    // Valid QR mints a server-side session token & projects safe fields only
    const validRes = await asAnon(db, async (tx) => {
      const r = await tx.query(`SELECT public.validate_table_qr($1, 'Table 1', $2) AS res`, [ctx.slugA, ctx.tableA1Token]);
      return r.rows[0].res;
    });
    assert.equal(validRes.valid, true);
    assert.ok(validRes.guestSessionToken && validRes.guestSessionToken.length >= 32);
    assert.equal(validRes.restaurant.owner_id, undefined);
    assert.equal(validRes.table.qr_token, undefined);
    assert.deepEqual(validRes.categories.map((c) => c.id), [ctx.catAActive]);
    assert.deepEqual(validRes.menuItems.map((m) => m.id), [ctx.itemAPasta]);

    ctx.sessionGuest1 = validRes.guestSessionToken;

    // Waiter cannot rotate QR code; Manager CAN rotate QR code; rotation invalidates old token & old session
    await assert.rejects(
      () => asUser(db, USERS.waiterA, (tx) => tx.query(`SELECT public.regenerate_table_qr($1)`, [ctx.tableA1Id])),
      /Insufficient permission|Only owners and managers/i
    );

    const rotated = await asUser(db, USERS.managerA, async (tx) => {
      const r = await tx.query(`SELECT * FROM public.regenerate_table_qr($1)`, [ctx.tableA1Id]);
      return r.rows[0];
    });
    assert.notEqual(rotated.qr_token, ctx.tableA1Token);
    assert.equal(rotated.qr_token_version, ctx.tableA1Version + 1);
    const oldToken = ctx.tableA1Token;
    ctx.tableA1Token = rotated.qr_token;

    // Old QR token now invalid
    const oldTokenCheck = await asAnon(db, async (tx) => {
      const r = await tx.query(`SELECT public.validate_table_qr($1, 'Table 1', $2) AS res`, [ctx.slugA, oldToken]);
      return r.rows[0].res;
    });
    assert.equal(oldTokenCheck.valid, false);
    assert.equal(oldTokenCheck.reason, 'invalid-token');

    // Old session token was purged on rotation -> get_qr_table_session_state returns empty and mutations reject
    const staleState = await asAnon(db, async (tx) =>
      (await tx.query(
        `SELECT public.get_qr_table_session_state($1, 'Table 1', $2, $3) AS s`,
        [ctx.slugA, ctx.tableA1Token, ctx.sessionGuest1]
      )).rows[0].s
    );
    assert.equal(staleState.orders.length, 0);
    assert.equal(staleState.serviceRequests.length, 0);

    await assert.rejects(
      () => asAnon(db, (tx) =>
        tx.query(
          `SELECT public.place_qr_order($1, 'Table 1', $2, $3::jsonb, 'Guest One', '', 'UPI', '', $4, 'stale-session-attempt-1')`,
          [ctx.slugA, ctx.tableA1Token, JSON.stringify([{ menuItemId: ctx.itemAPasta, quantity: 1, selectedCustomizations: [{ groupId: 'size', optionId: 'reg' }] }]), ctx.sessionGuest1]
        )
      ),
      /expired or was rotated/i
    );

    // Mint two distinct guest sessions for Table 1 (Guest 1 & Guest 2) for privacy & ordering tests
    ctx.sessionGuest1 = (await asAnon(db, async (tx) =>
      (await tx.query(`SELECT public.validate_table_qr($1, 'Table 1', $2) AS res`, [ctx.slugA, ctx.tableA1Token])).rows[0].res
    )).guestSessionToken;

    ctx.sessionGuest2 = (await asAnon(db, async (tx) =>
      (await tx.query(`SELECT public.validate_table_qr($1, 'Table 1', $2) AS res`, [ctx.slugA, ctx.tableA1Token])).rows[0].res
    )).guestSessionToken;

    assert.notEqual(ctx.sessionGuest1, ctx.sessionGuest2);
  });

  await t.test('5. Customization & menu item validation + concurrent idempotent order placement', async () => {
    const rejectCases = [
      ['unavailable item', [{ menuItemId: ctx.itemAOutOfStock, quantity: 1, selectedCustomizations: [] }]],
      ['inactive category item', [{ menuItemId: ctx.itemAHiddenCat, quantity: 1, selectedCustomizations: [] }]],
      ['cross-tenant item', [{ menuItemId: ctx.itemB, quantity: 1, selectedCustomizations: [] }]],
      ['missing required customization', [{ menuItemId: ctx.itemAPasta, quantity: 1, selectedCustomizations: [] }]],
      ['unavailable customization option', [{
        menuItemId: ctx.itemAPasta,
        quantity: 1,
        selectedCustomizations: [{ groupId: 'size', optionId: 'mega' }],
      }]],
      ['multiple options on single-select', [{
        menuItemId: ctx.itemAPasta,
        quantity: 1,
        selectedCustomizations: [
          { groupId: 'size', optionId: 'reg' },
          { groupId: 'size', optionId: 'lg' },
        ],
      }]],
      ['exceeded maxSelection (3 > 2)', [{
        menuItemId: ctx.itemAPasta,
        quantity: 1,
        selectedCustomizations: [
          { groupId: 'size', optionId: 'reg' },
          { groupId: 'addons', optionId: 'cheese' },
          { groupId: 'addons', optionId: 'truffle' },
          { groupId: 'addons', optionId: 'herbs' },
        ],
      }]],
      ['duplicate optionIds', [{
        menuItemId: ctx.itemAPasta,
        quantity: 1,
        selectedCustomizations: [
          { groupId: 'size', optionId: 'reg' },
          { groupId: 'addons', optionId: 'cheese' },
          { groupId: 'addons', optionId: 'cheese' },
        ],
      }]],
    ];

    for (const [label, items] of rejectCases) {
      await assert.rejects(
        () => asAnon(db, (tx) =>
          tx.query(
            `SELECT public.place_qr_order($1, 'Table 1', $2, $3::jsonb, 'Guest One', '', 'UPI', '', $4, $5)`,
            [ctx.slugA, ctx.tableA1Token, JSON.stringify(items), ctx.sessionGuest1, `bad-order-${label}`]
          )
        ),
        /error|missing|unavailable|exceed|duplicate|single|required|not available|not found|not active|belong|requires/i,
        `Should reject order for: ${label}`
      );
    }

    // Valid order with Large (+50) + Extra Cheese (+30) => unit price = 200+50+30 = 280 x 2 = 560 subtotal; GST 5% = 28; Service 10% = 56; Total = 644
    const validItems = [{
      menuItemId: ctx.itemAPasta,
      quantity: 2,
      selectedCustomizations: [
        { groupId: 'size', optionId: 'lg' },
        { groupId: 'addons', optionId: 'cheese' },
      ],
      specialInstructions: 'No garlic',
    }];

    // Run two concurrent requests with identical client_request_id
    const reqId = '11111111-aaaa-4111-8111-000000000001';
    const [r1, r2] = await Promise.all([
      asAnon(db, async (tx) =>
        (await tx.query(
          `SELECT public.place_qr_order($1, 'Table 1', $2, $3::jsonb, 'Guest One', '', 'UPI', 'Ring bell', $4, $5) AS o`,
          [ctx.slugA, ctx.tableA1Token, JSON.stringify(validItems), ctx.sessionGuest1, reqId]
        )).rows[0].o
      ),
      asAnon(db, async (tx) =>
        (await tx.query(
          `SELECT public.place_qr_order($1, 'Table 1', $2, $3::jsonb, 'Guest One', '', 'UPI', 'Ring bell', $4, $5) AS o`,
          [ctx.slugA, ctx.tableA1Token, JSON.stringify(validItems), ctx.sessionGuest1, reqId]
        )).rows[0].o
      ),
    ]);
    const res1 = r1.order;
    const res2 = r2.order;

    assert.equal(res1.id, res2.id, 'Concurrent duplicate client_request_id must return same order');
    assert.equal(Number(res1.subtotal), 560);
    assert.equal(Number(res1.tax_amount), 28);
    assert.equal(Number(res1.service_charge_amount), 56);
    assert.equal(Number(res1.total_amount), 644);
    assert.equal(res1.payment_status, 'Pending');
    ctx.orderA1 = res1.id;

    // Confirm strictly 1 order exists in DB for that client_request_id
    const countRes = await db.query(
      `SELECT count(*)::int AS cnt FROM public.orders WHERE restaurant_id = $1 AND client_request_id = $2`,
      [ctx.restA, reqId]
    );
    assert.equal(countRes.rows[0].cnt, 1);
  });

  await t.test('6. Guest session isolation between Guest 1 & Guest 2 on same table', async () => {
    // Guest 1 sees their order; Guest 2 on SAME Table 1 sees ZERO orders
    const stateG1 = await asAnon(db, async (tx) =>
      (await tx.query(
        `SELECT public.get_qr_table_session_state($1, 'Table 1', $2, $3) AS s`,
        [ctx.slugA, ctx.tableA1Token, ctx.sessionGuest1]
      )).rows[0].s
    );
    assert.equal(stateG1.orders.length, 1);
    assert.equal(stateG1.orders[0].id, ctx.orderA1);

    const stateG2 = await asAnon(db, async (tx) =>
      (await tx.query(
        `SELECT public.get_qr_table_session_state($1, 'Table 1', $2, $3) AS s`,
        [ctx.slugA, ctx.tableA1Token, ctx.sessionGuest2]
      )).rows[0].s
    );
    assert.equal(stateG2.orders.length, 0);
    assert.equal(stateG2.serviceRequests.length, 0);
  });

  await t.test('7. Order lifecycle, role authorization, payment_status preservation & audit actor integrity', async () => {
    // Waiter cannot accept pending order or skip to served
    await assert.rejects(
      () => asUser(db, USERS.waiterA, (tx) => tx.query(`SELECT public.transition_order_status($1, 'accepted')`, [ctx.orderA1])),
      /Waiters/i
    );
    await assert.rejects(
      () => asUser(db, USERS.waiterA, (tx) => tx.query(`SELECT public.transition_order_status($1, 'served')`, [ctx.orderA1])),
      /Order must be ready before being marked served/i
    );

    // Kitchen cannot jump pending -> ready or mark served/completed/cancelled
    await assert.rejects(
      () => asUser(db, USERS.kitchenA, (tx) => tx.query(`SELECT public.transition_order_status($1, 'ready')`, [ctx.orderA1])),
      /accepted or preparing before ready/i
    );

    // Kitchen moves pending -> accepted -> preparing -> ready
    await asUser(db, USERS.kitchenA, (tx) => tx.query(`SELECT public.transition_order_status($1, 'accepted')`, [ctx.orderA1]));
    await asUser(db, USERS.kitchenA, (tx) => tx.query(`SELECT public.transition_order_status($1, 'preparing')`, [ctx.orderA1]));
    await asUser(db, USERS.kitchenA, (tx) => tx.query(`SELECT public.transition_order_status($1, 'ready')`, [ctx.orderA1]));

    // Kitchen FORBIDDEN from marking ready -> served
    await assert.rejects(
      () => asUser(db, USERS.kitchenA, (tx) => tx.query(`SELECT public.transition_order_status($1, 'served')`, [ctx.orderA1])),
      /Kitchen staff can only perform kitchen transitions/i
    );

    // Tenant B owner FORBIDDEN from transitioning Tenant A order
    await assert.rejects(
      () => asUser(db, USERS.ownerB, (tx) => tx.query(`SELECT public.transition_order_status($1, 'served')`, [ctx.orderA1])),
      /Access denied/i
    );

    // Waiter marks ready -> served -> completed
    await asUser(db, USERS.waiterA, (tx) => tx.query(`SELECT public.transition_order_status($1, 'served')`, [ctx.orderA1]));

    // Verify audit trail changed_by_name came from DB profile ('Chef Alpha', 'Waiter Alpha')
    const events = await asUser(db, USERS.ownerA, (tx) =>
      tx.query(`SELECT new_status, changed_by_name FROM public.order_status_events WHERE order_id = $1 ORDER BY created_at ASC`, [ctx.orderA1])
    );
    assert.equal(events.rows.find((e) => e.new_status === 'ready').changed_by_name, 'Chef Alpha');
    assert.equal(events.rows.find((e) => e.new_status === 'served').changed_by_name, 'Waiter Alpha');

    // Also test cancellation on a second order never changes payment_status to refunded
    const orderCancelId = (await asAnon(db, async (tx) =>
      (await tx.query(
        `SELECT public.place_qr_order($1, 'Table 1', $2, $3::jsonb, 'Guest Two', '', 'UPI', '', $4, $5) AS o`,
        [
          ctx.slugA,
          ctx.tableA1Token,
          JSON.stringify([{ menuItemId: ctx.itemAPasta, quantity: 1, selectedCustomizations: [{ groupId: 'size', optionId: 'reg' }] }]),
          ctx.sessionGuest2,
          'cancel-order-req-1',
        ]
      )).rows[0].o
    )).order.id;

    const cancelled = (await asUser(db, USERS.managerA, (tx) =>
      tx.query(`SELECT * FROM public.transition_order_status($1, 'cancelled')`, [orderCancelId])
    )).rows[0];
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(cancelled.payment_status, 'Pending', 'Cancelling an unpaid order must never fabricate Refunded');
    ctx.orderCancelId = orderCancelId;
  });

  await t.test('8. Verified review validation, duplicate rejection, and owner immutability', async () => {
    // Guest 2 cannot review Guest 1's served order (wrong session)
    await assert.rejects(
      () => asAnon(db, (tx) =>
        tx.query(
          `SELECT public.submit_verified_order_review($1, 'Table 1', $2, $3, $4, 'Guest Two', 5, 5, 5, 5, 'Trying to spoof')`,
          [ctx.slugA, ctx.tableA1Token, ctx.sessionGuest2, ctx.orderA1]
        )
      ),
      /session/i
    );

    // Out-of-range rating (6) must be rejected, not silently clamped
    await assert.rejects(
      () => asAnon(db, (tx) =>
        tx.query(
          `SELECT public.submit_verified_order_review($1, 'Table 1', $2, $3, $4, 'Guest One', 6, 5, 5, 5, 'Too high')`,
          [ctx.slugA, ctx.tableA1Token, ctx.sessionGuest1, ctx.orderA1]
        )
      ),
      /between 1 and 5/i
    );

    // Valid review on served order succeeds once
    const rev = (await asAnon(db, (tx) =>
      tx.query(
        `SELECT * FROM public.submit_verified_order_review($1, 'Table 1', $2, $3, $4, 'Guest One', 5, 5, 4, 5, 'Delicious pasta!')`,
        [ctx.slugA, ctx.tableA1Token, ctx.sessionGuest1, ctx.orderA1]
      )
    )).rows[0];
    assert.equal(rev.overall, 5);
    assert.equal(rev.verified_purchase, true);
    ctx.reviewA1 = rev.id;

    // Duplicate review on same order rejected
    await assert.rejects(
      () => asAnon(db, (tx) =>
        tx.query(
          `SELECT public.submit_verified_order_review($1, 'Table 1', $2, $3, $4, 'Guest One', 4, 4, 4, 4, 'Duplicate')`,
          [ctx.slugA, ctx.tableA1Token, ctx.sessionGuest1, ctx.orderA1]
        )
      ),
      /already been submitted/i
    );

    // Complete orderA1 -> payment_status remains Pending!
    const completed = (await asUser(db, USERS.waiterA, (tx) =>
      tx.query(`SELECT * FROM public.transition_order_status($1, 'completed')`, [ctx.orderA1])
    )).rows[0];
    assert.equal(completed.status, 'completed');
    assert.equal(completed.payment_status, 'Pending', 'Completing an order must never mark it Paid automatically');

    // Owner cannot tamper with guest's rating/comment/moderation_status, but CAN add owner_reply
    await assert.rejects(
      () => asUser(db, USERS.ownerA, (tx) =>
        tx.query(`UPDATE public.reviews SET overall = 1, comment = 'Edited' WHERE id = $1`, [ctx.reviewA1])
      ),
      /cannot be altered by restaurant users/i
    );
    await asUser(db, USERS.ownerA, (tx) =>
      tx.query(`UPDATE public.reviews SET reply = 'Thank you for dining!', resolved = true WHERE id = $1`, [ctx.reviewA1])
    );
  });

  await t.test('9. Service request allowlist, rate limiting, waiter role check & waiter table update', async () => {
    // Reject invalid request_type & overly long message
    await assert.rejects(
      () => asAnon(db, (tx) =>
        tx.query(
          `SELECT public.create_service_request($1, 'Table 1', $2, 'invalid_type', 'Bad', '', $3)`,
          [ctx.slugA, ctx.tableA1Token, ctx.sessionGuest1]
        )
      ),
      /Invalid service request type/i
    );

    await assert.rejects(
      () => asAnon(db, (tx) =>
        tx.query(
          `SELECT public.create_service_request($1, 'Table 1', $2, 'water', 'Water', $3, $4)`,
          [ctx.slugA, ctx.tableA1Token, 'x'.repeat(301), ctx.sessionGuest1]
        )
      ),
      /300 characters/i
    );

    // Rate limit allows 5 requests, blocks 6th
    let lastReqId;
    for (let i = 1; i <= 5; i += 1) {
      const r = (await asAnon(db, (tx) =>
        tx.query(
          `SELECT public.create_service_request($1, 'Table 1', $2, 'water', $3, 'Please bring water', $4) AS sr`,
          [ctx.slugA, ctx.tableA1Token, `Water #${i}`, ctx.sessionGuest1]
        )
      )).rows[0].sr;
      lastReqId = r.id;
    }

    await assert.rejects(
      () => asAnon(db, (tx) =>
        tx.query(
          `SELECT public.create_service_request($1, 'Table 1', $2, 'water', 'Water #6', 'Spam', $3)`,
          [ctx.slugA, ctx.tableA1Token, ctx.sessionGuest1]
        )
      ),
      /Maximum open service requests|Too many|Please wait/i
    );

    // Guest 2 does NOT see Guest 1's service requests
    const stateG2 = await asAnon(db, async (tx) =>
      (await tx.query(
        `SELECT public.get_qr_table_session_state($1, 'Table 1', $2, $3) AS s`,
        [ctx.slugA, ctx.tableA1Token, ctx.sessionGuest2]
      )).rows[0].s
    );
    assert.equal(stateG2.serviceRequests.length, 0);

    // Kitchen staff cannot update service request
    await assert.rejects(
      () => asUser(db, USERS.kitchenA, (tx) =>
        tx.query(`SELECT public.update_service_request_status($1, 'accepted', NULL)`, [lastReqId])
      ),
      /Insufficient permissions to update service requests/i
    );

    // Cannot assign kitchen staff or Tenant B waiter as assigned floor waiter
    await assert.rejects(
      () => asUser(db, USERS.waiterA, (tx) =>
        tx.query(`SELECT public.update_service_request_status($1, 'accepted', $2)`, [lastReqId, USERS.waiterB])
      ),
      /Assigned staff member must be an active waiter, manager, or owner/i
    );

    // Waiter completes service request; subsequent updates to completed request are rejected
    await asUser(db, USERS.waiterA, (tx) =>
      tx.query(`SELECT public.update_service_request_status($1, 'completed', NULL)`, [lastReqId])
    );
    await assert.rejects(
      () => asUser(db, USERS.waiterA, (tx) =>
        tx.query(`SELECT public.update_service_request_status($1, 'in_progress', NULL)`, [lastReqId])
      ),
      /Completed service requests/i
    );

    // Waiter can update table status via dedicated waiter RPC; Tenant B waiter cannot
    const updatedTable = (await asUser(db, USERS.waiterA, (tx) =>
      tx.query(`SELECT * FROM public.waiter_update_table_status($1, 'cleaning')`, [ctx.tableA1Id])
    )).rows[0];
    assert.equal(updatedTable.status, 'cleaning');

    await assert.rejects(
      () => asUser(db, USERS.waiterB, (tx) =>
        tx.query(`SELECT public.waiter_update_table_status($1, 'available')`, [ctx.tableA1Id])
      ),
      /Access denied: insufficient role to update table status/i
    );
  });

  await t.test('10. Inactive / cancelled subscription gates Tenant B QR & ordering', async () => {
    await asUser(db, USERS.ownerB, (tx) =>
      tx.query(`SELECT public.cancel_restaurant_subscription($1)`, [ctx.restB])
    );

    const qrCheckB = await asAnon(db, async (tx) =>
      (await tx.query(`SELECT public.validate_table_qr($1, 'Table 1', $2) AS res`, [ctx.slugB, ctx.tableB1Token])).rows[0].res
    );
    assert.equal(qrCheckB.valid, false);
    assert.equal(qrCheckB.reason, 'subscription-inactive');

    // Meanwhile Tenant A remains active and operational
    const qrCheckA = await asAnon(db, async (tx) =>
      (await tx.query(`SELECT public.validate_table_qr($1, 'Table 1', $2) AS res`, [ctx.slugA, ctx.tableA1Token])).rows[0].res
    );
    assert.equal(qrCheckA.valid, true);
  });

  await t.test('11. Staff invitations lifecycle & anti-privilege-escalation', async () => {
    // Waiter cannot invite staff
    await assert.rejects(
      () => asUser(db, USERS.waiterA, (tx) =>
        tx.query(
          `SELECT * FROM public.invite_staff_member($1, 'newstaff@scanza.test', 'New Staff', 'waiter')`,
          [ctx.restA]
        )
      ),
      /Unauthorized/i
    );

    // Owner A cannot invite someone with role 'owner'
    await assert.rejects(
      () => asUser(db, USERS.ownerA, (tx) =>
        tx.query(
          `SELECT * FROM public.invite_staff_member($1, 'outsider@scanza.test', 'Co Owner', 'owner')`,
          [ctx.restA]
        )
      ),
      /Invalid staff role/i
    );

    // Owner A invites outsider@scanza.test as waiter
    const inv = (await asUser(db, USERS.ownerA, (tx) =>
      tx.query(
        `SELECT * FROM public.invite_staff_member($1, 'outsider@scanza.test', 'Priya Runner', 'waiter', '+919999900001', 'Outdoor')`,
        [ctx.restA]
      )
    )).rows[0];
    assert.equal(inv.status, 'pending');
    assert.equal(inv.role, 'waiter');

    // Wrong account cannot see or accept outsider's invitation
    const waiterInvList = await asUser(db, USERS.waiterB, (tx) =>
      tx.query(`SELECT * FROM public.fetch_my_pending_invitations()`)
    );
    assert.equal(waiterInvList.rows.length, 0);

    await assert.rejects(
      () => asUser(db, USERS.waiterB, (tx) =>
        tx.query(`SELECT * FROM public.accept_staff_invitation($1)`, [inv.id])
      ),
      /does not match your signed-in email/i
    );

    // Outsider sees pending invite and accepts -> joins strictly as waiter
    const myInvList = await asUser(db, USERS.outsider, (tx) =>
      tx.query(`SELECT * FROM public.fetch_my_pending_invitations()`)
    );
    assert.equal(myInvList.rows.length, 1);
    assert.equal(myInvList.rows[0].restaurant_id, ctx.restA);

    const joinedMember = (await asUser(db, USERS.outsider, (tx) =>
      tx.query(`SELECT * FROM public.accept_staff_invitation($1)`, [inv.id])
    )).rows[0];
    assert.equal(joinedMember.role, 'waiter');
    assert.equal(joinedMember.restaurant_id, ctx.restA);

    // Manager cannot promote outsider to owner or remove Owner A
    await assert.rejects(
      () => asUser(db, USERS.managerA, (tx) =>
        tx.query(`SELECT * FROM public.update_staff_member($1, $2, 'owner')`, [ctx.restA, joinedMember.id])
      ),
      /Cannot promote/i
    );

    const ownerMemberId = (await asUser(db, USERS.ownerA, (tx) =>
      tx.query(`SELECT id FROM public.restaurant_members WHERE restaurant_id = $1 AND role = 'owner'`, [ctx.restA])
    )).rows[0].id;
    await assert.rejects(
      () => asUser(db, USERS.managerA, (tx) =>
        tx.query(`SELECT public.remove_staff_member($1, $2)`, [ctx.restA, ownerMemberId])
      ),
      /owner cannot be removed/i
    );

    // Owner A can remove newly joined waiter cleanly
    await asUser(db, USERS.ownerA, (tx) =>
      tx.query(`SELECT public.remove_staff_member($1, $2)`, [ctx.restA, joinedMember.id])
    );
  });

  await t.test('12. Inventory atomic stock locks, negative guard & Purchase Order receipt', async () => {
    // Growth plan allows Pantry Inventory but gates Suppliers & Procurement until Pro+
    await assert.rejects(
      () => asUser(db, USERS.ownerA, (tx) =>
        tx.query(
          `INSERT INTO public.suppliers (restaurant_id, name, category, phone) VALUES ($1, 'Blocked Growth Farm', 'Produce', '+919800011122')`,
          [ctx.restA]
        )
      ),
      /row-level security/i
    );

    // Upgrade Tenant A cleanly to Pro plan to test Suppliers, PO receiving, CRM, Loyalty & 14d Advanced Analytics
    await asUser(db, USERS.platformAdmin, (tx) =>
      tx.query(`SELECT public.admin_update_subscription($1, 'active', 'pro', 30)`, [ctx.restA])
    );

    const sup = (await asUser(db, USERS.ownerA, (tx) =>
      tx.query(
        `INSERT INTO public.suppliers (restaurant_id, name, category, phone) VALUES ($1, 'Fresh Farms Co', 'Produce', '+919800011122') RETURNING *`,
        [ctx.restA]
      )
    )).rows[0];

    const invItem = (await asUser(db, USERS.ownerA, (tx) =>
      tx.query(
        `INSERT INTO public.inventory_items (restaurant_id, name, category, unit, current_qty, reorder_level, unit_cost, supplier_id, supplier_name)
         VALUES ($1, 'San Marzano Tomatoes', 'Produce', 'kg', 10, 4, 180, $2, 'Fresh Farms Co') RETURNING *`,
        [ctx.restA, sup.id]
      )
    )).rows[0];

    // Cross-tenant Owner B sees zero Tenant A suppliers/inventory
    const crossInv = await asUser(db, USERS.ownerB, (tx) =>
      tx.query(`SELECT id FROM public.inventory_items WHERE restaurant_id = $1`, [ctx.restA])
    );
    assert.equal(crossInv.rows.length, 0);

    // Kitchen A deducts 3 kg safely -> 7 kg
    const afterUsage = (await asUser(db, USERS.kitchenA, (tx) =>
      tx.query(`SELECT * FROM public.adjust_inventory_stock($1, $2, -3, 'usage', 'Dinner prep')`, [ctx.restA, invItem.id])
    )).rows[0];
    assert.equal(Number(afterUsage.current_qty), 7);

    // Guard blocks going negative (-20 kg)
    await assert.rejects(
      () => asUser(db, USERS.kitchenA, (tx) =>
        tx.query(`SELECT * FROM public.adjust_inventory_stock($1, $2, -20, 'usage', 'Over-deduct')`, [ctx.restA, invItem.id])
      ),
      /Insufficient stock/i
    );

    // Purchase order + atomic stock receipt (+25 kg -> 32 kg)
    const po = (await asUser(db, USERS.managerA, (tx) =>
      tx.query(
        `INSERT INTO public.purchase_orders (restaurant_id, po_number, supplier_id, supplier_name, status, total_cost)
         VALUES ($1, 'PO-9001', $2, 'Fresh Farms Co', 'ordered', 4500) RETURNING *`,
        [ctx.restA, sup.id]
      )
    )).rows[0];

    await asUser(db, USERS.managerA, (tx) =>
      tx.query(
        `INSERT INTO public.purchase_order_items (restaurant_id, purchase_order_id, inventory_item_id, item_name, quantity, unit, unit_cost, line_total)
         VALUES ($1, $2, $3, 'San Marzano Tomatoes', 25, 'kg', 180, 4500)`,
        [ctx.restA, po.id, invItem.id]
      )
    );

    const receivedPo = (await asUser(db, USERS.ownerA, (tx) =>
      tx.query(`SELECT * FROM public.receive_purchase_order($1, $2)`, [ctx.restA, po.id])
    )).rows[0];
    assert.equal(receivedPo.status, 'received');

    // Duplicate PO receipt rejected
    await assert.rejects(
      () => asUser(db, USERS.ownerA, (tx) =>
        tx.query(`SELECT * FROM public.receive_purchase_order($1, $2)`, [ctx.restA, po.id])
      ),
      /already been received/i
    );

    const finalStock = (await asUser(db, USERS.ownerA, (tx) =>
      tx.query(`SELECT current_qty FROM public.inventory_items WHERE id = $1`, [invItem.id])
    )).rows[0];
    assert.equal(Number(finalStock.current_qty), 32);
  });

  await t.test('13. Table reservations conflict check, CRM tenant privacy & loyalty points', async () => {
    const resTime = new Date(Date.now() + 3600 * 1000).toISOString();
    const res1 = (await asUser(db, USERS.waiterA, (tx) =>
      tx.query(
        `SELECT * FROM public.create_table_reservation($1, 'Aditi Rao', '+919811122233', 4, $2::timestamptz, 90, $3, 'Main Dining')`,
        [ctx.restA, resTime, ctx.tableA1Id]
      )
    )).rows[0];
    assert.equal(res1.status, 'confirmed');

    // Overlapping reservation on same table within 90m window must fail
    const overlapTime = new Date(Date.parse(resTime) + 30 * 60 * 1000).toISOString();
    await assert.rejects(
      () => asUser(db, USERS.managerA, (tx) =>
        tx.query(
          `SELECT * FROM public.create_table_reservation($1, 'Second Party', '+919811122244', 2, $2::timestamptz, 60, $3, 'Main Dining')`,
          [ctx.restA, overlapTime, ctx.tableA1Id]
        )
      ),
      /overlapping confirmed or seated reservation/i
    );

    // Waiter & Kitchen cannot read private customer CRM directory; Owner CAN
    const waiterCrm = await asUser(db, USERS.waiterA, (tx) =>
      tx.query(`SELECT id FROM public.customers WHERE restaurant_id = $1`, [ctx.restA])
    );
    assert.equal(waiterCrm.rows.length, 0);

    const cust = (await asUser(db, USERS.ownerA, (tx) =>
      tx.query(
        `INSERT INTO public.customers (restaurant_id, name, phone, email, loyalty_points)
         VALUES ($1, 'Aditi Rao', '+919811122233', 'aditi@example.com', 100) RETURNING *`,
        [ctx.restA]
      )
    )).rows[0];

    const updatedCust = (await asUser(db, USERS.managerA, (tx) =>
      tx.query(`SELECT * FROM public.award_customer_loyalty_points($1, $2, 950, 2400)`, [ctx.restA, cust.id])
    )).rows[0];
    assert.equal(updatedCust.loyalty_points, 1050);
    assert.equal(updatedCust.segment, 'VIP');
  });

  await t.test('14. Billing settlement, refunds, webhook idempotency, support tickets & analytics', async () => {
    // Create a manual order for Tenant A and settle bill via RPC
    const manualOrderJson = (await asUser(db, USERS.waiterA, (tx) =>
      tx.query(
        `SELECT public.create_manual_order($1, 'Table 1', $2, 2, 'Dine-In', 'POS Diner', '', 'normal', 'Extra hot') AS res`,
        [ctx.restA, ctx.itemAPasta]
      )
    )).rows[0].res;
    const manualOrderId = manualOrderJson.order.id;

    const settledTx = (await asUser(db, USERS.waiterA, (tx) =>
      tx.query(`SELECT * FROM public.settle_order_bill($1, $2, 'UPI', 'UPI-REF-888')`, [ctx.restA, manualOrderId])
    )).rows[0];
    assert.equal(settledTx.status, 'settled');
    assert.equal(settledTx.reference_code, 'UPI-REF-888');

    // Duplicate bill settlement on same paid order is rejected
    await assert.rejects(
      () => asUser(db, USERS.waiterA, (tx) =>
        tx.query(`SELECT * FROM public.settle_order_bill($1, $2, 'Card')`, [ctx.restA, manualOrderId])
      ),
      /already paid/i
    );

    // Waiter cannot refund; Owner CAN refund
    await assert.rejects(
      () => asUser(db, USERS.waiterA, (tx) =>
        tx.query(`SELECT * FROM public.refund_payment_transaction($1, $2, 'Guest complaint')`, [ctx.restA, settledTx.id])
      ),
      /owner or manager role required/i
    );
    const refundedTx = (await asUser(db, USERS.ownerA, (tx) =>
      tx.query(`SELECT * FROM public.refund_payment_transaction($1, $2, 'Kitchen delay')`, [ctx.restA, settledTx.id])
    )).rows[0];
    assert.equal(refundedTx.status, 'refunded');

    // Support ticket column protection: owner submits open ticket, cannot spoof admin_reply or status
    await assert.rejects(
      () => asUser(db, USERS.ownerA, (tx) =>
        tx.query(
          `INSERT INTO public.support_tickets (restaurant_id, subject, message, status, admin_reply)
           VALUES ($1, 'Bypass test', 'Attempting spoofed status', 'resolved', 'Fake reply')`,
          [ctx.restA]
        )
      ),
      /Only platform administrators/i
    );

    const tkt = (await asUser(db, USERS.ownerA, (tx) =>
      tx.query(
        `INSERT INTO public.support_tickets (restaurant_id, restaurant_name, owner_name, owner_email, subject, category, priority, message)
         VALUES ($1, 'Alpha Bistro', 'Owner Alpha', 'owner.a@scanza.test', 'Need standees', 'QR & Menu', 'High', 'Please help export standees') RETURNING *`,
        [ctx.restA]
      )
    )).rows[0];

    const resolvedTkt = (await asUser(db, USERS.platformAdmin, (tx) =>
      tx.query(`SELECT * FROM public.admin_update_support_ticket($1, 'resolved', 'Standee pack emailed.')`, [tkt.id])
    )).rows[0];
    assert.equal(resolvedTkt.status, 'resolved');
    assert.equal(resolvedTkt.admin_reply, 'Standee pack emailed.');

    // Analytics RPCs return real aggregated JSONB data & enforce authorization
    await assert.rejects(
      () => asUser(db, USERS.ownerA, (tx) => tx.query(`SELECT public.get_platform_analytics(30)`)),
      /Platform administrator privileges required/i
    );
    const platAnalytics = (await asUser(db, USERS.platformAdmin, (tx) =>
      tx.query(`SELECT public.get_platform_analytics(30) AS res`)
    )).rows[0].res;
    assert.ok(platAnalytics.kpis.totalRestaurants >= 2);

    const restAnalytics = (await asUser(db, USERS.ownerA, (tx) =>
      tx.query(`SELECT public.get_restaurant_analytics($1, 7) AS res`, [ctx.restA])
    )).rows[0].res;
    assert.ok(restAnalytics.summary.totalOrders >= 1);
    assert.ok(Array.isArray(restAnalytics.series));
  });

  await t.test('15. Dynamic plans, feature matrix, unlimited limits & safe plan archival', async () => {
    const planCount = Number((await asAnon(db, (tx) => tx.query(`SELECT count(*) AS c FROM public.plans WHERE is_active = true`))).rows[0].c);
    assert.ok(planCount >= 4, 'Starter, Growth, Pro, Enterprise plans must be active');

    // Non-admin cannot upsert plans or edit feature matrix
    await assert.rejects(
      () => asUser(db, USERS.ownerA, (tx) =>
        tx.query(`SELECT public.admin_upsert_plan('hacker-plan', 'Hack', '', 1, 10, '{}'::jsonb)`)
      ),
      /Platform administrator privileges required/i
    );

    // Admin creates custom plan & sets features cleanly
    const customPlan = (await asUser(db, USERS.platformAdmin, (tx) =>
      tx.query(
        `SELECT * FROM public.admin_upsert_plan($1, $2, $3, 1999, 19990, $4::jsonb, 7, true, 3, false, false, true, false, 5)`,
        ['cloud-kitchen', 'Cloud Kitchen', 'Delivery-first ops', JSON.stringify({ max_tables: 0, max_monthly_orders: 5000, max_staff: 10, max_outlets: 1, max_storage_mb: 512, max_menu_items: 200, max_reservations: 0 })]
      )
    )).rows[0];
    assert.equal(customPlan.slug, 'cloud-kitchen');
    assert.equal(customPlan.is_public, false);

    // Zero is never treated as Unlimited (NULL is Unlimited)
    const entRes = (await asUser(db, USERS.platformAdmin, (tx) =>
      tx.query(`SELECT public.admin_manage_restaurant_subscription($1, 'change_plan', 'enterprise') AS res`, [ctx.restA])
    )).rows[0].res;
    assert.equal(entRes.limits.max_tables, null);
    assert.equal(entRes.limits.max_monthly_orders, null);

    // Deleting a referenced plan is blocked by trigger; archiving preserves existing subscriber
    await assert.rejects(
      () => asUser(db, USERS.platformAdmin, (tx) =>
        tx.query(`DELETE FROM public.plans WHERE slug = 'starter'`)
      ),
      /Archive the plan instead/i
    );

    // Restore Tenant A to active Pro & archive cloud-kitchen safely
    await asUser(db, USERS.platformAdmin, (tx) =>
      tx.query(`SELECT public.admin_manage_restaurant_subscription($1, 'activate', 'pro', 'monthly', 30)`, [ctx.restA])
    );
    await asUser(db, USERS.platformAdmin, (tx) =>
      tx.query(
        `SELECT * FROM public.admin_upsert_plan('cloud-kitchen', 'Cloud Kitchen', 'Archived', 1999, 19990, '{}'::jsonb, 7, true, 3, false, false, false, false, 5, NULL, true)`
      )
    );
    await assert.rejects(
      () => asUser(db, USERS.outsider, (tx) =>
        tx.query(`SELECT public.create_restaurant_onboarding('Ghost Kitchen', 'Pune', 'Fast Food', 'cloud-kitchen', 'monthly')`)
      ),
      /PLAN_ARCHIVED/i
    );
  });

  await t.test('16. Authoritative feature entitlement gates across RPCs & dynamic admin toggling', async () => {
    // Reactivate Tenant B cleanly on Starter plan for feature gating checks
    await asUser(db, USERS.platformAdmin, (tx) =>
      tx.query(`SELECT public.admin_manage_restaurant_subscription($1, 'activate', 'starter', 'monthly', 30)`, [ctx.restB])
    );

    // Seed category + dish + table on Tenant B (Starter allows menu_management, table_management, manual_orders, basic_analytics)
    const bSetup = await asUser(db, USERS.ownerB, async (tx) => {
      const cat = (await tx.query(`INSERT INTO public.menu_categories (restaurant_id, name, display_order) VALUES ($1, 'Coffee', 1) RETURNING id`, [ctx.restB])).rows[0];
      const item = (await tx.query(`INSERT INTO public.menu_items (restaurant_id, category_id, name, price, is_available) VALUES ($1, $2, 'Filter Coffee', 80, true) RETURNING id`, [ctx.restB, cat.id])).rows[0];
      const tbl = (await tx.query(`INSERT INTO public.dining_tables (restaurant_id, table_number, zone, capacity) VALUES ($1, 'B-1', 'Main Dining', 4) RETURNING id`, [ctx.restB])).rows[0];
      return { catId: cat.id, itemId: item.id, tableId: tbl.id };
    });

    // Starter must block: staff_invitations, reservations, inventory_management, advanced_analytics (>7d), customer_crm
    await assert.rejects(
      () => asUser(db, USERS.ownerB, (tx) =>
        tx.query(`SELECT public.invite_staff_member($1, 'barista@scanza.test', 'Barista', 'waiter')`, [ctx.restB])
      ),
      /FEATURE_NOT_INCLUDED:staff_invitations/i
    );
    await assert.rejects(
      () => asUser(db, USERS.ownerB, (tx) =>
        tx.query(`SELECT public.create_table_reservation($1, 'Guest', '9999999999', 2, (now() + interval '4 hours')::timestamptz, 60, $2)`, [ctx.restB, bSetup.tableId])
      ),
      /FEATURE_NOT_INCLUDED:reservations/i
    );
    await assert.rejects(
      () => asUser(db, USERS.ownerB, (tx) =>
        tx.query(`SELECT public.get_restaurant_analytics($1, 14)`, [ctx.restB])
      ),
      /FEATURE_NOT_INCLUDED:advanced_analytics/i
    );
    const analytics7d = (await asUser(db, USERS.ownerB, (tx) =>
      tx.query(`SELECT public.get_restaurant_analytics($1, 7) AS res`, [ctx.restB])
    )).rows[0].res;
    assert.ok(analytics7d.summary);

    // Admin dynamically enables 'reservations' for Starter -> immediately works without redeploy
    const starterPlanId = (await asUser(db, USERS.platformAdmin, (tx) => tx.query(`SELECT id FROM public.plans WHERE slug = 'starter'`))).rows[0].id;
    await asUser(db, USERS.platformAdmin, (tx) =>
      tx.query(`SELECT public.admin_set_plan_features($1, '{"reservations": true}'::jsonb)`, [starterPlanId])
    );
    const starterResv = (await asUser(db, USERS.ownerB, (tx) =>
      tx.query(`SELECT * FROM public.create_table_reservation($1, 'Enabled Guest', '9999999999', 2, (now() + interval '5 hours')::timestamptz, 60, $2)`, [ctx.restB, bSetup.tableId])
    )).rows[0];
    assert.equal(starterResv.status, 'confirmed');
    await asUser(db, USERS.platformAdmin, (tx) =>
      tx.query(`SELECT public.admin_set_plan_features($1, '{"reservations": false}'::jsonb)`, [starterPlanId])
    );
  });

  await t.test('17. Concurrency-safe resource quotas (tables, monthly orders, storage MB, outlets)', async () => {
    // Tighten Starter limits temporarily to verify exact boundary enforcement & zero bypass
    await asUser(db, USERS.platformAdmin, (tx) =>
      tx.query(
        `SELECT * FROM public.admin_upsert_plan('starter', 'Starter', 'Cafe Starter', 999, 9990, '{"max_tables": 3, "max_monthly_orders": 2, "max_staff": 6, "max_outlets": 1, "max_storage_mb": 1, "max_menu_items": 60, "max_reservations": 100}'::jsonb)`
      )
    );

    // 3rd table succeeds, 4th direct insert raises RESOURCE_LIMIT_REACHED:max_tables
    await asUser(db, USERS.ownerB, (tx) =>
      tx.query(`INSERT INTO public.dining_tables (restaurant_id, table_number, zone, capacity) VALUES ($1, 'B-2', 'Main Dining', 2)`, [ctx.restB])
    );
    await assert.rejects(
      () => asUser(db, USERS.ownerB, (tx) =>
        tx.query(`INSERT INTO public.dining_tables (restaurant_id, table_number, zone, capacity) VALUES ($1, 'B-3', 'Main Dining', 2)`, [ctx.restB])
      ),
      /RESOURCE_LIMIT_REACHED:max_tables/i
    );

    // Storage MB enforcement via register_restaurant_storage_upload (700KB ok, next 500KB exceeds 1MB)
    await asUser(db, USERS.ownerB, (tx) =>
      tx.query(
        `SELECT public.register_restaurant_storage_upload($1, $2, 'image/jpeg', 716800)`,
        [ctx.restB, `${ctx.restB}/menu-1.jpg`]
      )
    );
    await assert.rejects(
      () => asUser(db, USERS.ownerB, (tx) =>
        tx.query(
          `SELECT public.register_restaurant_storage_upload($1, $2, 'image/jpeg', 524288)`,
          [ctx.restB, `${ctx.restB}/menu-2.jpg`]
        )
      ),
      /RESOURCE_LIMIT_REACHED:max_storage_mb/i
    );

    // Monthly orders cap (max_monthly_orders = 2)
    const bItemId = (await asUser(db, USERS.ownerB, (tx) =>
      tx.query(`SELECT id FROM public.menu_items WHERE restaurant_id = $1 LIMIT 1`, [ctx.restB])
    )).rows[0].id;
    await asUser(db, USERS.ownerB, (tx) =>
      tx.query(`SELECT public.create_manual_order($1, 'B-1', $2, 1)`, [ctx.restB, bItemId])
    );
    await asUser(db, USERS.ownerB, (tx) =>
      tx.query(`SELECT public.create_manual_order($1, 'B-2', $2, 1)`, [ctx.restB, bItemId])
    );
    await assert.rejects(
      () => asUser(db, USERS.ownerB, (tx) =>
        tx.query(`SELECT public.create_manual_order($1, 'B-1', $2, 1)`, [ctx.restB, bItemId])
      ),
      /RESOURCE_LIMIT_REACHED:max_monthly_orders/i
    );

    // Multi-outlet enforcement blocks 2nd outlet for Starter owner
    await assert.rejects(
      () => asUser(db, USERS.ownerB, (tx) =>
        tx.query(`SELECT public.create_restaurant_onboarding('Cafe Beta 2', 'Delhi', 'Cafe', 'starter', 'monthly')`)
      ),
      /FEATURE_NOT_INCLUDED:multi_outlet/i
    );
  });

  await t.test('18. Add-on stacking, feature unlocks & non-destructive expiration', async () => {
    // Grant Owner B +1 Extra Outlet & Advanced Reporting add-ons
    await asUser(db, USERS.platformAdmin, (tx) =>
      tx.query(`SELECT public.admin_manage_restaurant_subscription($1, 'assign_addon', NULL, 'monthly', 30, NULL, 'Test', 'extra-outlet', 1)`, [ctx.restB])
    );
    await asUser(db, USERS.platformAdmin, (tx) =>
      tx.query(`SELECT public.admin_manage_restaurant_subscription($1, 'assign_addon', NULL, 'monthly', 30, NULL, 'Test', 'advanced-reporting-addon', 1)`, [ctx.restB])
    );

    // Add-on unlocks 14-day advanced analytics & 2nd outlet creation immediately!
    const analytics14d = (await asUser(db, USERS.ownerB, (tx) =>
      tx.query(`SELECT public.get_restaurant_analytics($1, 14) AS res`, [ctx.restB])
    )).rows[0].res;
    assert.ok(analytics14d.summary);

    const branch2 = (await asUser(db, USERS.ownerB, (tx) =>
      tx.query(`SELECT public.create_restaurant_onboarding('Cafe Beta 2', 'Noida', 'Cafe', 'starter', 'monthly') AS res`)
    )).rows[0].res;
    ctx.restB2 = branch2.restaurant.id;
    assert.ok(ctx.restB2);

    // Attempting 3rd outlet with max_outlets = 2 fails cleanly
    await assert.rejects(
      () => asUser(db, USERS.ownerB, (tx) =>
        tx.query(`SELECT public.create_restaurant_onboarding('Cafe Beta 3', 'Gurgaon', 'Cafe', 'starter', 'monthly')`)
      ),
      /RESOURCE_LIMIT_REACHED:max_outlets/i
    );

    // Revoking add-ons leaves existing Cafe Beta 2 data intact, while re-gating 14d analytics
    await asUser(db, USERS.platformAdmin, (tx) =>
      tx.query(`SELECT public.admin_manage_restaurant_subscription($1, 'revoke_addon', NULL, NULL, 30, NULL, 'Expired', 'advanced-reporting-addon')`, [ctx.restB])
    );
    await assert.rejects(
      () => asUser(db, USERS.ownerB, (tx) =>
        tx.query(`SELECT public.get_restaurant_analytics($1, 14)`, [ctx.restB])
      ),
      /FEATURE_NOT_INCLUDED:advanced_analytics/i
    );
    const branchCheck = await asUser(db, USERS.ownerB, (tx) =>
      tx.query(`SELECT id, name FROM public.restaurants WHERE id = $1`, [ctx.restB2])
    );
    assert.equal(branchCheck.rows.length, 1, 'Revoking add-on must never delete existing tenant outlets');
  });

  await t.test('19. Complete lifecycle transitions & 2-tenant isolation on entitlements', async () => {
    // Cancel at period end + reactivate + scheduled downgrade + grace + suspend
    await asUser(db, USERS.ownerA, (tx) =>
      tx.query(`SELECT * FROM public.schedule_subscription_change($1, NULL, NULL, true)`, [ctx.restA])
    );
    const reactivated = (await asUser(db, USERS.ownerA, (tx) =>
      tx.query(`SELECT * FROM public.reactivate_restaurant_subscription($1)`, [ctx.restA])
    )).rows[0];
    assert.equal(reactivated.cancel_at_period_end, false);
    assert.equal(reactivated.status, 'active');

    // Scheduled downgrade onto Starter -> executes automatically once period_end elapses
    await asUser(db, USERS.ownerA, (tx) =>
      tx.query(`SELECT * FROM public.schedule_subscription_change($1, 'starter', 'monthly', false)`, [ctx.restA])
    );
    // Simulate billing period boundary cleanly as postgres role in test harness
    await db.query(
      `UPDATE public.subscriptions SET current_period_end = now() - interval '1 hour' WHERE restaurant_id = $1`,
      [ctx.restA]
    );
    const postDowngradeEnt = (await asUser(db, USERS.ownerA, (tx) =>
      tx.query(`SELECT public.get_restaurant_entitlements($1) AS res`, [ctx.restA])
    )).rows[0].res;
    assert.equal(postDowngradeEnt.plan.slug, 'starter');
    assert.equal(postDowngradeEnt.effectiveStatus, 'active');

    // Admin suspend blocks operational & entitlement mutations immediately
    await asUser(db, USERS.platformAdmin, (tx) =>
      tx.query(`SELECT public.admin_manage_restaurant_subscription($1, 'suspend', NULL, NULL, 30, NULL, 'Chargeback dispute')`, [ctx.restB])
    );
    const suspEnt = (await asUser(db, USERS.ownerB, (tx) =>
      tx.query(`SELECT public.get_restaurant_entitlements($1) AS res`, [ctx.restB])
    )).rows[0].res;
    assert.equal(suspEnt.effectiveStatus, 'suspended');
    assert.equal(suspEnt.isOperational, false);

    // Owner cannot self-reactivate a suspended workspace
    await assert.rejects(
      () => asUser(db, USERS.ownerB, (tx) =>
        tx.query(`SELECT * FROM public.reactivate_restaurant_subscription($1)`, [ctx.restB])
      ),
      /WORKSPACE_SUSPENDED/i
    );

    // Cross-tenant isolation: Owner B cannot inspect Tenant A's entitlements, add-ons, or events
    await assert.rejects(
      () => asUser(db, USERS.ownerB, (tx) =>
        tx.query(`SELECT public.get_restaurant_entitlements($1)`, [ctx.restA])
      ),
      /Access denied/i
    );
    const crossAddons = await asUser(db, USERS.ownerB, (tx) =>
      tx.query(`SELECT id FROM public.restaurant_addons WHERE restaurant_id = $1`, [ctx.restA])
    );
    assert.equal(crossAddons.rows.length, 0);
    const crossEvents = await asUser(db, USERS.ownerB, (tx) =>
      tx.query(`SELECT id FROM public.subscription_events WHERE restaurant_id = $1`, [ctx.restA])
    );
    assert.equal(crossEvents.rows.length, 0);
  });

  await t.test('20. Private platform owner (yashpal4704@gmail.com), immutability, overview RPC & audit logs', async () => {
    const founderId = '00000000-0000-0000-0000-000000000099';

    // 1) Unverified email must NOT get platform admin access
    await db.query(
      `INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data)
       VALUES ($1, 'yashpal4704@gmail.com', NULL, '{"full_name":"Yashpal"}')`,
      [founderId]
    );
    const unverifiedCheck = await asUser(db, founderId, (tx) =>
      tx.query(`SELECT public.is_platform_admin() AS ok`)
    );
    assert.equal(unverifiedCheck.rows[0].ok, false, 'Unverified founder email must be denied');

    // 2) Email verification triggers automatic founder provisioning
    await db.query(`UPDATE auth.users SET email_confirmed_at = now() WHERE id = $1`, [founderId]);
    const verifiedCheck = await asUser(db, founderId, (tx) =>
      tx.query(`SELECT public.is_platform_admin() AS ok`)
    );
    assert.equal(verifiedCheck.rows[0].ok, true, 'Verified yashpal4704@gmail.com must be auto-provisioned');

    // 3) Ordinary user cannot self-promote or access owner RPCs / audit logs
    await assert.rejects(
      () => asUser(db, USERS.ownerA, (tx) =>
        tx.query(`INSERT INTO public.platform_admins (user_id, owner_email, is_founder_owner) VALUES ($1, 'attacker@example.com', true)`, [USERS.ownerA])
      ),
      /permission denied|founder platform owner/i
    );
    await assert.rejects(
      () => asUser(db, USERS.ownerA, (tx) => tx.query(`SELECT public.admin_get_platform_overview()`)),
      /Access denied/i
    );
    await assert.rejects(
      () => asUser(db, USERS.ownerA, (tx) =>
        tx.query(`SELECT public.admin_manage_announcement(NULL, 'Fake Alert', 'Should fail', 'warning', 'all_restaurants', true, NULL)`)
      ),
      /Access denied/i
    );
    const ownerAuditCheck = await asUser(db, USERS.ownerA, (tx) =>
      tx.query(`SELECT id FROM public.platform_admin_audit_logs`)
    );
    assert.equal(ownerAuditCheck.rows.length, 0, 'Non-admin must see zero platform audit logs');

    // 4) Founder immutability trigger blocks demotion or deletion while user exists
    await assert.rejects(
      () => db.query(`UPDATE public.platform_admins SET is_active = false WHERE user_id = $1`, [founderId]),
      /cannot be demoted|deactivated|replaced/i
    );
    await assert.rejects(
      () => db.query(`DELETE FROM public.platform_admins WHERE user_id = $1`, [founderId]),
      /cannot be removed/i
    );

    // 5) Platform owner publishes announcement, updates settings, and fetches full real overview
    await asUser(db, founderId, (tx) =>
      tx.query(`SELECT public.admin_manage_announcement(NULL, 'Scheduled Maintenance', 'Zero-downtime upgrade tonight', 'info', 'all_restaurants', true, NULL)`)
    );
    await asUser(db, founderId, (tx) =>
      tx.query(`SELECT public.admin_update_platform_settings('SCANZA', 'support@scanza.app', 14, false, true, true, true, 18.00, 5, 'test')`)
    );
    const memberAnnouncements = await asUser(db, USERS.ownerA, (tx) =>
      tx.query(`SELECT title, severity FROM public.platform_announcements`)
    );
    assert.equal(memberAnnouncements.rows.length, 1);

    const overviewRes = (await asUser(db, founderId, (tx) =>
      tx.query(`SELECT public.admin_get_platform_overview() AS res`)
    )).rows[0].res;
    assert.equal(overviewRes.summary.verifiedOwnerEmail, 'yashpal4704@gmail.com');
    assert.ok(overviewRes.summary.totalRestaurants >= 3);
    assert.ok(overviewRes.summary.totalUsers >= 3);
    assert.ok(overviewRes.summary.activeStaffCount >= 1);
    assert.ok(overviewRes.restaurants.length >= 3);
    assert.ok(overviewRes.restaurants.every((r) => typeof r.ownerEmail === 'string' && !('password' in r)));
    assert.ok(overviewRes.auditLogs.length >= 2, 'Sensitive owner actions must be persisted in audit logs');
    assert.equal(overviewRes.announcements.length, 1);
  });

  await db.close();
});
