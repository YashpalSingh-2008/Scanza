-- ============================================================================
-- SCANZA Phase 2 Migration 0004: Payments, Staff Invites, Inventory,
-- Suppliers, Reservations, CRM, Marketing, Integrations & Support Tickets
-- Target: PostgreSQL 15+ / Supabase (Strictly forward-only)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. POS Payment Transactions, Subscription Invoices & Webhook Idempotency
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  order_id uuid,
  order_number text NOT NULL DEFAULT '',
  table_number text NOT NULL DEFAULT '',
  payment_method text NOT NULL CHECK (payment_method IN ('UPI', 'Card', 'Cash', 'Online')),
  amount numeric(10,2) NOT NULL CHECK (amount >= 0),
  tax_amount numeric(10,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  reference_code text NOT NULL,
  status text NOT NULL DEFAULT 'settled' CHECK (status IN ('pending', 'settled', 'failed', 'refunded')),
  recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  refunded_at timestamptz,
  refund_reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_payment_transactions_order_same_rest
    FOREIGN KEY (order_id, restaurant_id) REFERENCES public.orders(id, restaurant_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_rest_created
  ON public.payment_transactions(restaurant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_order
  ON public.payment_transactions(order_id);

DROP TRIGGER IF EXISTS trg_payment_transactions_updated_at ON public.payment_transactions;
CREATE TRIGGER trg_payment_transactions_updated_at
  BEFORE UPDATE ON public.payment_transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.subscription_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES public.subscriptions(id) ON DELETE SET NULL,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE RESTRICT,
  plan_slug text NOT NULL CHECK (plan_slug IN ('starter', 'growth', 'enterprise')),
  billing_cycle text NOT NULL CHECK (billing_cycle IN ('monthly', 'annual')),
  amount_inr numeric(10,2) NOT NULL CHECK (amount_inr >= 0),
  currency text NOT NULL DEFAULT 'INR' CHECK (currency IN ('INR', 'USD')),
  provider text NOT NULL DEFAULT 'razorpay' CHECK (provider IN ('razorpay', 'manual_admin')),
  provider_order_id text UNIQUE,
  provider_payment_id text UNIQUE,
  provider_signature_verified boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'paid', 'failed', 'refunded', 'cancelled')),
  initiated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  paid_at timestamptz,
  failure_reason text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_subscription_invoices_rest_created
  ON public.subscription_invoices(restaurant_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_subscription_invoices_updated_at ON public.subscription_invoices;
CREATE TRIGGER trg_subscription_invoices_updated_at
  BEFORE UPDATE ON public.subscription_invoices
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'razorpay',
  event_id text NOT NULL UNIQUE,
  event_type text NOT NULL,
  signature_verified boolean NOT NULL DEFAULT false,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  processed_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- ----------------------------------------------------------------------------
-- 2. Staff Invitations & Staff Shifts
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.staff_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (char_length(trim(email)) BETWEEN 3 AND 160),
  full_name text NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 1 AND 120),
  phone text NOT NULL DEFAULT '',
  role text NOT NULL CHECK (role IN ('manager', 'waiter', 'kitchen_staff')),
  zone text NOT NULL DEFAULT 'Main Dining',
  shift text NOT NULL DEFAULT 'Full Day',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'revoked', 'expired')),
  invite_token text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(24), 'hex'),
  invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  invited_by_name text NOT NULL DEFAULT '',
  accepted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL DEFAULT (timezone('utc', now()) + interval '7 days'),
  responded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_invitations_pending_email
  ON public.staff_invitations(restaurant_id, lower(email))
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_staff_invitations_email_status
  ON public.staff_invitations(lower(email), status);

DROP TRIGGER IF EXISTS trg_staff_invitations_updated_at ON public.staff_invitations;
CREATE TRIGGER trg_staff_invitations_updated_at
  BEFORE UPDATE ON public.staff_invitations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.staff_shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  member_id uuid,
  staff_name text NOT NULL CHECK (char_length(trim(staff_name)) BETWEEN 1 AND 120),
  role text NOT NULL DEFAULT 'Waiter',
  shift_date date NOT NULL DEFAULT CURRENT_DATE,
  start_time text NOT NULL DEFAULT '10:00',
  end_time text NOT NULL DEFAULT '18:00',
  zone text NOT NULL DEFAULT 'Main Dining',
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'active', 'completed', 'missed')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_staff_shifts_member_same_rest
    FOREIGN KEY (member_id, restaurant_id) REFERENCES public.restaurant_members(id, restaurant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_staff_shifts_rest_date
  ON public.staff_shifts(restaurant_id, shift_date DESC);

DROP TRIGGER IF EXISTS trg_staff_shifts_updated_at ON public.staff_shifts;
CREATE TRIGGER trg_staff_shifts_updated_at
  BEFORE UPDATE ON public.staff_shifts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Suppliers, Inventory & Purchase Orders
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  category text NOT NULL DEFAULT 'Produce & Grocery',
  phone text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  lead_time_days integer NOT NULL DEFAULT 2 CHECK (lead_time_days BETWEEN 0 AND 90),
  status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Preferred', 'Paused')),
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_suppliers_id_rest UNIQUE (id, restaurant_id)
);

CREATE INDEX IF NOT EXISTS idx_suppliers_rest_status
  ON public.suppliers(restaurant_id, status);

DROP TRIGGER IF EXISTS trg_suppliers_updated_at ON public.suppliers;
CREATE TRIGGER trg_suppliers_updated_at
  BEFORE UPDATE ON public.suppliers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.inventory_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  sku text NOT NULL DEFAULT '',
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  category text NOT NULL DEFAULT 'General',
  unit text NOT NULL DEFAULT 'kg' CHECK (char_length(trim(unit)) BETWEEN 1 AND 24),
  current_qty numeric(12,3) NOT NULL DEFAULT 0 CHECK (current_qty >= 0),
  reorder_level numeric(12,3) NOT NULL DEFAULT 5 CHECK (reorder_level >= 0),
  unit_cost numeric(10,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  supplier_id uuid,
  supplier_name text NOT NULL DEFAULT '',
  last_restocked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_inventory_items_id_rest UNIQUE (id, restaurant_id),
  CONSTRAINT fk_inventory_items_supplier_same_rest
    FOREIGN KEY (supplier_id, restaurant_id) REFERENCES public.suppliers(id, restaurant_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_inventory_items_rest_name
  ON public.inventory_items(restaurant_id, name);

DROP TRIGGER IF EXISTS trg_inventory_items_updated_at ON public.inventory_items;
CREATE TRIGGER trg_inventory_items_updated_at
  BEFORE UPDATE ON public.inventory_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  inventory_item_id uuid NOT NULL,
  movement_type text NOT NULL CHECK (movement_type IN ('restock', 'usage', 'waste', 'adjustment', 'po_receipt')),
  qty_delta numeric(12,3) NOT NULL,
  qty_after numeric(12,3) NOT NULL CHECK (qty_after >= 0),
  reason text NOT NULL DEFAULT '',
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_name text NOT NULL DEFAULT 'System',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_inventory_movements_item_same_rest
    FOREIGN KEY (inventory_item_id, restaurant_id) REFERENCES public.inventory_items(id, restaurant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_item_created
  ON public.inventory_movements(inventory_item_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  po_number text NOT NULL,
  supplier_id uuid,
  supplier_name text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'ordered' CHECK (status IN ('draft', 'ordered', 'received', 'cancelled')),
  total_cost numeric(12,2) NOT NULL DEFAULT 0 CHECK (total_cost >= 0),
  expected_date date,
  received_at timestamptz,
  notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_purchase_orders_rest_number UNIQUE (restaurant_id, po_number),
  CONSTRAINT uq_purchase_orders_id_rest UNIQUE (id, restaurant_id),
  CONSTRAINT fk_purchase_orders_supplier_same_rest
    FOREIGN KEY (supplier_id, restaurant_id) REFERENCES public.suppliers(id, restaurant_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_purchase_orders_rest_status
  ON public.purchase_orders(restaurant_id, status, created_at DESC);

DROP TRIGGER IF EXISTS trg_purchase_orders_updated_at ON public.purchase_orders;
CREATE TRIGGER trg_purchase_orders_updated_at
  BEFORE UPDATE ON public.purchase_orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.purchase_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  purchase_order_id uuid NOT NULL,
  inventory_item_id uuid,
  item_name text NOT NULL,
  quantity numeric(12,3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL DEFAULT 'kg',
  unit_cost numeric(10,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  line_total numeric(12,2) NOT NULL DEFAULT 0 CHECK (line_total >= 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_po_items_po_same_rest
    FOREIGN KEY (purchase_order_id, restaurant_id) REFERENCES public.purchase_orders(id, restaurant_id) ON DELETE CASCADE,
  CONSTRAINT fk_po_items_inv_same_rest
    FOREIGN KEY (inventory_item_id, restaurant_id) REFERENCES public.inventory_items(id, restaurant_id) ON DELETE SET NULL
);

-- ----------------------------------------------------------------------------
-- 4. Reservations
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  table_id uuid,
  table_number text NOT NULL DEFAULT '',
  guest_name text NOT NULL CHECK (char_length(trim(guest_name)) BETWEEN 1 AND 120),
  guest_phone text NOT NULL DEFAULT '',
  party_size integer NOT NULL CHECK (party_size BETWEEN 1 AND 40),
  reservation_time timestamptz NOT NULL,
  duration_mins integer NOT NULL DEFAULT 90 CHECK (duration_mins BETWEEN 15 AND 360),
  zone text NOT NULL DEFAULT 'Main Dining',
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'seated', 'completed', 'cancelled', 'no_show')),
  notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_reservations_table_same_rest
    FOREIGN KEY (table_id, restaurant_id) REFERENCES public.dining_tables(id, restaurant_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_reservations_rest_time
  ON public.reservations(restaurant_id, reservation_time DESC);

DROP TRIGGER IF EXISTS trg_reservations_updated_at ON public.reservations;
CREATE TRIGGER trg_reservations_updated_at
  BEFORE UPDATE ON public.reservations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Customers, Marketing Campaigns & Integrations
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  phone text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  visits_count integer NOT NULL DEFAULT 1 CHECK (visits_count >= 0),
  total_spent numeric(12,2) NOT NULL DEFAULT 0 CHECK (total_spent >= 0),
  loyalty_points integer NOT NULL DEFAULT 0 CHECK (loyalty_points >= 0),
  segment text NOT NULL DEFAULT 'Regular' CHECK (segment IN ('VIP', 'Regular', 'New', 'At Risk')),
  last_visit_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_customers_rest_segment
  ON public.customers(restaurant_id, segment, last_visit_at DESC);

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.marketing_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  channel text NOT NULL CHECK (channel IN ('SMS', 'Email', 'WhatsApp', 'QR Banner')),
  audience text NOT NULL DEFAULT 'All Guests',
  message_template text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Active', 'Scheduled', 'Paused')),
  reach_count integer NOT NULL DEFAULT 0 CHECK (reach_count >= 0),
  redemptions_count integer NOT NULL DEFAULT 0 CHECK (redemptions_count >= 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

DROP TRIGGER IF EXISTS trg_marketing_campaigns_updated_at ON public.marketing_campaigns;
CREATE TRIGGER trg_marketing_campaigns_updated_at
  BEFORE UPDATE ON public.marketing_campaigns
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.restaurant_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  integration_key text NOT NULL CHECK (char_length(trim(integration_key)) BETWEEN 2 AND 64),
  name text NOT NULL,
  category text NOT NULL DEFAULT 'Operations',
  description text NOT NULL DEFAULT '',
  connected boolean NOT NULL DEFAULT false,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_synced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_rest_integrations_key UNIQUE (restaurant_id, integration_key)
);

DROP TRIGGER IF EXISTS trg_restaurant_integrations_updated_at ON public.restaurant_integrations;
CREATE TRIGGER trg_restaurant_integrations_updated_at
  BEFORE UPDATE ON public.restaurant_integrations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. Support Tickets & Thread Messages
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  restaurant_name text NOT NULL DEFAULT '',
  owner_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  owner_name text NOT NULL DEFAULT '',
  owner_email text NOT NULL DEFAULT '',
  subject text NOT NULL CHECK (char_length(trim(subject)) BETWEEN 3 AND 160),
  category text NOT NULL DEFAULT 'Technical' CHECK (
    category IN ('Technical', 'Billing & Subscription', 'QR & Menu', 'Onboarding', 'Moderation')
  ),
  priority text NOT NULL DEFAULT 'Medium' CHECK (priority IN ('Low', 'Medium', 'High')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
  message text NOT NULL CHECK (char_length(trim(message)) BETWEEN 5 AND 3000),
  admin_reply text,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_rest_status
  ON public.support_tickets(restaurant_id, status, created_at DESC);

DROP TRIGGER IF EXISTS trg_support_tickets_updated_at ON public.support_tickets;
CREATE TRIGGER trg_support_tickets_updated_at
  BEFORE UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION private.protect_support_tickets_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
BEGIN
  IF auth.role() = 'service_role' OR pg_trigger_depth() > 0 THEN
    -- Keep pg_trigger_depth check strict: only bypass inside trusted SECURITY DEFINER routines
    NULL;
  END IF;

  IF auth.role() = 'service_role' OR private.is_platform_admin(auth.uid()) THEN
    RETURN NEW;
  END IF;

  -- Tenant owners/managers may create tickets as open with no admin reply,
  -- and cannot alter admin_reply/status/resolved_at directly.
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'open' OR NEW.admin_reply IS NOT NULL OR NEW.resolved_at IS NOT NULL THEN
      RAISE EXCEPTION 'Only platform administrators can set support ticket resolution or replies';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.admin_reply IS DISTINCT FROM OLD.admin_reply
     OR NEW.resolved_at IS DISTINCT FROM OLD.resolved_at THEN
    RAISE EXCEPTION 'Only platform administrators can update ticket status or admin replies';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_support_tickets_columns ON public.support_tickets;
CREATE TRIGGER trg_protect_support_tickets_columns
  BEFORE INSERT OR UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION private.protect_support_tickets_columns();

CREATE TABLE IF NOT EXISTS public.support_ticket_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  sender_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  sender_name text NOT NULL DEFAULT '',
  sender_role text NOT NULL DEFAULT 'restaurant' CHECK (sender_role IN ('restaurant', 'platform_admin')),
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 3000),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- ----------------------------------------------------------------------------
-- 7. Mandatory RLS + FORCE ROW LEVEL SECURITY & Strict Tenant Policies
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_tbl text;
  v_tables text[] := ARRAY[
    'payment_transactions',
    'subscription_invoices',
    'payment_webhook_events',
    'staff_invitations',
    'staff_shifts',
    'suppliers',
    'inventory_items',
    'inventory_movements',
    'purchase_orders',
    'purchase_order_items',
    'reservations',
    'customers',
    'marketing_campaigns',
    'restaurant_integrations',
    'support_tickets',
    'support_ticket_messages'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_tables
  LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', v_tbl);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', v_tbl);
  END LOOP;
END
$$;

-- Least-privilege table grants to authenticated (enforced further by FORCE RLS + policies)
GRANT SELECT ON
  public.payment_transactions,
  public.subscription_invoices,
  public.payment_webhook_events,
  public.staff_invitations,
  public.inventory_movements
TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.staff_shifts,
  public.suppliers,
  public.inventory_items,
  public.purchase_orders,
  public.purchase_order_items,
  public.reservations,
  public.customers,
  public.marketing_campaigns,
  public.restaurant_integrations,
  public.support_tickets,
  public.support_ticket_messages
TO authenticated;

-- Payment Transactions & Subscription Invoices (SELECT tenant/admin only; writes via RPC/service_role)
DROP POLICY IF EXISTS payment_transactions_select ON public.payment_transactions;
CREATE POLICY payment_transactions_select ON public.payment_transactions
  FOR SELECT TO authenticated
  USING (public.is_restaurant_member(restaurant_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS subscription_invoices_select ON public.subscription_invoices;
CREATE POLICY subscription_invoices_select ON public.subscription_invoices
  FOR SELECT TO authenticated
  USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']) OR public.is_platform_admin());

DROP POLICY IF EXISTS payment_webhook_events_admin_select ON public.payment_webhook_events;
CREATE POLICY payment_webhook_events_admin_select ON public.payment_webhook_events
  FOR SELECT TO authenticated
  USING (public.is_platform_admin());

-- Staff Invitations (Owner/manager can view tenant invites; invited user sees only via RPC)
DROP POLICY IF EXISTS staff_invitations_select_managers ON public.staff_invitations;
CREATE POLICY staff_invitations_select_managers ON public.staff_invitations
  FOR SELECT TO authenticated
  USING (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    OR public.is_platform_admin()
  );

-- Staff Shifts
DROP POLICY IF EXISTS staff_shifts_select ON public.staff_shifts;
CREATE POLICY staff_shifts_select ON public.staff_shifts
  FOR SELECT TO authenticated
  USING (public.is_restaurant_member(restaurant_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS staff_shifts_write ON public.staff_shifts;
CREATE POLICY staff_shifts_write ON public.staff_shifts
  FOR ALL TO authenticated
  USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']))
  WITH CHECK (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']));

-- Suppliers
DROP POLICY IF EXISTS suppliers_select ON public.suppliers;
CREATE POLICY suppliers_select ON public.suppliers
  FOR SELECT TO authenticated
  USING (public.is_restaurant_member(restaurant_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS suppliers_write ON public.suppliers;
CREATE POLICY suppliers_write ON public.suppliers
  FOR ALL TO authenticated
  USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']))
  WITH CHECK (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']));

-- Inventory Items & Movements
DROP POLICY IF EXISTS inventory_items_select ON public.inventory_items;
CREATE POLICY inventory_items_select ON public.inventory_items
  FOR SELECT TO authenticated
  USING (public.is_restaurant_member(restaurant_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS inventory_items_insert_delete ON public.inventory_items;
CREATE POLICY inventory_items_insert_delete ON public.inventory_items
  FOR ALL TO authenticated
  USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']))
  WITH CHECK (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']));

DROP POLICY IF EXISTS inventory_movements_select ON public.inventory_movements;
CREATE POLICY inventory_movements_select ON public.inventory_movements
  FOR SELECT TO authenticated
  USING (public.is_restaurant_member(restaurant_id) OR public.is_platform_admin());

-- Purchase Orders & Items
DROP POLICY IF EXISTS purchase_orders_select ON public.purchase_orders;
CREATE POLICY purchase_orders_select ON public.purchase_orders
  FOR SELECT TO authenticated
  USING (public.is_restaurant_member(restaurant_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS purchase_orders_write ON public.purchase_orders;
CREATE POLICY purchase_orders_write ON public.purchase_orders
  FOR ALL TO authenticated
  USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']))
  WITH CHECK (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']));

DROP POLICY IF EXISTS purchase_order_items_select ON public.purchase_order_items;
CREATE POLICY purchase_order_items_select ON public.purchase_order_items
  FOR SELECT TO authenticated
  USING (public.is_restaurant_member(restaurant_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS purchase_order_items_write ON public.purchase_order_items;
CREATE POLICY purchase_order_items_write ON public.purchase_order_items
  FOR ALL TO authenticated
  USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']))
  WITH CHECK (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']));

-- Reservations
DROP POLICY IF EXISTS reservations_select ON public.reservations;
CREATE POLICY reservations_select ON public.reservations
  FOR SELECT TO authenticated
  USING (public.is_restaurant_member(restaurant_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS reservations_write ON public.reservations;
CREATE POLICY reservations_write ON public.reservations
  FOR ALL TO authenticated
  USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager', 'waiter']))
  WITH CHECK (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager', 'waiter']));

-- Customers, Campaigns & Integrations (Strictly owner/manager + platform admin; never exposed to kitchen/waiter/public)
DROP POLICY IF EXISTS customers_select ON public.customers;
CREATE POLICY customers_select ON public.customers
  FOR SELECT TO authenticated
  USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']) OR public.is_platform_admin());

DROP POLICY IF EXISTS customers_write ON public.customers;
CREATE POLICY customers_write ON public.customers
  FOR ALL TO authenticated
  USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']))
  WITH CHECK (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']));

DROP POLICY IF EXISTS marketing_campaigns_select ON public.marketing_campaigns;
CREATE POLICY marketing_campaigns_select ON public.marketing_campaigns
  FOR SELECT TO authenticated
  USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']) OR public.is_platform_admin());

DROP POLICY IF EXISTS marketing_campaigns_write ON public.marketing_campaigns;
CREATE POLICY marketing_campaigns_write ON public.marketing_campaigns
  FOR ALL TO authenticated
  USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']))
  WITH CHECK (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']));

DROP POLICY IF EXISTS restaurant_integrations_select ON public.restaurant_integrations;
CREATE POLICY restaurant_integrations_select ON public.restaurant_integrations
  FOR SELECT TO authenticated
  USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']) OR public.is_platform_admin());

DROP POLICY IF EXISTS restaurant_integrations_write ON public.restaurant_integrations;
CREATE POLICY restaurant_integrations_write ON public.restaurant_integrations
  FOR ALL TO authenticated
  USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']))
  WITH CHECK (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']));

-- Support Tickets & Messages
DROP POLICY IF EXISTS support_tickets_select ON public.support_tickets;
CREATE POLICY support_tickets_select ON public.support_tickets
  FOR SELECT TO authenticated
  USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']) OR public.is_platform_admin());

DROP POLICY IF EXISTS support_tickets_insert ON public.support_tickets;
CREATE POLICY support_tickets_insert ON public.support_tickets
  FOR INSERT TO authenticated
  WITH CHECK (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']));

DROP POLICY IF EXISTS support_tickets_update_admin ON public.support_tickets;
CREATE POLICY support_tickets_update_admin ON public.support_tickets
  FOR UPDATE TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

DROP POLICY IF EXISTS support_ticket_messages_select ON public.support_ticket_messages;
CREATE POLICY support_ticket_messages_select ON public.support_ticket_messages
  FOR SELECT TO authenticated
  USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']) OR public.is_platform_admin());

DROP POLICY IF EXISTS support_ticket_messages_insert ON public.support_ticket_messages;
CREATE POLICY support_ticket_messages_insert ON public.support_ticket_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']) AND sender_role = 'restaurant')
    OR (public.is_platform_admin() AND sender_role = 'platform_admin')
  );

-- ----------------------------------------------------------------------------
-- 8. Extend Realtime Publication Safely
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_tbl text;
  v_rt_tables text[] := ARRAY[
    'payment_transactions',
    'subscription_invoices',
    'staff_invitations',
    'staff_shifts',
    'inventory_items',
    'reservations',
    'support_tickets',
    'support_ticket_messages'
  ];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_tbl IN ARRAY v_rt_tables
    LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = v_tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_tbl);
      END IF;
    END LOOP;
  END IF;
END
$$;
