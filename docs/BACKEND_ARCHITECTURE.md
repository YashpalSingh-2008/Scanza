# SCANZA — Backend Architecture (Phase 1)

## Overview
SCANZA's Phase 1 backend integrates **Supabase** (PostgreSQL 15+, Supabase Auth, Row Level Security, Database RPCs, Realtime, and Deno Edge Functions) into the existing React + TypeScript + Vite SaaS application while preserving the Dusty Coral (`#EF8478`) and Deep Teal (`#006159`) UI.

## Core Modules & Service Layer

| Layer | File | Responsibility |
| --- | --- | --- |
| Supabase Client | [`src/lib/supabase.ts`](../src/lib/supabase.ts) | Validates `VITE_SUPABASE_URL` & `VITE_SUPABASE_PUBLISHABLE_KEY` at startup, rejects any secret key exposure, exports centralized client. |
| Typed Schema | [`src/lib/supabaseTypes.ts`](../src/lib/supabaseTypes.ts) | Strongly typed PostgreSQL `Database` tables and RPC signatures. |
| Auth Service | [`src/services/authService.ts`](../src/services/authService.ts) | Real Supabase Auth (`signUp`, `signInWithPassword`, `signOut`, `resend`, `resetPasswordForEmail`, `updateUser`, `onAuthStateChange`). |
| Profile & Admin Check | [`src/services/profileService.ts`](../src/services/profileService.ts) | Reads/updates `public.profiles` and verifies `public.platform_admins` membership via RLS. |
| Memberships & Staff | [`src/services/membershipService.ts`](../src/services/membershipService.ts) | Multi-restaurant memberships (`owner`, `manager`, `waiter`, `kitchen_staff`) and roster updates. |
| Restaurants & Onboarding | [`src/services/restaurantService.ts`](../src/services/restaurantService.ts) | Atomic `create_restaurant_onboarding` RPC, tenant lookup, settings updates, reviews, and activity logs. |
| Menu Management | [`src/services/menuService.ts`](../src/services/menuService.ts) | PostgreSQL CRUD for `menu_categories` and `menu_items`. |
| Tables & QR Rotation | [`src/services/tableService.ts`](../src/services/tableService.ts) | PostgreSQL CRUD for `dining_tables`, server-side QR credential rotation (`regenerate_table_qr` RPC), and floor waiter status updates (`waiter_update_table_status` RPC). |
| QR Entry & Customer Tracking | [`src/services/qrService.ts`](../src/services/qrService.ts) | Guest QR validation + server session minting (`validate_table_qr`), session-isolated table sync (`get_qr_table_session_state`), and session-bound verified review submission (`submit_verified_order_review`). |
| Orders & Order Lifecycle | [`src/services/orderService.ts`](../src/services/orderService.ts) & [`src/services/orderStatusService.ts`](../src/services/orderStatusService.ts) | Server-calculated `place_qr_order` & `create_manual_order` RPCs (with customization rule enforcement & concurrent idempotency), database-actor `transition_order_status`, KDS line item completion (`toggle_order_item_kitchen_done`). |
| Service Requests | [`src/services/serviceRequestService.ts`](../src/services/serviceRequestService.ts) | Session-bound rate-limited customer requests (`create_service_request`) and verified floor-staff progress updates (`update_service_request_status`). |
| Subscriptions | [`src/services/subscriptionService.ts`](../src/services/subscriptionService.ts) | Plan catalog retrieval, restaurant subscription lookup, and `cancel_restaurant_subscription` RPC. |
| Realtime Sync | [`src/services/realtimeService.ts`](../src/services/realtimeService.ts) | Tenant-filtered `postgres_changes` channel subscriptions with deduplication and reconnect refetch. |
| Edge Function | [`supabase/functions/validate-qr/index.ts`](../supabase/functions/validate-qr/index.ts) | Optional Deno HTTP validation endpoint calling `validate_table_qr` with publishable/anon credentials only. |

## Data Authority Model
- **Live Authenticated Mode (`!session.isDemoSession`)**: PostgreSQL and Supabase Auth are the sole source of truth. Mutations update React state only after Supabase succeeds; failed requests surface errors in `<BackendStatusBanner />` without silent `localStorage` fallback.
- **Offline Local Dev QA Mode (`session.isDemoSession === true`, dev builds only)**: Preserved strictly behind `IS_LOCAL_DEV_PRESETS_ENABLED` (`import.meta.env.DEV`) for offline UI & Playwright regression testing. Production builds (`npm run build`) hide all dev presets and enforce live Supabase authentication.
