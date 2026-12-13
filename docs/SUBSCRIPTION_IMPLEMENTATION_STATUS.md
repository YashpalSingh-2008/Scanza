# SCANZA Subscription Implementation Status

## Migration Deployment Status
- `202612050001_core_schema.sql` — Applied remotely & tested locally (PGlite)
- `202612050002_rls_and_security.sql` — Applied remotely & tested locally (PGlite)
- `202612050003_rpcs_and_realtime.sql` — Applied remotely & tested locally (PGlite)
- `202612060004_phase2_business_and_payments.sql` — Tested locally in PGlite (pending remote Supabase push)
- `202612060005_phase2_rpcs_storage_and_analytics.sql` — Tested locally in PGlite (pending remote Supabase push)
- `202612060006_subscription_entitlements_addons_schema.sql` — Tested locally in PGlite (pending remote Supabase push)
- `202612060007_subscription_enforcement_and_lifecycle_rpcs.sql` — Tested locally in PGlite (pending remote Supabase push)
- `202612070008_platform_owner_panel_and_security.sql` — Tested locally in PGlite (pending remote Supabase push)

---

## Component & Capability Matrix

| Capability | Status | Key Implementation Files |
|---|---|---|
| **Private Founder Platform Owner Lock (`yashpal4704@gmail.com`), Audit Logs & Announcements** | Implemented & Verified Locally | `202612070008`, `src/platform-admin/PlatformAdminDashboard.tsx`, `src/services/profileService.ts`, `src/services/supportService.ts` |
| **Database Plan Catalog (`starter`, `growth`, `pro`, `enterprise`, custom)** | Implemented & Verified | `202612060006`, `202612060007` (`admin_upsert_plan`, `prevent_referenced_plan_delete`) |
| **30-Key Feature Matrix (`subscription_features`, `plan_features`)** | Implemented & Verified | `202612060006`, `202612060007` (`has_feature_entitlement`, `assert_feature_entitlement`, `admin_set_plan_features`) |
| **Concurrency-Safe Resource Limit Locks (`pg_advisory_xact_lock`)** | Implemented & Verified | `202612060007` (`check_and_lock_resource_limit`, `enforce_subscription_resource_insert_limit`) |
| **RPC & RLS Feature Enforcement** | Implemented & Verified | `202612060007` (`place_qr_order`, `create_manual_order`, `transition_order_status`, `toggle_order_item_kitchen_done`, `update_service_request_status`, `settle_order_bill`, `refund_payment_transaction`, `invite_staff_member`, `accept_staff_invitation`, `adjust_inventory_stock`, `receive_purchase_order`, `create_table_reservation`, `award_customer_loyalty_points`, `get_restaurant_analytics`, `register_restaurant_storage_upload`, RLS on shifts/suppliers/inventory/POs/reservations/CRM/campaigns/integrations) |
| **Configurable Add-ons & Stacking Capacity** | Implemented & Verified | `202612060006`, `202612060007`, `src/services/addonService.ts` |
| **Subscription Lifecycle (Trial, Pending, Active, Grace, Past Due, Cancelled, Expired, Suspended)** | Implemented & Verified | `202612060007` (`reconcile_subscription_lifecycle`, `schedule_subscription_change`, `reactivate_restaurant_subscription`, `cancel_restaurant_subscription`, `admin_manage_restaurant_subscription`) |
| **Razorpay Checkout Review, GST/Tax Support, Amount/Order API Verification, Webhooks & Result Pages (`success`, `processing`, `failed`, `cancelled`, `pending`)** | Implemented (requires remote secrets & deploy to charge in Razorpay test mode) | `supabase/functions/create-subscription-checkout/index.ts`, `verify-razorpay-payment/index.ts`, `razorpay-webhook/index.ts`, `src/res-dash/components/SubscriptionAndSupportViews.tsx`, `src/res-dash/PaymentResultPage.tsx` |
| **Centralized Store & Service Layer + Realtime Refresh** | Implemented & Verified | `src/services/entitlementMath.ts`, `entitlementService.ts`, `plansService.ts`, `subscriptionService.ts`, `addonService.ts`, `paymentService.ts`, `storageService.ts`, `realtimeService.ts`, `src/store/scanzaStore.tsx` |
| **Public Pricing, Onboarding, Billing Dashboard, SubscriptionGate & Private Platform Owner Panel** | Implemented & Verified | `src/components/Pricing.tsx`, `src/auth/OnboardingPage.tsx`, `src/components/SubscriptionGate.tsx`, `src/res-dash/RestaurantDashboard.tsx`, `src/res-dash/components/SubscriptionAndSupportViews.tsx`, `src/platform-admin/PlatformAdminDashboard.tsx` |

---

## Remaining Remote Deployment Prerequisites (Requires User Authorization / Secrets)
1. Push migrations `0004`–`0008` in exact timestamp order to the linked remote Supabase project (`npx supabase db push` — note: confirm `0001`–`0003` are registered via `supabase migration repair --status applied` if previously run in SQL Editor).
2. Sign up / verify email for `yashpal4704@gmail.com` in Supabase Auth so migration `0008` trigger auto-provisions the immutable Founder Platform Owner row in `public.platform_admins`.
3. Deploy Edge Functions (`create-subscription-checkout`, `verify-razorpay-payment`, `razorpay-webhook`, `invite-staff-email`, `validate-qr`) and configure server secrets (`RAZORPAY_KEY_ID` starting with `rzp_test_`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`).
4. Configure Razorpay Dashboard webhook URL pointing to `/functions/v1/razorpay-webhook` (keep `platform_settings.payment_mode = 'test'` until explicit live authorization).
