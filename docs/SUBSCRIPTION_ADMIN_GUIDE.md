# SCANZA Private Platform Owner Panel Guide

The verified Founder & Platform Owner (`yashpal4704@gmail.com`) manages SCANZA's SaaS platform overview, restaurants, subscription plans, feature matrix, resource limits, add-on catalog, announcements, payment webhooks, and platform settings directly inside the private **Platform Owner Panel** (`/platform-admin`). Public pages never link or expose `/platform-admin`, and non-owner users receive a server-enforced Access Denied response.

## 0. Founder Provisioning & Security (`202612070008_platform_owner_panel_and_security.sql`)
- Only an account in `auth.users` with verified email (`email_confirmed_at IS NOT NULL`) matching `yashpal4704@gmail.com` is automatically provisioned into `public.platform_admins` as `is_founder_owner = true`.
- Database trigger `private.protect_platform_founder_admin` prevents demoting, deactivating, or removing the founder owner row, and client tables revoke `INSERT`/`UPDATE`/`DELETE` from `anon` and `authenticated`.
- Sensitive Platform Owner actions record immutable entries in `public.platform_admin_audit_logs`.

---

## 1. Managing Plans & Pricing (`Plans & Pricing` Tab)
Each plan card connects directly to `public.admin_upsert_plan`:
- **Plan Metadata**: Edit Display Name, Tagline, Monthly Price (INR), Annual Price (INR), Display Order, Popular Badge, Public Pricing Visibility (`isPublic`), Trial Toggle & Duration (`trialEnabled`, `trialDays`), and Grace Period Days (`gracePeriodDays`).
- **Resource Quotas**:
  - Set numeric quotas for `Max Tables`, `Monthly Orders`, `Max Staff`, `Max Outlets`, and `Storage (MB)` (`max_menu_items` and `max_reservations` are also stored in `limits` JSONB).
  - Leave a limit field **blank** to configure **Unlimited (`null`)**.
- **Creating Custom Plans**: Click **Create New Plan**, specify a unique lowercase slug (e.g. `cloud-kitchen`), prices, and limits.
- **Safe Plan Archival**: Clicking **Archive** sets `is_active = false`, `is_public = false`, and `archived_at = now()`. Existing subscribers stay on their assigned plan safely without broken access, while new signups/plan switches cannot choose archived plans. Deleting plans referenced by subscriptions or invoices is blocked at the database level (`trg_prevent_referenced_plan_delete`).

---

## 2. Configuring the Feature Entitlement Matrix
Inside **Plans & Pricing -> Feature Entitlement Matrix**:
1. Select the plan tier from the dropdown (`Starter`, `Growth`, `Pro`, `Enterprise`, or custom plan).
2. Toggle any of the 30 platform capabilities on or off.
3. Each toggle calls `public.admin_set_plan_features(p_plan_id, p_feature_map)`, immediately enforcing access across PostgreSQL RPCs, RLS policies, public pricing comparison columns, and Realtime-connected Restaurant Dashboards.

---

## 3. Managing Add-ons (`Plans & Pricing` -> Add-ons)
- Click **Create Add-on** to configure extra capacity (`+Staff Seats`, `+Tables`, `+Outlets`, `+Storage`) or feature unlocks via `public.admin_upsert_addon`.
- Eligible restaurants see active public add-ons in both the Public Pricing page (`/pricing`) and their internal **Subscription, Quotas & Billing** view.

---

## 4. Managing Tenant Subscriptions (`Subscriptions` Tab)
Inside **Subscriptions, Entitlements & Invoices**:
- **Search & Status Filter**: Filter tenants by `trial`, `active`, `grace_period`, `past_due`, `expired`, `cancelled`, `suspended`, or `pending_payment`.
- **Switch Plan**: Reassign a restaurant immediately via `admin_manage_restaurant_subscription('change_plan')`.
- **Override Lifecycle Status**: Transition status directly (`admin_update_subscription`).
- **+14d Trial**: Extends `trial_end` and `current_period_end` cleanly and reactivates trial access.
- **Grant +Add-on**: Assigns add-on capacity directly to a tenant (`assign_addon`) and records `addon_activated` in `subscription_events`.
- **Suspend / Restore Tenant**: Use the **Restaurants** tab or subscription suspension state to lock abusive/unpaid tenants (`platform_suspended = true`) and restore access cleanly when resolved.
