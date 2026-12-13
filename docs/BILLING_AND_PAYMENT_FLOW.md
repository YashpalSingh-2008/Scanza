# SCANZA SaaS Billing & Payment Flow

## Separation of Payment Streams
1. **SaaS Platform Billing (Owner -> SCANZA)**: Recorded in `public.subscription_invoices` (`subscription`, `upgrade`, `renewal`, `addon`) and `public.restaurant_addons`, settled strictly via Supabase Edge Functions using Razorpay.
2. **Dining Order Payments (Diner -> Restaurant)**: Recorded in `public.payment_transactions` via `settle_order_bill` / `refund_payment_transaction`. The two ledgers never mix.

---

## End-to-End Razorpay Checkout & Verification Flow

```
Restaurant Owner (Billing UI)
  │
  ▼ POST /functions/v1/create-subscription-checkout
  │ { restaurantId, planSlug?, billingCycle, invoiceType, addonSlug?, quantity? }
  ├─ Verifies JWT user is active 'owner' of restaurantId
  ├─ Rejects suspended workspaces
  ├─ Fetches authoritative price from public.plans or public.addons (never trusts client price)
  ├─ Computes server-side unused-cycle proration credit on mid-cycle upgrades
  ├─ Calls Razorpay Orders API (/v1/orders) in INR paise
  └─ Inserts pending row in public.subscription_invoices (status: 'created')
  │
  ▼ Razorpay Checkout Modal (Key ID + Order ID only)
  │
  ▼ POST /functions/v1/verify-razorpay-payment
  │ { restaurantId, razorpayOrderId, razorpayPaymentId, razorpaySignature }
  ├─ Re-checks owner JWT + matching invoice row
  ├─ Verifies constant-time HMAC-SHA256(razorpayOrderId + "|" + razorpayPaymentId, RAZORPAY_KEY_SECRET)
  ├─ Updates subscription_invoices -> 'paid'
  ├─ If invoice_type = 'addon' -> inserts active row in restaurant_addons + logs 'addon_activated'
  └─ Else -> upserts public.subscriptions -> 'active' (clears grace/scheduled downgrade) + logs 'activated'/'upgraded'/'renewed'
```

## Asynchronous Webhook Reconciliation (`razorpay-webhook`)
- Verifies `X-Razorpay-Signature` HMAC-SHA256 against `RAZORPAY_WEBHOOK_SECRET`.
- Deduplicates replays via `UNIQUE(event_id)` in `public.payment_webhook_events`.
- **`payment.captured` / `order.paid`**: Guarantees subscription or add-on activation even if the browser closed right after payment capture.
- **`payment.failed`**: Marks invoice `failed`; checks plan `grace_period_days` / subscription `grace_days_override` and transitions subscription into `grace_period` (with `grace_period_ends_at`) when grace > 0, or `past_due` immediately when grace = 0.
- **`refund.created` / `payment.refunded`**: Marks invoice `refunded` and cancels any add-on tied to that `provider_order_id`.

---

## Subscription Lifecycle State Machine
- **`trialing` (`trial`)**: Active evaluation period (`trial_end`). When elapsed -> automatically reconciles to `expired`.
- **`pending_payment`**: Created during onboarding on plans where `trial_enabled = false`. Creation/ordering remains blocked until first Razorpay verification.
- **`active`**: Paid billing window. Upgrades take effect immediately upon verified checkout. Downgrades & `cancel_at_period_end` schedule transitions cleanly at `current_period_end` via `schedule_subscription_change`.
- **`grace_period`**: Retains operational access briefly during payment retry window (`grace_period_ends_at`), displaying prominent warning banners. Transitions to `past_due` once elapsed.
- **`past_due` / `expired` / `cancelled`**: Read-only billing/account/support access preserved; QR ordering, manual order creation, table/menu creation, and staff invitations lock cleanly. Cancelled subscriptions with remaining paid period can restore renewal via `reactivate_restaurant_subscription`.
- **`suspended`**: Platform Admin workspace lock blocking all tenant operations and guest QR ordering.

---

## Required Secrets Policy
- **Frontend (`VITE_*`)**: Never place Razorpay secrets or service-role keys in Vite env vars (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` only).
- **Edge Functions (`supabase secrets set`)**: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`.
- If `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` are unset, checkout fails cleanly with HTTP `503 PAYMENT_GATEWAY_UNCONFIGURED` and never fabricates payment success.
