# SCANZA — Restaurant Operating System

Multi-tenant SaaS Restaurant Operating System built with **React + TypeScript + Vite**, **Supabase** (PostgreSQL 15+, Auth, RLS, RPCs, Realtime, Storage, Deno Edge Functions), and **Razorpay** billing integration.

## Key Capabilities
- **Public Marketing & Pricing Site**: Interactive 3D workflow showcase, platform capabilities, solutions, live plan comparison, and FAQ.
- **Multi-Tenant Restaurant OS (`/res/:slug/res-dash`)**: Command center, live operations, analytics, orders, KDS, floor & table management, QR management, reservations, staff & shifts, inventory & purchase orders, CRM & loyalty, billing, and support.
- **Dedicated Role Consoles**: Kitchen Display System (`/res/:slug/kds`), Waiter Floor Display (`/res/:slug/waiter`), Staff Operations (`/res/:slug/staff`).
- **Guest QR Table Ordering (`/res/:slug/menu/:table?tkn=...`)**: Server-validated QR sessions, customization rules, server-calculated order totals, live status tracking, service requests, and verified guest reviews.
- **Private Founder Control Plane (`/platform-admin`)**: Strictly isolated to verified founder account (`yashpal4704@gmail.com`) via PostgreSQL RLS and triggers.
- **Subscription & Entitlements Engine**: Configurable plans, 30-key feature matrix, resource quotas (`pg_advisory_xact_lock`), add-ons, lifecycle state machine, and Razorpay Test Mode checkout + webhook reconciliation.

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables by copying `.env.example` to `.env.local`:
   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-or-anon-key
   VITE_ENABLE_LOCAL_DEV_PRESETS=false
   ```
   Never expose `service_role` keys, Razorpay secrets, or webhook secrets in any `VITE_*` variable or commit `.env.local` to Git.
3. Start development server:
   ```bash
   npm run dev
   ```

## Validation & Test Commands
- TypeScript check: `npx tsc --noEmit`
- ESLint: `npm run lint`
- Production build: `npm run build`
- Local PostgreSQL security, RLS, concurrency & entitlement tests (`@electric-sql/pglite`): `npm run test:db`
- Playwright E2E suite: `npm run test:e2e`

## Documentation Index
- [Supabase Setup & Deployment](docs/SUPABASE_SETUP.md)
- [Backend Architecture](docs/BACKEND_ARCHITECTURE.md)
- [Backend Implementation Status](docs/BACKEND_IMPLEMENTATION_STATUS.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
- [Security & RLS](docs/SECURITY_AND_RLS.md)
- [Subscription Architecture](docs/SUBSCRIPTION_ARCHITECTURE.md)
- [Subscription Entitlements](docs/SUBSCRIPTION_ENTITLEMENTS.md)
- [Subscription Admin Guide](docs/SUBSCRIPTION_ADMIN_GUIDE.md)
- [Billing & Payment Flow](docs/BILLING_AND_PAYMENT_FLOW.md)
- [Phase 2 Backend, Payments & Storage Setup](docs/PAYMENT_AND_PHASE2_SETUP.md)
