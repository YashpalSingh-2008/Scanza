-- ============================================================================
-- SCANZA Phase 2 Migration 0005: Trusted Business RPCs, Storage Buckets &
-- Database-Backed Analytics
-- Target: PostgreSQL 15+ / Supabase (Strictly forward-only)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. POS Order Billing & Refund RPCs
-- ----------------------------------------------------------------------------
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

  IF NOT private.is_restaurant_subscription_active(p_restaurant_id) THEN
    RAISE EXCEPTION 'Active trial or subscription required';
  END IF;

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

REVOKE ALL ON FUNCTION public.settle_order_bill(uuid, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.settle_order_bill(uuid, uuid, text, text) TO authenticated;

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

REVOKE ALL ON FUNCTION public.refund_payment_transaction(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.refund_payment_transaction(uuid, uuid, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Staff Invitation & Secure Team Lifecycle RPCs
-- ----------------------------------------------------------------------------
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

  IF NOT private.check_restaurant_plan_limit(p_restaurant_id, 'staff') THEN
    RAISE EXCEPTION 'Your current plan staff seat limit has been reached';
  END IF;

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

  -- Replace any stale expired pending invite for same email cleanly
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

REVOKE ALL ON FUNCTION public.invite_staff_member(uuid, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.invite_staff_member(uuid, text, text, text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.fetch_my_pending_invitations()
RETURNS TABLE (
  id uuid,
  restaurant_id uuid,
  restaurant_name text,
  restaurant_slug text,
  email text,
  full_name text,
  role text,
  zone text,
  shift text,
  invited_by_name text,
  expires_at timestamptz,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  SELECT lower(COALESCE(u.email, '')) INTO v_email FROM auth.users u WHERE u.id = v_uid;
  IF v_email = '' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    si.id,
    si.restaurant_id,
    r.name AS restaurant_name,
    r.slug AS restaurant_slug,
    si.email,
    si.full_name,
    si.role,
    si.zone,
    si.shift,
    si.invited_by_name,
    si.expires_at,
    si.created_at
  FROM public.staff_invitations si
  JOIN public.restaurants r ON r.id = si.restaurant_id
  WHERE lower(si.email) = v_email
    AND si.status = 'pending'
    AND si.expires_at > timezone('utc', now())
    AND r.platform_suspended = false
  ORDER BY si.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.fetch_my_pending_invitations() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fetch_my_pending_invitations() TO authenticated;

CREATE OR REPLACE FUNCTION public.accept_staff_invitation(p_invite_id uuid)
RETURNS public.restaurant_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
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

  v_emp_code := 'EMP-' || upper(substr(encode(gen_random_bytes(2), 'hex'), 1, 4));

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

REVOKE ALL ON FUNCTION public.accept_staff_invitation(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_staff_invitation(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.reject_staff_invitation(p_invite_id uuid)
RETURNS public.staff_invitations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_user_email text;
  v_invite public.staff_invitations%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT lower(COALESCE(u.email, '')) INTO v_user_email FROM auth.users u WHERE u.id = v_uid;

  UPDATE public.staff_invitations
  SET status = 'rejected',
      responded_at = timezone('utc', now())
  WHERE id = p_invite_id
    AND lower(email) = v_user_email
    AND status = 'pending'
  RETURNING * INTO v_invite;

  IF v_invite.id IS NULL THEN
    RAISE EXCEPTION 'Pending invitation not found for your account';
  END IF;

  RETURN v_invite;
END;
$$;

REVOKE ALL ON FUNCTION public.reject_staff_invitation(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reject_staff_invitation(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.revoke_staff_invitation(
  p_restaurant_id uuid,
  p_invite_id uuid
)
RETURNS public.staff_invitations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_invite public.staff_invitations%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.has_restaurant_role(p_restaurant_id, ARRAY['owner', 'manager'], v_uid) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  UPDATE public.staff_invitations
  SET status = 'revoked',
      responded_at = timezone('utc', now())
  WHERE id = p_invite_id
    AND restaurant_id = p_restaurant_id
    AND status = 'pending'
  RETURNING * INTO v_invite;

  IF v_invite.id IS NULL THEN
    RAISE EXCEPTION 'Pending invitation not found';
  END IF;

  RETURN v_invite;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_staff_invitation(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_staff_invitation(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_staff_member(
  p_restaurant_id uuid,
  p_member_id uuid,
  p_role text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_zone text DEFAULT NULL,
  p_shift text DEFAULT NULL
)
RETURNS public.restaurant_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_caller_role text;
  v_target public.restaurant_members%ROWTYPE;
  v_updated public.restaurant_members%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.has_restaurant_role(p_restaurant_id, ARRAY['owner', 'manager'], v_uid) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  v_caller_role := private.get_restaurant_role(p_restaurant_id, v_uid);

  SELECT *
  INTO v_target
  FROM public.restaurant_members
  WHERE id = p_member_id
    AND restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF v_target.id IS NULL THEN
    RAISE EXCEPTION 'Staff member not found';
  END IF;

  IF v_target.role = 'owner' AND v_caller_role <> 'owner' THEN
    RAISE EXCEPTION 'Managers cannot modify the restaurant owner';
  END IF;

  IF p_role IS NOT NULL THEN
    IF p_role = 'owner' AND v_target.role <> 'owner' THEN
      RAISE EXCEPTION 'Cannot promote a member to owner through staff management';
    END IF;
    IF p_role NOT IN ('owner', 'manager', 'waiter', 'kitchen_staff') THEN
      RAISE EXCEPTION 'Invalid staff role';
    END IF;
    IF v_target.role = 'owner' AND p_role <> 'owner' THEN
      RAISE EXCEPTION 'Cannot demote the primary restaurant owner';
    END IF;
  END IF;

  IF p_status IS NOT NULL AND p_status NOT IN ('active', 'inactive') THEN
    RAISE EXCEPTION 'Invalid member status';
  END IF;

  UPDATE public.restaurant_members
  SET role = COALESCE(p_role, role),
      status = CASE WHEN v_target.role = 'owner' THEN 'active' ELSE COALESCE(p_status, status) END,
      zone = COALESCE(NULLIF(trim(p_zone), ''), zone),
      shift = COALESCE(NULLIF(trim(p_shift), ''), shift)
  WHERE id = v_target.id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.update_staff_member(uuid, uuid, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_staff_member(uuid, uuid, text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.remove_staff_member(
  p_restaurant_id uuid,
  p_member_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_target public.restaurant_members%ROWTYPE;
  v_actor text;
BEGIN
  IF v_uid IS NULL OR NOT private.has_restaurant_role(p_restaurant_id, ARRAY['owner', 'manager'], v_uid) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT *
  INTO v_target
  FROM public.restaurant_members
  WHERE id = p_member_id
    AND restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF v_target.id IS NULL THEN
    RAISE EXCEPTION 'Staff member not found';
  END IF;

  IF v_target.role = 'owner' THEN
    RAISE EXCEPTION 'The restaurant owner cannot be removed';
  END IF;

  IF v_target.user_id = v_uid THEN
    RAISE EXCEPTION 'You cannot remove your own active membership from here';
  END IF;

  DELETE FROM public.restaurant_members WHERE id = v_target.id;

  v_actor := private.resolve_actor_name(p_restaurant_id, v_uid, 'Management');
  INSERT INTO public.activity_logs (restaurant_id, actor_user_id, actor_name, action, module, details)
  VALUES (
    p_restaurant_id,
    v_uid,
    v_actor,
    'Removed staff member',
    'Staff',
    format('Revoked workspace access for %s (%s)', v_target.display_name, v_target.role)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.remove_staff_member(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.remove_staff_member(uuid, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Concurrency-Safe Inventory Stock & Purchase Order Receipt RPCs
-- ----------------------------------------------------------------------------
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

REVOKE ALL ON FUNCTION public.adjust_inventory_stock(uuid, uuid, numeric, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.adjust_inventory_stock(uuid, uuid, numeric, text, text) TO authenticated;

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

REVOKE ALL ON FUNCTION public.receive_purchase_order(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.receive_purchase_order(uuid, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Table Reservations Conflict Check & CRM Loyalty RPCs
-- ----------------------------------------------------------------------------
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

REVOKE ALL ON FUNCTION public.create_table_reservation(uuid, text, text, integer, timestamptz, integer, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_table_reservation(uuid, text, text, integer, timestamptz, integer, uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_reservation_status(
  p_restaurant_id uuid,
  p_reservation_id uuid,
  p_status text
)
RETURNS public.reservations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_res public.reservations%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.has_restaurant_role(p_restaurant_id, ARRAY['owner', 'manager', 'waiter'], v_uid) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_status NOT IN ('confirmed', 'seated', 'completed', 'cancelled', 'no_show') THEN
    RAISE EXCEPTION 'Invalid reservation status';
  END IF;

  UPDATE public.reservations
  SET status = p_status
  WHERE id = p_reservation_id
    AND restaurant_id = p_restaurant_id
  RETURNING * INTO v_res;

  IF v_res.id IS NULL THEN
    RAISE EXCEPTION 'Reservation not found';
  END IF;

  IF v_res.table_id IS NOT NULL THEN
    IF p_status = 'seated' THEN
      UPDATE public.dining_tables
      SET status = 'occupied',
          guest_count = v_res.party_size
      WHERE id = v_res.table_id
        AND restaurant_id = p_restaurant_id;
    ELSIF p_status IN ('completed', 'cancelled', 'no_show') THEN
      UPDATE public.dining_tables
      SET status = CASE WHEN status = 'reserved' THEN 'available' ELSE status END
      WHERE id = v_res.table_id
        AND restaurant_id = p_restaurant_id;
    END IF;
  END IF;

  RETURN v_res;
END;
$$;

REVOKE ALL ON FUNCTION public.update_reservation_status(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_reservation_status(uuid, uuid, text) TO authenticated;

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

REVOKE ALL ON FUNCTION public.award_customer_loyalty_points(uuid, uuid, integer, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.award_customer_loyalty_points(uuid, uuid, integer, numeric) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Platform Admin Review Moderation & Support Resolution RPCs
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_moderate_review(
  p_review_id uuid,
  p_moderation_status text,
  p_report_reason text DEFAULT NULL
)
RETURNS public.reviews
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rev public.reviews%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.is_platform_admin(v_uid) THEN
    RAISE EXCEPTION 'Platform administrator privileges required';
  END IF;

  IF p_moderation_status NOT IN ('published', 'flagged', 'hidden') THEN
    RAISE EXCEPTION 'Invalid moderation status';
  END IF;

  UPDATE public.reviews
  SET moderation_status = p_moderation_status,
      flagged = (p_moderation_status = 'flagged'),
      report_reason = COALESCE(NULLIF(trim(p_report_reason), ''), report_reason)
  WHERE id = p_review_id
  RETURNING * INTO v_rev;

  IF v_rev.id IS NULL THEN
    RAISE EXCEPTION 'Review not found';
  END IF;

  RETURN v_rev;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_review(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_moderate_review(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_update_support_ticket(
  p_ticket_id uuid,
  p_status text,
  p_admin_reply text DEFAULT NULL
)
RETURNS public.support_tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tkt public.support_tickets%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.is_platform_admin(v_uid) THEN
    RAISE EXCEPTION 'Platform administrator privileges required';
  END IF;

  IF p_status NOT IN ('open', 'in_progress', 'resolved') THEN
    RAISE EXCEPTION 'Invalid support ticket status';
  END IF;

  UPDATE public.support_tickets
  SET status = p_status,
      admin_reply = COALESCE(NULLIF(trim(p_admin_reply), ''), admin_reply),
      resolved_at = CASE WHEN p_status = 'resolved' THEN timezone('utc', now()) ELSE NULL END
  WHERE id = p_ticket_id
  RETURNING * INTO v_tkt;

  IF v_tkt.id IS NULL THEN
    RAISE EXCEPTION 'Support ticket not found';
  END IF;

  IF NULLIF(trim(COALESCE(p_admin_reply, '')), '') IS NOT NULL THEN
    INSERT INTO public.support_ticket_messages (
      ticket_id,
      restaurant_id,
      sender_user_id,
      sender_name,
      sender_role,
      body
    ) VALUES (
      v_tkt.id,
      v_tkt.restaurant_id,
      v_uid,
      'SCANZA Platform Team',
      'platform_admin',
      trim(p_admin_reply)
    );
  END IF;

  RETURN v_tkt;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_support_ticket(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_support_ticket(uuid, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. Real Database-Backed Restaurant & Platform Analytics RPCs
-- ----------------------------------------------------------------------------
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

REVOKE ALL ON FUNCTION public.get_restaurant_analytics(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_restaurant_analytics(uuid, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_platform_analytics(p_days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_days integer := LEAST(GREATEST(COALESCE(p_days, 30), 1), 180);
  v_kpis jsonb;
  v_plan_breakdown jsonb;
BEGIN
  IF v_uid IS NULL OR NOT private.is_platform_admin(v_uid) THEN
    RAISE EXCEPTION 'Platform administrator privileges required';
  END IF;

  SELECT jsonb_build_object(
    'totalRestaurants', (SELECT count(*)::integer FROM public.restaurants),
    'suspendedRestaurants', (SELECT count(*)::integer FROM public.restaurants WHERE platform_suspended = true),
    'activeSubscriptions', (SELECT count(*)::integer FROM public.subscriptions WHERE status IN ('active', 'trialing')),
    'paidMrrInr', COALESCE((
      SELECT SUM(
        CASE WHEN s.billing_cycle = 'annual' THEN ROUND(p.yearly_price / 12.0, 2) ELSE p.monthly_price END
      )
      FROM public.subscriptions s
      JOIN public.plans p ON p.id = s.plan_id
      WHERE s.status = 'active'
    ), 0),
    'windowOrders', (SELECT count(*)::integer FROM public.orders WHERE status <> 'cancelled' AND created_at >= timezone('utc', now()) - make_interval(days => v_days)),
    'windowGmv', COALESCE((SELECT SUM(total_amount) FROM public.orders WHERE status <> 'cancelled' AND created_at >= timezone('utc', now()) - make_interval(days => v_days)), 0),
    'settledSubscriptionRevenueInr', COALESCE((SELECT SUM(amount_inr) FROM public.subscription_invoices WHERE status = 'paid'), 0),
    'openTickets', (SELECT count(*)::integer FROM public.support_tickets WHERE status <> 'resolved'),
    'flaggedReviews', (SELECT count(*)::integer FROM public.reviews WHERE moderation_status = 'flagged')
  )
  INTO v_kpis;

  SELECT COALESCE(jsonb_agg(row_to_json(pb)), '[]'::jsonb)
  INTO v_plan_breakdown
  FROM (
    SELECT
      p.slug,
      p.name,
      count(s.id)::integer AS total_tenants,
      count(s.id) FILTER (WHERE s.status = 'active')::integer AS active_tenants,
      count(s.id) FILTER (WHERE s.status = 'trialing')::integer AS trial_tenants
    FROM public.plans p
    LEFT JOIN public.subscriptions s ON s.plan_id = p.id
    GROUP BY p.id, p.slug, p.name, p.monthly_price
    ORDER BY p.monthly_price
  ) pb;

  RETURN jsonb_build_object(
    'kpis', v_kpis,
    'planBreakdown', v_plan_breakdown
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_platform_analytics(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_platform_analytics(integer) TO authenticated;

-- ----------------------------------------------------------------------------
-- 7. Guarded Storage Buckets & Tenant-Scoped Object Policies (Supabase Storage)
--    Skipped automatically in local PGlite test harnesses lacking storage schema.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'storage' AND table_name = 'buckets'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'storage' AND table_name = 'objects'
  ) THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES
      (
        'scanza-media',
        'scanza-media',
        true,
        5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']
      ),
      (
        'scanza-private',
        'scanza-private',
        false,
        10485760,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/csv']
      )
    ON CONFLICT (id) DO NOTHING;

    EXECUTE 'DROP POLICY IF EXISTS scanza_media_public_read ON storage.objects';
    EXECUTE $pol$
      CREATE POLICY scanza_media_public_read ON storage.objects
      FOR SELECT TO anon, authenticated
      USING (bucket_id = 'scanza-media')
    $pol$;

    EXECUTE 'DROP POLICY IF EXISTS scanza_media_tenant_insert ON storage.objects';
    EXECUTE $pol$
      CREATE POLICY scanza_media_tenant_insert ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'scanza-media'
        AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        AND public.has_restaurant_role(((storage.foldername(name))[1])::uuid, ARRAY['owner', 'manager'])
      )
    $pol$;

    EXECUTE 'DROP POLICY IF EXISTS scanza_media_tenant_update ON storage.objects';
    EXECUTE $pol$
      CREATE POLICY scanza_media_tenant_update ON storage.objects
      FOR UPDATE TO authenticated
      USING (
        bucket_id = 'scanza-media'
        AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        AND public.has_restaurant_role(((storage.foldername(name))[1])::uuid, ARRAY['owner', 'manager'])
      )
      WITH CHECK (
        bucket_id = 'scanza-media'
        AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        AND public.has_restaurant_role(((storage.foldername(name))[1])::uuid, ARRAY['owner', 'manager'])
      )
    $pol$;

    EXECUTE 'DROP POLICY IF EXISTS scanza_media_tenant_delete ON storage.objects';
    EXECUTE $pol$
      CREATE POLICY scanza_media_tenant_delete ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id = 'scanza-media'
        AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        AND public.has_restaurant_role(((storage.foldername(name))[1])::uuid, ARRAY['owner', 'manager'])
      )
    $pol$;

    EXECUTE 'DROP POLICY IF EXISTS scanza_private_tenant_select ON storage.objects';
    EXECUTE $pol$
      CREATE POLICY scanza_private_tenant_select ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id = 'scanza-private'
        AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        AND public.has_restaurant_role(((storage.foldername(name))[1])::uuid, ARRAY['owner', 'manager'])
      )
    $pol$;

    EXECUTE 'DROP POLICY IF EXISTS scanza_private_tenant_write ON storage.objects';
    EXECUTE $pol$
      CREATE POLICY scanza_private_tenant_write ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'scanza-private'
        AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        AND public.has_restaurant_role(((storage.foldername(name))[1])::uuid, ARRAY['owner', 'manager'])
      )
    $pol$;
  END IF;
END
$$;
