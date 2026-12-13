// Supabase Edge Function: razorpay-webhook
// Verifies X-Razorpay-Signature via HMAC-SHA256, guarantees event idempotency via
// public.payment_webhook_events(event_id UNIQUE), and reconciles subscription & add-on state.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function computeHmacSha256Hex(secret: string, payload: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET');

  if (!supabaseUrl || !serviceRoleKey || !webhookSecret) {
    return new Response(
      JSON.stringify({ error: 'Razorpay webhook secrets are not configured.' }),
      { status: 503, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const signature = (req.headers.get('X-Razorpay-Signature') || req.headers.get('x-razorpay-signature') || '')
    .trim()
    .toLowerCase();

  if (!signature) {
    return new Response(JSON.stringify({ error: 'Missing X-Razorpay-Signature header' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const rawBody = await req.text();
  const expectedSig = await computeHmacSha256Hex(webhookSecret, rawBody);
  if (!constantTimeEqualHex(expectedSig, signature)) {
    return new Response(JSON.stringify({ error: 'Invalid webhook signature' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const payload = JSON.parse(rawBody) as {
    event?: string;
    created_at?: number;
    payload?: {
      payment?: {
        entity?: {
          id?: string;
          order_id?: string;
          amount?: number;
          currency?: string;
          error_description?: string;
        };
      };
      order?: { entity?: { id?: string; amount?: number; currency?: string } };
      refund?: { entity?: { payment_id?: string } };
    };
  };

  const eventType = String(payload.event || 'unknown');
  const paymentEntity = payload.payload?.payment?.entity;
  const orderEntity = payload.payload?.order?.entity;
  const orderId = paymentEntity?.order_id || orderEntity?.id || '';
  const paymentId = paymentEntity?.id || payload.payload?.refund?.entity?.payment_id || '';
  const headerEventId = req.headers.get('X-Razorpay-Event-Id') || req.headers.get('x-razorpay-event-id');
  const eventId =
    headerEventId ||
    `${eventType}:${orderId || paymentId || 'unknown'}:${payload.created_at || 0}`;

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Deduplicate replays safely using unique index on event_id
  const { error: dedupErr } = await adminClient.from('payment_webhook_events').insert({
    provider: 'razorpay',
    event_id: eventId,
    event_type: eventType,
    signature_verified: true,
    payload,
  });

  if (dedupErr) {
    if (dedupErr.code === '23505') {
      return new Response(JSON.stringify({ ok: true, duplicate: true, eventId }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ error: dedupErr.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (orderId || paymentId) {
    let invoice = null;
    if (orderId) {
      const { data } = await adminClient
        .from('subscription_invoices')
        .select('*')
        .eq('provider_order_id', orderId)
        .maybeSingle();
      invoice = data;
    }
    if (!invoice && paymentId) {
      const { data } = await adminClient
        .from('subscription_invoices')
        .select('*')
        .eq('provider_payment_id', paymentId)
        .maybeSingle();
      invoice = data;
    }

    if (invoice) {
      const { data: currentSub } = await adminClient
        .from('subscriptions')
        .select('id, status, plan_id, grace_days_override, current_period_end')
        .eq('restaurant_id', invoice.restaurant_id)
        .maybeSingle();

      if (eventType === 'payment.authorized') {
        if (invoice.status === 'created' && paymentId) {
          await adminClient
            .from('subscription_invoices')
            .update({
              provider_payment_id: invoice.provider_payment_id || paymentId,
            })
            .eq('id', invoice.id);
        }
      } else if (eventType === 'payment.captured' || eventType === 'order.paid') {
        const expectedPaise = Math.round(Number(invoice.amount_inr || 0) * 100);
        const expectedCurrency = String(invoice.currency || 'INR').toUpperCase();
        const eventPaise = paymentEntity?.amount ?? orderEntity?.amount;
        const eventCurrency = String(paymentEntity?.currency || orderEntity?.currency || expectedCurrency).toUpperCase();

        if (
          (eventPaise !== undefined && Math.round(Number(eventPaise)) !== expectedPaise) ||
          eventCurrency !== expectedCurrency
        ) {
          if (invoice.status !== 'paid') {
            await adminClient
              .from('subscription_invoices')
              .update({
                status: 'failed',
                failure_reason: `Webhook amount/currency mismatch (got ${eventPaise} ${eventCurrency}, expected ${expectedPaise} ${expectedCurrency})`,
              })
              .eq('id', invoice.id);
          }
          return new Response(
            JSON.stringify({ ok: false, error: 'Amount or currency mismatch', eventId }),
            { status: 400, headers: { 'Content-Type': 'application/json' } }
          );
        }

        if (invoice.status === 'paid') {
          return new Response(
            JSON.stringify({ ok: true, alreadyPaid: true, eventId, eventType }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        const now = new Date();
        const periodDays = invoice.billing_cycle === 'annual' ? 365 : 30;
        const periodEnd = new Date(now.getTime() + periodDays * 24 * 60 * 60 * 1000);

        await adminClient
          .from('subscription_invoices')
          .update({
            status: 'paid',
            provider_payment_id: paymentId || invoice.provider_payment_id,
            provider_signature_verified: true,
            paid_at: invoice.paid_at || now.toISOString(),
            failure_reason: '',
          })
          .eq('id', invoice.id);

        if (invoice.invoice_type === 'addon' && invoice.addon_id) {
          const meta = (invoice.metadata || {}) as Record<string, unknown>;
          const qty = Math.max(1, Number(meta.quantity || 1));
          const unitInr = Number(meta.unitPriceInr || invoice.amount_inr);
          const addonCycle = meta.addonCycle === 'one_time' ? 'one_time' : invoice.billing_cycle;
          const addonEnd = addonCycle === 'one_time' ? null : periodEnd.toISOString();

          await adminClient.from('restaurant_addons').upsert(
            {
              restaurant_id: invoice.restaurant_id,
              subscription_id: currentSub?.id ?? invoice.subscription_id ?? null,
              addon_id: invoice.addon_id,
              quantity: qty,
              status: 'active',
              billing_cycle: addonCycle,
              unit_price_inr: unitInr,
              provider_order_id: invoice.provider_order_id || orderId,
              provider_payment_id: paymentId || null,
              started_at: now.toISOString(),
              current_period_end: addonEnd,
            },
            { onConflict: 'provider_order_id', ignoreDuplicates: true }
          );

          await adminClient.from('subscription_events').insert({
            restaurant_id: invoice.restaurant_id,
            subscription_id: currentSub?.id ?? null,
            event_type: 'addon_activated',
            from_status: currentSub?.status || null,
            to_status: currentSub?.status || null,
            details: { webhookEventId: eventId, addonSlug: meta.addonSlug, paymentId },
          });
        } else {
          let nextPeriodEnd = periodEnd;
          if (
            invoice.invoice_type === 'renewal' &&
            currentSub?.status === 'active' &&
            currentSub.current_period_end
          ) {
            const existingEnd = new Date(currentSub.current_period_end);
            if (existingEnd.getTime() > now.getTime()) {
              nextPeriodEnd = new Date(existingEnd.getTime() + periodDays * 24 * 60 * 60 * 1000);
            }
          }

          await adminClient.from('subscriptions').upsert(
            {
              restaurant_id: invoice.restaurant_id,
              plan_id: invoice.plan_id,
              status: 'active',
              billing_cycle: invoice.billing_cycle,
              current_period_start: now.toISOString(),
              current_period_end: nextPeriodEnd.toISOString(),
              cancelled_at: null,
              cancel_at_period_end: false,
              grace_period_ends_at: null,
              scheduled_plan_id: null,
              scheduled_billing_cycle: null,
              scheduled_change_at: null,
              auto_renew: true,
              payment_note: `Paid via Razorpay Webhook (${paymentId || orderId})`,
            },
            { onConflict: 'restaurant_id' }
          );

          await adminClient.from('subscription_events').insert({
            restaurant_id: invoice.restaurant_id,
            subscription_id: currentSub?.id ?? null,
            event_type:
              invoice.invoice_type === 'upgrade'
                ? 'upgraded'
                : invoice.invoice_type === 'renewal'
                  ? 'renewed'
                  : 'activated',
            from_status: currentSub?.status || null,
            to_status: 'active',
            to_plan_slug: invoice.plan_slug,
            details: { webhookEventId: eventId, paymentId, orderId },
          });
        }
      } else if (eventType === 'payment.failed') {
        if (invoice.status === 'paid') {
          return new Response(
            JSON.stringify({ ok: true, ignoredLateFailureOnPaidInvoice: true, eventId }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        await adminClient
          .from('subscription_invoices')
          .update({
            status: 'failed',
            failure_reason: paymentEntity?.error_description || 'Razorpay payment failed',
          })
          .eq('id', invoice.id);

        if (invoice.invoice_type !== 'addon' && currentSub) {
          const { data: planRow } = await adminClient
            .from('plans')
            .select('grace_period_days')
            .eq('id', currentSub.plan_id)
            .maybeSingle();

          const graceDays = Math.max(
            0,
            Number(currentSub.grace_days_override ?? planRow?.grace_period_days ?? 0)
          );
          const nextStatus = graceDays > 0 ? 'grace_period' : 'past_due';
          const graceEnd =
            graceDays > 0 ? new Date(Date.now() + graceDays * 24 * 60 * 60 * 1000).toISOString() : null;

          await adminClient
            .from('subscriptions')
            .update({
              status: nextStatus,
              grace_period_ends_at: graceEnd,
              payment_note: `Payment failed (${paymentId || orderId})`,
            })
            .eq('restaurant_id', invoice.restaurant_id);

          await adminClient.from('subscription_events').insert({
            restaurant_id: invoice.restaurant_id,
            subscription_id: currentSub.id,
            event_type: graceDays > 0 ? 'grace_entered' : 'payment_failed',
            from_status: currentSub.status,
            to_status: nextStatus,
            details: { webhookEventId: eventId, paymentId, orderId },
          });
        }
      } else if (eventType === 'refund.created' || eventType === 'payment.refunded') {
        await adminClient
          .from('subscription_invoices')
          .update({ status: 'refunded' })
          .eq('id', invoice.id);

        if (invoice.invoice_type === 'addon' && (invoice.provider_order_id || orderId)) {
          await adminClient
            .from('restaurant_addons')
            .update({ status: 'cancelled', cancelled_at: new Date().toISOString() })
            .eq('provider_order_id', invoice.provider_order_id || orderId);
        }
      }
    }
  }

  return new Response(JSON.stringify({ ok: true, eventId, eventType }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
