# SCANZA — Supabase, Migrations, Edge Functions & Production Deployment Guide

> **Migration Safety Note:** Migrations `202612050001`–`202612050003` were previously executed manually in the Supabase SQL Editor. Always inspect remote migration history (`npx supabase migration list`) before pushing `0004`–`0008`, and never run destructive resets against live data.

---

## 1. Environment Variables

Copy [`.env.example`](../.env.example) to `.env.local` (`.env.local` is ignored by `.gitignore` via `*.local`):

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-or-anon-key
VITE_ENABLE_LOCAL_DEV_PRESETS=false
```

### Secret Hygiene Rules
- **NEVER** put `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_SECRET_KEY`, `RAZORPAY_KEY_SECRET`, or `RAZORPAY_WEBHOOK_SECRET` in `.env.local` or any `VITE_*` variable.
- Keep `VITE_ENABLE_LOCAL_DEV_PRESETS=false` (or unset) in production builds.

---

## 2. Database Migration Deployment (`0001`–`0008`)

### Local Migration Files
1. [`supabase/migrations/202612050001_core_schema.sql`](../supabase/migrations/202612050001_core_schema.sql) — Core tables, multi-tenant FKs, indexes
2. [`supabase/migrations/202612050002_rls_and_security.sql`](../supabase/migrations/202612050002_rls_and_security.sql) — `FORCE ROW LEVEL SECURITY`, `private.*` helpers, privilege escalation guards
3. [`supabase/migrations/202612050003_rpcs_and_realtime.sql`](../supabase/migrations/202612050003_rpcs_and_realtime.sql) — QR validation, order placement/lifecycle RPCs, Realtime publication
4. [`supabase/migrations/202612060004_phase2_business_and_payments.sql`](../supabase/migrations/202612060004_phase2_business_and_payments.sql) — Payments, invoices, webhooks, staff invites, inventory, CRM, support
5. [`supabase/migrations/202612060005_phase2_rpcs_storage_and_analytics.sql`](../supabase/migrations/202612060005_phase2_rpcs_storage_and_analytics.sql) — Business RPCs, storage buckets (`scanza-media`, `scanza-private`), analytics
6. [`supabase/migrations/202612060006_subscription_entitlements_addons_schema.sql`](../supabase/migrations/202612060006_subscription_entitlements_addons_schema.sql) — Configurable plans, 30-key feature matrix, add-ons, usage snapshots
7. [`supabase/migrations/202612060007_subscription_enforcement_and_lifecycle_rpcs.sql`](../supabase/migrations/202612060007_subscription_enforcement_and_lifecycle_rpcs.sql) — `pg_advisory_xact_lock` quotas, feature checks, lifecycle RPCs
8. [`supabase/migrations/202612070008_platform_owner_panel_and_security.sql`](../supabase/migrations/202612070008_platform_owner_panel_and_security.sql) — Immutable Founder lock (`yashpal4704@gmail.com`), audit logs, announcements, GST/payment mode settings

### Safe Remote Deployment Procedure
If `0001`–`0003` were previously applied via SQL Editor:
```bash
npx supabase login
npx supabase link --project-ref <YOUR_PROJECT_REF>
npx supabase migration list
# Only if 0001-0003 are missing from supabase_migrations.schema_migrations:
npx supabase migration repair --status applied 202612050001 202612050002 202612050003
npx supabase db push
```
Alternatively, execute `0004`–`0008` in exact timestamp order inside the Supabase **SQL Editor**.

---

## 3. Supabase Auth & Founder Account Provisioning

In Supabase Dashboard → **Authentication → URL Configuration**:
- Set **Site URL** to your deployed domain (or `http://localhost:5173` locally).
- Add **Redirect URLs**:
  - `http://localhost:5173/verify-email`
  - `http://localhost:5173/reset-password`
  - `https://<your-domain>/verify-email`
  - `https://<your-domain>/reset-password`
- Enable **Confirm Email** and configure **Custom SMTP** for reliable production delivery.

### Founder Account Provisioning (`yashpal4704@gmail.com`)
Migration `202612070008_platform_owner_panel_and_security.sql` installs trigger `on_auth_user_provision_founder_admin` on `auth.users`:
1. Sign up with `yashpal4704@gmail.com` and verify the email link.
2. PostgreSQL automatically inserts/locks the immutable `is_founder_owner = true` row in `public.platform_admins`.
3. Signing in redirects automatically to `/platform-admin`. Ordinary users cannot view admin navigation or promote themselves.

---

## 4. Edge Function Secrets & Deployment (Razorpay Test Mode)

Configure server secrets (use **Test Mode** keys `rzp_test_...` only):
```bash
npx supabase secrets set RAZORPAY_KEY_ID="rzp_test_xxxxxxxxxxxxx"
npx supabase secrets set RAZORPAY_KEY_SECRET="your_razorpay_test_secret"
npx supabase secrets set RAZORPAY_WEBHOOK_SECRET="your_razorpay_webhook_secret"
```

Deploy all Edge Functions:
```bash
npx supabase functions deploy create-subscription-checkout --no-verify-jwt=false
npx supabase functions deploy verify-razorpay-payment --no-verify-jwt=false
npx supabase functions deploy razorpay-webhook --no-verify-jwt=true
npx supabase functions deploy invite-staff-email --no-verify-jwt=false
npx supabase functions deploy validate-qr --no-verify-jwt=true
```

In Razorpay Dashboard (**Test Mode → Webhooks**), point webhook delivery to:
`https://<your-project-ref>.supabase.co/functions/v1/razorpay-webhook`
for events `payment.captured`, `payment.authorized`, `order.paid`, `payment.failed`, and `refund.created`.

---

## 5. Production Deployment & Smoke Tests

1. Build and verify locally:
   ```bash
   npx tsc --noEmit
   npm run lint
   npm run test:db
   npm run build
   ```
2. Deploy `dist/` to your static host (Vercel/Netlify/Cloudflare Pages) with SPA fallback rewrite (`/* -> /index.html`) and only `VITE_SUPABASE_URL` + `VITE_SUPABASE_PUBLISHABLE_KEY` configured.
3. Run post-deploy smoke checks:
   - Homepage (`/`) renders with zero console/page errors on desktop and mobile.
   - `/platform-admin` redirects unauthenticated requests to `/login` and rejects non-founder users.
   - Signup → Email Verification → Onboarding creates restaurant + subscription cleanly.
   - Owner edits menu/tables, generates QR, places guest QR order, advances ticket in KDS & Waiter Display.
   - Billing checkout creates Razorpay test order, verifies capture status server-side, and updates invoice history.
