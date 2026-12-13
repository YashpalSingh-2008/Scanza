# SCANZA — Database Schema (PostgreSQL / Supabase)

Defined in version-controlled SQL migrations:
1. [`supabase/migrations/202612050001_core_schema.sql`](../supabase/migrations/202612050001_core_schema.sql)
2. [`supabase/migrations/202612050002_rls_and_security.sql`](../supabase/migrations/202612050002_rls_and_security.sql)
3. [`supabase/migrations/202612050003_rpcs_and_realtime.sql`](../supabase/migrations/202612050003_rpcs_and_realtime.sql)

## Core Tables & Relationships

- **`profiles`** (`id uuid PK -> auth.users.id`): Auto-created on signup via `handle_new_user()` trigger. Stores `full_name`, `email`, `phone`, `avatar_url`.
- **`platform_admins`** (`user_id uuid PK -> auth.users.id`): Explicitly provisioned SaaS operator directory. Never populated from client code.
- **`platform_settings`** (`id integer PK = 1`): Singleton SaaS configuration (`default_trial_days`, `allow_new_signups`, `require_active_subscription_for_qr`).
- **`restaurants`** (`id uuid PK`, `slug UNIQUE`, `owner_id -> auth.users.id`): Multi-tenant restaurant root entity (`status`: `open | paused | closed`).
- **`restaurant_members`** (`id uuid PK`, `restaurant_id -> restaurants.id`, `user_id -> auth.users.id`, `UNIQUE(restaurant_id, user_id)`): Multi-restaurant staff & owner roles (`owner`, `manager`, `waiter`, `kitchen_staff`).
- **`plans`** (`id uuid PK`, `slug UNIQUE`): Seeded `starter`, `growth`, `enterprise` plans with `monthly_price`, `yearly_price`, `features` JSONB, `limits` JSONB.
- **`subscriptions`** (`id uuid PK`, `restaurant_id UNIQUE -> restaurants.id`, `plan_id -> plans.id`): Statuses `trialing | active | past_due | cancelled | expired`.
- **`menu_categories`** (`id uuid PK`, `restaurant_id -> restaurants.id`, `UNIQUE(id, restaurant_id)`): Ordered menu sections.
- **`menu_items`** (`id uuid PK`, `restaurant_id`, `category_id`, composite FK `(category_id, restaurant_id) -> menu_categories(id, restaurant_id)`): Menu dishes with `price > 0`, dietary flags, `preparation_time`, `customizations` JSONB, and `availability_schedule` JSONB.
- **`dining_tables`** (`id uuid PK`, `restaurant_id`, `UNIQUE(restaurant_id, table_number)`, `UNIQUE(id, restaurant_id)`): Dining tables with cryptographic random `qr_token`, `qr_token_version`, `qr_active`, and operational `status`.
- **`qr_guest_sessions`** (`id uuid PK`, `restaurant_id`, `table_id`, composite FK `(table_id, restaurant_id) -> dining_tables(id, restaurant_id)`, `session_token UNIQUE`, `qr_token_version`, `expires_at`): Server-minted unguessable 192-bit guest dining session tokens invalidated automatically on QR rotation or expiration.
- **`orders`** (`id uuid PK`, `restaurant_id`, `table_id -> dining_tables.id`, `UNIQUE(restaurant_id, order_number)`, `UNIQUE(id, restaurant_id)`, partial `UNIQUE(restaurant_id, client_request_id)`): Order headers with lifecycle `pending | accepted | preparing | ready | served | completed | cancelled` and session ownership `qr_session_id`.
- **`order_items`** (`id uuid PK`, `order_id`, `restaurant_id`, composite FK `(order_id, restaurant_id) -> orders(id, restaurant_id)`, `menu_item_id -> menu_items.id`): Authoritative snapshot line items (`base_price`, `unit_price`, `item_total`, `customization_data`, `kitchen_done`).
- **`order_status_events`** (`id uuid PK`, `restaurant_id`, `order_id`, composite FK `(order_id, restaurant_id) -> orders(id, restaurant_id)`, `changed_by -> auth.users.id`): Immutable status transition audit log.
- **`service_requests`** (`id uuid PK`, `restaurant_id`, `table_id`, `qr_session_id`, `request_type`: `call_waiter | request_bill | water | assistance | other`, `label` <= 80 chars, `message` <= 300 chars, `status`: `pending | accepted | in_progress | completed`).
- **`reviews`** (`id uuid PK`, `restaurant_id`, `order_id NOT NULL UNIQUE -> orders.id`, verified scores `1..5`): Verified guest reviews locked until matching table/session order reaches `served` or `completed`.
- **`activity_logs`** (`id uuid PK`, `restaurant_id`): Audit stream of restaurant & operational actions.

## Key Indexes
- Tenant/foreign-key & session indexes: `idx_restaurants_owner_id`, `idx_restaurant_members_user_id`, `idx_restaurant_members_rest_role`, `idx_subscriptions_rest_status`, `idx_menu_categories_rest_order`, `idx_menu_items_rest_cat_order`, `idx_dining_tables_rest_status`, `idx_dining_tables_qr_lookup`, `idx_qr_guest_sessions_lookup`, `idx_orders_rest_status_created`, `idx_orders_table_session`, `idx_order_items_order_id`, `idx_order_status_events_order_id`, `idx_service_requests_rest_status`, `idx_service_requests_session`, `idx_reviews_rest_created`, `idx_activity_logs_rest_created`.
