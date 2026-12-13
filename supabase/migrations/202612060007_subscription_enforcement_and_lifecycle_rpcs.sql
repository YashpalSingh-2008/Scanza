-- ============================================================================
-- SCANZA PHASE 3 MIGRATION: AUTHORITATIVE SUBSCRIPTION ENGINE, CONCURRENCY
-- RESOURCE LIMIT LOCKS, FEATURE ENTITLEMENT ENFORCEMENT & LIFECYCLE RPCS
-- ============================================================================
-- Forward-only migration extending 202612060006 without altering 0001-0005.

-- ----------------------------------------------------------------------------
-- 1. Pure STABLE Subscription Evaluation & Resource/Feature Entitlement Engine
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.resolve_effective_subscription_status(
  p_status text,
  p_trial_end timestamptz,
  p_period_end timestamptz,
  p_grace_ends_at timestamptz,
  p_cancel_at_period_end boolean,
  p_grace_days integer,
  p_platform_suspended boolean
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_now timestamptz := timezone('utc', now());
  v_grace_days integer := GREATEST(0, COALESCE(p_grace_days, 0));
  v_effective_grace_end timestamptz;
BEGIN
  IF COALESCE(p_platform_suspended, false) OR p_status = 'suspended' THEN
    RETURN 'suspended';
  END IF;

  IF p_status IS NULL THEN
    RETURN 'expired';
  END IF;

  IF p_status = 'trialing' THEN
    IF p_trial_end IS NOT NULL AND p_trial_end <= v_now THEN
      RETURN 'expired';
    END IF;
    RETURN 'trialing';
  END IF;

  IF p_status = 'grace_period' THEN
    v_effective_grace_end := COALESCE(
      p_grace_ends_at,
      CASE
        WHEN p_period_end IS NOT NULL AND v_grace_days > 0
          THEN p_period_end + make_interval(days => v_grace_days)
        ELSE NULL
      END
    );
    IF v_effective_grace_end IS NOT NULL AND v_effective_grace_end > v_now THEN
      RETURN 'grace_period';
    END IF;
    RETURN 'past_due';
  END IF;

  IF p_status = 'active' THEN
    IF p_period_end IS NOT NULL AND p_period_end <= v_now THEN
      IF COALESCE(p_cancel_at_period_end, false) THEN
        RETURN 'cancelled';
      END IF;
      IF v_grace_days > 0 AND (p_period_end + make_interval(days => v_grace_days)) > v_now THEN
        RETURN 'grace_period';
      END IF;
      RETURN 'past_due';
    END IF;
    RETURN 'active';
  END IF;

  RETURN p_status;
END;
$$;

-- Reconciles expired trials, scheduled downgrades, cancel-at-period-end,
-- grace period expiration, and expired add-ons in mutable transaction paths.
CREATE OR REPLACE FUNCTION private.reconcile_subscription_lifecycle(p_restaurant_id uuid)
RETURNS public.subscriptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_sub public.subscriptions%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_rest_suspended boolean := false;
  v_now timestamptz := timezone('utc', now());
  v_grace_days integer := 0;
  v_grace_end timestamptz;
  v_target_plan public.plans%ROWTYPE;
  v_prev_status text;
BEGIN
  IF p_restaurant_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(platform_suspended, false) INTO v_rest_suspended
  FROM public.restaurants
  WHERE id = p_restaurant_id;

  SELECT * INTO v_sub
  FROM public.subscriptions
  WHERE restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF v_sub.id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_plan FROM public.plans WHERE id = v_sub.plan_id;
  v_grace_days := GREATEST(0, COALESCE(v_sub.grace_days_override, v_plan.grace_period_days, 5));
  v_prev_status := v_sub.status;

  -- Expire any elapsed time-limited add-ons
  UPDATE public.restaurant_addons
  SET status = 'expired'
  WHERE restaurant_id = p_restaurant_id
    AND status = 'active'
    AND current_period_end IS NOT NULL
    AND current_period_end <= v_now;

  -- Suspended workspace cannot self-transition
  IF v_rest_suspended AND v_sub.status != 'suspended' THEN
    UPDATE public.subscriptions
    SET status = 'suspended',
        suspended_at = COALESCE(suspended_at, v_now)
    WHERE id = v_sub.id
    RETURNING * INTO v_sub;
    RETURN v_sub;
  END IF;

  -- Trial expiry
  IF v_sub.status = 'trialing' AND v_sub.trial_end IS NOT NULL AND v_sub.trial_end <= v_now THEN
    UPDATE public.subscriptions
    SET status = 'expired'
    WHERE id = v_sub.id
    RETURNING * INTO v_sub;

    INSERT INTO public.subscription_events (
      restaurant_id, subscription_id, event_type, from_status, to_status,
      from_plan_slug, to_plan_slug, details
    ) VALUES (
      p_restaurant_id, v_sub.id, 'expired', v_prev_status, 'expired',
      v_plan.slug, v_plan.slug, jsonb_build_object('reason', 'trial_expired', 'trial_end', v_sub.trial_end)
    );
    RETURN v_sub;
  END IF;

  -- Period boundary for active subscriptions
  IF v_sub.status = 'active' AND v_sub.current_period_end IS NOT NULL AND v_sub.current_period_end <= v_now THEN
    IF COALESCE(v_sub.cancel_at_period_end, false) THEN
      UPDATE public.subscriptions
      SET status = 'cancelled',
          cancelled_at = COALESCE(cancelled_at, v_now),
          auto_renew = false,
          cancel_at_period_end = false
      WHERE id = v_sub.id
      RETURNING * INTO v_sub;

      INSERT INTO public.subscription_events (
        restaurant_id, subscription_id, event_type, from_status, to_status,
        from_plan_slug, to_plan_slug, details
      ) VALUES (
        p_restaurant_id, v_sub.id, 'cancelled', v_prev_status, 'cancelled',
        v_plan.slug, v_plan.slug, jsonb_build_object('reason', 'cancel_at_period_end_elapsed')
      );
      RETURN v_sub;
    END IF;

    -- Scheduled downgrade / interval change on period end if configured with recurring billing
    IF v_sub.scheduled_plan_id IS NOT NULL THEN
      SELECT * INTO v_target_plan FROM public.plans WHERE id = v_sub.scheduled_plan_id;
      IF v_target_plan.id IS NOT NULL THEN
        UPDATE public.subscriptions
        SET plan_id = v_target_plan.id,
            billing_cycle = COALESCE(v_sub.scheduled_billing_cycle, billing_cycle),
            scheduled_plan_id = NULL,
            scheduled_billing_cycle = NULL,
            scheduled_change_at = NULL,
            current_period_start = v_now,
            current_period_end = v_now + make_interval(days => CASE WHEN COALESCE(v_sub.scheduled_billing_cycle, billing_cycle) = 'annual' THEN 365 ELSE 30 END),
            payment_note = 'Applied scheduled plan transition to ' || v_target_plan.name
        WHERE id = v_sub.id
        RETURNING * INTO v_sub;

        INSERT INTO public.subscription_events (
          restaurant_id, subscription_id, event_type, from_status, to_status,
          from_plan_slug, to_plan_slug, details
        ) VALUES (
          p_restaurant_id, v_sub.id, 'downgrade_applied', 'active', 'active',
          v_plan.slug, v_target_plan.slug, jsonb_build_object('scheduled', true)
        );
        RETURN v_sub;
      END IF;
    END IF;

    -- Transition elapsed paid period without renewal payment into grace_period or past_due
    v_grace_end := v_sub.current_period_end + make_interval(days => v_grace_days);
    IF v_grace_days > 0 AND v_grace_end > v_now THEN
      UPDATE public.subscriptions
      SET status = 'grace_period',
          grace_period_ends_at = v_grace_end
      WHERE id = v_sub.id
      RETURNING * INTO v_sub;

      INSERT INTO public.subscription_events (
        restaurant_id, subscription_id, event_type, from_status, to_status,
        from_plan_slug, to_plan_slug, details
      ) VALUES (
        p_restaurant_id, v_sub.id, 'grace_entered', v_prev_status, 'grace_period',
        v_plan.slug, v_plan.slug, jsonb_build_object('grace_period_ends_at', v_grace_end)
      );
    ELSE
      UPDATE public.subscriptions
      SET status = 'past_due'
      WHERE id = v_sub.id
      RETURNING * INTO v_sub;

      INSERT INTO public.subscription_events (
        restaurant_id, subscription_id, event_type, from_status, to_status,
        from_plan_slug, to_plan_slug, details
      ) VALUES (
        p_restaurant_id, v_sub.id, 'payment_failed', v_prev_status, 'past_due',
        v_plan.slug, v_plan.slug, jsonb_build_object('reason', 'period_expired')
      );
    END IF;
    RETURN v_sub;
  END IF;

  -- Grace period expiry
  IF v_sub.status = 'grace_period' THEN
    v_grace_end := COALESCE(
      v_sub.grace_period_ends_at,
      CASE
        WHEN v_sub.current_period_end IS NOT NULL AND v_grace_days > 0
          THEN v_sub.current_period_end + make_interval(days => v_grace_days)
        ELSE v_now
      END
    );
    IF v_grace_end <= v_now THEN
      UPDATE public.subscriptions
      SET status = 'past_due'
      WHERE id = v_sub.id
      RETURNING * INTO v_sub;

      INSERT INTO public.subscription_events (
        restaurant_id, subscription_id, event_type, from_status, to_status,
        from_plan_slug, to_plan_slug, details
      ) VALUES (
        p_restaurant_id, v_sub.id, 'expired', v_prev_status, 'past_due',
        v_plan.slug, v_plan.slug, jsonb_build_object('reason', 'grace_expired', 'grace_period_ends_at', v_grace_end)
      );
    END IF;
  END IF;

  RETURN v_sub;
END;
$$;

CREATE OR REPLACE FUNCTION private.get_effective_limit_value(
  p_restaurant_id uuid,
  p_limit_key text
)
RETURNS bigint
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_sub public.subscriptions%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_raw_val text;
  v_base_limit bigint;
  v_addon_delta bigint := 0;
BEGIN
  SELECT * INTO v_sub
  FROM public.subscriptions
  WHERE restaurant_id = p_restaurant_id
  LIMIT 1;

  IF v_sub.id IS NULL THEN
    RETURN 0;
  END IF;

  SELECT * INTO v_plan
  FROM public.plans
  WHERE id = v_sub.plan_id
  LIMIT 1;

  IF v_plan.id IS NULL THEN
    RETURN 0;
  END IF;

  v_raw_val := NULL;
  IF v_plan.limits ? p_limit_key THEN
    v_raw_val := v_plan.limits ->> p_limit_key;
  END IF;

  -- Explicit NULL / missing limit key in plan JSONB means Unlimited (NULL)
  IF v_raw_val IS NULL THEN
    RETURN NULL;
  END IF;

  v_base_limit := GREATEST(0, v_raw_val::bigint);

  -- Merge active non-expired add-on capacity increments
  SELECT COALESCE(SUM(
    COALESCE((a.resource_deltas ->> p_limit_key)::bigint, 0) * ra.quantity
  ), 0)
  INTO v_addon_delta
  FROM public.restaurant_addons ra
  JOIN public.addons a ON a.id = ra.addon_id
  WHERE ra.restaurant_id = p_restaurant_id
    AND ra.status = 'active'
    AND (ra.current_period_end IS NULL OR ra.current_period_end > timezone('utc', now()))
    AND a.resource_deltas ? p_limit_key;

  RETURN v_base_limit + v_addon_delta;
END;
$$;

CREATE OR REPLACE FUNCTION private.has_feature_entitlement(
  p_restaurant_id uuid,
  p_feature_key text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_sub public.subscriptions%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_rest_suspended boolean := false;
  v_effective_status text;
  v_enabled boolean := false;
BEGIN
  IF p_restaurant_id IS NULL OR NULLIF(trim(COALESCE(p_feature_key, '')), '') IS NULL THEN
    RETURN false;
  END IF;

  SELECT COALESCE(platform_suspended, false) INTO v_rest_suspended
  FROM public.restaurants
  WHERE id = p_restaurant_id;

  IF v_rest_suspended THEN
    RETURN false;
  END IF;

  SELECT * INTO v_sub
  FROM public.subscriptions
  WHERE restaurant_id = p_restaurant_id
  LIMIT 1;

  IF v_sub.id IS NULL THEN
    RETURN false;
  END IF;

  SELECT * INTO v_plan
  FROM public.plans
  WHERE id = v_sub.plan_id
  LIMIT 1;

  v_effective_status := private.resolve_effective_subscription_status(
    v_sub.status,
    v_sub.trial_end,
    v_sub.current_period_end,
    v_sub.grace_period_ends_at,
    v_sub.cancel_at_period_end,
    COALESCE(v_sub.grace_days_override, v_plan.grace_period_days, 5),
    v_rest_suspended
  );

  IF v_effective_status NOT IN ('trialing', 'active', 'grace_period') THEN
    RETURN false;
  END IF;

  -- 1. Check plan_features authoritative matrix
  SELECT COALESCE(pf.enabled, false)
  INTO v_enabled
  FROM public.plan_features pf
  WHERE pf.plan_id = v_sub.plan_id
    AND pf.feature_key = trim(p_feature_key)
  LIMIT 1;

  IF COALESCE(v_enabled, false) THEN
    RETURN true;
  END IF;

  -- 2. Check active purchased add-ons unlocking this feature
  SELECT EXISTS (
    SELECT 1
    FROM public.restaurant_addons ra
    JOIN public.addons a ON a.id = ra.addon_id
    WHERE ra.restaurant_id = p_restaurant_id
      AND ra.status = 'active'
      AND (ra.current_period_end IS NULL OR ra.current_period_end > timezone('utc', now()))
      AND trim(p_feature_key) = ANY(a.granted_feature_keys)
  ) INTO v_enabled;

  RETURN COALESCE(v_enabled, false);
END;
$$;

CREATE OR REPLACE FUNCTION private.assert_feature_entitlement(
  p_restaurant_id uuid,
  p_feature_key text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_sub public.subscriptions%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_rest_suspended boolean := false;
  v_effective_status text;
  v_feature_name text;
BEGIN
  IF p_restaurant_id IS NULL THEN
    RAISE EXCEPTION '[SUBSCRIPTION_REQUIRED] Restaurant context is missing';
  END IF;

  SELECT COALESCE(platform_suspended, false) INTO v_rest_suspended
  FROM public.restaurants
  WHERE id = p_restaurant_id;

  IF v_rest_suspended THEN
    RAISE EXCEPTION '[WORKSPACE_SUSPENDED] Restaurant workspace is suspended';
  END IF;

  v_sub := private.reconcile_subscription_lifecycle(p_restaurant_id);
  IF v_sub.id IS NULL THEN
    RAISE EXCEPTION '[SUBSCRIPTION_REQUIRED] No active subscription found for this restaurant';
  END IF;

  SELECT * INTO v_plan FROM public.plans WHERE id = v_sub.plan_id;
  v_effective_status := private.resolve_effective_subscription_status(
    v_sub.status,
    v_sub.trial_end,
    v_sub.current_period_end,
    v_sub.grace_period_ends_at,
    v_sub.cancel_at_period_end,
    COALESCE(v_sub.grace_days_override, v_plan.grace_period_days, 5),
    v_rest_suspended
  );

  IF v_effective_status = 'suspended' THEN
    RAISE EXCEPTION '[WORKSPACE_SUSPENDED] Subscription is suspended: %', COALESCE(NULLIF(v_sub.suspension_reason, ''), 'Contact platform support');
  ELSIF v_effective_status NOT IN ('trialing', 'active', 'grace_period') THEN
    RAISE EXCEPTION '[SUBSCRIPTION_INACTIVE] Subscription status (%) does not permit this operation. Please renew your plan.', v_effective_status;
  END IF;

  IF NOT private.has_feature_entitlement(p_restaurant_id, p_feature_key) THEN
    SELECT COALESCE(name, p_feature_key) INTO v_feature_name
    FROM public.subscription_features
    WHERE key = trim(p_feature_key)
    LIMIT 1;
    RAISE EXCEPTION '[FEATURE_NOT_INCLUDED:%] "%" requires a higher plan or matching add-on (current plan: %)',
      trim(p_feature_key), COALESCE(v_feature_name, p_feature_key), COALESCE(v_plan.name, 'Current');
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION private.check_and_lock_resource_limit(
  p_restaurant_id uuid,
  p_resource text,
  p_increment bigint DEFAULT 1,
  p_raise boolean DEFAULT false
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_sub public.subscriptions%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_rest public.restaurants%ROWTYPE;
  v_effective_status text;
  v_limit_key text;
  v_limit_val bigint;
  v_current bigint := 0;
  v_window_start timestamptz;
  v_inc bigint := GREATEST(1, COALESCE(p_increment, 1));
BEGIN
  IF p_restaurant_id IS NULL THEN
    IF p_raise THEN
      RAISE EXCEPTION '[SUBSCRIPTION_REQUIRED] Restaurant context is missing';
    END IF;
    RETURN false;
  END IF;

  SELECT * INTO v_rest FROM public.restaurants WHERE id = p_restaurant_id;
  IF v_rest.id IS NULL OR v_rest.platform_suspended THEN
    IF p_raise THEN
      RAISE EXCEPTION '[WORKSPACE_SUSPENDED] Restaurant workspace is unavailable';
    END IF;
    RETURN false;
  END IF;

  SELECT * INTO v_sub FROM public.subscriptions WHERE restaurant_id = p_restaurant_id LIMIT 1;
  IF v_sub.id IS NULL THEN
    IF p_raise THEN
      RAISE EXCEPTION '[SUBSCRIPTION_REQUIRED] Subscription record missing';
    END IF;
    RETURN false;
  END IF;

  SELECT * INTO v_plan FROM public.plans WHERE id = v_sub.plan_id LIMIT 1;
  v_effective_status := private.resolve_effective_subscription_status(
    v_sub.status,
    v_sub.trial_end,
    v_sub.current_period_end,
    v_sub.grace_period_ends_at,
    v_sub.cancel_at_period_end,
    COALESCE(v_sub.grace_days_override, v_plan.grace_period_days, 5),
    v_rest.platform_suspended
  );

  IF v_effective_status NOT IN ('trialing', 'active', 'grace_period') THEN
    IF p_raise THEN
      RAISE EXCEPTION '[SUBSCRIPTION_INACTIVE] Subscription status (%) is inactive. Renew to continue creating %.', v_effective_status, p_resource;
    END IF;
    RETURN false;
  END IF;

  v_limit_key := CASE p_resource
    WHEN 'tables' THEN 'max_tables'
    WHEN 'menu_items' THEN 'max_menu_items'
    WHEN 'staff' THEN 'max_staff'
    WHEN 'monthly_orders' THEN 'max_monthly_orders'
    WHEN 'orders' THEN 'max_monthly_orders'
    WHEN 'outlets' THEN 'max_outlets'
    WHEN 'storage_bytes' THEN 'max_storage_mb'
    WHEN 'storage_mb' THEN 'max_storage_mb'
    WHEN 'reservations' THEN 'max_reservations'
    ELSE NULL
  END;

  IF v_limit_key IS NULL THEN
    RETURN true;
  END IF;

  -- Serialize concurrent resource creations on the exact tenant + resource tuple
  IF p_raise THEN
    PERFORM pg_advisory_xact_lock(hashtext('limit:' || p_restaurant_id::text || ':' || v_limit_key));
  END IF;

  v_limit_val := private.get_effective_limit_value(p_restaurant_id, v_limit_key);
  IF v_limit_val IS NULL THEN
    RETURN true;
  END IF;

  IF v_limit_key = 'max_tables' THEN
    SELECT count(*) INTO v_current
    FROM public.dining_tables
    WHERE restaurant_id = p_restaurant_id;
  ELSIF v_limit_key = 'max_menu_items' THEN
    SELECT count(*) INTO v_current
    FROM public.menu_items
    WHERE restaurant_id = p_restaurant_id;
  ELSIF v_limit_key = 'max_staff' THEN
    SELECT
      (SELECT count(*) FROM public.restaurant_members WHERE restaurant_id = p_restaurant_id AND status = 'active')
      +
      (SELECT count(*) FROM public.staff_invitations WHERE restaurant_id = p_restaurant_id AND status = 'pending' AND expires_at > timezone('utc', now()))
    INTO v_current;
  ELSIF v_limit_key = 'max_monthly_orders' THEN
    v_window_start := COALESCE(v_sub.current_period_start, date_trunc('month', timezone('utc', now())));
    -- Monthly cycle window aligns with current month inside multi-month/annual periods
    IF v_sub.billing_cycle = 'annual' AND v_window_start < date_trunc('month', timezone('utc', now())) THEN
      v_window_start := date_trunc('month', timezone('utc', now()));
    END IF;
    SELECT count(*) INTO v_current
    FROM public.orders
    WHERE restaurant_id = p_restaurant_id
      AND status != 'cancelled'
      AND created_at >= v_window_start;
  ELSIF v_limit_key = 'max_outlets' THEN
    SELECT count(DISTINCT rm.restaurant_id) INTO v_current
    FROM public.restaurant_members rm
    WHERE rm.user_id = v_rest.owner_id
      AND rm.role = 'owner'
      AND rm.status = 'active';
  ELSIF v_limit_key = 'max_storage_mb' THEN
    -- Compare in bytes for exact MB quota enforcement
    SELECT COALESCE(sum(size_bytes), 0) INTO v_current
    FROM public.restaurant_storage_objects
    WHERE restaurant_id = p_restaurant_id;
    v_limit_val := v_limit_val * 1024 * 1024;
  ELSIF v_limit_key = 'max_reservations' THEN
    SELECT count(*) INTO v_current
    FROM public.reservations
    WHERE restaurant_id = p_restaurant_id
      AND status IN ('pending', 'confirmed', 'seated');
  END IF;

  IF (v_current + v_inc) > v_limit_val THEN
    IF p_raise THEN
      RAISE EXCEPTION '[RESOURCE_LIMIT_REACHED:%:%:%] Resource quota reached for % (% of % allowed on % plan). Upgrade or add capacity to continue.',
        v_limit_key, v_current, v_limit_val, v_limit_key, v_current, v_limit_val, COALESCE(v_plan.name, 'current');
    END IF;
    RETURN false;
  END IF;

  RETURN true;
END;
$$;

-- Upgrade existing RLS & internal helpers to route through the centralized engine cleanly
CREATE OR REPLACE FUNCTION private.is_restaurant_subscription_active(p_restaurant_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_sub public.subscriptions%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_rest_suspended boolean := false;
  v_eff text;
BEGIN
  IF p_restaurant_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT COALESCE(platform_suspended, false) INTO v_rest_suspended
  FROM public.restaurants
  WHERE id = p_restaurant_id;

  IF v_rest_suspended THEN
    RETURN false;
  END IF;

  SELECT * INTO v_sub FROM public.subscriptions WHERE restaurant_id = p_restaurant_id LIMIT 1;
  IF v_sub.id IS NULL THEN
    RETURN false;
  END IF;
  SELECT * INTO v_plan FROM public.plans WHERE id = v_sub.plan_id LIMIT 1;

  v_eff := private.resolve_effective_subscription_status(
    v_sub.status,
    v_sub.trial_end,
    v_sub.current_period_end,
    v_sub.grace_period_ends_at,
    v_sub.cancel_at_period_end,
    COALESCE(v_sub.grace_days_override, v_plan.grace_period_days, 5),
    v_rest_suspended
  );

  RETURN v_eff IN ('trialing', 'active', 'grace_period');
END;
$$;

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
  IF NOT private.is_restaurant_member(p_restaurant_id, auth.uid())
     AND NOT private.is_platform_admin(auth.uid()) THEN
    RETURN false;
  END IF;
  RETURN private.is_restaurant_subscription_active(p_restaurant_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.can_add_restaurant_resource(
  p_restaurant_id uuid,
  p_resource text
)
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
  IF NOT private.is_restaurant_member(p_restaurant_id, auth.uid())
     AND NOT private.is_platform_admin(auth.uid()) THEN
    RETURN false;
  END IF;
  -- Route through centralized read check (concurrency serialization is handled by BEFORE INSERT triggers & RPC locks)
  IF p_resource = 'tables' AND NOT private.has_feature_entitlement(p_restaurant_id, 'table_management') THEN
    RETURN false;
  ELSIF p_resource = 'menu_items' AND NOT private.has_feature_entitlement(p_restaurant_id, 'menu_management') THEN
    RETURN false;
  ELSIF p_resource = 'reservations' AND NOT private.has_feature_entitlement(p_restaurant_id, 'reservations') THEN
    RETURN false;
  END IF;
  RETURN private.check_and_lock_resource_limit(p_restaurant_id, p_resource, 1, false);
END;
$$;

-- Concurrency-safe BEFORE INSERT triggers for tables, menu items & reservations (covers direct RLS inserts too)
CREATE OR REPLACE FUNCTION public.enforce_subscription_resource_insert_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
BEGIN
  IF TG_TABLE_NAME = 'dining_tables' THEN
    PERFORM private.assert_feature_entitlement(NEW.restaurant_id, 'table_management');
    PERFORM private.check_and_lock_resource_limit(NEW.restaurant_id, 'tables', 1, true);
  ELSIF TG_TABLE_NAME = 'menu_items' THEN
    PERFORM private.assert_feature_entitlement(NEW.restaurant_id, 'menu_management');
    PERFORM private.check_and_lock_resource_limit(NEW.restaurant_id, 'menu_items', 1, true);
  ELSIF TG_TABLE_NAME = 'reservations' THEN
    PERFORM private.assert_feature_entitlement(NEW.restaurant_id, 'reservations');
    PERFORM private.check_and_lock_resource_limit(NEW.restaurant_id, 'reservations', 1, true);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_dining_tables_sub_limit ON public.dining_tables;
CREATE TRIGGER trg_dining_tables_sub_limit
  BEFORE INSERT ON public.dining_tables
  FOR EACH ROW EXECUTE FUNCTION public.enforce_subscription_resource_insert_limit();

DROP TRIGGER IF EXISTS trg_menu_items_sub_limit ON public.menu_items;
CREATE TRIGGER trg_menu_items_sub_limit
  BEFORE INSERT ON public.menu_items
  FOR EACH ROW EXECUTE FUNCTION public.enforce_subscription_resource_insert_limit();

DROP TRIGGER IF EXISTS trg_reservations_sub_limit ON public.reservations;
CREATE TRIGGER trg_reservations_sub_limit
  BEFORE INSERT ON public.reservations
  FOR EACH ROW EXECUTE FUNCTION public.enforce_subscription_resource_insert_limit();

-- ----------------------------------------------------------------------------
-- 2. Feature-Gated RLS Policy Refinements (Database Authoritative)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_plan_visible_to_caller(p_plan_id uuid)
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
  IF private.is_platform_admin(auth.uid()) THEN
    RETURN true;
  END IF;
  RETURN EXISTS (
    SELECT 1
    FROM public.subscriptions s
    WHERE s.plan_id = p_plan_id
      AND private.is_restaurant_member(s.restaurant_id, auth.uid())
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_plan_visible_to_caller(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_plan_visible_to_caller(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.has_restaurant_feature(
  p_restaurant_id uuid,
  p_feature_key text
)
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
  IF NOT (
    private.is_restaurant_member(p_restaurant_id, auth.uid())
    OR private.is_platform_admin(auth.uid())
  ) THEN
    RETURN false;
  END IF;
  RETURN private.has_feature_entitlement(p_restaurant_id, p_feature_key);
END;
$$;

REVOKE ALL ON FUNCTION public.has_restaurant_feature(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_restaurant_feature(uuid, text) TO authenticated;

DROP POLICY IF EXISTS plans_select_active ON public.plans;
CREATE POLICY plans_select_active ON public.plans
  FOR SELECT TO anon, authenticated
  USING (
    (is_active = true AND archived_at IS NULL)
    OR public.is_plan_visible_to_caller(id)
  );

DROP POLICY IF EXISTS staff_shifts_write ON public.staff_shifts;
CREATE POLICY staff_shifts_write ON public.staff_shifts
  FOR ALL TO authenticated
  USING (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.has_restaurant_feature(restaurant_id, 'staff_shifts')
  )
  WITH CHECK (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.has_restaurant_feature(restaurant_id, 'staff_shifts')
  );

DROP POLICY IF EXISTS suppliers_write ON public.suppliers;
CREATE POLICY suppliers_write ON public.suppliers
  FOR ALL TO authenticated
  USING (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.has_restaurant_feature(restaurant_id, 'suppliers_purchasing')
  )
  WITH CHECK (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.has_restaurant_feature(restaurant_id, 'suppliers_purchasing')
  );

DROP POLICY IF EXISTS inventory_items_insert_delete ON public.inventory_items;
CREATE POLICY inventory_items_insert_delete ON public.inventory_items
  FOR ALL TO authenticated
  USING (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.has_restaurant_feature(restaurant_id, 'inventory_management')
  )
  WITH CHECK (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.has_restaurant_feature(restaurant_id, 'inventory_management')
  );

DROP POLICY IF EXISTS purchase_orders_write ON public.purchase_orders;
CREATE POLICY purchase_orders_write ON public.purchase_orders
  FOR ALL TO authenticated
  USING (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.has_restaurant_feature(restaurant_id, 'suppliers_purchasing')
  )
  WITH CHECK (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.has_restaurant_feature(restaurant_id, 'suppliers_purchasing')
  );

DROP POLICY IF EXISTS purchase_order_items_write ON public.purchase_order_items;
CREATE POLICY purchase_order_items_write ON public.purchase_order_items
  FOR ALL TO authenticated
  USING (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.has_restaurant_feature(restaurant_id, 'suppliers_purchasing')
  )
  WITH CHECK (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.has_restaurant_feature(restaurant_id, 'suppliers_purchasing')
  );

DROP POLICY IF EXISTS reservations_write ON public.reservations;
CREATE POLICY reservations_write ON public.reservations
  FOR ALL TO authenticated
  USING (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager', 'waiter'])
    AND public.has_restaurant_feature(restaurant_id, 'reservations')
  )
  WITH CHECK (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager', 'waiter'])
    AND public.has_restaurant_feature(restaurant_id, 'reservations')
  );

DROP POLICY IF EXISTS customers_write ON public.customers;
CREATE POLICY customers_write ON public.customers
  FOR ALL TO authenticated
  USING (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.has_restaurant_feature(restaurant_id, 'customer_crm')
  )
  WITH CHECK (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.has_restaurant_feature(restaurant_id, 'customer_crm')
  );

DROP POLICY IF EXISTS marketing_campaigns_write ON public.marketing_campaigns;
CREATE POLICY marketing_campaigns_write ON public.marketing_campaigns
  FOR ALL TO authenticated
  USING (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.has_restaurant_feature(restaurant_id, 'marketing_campaigns')
  )
  WITH CHECK (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.has_restaurant_feature(restaurant_id, 'marketing_campaigns')
  );

DROP POLICY IF EXISTS restaurant_integrations_write ON public.restaurant_integrations;
CREATE POLICY restaurant_integrations_write ON public.restaurant_integrations
  FOR ALL TO authenticated
  USING (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.has_restaurant_feature(restaurant_id, 'custom_integrations')
  )
  WITH CHECK (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    AND public.has_restaurant_feature(restaurant_id, 'custom_integrations')
  );

-- ----------------------------------------------------------------------------
-- 3. Authoritative Entitlements Read RPC & Storage Quota Registration
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_restaurant_entitlements(p_restaurant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rest public.restaurants%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_effective_status text;
  v_plan_features text[];
  v_addon_features text[];
  v_all_features text[];
  v_addons_json jsonb;
  v_window_start timestamptz;
  v_tables_used bigint := 0;
  v_menu_items_used bigint := 0;
  v_staff_used bigint := 0;
  v_orders_used bigint := 0;
  v_outlets_used bigint := 0;
  v_storage_bytes_used bigint := 0;
  v_reservations_used bigint := 0;
  v_limit_tables bigint;
  v_limit_menu_items bigint;
  v_limit_staff bigint;
  v_limit_orders bigint;
  v_limit_outlets bigint;
  v_limit_storage_mb bigint;
  v_limit_reservations bigint;
  v_now timestamptz := timezone('utc', now());
BEGIN
  IF v_uid IS NULL OR (NOT private.is_restaurant_member(p_restaurant_id, v_uid) AND NOT private.is_platform_admin(v_uid)) THEN
    RAISE EXCEPTION 'Access denied: active restaurant membership required';
  END IF;

  SELECT * INTO v_rest FROM public.restaurants WHERE id = p_restaurant_id;
  IF v_rest.id IS NULL THEN
    RAISE EXCEPTION 'Restaurant not found';
  END IF;

  v_sub := private.reconcile_subscription_lifecycle(p_restaurant_id);
  IF v_sub.id IS NOT NULL THEN
    SELECT * INTO v_plan FROM public.plans WHERE id = v_sub.plan_id;
  END IF;

  v_effective_status := private.resolve_effective_subscription_status(
    v_sub.status,
    v_sub.trial_end,
    v_sub.current_period_end,
    v_sub.grace_period_ends_at,
    v_sub.cancel_at_period_end,
    COALESCE(v_sub.grace_days_override, v_plan.grace_period_days, 5),
    v_rest.platform_suspended
  );

  SELECT COALESCE(array_agg(pf.feature_key ORDER BY pf.feature_key), ARRAY[]::text[])
  INTO v_plan_features
  FROM public.plan_features pf
  WHERE pf.plan_id = v_sub.plan_id
    AND pf.enabled = true;

  SELECT COALESCE(array_agg(DISTINCT fk), ARRAY[]::text[])
  INTO v_addon_features
  FROM public.restaurant_addons ra
  JOIN public.addons a ON a.id = ra.addon_id
  CROSS JOIN LATERAL unnest(a.granted_feature_keys) AS fk
  WHERE ra.restaurant_id = p_restaurant_id
    AND ra.status = 'active'
    AND (ra.current_period_end IS NULL OR ra.current_period_end > v_now);

  IF v_effective_status IN ('trialing', 'active', 'grace_period') THEN
    SELECT COALESCE(array_agg(DISTINCT fk ORDER BY fk), ARRAY[]::text[])
    INTO v_all_features
    FROM unnest(COALESCE(v_plan_features, ARRAY[]::text[]) || COALESCE(v_addon_features, ARRAY[]::text[])) AS fk;
  ELSE
    v_all_features := ARRAY[]::text[];
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', ra.id,
    'addonId', a.id,
    'slug', a.slug,
    'name', a.name,
    'addonType', a.addon_type,
    'quantity', ra.quantity,
    'status', ra.status,
    'billingCycle', ra.billing_cycle,
    'grantedFeatureKeys', a.granted_feature_keys,
    'resourceDeltas', a.resource_deltas,
    'startedAt', ra.started_at,
    'currentPeriodEnd', ra.current_period_end
  ) ORDER BY a.display_order, ra.created_at), '[]'::jsonb)
  INTO v_addons_json
  FROM public.restaurant_addons ra
  JOIN public.addons a ON a.id = ra.addon_id
  WHERE ra.restaurant_id = p_restaurant_id
    AND ra.status = 'active'
    AND (ra.current_period_end IS NULL OR ra.current_period_end > v_now);

  v_window_start := COALESCE(v_sub.current_period_start, date_trunc('month', v_now));
  IF v_sub.billing_cycle = 'annual' AND v_window_start < date_trunc('month', v_now) THEN
    v_window_start := date_trunc('month', v_now);
  END IF;

  SELECT count(*) INTO v_tables_used FROM public.dining_tables WHERE restaurant_id = p_restaurant_id;
  SELECT count(*) INTO v_menu_items_used FROM public.menu_items WHERE restaurant_id = p_restaurant_id;
  SELECT
    (SELECT count(*) FROM public.restaurant_members WHERE restaurant_id = p_restaurant_id AND status = 'active')
    +
    (SELECT count(*) FROM public.staff_invitations WHERE restaurant_id = p_restaurant_id AND status = 'pending' AND expires_at > v_now)
  INTO v_staff_used;
  SELECT count(*) INTO v_orders_used
  FROM public.orders
  WHERE restaurant_id = p_restaurant_id
    AND status != 'cancelled'
    AND created_at >= v_window_start;
  SELECT count(DISTINCT rm.restaurant_id) INTO v_outlets_used
  FROM public.restaurant_members rm
  WHERE rm.user_id = v_rest.owner_id
    AND rm.role = 'owner'
    AND rm.status = 'active';
  SELECT COALESCE(sum(size_bytes), 0) INTO v_storage_bytes_used
  FROM public.restaurant_storage_objects
  WHERE restaurant_id = p_restaurant_id;
  SELECT count(*) INTO v_reservations_used
  FROM public.reservations
  WHERE restaurant_id = p_restaurant_id
    AND status IN ('pending', 'confirmed', 'seated');

  v_limit_tables := private.get_effective_limit_value(p_restaurant_id, 'max_tables');
  v_limit_menu_items := private.get_effective_limit_value(p_restaurant_id, 'max_menu_items');
  v_limit_staff := private.get_effective_limit_value(p_restaurant_id, 'max_staff');
  v_limit_orders := private.get_effective_limit_value(p_restaurant_id, 'max_monthly_orders');
  v_limit_outlets := private.get_effective_limit_value(p_restaurant_id, 'max_outlets');
  v_limit_storage_mb := private.get_effective_limit_value(p_restaurant_id, 'max_storage_mb');
  v_limit_reservations := private.get_effective_limit_value(p_restaurant_id, 'max_reservations');

  RETURN jsonb_build_object(
    'restaurantId', p_restaurant_id,
    'effectiveStatus', v_effective_status,
    'isOperational', v_effective_status IN ('trialing', 'active', 'grace_period'),
    'isReadOnly', v_effective_status NOT IN ('trialing', 'active', 'grace_period'),
    'isTrial', v_effective_status = 'trialing',
    'inGracePeriod', v_effective_status = 'grace_period',
    'trialDaysLeft', CASE
      WHEN v_effective_status = 'trialing' AND v_sub.trial_end IS NOT NULL
        THEN GREATEST(0, ceil(extract(epoch FROM (v_sub.trial_end - v_now)) / 86400.0)::integer)
      ELSE 0
    END,
    'graceDaysLeft', CASE
      WHEN v_effective_status = 'grace_period'
        THEN GREATEST(0, ceil(extract(epoch FROM (
          COALESCE(v_sub.grace_period_ends_at, v_sub.current_period_end + make_interval(days => COALESCE(v_sub.grace_days_override, v_plan.grace_period_days, 5))) - v_now
        )) / 86400.0)::integer)
      ELSE 0
    END,
    'subscription', CASE WHEN v_sub.id IS NULL THEN NULL ELSE to_jsonb(v_sub) END,
    'plan', CASE WHEN v_plan.id IS NULL THEN NULL ELSE to_jsonb(v_plan) END,
    'enabledFeatures', to_jsonb(COALESCE(v_all_features, ARRAY[]::text[])),
    'planFeatures', to_jsonb(COALESCE(v_plan_features, ARRAY[]::text[])),
    'addonFeatures', to_jsonb(COALESCE(v_addon_features, ARRAY[]::text[])),
    'activeAddons', v_addons_json,
    'limits', jsonb_build_object(
      'max_tables', v_limit_tables,
      'max_menu_items', v_limit_menu_items,
      'max_staff', v_limit_staff,
      'max_monthly_orders', v_limit_orders,
      'max_outlets', v_limit_outlets,
      'max_storage_mb', v_limit_storage_mb,
      'max_reservations', v_limit_reservations
    ),
    'usage', jsonb_build_object(
      'tables', v_tables_used,
      'menu_items', v_menu_items_used,
      'staff', v_staff_used,
      'monthly_orders', v_orders_used,
      'outlets', v_outlets_used,
      'storage_bytes', v_storage_bytes_used,
      'storage_mb', round((v_storage_bytes_used::numeric / 1048576.0), 2),
      'reservations', v_reservations_used,
      'billingPeriodStart', v_window_start,
      'billingPeriodEnd', v_sub.current_period_end
    ),
    'computedAt', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_restaurant_entitlements(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_restaurant_entitlements(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.register_restaurant_storage_upload(
  p_restaurant_id uuid,
  p_object_path text,
  p_mime_type text,
  p_size_bytes bigint,
  p_bucket_id text DEFAULT 'scanza-media'
)
RETURNS public.restaurant_storage_objects
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_size bigint := GREATEST(1, COALESCE(p_size_bytes, 0));
  v_row public.restaurant_storage_objects%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.has_restaurant_role(p_restaurant_id, ARRAY['owner', 'manager'], v_uid) THEN
    RAISE EXCEPTION 'Only restaurant owners or managers can register media uploads';
  END IF;

  IF NOT private.is_restaurant_subscription_active(p_restaurant_id) THEN
    RAISE EXCEPTION '[SUBSCRIPTION_INACTIVE] Active subscription required to upload files';
  END IF;

  IF p_object_path IS NULL OR p_object_path NOT LIKE (p_restaurant_id::text || '/%') THEN
    RAISE EXCEPTION 'Storage path must reside strictly inside tenant folder';
  END IF;

  IF NOT private.has_feature_entitlement(p_restaurant_id, 'custom_branding')
     AND NOT private.has_feature_entitlement(p_restaurant_id, 'menu_management') THEN
    RAISE EXCEPTION '[FEATURE_NOT_INCLUDED:custom_branding] Media upload entitlement required';
  END IF;

  PERFORM private.check_and_lock_resource_limit(p_restaurant_id, 'storage_bytes', v_size, true);

  INSERT INTO public.restaurant_storage_objects (
    restaurant_id, bucket_id, object_path, mime_type, size_bytes, uploaded_by
  )
  VALUES (
    p_restaurant_id,
    COALESCE(NULLIF(trim(p_bucket_id), ''), 'scanza-media'),
    trim(p_object_path),
    COALESCE(NULLIF(trim(p_mime_type), ''), 'application/octet-stream'),
    v_size,
    v_uid
  )
  ON CONFLICT (object_path)
  DO UPDATE SET
    bucket_id = EXCLUDED.bucket_id,
    size_bytes = EXCLUDED.size_bytes,
    mime_type = EXCLUDED.mime_type,
    uploaded_by = EXCLUDED.uploaded_by
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.register_restaurant_storage_upload(uuid, text, text, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_restaurant_storage_upload(uuid, text, text, bigint, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Upgrade Onboarding & Core/Phase-2 RPCs with Entitlements & Quota Locks
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_restaurant_onboarding(
  p_name text,
  p_location text,
  p_cuisine text DEFAULT 'Contemporary Dining',
  p_plan_slug text DEFAULT 'growth',
  p_billing_cycle text DEFAULT 'monthly'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_allow_signups boolean := true;
  v_existing_onboarding uuid;
  v_existing_owned_count integer := 0;
  v_max_allowed_outlets bigint := 1;
  v_primary_rest_id uuid;
  v_rest_id uuid;
  v_member_id uuid;
  v_sub_id uuid;
  v_slug text;
  v_cycle text := CASE WHEN lower(COALESCE(p_billing_cycle, 'monthly')) = 'annual' THEN 'annual' ELSE 'monthly' END;
  v_now timestamptz := timezone('utc', now());
  v_trial_days integer := 14;
  v_init_status text;
  v_trial_end timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to complete restaurant onboarding';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('onboarding:' || v_uid::text));

  IF char_length(trim(COALESCE(p_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Restaurant name must be at least 2 characters';
  END IF;
  IF char_length(trim(COALESCE(p_location, ''))) < 2 THEN
    RAISE EXCEPTION 'Restaurant location is required';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;

  SELECT allow_new_signups, default_trial_days
  INTO v_allow_signups, v_trial_days
  FROM public.platform_settings
  WHERE id = 1;

  IF COALESCE(v_allow_signups, true) = false THEN
    RAISE EXCEPTION 'New restaurant registrations are currently paused by platform administration';
  END IF;

  -- Idempotency if called concurrently right after signup while creating first restaurant
  SELECT rm.restaurant_id INTO v_existing_onboarding
  FROM public.restaurant_members rm
  JOIN public.restaurants r ON r.id = rm.restaurant_id
  WHERE rm.user_id = v_uid
    AND rm.role = 'owner'
    AND rm.status = 'active'
    AND lower(trim(r.name)) = lower(trim(p_name))
    AND r.created_at > v_now - interval '15 seconds'
  LIMIT 1;

  IF v_existing_onboarding IS NOT NULL THEN
    RETURN (
      SELECT jsonb_build_object(
        'restaurant', to_jsonb(r),
        'subscription', to_jsonb(s),
        'membership', to_jsonb(rm)
      )
      FROM public.restaurants r
      JOIN public.restaurant_members rm ON rm.restaurant_id = r.id AND rm.user_id = v_uid
      LEFT JOIN public.subscriptions s ON s.restaurant_id = r.id
      WHERE r.id = v_existing_onboarding
      LIMIT 1
    );
  END IF;

  -- If owner already has >= 1 restaurant, enforce multi_outlet & max_outlets across existing restaurants
  SELECT count(*)
  INTO v_existing_owned_count
  FROM public.restaurant_members rm
  WHERE rm.user_id = v_uid
    AND rm.role = 'owner'
    AND rm.status = 'active';

  IF v_existing_owned_count > 0 THEN
    SELECT max(COALESCE(lim, 999999))
    INTO v_max_allowed_outlets
    FROM (
      SELECT private.get_effective_limit_value(rm.restaurant_id, 'max_outlets') AS lim
      FROM public.restaurant_members rm
      WHERE rm.user_id = v_uid AND rm.role = 'owner' AND rm.status = 'active'
        AND private.is_restaurant_subscription_active(rm.restaurant_id)
    ) q;

    IF NOT EXISTS (
      SELECT 1
      FROM public.restaurant_members rm
      WHERE rm.user_id = v_uid AND rm.role = 'owner' AND rm.status = 'active'
        AND private.has_feature_entitlement(rm.restaurant_id, 'multi_outlet')
    ) THEN
      RAISE EXCEPTION '[FEATURE_NOT_INCLUDED:multi_outlet] Creating additional restaurant outlets requires Multi-Outlet support or an Additional Outlet add-on.';
    END IF;

    IF v_existing_owned_count >= COALESCE(v_max_allowed_outlets, 1) THEN
      RAISE EXCEPTION '[RESOURCE_LIMIT_REACHED:max_outlets:%:%] Outlet limit reached (% of % allowed). Upgrade or purchase an Additional Outlet add-on.',
        v_existing_owned_count, COALESCE(v_max_allowed_outlets, 1), v_existing_owned_count, COALESCE(v_max_allowed_outlets, 1);
    END IF;
  END IF;

  -- Resolve exact active non-archived database plan (supports starter, growth, pro, enterprise & admin-created plans)
  SELECT * INTO v_plan
  FROM public.plans
  WHERE slug = COALESCE(NULLIF(lower(trim(p_plan_slug)), ''), 'growth')
    AND is_active = true
    AND archived_at IS NULL
  LIMIT 1;

  IF v_plan.id IS NULL THEN
    RAISE EXCEPTION '[PLAN_ARCHIVED] Selected plan "%" is inactive, archived, or does not exist', p_plan_slug;
  END IF;

  v_slug := public.generate_unique_restaurant_slug(p_name);

  INSERT INTO public.restaurants (
    name, slug, tagline, description, email, phone, address, city, cuisine,
    owner_id, status, onboarding_completed
  )
  VALUES (
    trim(p_name),
    v_slug,
    COALESCE(NULLIF(trim(p_cuisine), ''), 'Contemporary Dining') || ' · Digital QR Ordering',
    'Welcome to ' || trim(p_name) || '. Browse our menu and order directly from your table.',
    COALESCE(v_profile.email, ''),
    COALESCE(v_profile.phone, ''),
    trim(p_location),
    trim(p_location),
    COALESCE(NULLIF(trim(p_cuisine), ''), 'Contemporary Dining'),
    v_uid,
    'open',
    true
  )
  RETURNING id INTO v_rest_id;

  PERFORM set_config('app.trusted_onboarding', 'true', true);

  INSERT INTO public.restaurant_members (
    restaurant_id, user_id, role, status, display_name, email, phone,
    employee_code, zone, shift
  )
  VALUES (
    v_rest_id,
    v_uid,
    'owner',
    'active',
    COALESCE(NULLIF(v_profile.full_name, ''), split_part(COALESCE(v_profile.email, 'Owner'), '@', 1)),
    COALESCE(v_profile.email, ''),
    COALESCE(v_profile.phone, ''),
    'EMP-001',
    'Front Desk',
    'Full Day'
  )
  RETURNING id INTO v_member_id;

  IF COALESCE(v_plan.trial_enabled, true) AND COALESCE(v_plan.trial_days, v_trial_days, 14) > 0 THEN
    v_init_status := 'trialing';
    v_trial_end := v_now + make_interval(days => COALESCE(v_plan.trial_days, v_trial_days, 14));
  ELSE
    v_init_status := 'pending_payment';
    v_trial_end := NULL;
  END IF;

  INSERT INTO public.subscriptions (
    restaurant_id, plan_id, status, billing_cycle,
    trial_start, trial_end, current_period_start, current_period_end,
    auto_renew, payment_note
  )
  VALUES (
    v_rest_id,
    v_plan.id,
    v_init_status,
    v_cycle,
    CASE WHEN v_init_status = 'trialing' THEN v_now ELSE NULL END,
    v_trial_end,
    v_now,
    COALESCE(v_trial_end, v_now + interval '30 days'),
    false,
    CASE
      WHEN v_init_status = 'trialing'
        THEN COALESCE(v_plan.trial_days, v_trial_days, 14) || '-day free trial active'
      ELSE 'Awaiting initial subscription checkout payment'
    END
  )
  RETURNING id INTO v_sub_id;

  INSERT INTO public.subscription_events (
    restaurant_id, subscription_id, actor_user_id, event_type,
    to_status, to_plan_slug, details
  )
  VALUES (
    v_rest_id, v_sub_id, v_uid,
    CASE WHEN v_init_status = 'trialing' THEN 'trial_started' ELSE 'activated' END,
    v_init_status, v_plan.slug,
    jsonb_build_object('billing_cycle', v_cycle, 'plan_slug', v_plan.slug)
  );

  INSERT INTO public.activity_logs (restaurant_id, actor_user_id, actor_name, action, module, details)
  VALUES (
    v_rest_id,
    v_uid,
    COALESCE(NULLIF(v_profile.full_name, ''), v_profile.email, 'Owner'),
    'Completed Onboarding',
    'Setup',
    'Created restaurant "' || trim(p_name) || '" with ' || v_plan.name || ' (' || v_init_status || ').'
  );

  RETURN jsonb_build_object(
    'restaurant', (SELECT to_jsonb(r) FROM public.restaurants r WHERE r.id = v_rest_id),
    'subscription', (SELECT to_jsonb(s) FROM public.subscriptions s WHERE s.id = v_sub_id),
    'membership', (SELECT to_jsonb(m) FROM public.restaurant_members m WHERE m.id = v_member_id)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.regenerate_table_qr(p_table_id uuid)
RETURNS public.dining_tables
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_table public.dining_tables%ROWTYPE;
  v_updated public.dining_tables%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_table FROM public.dining_tables WHERE id = p_table_id FOR UPDATE;
  IF v_table.id IS NULL THEN
    RAISE EXCEPTION 'Table not found';
  END IF;

  IF NOT private.has_restaurant_role(v_table.restaurant_id, ARRAY['owner', 'manager'], v_uid) THEN
    RAISE EXCEPTION 'Insufficient permission to rotate QR credentials';
  END IF;

  PERFORM private.assert_feature_entitlement(v_table.restaurant_id, 'table_management');

  PERFORM set_config('app.trusted_qr_rotation', 'true', true);

  UPDATE public.dining_tables
  SET qr_token = encode(gen_random_bytes(16), 'hex'),
      qr_token_version = qr_token_version + 1,
      qr_active = true,
      qr_rotated_at = timezone('utc', now())
  WHERE id = p_table_id
  RETURNING * INTO v_updated;

  DELETE FROM public.qr_guest_sessions WHERE table_id = p_table_id;

  INSERT INTO public.activity_logs (restaurant_id, actor_user_id, actor_name, action, module, details)
  VALUES (
    v_table.restaurant_id,
    v_uid,
    private.resolve_actor_name(v_table.restaurant_id, v_uid, 'Manager'),
    'Rotated Table QR',
    'QR Management',
    'Regenerated QR token v' || v_updated.qr_token_version || ' for Table ' || v_updated.table_number || '.'
  );

  RETURN v_updated;
END;
$$;

CREATE OR REPLACE FUNCTION public.place_qr_order(
  p_restaurant_slug text,
  p_table_number text,
  p_qr_token text,
  p_items jsonb,
  p_customer_name text DEFAULT 'Table Guest',
  p_customer_phone text DEFAULT '',
  p_payment_method text DEFAULT 'UPI',
  p_special_instructions text DEFAULT NULL,
  p_qr_session_id text DEFAULT NULL,
  p_client_request_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_rest public.restaurants%ROWTYPE;
  v_table public.dining_tables%ROWTYPE;
  v_session public.qr_guest_sessions%ROWTYPE;
  v_existing_order public.orders%ROWTYPE;
  v_client_req_id text := NULLIF(trim(COALESCE(p_client_request_id, '')), '');
  v_order_id uuid;
  v_order_number text;
  v_initial_status text;
  v_subtotal numeric(10,2) := 0;
  v_tax numeric(10,2) := 0;
  v_service_charge numeric(10,2) := 0;
  v_total numeric(10,2) := 0;
  v_elem jsonb;
  v_item_uuid uuid;
  v_menu_item public.menu_items%ROWTYPE;
  v_cat_active boolean;
  v_qty integer;
  v_unit_price numeric(10,2);
  v_extra_delta numeric(10,2);
  v_sel_custom jsonb;
  v_custom_elem jsonb;
  v_group_rec jsonb;
  v_opt_rec jsonb;
  v_sel_group_id text;
  v_sel_opt_id text;
  v_seen_pairs text[];
  v_pair_key text;
  v_group_count integer;
  v_min_sel integer;
  v_max_sel integer;
  v_opt_delta numeric(10,2);
  v_opt_name text;
  v_grp_name text;
  v_validated_customs jsonb;
  v_waiter_name text;
  v_pay_method text := CASE WHEN p_payment_method IN ('UPI', 'Card', 'Cash', 'Online') THEN p_payment_method ELSE 'UPI' END;
  v_cust_name text;
  v_cust_phone text;
  v_notes text;
  v_order_items_json jsonb;
BEGIN
  IF v_client_req_id IS NULL OR char_length(v_client_req_id) < 8 OR char_length(v_client_req_id) > 128 THEN
    RAISE EXCEPTION 'Valid clientRequestId (8-128 characters) is required for idempotent order submission';
  END IF;

  SELECT * INTO v_rest
  FROM public.restaurants
  WHERE lower(slug) = lower(trim(COALESCE(p_restaurant_slug, '')))
  LIMIT 1;

  IF v_rest.id IS NULL THEN
    RAISE EXCEPTION 'Restaurant not found';
  END IF;

  PERFORM private.reconcile_subscription_lifecycle(v_rest.id);

  IF v_rest.platform_suspended OR NOT private.is_restaurant_subscription_active(v_rest.id) THEN
    RAISE EXCEPTION 'QR ordering is currently unavailable for this restaurant';
  END IF;
  IF NOT private.has_feature_entitlement(v_rest.id, 'qr_ordering') THEN
    RAISE EXCEPTION '[FEATURE_NOT_INCLUDED:qr_ordering] QR ordering is not included in this restaurant plan';
  END IF;
  IF v_rest.status != 'open' THEN
    RAISE EXCEPTION 'Restaurant is currently not accepting new orders';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('qr_order:' || v_rest.id::text || ':' || v_client_req_id));

  SELECT * INTO v_table
  FROM public.dining_tables
  WHERE restaurant_id = v_rest.id
    AND upper(table_number) = upper(trim(COALESCE(p_table_number, '')))
  FOR UPDATE;

  IF v_table.id IS NULL OR NOT v_table.is_active OR NOT v_table.qr_active OR v_table.status = 'disabled' THEN
    RAISE EXCEPTION 'Table is invalid or inactive for QR ordering';
  END IF;
  IF NULLIF(trim(COALESCE(p_qr_token, '')), '') IS NULL OR trim(p_qr_token) IS DISTINCT FROM v_table.qr_token THEN
    RAISE EXCEPTION 'Invalid or expired QR code token';
  END IF;

  IF NULLIF(trim(COALESCE(p_qr_session_id, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Valid guest QR session is required to place an order';
  END IF;

  SELECT * INTO v_session
  FROM public.qr_guest_sessions
  WHERE session_token = trim(p_qr_session_id)
    AND restaurant_id = v_rest.id
    AND table_id = v_table.id
    AND qr_token_version = v_table.qr_token_version
    AND expires_at > timezone('utc', now())
  LIMIT 1;

  IF v_session.id IS NULL THEN
    RAISE EXCEPTION 'Your table QR session expired or was rotated. Please rescan your table QR code.';
  END IF;

  SELECT * INTO v_existing_order
  FROM public.orders
  WHERE restaurant_id = v_rest.id
    AND client_request_id = v_client_req_id
  LIMIT 1;

  IF v_existing_order.id IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', oi.id,
      'order_id', oi.order_id,
      'menu_item_id', oi.menu_item_id,
      'item_name', oi.item_name,
      'base_price', oi.base_price,
      'unit_price', oi.unit_price,
      'quantity', oi.quantity,
      'item_total', oi.item_total,
      'dietary_type', oi.dietary_type,
      'image_url', oi.image_url,
      'special_instructions', oi.special_instructions,
      'customization_data', oi.customization_data,
      'kitchen_done', oi.kitchen_done
    )), '[]'::jsonb)
    INTO v_order_items_json
    FROM public.order_items oi WHERE oi.order_id = v_existing_order.id;

    RETURN jsonb_build_object(
      'order', jsonb_build_object(
        'id', v_existing_order.id,
        'restaurant_id', v_existing_order.restaurant_id,
        'table_number', v_existing_order.table_number,
        'order_number', v_existing_order.order_number,
        'order_type', v_existing_order.order_type,
        'customer_name', v_existing_order.customer_name,
        'customer_phone', v_existing_order.customer_phone,
        'status', v_existing_order.status,
        'subtotal', v_existing_order.subtotal,
        'tax_amount', v_existing_order.tax_amount,
        'service_charge_amount', v_existing_order.service_charge_amount,
        'discount_amount', v_existing_order.discount_amount,
        'total_amount', v_existing_order.total_amount,
        'tax_percentage', v_existing_order.tax_percentage,
        'special_instructions', v_existing_order.special_instructions,
        'payment_status', v_existing_order.payment_status,
        'payment_method', v_existing_order.payment_method,
        'priority', v_existing_order.priority,
        'waiter_name', v_existing_order.waiter_name,
        'served_at', v_existing_order.served_at,
        'created_at', v_existing_order.created_at
      ),
      'items', v_order_items_json
    );
  END IF;

  -- Enforce concurrency-safe monthly order quota AFTER idempotency check so retries succeed
  PERFORM private.check_and_lock_resource_limit(v_rest.id, 'monthly_orders', 1, true);

  IF p_items IS NULL OR jsonb_typeof(p_items) != 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'At least one menu item is required to place an order';
  END IF;
  IF jsonb_array_length(p_items) > 40 THEN
    RAISE EXCEPTION 'Maximum 40 distinct cart lines allowed per order';
  END IF;

  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := COALESCE((v_elem ->> 'quantity')::integer, 0);
    IF v_qty < 1 OR v_qty > 50 THEN
      RAISE EXCEPTION 'Invalid item quantity (must be between 1 and 50)';
    END IF;

    v_item_uuid := NULLIF(v_elem ->> 'menuItemId', '')::uuid;
    SELECT * INTO v_menu_item
    FROM public.menu_items
    WHERE id = v_item_uuid AND restaurant_id = v_rest.id;

    IF v_menu_item.id IS NULL THEN
      RAISE EXCEPTION 'Menu item does not belong to this restaurant';
    END IF;

    SELECT mc.is_active INTO v_cat_active
    FROM public.menu_categories mc
    WHERE mc.id = v_menu_item.category_id AND mc.restaurant_id = v_rest.id;

    IF NOT COALESCE(v_cat_active, false) OR NOT v_menu_item.is_available THEN
      RAISE EXCEPTION 'Item "%" is currently unavailable', v_menu_item.name;
    END IF;

    v_extra_delta := 0;
    v_sel_custom := COALESCE(v_elem -> 'selectedCustomizations', '[]'::jsonb);
    IF jsonb_typeof(v_sel_custom) != 'array' THEN
      RAISE EXCEPTION 'Invalid customization payload';
    END IF;

    v_seen_pairs := ARRAY[]::text[];
    FOR v_custom_elem IN SELECT * FROM jsonb_array_elements(v_sel_custom)
    LOOP
      v_sel_group_id := trim(COALESCE(v_custom_elem ->> 'groupId', ''));
      v_sel_opt_id := trim(COALESCE(v_custom_elem ->> 'optionId', ''));
      v_pair_key := v_sel_group_id || '::' || v_sel_opt_id;

      IF v_sel_group_id = '' OR v_sel_opt_id = '' THEN
        RAISE EXCEPTION 'Invalid customization group or option reference';
      END IF;
      IF v_pair_key = ANY(v_seen_pairs) THEN
        RAISE EXCEPTION 'Duplicate customization option selected for %', v_menu_item.name;
      END IF;
      v_seen_pairs := array_append(v_seen_pairs, v_pair_key);

      SELECT g INTO v_group_rec
      FROM jsonb_array_elements(COALESCE(v_menu_item.customizations, '[]'::jsonb)) g
      WHERE g ->> 'id' = v_sel_group_id
      LIMIT 1;

      IF v_group_rec IS NULL THEN
        RAISE EXCEPTION 'Unknown customization group on item %', v_menu_item.name;
      END IF;

      SELECT o INTO v_opt_rec
      FROM jsonb_array_elements(COALESCE(v_group_rec -> 'options', '[]'::jsonb)) o
      WHERE o ->> 'id' = v_sel_opt_id
      LIMIT 1;

      IF v_opt_rec IS NULL OR NOT COALESCE((v_opt_rec ->> 'isAvailable')::boolean, true) THEN
        RAISE EXCEPTION 'Selected add-on option is unavailable on item %', v_menu_item.name;
      END IF;

      v_opt_delta := GREATEST(0, COALESCE((v_opt_rec ->> 'priceDelta')::numeric, 0));
      v_extra_delta := v_extra_delta + v_opt_delta;
    END LOOP;

    FOR v_group_rec IN SELECT * FROM jsonb_array_elements(COALESCE(v_menu_item.customizations, '[]'::jsonb))
    LOOP
      v_sel_group_id := v_group_rec ->> 'id';
      SELECT count(*) INTO v_group_count
      FROM jsonb_array_elements(v_sel_custom) ce
      WHERE trim(COALESCE(ce ->> 'groupId', '')) = v_sel_group_id;

      v_min_sel := COALESCE((v_group_rec ->> 'minSelection')::integer, CASE WHEN COALESCE((v_group_rec ->> 'required')::boolean, false) THEN 1 ELSE 0 END);
      v_max_sel := COALESCE((v_group_rec ->> 'maxSelection')::integer, CASE WHEN COALESCE(v_group_rec ->> 'selectionType', 'single') = 'single' THEN 1 ELSE 10 END);

      IF COALESCE((v_group_rec ->> 'required')::boolean, false) AND v_group_count < GREATEST(1, v_min_sel) THEN
        RAISE EXCEPTION 'Item "%" requires selecting an option for "%"', v_menu_item.name, COALESCE(v_group_rec ->> 'name', v_sel_group_id);
      END IF;
      IF COALESCE(v_group_rec ->> 'selectionType', 'single') = 'single' AND v_group_count > 1 THEN
        RAISE EXCEPTION 'Only one option allowed for "%" on %', COALESCE(v_group_rec ->> 'name', v_sel_group_id), v_menu_item.name;
      END IF;
      IF v_group_count > v_max_sel THEN
        RAISE EXCEPTION 'Maximum % selection(s) exceeded for "%"', v_max_sel, COALESCE(v_group_rec ->> 'name', v_sel_group_id);
      END IF;
    END LOOP;

    v_unit_price := v_menu_item.price + v_extra_delta;
    v_subtotal := v_subtotal + round(v_unit_price * v_qty, 2);
  END LOOP;

  v_tax := round(v_subtotal * (v_rest.gst_rate / 100.0), 2);
  v_service_charge := round(v_subtotal * (v_rest.service_charge_rate / 100.0), 2);
  v_total := round(v_subtotal + v_tax + v_service_charge, 2);

  v_order_number := 'SCZ-' || (1000 + floor(random() * 8999)::integer)::text || '-' || upper(substr(encode(gen_random_bytes(2), 'hex'), 1, 3));
  v_initial_status := CASE WHEN v_rest.auto_accept_orders THEN 'accepted' ELSE 'pending' END;
  v_cust_name := left(COALESCE(NULLIF(trim(p_customer_name), ''), 'Table Guest'), 120);
  v_cust_phone := left(COALESCE(NULLIF(trim(p_customer_phone), ''), ''), 40);
  v_notes := left(NULLIF(trim(COALESCE(p_special_instructions, '')), ''), 500);

  IF v_table.assigned_waiter_id IS NOT NULL THEN
    SELECT display_name INTO v_waiter_name FROM public.restaurant_members WHERE id = v_table.assigned_waiter_id LIMIT 1;
  END IF;

  INSERT INTO public.orders (
    restaurant_id, table_id, table_number, order_number, order_type,
    customer_name, customer_phone, status, subtotal, tax_amount,
    service_charge_amount, discount_amount, total_amount, tax_percentage,
    special_instructions, payment_status, payment_method, priority,
    waiter_name, qr_session_id, client_request_id
  )
  VALUES (
    v_rest.id, v_table.id, v_table.table_number, v_order_number, 'QR Order',
    v_cust_name, v_cust_phone, v_initial_status, round(v_subtotal, 2), v_tax,
    v_service_charge, 0, v_total, v_rest.gst_rate,
    v_notes, 'Pending', v_pay_method, 'normal',
    COALESCE(v_waiter_name, 'Unassigned'), v_session.session_token, v_client_req_id
  )
  RETURNING id INTO v_order_id;

  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_elem ->> 'quantity')::integer;
    v_item_uuid := (v_elem ->> 'menuItemId')::uuid;
    SELECT * INTO v_menu_item FROM public.menu_items WHERE id = v_item_uuid AND restaurant_id = v_rest.id;

    v_extra_delta := 0;
    v_validated_customs := '[]'::jsonb;
    v_sel_custom := COALESCE(v_elem -> 'selectedCustomizations', '[]'::jsonb);

    IF jsonb_array_length(v_sel_custom) > 0 THEN
      FOR v_custom_elem IN SELECT * FROM jsonb_array_elements(v_sel_custom)
      LOOP
        v_sel_group_id := trim(v_custom_elem ->> 'groupId');
        v_sel_opt_id := trim(v_custom_elem ->> 'optionId');

        SELECT g ->> 'name', o ->> 'name', GREATEST(0, COALESCE((o ->> 'priceDelta')::numeric, 0))
        INTO v_grp_name, v_opt_name, v_opt_delta
        FROM jsonb_array_elements(COALESCE(v_menu_item.customizations, '[]'::jsonb)) g
        CROSS JOIN LATERAL jsonb_array_elements(COALESCE(g -> 'options', '[]'::jsonb)) o
        WHERE g ->> 'id' = v_sel_group_id AND o ->> 'id' = v_sel_opt_id
        LIMIT 1;

        v_extra_delta := v_extra_delta + COALESCE(v_opt_delta, 0);
        v_validated_customs := v_validated_customs || jsonb_build_array(
          jsonb_build_object(
            'groupId', v_sel_group_id,
            'groupName', COALESCE(v_grp_name, ''),
            'optionId', v_sel_opt_id,
            'optionName', COALESCE(v_opt_name, ''),
            'priceDelta', COALESCE(v_opt_delta, 0)
          )
        );
      END LOOP;
    END IF;

    v_unit_price := v_menu_item.price + v_extra_delta;
    INSERT INTO public.order_items (
      order_id, restaurant_id, menu_item_id, item_name, base_price, unit_price,
      quantity, item_total, dietary_type, image_url, special_instructions, customization_data
    )
    VALUES (
      v_order_id, v_rest.id, v_menu_item.id, v_menu_item.name, v_menu_item.price, v_unit_price,
      v_qty, round(v_unit_price * v_qty, 2), v_menu_item.dietary_type, v_menu_item.image_url,
      left(NULLIF(trim(COALESCE(v_elem ->> 'specialInstructions', '')), ''), 250),
      v_validated_customs
    );
  END LOOP;

  INSERT INTO public.order_status_events (restaurant_id, order_id, previous_status, new_status, changed_by_name)
  VALUES (v_rest.id, v_order_id, NULL, v_initial_status, v_cust_name);

  UPDATE public.dining_tables
  SET status = 'ordering',
      guest_count = GREATEST(guest_count, 2),
      current_amount = current_amount + v_total
  WHERE id = v_table.id;

  INSERT INTO public.activity_logs (restaurant_id, actor_name, action, module, details)
  VALUES (
    v_rest.id,
    'Table ' || v_table.table_number,
    'Placed QR Order',
    'Customer Menu',
    v_order_number || ' (' || v_table.table_number || ') sent to kitchen.'
  );

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', oi.id,
    'order_id', oi.order_id,
    'menu_item_id', oi.menu_item_id,
    'item_name', oi.item_name,
    'base_price', oi.base_price,
    'unit_price', oi.unit_price,
    'quantity', oi.quantity,
    'item_total', oi.item_total,
    'dietary_type', oi.dietary_type,
    'image_url', oi.image_url,
    'special_instructions', oi.special_instructions,
    'customization_data', oi.customization_data,
    'kitchen_done', oi.kitchen_done
  )), '[]'::jsonb)
  INTO v_order_items_json
  FROM public.order_items oi WHERE oi.order_id = v_order_id;

  RETURN jsonb_build_object(
    'order', (
      SELECT jsonb_build_object(
        'id', o.id,
        'restaurant_id', o.restaurant_id,
        'table_number', o.table_number,
        'order_number', o.order_number,
        'order_type', o.order_type,
        'customer_name', o.customer_name,
        'customer_phone', o.customer_phone,
        'status', o.status,
        'subtotal', o.subtotal,
        'tax_amount', o.tax_amount,
        'service_charge_amount', o.service_charge_amount,
        'discount_amount', o.discount_amount,
        'total_amount', o.total_amount,
        'tax_percentage', o.tax_percentage,
        'special_instructions', o.special_instructions,
        'payment_status', o.payment_status,
        'payment_method', o.payment_method,
        'priority', o.priority,
        'waiter_name', o.waiter_name,
        'served_at', o.served_at,
        'created_at', o.created_at
      )
      FROM public.orders o WHERE o.id = v_order_id
    ),
    'items', v_order_items_json
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.create_manual_order(
  p_restaurant_id uuid,
  p_table_number text,
  p_menu_item_id uuid,
  p_quantity integer DEFAULT 1,
  p_order_type text DEFAULT 'Dine-In',
  p_customer_name text DEFAULT 'Walk-in Guest',
  p_customer_phone text DEFAULT '',
  p_priority text DEFAULT 'normal',
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rest public.restaurants%ROWTYPE;
  v_menu_item public.menu_items%ROWTYPE;
  v_cat_active boolean;
  v_table public.dining_tables%ROWTYPE;
  v_qty integer := GREATEST(1, LEAST(99, COALESCE(p_quantity, 1)));
  v_sub numeric(10,2);
  v_tax numeric(10,2);
  v_service_charge numeric(10,2);
  v_total numeric(10,2);
  v_order_id uuid;
  v_order_number text;
  v_actor text;
  v_type text := CASE WHEN p_order_type IN ('Dine-In', 'QR Order', 'Takeaway') THEN p_order_type ELSE 'Dine-In' END;
BEGIN
  IF v_uid IS NULL OR NOT private.has_restaurant_role(p_restaurant_id, ARRAY['owner', 'manager', 'waiter'], v_uid) THEN
    RAISE EXCEPTION 'Unauthorized to create manual orders for this restaurant';
  END IF;

  PERFORM private.assert_feature_entitlement(p_restaurant_id, 'manual_orders');
  PERFORM private.check_and_lock_resource_limit(p_restaurant_id, 'monthly_orders', 1, true);

  SELECT * INTO v_rest FROM public.restaurants WHERE id = p_restaurant_id;
  SELECT mi.*
  INTO v_menu_item
  FROM public.menu_items mi
  WHERE mi.id = p_menu_item_id AND mi.restaurant_id = p_restaurant_id;

  IF v_menu_item.id IS NULL THEN
    RAISE EXCEPTION 'Menu item does not belong to this restaurant';
  END IF;

  SELECT mc.is_active
  INTO v_cat_active
  FROM public.menu_categories mc
  WHERE mc.id = v_menu_item.category_id AND mc.restaurant_id = p_restaurant_id;

  IF NOT COALESCE(v_cat_active, false) OR NOT v_menu_item.is_available THEN
    RAISE EXCEPTION 'Selected menu item is currently unavailable';
  END IF;

  IF v_type != 'Takeaway' THEN
    SELECT * INTO v_table
    FROM public.dining_tables
    WHERE restaurant_id = p_restaurant_id
      AND upper(table_number) = upper(trim(COALESCE(p_table_number, '')))
    FOR UPDATE;

    IF v_table.id IS NULL OR NOT v_table.is_active OR v_table.status = 'disabled' THEN
      RAISE EXCEPTION 'Selected dining table is invalid or inactive in this restaurant';
    END IF;
  END IF;

  v_sub := round(v_menu_item.price * v_qty, 2);
  v_tax := round(v_sub * (v_rest.gst_rate / 100.0), 2);
  v_service_charge := CASE WHEN v_type = 'Takeaway' THEN 0 ELSE round(v_sub * (v_rest.service_charge_rate / 100.0), 2) END;
  v_total := round(v_sub + v_tax + v_service_charge, 2);
  v_order_number := 'SCZ-' || (1000 + floor(random() * 8999)::integer)::text || '-' || upper(substr(encode(gen_random_bytes(2), 'hex'), 1, 3));
  v_actor := private.resolve_actor_name(p_restaurant_id, v_uid, 'Staff');

  INSERT INTO public.orders (
    restaurant_id, table_id, table_number, order_number, order_type,
    customer_name, customer_phone, status, subtotal, tax_amount,
    service_charge_amount, discount_amount, total_amount, tax_percentage,
    special_instructions, payment_status, payment_method, priority, waiter_name
  )
  VALUES (
    p_restaurant_id,
    v_table.id,
    COALESCE(v_table.table_number, 'Takeaway'),
    v_order_number,
    v_type,
    left(COALESCE(NULLIF(trim(p_customer_name), ''), 'Walk-in Guest'), 120),
    left(COALESCE(NULLIF(trim(p_customer_phone), ''), 'Dine-In'), 40),
    'pending',
    v_sub, v_tax, v_service_charge, 0, v_total, v_rest.gst_rate,
    left(NULLIF(trim(COALESCE(p_notes, '')), ''), 500),
    'Pending', 'UPI',
    CASE WHEN p_priority = 'rush' THEN 'rush' ELSE 'normal' END,
    v_actor
  )
  RETURNING id INTO v_order_id;

  INSERT INTO public.order_items (
    order_id, restaurant_id, menu_item_id, item_name, base_price, unit_price,
    quantity, item_total, dietary_type, image_url
  )
  VALUES (
    v_order_id, p_restaurant_id, v_menu_item.id, v_menu_item.name, v_menu_item.price, v_menu_item.price,
    v_qty, v_sub, v_menu_item.dietary_type, v_menu_item.image_url
  );

  INSERT INTO public.order_status_events (restaurant_id, order_id, previous_status, new_status, changed_by, changed_by_name)
  VALUES (p_restaurant_id, v_order_id, NULL, 'pending', v_uid, v_actor);

  IF v_table.id IS NOT NULL THEN
    UPDATE public.dining_tables
    SET status = 'ordering',
        guest_count = GREATEST(guest_count, 2),
        current_amount = current_amount + v_total
    WHERE id = v_table.id;
  END IF;

  RETURN jsonb_build_object(
    'order', (SELECT to_jsonb(o) FROM public.orders o WHERE o.id = v_order_id),
    'items', (SELECT COALESCE(jsonb_agg(to_jsonb(oi)), '[]'::jsonb) FROM public.order_items oi WHERE oi.order_id = v_order_id)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.transition_order_status(
  p_order_id uuid,
  p_new_status text
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order public.orders%ROWTYPE;
  v_role text;
  v_actor text;
  v_updated public.orders%ROWTYPE;
  v_table_status text;
  v_remaining_balance numeric(10,2);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  v_role := private.get_restaurant_role(v_order.restaurant_id, v_uid);
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Access denied: not an active member of this restaurant';
  END IF;

  IF p_new_status NOT IN ('accepted', 'preparing', 'ready', 'served', 'completed', 'cancelled') THEN
    RAISE EXCEPTION 'Unsupported target order status "%"', p_new_status;
  END IF;

  IF v_role = 'kitchen_staff' AND p_new_status NOT IN ('accepted', 'preparing', 'ready') THEN
    RAISE EXCEPTION 'Kitchen staff can only perform kitchen transitions (accepted, preparing, ready)';
  ELSIF v_role = 'waiter' AND p_new_status NOT IN ('served', 'completed') THEN
    RAISE EXCEPTION 'Waiters can only mark ready orders as served or mark served orders completed';
  END IF;

  IF v_role = 'kitchen_staff' THEN
    PERFORM private.assert_feature_entitlement(v_order.restaurant_id, 'kitchen_display');
  ELSIF v_role = 'waiter' THEN
    PERFORM private.assert_feature_entitlement(v_order.restaurant_id, 'waiter_display');
  ELSE
    PERFORM private.assert_feature_entitlement(v_order.restaurant_id, 'order_management');
  END IF;

  IF v_order.status IN ('completed', 'cancelled') THEN
    RAISE EXCEPTION 'Order % is already in terminal status (%)', v_order.order_number, v_order.status;
  END IF;

  IF p_new_status = 'accepted' AND v_order.status != 'pending' THEN
    RAISE EXCEPTION 'Only pending orders can be accepted';
  ELSIF p_new_status = 'preparing' AND v_order.status NOT IN ('pending', 'accepted') THEN
    RAISE EXCEPTION 'Order must be pending or accepted before preparing';
  ELSIF p_new_status = 'ready' AND v_order.status NOT IN ('accepted', 'preparing') THEN
    RAISE EXCEPTION 'Order must be accepted or preparing before ready';
  ELSIF p_new_status = 'served' AND v_order.status != 'ready' THEN
    RAISE EXCEPTION 'Order must be ready before being marked served';
  ELSIF p_new_status = 'completed' AND v_order.status != 'served' THEN
    RAISE EXCEPTION 'Order must be served before being completed';
  ELSIF p_new_status = 'cancelled' AND v_order.status NOT IN ('pending', 'accepted', 'preparing', 'ready') THEN
    RAISE EXCEPTION 'Only non-served active orders can be cancelled';
  END IF;

  v_actor := private.resolve_actor_name(v_order.restaurant_id, v_uid, initcap(v_role));

  UPDATE public.orders
  SET status = p_new_status,
      served_at = CASE WHEN p_new_status = 'served' THEN timezone('utc', now()) ELSE served_at END,
      picked_up_at = CASE WHEN p_new_status = 'served' AND picked_up_at IS NULL THEN timezone('utc', now()) ELSE picked_up_at END,
      picked_up_by = CASE WHEN p_new_status = 'served' AND picked_up_by IS NULL THEN v_actor ELSE picked_up_by END
  WHERE id = p_order_id
  RETURNING * INTO v_updated;

  INSERT INTO public.order_status_events (restaurant_id, order_id, previous_status, new_status, changed_by, changed_by_name)
  VALUES (v_order.restaurant_id, v_order.id, v_order.status, p_new_status, v_uid, v_actor);

  v_table_status := CASE p_new_status
    WHEN 'accepted' THEN 'ordering'
    WHEN 'preparing' THEN 'preparing'
    WHEN 'ready' THEN 'food-ready'
    WHEN 'served' THEN 'served'
    WHEN 'completed' THEN 'cleaning'
    WHEN 'cancelled' THEN 'available'
    ELSE NULL
  END;

  IF v_table_status IS NOT NULL AND v_order.table_id IS NOT NULL THEN
    IF p_new_status IN ('completed', 'cancelled') THEN
      SELECT COALESCE(sum(o.total_amount), 0)
      INTO v_remaining_balance
      FROM public.orders o
      WHERE o.table_id = v_order.table_id
        AND o.id != v_order.id
        AND o.status NOT IN ('completed', 'cancelled');

      UPDATE public.dining_tables
      SET status = CASE WHEN v_remaining_balance > 0 THEN status ELSE v_table_status END,
          current_amount = v_remaining_balance,
          guest_count = CASE WHEN v_remaining_balance = 0 AND p_new_status = 'cancelled' THEN 0 ELSE guest_count END
      WHERE id = v_order.table_id;
    ELSE
      UPDATE public.dining_tables
      SET status = v_table_status
      WHERE id = v_order.table_id;
    END IF;
  END IF;

  INSERT INTO public.activity_logs (restaurant_id, actor_user_id, actor_name, action, module, details)
  VALUES (
    v_order.restaurant_id,
    v_uid,
    v_actor,
    'Order ' || initcap(p_new_status),
    'Kitchen & Orders',
    v_order.order_number || ' (' || v_order.table_number || ') moved from ' || v_order.status || ' to ' || p_new_status || '.'
  );

  RETURN v_updated;
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_order_item_kitchen_done(
  p_order_id uuid,
  p_order_item_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order public.orders%ROWTYPE;
  v_item public.order_items%ROWTYPE;
  v_all_done boolean;
  v_updated_order public.orders%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF NOT private.has_restaurant_role(v_order.restaurant_id, ARRAY['owner', 'manager', 'kitchen_staff'], v_uid) THEN
    RAISE EXCEPTION 'Only kitchen staff, managers, or owners can toggle kitchen item completion';
  END IF;

  PERFORM private.assert_feature_entitlement(v_order.restaurant_id, 'kitchen_display');

  IF v_order.status IN ('served', 'completed', 'cancelled') THEN
    RAISE EXCEPTION 'Cannot update prep items on terminal or already served orders';
  END IF;

  UPDATE public.order_items
  SET kitchen_done = NOT kitchen_done
  WHERE id = p_order_item_id AND order_id = p_order_id
  RETURNING * INTO v_item;

  IF v_item.id IS NULL THEN
    RAISE EXCEPTION 'Order item not found';
  END IF;

  SELECT bool_and(kitchen_done) INTO v_all_done
  FROM public.order_items
  WHERE order_id = p_order_id;

  IF v_all_done AND v_order.status IN ('accepted', 'preparing') THEN
    v_updated_order := public.transition_order_status(p_order_id, 'ready');
  ELSE
    v_updated_order := v_order;
  END IF;

  RETURN jsonb_build_object('order', to_jsonb(v_updated_order), 'item', to_jsonb(v_item));
END;
$$;

CREATE OR REPLACE FUNCTION public.update_service_request_status(
  p_request_id uuid,
  p_status text,
  p_assigned_member_id uuid DEFAULT NULL
)
RETURNS public.service_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_req public.service_requests%ROWTYPE;
  v_actor text;
  v_waiter public.restaurant_members%ROWTYPE;
  v_now timestamptz := timezone('utc', now());
  v_updated public.service_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_status NOT IN ('pending', 'accepted', 'in_progress', 'completed') THEN
    RAISE EXCEPTION 'Invalid service request status';
  END IF;

  SELECT * INTO v_req FROM public.service_requests WHERE id = p_request_id FOR UPDATE;
  IF v_req.id IS NULL THEN
    RAISE EXCEPTION 'Service request not found';
  END IF;

  IF NOT private.has_restaurant_role(v_req.restaurant_id, ARRAY['owner', 'manager', 'waiter'], v_uid) THEN
    RAISE EXCEPTION 'Insufficient permissions to update service requests';
  END IF;

  PERFORM private.assert_feature_entitlement(v_req.restaurant_id, 'waiter_display');

  IF v_req.status = 'completed' THEN
    RAISE EXCEPTION 'Completed service requests cannot be modified';
  END IF;
  IF p_status = 'pending' AND v_req.status != 'pending' THEN
    RAISE EXCEPTION 'Service request cannot revert to pending';
  ELSIF p_status = 'accepted' AND v_req.status != 'pending' THEN
    RAISE EXCEPTION 'Only pending requests can be accepted';
  ELSIF p_status = 'in_progress' AND v_req.status NOT IN ('pending', 'accepted') THEN
    RAISE EXCEPTION 'Invalid service request progression to in_progress';
  END IF;

  v_actor := private.resolve_actor_name(v_req.restaurant_id, v_uid, 'Waiter');

  IF p_assigned_member_id IS NOT NULL THEN
    SELECT * INTO v_waiter
    FROM public.restaurant_members
    WHERE id = p_assigned_member_id
      AND restaurant_id = v_req.restaurant_id
      AND status = 'active'
      AND role IN ('owner', 'manager', 'waiter');

    IF v_waiter.id IS NULL THEN
      RAISE EXCEPTION 'Assigned staff member must be an active waiter, manager, or owner of this restaurant';
    END IF;
  END IF;

  UPDATE public.service_requests
  SET status = p_status,
      assigned_to = COALESCE(v_waiter.id, assigned_to),
      assigned_waiter_name = COALESCE(v_waiter.display_name, assigned_waiter_name, v_actor),
      accepted_at = CASE WHEN p_status = 'accepted' AND accepted_at IS NULL THEN v_now ELSE accepted_at END,
      completed_at = CASE WHEN p_status = 'completed' THEN v_now ELSE completed_at END,
      history = history || jsonb_build_array(jsonb_build_object('status', p_status, 'timestamp', to_char(v_now, 'HH24:MI'), 'actor', v_actor))
  WHERE id = p_request_id
  RETURNING * INTO v_updated;

  IF p_status = 'completed' THEN
    IF v_req.table_id IS NOT NULL THEN
      UPDATE public.dining_tables
      SET customer_request = CASE
        WHEN EXISTS (
          SELECT 1 FROM public.service_requests sr
          WHERE sr.table_id = v_req.table_id AND sr.id != v_req.id AND sr.status != 'completed'
        ) THEN customer_request
        ELSE NULL
      END
      WHERE id = v_req.table_id;
    END IF;
    UPDATE public.restaurant_members
    SET completed_tasks_count = completed_tasks_count + 1
    WHERE restaurant_id = v_req.restaurant_id
      AND (id = v_updated.assigned_to OR user_id = v_uid);
  END IF;

  INSERT INTO public.activity_logs (restaurant_id, actor_user_id, actor_name, action, module, details)
  VALUES (
    v_req.restaurant_id,
    v_uid,
    v_actor,
    'Service Request ' || initcap(replace(p_status, '_', ' ')),
    'Waiter Service',
    v_req.table_number || ' (' || v_req.label || ') updated to ' || p_status || '.'
  );

  RETURN v_updated;
END;
$$;

-- Phase 2 RPCs upgraded with authoritative feature entitlements + concurrency quota locks
CREATE OR REPLACE FUNCTION public.settle_order_bill(
  p_restaurant_id uuid,
  p_order_id uuid,
  p_payment_method text DEFAULT 'UPI',
  p_reference text DEFAULT NULL
)
RETURNS public.payment_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order public.orders%ROWTYPE;
  v_tx public.payment_transactions%ROWTYPE;
  v_actor text;
  v_ref text;
  v_open_unpaid integer;
BEGIN
  IF v_uid IS NULL OR NOT private.has_restaurant_role(p_restaurant_id, ARRAY['owner', 'manager', 'waiter'], v_uid) THEN
    RAISE EXCEPTION 'Unauthorized: restaurant billing role required';
  END IF;

  PERFORM private.assert_feature_entitlement(p_restaurant_id, 'billing_pos');

  IF p_payment_method NOT IN ('UPI', 'Card', 'Cash', 'Online') THEN
    RAISE EXCEPTION 'Invalid payment method';
  END IF;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
    AND restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF v_order.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cancelled orders cannot be settled';
  END IF;

  IF v_order.payment_status = 'Paid' THEN
    RAISE EXCEPTION 'Order % is already paid', v_order.order_number;
  END IF;

  v_ref := COALESCE(
    NULLIF(trim(p_reference), ''),
    'TXN-' || upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 8))
  );

  UPDATE public.orders
  SET payment_status = 'Paid',
      payment_method = p_payment_method
  WHERE id = v_order.id;

  INSERT INTO public.payment_transactions (
    restaurant_id,
    order_id,
    order_number,
    table_number,
    payment_method,
    amount,
    tax_amount,
    reference_code,
    status,
    recorded_by
  ) VALUES (
    p_restaurant_id,
    v_order.id,
    v_order.order_number,
    v_order.table_number,
    p_payment_method,
    v_order.total_amount,
    v_order.tax_amount,
    v_ref,
    'settled',
    v_uid
  )
  RETURNING * INTO v_tx;

  IF v_order.table_id IS NOT NULL THEN
    SELECT count(*)
    INTO v_open_unpaid
    FROM public.orders o
    WHERE o.restaurant_id = p_restaurant_id
      AND o.table_id = v_order.table_id
      AND o.status NOT IN ('completed', 'cancelled')
      AND o.payment_status <> 'Paid';

    IF v_open_unpaid = 0 THEN
      UPDATE public.dining_tables
      SET current_amount = 0,
          customer_request = NULL,
          status = CASE
            WHEN status IN ('bill-requested', 'served', 'occupied') THEN 'available'
            ELSE status
          END
      WHERE id = v_order.table_id
        AND restaurant_id = p_restaurant_id;
    END IF;
  END IF;

  v_actor := private.resolve_actor_name(p_restaurant_id, v_uid, 'Billing Desk');
  INSERT INTO public.activity_logs (restaurant_id, actor_user_id, actor_name, action, module, details)
  VALUES (
    p_restaurant_id,
    v_uid,
    v_actor,
    'Settled order bill',
    'Billing',
    format('Settled %s (%s · INR %s)', v_order.order_number, p_payment_method, v_order.total_amount)
  );

  RETURN v_tx;
END;
$$;

CREATE OR REPLACE FUNCTION public.refund_payment_transaction(
  p_restaurant_id uuid,
  p_transaction_id uuid,
  p_reason text DEFAULT ''
)
RETURNS public.payment_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tx public.payment_transactions%ROWTYPE;
  v_actor text;
BEGIN
  IF v_uid IS NULL OR NOT private.has_restaurant_role(p_restaurant_id, ARRAY['owner', 'manager'], v_uid) THEN
    RAISE EXCEPTION 'Unauthorized: owner or manager role required for refunds';
  END IF;

  PERFORM private.assert_feature_entitlement(p_restaurant_id, 'billing_pos');

  SELECT *
  INTO v_tx
  FROM public.payment_transactions
  WHERE id = p_transaction_id
    AND restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF v_tx.id IS NULL THEN
    RAISE EXCEPTION 'Payment transaction not found';
  END IF;

  IF v_tx.status = 'refunded' THEN
    RAISE EXCEPTION 'Transaction is already refunded';
  END IF;

  UPDATE public.payment_transactions
  SET status = 'refunded',
      refunded_at = timezone('utc', now()),
      refund_reason = COALESCE(NULLIF(trim(p_reason), ''), 'Refund issued by restaurant management')
  WHERE id = v_tx.id
  RETURNING * INTO v_tx;

  IF v_tx.order_id IS NOT NULL THEN
    UPDATE public.orders
    SET payment_status = 'Refunded'
    WHERE id = v_tx.order_id
      AND restaurant_id = p_restaurant_id;
  END IF;

  v_actor := private.resolve_actor_name(p_restaurant_id, v_uid, 'Manager');
  INSERT INTO public.activity_logs (restaurant_id, actor_user_id, actor_name, action, module, details)
  VALUES (
    p_restaurant_id,
    v_uid,
    v_actor,
    'Issued payment refund',
    'Billing',
    format('Refunded %s (%s · INR %s)', v_tx.reference_code, v_tx.order_number, v_tx.amount)
  );

  RETURN v_tx;
END;
$$;

CREATE OR REPLACE FUNCTION public.invite_staff_member(
  p_restaurant_id uuid,
  p_email text,
  p_full_name text,
  p_role text,
  p_phone text DEFAULT '',
  p_zone text DEFAULT 'Main Dining',
  p_shift text DEFAULT 'Full Day'
)
RETURNS public.staff_invitations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean_email text := lower(trim(COALESCE(p_email, '')));
  v_clean_name text := trim(COALESCE(p_full_name, ''));
  v_actor text;
  v_invite public.staff_invitations%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.has_restaurant_role(p_restaurant_id, ARRAY['owner', 'manager'], v_uid) THEN
    RAISE EXCEPTION 'Unauthorized: only owners or managers can invite staff';
  END IF;

  IF p_role NOT IN ('manager', 'waiter', 'kitchen_staff') THEN
    RAISE EXCEPTION 'Invalid staff role: % (owner or platform admin cannot be invited)', p_role;
  END IF;

  IF v_clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Valid email address is required';
  END IF;

  IF char_length(v_clean_name) < 2 THEN
    RAISE EXCEPTION 'Staff full name must be at least 2 characters';
  END IF;

  PERFORM private.assert_feature_entitlement(p_restaurant_id, 'staff_invitations');
  PERFORM private.check_and_lock_resource_limit(p_restaurant_id, 'staff', 1, true);

  IF EXISTS (
    SELECT 1
    FROM public.restaurant_members rm
    WHERE rm.restaurant_id = p_restaurant_id
      AND lower(rm.email) = v_clean_email
      AND rm.status = 'active'
  ) THEN
    RAISE EXCEPTION 'An active staff member with email % already exists in this workspace', v_clean_email;
  END IF;

  v_actor := private.resolve_actor_name(p_restaurant_id, v_uid, 'Management');

  UPDATE public.staff_invitations
  SET status = 'expired'
  WHERE restaurant_id = p_restaurant_id
    AND lower(email) = v_clean_email
    AND status = 'pending'
    AND expires_at <= timezone('utc', now());

  IF EXISTS (
    SELECT 1
    FROM public.staff_invitations si
    WHERE si.restaurant_id = p_restaurant_id
      AND lower(si.email) = v_clean_email
      AND si.status = 'pending'
  ) THEN
    RAISE EXCEPTION 'A pending invitation already exists for %', v_clean_email;
  END IF;

  INSERT INTO public.staff_invitations (
    restaurant_id,
    email,
    full_name,
    phone,
    role,
    zone,
    shift,
    invited_by,
    invited_by_name
  ) VALUES (
    p_restaurant_id,
    v_clean_email,
    v_clean_name,
    trim(COALESCE(p_phone, '')),
    p_role,
    COALESCE(NULLIF(trim(p_zone), ''), 'Main Dining'),
    COALESCE(NULLIF(trim(p_shift), ''), 'Full Day'),
    v_uid,
    v_actor
  )
  RETURNING * INTO v_invite;

  INSERT INTO public.activity_logs (restaurant_id, actor_user_id, actor_name, action, module, details)
  VALUES (
    p_restaurant_id,
    v_uid,
    v_actor,
    'Invited staff member',
    'Staff',
    format('Sent %s invitation to %s (%s)', p_role, v_clean_name, v_clean_email)
  );

  RETURN v_invite;
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_staff_invitation(p_invite_id uuid)
RETURNS public.restaurant_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_user_email text;
  v_user_name text;
  v_invite public.staff_invitations%ROWTYPE;
  v_member public.restaurant_members%ROWTYPE;
  v_emp_code text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to accept an invitation';
  END IF;

  SELECT lower(COALESCE(u.email, '')) INTO v_user_email FROM auth.users u WHERE u.id = v_uid;
  SELECT COALESCE(NULLIF(trim(p.full_name), ''), '') INTO v_user_name FROM public.profiles p WHERE p.id = v_uid;

  SELECT *
  INTO v_invite
  FROM public.staff_invitations
  WHERE id = p_invite_id
  FOR UPDATE;

  IF v_invite.id IS NULL THEN
    RAISE EXCEPTION 'Invitation not found';
  END IF;

  IF v_invite.status <> 'pending' THEN
    RAISE EXCEPTION 'Invitation is no longer pending (current status: %)', v_invite.status;
  END IF;

  IF v_invite.expires_at <= timezone('utc', now()) THEN
    UPDATE public.staff_invitations SET status = 'expired' WHERE id = v_invite.id;
    RAISE EXCEPTION 'Invitation has expired';
  END IF;

  IF lower(v_invite.email) <> v_user_email THEN
    RAISE EXCEPTION 'This invitation was issued to %, which does not match your signed-in email', v_invite.email;
  END IF;

  PERFORM private.assert_feature_entitlement(v_invite.restaurant_id, 'staff_invitations');

  v_emp_code := 'EMP-' || upper(substr(encode(gen_random_bytes(2), 'hex'), 1, 4));
  PERFORM set_config('app.trusted_onboarding', 'true', true);

  INSERT INTO public.restaurant_members (
    restaurant_id,
    user_id,
    role,
    status,
    display_name,
    email,
    phone,
    employee_code,
    zone,
    shift
  ) VALUES (
    v_invite.restaurant_id,
    v_uid,
    v_invite.role,
    'active',
    COALESCE(NULLIF(v_user_name, ''), v_invite.full_name),
    v_user_email,
    v_invite.phone,
    v_emp_code,
    v_invite.zone,
    v_invite.shift
  )
  ON CONFLICT (restaurant_id, user_id) DO UPDATE
    SET role = CASE WHEN public.restaurant_members.role = 'owner' THEN 'owner' ELSE EXCLUDED.role END,
        status = 'active',
        zone = EXCLUDED.zone,
        shift = EXCLUDED.shift
  RETURNING * INTO v_member;

  UPDATE public.staff_invitations
  SET status = 'accepted',
      accepted_by = v_uid,
      responded_at = timezone('utc', now())
  WHERE id = v_invite.id;

  INSERT INTO public.activity_logs (restaurant_id, actor_user_id, actor_name, action, module, details)
  VALUES (
    v_invite.restaurant_id,
    v_uid,
    v_member.display_name,
    'Accepted staff invitation',
    'Staff',
    format('%s joined as %s', v_member.display_name, v_invite.role)
  );

  RETURN v_member;
END;
$$;

CREATE OR REPLACE FUNCTION public.adjust_inventory_stock(
  p_restaurant_id uuid,
  p_item_id uuid,
  p_delta numeric,
  p_movement_type text DEFAULT 'adjustment',
  p_reason text DEFAULT ''
)
RETURNS public.inventory_items
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_item public.inventory_items%ROWTYPE;
  v_next_qty numeric(12,3);
  v_actor text;
BEGIN
  IF v_uid IS NULL OR NOT private.has_restaurant_role(p_restaurant_id, ARRAY['owner', 'manager', 'kitchen_staff'], v_uid) THEN
    RAISE EXCEPTION 'Unauthorized: restaurant kitchen or management role required';
  END IF;

  PERFORM private.assert_feature_entitlement(p_restaurant_id, 'inventory_management');

  IF p_movement_type NOT IN ('restock', 'usage', 'waste', 'adjustment', 'po_receipt') THEN
    RAISE EXCEPTION 'Invalid inventory movement type';
  END IF;

  SELECT *
  INTO v_item
  FROM public.inventory_items
  WHERE id = p_item_id
    AND restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF v_item.id IS NULL THEN
    RAISE EXCEPTION 'Inventory item not found';
  END IF;

  v_next_qty := ROUND(v_item.current_qty + p_delta, 3);
  IF v_next_qty < 0 THEN
    RAISE EXCEPTION 'Insufficient stock for % (current: %, requested delta: %)', v_item.name, v_item.current_qty, p_delta;
  END IF;

  UPDATE public.inventory_items
  SET current_qty = v_next_qty,
      last_restocked_at = CASE WHEN p_delta > 0 THEN timezone('utc', now()) ELSE last_restocked_at END
  WHERE id = v_item.id
  RETURNING * INTO v_item;

  v_actor := private.resolve_actor_name(p_restaurant_id, v_uid, 'Inventory Team');

  INSERT INTO public.inventory_movements (
    restaurant_id,
    inventory_item_id,
    movement_type,
    qty_delta,
    qty_after,
    reason,
    actor_user_id,
    actor_name
  ) VALUES (
    p_restaurant_id,
    v_item.id,
    p_movement_type,
    p_delta,
    v_next_qty,
    COALESCE(NULLIF(trim(p_reason), ''), initcap(p_movement_type)),
    v_uid,
    v_actor
  );

  RETURN v_item;
END;
$$;

CREATE OR REPLACE FUNCTION public.receive_purchase_order(
  p_restaurant_id uuid,
  p_po_id uuid
)
RETURNS public.purchase_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_po public.purchase_orders%ROWTYPE;
  v_line public.purchase_order_items%ROWTYPE;
  v_inv public.inventory_items%ROWTYPE;
  v_actor text;
BEGIN
  IF v_uid IS NULL OR NOT private.has_restaurant_role(p_restaurant_id, ARRAY['owner', 'manager'], v_uid) THEN
    RAISE EXCEPTION 'Unauthorized: owner or manager role required';
  END IF;

  PERFORM private.assert_feature_entitlement(p_restaurant_id, 'suppliers_purchasing');

  SELECT *
  INTO v_po
  FROM public.purchase_orders
  WHERE id = p_po_id
    AND restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF v_po.id IS NULL THEN
    RAISE EXCEPTION 'Purchase order not found';
  END IF;

  IF v_po.status = 'received' THEN
    RAISE EXCEPTION 'Purchase order % has already been received', v_po.po_number;
  END IF;

  IF v_po.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cancelled purchase orders cannot be received';
  END IF;

  v_actor := private.resolve_actor_name(p_restaurant_id, v_uid, 'Procurement');

  FOR v_line IN
    SELECT * FROM public.purchase_order_items
    WHERE purchase_order_id = v_po.id
      AND restaurant_id = p_restaurant_id
  LOOP
    IF v_line.inventory_item_id IS NOT NULL THEN
      SELECT *
      INTO v_inv
      FROM public.inventory_items
      WHERE id = v_line.inventory_item_id
        AND restaurant_id = p_restaurant_id
      FOR UPDATE;

      IF v_inv.id IS NOT NULL THEN
        UPDATE public.inventory_items
        SET current_qty = ROUND(current_qty + v_line.quantity, 3),
            unit_cost = CASE WHEN v_line.unit_cost > 0 THEN v_line.unit_cost ELSE unit_cost END,
            last_restocked_at = timezone('utc', now())
        WHERE id = v_inv.id;

        INSERT INTO public.inventory_movements (
          restaurant_id,
          inventory_item_id,
          movement_type,
          qty_delta,
          qty_after,
          reason,
          actor_user_id,
          actor_name
        ) VALUES (
          p_restaurant_id,
          v_inv.id,
          'po_receipt',
          v_line.quantity,
          ROUND(v_inv.current_qty + v_line.quantity, 3),
          format('Received PO %s', v_po.po_number),
          v_uid,
          v_actor
        );
      END IF;
    END IF;
  END LOOP;

  UPDATE public.purchase_orders
  SET status = 'received',
      received_at = timezone('utc', now())
  WHERE id = v_po.id
  RETURNING * INTO v_po;

  INSERT INTO public.activity_logs (restaurant_id, actor_user_id, actor_name, action, module, details)
  VALUES (
    p_restaurant_id,
    v_uid,
    v_actor,
    'Received purchase order',
    'Suppliers',
    format('Marked PO %s from %s as received and updated inventory stock', v_po.po_number, v_po.supplier_name)
  );

  RETURN v_po;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_table_reservation(
  p_restaurant_id uuid,
  p_guest_name text,
  p_guest_phone text,
  p_party_size integer,
  p_reservation_time timestamptz,
  p_duration_mins integer DEFAULT 90,
  p_table_id uuid DEFAULT NULL,
  p_zone text DEFAULT 'Main Dining',
  p_notes text DEFAULT ''
)
RETURNS public.reservations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tbl public.dining_tables%ROWTYPE;
  v_res public.reservations%ROWTYPE;
  v_end_time timestamptz;
BEGIN
  IF v_uid IS NULL OR NOT private.has_restaurant_role(p_restaurant_id, ARRAY['owner', 'manager', 'waiter'], v_uid) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  PERFORM private.assert_feature_entitlement(p_restaurant_id, 'reservations');
  PERFORM private.check_and_lock_resource_limit(p_restaurant_id, 'reservations', 1, true);

  IF p_party_size < 1 OR p_party_size > 40 THEN
    RAISE EXCEPTION 'Party size must be between 1 and 40';
  END IF;

  v_end_time := p_reservation_time + make_interval(mins => GREATEST(15, COALESCE(p_duration_mins, 90)));

  IF p_table_id IS NOT NULL THEN
    SELECT *
    INTO v_tbl
    FROM public.dining_tables
    WHERE id = p_table_id
      AND restaurant_id = p_restaurant_id
    FOR UPDATE;

    IF v_tbl.id IS NULL THEN
      RAISE EXCEPTION 'Selected dining table not found in this restaurant';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.reservations r
      WHERE r.restaurant_id = p_restaurant_id
        AND r.table_id = p_table_id
        AND r.status IN ('confirmed', 'seated')
        AND r.reservation_time < v_end_time
        AND (r.reservation_time + make_interval(mins => r.duration_mins)) > p_reservation_time
    ) THEN
      RAISE EXCEPTION 'Table % already has an overlapping confirmed or seated reservation in that time window', v_tbl.table_number;
    END IF;
  END IF;

  INSERT INTO public.reservations (
    restaurant_id,
    table_id,
    table_number,
    guest_name,
    guest_phone,
    party_size,
    reservation_time,
    duration_mins,
    zone,
    notes,
    created_by
  ) VALUES (
    p_restaurant_id,
    p_table_id,
    COALESCE(v_tbl.table_number, ''),
    trim(p_guest_name),
    trim(COALESCE(p_guest_phone, '')),
    p_party_size,
    p_reservation_time,
    GREATEST(15, COALESCE(p_duration_mins, 90)),
    COALESCE(NULLIF(trim(p_zone), ''), COALESCE(v_tbl.zone, 'Main Dining')),
    COALESCE(trim(p_notes), ''),
    v_uid
  )
  RETURNING * INTO v_res;

  RETURN v_res;
END;
$$;

CREATE OR REPLACE FUNCTION public.award_customer_loyalty_points(
  p_restaurant_id uuid,
  p_customer_id uuid,
  p_points_delta integer,
  p_spend_delta numeric DEFAULT 0
)
RETURNS public.customers
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cust public.customers%ROWTYPE;
  v_next_pts integer;
BEGIN
  IF v_uid IS NULL OR NOT private.has_restaurant_role(p_restaurant_id, ARRAY['owner', 'manager'], v_uid) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  PERFORM private.assert_feature_entitlement(p_restaurant_id, 'loyalty_program');

  SELECT *
  INTO v_cust
  FROM public.customers
  WHERE id = p_customer_id
    AND restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF v_cust.id IS NULL THEN
    RAISE EXCEPTION 'Customer record not found';
  END IF;

  v_next_pts := v_cust.loyalty_points + p_points_delta;
  IF v_next_pts < 0 THEN
    RAISE EXCEPTION 'Loyalty points cannot go below zero';
  END IF;

  UPDATE public.customers
  SET loyalty_points = v_next_pts,
      total_spent = GREATEST(0, total_spent + COALESCE(p_spend_delta, 0)),
      last_visit_at = timezone('utc', now()),
      segment = CASE WHEN v_next_pts >= 1000 THEN 'VIP' ELSE segment END
  WHERE id = v_cust.id
  RETURNING * INTO v_cust;

  RETURN v_cust;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_restaurant_analytics(
  p_restaurant_id uuid,
  p_days integer DEFAULT 14
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_days integer := LEAST(GREATEST(COALESCE(p_days, 14), 1), 90);
  v_tz text;
  v_series jsonb;
  v_top_dishes jsonb;
  v_summary jsonb;
BEGIN
  IF v_uid IS NULL OR (
    NOT private.is_restaurant_member(p_restaurant_id, v_uid)
    AND NOT private.is_platform_admin(v_uid)
  ) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF NOT private.is_platform_admin(v_uid) THEN
    IF NOT private.has_feature_entitlement(p_restaurant_id, 'basic_analytics') THEN
      RAISE EXCEPTION '[FEATURE_NOT_INCLUDED:basic_analytics] Analytics requires an active plan with analytics support';
    END IF;
    IF v_days > 7 AND NOT private.has_feature_entitlement(p_restaurant_id, 'advanced_analytics') THEN
      RAISE EXCEPTION '[FEATURE_NOT_INCLUDED:advanced_analytics] Multi-week historical analytics requires Advanced Analytics (Pro/Enterprise plan or Reporting Add-on)';
    END IF;
  END IF;

  SELECT COALESCE(NULLIF(timezone, ''), 'Asia/Kolkata') INTO v_tz
  FROM public.restaurants WHERE id = p_restaurant_id;

  SELECT jsonb_build_object(
    'totalOrders', count(*)::integer,
    'completedOrders', count(*) FILTER (WHERE status IN ('served', 'completed'))::integer,
    'cancelledOrders', count(*) FILTER (WHERE status = 'cancelled')::integer,
    'grossRevenue', COALESCE(SUM(total_amount) FILTER (WHERE status <> 'cancelled'), 0),
    'paidRevenue', COALESCE(SUM(total_amount) FILTER (WHERE status <> 'cancelled' AND payment_status = 'Paid'), 0),
    'avgOrderValue', COALESCE(ROUND(AVG(total_amount) FILTER (WHERE status <> 'cancelled'), 2), 0)
  )
  INTO v_summary
  FROM public.orders
  WHERE restaurant_id = p_restaurant_id
    AND created_at >= timezone('utc', now()) - make_interval(days => v_days);

  SELECT COALESCE(jsonb_agg(row_to_json(d) ORDER BY d.day_date), '[]'::jsonb)
  INTO v_series
  FROM (
    SELECT
      gs::date AS day_date,
      to_char(gs::date, 'DD Mon') AS label,
      COALESCE(SUM(o.total_amount) FILTER (WHERE o.status <> 'cancelled'), 0) AS revenue,
      COUNT(o.id) FILTER (WHERE o.status <> 'cancelled')::integer AS orders
    FROM generate_series(
      (CURRENT_DATE - (v_days - 1)),
      CURRENT_DATE,
      interval '1 day'
    ) gs
    LEFT JOIN public.orders o
      ON o.restaurant_id = p_restaurant_id
      AND (o.created_at AT TIME ZONE COALESCE(v_tz, 'Asia/Kolkata'))::date = gs::date
    GROUP BY gs::date
  ) d;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  INTO v_top_dishes
  FROM (
    SELECT
      oi.item_name AS name,
      SUM(oi.quantity)::integer AS quantity,
      COALESCE(SUM(oi.item_total), 0) AS revenue
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    WHERE oi.restaurant_id = p_restaurant_id
      AND o.status <> 'cancelled'
      AND o.created_at >= timezone('utc', now()) - make_interval(days => v_days)
    GROUP BY oi.item_name
    ORDER BY quantity DESC, revenue DESC
    LIMIT 8
  ) t;

  RETURN jsonb_build_object(
    'summary', v_summary,
    'series', v_series,
    'topDishes', v_top_dishes
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. Subscription Lifecycle & Platform Admin Control RPCs
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cancel_restaurant_subscription(p_restaurant_id uuid)
RETURNS public.subscriptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sub public.subscriptions%ROWTYPE;
  v_prev_status text;
BEGIN
  IF v_uid IS NULL OR NOT private.has_restaurant_role(p_restaurant_id, ARRAY['owner'], v_uid) THEN
    RAISE EXCEPTION 'Only the restaurant owner can cancel a subscription';
  END IF;

  SELECT * INTO v_sub FROM public.subscriptions WHERE restaurant_id = p_restaurant_id FOR UPDATE;
  IF v_sub.id IS NULL THEN
    RAISE EXCEPTION 'Subscription record not found';
  END IF;

  v_prev_status := v_sub.status;

  UPDATE public.subscriptions
  SET status = 'cancelled',
      cancelled_at = timezone('utc', now()),
      cancel_at_period_end = false,
      scheduled_plan_id = NULL,
      scheduled_billing_cycle = NULL,
      scheduled_change_at = NULL,
      auto_renew = false,
      payment_note = 'Cancelled immediately by restaurant owner'
  WHERE id = v_sub.id
  RETURNING * INTO v_sub;

  INSERT INTO public.subscription_events (
    restaurant_id, subscription_id, actor_user_id, event_type,
    from_status, to_status, from_plan_slug, to_plan_slug,
    details
  ) VALUES (
    p_restaurant_id, v_sub.id, v_uid, 'cancelled',
    v_prev_status, 'cancelled',
    (SELECT slug FROM public.plans WHERE id = v_sub.plan_id),
    (SELECT slug FROM public.plans WHERE id = v_sub.plan_id),
    jsonb_build_object('immediate', true)
  );

  RETURN v_sub;
END;
$$;

CREATE OR REPLACE FUNCTION public.schedule_subscription_change(
  p_restaurant_id uuid,
  p_plan_slug text DEFAULT NULL,
  p_billing_cycle text DEFAULT NULL,
  p_cancel_at_period_end boolean DEFAULT false
)
RETURNS public.subscriptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sub public.subscriptions%ROWTYPE;
  v_target_plan public.plans%ROWTYPE;
  v_cycle text;
BEGIN
  IF v_uid IS NULL OR NOT private.has_restaurant_role(p_restaurant_id, ARRAY['owner'], v_uid) THEN
    RAISE EXCEPTION 'Only the restaurant owner can manage subscription schedule changes';
  END IF;

  v_sub := private.reconcile_subscription_lifecycle(p_restaurant_id);
  IF v_sub.id IS NULL THEN
    RAISE EXCEPTION 'Subscription record not found';
  END IF;

  IF p_cancel_at_period_end THEN
    UPDATE public.subscriptions
    SET cancel_at_period_end = true,
        auto_renew = false,
        scheduled_plan_id = NULL,
        scheduled_billing_cycle = NULL,
        scheduled_change_at = current_period_end,
        payment_note = 'Scheduled cancellation at current period end'
    WHERE id = v_sub.id
    RETURNING * INTO v_sub;

    INSERT INTO public.subscription_events (
      restaurant_id, subscription_id, actor_user_id, event_type,
      from_status, to_status, from_plan_slug, to_plan_slug, details
    ) VALUES (
      p_restaurant_id, v_sub.id, v_uid, 'cancel_scheduled',
      v_sub.status, v_sub.status,
      (SELECT slug FROM public.plans WHERE id = v_sub.plan_id),
      (SELECT slug FROM public.plans WHERE id = v_sub.plan_id),
      jsonb_build_object('effectiveAt', v_sub.current_period_end)
    );
    RETURN v_sub;
  END IF;

  IF NULLIF(trim(COALESCE(p_plan_slug, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Target plan slug is required to schedule a plan change';
  END IF;

  SELECT * INTO v_target_plan
  FROM public.plans
  WHERE slug = lower(trim(p_plan_slug))
    AND is_active = true
    AND archived_at IS NULL
  LIMIT 1;

  IF v_target_plan.id IS NULL THEN
    RAISE EXCEPTION '[PLAN_ARCHIVED] Target plan "%" is unavailable or archived', p_plan_slug;
  END IF;

  v_cycle := CASE
    WHEN p_billing_cycle IS NOT NULL AND lower(trim(p_billing_cycle)) IN ('monthly', 'annual')
      THEN lower(trim(p_billing_cycle))
    ELSE v_sub.billing_cycle
  END;

  UPDATE public.subscriptions
  SET scheduled_plan_id = v_target_plan.id,
      scheduled_billing_cycle = v_cycle,
      scheduled_change_at = current_period_end,
      cancel_at_period_end = false,
      payment_note = 'Scheduled transition to ' || v_target_plan.name || ' (' || v_cycle || ') at period end'
  WHERE id = v_sub.id
  RETURNING * INTO v_sub;

  INSERT INTO public.subscription_events (
    restaurant_id, subscription_id, actor_user_id, event_type,
    from_status, to_status, from_plan_slug, to_plan_slug, details
  ) VALUES (
    p_restaurant_id, v_sub.id, v_uid, 'downgrade_scheduled',
    v_sub.status, v_sub.status,
    (SELECT slug FROM public.plans WHERE id = v_sub.plan_id),
    v_target_plan.slug,
    jsonb_build_object('targetPlanSlug', v_target_plan.slug, 'billingCycle', v_cycle, 'effectiveAt', v_sub.current_period_end)
  );

  RETURN v_sub;
END;
$$;

REVOKE ALL ON FUNCTION public.schedule_subscription_change(uuid, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.schedule_subscription_change(uuid, text, text, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.reactivate_restaurant_subscription(p_restaurant_id uuid)
RETURNS public.subscriptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sub public.subscriptions%ROWTYPE;
  v_now timestamptz := timezone('utc', now());
  v_prev_status text;
BEGIN
  IF v_uid IS NULL OR NOT private.has_restaurant_role(p_restaurant_id, ARRAY['owner'], v_uid) THEN
    RAISE EXCEPTION 'Only the restaurant owner can reactivate a subscription';
  END IF;

  SELECT * INTO v_sub FROM public.subscriptions WHERE restaurant_id = p_restaurant_id FOR UPDATE;
  IF v_sub.id IS NULL THEN
    RAISE EXCEPTION 'Subscription record not found';
  END IF;
  IF v_sub.status = 'suspended' THEN
    RAISE EXCEPTION '[WORKSPACE_SUSPENDED] Suspended subscriptions must be reviewed by platform support';
  END IF;

  v_prev_status := v_sub.status;

  -- Owners can undo scheduled cancellation or restore a cancelled subscription that still has paid time left
  IF v_sub.cancel_at_period_end AND v_sub.status = 'active' THEN
    UPDATE public.subscriptions
    SET cancel_at_period_end = false,
        auto_renew = true,
        scheduled_change_at = NULL,
        payment_note = 'Auto-renewal restored by owner'
    WHERE id = v_sub.id
    RETURNING * INTO v_sub;
  ELSIF v_sub.status = 'cancelled' AND v_sub.current_period_end IS NOT NULL AND v_sub.current_period_end > v_now THEN
    UPDATE public.subscriptions
    SET status = CASE WHEN v_sub.trial_end IS NOT NULL AND v_sub.trial_end > v_now AND v_sub.payment_note ILIKE '%trial%' THEN 'trialing' ELSE 'active' END,
        cancelled_at = NULL,
        cancel_at_period_end = false,
        auto_renew = true,
        payment_note = 'Reactivated within paid billing window'
    WHERE id = v_sub.id
    RETURNING * INTO v_sub;
  ELSE
    RAISE EXCEPTION '[PAYMENT_REQUIRED] Paid period has ended; complete subscription checkout to reactivate';
  END IF;

  INSERT INTO public.subscription_events (
    restaurant_id, subscription_id, actor_user_id, event_type,
    from_status, to_status, from_plan_slug, to_plan_slug
  ) VALUES (
    p_restaurant_id, v_sub.id, v_uid, 'reactivated',
    v_prev_status, v_sub.status,
    (SELECT slug FROM public.plans WHERE id = v_sub.plan_id),
    (SELECT slug FROM public.plans WHERE id = v_sub.plan_id)
  );

  RETURN v_sub;
END;
$$;

REVOKE ALL ON FUNCTION public.reactivate_restaurant_subscription(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reactivate_restaurant_subscription(uuid) TO authenticated;

-- Admin: update subscription (backwards compatible signature + triggers lifecycle events)
CREATE OR REPLACE FUNCTION public.admin_update_subscription(
  p_restaurant_id uuid,
  p_status text,
  p_plan_slug text DEFAULT NULL,
  p_extend_days integer DEFAULT 30
)
RETURNS public.subscriptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_plan public.plans%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_prev public.subscriptions%ROWTYPE;
  v_now timestamptz := timezone('utc', now());
BEGIN
  IF NOT private.is_platform_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Platform administrator privileges required';
  END IF;
  IF p_status NOT IN ('trialing', 'pending_payment', 'active', 'past_due', 'grace_period', 'cancelled', 'expired', 'suspended') THEN
    RAISE EXCEPTION 'Invalid subscription status "%"', p_status;
  END IF;

  SELECT * INTO v_prev FROM public.subscriptions WHERE restaurant_id = p_restaurant_id FOR UPDATE;
  IF v_prev.id IS NULL THEN
    RAISE EXCEPTION 'Subscription record not found';
  END IF;

  IF NULLIF(trim(COALESCE(p_plan_slug, '')), '') IS NOT NULL THEN
    SELECT * INTO v_plan FROM public.plans WHERE slug = lower(trim(p_plan_slug)) LIMIT 1;
    IF v_plan.id IS NULL THEN
      RAISE EXCEPTION 'Requested plan slug "%" does not exist', p_plan_slug;
    END IF;
  END IF;

  UPDATE public.subscriptions
  SET status = p_status,
      plan_id = COALESCE(v_plan.id, plan_id),
      current_period_start = CASE WHEN p_status IN ('active', 'trialing') THEN v_now ELSE current_period_start END,
      current_period_end = CASE WHEN p_status IN ('active', 'trialing') THEN v_now + make_interval(days => GREATEST(1, COALESCE(p_extend_days, 30))) ELSE current_period_end END,
      trial_end = CASE WHEN p_status = 'trialing' THEN v_now + make_interval(days => GREATEST(1, COALESCE(p_extend_days, 14))) ELSE trial_end END,
      grace_period_ends_at = CASE WHEN p_status = 'grace_period' THEN v_now + make_interval(days => GREATEST(1, COALESCE(p_extend_days, 5))) ELSE NULL END,
      cancelled_at = CASE WHEN p_status = 'cancelled' THEN v_now ELSE NULL END,
      suspended_at = CASE WHEN p_status = 'suspended' THEN v_now ELSE NULL END,
      payment_note = 'Updated by platform administrator'
  WHERE id = v_prev.id
  RETURNING * INTO v_sub;

  INSERT INTO public.subscription_events (
    restaurant_id, subscription_id, actor_user_id, event_type,
    from_status, to_status, from_plan_slug, to_plan_slug,
    details
  ) VALUES (
    p_restaurant_id, v_sub.id, auth.uid(), 'admin_override',
    v_prev.status, v_sub.status,
    (SELECT slug FROM public.plans WHERE id = v_prev.plan_id),
    (SELECT slug FROM public.plans WHERE id = v_sub.plan_id),
    jsonb_build_object('extendDays', p_extend_days)
  );

  RETURN v_sub;
END;
$$;

-- Admin: rich plan creation / editing / archival
CREATE OR REPLACE FUNCTION public.admin_upsert_plan(
  p_slug text,
  p_name text,
  p_tagline text,
  p_monthly_price numeric,
  p_yearly_price numeric,
  p_limits jsonb,
  p_trial_days integer DEFAULT 14,
  p_trial_enabled boolean DEFAULT true,
  p_grace_period_days integer DEFAULT 5,
  p_is_popular boolean DEFAULT false,
  p_is_public boolean DEFAULT true,
  p_is_active boolean DEFAULT true,
  p_is_custom_pricing boolean DEFAULT false,
  p_display_order integer DEFAULT 1,
  p_features jsonb DEFAULT NULL,
  p_archive boolean DEFAULT false
)
RETURNS public.plans
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_slug text := lower(trim(COALESCE(p_slug, '')));
  v_plan public.plans%ROWTYPE;
  v_feat text;
  v_enabled boolean;
  v_now timestamptz := timezone('utc', now());
BEGIN
  IF NOT private.is_platform_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Platform administrator privileges required';
  END IF;

  IF v_slug !~ '^[a-z0-9][a-z0-9-]{1,40}$' THEN
    RAISE EXCEPTION 'Invalid plan slug "%". Use lowercase alphanumeric and hyphens (2-41 chars).', v_slug;
  END IF;
  IF p_monthly_price < 0 OR p_yearly_price < 0 THEN
    RAISE EXCEPTION 'Plan prices cannot be negative';
  END IF;

  INSERT INTO public.plans (
    slug, name, description, monthly_price, yearly_price, trial_days, trial_enabled,
    grace_period_days, highlighted, is_public, is_active, is_custom_pricing,
    display_order, limits, archived_at
  )
  VALUES (
    v_slug,
    trim(p_name),
    COALESCE(trim(p_tagline), ''),
    p_monthly_price,
    p_yearly_price,
    GREATEST(0, COALESCE(p_trial_days, 14)),
    COALESCE(p_trial_enabled, true),
    GREATEST(0, COALESCE(p_grace_period_days, 5)),
    COALESCE(p_is_popular, false),
    CASE WHEN COALESCE(p_archive, false) THEN false ELSE COALESCE(p_is_public, true) END,
    CASE WHEN COALESCE(p_archive, false) THEN false ELSE COALESCE(p_is_active, true) END,
    COALESCE(p_is_custom_pricing, false),
    COALESCE(p_display_order, 1),
    COALESCE(p_limits, '{}'::jsonb),
    CASE WHEN COALESCE(p_archive, false) THEN v_now ELSE NULL END
  )
  ON CONFLICT (slug) DO UPDATE SET
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    monthly_price = EXCLUDED.monthly_price,
    yearly_price = EXCLUDED.yearly_price,
    trial_days = EXCLUDED.trial_days,
    trial_enabled = EXCLUDED.trial_enabled,
    grace_period_days = EXCLUDED.grace_period_days,
    highlighted = EXCLUDED.highlighted,
    is_public = EXCLUDED.is_public,
    is_active = EXCLUDED.is_active,
    is_custom_pricing = EXCLUDED.is_custom_pricing,
    display_order = EXCLUDED.display_order,
    limits = EXCLUDED.limits,
    archived_at = CASE
      WHEN COALESCE(p_archive, false) THEN COALESCE(plans.archived_at, v_now)
      ELSE NULL
    END
  RETURNING * INTO v_plan;

  IF p_features IS NOT NULL AND jsonb_typeof(p_features) = 'object' THEN
    FOR v_feat IN SELECT key FROM public.subscription_features
    LOOP
      v_enabled := COALESCE((p_features ->> v_feat)::boolean, false);
      INSERT INTO public.plan_features (plan_id, feature_key, enabled)
      VALUES (v_plan.id, v_feat, v_enabled)
      ON CONFLICT (plan_id, feature_key) DO UPDATE SET
        enabled = EXCLUDED.enabled,
        updated_at = v_now;
    END LOOP;
  ELSE
    -- Ensure new custom plans always initialize full matrix entries cleanly
    INSERT INTO public.plan_features (plan_id, feature_key, enabled)
    SELECT v_plan.id, sf.key, false
    FROM public.subscription_features sf
    ON CONFLICT (plan_id, feature_key) DO NOTHING;
  END IF;

  RETURN v_plan;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_plan(text, text, text, numeric, numeric, jsonb, integer, boolean, integer, boolean, boolean, boolean, boolean, integer, jsonb, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_plan(text, text, text, numeric, numeric, jsonb, integer, boolean, integer, boolean, boolean, boolean, boolean, integer, jsonb, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_plan_features(
  p_plan_id uuid,
  p_feature_map jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_feat text;
  v_enabled boolean;
  v_now timestamptz := timezone('utc', now());
BEGIN
  IF NOT private.is_platform_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Platform administrator privileges required';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.plans WHERE id = p_plan_id) THEN
    RAISE EXCEPTION 'Plan not found';
  END IF;
  IF p_feature_map IS NULL OR jsonb_typeof(p_feature_map) != 'object' THEN
    RAISE EXCEPTION 'Feature map JSON object required';
  END IF;

  FOR v_feat IN SELECT key FROM public.subscription_features
  LOOP
    IF p_feature_map ? v_feat THEN
      v_enabled := COALESCE((p_feature_map ->> v_feat)::boolean, false);
      INSERT INTO public.plan_features (plan_id, feature_key, enabled, updated_at)
      VALUES (p_plan_id, v_feat, v_enabled, v_now)
      ON CONFLICT (plan_id, feature_key) DO UPDATE SET
        enabled = EXCLUDED.enabled,
        updated_at = v_now;
    END IF;
  END LOOP;

  RETURN (
    SELECT jsonb_object_agg(pf.feature_key, pf.enabled)
    FROM public.plan_features pf
    WHERE pf.plan_id = p_plan_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_plan_features(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_plan_features(uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_upsert_addon(
  p_slug text,
  p_name text,
  p_description text,
  p_addon_type text,
  p_monthly_price numeric,
  p_yearly_price numeric,
  p_is_recurring boolean DEFAULT true,
  p_applicable_plan_slugs text[] DEFAULT ARRAY['starter', 'growth', 'pro', 'enterprise'],
  p_granted_feature_keys text[] DEFAULT ARRAY[]::text[],
  p_resource_deltas jsonb DEFAULT '{}'::jsonb,
  p_max_quantity_per_restaurant integer DEFAULT 10,
  p_is_active boolean DEFAULT true,
  p_is_public boolean DEFAULT true,
  p_display_order integer DEFAULT 1
)
RETURNS public.addons
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_slug text := lower(trim(COALESCE(p_slug, '')));
  v_addon public.addons%ROWTYPE;
BEGIN
  IF NOT private.is_platform_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Platform administrator privileges required';
  END IF;
  IF v_slug !~ '^[a-z0-9][a-z0-9-]{1,40}$' THEN
    RAISE EXCEPTION 'Invalid add-on slug "%"', v_slug;
  END IF;
  IF p_addon_type NOT IN ('resource_capacity', 'feature_unlock', 'service') THEN
    RAISE EXCEPTION 'Invalid addon_type "%"', p_addon_type;
  END IF;

  INSERT INTO public.addons (
    slug, name, description, addon_type, monthly_price, yearly_price, is_recurring,
    applicable_plan_slugs, granted_feature_keys, resource_deltas,
    max_quantity_per_restaurant, is_active, is_public, display_order
  )
  VALUES (
    v_slug,
    trim(p_name),
    COALESCE(trim(p_description), ''),
    p_addon_type,
    GREATEST(0, COALESCE(p_monthly_price, 0)),
    GREATEST(0, COALESCE(p_yearly_price, 0)),
    COALESCE(p_is_recurring, true),
    COALESCE(p_applicable_plan_slugs, ARRAY['starter', 'growth', 'pro', 'enterprise']),
    COALESCE(p_granted_feature_keys, ARRAY[]::text[]),
    COALESCE(p_resource_deltas, '{}'::jsonb),
    GREATEST(1, LEAST(100, COALESCE(p_max_quantity_per_restaurant, 10))),
    COALESCE(p_is_active, true),
    COALESCE(p_is_public, true),
    COALESCE(p_display_order, 1)
  )
  ON CONFLICT (slug) DO UPDATE SET
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    addon_type = EXCLUDED.addon_type,
    monthly_price = EXCLUDED.monthly_price,
    yearly_price = EXCLUDED.yearly_price,
    is_recurring = EXCLUDED.is_recurring,
    applicable_plan_slugs = EXCLUDED.applicable_plan_slugs,
    granted_feature_keys = EXCLUDED.granted_feature_keys,
    resource_deltas = EXCLUDED.resource_deltas,
    max_quantity_per_restaurant = EXCLUDED.max_quantity_per_restaurant,
    is_active = EXCLUDED.is_active,
    is_public = EXCLUDED.is_public,
    display_order = EXCLUDED.display_order
  RETURNING * INTO v_addon;

  RETURN v_addon;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_addon(text, text, text, text, numeric, numeric, boolean, text[], text[], jsonb, integer, boolean, boolean, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_addon(text, text, text, text, numeric, numeric, boolean, text[], text[], jsonb, integer, boolean, boolean, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_manage_restaurant_subscription(
  p_restaurant_id uuid,
  p_action text,
  p_plan_slug text DEFAULT NULL,
  p_billing_cycle text DEFAULT NULL,
  p_extend_days integer DEFAULT 30,
  p_grace_days_override integer DEFAULT NULL,
  p_reason text DEFAULT NULL,
  p_addon_slug text DEFAULT NULL,
  p_addon_quantity integer DEFAULT 1
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sub public.subscriptions%ROWTYPE;
  v_prev public.subscriptions%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_addon public.addons%ROWTYPE;
  v_now timestamptz := timezone('utc', now());
BEGIN
  IF NOT private.is_platform_admin(v_uid) THEN
    RAISE EXCEPTION 'Platform administrator privileges required';
  END IF;

  SELECT * INTO v_prev FROM public.subscriptions WHERE restaurant_id = p_restaurant_id FOR UPDATE;
  IF v_prev.id IS NULL THEN
    RAISE EXCEPTION 'Subscription record not found';
  END IF;

  IF p_action = 'assign_addon' THEN
    SELECT * INTO v_addon FROM public.addons WHERE slug = lower(trim(COALESCE(p_addon_slug, ''))) LIMIT 1;
    IF v_addon.id IS NULL THEN
      RAISE EXCEPTION 'Add-on "%" not found', p_addon_slug;
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.restaurant_addons
      WHERE restaurant_id = p_restaurant_id AND addon_id = v_addon.id AND status IN ('active', 'pending_payment')
    ) THEN
      UPDATE public.restaurant_addons
      SET quantity = GREATEST(1, LEAST(v_addon.max_quantity_per_restaurant, COALESCE(p_addon_quantity, 1))),
          status = 'active',
          billing_cycle = COALESCE(NULLIF(trim(p_billing_cycle), ''), v_prev.billing_cycle),
          started_at = v_now,
          current_period_end = CASE WHEN p_extend_days IS NOT NULL AND p_extend_days > 0 THEN v_now + make_interval(days => p_extend_days) ELSE NULL END,
          cancelled_at = NULL
      WHERE restaurant_id = p_restaurant_id AND addon_id = v_addon.id AND status IN ('active', 'pending_payment');
    ELSE
      INSERT INTO public.restaurant_addons (
        restaurant_id, subscription_id, addon_id, quantity, status, billing_cycle,
        unit_price_inr, started_at, current_period_end
      ) VALUES (
        p_restaurant_id, v_prev.id, v_addon.id,
        GREATEST(1, LEAST(v_addon.max_quantity_per_restaurant, COALESCE(p_addon_quantity, 1))),
        'active', COALESCE(NULLIF(trim(p_billing_cycle), ''), v_prev.billing_cycle),
        CASE WHEN COALESCE(NULLIF(trim(p_billing_cycle), ''), v_prev.billing_cycle) = 'annual' THEN v_addon.yearly_price ELSE v_addon.monthly_price END,
        v_now,
        CASE WHEN p_extend_days IS NOT NULL AND p_extend_days > 0 THEN v_now + make_interval(days => p_extend_days) ELSE NULL END
      );
    END IF;

    INSERT INTO public.subscription_events (
      restaurant_id, subscription_id, actor_user_id, event_type,
      from_status, to_status, details
    ) VALUES (
      p_restaurant_id, v_prev.id, v_uid, 'addon_activated',
      v_prev.status, v_prev.status, jsonb_build_object('addonSlug', v_addon.slug, 'quantity', p_addon_quantity, 'reason', COALESCE(p_reason, 'Admin grant'))
    );
  ELSIF p_action = 'revoke_addon' THEN
    SELECT * INTO v_addon FROM public.addons WHERE slug = lower(trim(COALESCE(p_addon_slug, ''))) LIMIT 1;
    IF v_addon.id IS NOT NULL THEN
      UPDATE public.restaurant_addons
      SET status = 'cancelled', cancelled_at = v_now
      WHERE restaurant_id = p_restaurant_id AND addon_id = v_addon.id;

      INSERT INTO public.subscription_events (
        restaurant_id, subscription_id, actor_user_id, event_type,
        from_status, to_status, details
      ) VALUES (
        p_restaurant_id, v_prev.id, v_uid, 'addon_cancelled',
        v_prev.status, v_prev.status, jsonb_build_object('addonSlug', v_addon.slug)
      );
    END IF;
  ELSIF p_action = 'suspend' THEN
    UPDATE public.restaurants SET platform_suspended = true WHERE id = p_restaurant_id;
    UPDATE public.subscriptions
    SET status = 'suspended',
        suspended_at = v_now,
        suspension_reason = COALESCE(NULLIF(trim(p_reason), ''), 'Suspended by platform administrator'),
        payment_note = 'Suspended by platform admin'
    WHERE id = v_prev.id
    RETURNING * INTO v_sub;

    INSERT INTO public.subscription_events (
      restaurant_id, subscription_id, actor_user_id, event_type,
      from_status, to_status, details
    ) VALUES (
      p_restaurant_id, v_sub.id, v_uid, 'suspended',
      v_prev.status, 'suspended', jsonb_build_object('reason', COALESCE(p_reason, 'Admin suspension'))
    );
  ELSIF p_action IN ('activate', 'extend_trial', 'set_grace', 'change_plan', 'unsuspend') THEN
    IF NULLIF(trim(COALESCE(p_plan_slug, '')), '') IS NOT NULL THEN
      SELECT * INTO v_plan FROM public.plans WHERE slug = lower(trim(p_plan_slug)) LIMIT 1;
      IF v_plan.id IS NULL THEN
        RAISE EXCEPTION 'Plan slug "%" not found', p_plan_slug;
      END IF;
    END IF;

    UPDATE public.restaurants SET platform_suspended = false WHERE id = p_restaurant_id;

    UPDATE public.subscriptions
    SET plan_id = COALESCE(v_plan.id, plan_id),
        billing_cycle = CASE
          WHEN p_billing_cycle IS NOT NULL AND lower(trim(p_billing_cycle)) IN ('monthly', 'annual')
            THEN lower(trim(p_billing_cycle))
          ELSE billing_cycle
        END,
        status = CASE
          WHEN p_action = 'extend_trial' THEN 'trialing'
          WHEN p_action = 'set_grace' THEN 'grace_period'
          WHEN p_action IN ('activate', 'unsuspend') THEN 'active'
          ELSE status
        END,
        trial_end = CASE
          WHEN p_action = 'extend_trial'
            THEN GREATEST(COALESCE(trial_end, v_now), v_now) + make_interval(days => GREATEST(1, COALESCE(p_extend_days, 14)))
          ELSE trial_end
        END,
        current_period_start = CASE
          WHEN p_action IN ('activate', 'unsuspend') THEN v_now
          ELSE current_period_start
        END,
        current_period_end = CASE
          WHEN p_action IN ('activate', 'unsuspend')
            THEN v_now + make_interval(days => GREATEST(1, COALESCE(p_extend_days, 30)))
          WHEN p_action = 'extend_trial'
            THEN GREATEST(COALESCE(current_period_end, v_now), v_now) + make_interval(days => GREATEST(1, COALESCE(p_extend_days, 14)))
          ELSE current_period_end
        END,
        grace_period_ends_at = CASE
          WHEN p_action = 'set_grace' THEN v_now + make_interval(days => GREATEST(1, COALESCE(p_extend_days, 5)))
          WHEN p_action IN ('activate', 'unsuspend') THEN NULL
          ELSE grace_period_ends_at
        END,
        grace_days_override = COALESCE(p_grace_days_override, grace_days_override),
        suspended_at = CASE WHEN p_action IN ('activate', 'unsuspend') THEN NULL ELSE suspended_at END,
        suspension_reason = CASE WHEN p_action IN ('activate', 'unsuspend') THEN '' ELSE suspension_reason END,
        cancelled_at = CASE WHEN p_action IN ('activate', 'unsuspend') THEN NULL ELSE cancelled_at END,
        payment_note = COALESCE(NULLIF(trim(p_reason), ''), 'Admin action: ' || p_action)
    WHERE id = v_prev.id
    RETURNING * INTO v_sub;

    INSERT INTO public.subscription_events (
      restaurant_id, subscription_id, actor_user_id, event_type,
      from_status, to_status, from_plan_slug, to_plan_slug, details
    ) VALUES (
      p_restaurant_id, v_sub.id, v_uid, 'admin_override',
      v_prev.status, v_sub.status,
      (SELECT slug FROM public.plans WHERE id = v_prev.plan_id),
      (SELECT slug FROM public.plans WHERE id = v_sub.plan_id),
      jsonb_build_object('reason', COALESCE(p_reason, p_action))
    );
  ELSE
    RAISE EXCEPTION 'Unsupported admin subscription action "%"', p_action;
  END IF;

  RETURN public.get_restaurant_entitlements(p_restaurant_id);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_manage_restaurant_subscription(uuid, text, text, text, integer, integer, text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_manage_restaurant_subscription(uuid, text, text, text, integer, integer, text, text, integer) TO authenticated;

-- Harden execute privileges on all Phase 3 private.* functions strictly
REVOKE ALL ON FUNCTION private.resolve_effective_subscription_status(text, timestamptz, timestamptz, timestamptz, boolean, integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.reconcile_subscription_lifecycle(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.get_effective_limit_value(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.has_feature_entitlement(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.assert_feature_entitlement(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.check_and_lock_resource_limit(uuid, text, bigint, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.is_restaurant_subscription_active(uuid) FROM PUBLIC, anon, authenticated;
