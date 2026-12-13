# SCANZA Phase 2 Backend, Payments & Storage Setup Guide

This guide covers everything added after Phase 1 (`0001`–`0003`) so you can apply the new database migrations, deploy the Edge Functions, and verify Razorpay sandbox checkout.

---

## 1. Apply Pending SQL Migrations (`0004`–`0008`) Safely

Migrations `202612050001`–`202612050003` were previously executed manually in SQL Editor. Before running `supabase db push` via CLI, inspect remote migration history and mark `0001`–`0003` as applied if missing:

```bash
supabase migration list
# Only if 0001-0003 were already run manually in SQL Editor:
# supabase migration repair --status applied 202612050001 202612050002 202612050003
supabase db push
```

Or run the remaining forward-only files **in exact numeric order** in Supabase SQL Editor:

1. `supabase/migrations/202612060004_phase2_business_and_payments.sql`
   - Adds 16 RLS-enforced tables (`payment_transactions`, `subscription_invoices`, `payment_webhook_events`, staff invitations/shifts, suppliers, inventory, reservations, CRM, campaigns, integrations, support tickets).
2. `supabase/migrations/202612060005_phase2_rpcs_storage_and_analytics.sql`
   - Adds trusted `SECURITY DEFINER` RPCs for billing, staff invitations, inventory, reservations, moderation, analytics, and `scanza-media` / `scanza-private` storage buckets.
3. `supabase/migrations/202612060006_subscription_entitlements_addons_schema.sql`
   - Adds dynamic plan catalog, 30-key feature matrix, add-ons, lifecycle events, and usage snapshots.
4. `supabase/migrations/202612060007_subscription_enforcement_and_lifecycle_rpcs.sql`
   - Adds `pg_advisory_xact_lock` resource quotas, server-side entitlement checks, lifecycle RPCs (`schedule_subscription_change`, `reactivate_restaurant_subscription`, `admin_manage_restaurant_subscription`).
5. `supabase/migrations/202612070008_platform_owner_panel_and_security.sql`
   - Locks Founder Platform Owner (`yashpal4704@gmail.com`) upon email verification, adds `platform_admin_audit_logs`, `platform_announcements`, `billing_gst_percentage` / `payment_mode`, and `admin_get_platform_overview()` RPC.

---

## 2. Configure Supabase Edge Function Secrets & Deploy

Set these secrets on your Supabase project (never commit them):

```bash
supabase secrets set RAZORPAY_KEY_ID="rzp_test_xxxxxxxxxxxxx"
supabase secrets set RAZORPAY_KEY_SECRET="your_razorpay_test_secret"
supabase secrets set RAZORPAY_WEBHOOK_SECRET="your_razorpay_webhook_secret"
```

Note: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are automatically injected into Supabase Edge Functions, or can be verified in Project Settings -> Edge Functions.

Deploy all Phase 2 Edge Functions:

```bash
supabase functions deploy create-subscription-checkout --no-verify-jwt=false
supabase functions deploy verify-razorpay-payment --no-verify-jwt=false
supabase functions deploy razorpay-webhook --no-verify-jwt=true
supabase functions deploy invite-staff-email --no-verify-jwt=false
```

> Why `--no-verify-jwt=true` on `razorpay-webhook`? Razorpay's webhook server calls the URL directly without a Supabase user JWT, and authenticates using HMAC-SHA256 in the `X-Razorpay-Signature` header.

---

## 3. Configure Razorpay Webhook (Test / Sandbox Mode)

1. Log in to **Razorpay Dashboard -> Account & Settings -> Webhooks** (Test Mode).
2. Add Webhook URL:
   `https://<your-project-ref>.supabase.co/functions/v1/razorpay-webhook`
3. Set the exact **Secret** matching `RAZORPAY_WEBHOOK_SECRET`.
4. Enable these events:
   - `payment.captured`
   - `order.paid`
   - `payment.failed`
   - `refund.created`

---

## 4. Sandbox Verification Checklist

1. **Razorpay Test Checkout**: Sign in as a restaurant owner, open Dashboard -> **Subscription & Billing**, pick a plan & cycle, and click **Pay with Razorpay**.
   - Without `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`, the backend cleanly returns HTTP `503` (`PAYMENT_GATEWAY_UNCONFIGURED`) and NEVER fakes paid activation.
   - With Razorpay Test Keys set, Razorpay Checkout opens in test mode (`https://checkout.razorpay.com/v1/checkout.js`). Completing UPI/Card test payment sends `{ razorpayOrderId, razorpayPaymentId, razorpaySignature }` to `verify-razorpay-payment`, which validates HMAC-SHA256 server-side before marking `subscription_invoices.status = 'paid'` and `subscriptions.status = 'active'`.
2. **Webhook Replay Protection**: Re-sending the same `X-Razorpay-Event-Id` payload returns `{ ok: true, duplicate: true }` without mutating state twice.
3. **Storage Uploads**: Upload a restaurant logo or menu item dish photo from Menu/Settings; verify the object uploads under `<restaurant_id>/...` in `scanza-media` and cross-tenant upload to another restaurant's folder fails RLS.
4. **Staff Invitations**: Invite a waiter/manager email from Staff Roster; sign in with that invited email and accept the pending invite banner on `/onboarding` or `/account`.
