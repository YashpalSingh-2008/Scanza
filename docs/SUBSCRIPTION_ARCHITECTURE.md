# SCANZA Subscription Architecture

## Overview
SCANZA implements a centralized, multi-tenant, database-authoritative SaaS subscription, feature entitlement, resource quota, add-on, and billing lifecycle engine across PostgreSQL, Supabase Edge Functions, and React.

**Core Principle:** PostgreSQL (`202612060006` + `202612060007`) and Supabase Edge Functions (`create-subscription-checkout`, `verify-razorpay-payment`, `razorpay-webhook`) are the single authoritative source of truth. Frontend helpers (`entitlementMath.ts`, `entitlementService.ts`, `plansService.ts`, `SubscriptionGate.tsx`) exist strictly for responsive UI presentation and pre-submission guidance; every rule is re-enforced server-side via RLS, triggers, advisory locks, and `SECURITY DEFINER` RPCs.

---

## Database Tables & Relationships

| Table | Purpose | RLS / Isolation |
|---|---|---|
| `public.plans` | Configurable plan catalog (`starter`, `growth`, `pro`, `enterprise`, custom admin plans), monthly/annual INR pricing, JSONB `limits`, `trial_enabled`, `trial_days`, `grace_period_days`, `is_public`, `is_custom_pricing`, `archived_at`. Protected against deleting referenced plans via `private.prevent_referenced_plan_delete()`. | Public read for active non-archived plans (members can always read their assigned archived plan); Admin write via RPC/policy. |
| `public.subscription_features` | Catalog of 30 implementable capability keys grouped into 6 categories (`Ordering & Menu`, `Operations & Displays`, `Analytics & Insights`, `Inventory & Procurement`, `Guest CRM & Growth`, `Platform & Scale`). | Public read; Admin-managed. |
| `public.plan_features` | `(plan_id, feature_key)` boolean toggle matrix assigning capabilities to any plan tier. | Public read; Admin write (`admin_set_plan_features`). |
| `public.subscriptions` | Per-restaurant authoritative subscription state (`trialing`, `pending_payment`, `active`, `past_due`, `grace_period`, `cancelled`, `expired`, `suspended`), cycle boundaries, `grace_period_ends_at`, `scheduled_plan_id`, `scheduled_billing_cycle`, `cancel_at_period_end`, `suspension_reason`. | `FORCE ROW LEVEL SECURITY`: tenant members can read own subscription; mutations require service role / verified Edge Functions / owner RPCs (`cancel_restaurant_subscription`, `schedule_subscription_change`, `reactivate_restaurant_subscription`) / Admin RPCs. |
| `public.addons` | Configurable resource-capacity, feature-unlock, or service add-ons with `monthly_price`, `yearly_price`, `applicable_plan_slugs`, `granted_feature_keys`, `resource_deltas`, `max_quantity_per_restaurant`. | Public read; Admin upsert (`admin_upsert_addon`). |
| `public.restaurant_addons` | Purchased or admin-assigned add-ons scoped to `restaurant_id`, tracking `quantity`, `status`, `billing_cycle`, `provider_order_id`, `provider_payment_id`, `current_period_end`. | `FORCE ROW LEVEL SECURITY`: tenant read only; mutations via verified checkout/webhook or Admin RPC. |
| `public.subscription_invoices` | SaaS billing ledger strictly separate from customer food `payment_transactions`. Supports `invoice_type`: `subscription`, `upgrade`, `renewal`, `addon`. | `FORCE ROW LEVEL SECURITY`: owner/manager & admin read; Edge Functions write. |
| `public.subscription_events` | Immutable audit trail of lifecycle transitions (`trial_started`, `activated`, `upgraded`, `downgrade_scheduled`, `downgrade_applied`, `renewed`, `payment_failed`, `grace_entered`, `cancelled`, `cancel_scheduled`, `reactivated`, `expired`, `suspended`, `addon_activated`, `addon_cancelled`, `admin_override`). | `FORCE ROW LEVEL SECURITY`: tenant/admin read; system write. |
| `public.restaurant_storage_objects` | Tracks registered uploaded media object bytes per restaurant for `max_storage_mb` enforcement (`register_restaurant_storage_upload`). | `FORCE ROW LEVEL SECURITY`: owner/manager/admin read; registered via RPC. |
| `public.subscription_usage_snapshots` | Historical usage snapshots per billing period boundary. | `FORCE ROW LEVEL SECURITY`: tenant/admin read. |

---

## Centralized Evaluation & Concurrency Flow

1. **Pure Read Evaluation (`STABLE`)**: `private.resolve_effective_subscription_status(...)`, `private.has_feature_entitlement(rest_id, feature_key)`, and `private.get_effective_limit_value(rest_id, limit_key)` run safely inside RLS policies without executing side-effect writes.
2. **Lifecycle Reconciliation (`VOLATILE`)**: Mutable RPCs (`get_restaurant_entitlements`, `place_qr_order`, `schedule_subscription_change`, etc.) execute `private.reconcile_subscription_lifecycle(rest_id)` under `FOR UPDATE` row locking to automatically finalize elapsed trials (`expired`), elapsed grace periods (`past_due`), `cancel_at_period_end` (`cancelled`), scheduled downgrades (`downgrade_applied`), and expired add-ons (`expired`).
3. **Serialized Concurrency Resource Locks**: `private.check_and_lock_resource_limit(rest_id, resource, increment, true)` acquires `pg_advisory_xact_lock(hashtext('limit:' || rest_id || ':' || limit_key))` before counting existing records against effective plan + add-on capacity. Applied both inside RPCs (`place_qr_order`, `create_manual_order`, `invite_staff_member`, `create_table_reservation`, `register_restaurant_storage_upload`, `create_restaurant_onboarding`) and `BEFORE INSERT` triggers (`trg_dining_tables_sub_limit`, `trg_menu_items_sub_limit`, `trg_reservations_sub_limit`).
4. **Realtime Synchronization**: `realtimeService.ts` subscribes to `subscriptions`, `restaurant_addons`, `plans`, `plan_features`, and `addons`, prompting `scanzaStore.tsx` to re-fetch `get_restaurant_entitlements(restaurantId)` whenever any plan, entitlement, or subscription changes.
