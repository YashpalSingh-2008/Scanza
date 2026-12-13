-- ============================================================================
-- SCANZA Phase 1 Migration 0003: Trusted RPCs, Order Integrity & Realtime
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Internal Helpers
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.generate_unique_restaurant_slug(p_name text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_base text;
  v_candidate text;
  v_suffix text;
BEGIN
  v_base := regexp_replace(lower(trim(COALESCE(p_name, ''))), '[^a-z0-9]+', '-', 'g');
  v_base := trim(BOTH '-' FROM v_base);
  IF char_length(v_base) < 3 THEN
    v_base := 'restaurant-' || substr(encode(gen_random_bytes(3), 'hex'), 1, 6);
  END IF;
  v_base := left(v_base, 64);

  v_candidate := v_base;
  WHILE EXISTS (SELECT 1 FROM public.restaurants WHERE slug = v_candidate) LOOP
    v_suffix := substr(encode(gen_random_bytes(3), 'hex'), 1, 5);
    v_candidate := left(v_base, 58) || '-' || v_suffix;
  END LOOP;

  RETURN v_candidate;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_unique_restaurant_slug(text) FROM PUBLIC;

-- Helper returning authoritative staff display name for current user in a restaurant
CREATE OR REPLACE FUNCTION private.resolve_actor_name(
  p_restaurant_id uuid,
  p_uid uuid,
  p_fallback text DEFAULT 'Staff'
)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    NULLIF(trim((SELECT rm.display_name FROM public.restaurant_members rm WHERE rm.restaurant_id = p_restaurant_id AND rm.user_id = p_uid LIMIT 1)), ''),
    NULLIF(trim((SELECT pr.full_name FROM public.profiles pr WHERE pr.id = p_uid LIMIT 1)), ''),
    NULLIF(trim((SELECT pr.email FROM public.profiles pr WHERE pr.id = p_uid LIMIT 1)), ''),
    p_fallback
  );
$$;

REVOKE ALL ON FUNCTION private.resolve_actor_name(uuid, uuid, text) FROM PUBLIC;

-- ----------------------------------------------------------------------------
-- 1. Atomic Restaurant Onboarding (Creates restaurant + owner membership + trial)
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
  v_allow_signups boolean;
  v_trial_days integer;
  v_plan public.plans%ROWTYPE;
  v_slug text;
  v_rest_id uuid;
  v_existing_onboarding uuid;
  v_cycle text := CASE WHEN p_billing_cycle = 'annual' THEN 'annual' ELSE 'monthly' END;
  v_now timestamptz := timezone('utc', now());
  v_sub_id uuid;
  v_member_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to create a restaurant';
  END IF;

  IF char_length(trim(COALESCE(p_name, ''))) < 2 OR char_length(trim(COALESCE(p_name, ''))) > 120 THEN
    RAISE EXCEPTION 'Restaurant name must be between 2 and 120 characters';
  END IF;
  IF char_length(trim(COALESCE(p_location, ''))) < 2 OR char_length(trim(COALESCE(p_location, ''))) > 200 THEN
    RAISE EXCEPTION 'Restaurant location must be between 2 and 200 characters';
  END IF;

  SELECT allow_new_signups, default_trial_days
  INTO v_allow_signups, v_trial_days
  FROM public.platform_settings
  WHERE id = 1;

  IF COALESCE(v_allow_signups, true) = false THEN
    RAISE EXCEPTION 'New restaurant registrations are currently paused by platform administration';
  END IF;

  -- Serialize concurrent onboarding submits for the same user
  PERFORM pg_advisory_xact_lock(hashtext('onboarding:' || v_uid::text));

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;

  SELECT r.id INTO v_existing_onboarding
  FROM public.restaurants r
  WHERE r.owner_id = v_uid
    AND lower(trim(r.name)) = lower(trim(p_name))
    AND r.created_at > (v_now - interval '10 minutes')
  LIMIT 1;

  IF v_existing_onboarding IS NOT NULL THEN
    RETURN (
      SELECT jsonb_build_object(
        'restaurant', to_jsonb(r),
        'subscription', to_jsonb(s)
      )
      FROM public.restaurants r
      LEFT JOIN public.subscriptions s ON s.restaurant_id = r.id
      WHERE r.id = v_existing_onboarding
    );
  END IF;

  SELECT * INTO v_plan
  FROM public.plans
  WHERE slug = COALESCE(NULLIF(trim(p_plan_slug), ''), 'growth')
    AND is_active = true
  LIMIT 1;

  IF v_plan.id IS NULL THEN
    SELECT * INTO v_plan FROM public.plans WHERE slug = 'growth' LIMIT 1;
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

  INSERT INTO public.subscriptions (
    restaurant_id, plan_id, status, billing_cycle,
    trial_start, trial_end, current_period_start, current_period_end,
    auto_renew, payment_note
  )
  VALUES (
    v_rest_id,
    v_plan.id,
    'trialing',
    v_cycle,
    v_now,
    v_now + make_interval(days => COALESCE(v_plan.trial_days, v_trial_days, 14)),
    v_now,
    v_now + make_interval(days => COALESCE(v_plan.trial_days, v_trial_days, 14)),
    false,
    COALESCE(v_plan.trial_days, 14) || '-day trial · Payment gateway deferred to Phase 2'
  )
  RETURNING id INTO v_sub_id;

  INSERT INTO public.activity_logs (restaurant_id, actor_user_id, actor_name, action, module, details)
  VALUES (
    v_rest_id,
    v_uid,
    COALESCE(NULLIF(v_profile.full_name, ''), v_profile.email, 'Owner'),
    'Completed Onboarding',
    'Setup',
    'Created restaurant "' || trim(p_name) || '" with ' || v_plan.name || ' trial.'
  );

  RETURN jsonb_build_object(
    'restaurant', (SELECT to_jsonb(r) FROM public.restaurants r WHERE r.id = v_rest_id),
    'subscription', (SELECT to_jsonb(s) FROM public.subscriptions s WHERE s.id = v_sub_id),
    'membership', (SELECT to_jsonb(m) FROM public.restaurant_members m WHERE m.id = v_member_id)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_restaurant_onboarding(text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_restaurant_onboarding(text, text, text, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Trusted QR Validation, Server Session Binding & Token Rotation
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_table_qr(
  p_restaurant_slug text,
  p_table_number text,
  p_qr_token text DEFAULT NULL,
  p_guest_session_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_rest public.restaurants%ROWTYPE;
  v_table public.dining_tables%ROWTYPE;
  v_sub_active boolean;
  v_require_sub boolean := true;
  v_guest_session public.qr_guest_sessions%ROWTYPE;
  v_categories jsonb;
  v_items jsonb;
  v_reviews jsonb;
BEGIN
  IF trim(COALESCE(p_restaurant_slug, '')) = '' OR trim(COALESCE(p_table_number, '')) = '' THEN
    RETURN jsonb_build_object(
      'valid', false,
      'reason', 'missing-qr',
      'title', 'Scan a Table QR Code',
      'message', 'This menu requires a valid restaurant and table QR code.'
    );
  END IF;

  SELECT * INTO v_rest
  FROM public.restaurants
  WHERE lower(slug) = lower(trim(p_restaurant_slug))
  LIMIT 1;

  IF v_rest.id IS NULL THEN
    RETURN jsonb_build_object(
      'valid', false,
      'reason', 'invalid-restaurant',
      'title', 'Restaurant Not Found',
      'message', 'The QR code you scanned does not match an active restaurant on SCANZA.'
    );
  END IF;

  IF v_rest.platform_suspended THEN
    RETURN jsonb_build_object(
      'valid', false,
      'reason', 'subscription-inactive',
      'title', v_rest.name || ' QR Ordering Paused',
      'message', 'Digital table ordering is currently paused for this restaurant.'
    );
  END IF;

  SELECT COALESCE(require_active_subscription_for_qr, true) INTO v_require_sub
  FROM public.platform_settings WHERE id = 1;

  v_sub_active := private.is_restaurant_subscription_active(v_rest.id);
  IF v_require_sub AND NOT v_sub_active THEN
    RETURN jsonb_build_object(
      'valid', false,
      'reason', 'subscription-inactive',
      'title', v_rest.name || ' QR Menu Temporarily Unavailable',
      'message', 'Online QR ordering for this restaurant is currently paused pending subscription renewal.'
    );
  END IF;

  IF v_rest.status = 'closed' THEN
    RETURN jsonb_build_object(
      'valid', false,
      'reason', 'restaurant-closed',
      'title', v_rest.name || ' is Currently Closed',
      'message', 'Digital ordering is closed right now. Opening hours: ' || v_rest.opening_hours || '.'
    );
  END IF;

  SELECT * INTO v_table
  FROM public.dining_tables
  WHERE restaurant_id = v_rest.id
    AND upper(table_number) = upper(trim(p_table_number))
  LIMIT 1;

  IF v_table.id IS NULL THEN
    RETURN jsonb_build_object(
      'valid', false,
      'reason', 'invalid-table',
      'title', 'Table Reference Not Recognized',
      'message', 'Table "' || p_table_number || '" is not registered at ' || v_rest.name || '.'
    );
  END IF;

  IF NOT v_table.is_active OR NOT v_table.qr_active OR v_table.status = 'disabled' THEN
    RETURN jsonb_build_object(
      'valid', false,
      'reason', 'table-unavailable',
      'title', 'Table ' || v_table.table_number || ' QR is Disabled',
      'message', 'QR ordering for this table is currently inactive or disabled. Please ask your waiter for assistance.'
    );
  END IF;

  IF NULLIF(trim(COALESCE(p_qr_token, '')), '') IS NULL
     OR trim(p_qr_token) IS DISTINCT FROM v_table.qr_token THEN
    RETURN jsonb_build_object(
      'valid', false,
      'reason', 'invalid-token',
      'title', 'Invalid or Expired QR Link',
      'message', 'This table QR token is invalid, expired, or has been rotated. Please rescan the QR standee on your table.'
    );
  END IF;

  -- Reuse existing non-expired guest session bound to current qr_token_version, or mint a new 192-bit session
  IF NULLIF(trim(COALESCE(p_guest_session_token, '')), '') IS NOT NULL THEN
    SELECT * INTO v_guest_session
    FROM public.qr_guest_sessions
    WHERE session_token = trim(p_guest_session_token)
      AND restaurant_id = v_rest.id
      AND table_id = v_table.id
      AND qr_token_version = v_table.qr_token_version
      AND expires_at > timezone('utc', now())
    LIMIT 1;
  END IF;

  IF v_guest_session.id IS NULL THEN
    INSERT INTO public.qr_guest_sessions (restaurant_id, table_id, qr_token_version)
    VALUES (v_rest.id, v_table.id, v_table.qr_token_version)
    RETURNING * INTO v_guest_session;
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'restaurant_id', c.restaurant_id,
      'name', c.name,
      'description', c.description,
      'display_order', c.display_order,
      'is_active', c.is_active,
      'badge', c.badge,
      'created_at', c.created_at,
      'updated_at', c.updated_at
    ) ORDER BY c.display_order ASC
  ), '[]'::jsonb)
  INTO v_categories
  FROM public.menu_categories c
  WHERE c.restaurant_id = v_rest.id AND c.is_active = true;

  -- Public QR menu strictly exposes only available items inside active categories
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', mi.id,
      'restaurant_id', mi.restaurant_id,
      'category_id', mi.category_id,
      'name', mi.name,
      'description', mi.description,
      'price', mi.price,
      'image_url', mi.image_url,
      'is_available', mi.is_available,
      'is_vegetarian', mi.is_vegetarian,
      'is_vegan', mi.is_vegan,
      'dietary_type', mi.dietary_type,
      'is_spicy', mi.is_spicy,
      'spice_level', mi.spice_level,
      'is_bestseller', mi.is_bestseller,
      'is_featured', mi.is_featured,
      'preparation_time', mi.preparation_time,
      'display_order', mi.display_order,
      'customizations', mi.customizations,
      'availability_schedule', mi.availability_schedule,
      'tags', mi.tags,
      'ingredients', mi.ingredients,
      'allergens', mi.allergens,
      'created_at', mi.created_at,
      'updated_at', mi.updated_at
    ) ORDER BY mi.display_order ASC
  ), '[]'::jsonb)
  INTO v_items
  FROM public.menu_items mi
  JOIN public.menu_categories mc
    ON mc.id = mi.category_id
   AND mc.restaurant_id = mi.restaurant_id
   AND mc.is_active = true
  WHERE mi.restaurant_id = v_rest.id
    AND mi.is_available = true;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', rv.id,
      'restaurant_id', rv.restaurant_id,
      'order_number', rv.order_number,
      'customer_name', rv.customer_name,
      'overall', rv.overall,
      'food', rv.food,
      'service', rv.service,
      'ambience', rv.ambience,
      'comment', rv.comment,
      'reply', rv.reply,
      'resolved', rv.resolved,
      'flagged', rv.flagged,
      'verified_purchase', rv.verified_purchase,
      'moderation_status', rv.moderation_status,
      'created_at', rv.created_at
    ) ORDER BY rv.created_at DESC
  ), '[]'::jsonb)
  INTO v_reviews
  FROM public.reviews rv
  WHERE rv.restaurant_id = v_rest.id AND rv.moderation_status = 'published';

  RETURN jsonb_build_object(
    'valid', true,
    'tokenVerified', true,
    'guestSessionToken', v_guest_session.session_token,
    'restaurant', jsonb_build_object(
      'id', v_rest.id,
      'slug', v_rest.slug,
      'name', v_rest.name,
      'tagline', v_rest.tagline,
      'description', v_rest.description,
      'logo_url', v_rest.logo_url,
      'cover_image_url', v_rest.cover_image_url,
      'address', v_rest.address,
      'city', v_rest.city,
      'cuisine', v_rest.cuisine,
      'status', v_rest.status,
      'opening_hours', v_rest.opening_hours,
      'currency', v_rest.currency,
      'gst_rate', v_rest.gst_rate,
      'service_charge_rate', v_rest.service_charge_rate,
      'avg_prep_target_mins', v_rest.avg_prep_target_mins,
      'allow_table_service_calls', v_rest.allow_table_service_calls
    ),
    'table', jsonb_build_object(
      'id', v_table.id,
      'restaurant_id', v_table.restaurant_id,
      'table_number', v_table.table_number,
      'table_name', v_table.table_name,
      'zone', v_table.zone,
      'capacity', v_table.capacity,
      'status', v_table.status,
      'qr_token_version', v_table.qr_token_version,
      'is_active', v_table.is_active
    ),
    'categories', v_categories,
    'menuItems', v_items,
    'reviews', v_reviews
  );
END;
$$;

REVOKE ALL ON FUNCTION public.validate_table_qr(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_table_qr(text, text, text, text) TO anon, authenticated;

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

  IF NOT private.is_restaurant_subscription_active(v_table.restaurant_id) THEN
    RAISE EXCEPTION 'Active subscription required to rotate QR codes';
  END IF;

  PERFORM set_config('app.trusted_qr_rotation', 'true', true);

  UPDATE public.dining_tables
  SET qr_token = encode(gen_random_bytes(16), 'hex'),
      qr_token_version = qr_token_version + 1,
      qr_active = true,
      qr_rotated_at = timezone('utc', now())
  WHERE id = p_table_id
  RETURNING * INTO v_updated;

  -- Invalidate all prior guest QR sessions for this table immediately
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

REVOKE ALL ON FUNCTION public.regenerate_table_qr(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.regenerate_table_qr(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.waiter_update_table_status(
  p_table_id uuid,
  p_status text
)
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
  IF p_status NOT IN (
    'available', 'occupied', 'reserved', 'ordering', 'preparing',
    'food-ready', 'serving', 'served', 'bill-requested', 'cleaning'
  ) THEN
    RAISE EXCEPTION 'Invalid operational table status "%"', p_status;
  END IF;

  SELECT * INTO v_table FROM public.dining_tables WHERE id = p_table_id FOR UPDATE;
  IF v_table.id IS NULL THEN
    RAISE EXCEPTION 'Table not found';
  END IF;
  IF NOT private.has_restaurant_role(v_table.restaurant_id, ARRAY['owner', 'manager', 'waiter'], v_uid) THEN
    RAISE EXCEPTION 'Access denied: insufficient role to update table status';
  END IF;
  IF NOT private.is_restaurant_subscription_active(v_table.restaurant_id) THEN
    RAISE EXCEPTION 'Active subscription required';
  END IF;

  UPDATE public.dining_tables
  SET status = p_status,
      guest_count = CASE WHEN p_status = 'available' THEN 0 ELSE guest_count END,
      customer_request = CASE WHEN p_status IN ('available', 'cleaning') THEN NULL ELSE customer_request END
  WHERE id = p_table_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.waiter_update_table_status(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.waiter_update_table_status(uuid, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Secure Customer QR Order Placement (Atomic, Concurrent-Safe, Server-Priced)
-- ----------------------------------------------------------------------------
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
  v_line_total numeric(10,2);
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
  -- 1. Require valid idempotency key & server-issued guest session token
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
  IF v_rest.platform_suspended OR NOT private.is_restaurant_subscription_active(v_rest.id) THEN
    RAISE EXCEPTION 'QR ordering is currently unavailable for this restaurant';
  END IF;
  IF v_rest.status != 'open' THEN
    RAISE EXCEPTION 'Restaurant is currently not accepting new orders';
  END IF;

  -- Serialize concurrent idempotency checks & table amount updates cleanly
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

  -- Verify server-issued guest QR session (prevents forged/hijacked qr_session_id values)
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

  -- 2. Idempotency check after advisory lock guarantees concurrent retries return existing order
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

  -- 3. Validate non-empty items array & bounds
  IF p_items IS NULL OR jsonb_typeof(p_items) != 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Order must contain at least one menu item';
  END IF;
  IF jsonb_array_length(p_items) > 50 THEN
    RAISE EXCEPTION 'Order exceeds maximum of 50 distinct line items per submission';
  END IF;

  v_cust_name := left(COALESCE(NULLIF(trim(p_customer_name), ''), 'Table ' || v_table.table_number || ' Guest'), 120);
  v_cust_phone := left(COALESCE(NULLIF(trim(p_customer_phone), ''), 'QR Dine-In'), 40);
  v_notes := left(NULLIF(trim(COALESCE(p_special_instructions, '')), ''), 500);

  -- 4. Validation pass over all items and customizations strictly from authoritative DB records
  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    IF jsonb_typeof(v_elem) != 'object' THEN
      RAISE EXCEPTION 'Malformed order line item payload';
    END IF;

    BEGIN
      v_qty := (v_elem ->> 'quantity')::integer;
    EXCEPTION WHEN OTHERS THEN
      v_qty := 0;
    END;
    IF v_qty IS NULL OR v_qty < 1 OR v_qty > 99 THEN
      RAISE EXCEPTION 'Invalid quantity for order item';
    END IF;

    BEGIN
      v_item_uuid := (v_elem ->> 'menuItemId')::uuid;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Invalid menu item identifier';
    END;

    SELECT mi.*
    INTO v_menu_item
    FROM public.menu_items mi
    WHERE mi.id = v_item_uuid
      AND mi.restaurant_id = v_rest.id;

    IF v_menu_item.id IS NULL THEN
      RAISE EXCEPTION 'Requested menu item does not belong to this restaurant';
    END IF;

    SELECT mc.is_active
    INTO v_cat_active
    FROM public.menu_categories mc
    WHERE mc.id = v_menu_item.category_id
      AND mc.restaurant_id = v_rest.id;

    IF NOT COALESCE(v_cat_active, false) OR NOT v_menu_item.is_available THEN
      RAISE EXCEPTION 'Menu item "%" is currently unavailable', v_menu_item.name;
    END IF;

    IF (v_elem ? 'selectedCustomizations') AND jsonb_typeof(v_elem -> 'selectedCustomizations') != 'array' THEN
      RAISE EXCEPTION 'Malformed customization payload for "%"', v_menu_item.name;
    END IF;

    v_sel_custom := COALESCE(v_elem -> 'selectedCustomizations', '[]'::jsonb);
    v_extra_delta := 0;
    v_seen_pairs := ARRAY[]::text[];

    -- Validate each submitted customization selection & forbid duplicates/unavailable options
    FOR v_custom_elem IN SELECT * FROM jsonb_array_elements(v_sel_custom)
    LOOP
      IF jsonb_typeof(v_custom_elem) != 'object' THEN
        RAISE EXCEPTION 'Malformed customization option object for "%"', v_menu_item.name;
      END IF;
      v_sel_group_id := NULLIF(trim(COALESCE(v_custom_elem ->> 'groupId', '')), '');
      v_sel_opt_id := NULLIF(trim(COALESCE(v_custom_elem ->> 'optionId', '')), '');
      IF v_sel_group_id IS NULL OR v_sel_opt_id IS NULL THEN
        RAISE EXCEPTION 'Customization selection requires valid groupId and optionId for "%"', v_menu_item.name;
      END IF;

      v_pair_key := v_sel_group_id || '::' || v_sel_opt_id;
      IF v_pair_key = ANY(v_seen_pairs) THEN
        RAISE EXCEPTION 'Duplicate customization option selected for "%"', v_menu_item.name;
      END IF;
      v_seen_pairs := array_append(v_seen_pairs, v_pair_key);

      v_opt_delta := NULL;
      SELECT COALESCE((opt ->> 'priceDelta')::numeric(10,2), 0)
      INTO v_opt_delta
      FROM jsonb_array_elements(COALESCE(v_menu_item.customizations, '[]'::jsonb)) grp,
           jsonb_array_elements(COALESCE(grp -> 'options', '[]'::jsonb)) opt
      WHERE (grp ->> 'id') = v_sel_group_id
        AND (opt ->> 'id') = v_sel_opt_id
        AND COALESCE((opt ->> 'isAvailable')::boolean, true) = true
      LIMIT 1;

      IF v_opt_delta IS NULL THEN
        RAISE EXCEPTION 'Invalid or unavailable customization option for "%"', v_menu_item.name;
      END IF;
      v_extra_delta := v_extra_delta + v_opt_delta;
    END LOOP;

    -- Enforce required / minSelection / maxSelection across ALL customization groups defined on this item
    IF jsonb_typeof(COALESCE(v_menu_item.customizations, '[]'::jsonb)) = 'array' THEN
      FOR v_group_rec IN SELECT * FROM jsonb_array_elements(COALESCE(v_menu_item.customizations, '[]'::jsonb))
      LOOP
        SELECT count(*)
        INTO v_group_count
        FROM jsonb_array_elements(v_sel_custom) sel
        WHERE (sel ->> 'groupId') = (v_group_rec ->> 'id');

        v_min_sel := CASE
          WHEN COALESCE((v_group_rec ->> 'required')::boolean, false)
            THEN GREATEST(1, COALESCE((v_group_rec ->> 'minSelection')::integer, 1))
          ELSE GREATEST(0, COALESCE((v_group_rec ->> 'minSelection')::integer, 0))
        END;

        v_max_sel := CASE
          WHEN COALESCE(v_group_rec ->> 'selectionType', 'single') = 'single' THEN 1
          ELSE COALESCE(NULLIF((v_group_rec ->> 'maxSelection')::integer, 0), 99)
        END;

        IF v_group_count < v_min_sel THEN
          RAISE EXCEPTION 'Required customization "%" is missing for "%"',
            COALESCE(v_group_rec ->> 'name', 'Option'), v_menu_item.name;
        END IF;
        IF v_group_count > v_max_sel THEN
          RAISE EXCEPTION 'Too many options selected for "%" on "%"',
            COALESCE(v_group_rec ->> 'name', 'Option'), v_menu_item.name;
        END IF;
      END LOOP;
    END IF;

    v_unit_price := v_menu_item.price + v_extra_delta;
    IF v_unit_price < 0 THEN
      RAISE EXCEPTION 'Invalid negative item price computed for "%"', v_menu_item.name;
    END IF;
    v_line_total := round(v_unit_price * v_qty, 2);
    v_subtotal := v_subtotal + v_line_total;
  END LOOP;

  v_tax := round(v_subtotal * (v_rest.gst_rate / 100.0), 2);
  v_service_charge := round(v_subtotal * (v_rest.service_charge_rate / 100.0), 2);
  v_total := round(v_subtotal + v_tax + v_service_charge, 2);
  v_initial_status := CASE WHEN v_rest.auto_accept_orders THEN 'accepted' ELSE 'pending' END;
  v_order_number := 'SCZ-' || (1000 + floor(random() * 8999)::integer)::text || '-' || upper(substr(encode(gen_random_bytes(2), 'hex'), 1, 3));

  SELECT COALESCE(rm.display_name, 'Floor Team')
  INTO v_waiter_name
  FROM public.restaurant_members rm
  WHERE rm.id = v_table.assigned_waiter_id
    AND rm.restaurant_id = v_rest.id
    AND rm.status = 'active'
  LIMIT 1;
  v_waiter_name := COALESCE(v_waiter_name, 'Floor Team');

  INSERT INTO public.orders (
    restaurant_id, table_id, table_number, order_number, order_type,
    customer_name, customer_phone, status, subtotal, tax_amount,
    service_charge_amount, discount_amount, total_amount, tax_percentage,
    special_instructions, payment_status, payment_method, priority,
    waiter_name, qr_session_id, client_request_id
  )
  VALUES (
    v_rest.id, v_table.id, v_table.table_number, v_order_number, 'QR Order',
    v_cust_name, v_cust_phone, v_initial_status,
    v_subtotal, v_tax, v_service_charge, 0, v_total, v_rest.gst_rate,
    v_notes, 'Pending', v_pay_method, 'normal', v_waiter_name,
    v_session.session_token, v_client_req_id
  )
  RETURNING id INTO v_order_id;

  -- Insert validated order_items atomically inside same transaction
  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_elem ->> 'quantity')::integer;
    SELECT * INTO v_menu_item
    FROM public.menu_items
    WHERE id = (v_elem ->> 'menuItemId')::uuid AND restaurant_id = v_rest.id;

    v_extra_delta := 0;
    v_validated_customs := '[]'::jsonb;
    v_sel_custom := COALESCE(v_elem -> 'selectedCustomizations', '[]'::jsonb);
    IF jsonb_typeof(v_sel_custom) = 'array' AND jsonb_array_length(v_sel_custom) > 0 THEN
      FOR v_custom_elem IN SELECT * FROM jsonb_array_elements(v_sel_custom)
      LOOP
        v_sel_group_id := trim(v_custom_elem ->> 'groupId');
        v_sel_opt_id := trim(v_custom_elem ->> 'optionId');

        SELECT grp ->> 'name', opt ->> 'name', COALESCE((opt ->> 'priceDelta')::numeric(10,2), 0)
        INTO v_grp_name, v_opt_name, v_opt_delta
        FROM jsonb_array_elements(COALESCE(v_menu_item.customizations, '[]'::jsonb)) grp,
             jsonb_array_elements(COALESCE(grp -> 'options', '[]'::jsonb)) opt
        WHERE (grp ->> 'id') = v_sel_group_id
          AND (opt ->> 'id') = v_sel_opt_id
          AND COALESCE((opt ->> 'isAvailable')::boolean, true) = true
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

REVOKE ALL ON FUNCTION public.place_qr_order(text, text, text, jsonb, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_qr_order(text, text, text, jsonb, text, text, text, text, text, text) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. Staff Manual Order Creation (Server-side prices + table & subscription checks)
-- ----------------------------------------------------------------------------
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
  IF NOT private.is_restaurant_subscription_active(p_restaurant_id) THEN
    RAISE EXCEPTION 'Active subscription required to create orders';
  END IF;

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

REVOKE ALL ON FUNCTION public.create_manual_order(uuid, text, uuid, integer, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_manual_order(uuid, text, uuid, integer, text, text, text, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Trusted Order Lifecycle Transitions (Locked Row, Strict State Machine, No Fake Payment Changes)
-- ----------------------------------------------------------------------------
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

  -- Lock order row to serialize concurrent transitions cleanly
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

  -- Enforce strict role boundaries
  IF v_role = 'kitchen_staff' AND p_new_status NOT IN ('accepted', 'preparing', 'ready') THEN
    RAISE EXCEPTION 'Kitchen staff can only perform kitchen transitions (accepted, preparing, ready)';
  ELSIF v_role = 'waiter' AND p_new_status NOT IN ('served', 'completed') THEN
    RAISE EXCEPTION 'Waiters can only mark ready orders as served or mark served orders completed';
  END IF;

  -- Enforce strict state machine lifecycle (no skipping stages; terminal orders locked)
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

  -- Derive authoritative audit actor strictly from authenticated database profile/membership
  v_actor := private.resolve_actor_name(v_order.restaurant_id, v_uid, initcap(v_role));

  -- IMPORTANT: Order status transitions NEVER forge payment_status ('Paid' / 'Refunded')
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

REVOKE ALL ON FUNCTION public.transition_order_status(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.transition_order_status(uuid, text) TO authenticated;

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

REVOKE ALL ON FUNCTION public.toggle_order_item_kitchen_done(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.toggle_order_item_kitchen_done(uuid, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. Table Service Requests & Session-Scoped Guest Privacy
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_service_request(
  p_restaurant_slug text,
  p_table_number text,
  p_qr_token text,
  p_request_type text,
  p_label text DEFAULT NULL,
  p_message text DEFAULT NULL,
  p_qr_session_id text DEFAULT NULL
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
  v_waiter public.restaurant_members%ROWTYPE;
  v_req_type text;
  v_clean_label text;
  v_clean_message text;
  v_recent_count integer;
  v_open_count integer;
  v_created public.service_requests%ROWTYPE;
  v_now timestamptz := timezone('utc', now());
BEGIN
  v_req_type := CASE trim(COALESCE(p_request_type, ''))
    WHEN 'call_waiter' THEN 'call_waiter'
    WHEN 'call-waiter' THEN 'call_waiter'
    WHEN 'request_bill' THEN 'request_bill'
    WHEN 'request-bill' THEN 'request_bill'
    WHEN 'water' THEN 'water'
    WHEN 'request-water' THEN 'water'
    WHEN 'assistance' THEN 'assistance'
    WHEN 'extra-cutlery' THEN 'assistance'
    WHEN 'other' THEN 'other'
    ELSE NULL
  END;

  IF v_req_type IS NULL THEN
    RAISE EXCEPTION 'Invalid service request type';
  END IF;

  v_clean_label := NULLIF(trim(COALESCE(p_label, '')), '');
  IF v_clean_label IS NOT NULL AND char_length(v_clean_label) > 80 THEN
    RAISE EXCEPTION 'Service request label must be 80 characters or fewer';
  END IF;
  v_clean_label := COALESCE(v_clean_label, replace(initcap(v_req_type), '_', ' '));

  v_clean_message := NULLIF(trim(COALESCE(p_message, '')), '');
  IF v_clean_message IS NOT NULL AND char_length(v_clean_message) > 300 THEN
    RAISE EXCEPTION 'Service request note must be 300 characters or fewer';
  END IF;

  SELECT * INTO v_rest
  FROM public.restaurants
  WHERE lower(slug) = lower(trim(COALESCE(p_restaurant_slug, '')))
  LIMIT 1;

  IF v_rest.id IS NULL OR v_rest.platform_suspended OR NOT private.is_restaurant_subscription_active(v_rest.id) THEN
    RAISE EXCEPTION 'Restaurant is unavailable for table service requests';
  END IF;
  IF v_rest.status = 'closed' OR NOT v_rest.allow_table_service_calls THEN
    RAISE EXCEPTION 'Table service calls are currently disabled or restaurant is closed';
  END IF;

  SELECT * INTO v_table
  FROM public.dining_tables
  WHERE restaurant_id = v_rest.id
    AND upper(table_number) = upper(trim(COALESCE(p_table_number, '')))
  FOR UPDATE;

  IF v_table.id IS NULL OR NOT v_table.is_active OR NOT v_table.qr_active OR v_table.status = 'disabled' THEN
    RAISE EXCEPTION 'Table is not active for service requests';
  END IF;
  IF NULLIF(trim(COALESCE(p_qr_token, '')), '') IS NULL OR trim(p_qr_token) IS DISTINCT FROM v_table.qr_token THEN
    RAISE EXCEPTION 'Invalid or expired table QR token';
  END IF;

  IF NULLIF(trim(COALESCE(p_qr_session_id, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Valid guest QR session is required';
  END IF;

  SELECT * INTO v_session
  FROM public.qr_guest_sessions
  WHERE session_token = trim(p_qr_session_id)
    AND restaurant_id = v_rest.id
    AND table_id = v_table.id
    AND qr_token_version = v_table.qr_token_version
    AND expires_at > v_now
  FOR UPDATE;

  IF v_session.id IS NULL THEN
    RAISE EXCEPTION 'Your QR session expired or is invalid. Rescan the table QR code.';
  END IF;

  -- Abuse/spam protection: max 5 open requests and max 5 created in last 2 minutes per guest session
  SELECT count(*) INTO v_open_count
  FROM public.service_requests
  WHERE restaurant_id = v_rest.id
    AND table_id = v_table.id
    AND qr_session_id = v_session.session_token
    AND status != 'completed';

  IF v_open_count >= 5 THEN
    RAISE EXCEPTION 'Maximum open service requests reached for this table session';
  END IF;

  SELECT count(*) INTO v_recent_count
  FROM public.service_requests
  WHERE restaurant_id = v_rest.id
    AND table_id = v_table.id
    AND qr_session_id = v_session.session_token
    AND created_at >= (v_now - interval '2 minutes');

  IF v_recent_count >= 5 THEN
    RAISE EXCEPTION 'Please wait a moment before sending another service request';
  END IF;

  IF v_table.assigned_waiter_id IS NOT NULL THEN
    SELECT * INTO v_waiter
    FROM public.restaurant_members
    WHERE id = v_table.assigned_waiter_id
      AND restaurant_id = v_rest.id
      AND status = 'active'
      AND role IN ('owner', 'manager', 'waiter');
  END IF;

  INSERT INTO public.service_requests (
    restaurant_id, table_id, table_number, qr_session_id, request_type, label, message,
    status, assigned_to, assigned_waiter_name, history
  )
  VALUES (
    v_rest.id,
    v_table.id,
    v_table.table_number,
    v_session.session_token,
    v_req_type,
    v_clean_label,
    v_clean_message,
    'pending',
    v_waiter.id,
    v_waiter.display_name,
    jsonb_build_array(jsonb_build_object('status', 'pending', 'timestamp', to_char(v_now, 'HH24:MI'), 'actor', 'Table ' || v_table.table_number))
  )
  RETURNING * INTO v_created;

  UPDATE public.dining_tables
  SET customer_request = v_clean_label,
      status = CASE WHEN v_req_type = 'request_bill' THEN 'bill-requested' ELSE status END
  WHERE id = v_table.id;

  INSERT INTO public.activity_logs (restaurant_id, actor_name, action, module, details)
  VALUES (
    v_rest.id,
    'Table ' || v_table.table_number,
    v_created.label,
    'Table Service',
    COALESCE(v_created.message, v_created.label)
  );

  RETURN jsonb_build_object(
    'id', v_created.id,
    'restaurant_id', v_created.restaurant_id,
    'table_number', v_created.table_number,
    'request_type', v_created.request_type,
    'label', v_created.label,
    'message', v_created.message,
    'status', v_created.status,
    'history', v_created.history,
    'created_at', v_created.created_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_service_request(text, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_service_request(text, text, text, text, text, text, text) TO anon, authenticated;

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

REVOKE ALL ON FUNCTION public.update_service_request_status(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_service_request_status(uuid, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_qr_table_session_state(
  p_restaurant_slug text,
  p_table_number text,
  p_qr_token text,
  p_qr_session_id text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_rest public.restaurants%ROWTYPE;
  v_table public.dining_tables%ROWTYPE;
  v_session public.qr_guest_sessions%ROWTYPE;
  v_orders jsonb;
  v_requests jsonb;
BEGIN
  SELECT * INTO v_rest
  FROM public.restaurants
  WHERE lower(slug) = lower(trim(COALESCE(p_restaurant_slug, '')))
  LIMIT 1;

  IF v_rest.id IS NULL OR v_rest.platform_suspended OR NOT private.is_restaurant_subscription_active(v_rest.id) THEN
    RETURN jsonb_build_object('orders', '[]'::jsonb, 'serviceRequests', '[]'::jsonb);
  END IF;

  SELECT * INTO v_table
  FROM public.dining_tables
  WHERE restaurant_id = v_rest.id
    AND upper(table_number) = upper(trim(COALESCE(p_table_number, '')))
  LIMIT 1;

  IF v_table.id IS NULL
     OR NOT v_table.is_active
     OR NOT v_table.qr_active
     OR v_table.status = 'disabled'
     OR NULLIF(trim(COALESCE(p_qr_token, '')), '') IS NULL
     OR trim(p_qr_token) IS DISTINCT FROM v_table.qr_token THEN
    RETURN jsonb_build_object('orders', '[]'::jsonb, 'serviceRequests', '[]'::jsonb);
  END IF;

  IF NULLIF(trim(COALESCE(p_qr_session_id, '')), '') IS NULL THEN
    RETURN jsonb_build_object('orders', '[]'::jsonb, 'serviceRequests', '[]'::jsonb);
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
    RETURN jsonb_build_object('orders', '[]'::jsonb, 'serviceRequests', '[]'::jsonb);
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', o.id,
      'restaurant_id', o.restaurant_id,
      'table_number', o.table_number,
      'order_number', o.order_number,
      'order_type', o.order_type,
      'customer_name', o.customer_name,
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
      'created_at', o.created_at,
      'items', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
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
        ))
        FROM public.order_items oi WHERE oi.order_id = o.id
      ), '[]'::jsonb)
    )
    ORDER BY o.created_at DESC
  ), '[]'::jsonb)
  INTO v_orders
  FROM public.orders o
  WHERE o.restaurant_id = v_rest.id
    AND o.table_id = v_table.id
    AND o.qr_session_id = v_session.session_token;

  -- Strictly scoped to this guest session only (no leaking previous parties' service requests)
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', sr.id,
      'restaurant_id', sr.restaurant_id,
      'table_number', sr.table_number,
      'request_type', sr.request_type,
      'label', sr.label,
      'message', sr.message,
      'status', sr.status,
      'history', sr.history,
      'accepted_at', sr.accepted_at,
      'completed_at', sr.completed_at,
      'created_at', sr.created_at
    )
    ORDER BY sr.created_at DESC
  ), '[]'::jsonb)
  INTO v_requests
  FROM public.service_requests sr
  WHERE sr.restaurant_id = v_rest.id
    AND sr.table_id = v_table.id
    AND sr.qr_session_id = v_session.session_token;

  RETURN jsonb_build_object('orders', v_orders, 'serviceRequests', v_requests);
END;
$$;

REVOKE ALL ON FUNCTION public.get_qr_table_session_state(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_qr_table_session_state(text, text, text, text) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 7. Verified Guest Reviews (Bound to QR session + served/completed order + uniqueness)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_verified_order_review(
  p_restaurant_slug text,
  p_table_number text,
  p_qr_token text,
  p_qr_session_id text,
  p_order_id uuid,
  p_customer_name text,
  p_overall integer,
  p_food integer,
  p_service integer,
  p_ambience integer,
  p_comment text
)
RETURNS public.reviews
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_rest public.restaurants%ROWTYPE;
  v_table public.dining_tables%ROWTYPE;
  v_session public.qr_guest_sessions%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_review public.reviews%ROWTYPE;
  v_clean_comment text := trim(COALESCE(p_comment, ''));
  v_clean_name text := trim(COALESCE(p_customer_name, ''));
BEGIN
  IF p_overall NOT BETWEEN 1 AND 5
     OR p_food NOT BETWEEN 1 AND 5
     OR p_service NOT BETWEEN 1 AND 5
     OR p_ambience NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'Review ratings must each be an integer between 1 and 5';
  END IF;

  IF char_length(v_clean_comment) < 3 OR char_length(v_clean_comment) > 1000 THEN
    RAISE EXCEPTION 'Review comment must be between 3 and 1000 characters';
  END IF;

  IF char_length(v_clean_name) > 80 THEN
    RAISE EXCEPTION 'Customer name must be 80 characters or fewer';
  END IF;

  SELECT * INTO v_rest
  FROM public.restaurants
  WHERE lower(slug) = lower(trim(COALESCE(p_restaurant_slug, '')))
  LIMIT 1;

  IF v_rest.id IS NULL OR v_rest.platform_suspended OR NOT private.is_restaurant_subscription_active(v_rest.id) THEN
    RAISE EXCEPTION 'Restaurant is currently unavailable for review submissions';
  END IF;

  SELECT * INTO v_table
  FROM public.dining_tables
  WHERE restaurant_id = v_rest.id
    AND upper(table_number) = upper(trim(COALESCE(p_table_number, '')))
  LIMIT 1;

  IF v_table.id IS NULL
     OR NOT v_table.is_active
     OR NOT v_table.qr_active
     OR trim(COALESCE(p_qr_token, '')) IS DISTINCT FROM v_table.qr_token THEN
    RAISE EXCEPTION 'Invalid or expired table QR session for review submission';
  END IF;

  SELECT * INTO v_session
  FROM public.qr_guest_sessions
  WHERE session_token = trim(COALESCE(p_qr_session_id, ''))
    AND restaurant_id = v_rest.id
    AND table_id = v_table.id
    AND qr_token_version = v_table.qr_token_version
    AND expires_at > timezone('utc', now())
  LIMIT 1;

  IF v_session.id IS NULL THEN
    RAISE EXCEPTION 'Valid guest QR session is required to review an order';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
    AND restaurant_id = v_rest.id
  FOR UPDATE;

  IF v_order.id IS NULL
     OR v_order.table_id IS DISTINCT FROM v_table.id
     OR v_order.qr_session_id IS DISTINCT FROM v_session.session_token THEN
    RAISE EXCEPTION 'Order does not belong to your verified dining session';
  END IF;

  IF v_order.status NOT IN ('served', 'completed') THEN
    RAISE EXCEPTION 'Verified reviews unlock only after the order has been served';
  END IF;

  IF EXISTS (SELECT 1 FROM public.reviews WHERE order_id = v_order.id) THEN
    RAISE EXCEPTION 'A verified review has already been submitted for this order';
  END IF;

  INSERT INTO public.reviews (
    restaurant_id, order_id, order_number, customer_name,
    overall, food, service, ambience, comment, verified_purchase, moderation_status
  )
  VALUES (
    v_rest.id,
    v_order.id,
    v_order.order_number,
    left(COALESCE(NULLIF(v_clean_name, ''), v_order.customer_name), 80),
    p_overall,
    p_food,
    p_service,
    p_ambience,
    v_clean_comment,
    true,
    'published'
  )
  RETURNING * INTO v_review;

  RETURN v_review;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_verified_order_review(text, text, text, text, uuid, text, integer, integer, integer, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_verified_order_review(text, text, text, text, uuid, text, integer, integer, integer, integer, text) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 8. Subscription Operations (No simulated paid charges in Phase 1)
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
BEGIN
  IF v_uid IS NULL OR NOT private.has_restaurant_role(p_restaurant_id, ARRAY['owner'], v_uid) THEN
    RAISE EXCEPTION 'Only the restaurant owner can cancel a subscription';
  END IF;

  UPDATE public.subscriptions
  SET status = 'cancelled',
      cancelled_at = timezone('utc', now()),
      auto_renew = false,
      payment_note = 'Cancelled by restaurant owner'
  WHERE restaurant_id = p_restaurant_id
  RETURNING * INTO v_sub;

  IF v_sub.id IS NULL THEN
    RAISE EXCEPTION 'Subscription record not found';
  END IF;

  RETURN v_sub;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_restaurant_subscription(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_restaurant_subscription(uuid) TO authenticated;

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
  v_plan_id uuid;
  v_sub public.subscriptions%ROWTYPE;
  v_now timestamptz := timezone('utc', now());
BEGIN
  IF NOT private.is_platform_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Platform administrator privileges required';
  END IF;
  IF p_status NOT IN ('trialing', 'active', 'past_due', 'cancelled', 'expired') THEN
    RAISE EXCEPTION 'Invalid subscription status';
  END IF;

  IF NULLIF(trim(COALESCE(p_plan_slug, '')), '') IS NOT NULL THEN
    SELECT id INTO v_plan_id FROM public.plans WHERE slug = trim(p_plan_slug) LIMIT 1;
    IF v_plan_id IS NULL THEN
      RAISE EXCEPTION 'Requested plan slug "%" does not exist', p_plan_slug;
    END IF;
  END IF;

  UPDATE public.subscriptions
  SET status = p_status,
      plan_id = COALESCE(v_plan_id, plan_id),
      current_period_start = CASE WHEN p_status IN ('active', 'trialing') THEN v_now ELSE current_period_start END,
      current_period_end = CASE WHEN p_status IN ('active', 'trialing') THEN v_now + make_interval(days => GREATEST(1, COALESCE(p_extend_days, 30))) ELSE current_period_end END,
      trial_end = CASE WHEN p_status = 'trialing' THEN v_now + make_interval(days => GREATEST(1, COALESCE(p_extend_days, 14))) ELSE trial_end END,
      cancelled_at = CASE WHEN p_status = 'cancelled' THEN v_now ELSE NULL END,
      payment_note = 'Updated by platform administrator'
  WHERE restaurant_id = p_restaurant_id
  RETURNING * INTO v_sub;

  IF v_sub.id IS NULL THEN
    RAISE EXCEPTION 'Subscription record not found';
  END IF;

  RETURN v_sub;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_subscription(uuid, text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_subscription(uuid, text, text, integer) TO authenticated;

-- ----------------------------------------------------------------------------
-- 9. Realtime Publication (Tenant-isolated via RLS when subscribed)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_tbl text;
  v_tables text[] := ARRAY[
    'restaurants',
    'restaurant_members',
    'subscriptions',
    'menu_categories',
    'menu_items',
    'dining_tables',
    'orders',
    'order_items',
    'service_requests',
    'reviews'
  ];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_tbl IN ARRAY v_tables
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
