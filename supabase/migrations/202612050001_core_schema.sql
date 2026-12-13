-- ============================================================================
-- SCANZA Phase 1 Migration 0001: Core Multi-Tenant Relational Schema
-- Target: PostgreSQL 15+ / Supabase
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- Generic updated_at trigger function
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. User Profiles (linked to auth.users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text DEFAULT '',
  avatar_url text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Auto-create profile row on Supabase Auth user signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, phone, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(COALESCE(NEW.email, ''), '@', 1)),
    LOWER(COALESCE(NEW.email, '')),
    COALESCE(NEW.raw_user_meta_data ->> 'phone', ''),
    COALESCE(NEW.raw_user_meta_data ->> 'avatar_url', '')
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = CASE
          WHEN public.profiles.full_name = '' THEN EXCLUDED.full_name
          ELSE public.profiles.full_name
        END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. Platform Administration (Explicitly provisioned; zero client elevation)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  notes text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.platform_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  platform_name text NOT NULL DEFAULT 'SCANZA',
  support_email text NOT NULL DEFAULT 'support@scanza.app',
  default_trial_days integer NOT NULL DEFAULT 14 CHECK (default_trial_days BETWEEN 1 AND 90),
  maintenance_mode boolean NOT NULL DEFAULT false,
  allow_new_signups boolean NOT NULL DEFAULT true,
  enforce_verified_reviews boolean NOT NULL DEFAULT true,
  require_active_subscription_for_qr boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

INSERT INTO public.platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS trg_platform_settings_updated_at ON public.platform_settings;
CREATE TRIGGER trg_platform_settings_updated_at
  BEFORE UPDATE ON public.platform_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Restaurants & Multi-Tenant Memberships
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.restaurants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$'),
  description text NOT NULL DEFAULT '',
  tagline text NOT NULL DEFAULT '',
  logo_url text DEFAULT '',
  cover_image_url text DEFAULT 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1600&q=80',
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  city text NOT NULL DEFAULT '',
  state text NOT NULL DEFAULT '',
  country text NOT NULL DEFAULT 'India',
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  currency text NOT NULL DEFAULT 'INR' CHECK (currency IN ('INR', 'USD', 'EUR', 'GBP')),
  cuisine text NOT NULL DEFAULT 'Contemporary Dining',
  gstin text NOT NULL DEFAULT '',
  gst_rate numeric(5,2) NOT NULL DEFAULT 5.00 CHECK (gst_rate >= 0 AND gst_rate <= 40),
  service_charge_rate numeric(5,2) NOT NULL DEFAULT 0.00 CHECK (service_charge_rate >= 0 AND service_charge_rate <= 25),
  avg_prep_target_mins integer NOT NULL DEFAULT 18 CHECK (avg_prep_target_mins BETWEEN 1 AND 180),
  opening_hours text NOT NULL DEFAULT '11:00 AM - 11:00 PM',
  auto_accept_orders boolean NOT NULL DEFAULT false,
  allow_table_service_calls boolean NOT NULL DEFAULT true,
  onboarding_completed boolean NOT NULL DEFAULT false,
  platform_suspended boolean NOT NULL DEFAULT false,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paused', 'closed')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_restaurants_owner_id ON public.restaurants(owner_id);
CREATE INDEX IF NOT EXISTS idx_restaurants_slug ON public.restaurants(slug);

DROP TRIGGER IF EXISTS trg_restaurants_updated_at ON public.restaurants;
CREATE TRIGGER trg_restaurants_updated_at
  BEFORE UPDATE ON public.restaurants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.restaurant_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'manager', 'waiter', 'kitchen_staff')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invited', 'inactive')),
  display_name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  employee_code text NOT NULL DEFAULT '',
  zone text NOT NULL DEFAULT 'Main Dining',
  shift text NOT NULL DEFAULT 'Full Day',
  attendance_pct integer NOT NULL DEFAULT 100 CHECK (attendance_pct BETWEEN 0 AND 100),
  performance_score integer NOT NULL DEFAULT 95 CHECK (performance_score BETWEEN 0 AND 100),
  completed_tasks_count integer NOT NULL DEFAULT 0 CHECK (completed_tasks_count >= 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_restaurant_members_rest_user UNIQUE (restaurant_id, user_id),
  CONSTRAINT uq_restaurant_members_id_rest UNIQUE (id, restaurant_id)
);

CREATE INDEX IF NOT EXISTS idx_restaurant_members_user_id ON public.restaurant_members(user_id);
CREATE INDEX IF NOT EXISTS idx_restaurant_members_rest_role ON public.restaurant_members(restaurant_id, role, status);

DROP TRIGGER IF EXISTS trg_restaurant_members_updated_at ON public.restaurant_members;
CREATE TRIGGER trg_restaurant_members_updated_at
  BEFORE UPDATE ON public.restaurant_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Subscriptions Foundation
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE CHECK (slug IN ('starter', 'growth', 'enterprise')),
  description text NOT NULL DEFAULT '',
  monthly_price numeric(10,2) NOT NULL CHECK (monthly_price >= 0),
  yearly_price numeric(10,2) NOT NULL CHECK (yearly_price >= 0),
  features jsonb NOT NULL DEFAULT '[]'::jsonb,
  limits jsonb NOT NULL DEFAULT '{}'::jsonb,
  trial_days integer NOT NULL DEFAULT 14 CHECK (trial_days BETWEEN 0 AND 90),
  highlighted boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

DROP TRIGGER IF EXISTS trg_plans_updated_at ON public.plans;
CREATE TRIGGER trg_plans_updated_at
  BEFORE UPDATE ON public.plans
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.plans (name, slug, description, monthly_price, yearly_price, features, limits, trial_days, highlighted, is_active)
VALUES
  (
    'Starter',
    'starter',
    'Single-outlet dining rooms adopting QR ordering and live kitchen tickets.',
    1499.00,
    14390.00,
    '["Up to 15 active QR tables", "Digital menu & category manager", "Live Kitchen Display System (KDS)", "Waiter alerts & table status board", "Verified order reviews"]'::jsonb,
    '{"max_tables": 15, "max_menu_items": 120, "max_staff": 12}'::jsonb,
    14,
    false,
    true
  ),
  (
    'Growth',
    'growth',
    'Full floor orchestration for high-volume restaurants, cafes, and bistros.',
    3499.00,
    33590.00,
    '["Up to 60 QR tables & multi-zone floor", "Unlimited menu items, variants & add-ons", "KDS + Waiter + Staff Roster & Shifts", "Revenue analytics, CSV reports & CRM", "Priority onboarding & menu scheduling"]'::jsonb,
    '{"max_tables": 60, "max_menu_items": null, "max_staff": 45}'::jsonb,
    14,
    true,
    true
  ),
  (
    'Enterprise',
    'enterprise',
    'High-capacity hospitality groups needing custom controls & dedicated support.',
    6999.00,
    67190.00,
    '["Unlimited tables, menu items & staff seats", "Advanced demand forecasting & insights", "Custom SLA, branding & dedicated support", "Bulk QR export & compliance audit logs", "Dedicated account specialist"]'::jsonb,
    '{"max_tables": null, "max_menu_items": null, "max_staff": null}'::jsonb,
    14,
    false,
    true
  )
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL UNIQUE REFERENCES public.restaurants(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'trialing' CHECK (status IN ('trialing', 'active', 'past_due', 'cancelled', 'expired')),
  billing_cycle text NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'annual')),
  trial_start timestamptz,
  trial_end timestamptz,
  current_period_start timestamptz NOT NULL DEFAULT timezone('utc', now()),
  current_period_end timestamptz NOT NULL DEFAULT (timezone('utc', now()) + interval '14 days'),
  cancelled_at timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  auto_renew boolean NOT NULL DEFAULT false,
  payment_note text NOT NULL DEFAULT '14-day trial (Phase 2 payment gateway pending)',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_rest_status ON public.subscriptions(restaurant_id, status);

DROP TRIGGER IF EXISTS trg_subscriptions_updated_at ON public.subscriptions;
CREATE TRIGGER trg_subscriptions_updated_at
  BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Menu Categories & Menu Items
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.menu_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  description text NOT NULL DEFAULT '',
  display_order integer NOT NULL DEFAULT 1,
  is_active boolean NOT NULL DEFAULT true,
  badge text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_menu_categories_id_rest UNIQUE (id, restaurant_id)
);

CREATE INDEX IF NOT EXISTS idx_menu_categories_rest_order ON public.menu_categories(restaurant_id, display_order);

DROP TRIGGER IF EXISTS trg_menu_categories_updated_at ON public.menu_categories;
CREATE TRIGGER trg_menu_categories_updated_at
  BEFORE UPDATE ON public.menu_categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.menu_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  category_id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  description text NOT NULL DEFAULT '',
  price numeric(10,2) NOT NULL CHECK (price > 0),
  image_url text NOT NULL DEFAULT 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=900&q=80',
  is_available boolean NOT NULL DEFAULT true,
  is_vegetarian boolean NOT NULL DEFAULT true,
  is_vegan boolean NOT NULL DEFAULT false,
  dietary_type text NOT NULL DEFAULT 'veg' CHECK (dietary_type IN ('veg', 'non-veg', 'egg')),
  is_spicy boolean NOT NULL DEFAULT false,
  spice_level text NOT NULL DEFAULT 'none' CHECK (spice_level IN ('none', 'mild', 'medium', 'hot', 'extra-hot')),
  is_bestseller boolean NOT NULL DEFAULT false,
  is_featured boolean NOT NULL DEFAULT false,
  preparation_time integer NOT NULL DEFAULT 15 CHECK (preparation_time BETWEEN 1 AND 240),
  display_order integer NOT NULL DEFAULT 1,
  customizations jsonb NOT NULL DEFAULT '[]'::jsonb,
  availability_schedule jsonb,
  tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  ingredients jsonb NOT NULL DEFAULT '[]'::jsonb,
  allergens jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_menu_items_category_same_rest
    FOREIGN KEY (category_id, restaurant_id) REFERENCES public.menu_categories(id, restaurant_id) ON DELETE CASCADE,
  CONSTRAINT uq_menu_items_id_rest UNIQUE (id, restaurant_id)
);

CREATE INDEX IF NOT EXISTS idx_menu_items_rest_cat_order ON public.menu_items(restaurant_id, category_id, display_order);

DROP TRIGGER IF EXISTS trg_menu_items_updated_at ON public.menu_items;
CREATE TRIGGER trg_menu_items_updated_at
  BEFORE UPDATE ON public.menu_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. Dining Tables & Revocable QR Credentials
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dining_tables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  table_number text NOT NULL CHECK (char_length(trim(table_number)) BETWEEN 1 AND 24),
  table_name text NOT NULL DEFAULT '',
  zone text NOT NULL DEFAULT 'Main Dining' CHECK (zone IN ('Main Dining', 'Outdoor', 'Private Dining', 'Bar')),
  capacity integer NOT NULL DEFAULT 4 CHECK (capacity BETWEEN 1 AND 32),
  status text NOT NULL DEFAULT 'available' CHECK (
    status IN (
      'available',
      'occupied',
      'reserved',
      'disabled',
      'ordering',
      'preparing',
      'food-ready',
      'serving',
      'served',
      'bill-requested',
      'cleaning'
    )
  ),
  assigned_waiter_id uuid REFERENCES public.restaurant_members(id) ON DELETE SET NULL,
  qr_token text NOT NULL DEFAULT encode(gen_random_bytes(16), 'hex'),
  qr_token_version integer NOT NULL DEFAULT 1 CHECK (qr_token_version >= 1),
  qr_active boolean NOT NULL DEFAULT true,
  qr_rotated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  is_active boolean NOT NULL DEFAULT true,
  guest_count integer NOT NULL DEFAULT 0 CHECK (guest_count >= 0),
  current_amount numeric(10,2) NOT NULL DEFAULT 0 CHECK (current_amount >= 0),
  customer_request text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_dining_tables_rest_number UNIQUE (restaurant_id, table_number),
  CONSTRAINT uq_dining_tables_id_rest UNIQUE (id, restaurant_id)
);

CREATE INDEX IF NOT EXISTS idx_dining_tables_rest_status ON public.dining_tables(restaurant_id, is_active, status);
CREATE INDEX IF NOT EXISTS idx_dining_tables_qr_lookup ON public.dining_tables(restaurant_id, table_number, qr_token);

DROP TRIGGER IF EXISTS trg_dining_tables_updated_at ON public.dining_tables;
CREATE TRIGGER trg_dining_tables_updated_at
  BEFORE UPDATE ON public.dining_tables
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Server-minted guest QR dining sessions (unguessable 192-bit token, rotated when table QR rotates)
CREATE TABLE IF NOT EXISTS public.qr_guest_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  table_id uuid NOT NULL,
  qr_token_version integer NOT NULL CHECK (qr_token_version >= 1),
  session_token text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(24), 'hex'),
  expires_at timestamptz NOT NULL DEFAULT (timezone('utc', now()) + interval '12 hours'),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_qr_guest_sessions_table_same_rest
    FOREIGN KEY (table_id, restaurant_id) REFERENCES public.dining_tables(id, restaurant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_qr_guest_sessions_lookup
  ON public.qr_guest_sessions(session_token, restaurant_id, table_id);

-- ----------------------------------------------------------------------------
-- 7. Orders, Order Items & Status Audit Events
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  table_id uuid REFERENCES public.dining_tables(id) ON DELETE SET NULL,
  table_number text NOT NULL CHECK (char_length(trim(table_number)) BETWEEN 1 AND 24),
  order_number text NOT NULL,
  order_type text NOT NULL DEFAULT 'QR Order' CHECK (order_type IN ('Dine-In', 'QR Order', 'Takeaway')),
  customer_name text NOT NULL DEFAULT 'Table Guest' CHECK (char_length(customer_name) BETWEEN 1 AND 120),
  customer_phone text NOT NULL DEFAULT '' CHECK (char_length(customer_phone) <= 40),
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'accepted', 'preparing', 'ready', 'served', 'completed', 'cancelled')
  ),
  subtotal numeric(10,2) NOT NULL CHECK (subtotal >= 0),
  tax_amount numeric(10,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  service_charge_amount numeric(10,2) NOT NULL DEFAULT 0 CHECK (service_charge_amount >= 0),
  discount_amount numeric(10,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  total_amount numeric(10,2) NOT NULL CHECK (total_amount >= 0),
  tax_percentage numeric(5,2) NOT NULL DEFAULT 5.00,
  special_instructions text CHECK (special_instructions IS NULL OR char_length(special_instructions) <= 500),
  payment_status text NOT NULL DEFAULT 'Pending' CHECK (payment_status IN ('Paid', 'Pending', 'Refunded')),
  payment_method text NOT NULL DEFAULT 'UPI' CHECK (payment_method IN ('UPI', 'Card', 'Cash', 'Online')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'rush')),
  waiter_name text NOT NULL DEFAULT 'Floor Team',
  picked_up_at timestamptz,
  picked_up_by text,
  served_at timestamptz,
  qr_session_id text,
  client_request_id text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_orders_rest_order_number UNIQUE (restaurant_id, order_number),
  CONSTRAINT uq_orders_id_rest UNIQUE (id, restaurant_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_rest_client_request
  ON public.orders(restaurant_id, client_request_id)
  WHERE client_request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_orders_rest_status_created ON public.orders(restaurant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_table_session ON public.orders(restaurant_id, table_number, qr_session_id);

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL,
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  menu_item_id uuid REFERENCES public.menu_items(id) ON DELETE SET NULL,
  item_name text NOT NULL,
  base_price numeric(10,2) NOT NULL CHECK (base_price >= 0),
  unit_price numeric(10,2) NOT NULL CHECK (unit_price >= 0),
  quantity integer NOT NULL CHECK (quantity >= 1 AND quantity <= 99),
  item_total numeric(10,2) NOT NULL CHECK (item_total >= 0),
  dietary_type text DEFAULT 'veg',
  image_url text,
  special_instructions text CHECK (special_instructions IS NULL OR char_length(special_instructions) <= 250),
  customization_data jsonb NOT NULL DEFAULT '[]'::jsonb,
  kitchen_done boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_order_items_order_same_rest
    FOREIGN KEY (order_id, restaurant_id) REFERENCES public.orders(id, restaurant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_rest_id ON public.order_items(restaurant_id);

CREATE TABLE IF NOT EXISTS public.order_status_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  order_id uuid NOT NULL,
  previous_status text,
  new_status text NOT NULL CHECK (
    new_status IN ('pending', 'accepted', 'preparing', 'ready', 'served', 'completed', 'cancelled')
  ),
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_by_name text NOT NULL DEFAULT 'System',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_order_status_events_order_same_rest
    FOREIGN KEY (order_id, restaurant_id) REFERENCES public.orders(id, restaurant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_order_status_events_order_id ON public.order_status_events(order_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 8. Table Service Requests
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.service_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  table_id uuid REFERENCES public.dining_tables(id) ON DELETE SET NULL,
  table_number text NOT NULL CHECK (char_length(trim(table_number)) BETWEEN 1 AND 24),
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  qr_session_id text,
  request_type text NOT NULL CHECK (
    request_type IN ('call_waiter', 'request_bill', 'water', 'assistance', 'other')
  ),
  label text NOT NULL DEFAULT 'Assistance Request' CHECK (char_length(trim(label)) BETWEEN 1 AND 80),
  message text CHECK (message IS NULL OR char_length(message) <= 300),
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'accepted', 'in_progress', 'completed')
  ),
  assigned_to uuid REFERENCES public.restaurant_members(id) ON DELETE SET NULL,
  assigned_waiter_name text,
  accepted_at timestamptz,
  completed_at timestamptz,
  history jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_service_requests_rest_status ON public.service_requests(restaurant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_service_requests_session ON public.service_requests(restaurant_id, table_id, qr_session_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_service_requests_updated_at ON public.service_requests;
CREATE TRIGGER trg_service_requests_updated_at
  BEFORE UPDATE ON public.service_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 9. Verified Guest Reviews & Activity Logs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  order_number text NOT NULL DEFAULT '',
  customer_name text NOT NULL DEFAULT 'Verified Guest' CHECK (char_length(trim(customer_name)) BETWEEN 1 AND 80),
  overall integer NOT NULL CHECK (overall BETWEEN 1 AND 5),
  food integer NOT NULL CHECK (food BETWEEN 1 AND 5),
  service integer NOT NULL CHECK (service BETWEEN 1 AND 5),
  ambience integer NOT NULL CHECK (ambience BETWEEN 1 AND 5),
  comment text NOT NULL CHECK (char_length(trim(comment)) BETWEEN 3 AND 1000),
  reply text CHECK (reply IS NULL OR char_length(reply) <= 1000),
  resolved boolean NOT NULL DEFAULT false,
  flagged boolean NOT NULL DEFAULT false,
  verified_purchase boolean NOT NULL DEFAULT true,
  moderation_status text NOT NULL DEFAULT 'published' CHECK (moderation_status IN ('published', 'flagged', 'hidden')),
  report_reason text CHECK (report_reason IS NULL OR char_length(report_reason) <= 300),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_reviews_order_id UNIQUE (order_id)
);

CREATE INDEX IF NOT EXISTS idx_reviews_rest_created ON public.reviews(restaurant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_name text NOT NULL DEFAULT 'System',
  action text NOT NULL,
  module text NOT NULL,
  details text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_rest_created ON public.activity_logs(restaurant_id, created_at DESC);
