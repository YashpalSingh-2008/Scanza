# SCANZA — Security, RLS & Order Integrity Architecture

## 1. Row Level Security (RLS) Design
All tables in `public` have both `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` enabled in [`202612050002_rls_and_security.sql`](../supabase/migrations/202612050002_rls_and_security.sql).

### Non-Recursive Security Helpers & Enumeration Prevention
Parameterized user/role/subscription helpers live inside the non-PostgREST `private` schema with `REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated`:
- `private.is_platform_admin(p_uid)`, `private.get_restaurant_role(p_restaurant_id, p_uid)`, `private.is_restaurant_member(p_restaurant_id, p_uid)`, `private.has_restaurant_role(p_restaurant_id, p_roles, p_uid)`, `private.is_restaurant_subscription_active(p_restaurant_id)`, `private.check_restaurant_plan_limit(p_restaurant_id, p_resource)`.

Public caller-scoped wrappers (`public.is_platform_admin()`, `public.get_restaurant_role(p_restaurant_id)`, `public.is_restaurant_member(p_restaurant_id)`, `public.has_restaurant_role(p_restaurant_id, p_roles)`, `public.can_add_restaurant_resource(p_restaurant_id, p_resource)`, `public.is_restaurant_subscription_active(p_restaurant_id)`) bind strictly to `auth.uid()`, accept zero target user IDs, and eliminate cross-user/tenant enumeration oracles.

### Privilege Escalation, Immutability & Cross-Tenant Protections
- **`protect_membership_privilege_escalation()` trigger**: Prevents any user from changing their own `role`, changing their `restaurant_id`, or allowing a manager to assign `'owner'`.
- **`protect_restaurant_columns()` trigger**: Blocks owners/managers from clearing `platform_suspended` or changing `owner_id`.
- **Same-tenant FKs & nullable link triggers**: Composite foreign keys (`(category_id, restaurant_id)`, `(order_id, restaurant_id)`) plus `enforce_dining_table_integrity()`, `enforce_order_tenant_links()`, `enforce_order_item_tenant_links()`, and `enforce_service_request_tenant_links()` block cross-tenant references and direct `qr_token` forgery.
- **Review integrity trigger (`protect_review_integrity()`)**: Verifies reviews link to a `served`/`completed` order of the same tenant and prevents restaurant owners/managers from altering ratings, comments, verification flags, or moderation status.
- **Subscriptions isolation**: Direct client `INSERT/UPDATE/DELETE` on `subscriptions` is blocked by RLS. Trials are created atomically only inside `create_restaurant_onboarding()`; owner cancellations execute via `cancel_restaurant_subscription()`.
- **Plan Limit Enforcement**: `menu_items`, `dining_tables`, and `restaurant_members` `INSERT` policies check `can_add_restaurant_resource(...)` at the database level so expired or over-limit tenants cannot bypass UI gates.

## 2. QR Code & Guest Session Security
- `REVOKE ALL ON public.dining_tables, public.orders, public.order_items, public.service_requests, ... FROM anon;` and `REVOKE ALL ON public.qr_guest_sessions FROM PUBLIC, anon, authenticated;` isolate operational tables completely.
- `validate_table_qr(p_restaurant_slug, p_table_number, p_qr_token, p_guest_session_token)` (`SECURITY DEFINER`) mints a server-generated 192-bit `qr_guest_sessions` token bound to `(restaurant_id, table_id, qr_token_version)` and returns only safe projected public restaurant fields, active categories, and `is_available = true` items.
- Authorized `owner` and `manager` roles rotate table tokens via `regenerate_table_qr(p_table_id)`, generating a fresh 128-bit random hex token, incrementing `qr_token_version`, and deleting existing `qr_guest_sessions` rows for that table.
- Waiters update operational floor table statuses strictly via `waiter_update_table_status(p_table_id, p_status)`.
- `get_qr_table_session_state()`, `place_qr_order()`, `create_service_request()`, and `submit_verified_order_review()` all verify valid unexpired `qr_guest_sessions` tokens and strictly isolate orders, service requests, and reviews to the owning guest session (plus session-level service request rate limiting).

## 3. Order Price, Concurrency & Lifecycle Integrity
- Direct `INSERT/UPDATE/DELETE` on `orders`, `order_items`, and `order_status_events` are blocked for browser clients by RLS.
- **`place_qr_order()` RPC** validates active categories, item availability, `required` groups, `selectionType = 'single'`, `minSelection`, `maxSelection`, option availability, and rejects duplicate selections. All prices, taxes, service charges, and totals are computed strictly in SQL.
- **Concurrent Idempotency**: `pg_advisory_xact_lock` combined with partial unique index `uq_orders_rest_client_request` serializes concurrent duplicate `clientRequestId` retries cleanly.
- **`transition_order_status(p_order_id, p_new_status)` RPC** uses `SELECT ... FOR UPDATE` row locking, derives actor names strictly from authenticated database profiles (`private.resolve_actor_name()`), enforces strict stage-by-stage state transitions and role boundaries (kitchen cannot mark `served`; waiters cannot bypass `ready`), and **never** alters `payment_status` to `'Paid'` or `'Refunded'`.

## 4. Platform Admin Authorization
- Production Platform Admin authorization requires a row in `public.platform_admins (user_id)`. No static admin password or client-assignable admin flag exists in production builds.
- Local QA quick-access presets are disabled in production (`import.meta.env.DEV` / `VITE_ENABLE_LOCAL_DEV_PRESETS`).
