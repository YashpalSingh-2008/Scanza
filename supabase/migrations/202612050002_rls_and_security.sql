-- ============================================================================
-- SCANZA Phase 1 Migration 0002: Non-Recursive RLS, Privilege Guards & Security
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Private Security Schema (Never exposed to PostgREST, anon, or authenticated)
-- ----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 1. Internal Non-Recursive Security Helpers (Inaccessible to direct callers)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.is_platform_admin(p_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT CASE
    WHEN p_uid IS NULL THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.platform_admins pa
      WHERE pa.user_id = p_uid
    )
  END;
$$;

REVOKE ALL ON FUNCTION private.is_platform_admin(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.get_restaurant_role(
  p_restaurant_id uuid,
  p_uid uuid
)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT rm.role
  FROM public.restaurant_members rm
  WHERE rm.restaurant_id = p_restaurant_id
    AND rm.user_id = p_uid
    AND rm.status = 'active'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION private.get_restaurant_role(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.is_restaurant_member(
  p_restaurant_id uuid,
  p_uid uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT CASE
    WHEN p_uid IS NULL THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.restaurant_members rm
      WHERE rm.restaurant_id = p_restaurant_id
        AND rm.user_id = p_uid
        AND rm.status = 'active'
    )
  END;
$$;

REVOKE ALL ON FUNCTION private.is_restaurant_member(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.has_restaurant_role(
  p_restaurant_id uuid,
  p_roles text[],
  p_uid uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT CASE
    WHEN p_uid IS NULL THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.restaurant_members rm
      WHERE rm.restaurant_id = p_restaurant_id
        AND rm.user_id = p_uid
        AND rm.status = 'active'
        AND rm.role = ANY(p_roles)
    )
  END;
$$;

REVOKE ALL ON FUNCTION private.has_restaurant_role(uuid, text[], uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.is_restaurant_subscription_active(p_restaurant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.restaurants r
    JOIN public.subscriptions s ON s.restaurant_id = r.id
    WHERE r.id = p_restaurant_id
      AND r.platform_suspended = false
      AND (
        (s.status = 'active' AND s.current_period_end > timezone('utc', now()))
        OR
        (s.status = 'trialing' AND COALESCE(s.trial_end, s.current_period_end) > timezone('utc', now()))
      )
  );
$$;

REVOKE ALL ON FUNCTION private.is_restaurant_subscription_active(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.check_restaurant_plan_limit(
  p_restaurant_id uuid,
  p_resource text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_limits jsonb;
  v_max integer;
  v_current integer;
BEGIN
  IF NOT private.is_restaurant_subscription_active(p_restaurant_id) THEN
    RETURN false;
  END IF;

  SELECT p.limits
  INTO v_limits
  FROM public.subscriptions s
  JOIN public.plans p ON p.id = s.plan_id
  WHERE s.restaurant_id = p_restaurant_id;

  IF v_limits IS NULL THEN
    RETURN false;
  END IF;

  IF p_resource = 'tables' THEN
    v_max := NULLIF(v_limits ->> 'max_tables', '')::integer;
    IF v_max IS NULL THEN RETURN true; END IF;
    SELECT count(*) INTO v_current FROM public.dining_tables WHERE restaurant_id = p_restaurant_id;
    RETURN v_current < v_max;
  ELSIF p_resource = 'menu_items' THEN
    v_max := NULLIF(v_limits ->> 'max_menu_items', '')::integer;
    IF v_max IS NULL THEN RETURN true; END IF;
    SELECT count(*) INTO v_current FROM public.menu_items WHERE restaurant_id = p_restaurant_id;
    RETURN v_current < v_max;
  ELSIF p_resource = 'staff' THEN
    v_max := NULLIF(v_limits ->> 'max_staff', '')::integer;
    IF v_max IS NULL THEN RETURN true; END IF;
    SELECT count(*) INTO v_current
    FROM public.restaurant_members
    WHERE restaurant_id = p_restaurant_id AND status != 'inactive';
    RETURN v_current < v_max;
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION private.check_restaurant_plan_limit(uuid, text) FROM PUBLIC, anon, authenticated;

-- Safe caller-scoped public RLS helpers (strictly bound to auth.uid(); zero user/tenant enumeration)
DROP FUNCTION IF EXISTS public.is_platform_admin(uuid);
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
  SELECT private.is_platform_admin(auth.uid());
$$;

REVOKE ALL ON FUNCTION public.is_platform_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated, anon;

DROP FUNCTION IF EXISTS public.get_restaurant_role(uuid, uuid);
CREATE OR REPLACE FUNCTION public.get_restaurant_role(p_restaurant_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
  SELECT private.get_restaurant_role(p_restaurant_id, auth.uid());
$$;

REVOKE ALL ON FUNCTION public.get_restaurant_role(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_restaurant_role(uuid) TO authenticated;

DROP FUNCTION IF EXISTS public.is_restaurant_member(uuid, uuid);
CREATE OR REPLACE FUNCTION public.is_restaurant_member(p_restaurant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
  SELECT private.is_restaurant_member(p_restaurant_id, auth.uid());
$$;

REVOKE ALL ON FUNCTION public.is_restaurant_member(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_restaurant_member(uuid) TO authenticated, anon;

DROP FUNCTION IF EXISTS public.has_restaurant_role(uuid, text[], uuid);
CREATE OR REPLACE FUNCTION public.has_restaurant_role(
  p_restaurant_id uuid,
  p_roles text[]
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
  SELECT private.has_restaurant_role(p_restaurant_id, p_roles, auth.uid());
$$;

REVOKE ALL ON FUNCTION public.has_restaurant_role(uuid, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_restaurant_role(uuid, text[]) TO authenticated;

DROP FUNCTION IF EXISTS public.check_restaurant_plan_limit(uuid, text);
CREATE OR REPLACE FUNCTION public.can_add_restaurant_resource(
  p_restaurant_id uuid,
  p_resource text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN false
    WHEN NOT (
      private.has_restaurant_role(p_restaurant_id, ARRAY['owner', 'manager'], auth.uid())
      OR private.is_platform_admin(auth.uid())
    ) THEN false
    ELSE private.check_restaurant_plan_limit(p_restaurant_id, p_resource)
  END;
$$;

REVOKE ALL ON FUNCTION public.can_add_restaurant_resource(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_add_restaurant_resource(uuid, text) TO authenticated;

DROP FUNCTION IF EXISTS public.is_restaurant_subscription_active(uuid);
CREATE OR REPLACE FUNCTION public.is_restaurant_subscription_active(p_restaurant_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;
  -- Non-members always get false without exposing existence/subscription oracle
  IF NOT (
    private.is_restaurant_member(p_restaurant_id, auth.uid())
    OR private.is_platform_admin(auth.uid())
  ) THEN
    RETURN false;
  END IF;
  RETURN private.is_restaurant_subscription_active(p_restaurant_id);
END;
$$;

REVOKE ALL ON FUNCTION public.is_restaurant_subscription_active(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_restaurant_subscription_active(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.is_public_menu_visible(p_restaurant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.restaurants r
    WHERE r.id = p_restaurant_id
      AND r.status = 'open'
      AND r.platform_suspended = false
      AND private.is_restaurant_subscription_active(r.id)
  );
$$;

REVOKE ALL ON FUNCTION public.is_public_menu_visible(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_public_menu_visible(uuid) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Column, Privilege Escalation & Cross-Tenant Integrity Triggers
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_restaurant_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
BEGIN
  IF NOT private.is_platform_admin(auth.uid()) THEN
    IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
      RAISE EXCEPTION 'Only a platform administrator can transfer restaurant ownership';
    END IF;
    IF NEW.platform_suspended IS DISTINCT FROM OLD.platform_suspended THEN
      RAISE EXCEPTION 'Platform suspension state can only be changed by platform administrators';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_restaurant_columns ON public.restaurants;
CREATE TRIGGER trg_protect_restaurant_columns
  BEFORE UPDATE ON public.restaurants
  FOR EACH ROW EXECUTE FUNCTION public.protect_restaurant_columns();

CREATE OR REPLACE FUNCTION public.protect_membership_privilege_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_actor_role text;
BEGIN
  IF auth.uid() IS NULL
     OR current_setting('app.trusted_onboarding', true) = 'true'
     OR private.is_platform_admin(auth.uid()) THEN
    RETURN NEW;
  END IF;

  v_actor_role := private.get_restaurant_role(COALESCE(NEW.restaurant_id, OLD.restaurant_id), auth.uid());

  IF TG_OP = 'UPDATE' THEN
    IF NEW.restaurant_id IS DISTINCT FROM OLD.restaurant_id THEN
      RAISE EXCEPTION 'Cannot reassign a membership to another restaurant';
    END IF;
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'Cannot reassign membership user_id';
    END IF;
    IF NEW.user_id = auth.uid() AND NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Users cannot modify their own restaurant role';
    END IF;
    IF NEW.user_id = auth.uid() AND NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Users cannot reactivate or alter their own membership status';
    END IF;
    IF v_actor_role IS DISTINCT FROM 'owner' AND (NEW.role = 'owner' OR OLD.role = 'owner') THEN
      RAISE EXCEPTION 'Only an owner can assign or alter owner memberships';
    END IF;
  ELSIF TG_OP = 'INSERT' THEN
    IF v_actor_role IS DISTINCT FROM 'owner' AND NEW.role = 'owner' THEN
      RAISE EXCEPTION 'Only an owner can grant owner membership';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_membership_escalation ON public.restaurant_members;
CREATE TRIGGER trg_protect_membership_escalation
  BEFORE INSERT OR UPDATE ON public.restaurant_members
  FOR EACH ROW EXECUTE FUNCTION public.protect_membership_privilege_escalation();

-- Protect dining_tables QR credentials & enforce same-tenant waiter assignment
CREATE OR REPLACE FUNCTION public.enforce_dining_table_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_waiter_ok boolean;
BEGIN
  NEW.table_number := upper(trim(NEW.table_number));

  IF NEW.assigned_waiter_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.restaurant_members rm
      WHERE rm.id = NEW.assigned_waiter_id
        AND rm.restaurant_id = NEW.restaurant_id
        AND rm.status = 'active'
        AND rm.role IN ('owner', 'manager', 'waiter')
    )
    INTO v_waiter_ok;

    IF NOT v_waiter_ok THEN
      RAISE EXCEPTION 'Assigned waiter must be an active waiter, manager, or owner of this restaurant';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND current_setting('app.trusted_qr_rotation', true) IS DISTINCT FROM 'true' THEN
    IF NEW.qr_token IS DISTINCT FROM OLD.qr_token OR NEW.qr_token_version IS DISTINCT FROM OLD.qr_token_version THEN
      RAISE EXCEPTION 'Table QR tokens can only be rotated through regenerate_table_qr()';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_dining_table_integrity ON public.dining_tables;
CREATE TRIGGER trg_enforce_dining_table_integrity
  BEFORE INSERT OR UPDATE ON public.dining_tables
  FOR EACH ROW EXECUTE FUNCTION public.enforce_dining_table_integrity();

-- Enforce same-restaurant links on orders, order_items, service_requests & reviews
CREATE OR REPLACE FUNCTION public.enforce_order_tenant_links()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.table_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.dining_tables dt
      WHERE dt.id = NEW.table_id AND dt.restaurant_id = NEW.restaurant_id
    ) THEN
      RAISE EXCEPTION 'Order cannot reference a dining table from another restaurant';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_order_tenant_links ON public.orders;
CREATE TRIGGER trg_enforce_order_tenant_links
  BEFORE INSERT OR UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.enforce_order_tenant_links();

CREATE OR REPLACE FUNCTION public.enforce_order_item_tenant_links()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.menu_item_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.menu_items mi
      WHERE mi.id = NEW.menu_item_id AND mi.restaurant_id = NEW.restaurant_id
    ) THEN
      RAISE EXCEPTION 'Order item cannot reference a menu item from another restaurant';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_order_item_tenant_links ON public.order_items;
CREATE TRIGGER trg_enforce_order_item_tenant_links
  BEFORE INSERT OR UPDATE ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.enforce_order_item_tenant_links();

CREATE OR REPLACE FUNCTION public.enforce_service_request_tenant_links()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.table_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.dining_tables dt
    WHERE dt.id = NEW.table_id AND dt.restaurant_id = NEW.restaurant_id
  ) THEN
    RAISE EXCEPTION 'Service request cannot reference a table from another restaurant';
  END IF;

  IF NEW.order_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = NEW.order_id AND o.restaurant_id = NEW.restaurant_id
  ) THEN
    RAISE EXCEPTION 'Service request cannot reference an order from another restaurant';
  END IF;

  IF NEW.assigned_to IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.restaurant_members rm
    WHERE rm.id = NEW.assigned_to
      AND rm.restaurant_id = NEW.restaurant_id
      AND rm.status = 'active'
      AND rm.role IN ('owner', 'manager', 'waiter')
  ) THEN
    RAISE EXCEPTION 'Service request assignee must belong to this restaurant as floor staff';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_service_request_tenant_links ON public.service_requests;
CREATE TRIGGER trg_enforce_service_request_tenant_links
  BEFORE INSERT OR UPDATE ON public.service_requests
  FOR EACH ROW EXECUTE FUNCTION public.enforce_service_request_tenant_links();

CREATE OR REPLACE FUNCTION public.protect_review_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = NEW.order_id
        AND o.restaurant_id = NEW.restaurant_id
        AND o.status IN ('served', 'completed')
    ) THEN
      RAISE EXCEPTION 'Verified reviews must belong to a served or completed order of the same restaurant';
    END IF;
    RETURN NEW;
  END IF;

  IF NOT private.is_platform_admin(auth.uid()) THEN
    IF NEW.restaurant_id IS DISTINCT FROM OLD.restaurant_id
       OR NEW.order_id IS DISTINCT FROM OLD.order_id
       OR NEW.order_number IS DISTINCT FROM OLD.order_number
       OR NEW.customer_name IS DISTINCT FROM OLD.customer_name
       OR NEW.overall IS DISTINCT FROM OLD.overall
       OR NEW.food IS DISTINCT FROM OLD.food
       OR NEW.service IS DISTINCT FROM OLD.service
       OR NEW.ambience IS DISTINCT FROM OLD.ambience
       OR NEW.comment IS DISTINCT FROM OLD.comment
       OR NEW.verified_purchase IS DISTINCT FROM OLD.verified_purchase
       OR NEW.moderation_status IS DISTINCT FROM OLD.moderation_status THEN
      RAISE EXCEPTION 'Review content, ratings, verification flag, and moderation status cannot be altered by restaurant users';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_review_integrity ON public.reviews;
CREATE TRIGGER trg_protect_review_integrity
  BEFORE INSERT OR UPDATE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.protect_review_integrity();

-- ----------------------------------------------------------------------------
-- 3. Enable & Force Row Level Security on All Tables + Restrict Anon Privileges
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_admins FORCE ROW LEVEL SECURITY;

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings FORCE ROW LEVEL SECURITY;

ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurants FORCE ROW LEVEL SECURITY;

ALTER TABLE public.restaurant_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_members FORCE ROW LEVEL SECURITY;

ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plans FORCE ROW LEVEL SECURITY;

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.menu_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_categories FORCE ROW LEVEL SECURITY;

ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items FORCE ROW LEVEL SECURITY;

ALTER TABLE public.dining_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dining_tables FORCE ROW LEVEL SECURITY;

ALTER TABLE public.qr_guest_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qr_guest_sessions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items FORCE ROW LEVEL SECURITY;

ALTER TABLE public.order_status_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_events FORCE ROW LEVEL SECURITY;

ALTER TABLE public.service_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_requests FORCE ROW LEVEL SECURITY;

ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews FORCE ROW LEVEL SECURITY;

ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs FORCE ROW LEVEL SECURITY;

-- Baseline privilege hygiene: deterministic grants across Supabase & standard PostgreSQL
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon;
REVOKE ALL ON public.qr_guest_sessions FROM PUBLIC, anon, authenticated;

-- Authenticated role interacts through RLS + SECURITY DEFINER RPCs
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.profiles,
  public.platform_admins,
  public.platform_settings,
  public.restaurants,
  public.restaurant_members,
  public.plans,
  public.subscriptions,
  public.menu_categories,
  public.menu_items,
  public.dining_tables,
  public.orders,
  public.order_items,
  public.order_status_events,
  public.service_requests,
  public.reviews,
  public.activity_logs
TO authenticated;

-- Anonymous role can only SELECT public catalog/published review rows (filtered by RLS)
-- Operational/private tables (dining_tables, orders, service_requests, etc.) remain completely revoked
GRANT SELECT ON
  public.plans,
  public.platform_settings,
  public.menu_categories,
  public.menu_items,
  public.reviews
TO anon;

-- ----------------------------------------------------------------------------
-- 4. RLS Policies
-- ----------------------------------------------------------------------------

-- PROFILES
DROP POLICY IF EXISTS profiles_select_self_or_coworker ON public.profiles;
CREATE POLICY profiles_select_self_or_coworker ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR public.is_platform_admin()
    OR EXISTS (
      SELECT 1
      FROM public.restaurant_members me
      JOIN public.restaurant_members them ON them.restaurant_id = me.restaurant_id
      WHERE me.user_id = auth.uid()
        AND me.status = 'active'
        AND them.user_id = public.profiles.id
    )
  );

DROP POLICY IF EXISTS profiles_update_self ON public.profiles;
CREATE POLICY profiles_update_self ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- PLATFORM ADMINS (Readable only for own row; zero client writes)
DROP POLICY IF EXISTS platform_admins_select_own ON public.platform_admins;
CREATE POLICY platform_admins_select_own ON public.platform_admins
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- PLATFORM SETTINGS
DROP POLICY IF EXISTS platform_settings_select_public ON public.platform_settings;
CREATE POLICY platform_settings_select_public ON public.platform_settings
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS platform_settings_update_admin ON public.platform_settings;
CREATE POLICY platform_settings_update_admin ON public.platform_settings
  FOR UPDATE TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- PLANS
DROP POLICY IF EXISTS plans_select_active ON public.plans;
CREATE POLICY plans_select_active ON public.plans
  FOR SELECT TO anon, authenticated
  USING (is_active = true OR public.is_platform_admin());

DROP POLICY IF EXISTS plans_manage_admin ON public.plans;
CREATE POLICY plans_manage_admin ON public.plans
  FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- RESTAURANTS
DROP POLICY IF EXISTS restaurants_select_members ON public.restaurants;
CREATE POLICY restaurants_select_members ON public.restaurants
  FOR SELECT TO authenticated
  USING (
    public.is_restaurant_member(id)
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS restaurants_update_owner_manager_admin ON public.restaurants;
CREATE POLICY restaurants_update_owner_manager_admin ON public.restaurants
  FOR UPDATE TO authenticated
  USING (
    public.has_restaurant_role(id, ARRAY['owner', 'manager'])
    OR public.is_platform_admin()
  )
  WITH CHECK (
    public.has_restaurant_role(id, ARRAY['owner', 'manager'])
    OR public.is_platform_admin()
  );

-- RESTAURANT MEMBERS
DROP POLICY IF EXISTS restaurant_members_select_tenant ON public.restaurant_members;
CREATE POLICY restaurant_members_select_tenant ON public.restaurant_members
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_restaurant_member(restaurant_id)
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS restaurant_members_insert_owner_manager ON public.restaurant_members;
CREATE POLICY restaurant_members_insert_owner_manager ON public.restaurant_members
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.can_add_restaurant_resource(restaurant_id, 'staff')
  );

DROP POLICY IF EXISTS restaurant_members_update_owner_manager ON public.restaurant_members;
CREATE POLICY restaurant_members_update_owner_manager ON public.restaurant_members
  FOR UPDATE TO authenticated
  USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']))
  WITH CHECK (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']));

DROP POLICY IF EXISTS restaurant_members_delete_owner ON public.restaurant_members;
CREATE POLICY restaurant_members_delete_owner ON public.restaurant_members
  FOR DELETE TO authenticated
  USING (
    public.has_restaurant_role(restaurant_id, ARRAY['owner'])
    AND user_id != auth.uid()
  );

-- SUBSCRIPTIONS
DROP POLICY IF EXISTS subscriptions_select_member_or_admin ON public.subscriptions;
CREATE POLICY subscriptions_select_member_or_admin ON public.subscriptions
  FOR SELECT TO authenticated
  USING (
    public.is_restaurant_member(restaurant_id)
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS subscriptions_admin_write ON public.subscriptions;
CREATE POLICY subscriptions_admin_write ON public.subscriptions
  FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- MENU CATEGORIES
DROP POLICY IF EXISTS menu_categories_select ON public.menu_categories;
CREATE POLICY menu_categories_select ON public.menu_categories
  FOR SELECT TO anon, authenticated
  USING (
    public.is_restaurant_member(restaurant_id)
    OR public.is_platform_admin()
    OR (
      is_active = true
      AND public.is_public_menu_visible(restaurant_id)
    )
  );

DROP POLICY IF EXISTS menu_categories_write ON public.menu_categories;
CREATE POLICY menu_categories_write ON public.menu_categories
  FOR ALL TO authenticated
  USING (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.is_restaurant_subscription_active(restaurant_id)
  )
  WITH CHECK (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.is_restaurant_subscription_active(restaurant_id)
  );

-- MENU ITEMS
DROP POLICY IF EXISTS menu_items_select ON public.menu_items;
CREATE POLICY menu_items_select ON public.menu_items
  FOR SELECT TO anon, authenticated
  USING (
    public.is_restaurant_member(restaurant_id)
    OR public.is_platform_admin()
    OR (
      is_available = true
      AND public.is_public_menu_visible(restaurant_id)
      AND EXISTS (
        SELECT 1 FROM public.menu_categories mc
        WHERE mc.id = category_id AND mc.is_active = true
      )
    )
  );

DROP POLICY IF EXISTS menu_items_insert ON public.menu_items;
CREATE POLICY menu_items_insert ON public.menu_items
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.can_add_restaurant_resource(restaurant_id, 'menu_items')
  );

DROP POLICY IF EXISTS menu_items_update_delete ON public.menu_items;
CREATE POLICY menu_items_update_delete ON public.menu_items
  FOR UPDATE TO authenticated
  USING (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.is_restaurant_subscription_active(restaurant_id)
  )
  WITH CHECK (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.is_restaurant_subscription_active(restaurant_id)
  );

DROP POLICY IF EXISTS menu_items_delete ON public.menu_items;
CREATE POLICY menu_items_delete ON public.menu_items
  FOR DELETE TO authenticated
  USING (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.is_restaurant_subscription_active(restaurant_id)
  );

-- DINING TABLES
DROP POLICY IF EXISTS dining_tables_select_members ON public.dining_tables;
CREATE POLICY dining_tables_select_members ON public.dining_tables
  FOR SELECT TO authenticated
  USING (
    public.is_restaurant_member(restaurant_id)
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS dining_tables_insert_owner_manager ON public.dining_tables;
CREATE POLICY dining_tables_insert_owner_manager ON public.dining_tables
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.can_add_restaurant_resource(restaurant_id, 'tables')
  );

DROP POLICY IF EXISTS dining_tables_update_staff ON public.dining_tables;
CREATE POLICY dining_tables_update_staff ON public.dining_tables
  FOR UPDATE TO authenticated
  USING (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.is_restaurant_subscription_active(restaurant_id)
  )
  WITH CHECK (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.is_restaurant_subscription_active(restaurant_id)
  );

DROP POLICY IF EXISTS dining_tables_delete_owner_manager ON public.dining_tables;
CREATE POLICY dining_tables_delete_owner_manager ON public.dining_tables
  FOR DELETE TO authenticated
  USING (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.is_restaurant_subscription_active(restaurant_id)
  );

-- ORDERS & ORDER ITEMS & ORDER STATUS EVENTS
DROP POLICY IF EXISTS orders_select_members_or_admin ON public.orders;
CREATE POLICY orders_select_members_or_admin ON public.orders
  FOR SELECT TO authenticated
  USING (
    public.is_restaurant_member(restaurant_id)
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS order_items_select_members_or_admin ON public.order_items;
CREATE POLICY order_items_select_members_or_admin ON public.order_items
  FOR SELECT TO authenticated
  USING (
    public.is_restaurant_member(restaurant_id)
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS order_status_events_select_members_or_admin ON public.order_status_events;
CREATE POLICY order_status_events_select_members_or_admin ON public.order_status_events
  FOR SELECT TO authenticated
  USING (
    public.is_restaurant_member(restaurant_id)
    OR public.is_platform_admin()
  );

-- SERVICE REQUESTS
DROP POLICY IF EXISTS service_requests_select_members ON public.service_requests;
CREATE POLICY service_requests_select_members ON public.service_requests
  FOR SELECT TO authenticated
  USING (
    public.is_restaurant_member(restaurant_id)
    OR public.is_platform_admin()
  );

-- REVIEWS
DROP POLICY IF EXISTS reviews_select_public_or_members ON public.reviews;
CREATE POLICY reviews_select_public_or_members ON public.reviews
  FOR SELECT TO anon, authenticated
  USING (
    moderation_status = 'published'
    OR public.is_restaurant_member(restaurant_id)
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS reviews_update_owner_manager_admin ON public.reviews;
CREATE POLICY reviews_update_owner_manager_admin ON public.reviews
  FOR UPDATE TO authenticated
  USING (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    OR public.is_platform_admin()
  )
  WITH CHECK (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    OR public.is_platform_admin()
  );

-- ACTIVITY LOGS
DROP POLICY IF EXISTS activity_logs_select_members_or_admin ON public.activity_logs;
CREATE POLICY activity_logs_select_members_or_admin ON public.activity_logs
  FOR SELECT TO authenticated
  USING (
    public.is_restaurant_member(restaurant_id)
    OR public.is_platform_admin()
  );
