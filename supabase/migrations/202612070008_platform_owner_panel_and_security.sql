-- ============================================================================
-- SCANZA Migration 0008: Private Platform Owner Panel, Founder Lock & Audit
-- ============================================================================
-- Forward-only migration hardening platform owner authorization exclusively
-- for verified founder account (yashpal4704@gmail.com), adding immutable
-- platform_admin_audit_logs, platform_announcements, centralized billing/tax
-- settings, and server-side platform overview aggregation RPCs.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Harden platform_admins & Provision Authorized Founder Owner
-- ----------------------------------------------------------------------------
ALTER TABLE public.platform_admins
  ADD COLUMN IF NOT EXISTS owner_email text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_founder_owner boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT timezone('utc', now());

CREATE UNIQUE INDEX IF NOT EXISTS uq_platform_admins_single_founder
  ON public.platform_admins(is_founder_owner)
  WHERE is_founder_owner = true;

DROP TRIGGER IF EXISTS trg_platform_admins_updated_at ON public.platform_admins;
CREATE TRIGGER trg_platform_admins_updated_at
  BEFORE UPDATE ON public.platform_admins
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Prevent ordinary users / clients from directly writing platform_admins
REVOKE INSERT, UPDATE, DELETE ON public.platform_admins FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.platform_admins TO authenticated;

DROP POLICY IF EXISTS platform_admins_select_own ON public.platform_admins;
CREATE POLICY platform_admins_select_own ON public.platform_admins
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND is_active = true);

-- Founder protection trigger: cannot delete, deactivate, or hijack founder owner row
CREATE OR REPLACE FUNCTION private.protect_platform_founder_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_email text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_founder_owner = true OR lower(trim(COALESCE(OLD.owner_email, ''))) = 'yashpal4704@gmail.com' THEN
      -- Allow cascading delete only if the backing auth.users account no longer exists
      IF EXISTS (SELECT 1 FROM auth.users u WHERE u.id = OLD.user_id) THEN
        RAISE EXCEPTION 'Authorized founder platform owner cannot be removed';
      END IF;
    END IF;
    RETURN OLD;
  END IF;

  SELECT lower(trim(COALESCE(u.email, '')))
  INTO v_user_email
  FROM auth.users u
  WHERE u.id = NEW.user_id;

  IF TG_OP = 'INSERT' THEN
    IF NEW.owner_email = '' AND v_user_email IS NOT NULL THEN
      NEW.owner_email := v_user_email;
    ELSE
      NEW.owner_email := lower(trim(COALESCE(NEW.owner_email, '')));
    END IF;

    IF NEW.is_founder_owner = true AND COALESCE(v_user_email, NEW.owner_email) <> 'yashpal4704@gmail.com' THEN
      RAISE EXCEPTION 'Only yashpal4704@gmail.com can hold founder platform owner status';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.is_founder_owner = true THEN
      IF NEW.is_founder_owner IS DISTINCT FROM true
         OR NEW.is_active IS DISTINCT FROM true
         OR NEW.user_id IS DISTINCT FROM OLD.user_id
         OR lower(trim(COALESCE(NEW.owner_email, ''))) <> 'yashpal4704@gmail.com' THEN
        RAISE EXCEPTION 'Founder platform owner identity cannot be demoted, deactivated, or replaced';
      END IF;
    ELSIF NEW.is_founder_owner = true AND COALESCE(v_user_email, lower(trim(COALESCE(NEW.owner_email, '')))) <> 'yashpal4704@gmail.com' THEN
      RAISE EXCEPTION 'Only yashpal4704@gmail.com can hold founder platform owner status';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.protect_platform_founder_admin() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_protect_platform_founder_admin ON public.platform_admins;
CREATE TRIGGER trg_protect_platform_founder_admin
  BEFORE INSERT OR UPDATE OR DELETE ON public.platform_admins
  FOR EACH ROW EXECUTE FUNCTION private.protect_platform_founder_admin();

-- Enforce active flag + verified email on private.is_platform_admin(uuid)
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
      JOIN auth.users u ON u.id = pa.user_id
      WHERE pa.user_id = p_uid
        AND pa.is_active = true
        AND u.email_confirmed_at IS NOT NULL
        AND (
          pa.is_founder_owner = false
          OR lower(trim(COALESCE(u.email, ''))) = 'yashpal4704@gmail.com'
        )
    )
  END;
$$;

REVOKE ALL ON FUNCTION private.is_platform_admin(uuid) FROM PUBLIC, anon, authenticated;

-- Auto-provision founder platform owner ONLY once yashpal4704@gmail.com email is verified
CREATE OR REPLACE FUNCTION public.provision_founder_platform_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  IF lower(trim(COALESCE(NEW.email, ''))) = 'yashpal4704@gmail.com'
     AND NEW.email_confirmed_at IS NOT NULL THEN
    INSERT INTO public.platform_admins (
      user_id,
      owner_email,
      is_founder_owner,
      is_active,
      notes
    ) VALUES (
      NEW.id,
      'yashpal4704@gmail.com',
      true,
      true,
      'Authorized SCANZA Founder & Platform Owner'
    )
    ON CONFLICT (user_id) DO UPDATE
      SET owner_email = 'yashpal4704@gmail.com',
          is_founder_owner = true,
          is_active = true,
          notes = COALESCE(NULLIF(public.platform_admins.notes, ''), EXCLUDED.notes);
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.provision_founder_platform_admin() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_provision_founder_admin ON auth.users;
CREATE TRIGGER on_auth_user_provision_founder_admin
  AFTER INSERT OR UPDATE OF email, email_confirmed_at ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.provision_founder_platform_admin();

-- Idempotent backfill if verified founder user already exists in auth.users
INSERT INTO public.platform_admins (user_id, owner_email, is_founder_owner, is_active, notes)
SELECT
  u.id,
  'yashpal4704@gmail.com',
  true,
  true,
  'Authorized SCANZA Founder & Platform Owner'
FROM auth.users u
WHERE lower(trim(COALESCE(u.email, ''))) = 'yashpal4704@gmail.com'
  AND u.email_confirmed_at IS NOT NULL
ON CONFLICT (user_id) DO UPDATE
  SET owner_email = 'yashpal4704@gmail.com',
      is_founder_owner = true,
      is_active = true;

-- ----------------------------------------------------------------------------
-- 2. Centralized Platform Billing/Lifecycle Settings Extensions
-- ----------------------------------------------------------------------------
ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS billing_gst_percentage numeric(5,2) NOT NULL DEFAULT 0.00 CHECK (billing_gst_percentage >= 0 AND billing_gst_percentage <= 40),
  ADD COLUMN IF NOT EXISTS default_grace_period_days integer NOT NULL DEFAULT 5 CHECK (default_grace_period_days BETWEEN 0 AND 30),
  ADD COLUMN IF NOT EXISTS payment_mode text NOT NULL DEFAULT 'test' CHECK (payment_mode IN ('test', 'live'));

-- ----------------------------------------------------------------------------
-- 3. Immutable Platform Owner Audit Logs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  admin_email text NOT NULL DEFAULT '',
  action text NOT NULL CHECK (char_length(trim(action)) BETWEEN 2 AND 80),
  target_type text NOT NULL CHECK (char_length(trim(target_type)) BETWEEN 2 AND 60),
  target_id text NOT NULL DEFAULT '',
  restaurant_id uuid REFERENCES public.restaurants(id) ON DELETE SET NULL,
  summary text NOT NULL DEFAULT '',
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_platform_admin_audit_created
  ON public.platform_admin_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_admin_audit_rest
  ON public.platform_admin_audit_logs(restaurant_id, created_at DESC);

ALTER TABLE public.platform_admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_admin_audit_logs FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.platform_admin_audit_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.platform_admin_audit_logs TO authenticated;

DROP POLICY IF EXISTS platform_admin_audit_logs_admin_select ON public.platform_admin_audit_logs;
CREATE POLICY platform_admin_audit_logs_admin_select ON public.platform_admin_audit_logs
  FOR SELECT TO authenticated
  USING (public.is_platform_admin());

CREATE OR REPLACE FUNCTION private.record_platform_admin_audit(
  p_action text,
  p_target_type text,
  p_target_id text DEFAULT '',
  p_restaurant_id uuid DEFAULT NULL,
  p_summary text DEFAULT '',
  p_details jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text := '';
BEGIN
  IF v_uid IS NOT NULL THEN
    SELECT lower(trim(COALESCE(u.email, '')))
    INTO v_email
    FROM auth.users u
    WHERE u.id = v_uid;
  END IF;

  INSERT INTO public.platform_admin_audit_logs (
    admin_user_id,
    admin_email,
    action,
    target_type,
    target_id,
    restaurant_id,
    summary,
    details
  ) VALUES (
    v_uid,
    COALESCE(v_email, ''),
    p_action,
    p_target_type,
    COALESCE(p_target_id, ''),
    p_restaurant_id,
    COALESCE(p_summary, p_action),
    COALESCE(p_details, '{}'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION private.record_platform_admin_audit(text, text, text, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;

-- Automatically audit admin changes to platform_settings, plans, addons, and subscription_events
CREATE OR REPLACE FUNCTION private.audit_platform_admin_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF NOT private.is_platform_admin(v_uid) THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'platform_settings' THEN
    PERFORM private.record_platform_admin_audit(
      'update_platform_settings',
      'platform_settings',
      '1',
      NULL,
      'Updated global platform configuration settings',
      jsonb_build_object(
        'defaultTrialDays', NEW.default_trial_days,
        'maintenanceMode', NEW.maintenance_mode,
        'allowNewSignups', NEW.allow_new_signups,
        'billingGstPercentage', NEW.billing_gst_percentage,
        'paymentMode', NEW.payment_mode
      )
    );
  ELSIF TG_TABLE_NAME = 'plans' THEN
    PERFORM private.record_platform_admin_audit(
      CASE WHEN TG_OP = 'INSERT' THEN 'create_plan' ELSE 'update_plan' END,
      'plan',
      NEW.slug,
      NULL,
      format('Saved plan "%s" (%s / %s INR)', NEW.name, NEW.monthly_price, NEW.yearly_price),
      jsonb_build_object(
        'planId', NEW.id,
        'slug', NEW.slug,
        'monthlyPrice', NEW.monthly_price,
        'yearlyPrice', NEW.yearly_price,
        'trialDays', NEW.trial_days,
        'isActive', NEW.is_active
      )
    );
  ELSIF TG_TABLE_NAME = 'addons' THEN
    PERFORM private.record_platform_admin_audit(
      CASE WHEN TG_OP = 'INSERT' THEN 'create_addon' ELSE 'update_addon' END,
      'addon',
      NEW.slug,
      NULL,
      format('Saved add-on "%s" (%s INR/mo)', NEW.name, NEW.monthly_price),
      jsonb_build_object(
        'addonId', NEW.id,
        'slug', NEW.slug,
        'monthlyPrice', NEW.monthly_price,
        'yearlyPrice', NEW.yearly_price,
        'isActive', NEW.is_active
      )
    );
  ELSIF TG_TABLE_NAME = 'subscription_events' THEN
    IF NEW.event_type IN ('admin_override', 'suspended', 'addon_activated', 'addon_cancelled') THEN
      PERFORM private.record_platform_admin_audit(
        'subscription_' || NEW.event_type,
        'restaurant_subscription',
        COALESCE(NEW.subscription_id::text, NEW.restaurant_id::text),
        NEW.restaurant_id,
        format('Subscription transition %s -> %s (%s)', COALESCE(NEW.from_status, 'none'), COALESCE(NEW.to_status, 'none'), NEW.event_type),
        COALESCE(NEW.details, '{}'::jsonb) || jsonb_build_object(
          'fromStatus', NEW.from_status,
          'toStatus', NEW.to_status,
          'fromPlanSlug', NEW.from_plan_slug,
          'toPlanSlug', NEW.to_plan_slug
        )
      );
    END IF;
  ELSIF TG_TABLE_NAME = 'support_tickets' THEN
    IF NEW.admin_reply IS DISTINCT FROM OLD.admin_reply OR NEW.status IS DISTINCT FROM OLD.status THEN
      PERFORM private.record_platform_admin_audit(
        'update_support_ticket',
        'support_ticket',
        NEW.id::text,
        NEW.restaurant_id,
        format('Updated support ticket "%s" -> %s', left(NEW.subject, 60), NEW.status),
        jsonb_build_object('status', NEW.status, 'hasReply', NEW.admin_reply IS NOT NULL AND NEW.admin_reply <> '')
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.audit_platform_admin_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_audit_platform_settings_mutation ON public.platform_settings;
CREATE TRIGGER trg_audit_platform_settings_mutation
  AFTER UPDATE ON public.platform_settings
  FOR EACH ROW EXECUTE FUNCTION private.audit_platform_admin_mutation();

DROP TRIGGER IF EXISTS trg_audit_plans_mutation ON public.plans;
CREATE TRIGGER trg_audit_plans_mutation
  AFTER INSERT OR UPDATE ON public.plans
  FOR EACH ROW EXECUTE FUNCTION private.audit_platform_admin_mutation();

DROP TRIGGER IF EXISTS trg_audit_addons_mutation ON public.addons;
CREATE TRIGGER trg_audit_addons_mutation
  AFTER INSERT OR UPDATE ON public.addons
  FOR EACH ROW EXECUTE FUNCTION private.audit_platform_admin_mutation();

DROP TRIGGER IF EXISTS trg_audit_subscription_events_mutation ON public.subscription_events;
CREATE TRIGGER trg_audit_subscription_events_mutation
  AFTER INSERT ON public.subscription_events
  FOR EACH ROW EXECUTE FUNCTION private.audit_platform_admin_mutation();

DROP TRIGGER IF EXISTS trg_audit_support_tickets_mutation ON public.support_tickets;
CREATE TRIGGER trg_audit_support_tickets_mutation
  AFTER UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION private.audit_platform_admin_mutation();

-- ----------------------------------------------------------------------------
-- 4. Platform Announcements (Server-authorized, visible in tenant dashboards)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 3 AND 160),
  message text NOT NULL CHECK (char_length(trim(message)) BETWEEN 5 AND 2000),
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical', 'maintenance')),
  target_audience text NOT NULL DEFAULT 'all_restaurants' CHECK (target_audience IN ('all_restaurants', 'owners_only', 'trial_restaurants')),
  is_active boolean NOT NULL DEFAULT true,
  starts_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  ends_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_platform_announcements_active
  ON public.platform_announcements(is_active, starts_at DESC);

DROP TRIGGER IF EXISTS trg_platform_announcements_updated_at ON public.platform_announcements;
CREATE TRIGGER trg_platform_announcements_updated_at
  BEFORE UPDATE ON public.platform_announcements
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.platform_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_announcements FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.platform_announcements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.platform_announcements TO authenticated;

DROP POLICY IF EXISTS platform_announcements_admin_select ON public.platform_announcements;
CREATE POLICY platform_announcements_admin_select ON public.platform_announcements
  FOR SELECT TO authenticated
  USING (public.is_platform_admin());

DROP POLICY IF EXISTS platform_announcements_member_select ON public.platform_announcements;
CREATE POLICY platform_announcements_member_select ON public.platform_announcements
  FOR SELECT TO authenticated
  USING (
    is_active = true
    AND starts_at <= timezone('utc', now())
    AND (ends_at IS NULL OR ends_at > timezone('utc', now()))
  );

-- RPC: Create/Update Announcement (Platform Owner only)
CREATE OR REPLACE FUNCTION public.admin_manage_announcement(
  p_id uuid DEFAULT NULL,
  p_title text DEFAULT '',
  p_message text DEFAULT '',
  p_severity text DEFAULT 'info',
  p_target_audience text DEFAULT 'all_restaurants',
  p_is_active boolean DEFAULT true,
  p_ends_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.platform_announcements%ROWTYPE;
BEGIN
  IF NOT private.is_platform_admin(v_uid) THEN
    RAISE EXCEPTION 'Access denied: verified Platform Owner required';
  END IF;

  IF p_id IS NOT NULL THEN
    UPDATE public.platform_announcements
    SET title = COALESCE(NULLIF(trim(p_title), ''), title),
        message = COALESCE(NULLIF(trim(p_message), ''), message),
        severity = COALESCE(NULLIF(trim(p_severity), ''), severity),
        target_audience = COALESCE(NULLIF(trim(p_target_audience), ''), target_audience),
        is_active = COALESCE(p_is_active, is_active),
        ends_at = p_ends_at
    WHERE id = p_id
    RETURNING * INTO v_row;

    IF v_row.id IS NULL THEN
      RAISE EXCEPTION 'Announcement "%" not found', p_id;
    END IF;
  ELSE
    INSERT INTO public.platform_announcements (
      title, message, severity, target_audience, is_active, ends_at, created_by
    ) VALUES (
      trim(p_title),
      trim(p_message),
      COALESCE(NULLIF(trim(p_severity), ''), 'info'),
      COALESCE(NULLIF(trim(p_target_audience), ''), 'all_restaurants'),
      COALESCE(p_is_active, true),
      p_ends_at,
      v_uid
    )
    RETURNING * INTO v_row;
  END IF;

  PERFORM private.record_platform_admin_audit(
    CASE WHEN p_id IS NULL THEN 'create_announcement' ELSE 'update_announcement' END,
    'platform_announcement',
    v_row.id::text,
    NULL,
    format('Published announcement "%s" (%s)', v_row.title, v_row.severity),
    jsonb_build_object('severity', v_row.severity, 'isActive', v_row.is_active, 'targetAudience', v_row.target_audience)
  );

  RETURN jsonb_build_object(
    'id', v_row.id,
    'title', v_row.title,
    'message', v_row.message,
    'severity', v_row.severity,
    'targetAudience', v_row.target_audience,
    'isActive', v_row.is_active,
    'startsAt', v_row.starts_at,
    'endsAt', v_row.ends_at,
    'createdAt', v_row.created_at,
    'updatedAt', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_manage_announcement(uuid, text, text, text, text, boolean, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_manage_announcement(uuid, text, text, text, text, boolean, timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_announcement(p_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_title text;
BEGIN
  IF NOT private.is_platform_admin(v_uid) THEN
    RAISE EXCEPTION 'Access denied: verified Platform Owner required';
  END IF;

  DELETE FROM public.platform_announcements
  WHERE id = p_id
  RETURNING title INTO v_title;

  IF v_title IS NULL THEN
    RETURN false;
  END IF;

  PERFORM private.record_platform_admin_audit(
    'delete_announcement',
    'platform_announcement',
    p_id::text,
    NULL,
    format('Deleted announcement "%s"', v_title),
    '{}'::jsonb
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_announcement(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_announcement(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Server-Authorized Platform Settings Update RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_platform_settings(
  p_platform_name text DEFAULT NULL,
  p_support_email text DEFAULT NULL,
  p_default_trial_days integer DEFAULT NULL,
  p_maintenance_mode boolean DEFAULT NULL,
  p_allow_new_signups boolean DEFAULT NULL,
  p_enforce_verified_reviews boolean DEFAULT NULL,
  p_require_active_subscription_for_qr boolean DEFAULT NULL,
  p_billing_gst_percentage numeric DEFAULT NULL,
  p_default_grace_period_days integer DEFAULT NULL,
  p_payment_mode text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.platform_settings%ROWTYPE;
BEGIN
  IF NOT private.is_platform_admin(v_uid) THEN
    RAISE EXCEPTION 'Access denied: verified Platform Owner required';
  END IF;

  UPDATE public.platform_settings
  SET platform_name = COALESCE(NULLIF(trim(p_platform_name), ''), platform_name),
      support_email = COALESCE(NULLIF(trim(p_support_email), ''), support_email),
      default_trial_days = COALESCE(p_default_trial_days, default_trial_days),
      maintenance_mode = COALESCE(p_maintenance_mode, maintenance_mode),
      allow_new_signups = COALESCE(p_allow_new_signups, allow_new_signups),
      enforce_verified_reviews = COALESCE(p_enforce_verified_reviews, enforce_verified_reviews),
      require_active_subscription_for_qr = COALESCE(p_require_active_subscription_for_qr, require_active_subscription_for_qr),
      billing_gst_percentage = COALESCE(p_billing_gst_percentage, billing_gst_percentage),
      default_grace_period_days = COALESCE(p_default_grace_period_days, default_grace_period_days),
      payment_mode = COALESCE(NULLIF(trim(p_payment_mode), ''), payment_mode)
  WHERE id = 1
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'platformName', v_row.platform_name,
    'supportEmail', v_row.support_email,
    'defaultTrialDays', v_row.default_trial_days,
    'maintenanceMode', v_row.maintenance_mode,
    'allowNewSignups', v_row.allow_new_signups,
    'enforceVerifiedReviews', v_row.enforce_verified_reviews,
    'requireActiveSubscriptionForQr', v_row.require_active_subscription_for_qr,
    'billingGstPercentage', v_row.billing_gst_percentage,
    'defaultGracePeriodDays', v_row.default_grace_period_days,
    'paymentMode', v_row.payment_mode,
    'updatedAt', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_platform_settings(text, text, integer, boolean, boolean, boolean, boolean, numeric, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_platform_settings(text, text, integer, boolean, boolean, boolean, boolean, numeric, integer, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. Comprehensive Platform Owner Overview RPC (Real Database Metrics Only)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_platform_overview()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_now timestamptz := timezone('utc', now());
  v_owner_email text := '';
  v_summary jsonb;
  v_restaurants jsonb;
  v_invoices jsonb;
  v_webhooks jsonb;
  v_sub_events jsonb;
  v_activity_logs jsonb;
  v_audit_logs jsonb;
  v_announcements jsonb;
BEGIN
  IF NOT private.is_platform_admin(v_uid) THEN
    RAISE EXCEPTION 'Access denied: verified Platform Owner required';
  END IF;

  SELECT lower(trim(COALESCE(u.email, '')))
  INTO v_owner_email
  FROM auth.users u
  WHERE u.id = v_uid;

  -- Summary aggregates strictly from real DB records (zero fabricated stats)
  WITH owner_mrr AS (
    SELECT
      COALESCE(SUM(
        CASE
          WHEN s.status IN ('active', 'past_due', 'grace_period') AND NOT r.platform_suspended THEN
            CASE
              WHEN s.billing_cycle = 'annual' THEN ROUND(COALESCE(p.yearly_price, 0) / 12.0, 2)
              ELSE COALESCE(p.monthly_price, 0)
            END
          ELSE 0
        END
      ), 0) AS plan_mrr
    FROM public.subscriptions s
    JOIN public.restaurants r ON r.id = s.restaurant_id
    JOIN public.plans p ON p.id = s.plan_id
  ),
  addon_mrr AS (
    SELECT
      COALESCE(SUM(
        CASE
          WHEN ra.status = 'active' AND a.is_recurring = true THEN
            CASE
              WHEN ra.billing_cycle = 'annual' THEN ROUND((COALESCE(ra.unit_price_inr, a.yearly_price) * ra.quantity) / 12.0, 2)
              WHEN ra.billing_cycle = 'monthly' THEN COALESCE(ra.unit_price_inr, a.monthly_price) * ra.quantity
              ELSE 0
            END
          ELSE 0
        END
      ), 0) AS addon_mrr
    FROM public.restaurant_addons ra
    JOIN public.addons a ON a.id = ra.addon_id
  )
  SELECT jsonb_build_object(
    'totalRestaurants', (SELECT count(*) FROM public.restaurants),
    'activeRestaurants', (
      SELECT count(*)
      FROM public.restaurants r
      LEFT JOIN public.subscriptions s ON s.restaurant_id = r.id
      WHERE r.platform_suspended = false AND COALESCE(s.status, 'active') = 'active'
    ),
    'trialRestaurants', (
      SELECT count(*)
      FROM public.restaurants r
      JOIN public.subscriptions s ON s.restaurant_id = r.id
      WHERE r.platform_suspended = false AND s.status = 'trialing'
    ),
    'graceRestaurants', (
      SELECT count(*)
      FROM public.restaurants r
      JOIN public.subscriptions s ON s.restaurant_id = r.id
      WHERE r.platform_suspended = false AND s.status IN ('grace_period', 'past_due')
    ),
    'suspendedRestaurants', (
      SELECT count(*)
      FROM public.restaurants r
      LEFT JOIN public.subscriptions s ON s.restaurant_id = r.id
      WHERE r.platform_suspended = true OR s.status = 'suspended'
    ),
    'cancelledSubscriptions', (
      SELECT count(*) FROM public.subscriptions WHERE status = 'cancelled'
    ),
    'expiredSubscriptions', (
      SELECT count(*) FROM public.subscriptions WHERE status = 'expired'
    ),
    'activeSubscriptionsCount', (
      SELECT count(*) FROM public.subscriptions WHERE status = 'active'
    ),
    'expiringTrialsCount', (
      SELECT count(*)
      FROM public.subscriptions s
      WHERE s.status = 'trialing'
        AND COALESCE(s.trial_end, s.current_period_end) > v_now
        AND COALESCE(s.trial_end, s.current_period_end) <= v_now + interval '7 days'
    ),
    'newRegistrationsLast7Days', (
      SELECT count(*) FROM public.restaurants WHERE created_at >= v_now - interval '7 days'
    ),
    'newRegistrationsLast30Days', (
      SELECT count(*) FROM public.restaurants WHERE created_at >= v_now - interval '30 days'
    ),
    'totalUsers', (SELECT count(*) FROM public.profiles),
    'activeStaffCount', (SELECT count(*) FROM public.restaurant_members WHERE status = 'active'),
    'totalTables', (SELECT count(*) FROM public.dining_tables),
    'totalOrders', (SELECT count(*) FROM public.orders WHERE status <> 'cancelled'),
    'restaurantSalesGmvInr', COALESCE((SELECT sum(total_amount) FROM public.orders WHERE status <> 'cancelled'), 0),
    'subscriptionRevenueInr', COALESCE((SELECT sum(amount_inr) FROM public.subscription_invoices WHERE status = 'paid'), 0),
    'mrrInr', ROUND((SELECT plan_mrr FROM owner_mrr) + (SELECT addon_mrr FROM addon_mrr), 2),
    'renewalsCount', (SELECT count(*) FROM public.subscription_invoices WHERE invoice_type = 'renewal' AND status = 'paid'),
    'failedPaymentsCount', (SELECT count(*) FROM public.subscription_invoices WHERE status = 'failed'),
    'pendingPaymentsCount', (SELECT count(*) FROM public.subscription_invoices WHERE status = 'created'),
    'refundedPaymentsCount', (SELECT count(*) FROM public.subscription_invoices WHERE status = 'refunded'),
    'openSupportTicketsCount', (SELECT count(*) FROM public.support_tickets WHERE status IN ('open', 'in_progress')),
    'totalWebhookEventsCount', (SELECT count(*) FROM public.payment_webhook_events),
    'verifiedWebhookEventsCount', (SELECT count(*) FROM public.payment_webhook_events WHERE signature_verified = true),
    'dbServerTime', v_now,
    'verifiedOwnerEmail', COALESCE(v_owner_email, '')
  )
  INTO v_summary;

  -- Enriched per-restaurant dataset (never exposes password hashes or auth secrets)
  WITH owner_outlets AS (
    SELECT owner_id, count(*)::integer AS outlets_count
    FROM public.restaurants
    GROUP BY owner_id
  ),
  member_counts AS (
    SELECT restaurant_id, count(*) FILTER (WHERE status = 'active')::integer AS active_staff_count
    FROM public.restaurant_members
    GROUP BY restaurant_id
  ),
  table_counts AS (
    SELECT restaurant_id, count(*)::integer AS table_count
    FROM public.dining_tables
    GROUP BY restaurant_id
  ),
  menu_counts AS (
    SELECT restaurant_id, count(*)::integer AS menu_item_count
    FROM public.menu_items
    GROUP BY restaurant_id
  ),
  order_stats AS (
    SELECT
      restaurant_id,
      count(*) FILTER (WHERE status <> 'cancelled')::integer AS order_count,
      count(*) FILTER (WHERE status = 'completed')::integer AS completed_order_count,
      COALESCE(sum(total_amount) FILTER (WHERE status <> 'cancelled'), 0) AS sales_gmv_inr
    FROM public.orders
    GROUP BY restaurant_id
  ),
  storage_stats AS (
    SELECT restaurant_id, ROUND(COALESCE(sum(size_bytes), 0)::numeric / 1048576.0, 2) AS storage_mb
    FROM public.restaurant_storage_objects
    GROUP BY restaurant_id
  ),
  invoice_stats AS (
    SELECT
      restaurant_id,
      COALESCE(sum(amount_inr) FILTER (WHERE status = 'paid'), 0) AS subscription_revenue_inr,
      count(*) FILTER (WHERE status = 'paid')::integer AS paid_invoices_count,
      count(*) FILTER (WHERE status = 'failed')::integer AS failed_invoices_count
    FROM public.subscription_invoices
    GROUP BY restaurant_id
  )
  SELECT COALESCE(jsonb_agg(row_json ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_restaurants
  FROM (
    SELECT
      r.created_at,
      jsonb_build_object(
        'id', r.id,
        'name', r.name,
        'slug', r.slug,
        'email', r.email,
        'phone', r.phone,
        'city', r.city,
        'state', r.state,
        'country', r.country,
        'cuisine', r.cuisine,
        'status', r.status,
        'platformSuspended', r.platform_suspended,
        'createdAt', r.created_at,
        'ownerId', r.owner_id,
        'ownerName', COALESCE(NULLIF(pr.full_name, ''), split_part(COALESCE(pr.email, ''), '@', 1), 'Owner'),
        'ownerEmail', COALESCE(pr.email, r.email, ''),
        'ownerPhone', COALESCE(NULLIF(pr.phone, ''), r.phone, ''),
        'ownerOutletsCount', COALESCE(oo.outlets_count, 1),
        'staffCount', COALESCE(mc.active_staff_count, 0),
        'tableCount', COALESCE(tc.table_count, 0),
        'menuItemCount', COALESCE(mic.menu_item_count, 0),
        'orderCount', COALESCE(os.order_count, 0),
        'completedOrderCount', COALESCE(os.completed_order_count, 0),
        'salesGmvInr', COALESCE(os.sales_gmv_inr, 0),
        'storageMb', COALESCE(ss.storage_mb, 0),
        'subscriptionRevenueInr', COALESCE(ist.subscription_revenue_inr, 0),
        'paidInvoicesCount', COALESCE(ist.paid_invoices_count, 0),
        'failedInvoicesCount', COALESCE(ist.failed_invoices_count, 0),
        'subscription', jsonb_build_object(
          'id', s.id,
          'planSlug', COALESCE(p.slug, 'starter'),
          'planName', COALESCE(p.name, 'Starter'),
          'status', COALESCE(s.status, 'trialing'),
          'billingCycle', COALESCE(s.billing_cycle, 'monthly'),
          'currentPeriodStart', s.current_period_start,
          'currentPeriodEnd', s.current_period_end,
          'trialEnd', s.trial_end,
          'cancelAtPeriodEnd', COALESCE(s.cancel_at_period_end, false),
          'autoRenew', COALESCE(s.auto_renew, false),
          'suspensionReason', COALESCE(s.suspension_reason, '')
        )
      ) AS row_json
    FROM public.restaurants r
    LEFT JOIN public.profiles pr ON pr.id = r.owner_id
    LEFT JOIN public.subscriptions s ON s.restaurant_id = r.id
    LEFT JOIN public.plans p ON p.id = s.plan_id
    LEFT JOIN owner_outlets oo ON oo.owner_id = r.owner_id
    LEFT JOIN member_counts mc ON mc.restaurant_id = r.id
    LEFT JOIN table_counts tc ON tc.restaurant_id = r.id
    LEFT JOIN menu_counts mic ON mic.restaurant_id = r.id
    LEFT JOIN order_stats os ON os.restaurant_id = r.id
    LEFT JOIN storage_stats ss ON ss.restaurant_id = r.id
    LEFT JOIN invoice_stats ist ON ist.restaurant_id = r.id
  ) sub;

  -- Recent subscription invoices
  SELECT COALESCE(jsonb_agg(row_json ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_invoices
  FROM (
    SELECT
      si.created_at,
      jsonb_build_object(
        'id', si.id,
        'restaurantId', si.restaurant_id,
        'restaurantName', COALESCE(r.name, ''),
        'restaurantSlug', COALESCE(r.slug, ''),
        'planSlug', si.plan_slug,
        'billingCycle', si.billing_cycle,
        'invoiceType', si.invoice_type,
        'amountInr', si.amount_inr,
        'currency', si.currency,
        'provider', si.provider,
        'providerOrderId', si.provider_order_id,
        'providerPaymentId', si.provider_payment_id,
        'providerSignatureVerified', si.provider_signature_verified,
        'status', si.status,
        'paidAt', si.paid_at,
        'failureReason', si.failure_reason,
        'metadata', si.metadata,
        'createdAt', si.created_at
      ) AS row_json
    FROM public.subscription_invoices si
    LEFT JOIN public.restaurants r ON r.id = si.restaurant_id
    ORDER BY si.created_at DESC
    LIMIT 200
  ) sub;

  -- Recent payment webhook events (safe metadata only)
  SELECT COALESCE(jsonb_agg(row_json ORDER BY processed_at DESC), '[]'::jsonb)
  INTO v_webhooks
  FROM (
    SELECT
      we.processed_at,
      jsonb_build_object(
        'id', we.id,
        'provider', we.provider,
        'eventId', we.event_id,
        'eventType', we.event_type,
        'signatureVerified', we.signature_verified,
        'processedAt', we.processed_at,
        'orderId', COALESCE(we.payload -> 'payload' -> 'payment' -> 'entity' ->> 'order_id', we.payload -> 'payload' -> 'order' -> 'entity' ->> 'id', ''),
        'paymentId', COALESCE(we.payload -> 'payload' -> 'payment' -> 'entity' ->> 'id', we.payload -> 'payload' -> 'refund' -> 'entity' ->> 'payment_id', '')
      ) AS row_json
    FROM public.payment_webhook_events we
    ORDER BY we.processed_at DESC
    LIMIT 100
  ) sub;

  -- Recent subscription lifecycle events
  SELECT COALESCE(jsonb_agg(row_json ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_sub_events
  FROM (
    SELECT
      se.created_at,
      jsonb_build_object(
        'id', se.id,
        'restaurantId', se.restaurant_id,
        'restaurantName', COALESCE(r.name, ''),
        'eventType', se.event_type,
        'fromStatus', se.from_status,
        'toStatus', se.to_status,
        'fromPlanSlug', se.from_plan_slug,
        'toPlanSlug', se.to_plan_slug,
        'details', se.details,
        'createdAt', se.created_at
      ) AS row_json
    FROM public.subscription_events se
    LEFT JOIN public.restaurants r ON r.id = se.restaurant_id
    ORDER BY se.created_at DESC
    LIMIT 150
  ) sub;

  -- Recent restaurant activity logs
  SELECT COALESCE(jsonb_agg(row_json ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_activity_logs
  FROM (
    SELECT
      al.created_at,
      jsonb_build_object(
        'id', al.id,
        'restaurantId', al.restaurant_id,
        'restaurantName', COALESCE(r.name, ''),
        'actorName', al.actor_name,
        'action', al.action,
        'module', al.module,
        'details', al.details,
        'createdAt', al.created_at
      ) AS row_json
    FROM public.activity_logs al
    LEFT JOIN public.restaurants r ON r.id = al.restaurant_id
    ORDER BY al.created_at DESC
    LIMIT 150
  ) sub;

  -- Platform owner audit logs
  SELECT COALESCE(jsonb_agg(row_json ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_audit_logs
  FROM (
    SELECT
      pal.created_at,
      jsonb_build_object(
        'id', pal.id,
        'adminUserId', pal.admin_user_id,
        'adminEmail', pal.admin_email,
        'action', pal.action,
        'targetType', pal.target_type,
        'targetId', pal.target_id,
        'restaurantId', pal.restaurant_id,
        'summary', pal.summary,
        'details', pal.details,
        'createdAt', pal.created_at
      ) AS row_json
    FROM public.platform_admin_audit_logs pal
    ORDER BY pal.created_at DESC
    LIMIT 150
  ) sub;

  -- Platform announcements
  SELECT COALESCE(jsonb_agg(row_json ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_announcements
  FROM (
    SELECT
      pa.created_at,
      jsonb_build_object(
        'id', pa.id,
        'title', pa.title,
        'message', pa.message,
        'severity', pa.severity,
        'targetAudience', pa.target_audience,
        'isActive', pa.is_active,
        'startsAt', pa.starts_at,
        'endsAt', pa.ends_at,
        'createdAt', pa.created_at,
        'updatedAt', pa.updated_at
      ) AS row_json
    FROM public.platform_announcements pa
    ORDER BY pa.created_at DESC
    LIMIT 100
  ) sub;

  RETURN jsonb_build_object(
    'summary', v_summary,
    'restaurants', v_restaurants,
    'invoices', v_invoices,
    'webhookEvents', v_webhooks,
    'subscriptionEvents', v_sub_events,
    'activityLogs', v_activity_logs,
    'auditLogs', v_audit_logs,
    'announcements', v_announcements
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_platform_overview() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_platform_overview() TO authenticated;

-- Enable realtime for announcements if supabase_realtime exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.platform_announcements;
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END IF;
END $$;
