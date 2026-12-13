# SCANZA Feature Entitlements & Resource Quotas

## Authoritative Feature Keys (`public.subscription_features`)

| Category | Feature Key | Plan Default Baseline (Editable by Platform Admin) | Enforced In |
|---|---|---|---|
| **Ordering & Menu** | `qr_menu` | Starter+ | Guest QR discovery, QR management gate |
| | `qr_ordering` | Starter+ | `place_qr_order` RPC |
| | `menu_management` | Starter+ | `menu_items` insert trigger, `SubscriptionGate` |
| | `menu_customizations` | Growth+ | Customer customization workflows |
| | `menu_scheduling` | Growth+ | Scheduled menu rules |
| **Operations & Displays** | `table_management` | Starter+ | `dining_tables` insert trigger, `regenerate_table_qr` |
| | `manual_orders` | Starter+ | `create_manual_order` RPC |
| | `order_management` | Starter+ | `transition_order_status` RPC, Orders view |
| | `billing_pos` | Starter+ | `settle_order_bill`, `refund_payment_transaction`, POS/Payments views |
| | `kitchen_display` | Growth+ | `transition_order_status` (kitchen role), `toggle_order_item_kitchen_done`, Kitchen View |
| | `waiter_display` | Growth+ | `transition_order_status` (waiter role), `update_service_request_status`, Waiters View |
| | `staff_display` | Growth+ | Staff terminal view |
| | `staff_management` | Growth+ | Staff directory management view |
| | `staff_invitations` | Growth+ | `invite_staff_member`, `accept_staff_invitation` RPCs |
| | `staff_shifts` | Growth+ | `staff_shifts` RLS policy |
| **Analytics & Insights** | `basic_analytics` | Starter+ | `get_restaurant_analytics` RPC (<=7 days), Analytics view |
| | `advanced_analytics` | Pro+ (or Add-on) | `get_restaurant_analytics` RPC (>7 days), Forecasting view |
| | `csv_exports` | Pro+ (or Add-on) | Reports & CSV Exports view |
| **Inventory & Procurement** | `inventory_management` | Growth+ | `adjust_inventory_stock` RPC, `inventory_items` RLS |
| | `suppliers_purchasing` | Pro+ | `receive_purchase_order` RPC, `suppliers`/`purchase_orders`/`purchase_order_items` RLS |
| **Guest CRM & Growth** | `reservations` | Growth+ | `create_table_reservation` RPC, `reservations` RLS & insert trigger |
| | `customer_crm` | Pro+ | `customers` RLS write policy, CRM view |
| | `verified_reviews` | Starter+ | Guest reviews & replies |
| | `loyalty_program` | Pro+ | `award_customer_loyalty_points` RPC, Loyalty view |
| | `marketing_campaigns` | Pro+ | `marketing_campaigns` RLS policy, Marketing view |
| **Platform & Scale** | `custom_branding` | Pro+ (or Storage Add-on) | `register_restaurant_storage_upload` RPC (or `menu_management` fallback for dish photos) |
| | `custom_integrations` | Enterprise | `restaurant_integrations` RLS policy, Integrations view |
| | `multi_outlet` | Enterprise (or Extra Outlet Add-on) | `create_restaurant_onboarding` (2nd+ outlet check) |
| | `custom_domain` | Enterprise (or Domain Add-on) | Branded domain configuration |
| | `priority_support` | Pro+ (or Priority Support Add-on) | Priority SLA routing |

---

## Resource Quotas & Semantics

All limits live in `public.plans.limits` JSONB combined dynamically with active `public.restaurant_addons` (`addons.resource_deltas * quantity`).
- **`null` strictly represents Unlimited.** `0` represents zero allowed.
- **On downgrade or add-on expiration:** existing database records are **preserved** (never deleted); only creating new records at or above effective quota (`current + increment > limit`) is rejected cleanly with `[RESOURCE_LIMIT_REACHED:<limit_key>:<current>:<limit>]`.

| Limit Key | Measured Count | Enforcement Mechanism |
|---|---|---|
| `max_tables` | Rows in `public.dining_tables` for `restaurant_id` | `trg_dining_tables_sub_limit` (`BEFORE INSERT` advisory lock) + `can_add_restaurant_resource` |
| `max_monthly_orders` | Non-cancelled orders in current billing period/month | `place_qr_order` & `create_manual_order` advisory lock |
| `max_staff` | Active `restaurant_members` + unexpired pending `staff_invitations` | `invite_staff_member` advisory lock |
| `max_outlets` | Distinct restaurants owned (`role = 'owner'`, `status = 'active'`) | `create_restaurant_onboarding` advisory lock across owner's existing active subscriptions |
| `max_storage_mb` | Total bytes in `public.restaurant_storage_objects` vs `limit_mb * 1048576` | `register_restaurant_storage_upload` RPC + rollback in `storageService.ts` |
| `max_menu_items` | Rows in `public.menu_items` for `restaurant_id` | `trg_menu_items_sub_limit` (`BEFORE INSERT` advisory lock) |
| `max_reservations` | Pending / confirmed / seated rows in `public.reservations` | `create_table_reservation` RPC + `trg_reservations_sub_limit` |

---

## Structured Error Codes
Backend RPCs and `serviceUtils.ts` standardize denials with clear machine-parseable prefixes:
- `[WORKSPACE_SUSPENDED]` — Platform suspension blocks operations and guest QR ordering.
- `[SUBSCRIPTION_INACTIVE]` / `[SUBSCRIPTION_REQUIRED]` — Expired, cancelled, or unpaid status blocks creations & orders.
- `[FEATURE_NOT_INCLUDED:<feature_key>]` — Plan + add-ons do not include the requested feature.
- `[RESOURCE_LIMIT_REACHED:<limit_key>:<current>:<limit>]` — Concurrency-checked resource quota exhausted.
- `[PLAN_ARCHIVED]` — Plan is inactive or archived and cannot be assigned during new onboarding/plan changes.
