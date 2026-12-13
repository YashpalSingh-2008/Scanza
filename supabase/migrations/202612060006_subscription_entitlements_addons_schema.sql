-- ============================================================================
-- SCANZA Phase 3 Migration 0006: Centralized Subscriptions, Plan Configs,
-- Feature Entitlement Matrix, Resource Limits, Add-ons & Lifecycle Ledger
-- Target: PostgreSQL 15+ / Supabase (Strictly forward-only & non-destructive)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Extend public.plans for 4 Configurable Tiers + Arbitrary Custom Plans
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'plans'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%slug%'
  LOOP
    EXECUTE format('ALTER TABLE public.plans DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END
$$;

ALTER TABLE public.plans
  ADD CONSTRAINT plans_slug_format_check
  CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,40}$');

ALTER TABLE public.plans
  ADD COLUMN IF NOT EXISTS display_order integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS is_custom_pricing boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS trial_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS grace_period_days integer NOT NULL DEFAULT 3 CHECK (grace_period_days BETWEEN 0 AND 30),
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Ensure starter / growth / pro / enterprise all exist and have complete limits shape
-- Existing rows retain their customized prices & copy; missing limit keys are filled safely.
INSERT INTO public.plans (
  name, slug, description, monthly_price, yearly_price,
  features, limits, trial_days, trial_enabled, highlighted, is_active,
  display_order, is_public, is_custom_pricing, grace_period_days
)
VALUES
  (
    'Starter',
    'starter',
    'Small restaurants and cafes launching digital menus, table QR ordering, and real-time order workflows.',
    799.00,
    7990.00,
    '["Digital restaurant menu & table QRs", "QR-based ordering (0% commission)", "Menu, categories & item availability", "Real-time order queue & table board", "Verified post-meal reviews"]'::jsonb,
    '{"max_tables": 10, "max_monthly_orders": 1000, "max_staff": 2, "max_outlets": 1, "max_storage_mb": 250, "max_menu_items": 80, "max_reservations": 100}'::jsonb,
    14, true, false, true, 1, true, false, 3
  ),
  (
    'Growth',
    'growth',
    'Growing restaurants and bistros running full floor orchestration with KDS, Waiter Display & staff shifts.',
    1499.00,
    14990.00,
    '["Kitchen Display System (KDS) & Waiter Display", "Menu modifiers, customizations & schedules", "Staff management, invitations & shifts", "Table reservations & basic analytics", "Pantry inventory tracking"]'::jsonb,
    '{"max_tables": 30, "max_monthly_orders": 3000, "max_staff": 8, "max_outlets": 1, "max_storage_mb": 1024, "max_menu_items": 250, "max_reservations": 500}'::jsonb,
    14, true, true, true, 2, true, false, 5
  ),
  (
    'Pro',
    'pro',
    'Established high-volume venues needing advanced analytics, CRM, loyalty, suppliers & custom branding.',
    2499.00,
    24990.00,
    '["Advanced analytics & demand forecasting", "Suppliers & purchase orders", "Customer CRM, loyalty & promo campaigns", "Exportable CSV reports & custom branding", "Priority support SLA"]'::jsonb,
    '{"max_tables": 75, "max_monthly_orders": 10000, "max_staff": 20, "max_outlets": 2, "max_storage_mb": 4096, "max_menu_items": null, "max_reservations": null}'::jsonb,
    14, true, false, true, 3, true, false, 7
  ),
  (
    'Enterprise',
    'enterprise',
    'Hospitality groups, franchises & multi-outlet operators requiring custom integrations and scale.',
    4999.00,
    49990.00,
    '["Multi-outlet restaurant operations", "Unlimited tables, orders, staff & storage", "Custom integrations & custom domain", "Dedicated support & governance audit logs"]'::jsonb,
    '{"max_tables": null, "max_monthly_orders": null, "max_staff": null, "max_outlets": null, "max_storage_mb": null, "max_menu_items": null, "max_reservations": null}'::jsonb,
    14, true, false, true, 4, true, true, 14
  )
ON CONFLICT (slug) DO UPDATE
  SET display_order = CASE public.plans.slug
        WHEN 'starter' THEN 1
        WHEN 'growth' THEN 2
        WHEN 'pro' THEN 3
        WHEN 'enterprise' THEN 4
        ELSE public.plans.display_order
      END,
      limits = jsonb_strip_nulls(
        jsonb_build_object(
          'max_tables', public.plans.limits -> 'max_tables',
          'max_monthly_orders', COALESCE(public.plans.limits -> 'max_monthly_orders', CASE public.plans.slug WHEN 'starter' THEN '1000'::jsonb WHEN 'growth' THEN '3000'::jsonb WHEN 'pro' THEN '10000'::jsonb ELSE 'null'::jsonb END),
          'max_staff', COALESCE(public.plans.limits -> 'max_staff', 'null'::jsonb),
          'max_outlets', COALESCE(public.plans.limits -> 'max_outlets', CASE public.plans.slug WHEN 'enterprise' THEN 'null'::jsonb WHEN 'pro' THEN '2'::jsonb ELSE '1'::jsonb END),
          'max_storage_mb', COALESCE(public.plans.limits -> 'max_storage_mb', CASE public.plans.slug WHEN 'starter' THEN '250'::jsonb WHEN 'growth' THEN '1024'::jsonb WHEN 'pro' THEN '4096'::jsonb ELSE 'null'::jsonb END),
          'max_menu_items', public.plans.limits -> 'max_menu_items',
          'max_reservations', COALESCE(public.plans.limits -> 'max_reservations', CASE public.plans.slug WHEN 'starter' THEN '100'::jsonb WHEN 'growth' THEN '500'::jsonb ELSE 'null'::jsonb END)
        )
      )
      -- Keep null limits explicitly present for unlimited keys
      || CASE public.plans.slug
           WHEN 'enterprise' THEN '{"max_tables": null, "max_monthly_orders": null, "max_staff": null, "max_outlets": null, "max_storage_mb": null, "max_menu_items": null, "max_reservations": null}'::jsonb
           ELSE '{}'::jsonb
         END;

-- Prevent accidental unsafe deletion of plans referenced by existing subscriptions
CREATE OR REPLACE FUNCTION private.prevent_referenced_plan_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.subscriptions WHERE plan_id = OLD.id OR scheduled_plan_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.subscription_invoices WHERE plan_id = OLD.id) THEN
    RAISE EXCEPTION 'Cannot delete plan "%" because historical or active subscriptions reference it. Archive the plan instead.', OLD.slug;
  END IF;
  RETURN OLD;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Extend public.subscriptions & public.subscription_invoices Lifecycle States
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'subscriptions'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END
$$;

ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_lifecycle_status_check
  CHECK (status IN ('trialing', 'pending_payment', 'active', 'past_due', 'grace_period', 'cancelled', 'expired', 'suspended'));

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS grace_period_ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS scheduled_plan_id uuid REFERENCES public.plans(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS scheduled_billing_cycle text CHECK (scheduled_billing_cycle IS NULL OR scheduled_billing_cycle IN ('monthly', 'annual')),
  ADD COLUMN IF NOT EXISTS scheduled_change_at timestamptz,
  ADD COLUMN IF NOT EXISTS suspended_at timestamptz,
  ADD COLUMN IF NOT EXISTS suspension_reason text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS grace_days_override integer CHECK (grace_days_override IS NULL OR (grace_days_override BETWEEN 0 AND 30));

DROP TRIGGER IF EXISTS trg_prevent_referenced_plan_delete ON public.plans;
CREATE TRIGGER trg_prevent_referenced_plan_delete
  BEFORE DELETE ON public.plans
  FOR EACH ROW EXECUTE FUNCTION private.prevent_referenced_plan_delete();

-- Relax subscription_invoices plan_slug constraint safely
DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'subscription_invoices'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%plan_slug%'
  LOOP
    EXECUTE format('ALTER TABLE public.subscription_invoices DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END
$$;

ALTER TABLE public.subscription_invoices
  ADD CONSTRAINT subscription_invoices_plan_slug_format_check
  CHECK (plan_slug ~ '^[a-z0-9][a-z0-9-]{1,40}$');

ALTER TABLE public.subscription_invoices
  ADD COLUMN IF NOT EXISTS invoice_type text NOT NULL DEFAULT 'subscription'
    CHECK (invoice_type IN ('subscription', 'upgrade', 'renewal', 'addon'));

-- ----------------------------------------------------------------------------
-- 3. Feature Catalog & Configurable Plan-Feature Matrix
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subscription_features (
  key text PRIMARY KEY CHECK (key ~ '^[a-z0-9_]{2,64}$'),
  name text NOT NULL,
  category text NOT NULL CHECK (
    category IN (
      'Ordering & Menu',
      'Operations & Displays',
      'Analytics & Insights',
      'Inventory & Procurement',
      'Guest CRM & Growth',
      'Platform & Scale'
    )
  ),
  description text NOT NULL DEFAULT '',
  display_order integer NOT NULL DEFAULT 1,
  is_implemented boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

INSERT INTO public.subscription_features (key, name, category, description, display_order)
VALUES
  ('qr_menu', 'Digital QR Menu', 'Ordering & Menu', 'Mobile web QR menu per dining table.', 1),
  ('qr_ordering', 'QR Table Ordering', 'Ordering & Menu', 'Guest cart checkout and real-time order tracking.', 2),
  ('menu_management', 'Menu & Category Manager', 'Ordering & Menu', 'Create, edit, duplicate, and toggle live dish availability.', 3),
  ('menu_customizations', 'Menu Modifiers & Add-ons', 'Ordering & Menu', 'Configurable single/multi option groups and spice levels.', 4),
  ('menu_scheduling', 'Timed Menu Availability', 'Ordering & Menu', 'Restrict menu item visibility by time window and day.', 5),
  ('table_management', 'Floor Tables & QR Generation', 'Operations & Displays', 'Table zones, capacities, SVG/PNG QRs, and token rotation.', 6),
  ('manual_orders', 'POS Manual / Walk-In Orders', 'Operations & Displays', 'Waiter and manager order entry from the dashboard.', 7),
  ('order_management', 'Order Queue & Lifecycle', 'Operations & Displays', 'Accept, advance status, prioritize rush orders, and complete.', 8),
  ('billing_pos', 'Check Settlement & Refunds', 'Operations & Displays', 'Order bill settlement, transaction ledger, and refund control.', 9),
  ('kitchen_display', 'Kitchen Display System (KDS)', 'Operations & Displays', 'Live kitchen ticket board and per-item completion sync.', 10),
  ('waiter_display', 'Waiter Floor Display', 'Operations & Displays', 'Real-time call bells, bill requests, and ready pickups.', 11),
  ('staff_display', 'Staff Operations Terminal', 'Operations & Displays', 'Manager & floor staff console for requests and tasks.', 12),
  ('staff_management', 'Staff Directory & Roles', 'Operations & Displays', 'Manage staff profiles, roles, and workspace access.', 13),
  ('staff_invitations', 'Verified Staff Invitations', 'Operations & Displays', 'Email-bound workspace invitations with accept/revoke flow.', 14),
  ('staff_shifts', 'Shift Roster & Attendance', 'Operations & Displays', 'Schedule staff shifts and track active/completed status.', 15),
  ('basic_analytics', 'Basic Revenue & Order KPIs', 'Analytics & Insights', 'Daily order velocity, AOV, and top dishes summary.', 16),
  ('advanced_analytics', 'Advanced Analytics & Forecasting', 'Analytics & Insights', 'Multi-day database trend curves and demand forecasting.', 17),
  ('csv_exports', 'Exportable CSV Reports', 'Analytics & Insights', 'Download orders, menu performance, and payment CSV reports.', 18),
  ('inventory_management', 'Pantry Inventory & Stock Ledger', 'Inventory & Procurement', 'Live stock quantities, par thresholds, and atomic adjustments.', 19),
  ('suppliers_purchasing', 'Suppliers & Purchase Orders', 'Inventory & Procurement', 'Vendor directory and atomic PO stock receiving.', 20),
  ('reservations', 'Table Reservations', 'Guest CRM & Growth', 'Time-window conflict-checked table bookings.', 21),
  ('customer_crm', 'Customer CRM Directory', 'Guest CRM & Growth', 'Guest profiles, visit counts, and lifetime spend tracking.', 22),
  ('verified_reviews', 'Verified Guest Reviews', 'Guest CRM & Growth', 'Order-verified post-meal ratings and manager replies.', 23),
  ('loyalty_program', 'Loyalty Points & Tier Rewards', 'Guest CRM & Growth', 'Points awarding and VIP/Gold/Silver/Bronze tiers.', 24),
  ('marketing_campaigns', 'Promo & Marketing Campaigns', 'Guest CRM & Growth', 'Promo banner campaigns and redemption status toggles.', 25),
  ('custom_branding', 'Custom Restaurant Branding', 'Platform & Scale', 'Upload restaurant logo, cover banner, and menu media.', 26),
  ('custom_integrations', 'Custom Integrations', 'Platform & Scale', 'Configure external POS, delivery, and webhook connectors.', 27),
  ('multi_outlet', 'Multi-Outlet Operations', 'Platform & Scale', 'Operate and switch across multiple restaurant branches.', 28),
  ('custom_domain', 'Custom Domain Mapping', 'Platform & Scale', 'Serve guest QR menus on your branded restaurant domain.', 29),
  ('priority_support', 'Priority Support Queue', 'Platform & Scale', 'Priority support SLA escalation with Platform Admin.', 30)
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.plan_features (
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  feature_key text NOT NULL REFERENCES public.subscription_features(key) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (plan_id, feature_key)
);

-- Seed initial configurable feature matrix across starter / growth / pro / enterprise
-- Platform Admin can toggle any feature per plan at any time via UI & RPC.
DO $$
DECLARE
  v_starter_id uuid;
  v_growth_id uuid;
  v_pro_id uuid;
  v_enterprise_id uuid;
  v_starter_keys text[] := ARRAY[
    'qr_menu','qr_ordering','menu_management','table_management','manual_orders',
    'order_management','billing_pos','verified_reviews','basic_analytics'
  ];
  v_growth_keys text[] := ARRAY[
    'qr_menu','qr_ordering','menu_management','menu_customizations','menu_scheduling',
    'table_management','manual_orders','order_management','billing_pos',
    'kitchen_display','waiter_display','staff_display','staff_management',
    'staff_invitations','staff_shifts','basic_analytics','inventory_management',
    'reservations','verified_reviews'
  ];
  v_pro_keys text[] := ARRAY[
    'qr_menu','qr_ordering','menu_management','menu_customizations','menu_scheduling',
    'table_management','manual_orders','order_management','billing_pos',
    'kitchen_display','waiter_display','staff_display','staff_management',
    'staff_invitations','staff_shifts','basic_analytics','advanced_analytics',
    'csv_exports','inventory_management','suppliers_purchasing','reservations',
    'customer_crm','verified_reviews','loyalty_program','marketing_campaigns',
    'custom_branding','priority_support'
  ];
  v_feat text;
BEGIN
  SELECT id INTO v_starter_id FROM public.plans WHERE slug = 'starter' LIMIT 1;
  SELECT id INTO v_growth_id FROM public.plans WHERE slug = 'growth' LIMIT 1;
  SELECT id INTO v_pro_id FROM public.plans WHERE slug = 'pro' LIMIT 1;
  SELECT id INTO v_enterprise_id FROM public.plans WHERE slug = 'enterprise' LIMIT 1;

  FOR v_feat IN SELECT key FROM public.subscription_features LOOP
    IF v_starter_id IS NOT NULL THEN
      INSERT INTO public.plan_features (plan_id, feature_key, enabled)
      VALUES (v_starter_id, v_feat, v_feat = ANY(v_starter_keys))
      ON CONFLICT (plan_id, feature_key) DO NOTHING;
    END IF;
    IF v_growth_id IS NOT NULL THEN
      INSERT INTO public.plan_features (plan_id, feature_key, enabled)
      VALUES (v_growth_id, v_feat, v_feat = ANY(v_growth_keys))
      ON CONFLICT (plan_id, feature_key) DO NOTHING;
    END IF;
    IF v_pro_id IS NOT NULL THEN
      INSERT INTO public.plan_features (plan_id, feature_key, enabled)
      VALUES (v_pro_id, v_feat, v_feat = ANY(v_pro_keys))
      ON CONFLICT (plan_id, feature_key) DO NOTHING;
    END IF;
    IF v_enterprise_id IS NOT NULL THEN
      INSERT INTO public.plan_features (plan_id, feature_key, enabled)
      VALUES (v_enterprise_id, v_feat, true)
      ON CONFLICT (plan_id, feature_key) DO NOTHING;
    END IF;
  END LOOP;
END
$$;

-- ----------------------------------------------------------------------------
-- 4. Configurable Subscription Add-ons & Restaurant Add-on Purchases
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.addons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,40}$'),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  description text NOT NULL DEFAULT '',
  addon_type text NOT NULL CHECK (addon_type IN ('resource_capacity', 'feature_unlock', 'service')),
  monthly_price numeric(10,2) NOT NULL CHECK (monthly_price >= 0),
  yearly_price numeric(10,2) NOT NULL CHECK (yearly_price >= 0),
  is_recurring boolean NOT NULL DEFAULT true,
  applicable_plan_slugs text[] NOT NULL DEFAULT ARRAY['starter', 'growth', 'pro', 'enterprise'],
  granted_feature_keys text[] NOT NULL DEFAULT ARRAY[]::text[],
  resource_deltas jsonb NOT NULL DEFAULT '{}'::jsonb,
  max_quantity_per_restaurant integer NOT NULL DEFAULT 10 CHECK (max_quantity_per_restaurant BETWEEN 1 AND 100),
  is_active boolean NOT NULL DEFAULT true,
  is_public boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

DROP TRIGGER IF EXISTS trg_addons_updated_at ON public.addons;
CREATE TRIGGER trg_addons_updated_at
  BEFORE UPDATE ON public.addons
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.addons (
  slug, name, description, addon_type, monthly_price, yearly_price, is_recurring,
  applicable_plan_slugs, granted_feature_keys, resource_deltas, max_quantity_per_restaurant, display_order
)
VALUES
  (
    'extra-staff-5',
    'Additional 5 Staff Seats',
    'Add 5 extra waiters, kitchen staff, or manager accounts to your team roster.',
    'resource_capacity',
    249.00, 2490.00, true,
    ARRAY['starter', 'growth', 'pro', 'enterprise'],
    ARRAY['staff_management', 'staff_invitations']::text[],
    '{"max_staff": 5}'::jsonb,
    20, 1
  ),
  (
    'extra-outlet',
    'Additional Restaurant Outlet',
    'Expand your owner workspace to launch and operate an extra dining outlet.',
    'resource_capacity',
    999.00, 9990.00, true,
    ARRAY['starter', 'growth', 'pro', 'enterprise'],
    ARRAY['multi_outlet']::text[],
    '{"max_outlets": 1}'::jsonb,
    25, 2
  ),
  (
    'extra-orders-2000',
    '+2,000 Monthly QR Orders',
    'Increase your monthly QR & manual order quota by 2,000 orders.',
    'resource_capacity',
    399.00, 3990.00, true,
    ARRAY['starter', 'growth', 'pro'],
    ARRAY[]::text[],
    '{"max_monthly_orders": 2000}'::jsonb,
    25, 3
  ),
  (
    'extra-storage-2gb',
    '+2 GB Media Storage',
    'Increase Supabase Storage quota for high-resolution dish photography and branding.',
    'resource_capacity',
    199.00, 1990.00, true,
    ARRAY['starter', 'growth', 'pro', 'enterprise'],
    ARRAY['custom_branding']::text[],
    '{"max_storage_mb": 2048}'::jsonb,
    10, 4
  ),
  (
    'advanced-reporting-addon',
    'Advanced Analytics & CSV Exports',
    'Unlock database trend curves, demand forecasting, and CSV financial exports.',
    'feature_unlock',
    499.00, 4990.00, true,
    ARRAY['starter', 'growth'],
    ARRAY['advanced_analytics', 'csv_exports']::text[],
    '{}'::jsonb,
    1, 5
  ),
  (
    'custom-domain-addon',
    'Custom Branded QR Domain',
    'Serve customer QR menus cleanly under your own restaurant domain.',
    'feature_unlock',
    299.00, 2990.00, true,
    ARRAY['starter', 'growth', 'pro', 'enterprise'],
    ARRAY['custom_domain', 'custom_branding']::text[],
    '{}'::jsonb,
    1, 6
  ),
  (
    'priority-support-addon',
    'Priority Support SLA',
    'Priority ticketing response queue directly with SCANZA specialists.',
    'feature_unlock',
    349.00, 3490.00, true,
    ARRAY['starter', 'growth'],
    ARRAY['priority_support']::text[],
    '{}'::jsonb,
    1, 7
  )
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.restaurant_addons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES public.subscriptions(id) ON DELETE SET NULL,
  addon_id uuid NOT NULL REFERENCES public.addons(id) ON DELETE RESTRICT,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  status text NOT NULL DEFAULT 'pending_payment'
    CHECK (status IN ('pending_payment', 'active', 'past_due', 'cancelled', 'expired')),
  billing_cycle text NOT NULL DEFAULT 'monthly'
    CHECK (billing_cycle IN ('monthly', 'annual', 'one_time')),
  unit_price_inr numeric(10,2) NOT NULL DEFAULT 0 CHECK (unit_price_inr >= 0),
  provider_order_id text,
  provider_payment_id text,
  started_at timestamptz,
  current_period_end timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_restaurant_addons_rest_status
  ON public.restaurant_addons(restaurant_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS uq_restaurant_addons_provider_order
  ON public.restaurant_addons(provider_order_id)
  WHERE provider_order_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_restaurant_addons_updated_at ON public.restaurant_addons;
CREATE TRIGGER trg_restaurant_addons_updated_at
  BEFORE UPDATE ON public.restaurant_addons
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.subscription_invoices
  ADD COLUMN IF NOT EXISTS addon_id uuid REFERENCES public.addons(id) ON DELETE SET NULL;

-- ----------------------------------------------------------------------------
-- 5. Storage Quota Tracking, Subscription Lifecycle Events & Usage Snapshots
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.restaurant_storage_objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  bucket_id text NOT NULL DEFAULT 'scanza-media',
  object_path text NOT NULL UNIQUE,
  mime_type text NOT NULL DEFAULT 'image/jpeg',
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_rest_storage_objects_rest
  ON public.restaurant_storage_objects(restaurant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.subscription_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES public.subscriptions(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (
    event_type IN (
      'trial_started',
      'activated',
      'upgraded',
      'downgrade_scheduled',
      'downgrade_applied',
      'renewed',
      'payment_failed',
      'grace_entered',
      'cancelled',
      'cancel_scheduled',
      'reactivated',
      'expired',
      'suspended',
      'restored',
      'addon_activated',
      'addon_cancelled',
      'addon_expired',
      'admin_override'
    )
  ),
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  from_status text,
  to_status text,
  from_plan_slug text,
  to_plan_slug text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_subscription_events_rest_created
  ON public.subscription_events(restaurant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.subscription_usage_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  orders_count integer NOT NULL DEFAULT 0 CHECK (orders_count >= 0),
  tables_count integer NOT NULL DEFAULT 0 CHECK (tables_count >= 0),
  staff_count integer NOT NULL DEFAULT 0 CHECK (staff_count >= 0),
  reservations_count integer NOT NULL DEFAULT 0 CHECK (reservations_count >= 0),
  storage_bytes bigint NOT NULL DEFAULT 0 CHECK (storage_bytes >= 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_sub_usage_snapshots_rest_period
  ON public.subscription_usage_snapshots(restaurant_id, period_end DESC);

-- ----------------------------------------------------------------------------
-- 6. Strict RLS + FORCE ROW LEVEL SECURITY & Least-Privilege Grants
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_tbl text;
  v_tables text[] := ARRAY[
    'subscription_features',
    'plan_features',
    'addons',
    'restaurant_addons',
    'restaurant_storage_objects',
    'subscription_events',
    'subscription_usage_snapshots'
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

GRANT SELECT ON
  public.subscription_features,
  public.plan_features,
  public.addons
TO anon, authenticated;

GRANT ALL ON
  public.subscription_features,
  public.plan_features,
  public.addons
TO authenticated;

GRANT SELECT ON
  public.restaurant_addons,
  public.restaurant_storage_objects,
  public.subscription_events,
  public.subscription_usage_snapshots
TO authenticated;

-- Features & Plan Features (Public read; Platform Admin write)
DROP POLICY IF EXISTS sub_features_select_all ON public.subscription_features;
CREATE POLICY sub_features_select_all ON public.subscription_features
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS sub_features_admin_write ON public.subscription_features;
CREATE POLICY sub_features_admin_write ON public.subscription_features
  FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

DROP POLICY IF EXISTS plan_features_select_public ON public.plan_features;
CREATE POLICY plan_features_select_public ON public.plan_features
  FOR SELECT TO anon, authenticated
  USING (
    public.is_platform_admin()
    OR EXISTS (
      SELECT 1 FROM public.plans p
      WHERE p.id = plan_id AND (p.is_active = true OR public.is_platform_admin())
    )
  );

DROP POLICY IF EXISTS plan_features_admin_write ON public.plan_features;
CREATE POLICY plan_features_admin_write ON public.plan_features
  FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- Add-ons catalog
DROP POLICY IF EXISTS addons_select_public ON public.addons;
CREATE POLICY addons_select_public ON public.addons
  FOR SELECT TO anon, authenticated
  USING ((is_active = true AND is_public = true) OR public.is_platform_admin());

DROP POLICY IF EXISTS addons_admin_write ON public.addons;
CREATE POLICY addons_admin_write ON public.addons
  FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- Tenant-isolated add-ons, storage objects, events, usage snapshots (writes strictly via RPC/service_role)
DROP POLICY IF EXISTS restaurant_addons_select ON public.restaurant_addons;
CREATE POLICY restaurant_addons_select ON public.restaurant_addons
  FOR SELECT TO authenticated
  USING (public.is_restaurant_member(restaurant_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS rest_storage_objects_select ON public.restaurant_storage_objects;
CREATE POLICY rest_storage_objects_select ON public.restaurant_storage_objects
  FOR SELECT TO authenticated
  USING (public.is_restaurant_member(restaurant_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS subscription_events_select ON public.subscription_events;
CREATE POLICY subscription_events_select ON public.subscription_events
  FOR SELECT TO authenticated
  USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']) OR public.is_platform_admin());

DROP POLICY IF EXISTS sub_usage_snapshots_select ON public.subscription_usage_snapshots;
CREATE POLICY sub_usage_snapshots_select ON public.subscription_usage_snapshots
  FOR SELECT TO authenticated
  USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']) OR public.is_platform_admin());

-- Extend Realtime Publication cleanly
DO $$
DECLARE
  v_tbl text;
  v_rt_tables text[] := ARRAY[
    'plans',
    'plan_features',
    'addons',
    'restaurant_addons',
    'subscription_events'
  ];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_tbl IN ARRAY v_rt_tables
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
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
