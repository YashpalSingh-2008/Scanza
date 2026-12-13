// Supabase Edge Function: verify-razorpay-payment
// Cryptographically verifies Razorpay Checkout HMAC-SHA256 signature on the server
// before activating, upgrading, renewing subscriptions or activating paid add-ons.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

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
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const razorpayKeyId = Deno.env.get('RAZORPAY_KEY_ID');
    const razorpayKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET');

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey || !razorpayKeyId || !razorpayKeySecret) {
      return jsonResponse(
        { error: 'Payment verification secrets are not configured on the server.' },
        503
      );
    }

    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) {
      return jsonResponse({ error: 'Unauthorized session' }, 401);
    }

    const body = (await req.json()) as {
      restaurantId?: string;
      razorpayOrderId?: string;
      razorpayPaymentId?: string;
      razorpaySignature?: string;
    };

    const restaurantId = String(body.restaurantId || '').trim();
    const orderId = String(body.razorpayOrderId || '').trim();
    const paymentId = String(body.razorpayPaymentId || '').trim();
    const signature = String(body.razorpaySignature || '').trim().toLowerCase();

    if (!restaurantId || !orderId || !paymentId || !signature) {
      return jsonResponse({ error: 'Missing required Razorpay verification fields' }, 400);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: member } = await adminClient
      .from('restaurant_members')
      .select('role, status')
      .eq('restaurant_id', restaurantId)
      .eq('user_id', userData.user.id)
      .eq('status', 'active')
      .maybeSingle();

    if (!member || member.role !== 'owner') {
      return jsonResponse({ error: 'Only the restaurant owner can complete billing verification' }, 403);
    }

    const { data: invoice } = await adminClient
      .from('subscription_invoices')
      .select('*')
      .eq('provider_order_id', orderId)
      .eq('restaurant_id', restaurantId)
      .maybeSingle();

    if (!invoice) {
      return jsonResponse({ error: 'Matching subscription invoice order not found' }, 404);
    }

    if (invoice.status === 'paid' && invoice.provider_payment_id === paymentId) {
      return jsonResponse({ verified: true, alreadyActivated: true, invoiceId: invoice.id });
    }

    const expectedSig = await computeHmacSha256Hex(razorpayKeySecret, `${orderId}|${paymentId}`);
    if (!constantTimeEqualHex(expectedSig, signature)) {
      if (invoice.status !== 'paid') {
        await adminClient
          .from('subscription_invoices')
          .update({
            status: 'failed',
            failure_reason: 'Invalid Razorpay HMAC signature',
          })
          .eq('id', invoice.id);
      }

      return jsonResponse({ verified: false, error: 'Payment signature verification failed' }, 400);
    }

    // Double-check authoritative Razorpay payment capture state, amount, currency & order binding
    const basicAuth = btoa(`${razorpayKeyId}:${razorpayKeySecret}`);
    const rzpPayRes = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
      {
        headers: { Authorization: `Basic ${basicAuth}` },
      }
    );

    if (!rzpPayRes.ok) {
      return jsonResponse(
        {
          verified: false,
          pending: true,
          invoiceId: invoice.id,
          error: 'Razorpay payment verification pending gateway confirmation.',
        },
        202
      );
    }

    const rzpPay = (await rzpPayRes.json()) as {
      id?: string;
      order_id?: string;
      amount?: number;
      currency?: string;
      status?: string;
      captured?: boolean;
      error_description?: string;
    };

    const expectedPaise = Math.round(Number(invoice.amount_inr || 0) * 100);
    const expectedCurrency = String(invoice.currency || 'INR').toUpperCase();
    if (
      rzpPay.order_id !== orderId ||
      String(rzpPay.currency || '').toUpperCase() !== expectedCurrency ||
      Math.round(Number(rzpPay.amount || 0)) !== expectedPaise
    ) {
      if (invoice.status !== 'paid') {
        await adminClient
          .from('subscription_invoices')
          .update({
            status: 'failed',
            failure_reason: 'Payment order, amount, or currency mismatch against invoice',
          })
          .eq('id', invoice.id);
      }
      return jsonResponse(
        { verified: false, error: 'Payment amount or order mismatch against expected invoice' },
        400
      );
    }

    if (rzpPay.status === 'failed' || rzpPay.status === 'refunded') {
      if (invoice.status !== 'paid') {
        await adminClient
          .from('subscription_invoices')
          .update({
            status: 'failed',
            failure_reason: rzpPay.error_description || `Razorpay payment status: ${rzpPay.status}`,
          })
          .eq('id', invoice.id);
      }
      return jsonResponse(
        { verified: false, error: rzpPay.error_description || 'Payment failed at Razorpay' },
        400
      );
    }

    // Critical payment rule: an authorized payment is NOT captured yet and must NOT activate a subscription.
    if (rzpPay.status !== 'captured') {
      if (invoice.status === 'created') {
        await adminClient
          .from('subscription_invoices')
          .update({
            provider_payment_id: paymentId,
            provider_signature_verified: true,
          })
          .eq('id', invoice.id);
      }
      return jsonResponse(
        {
          verified: false,
          pending: true,
          invoiceId: invoice.id,
          status: rzpPay.status || 'created',
          error:
            rzpPay.status === 'authorized'
              ? 'Payment is authorized and awaiting capture by Razorpay. Subscription activates once captured.'
              : 'Payment confirmation is pending from bank.',
        },
        202
      );
    }

    const now = new Date();
    const periodDays = invoice.billing_cycle === 'annual' ? 365 : 30;

    await adminClient
      .from('subscription_invoices')
      .update({
        status: 'paid',
        provider_payment_id: paymentId,
        provider_signature_verified: true,
        paid_at: now.toISOString(),
        failure_reason: '',
      })
      .eq('id', invoice.id);

    const { data: currentSub } = await adminClient
      .from('subscriptions')
      .select('id, status, plan_id, current_period_end')
      .eq('restaurant_id', restaurantId)
      .maybeSingle();

    let periodEnd = new Date(now.getTime() + periodDays * 24 * 60 * 60 * 1000);

    if (invoice.invoice_type === 'addon' && invoice.addon_id) {
      const meta = (invoice.metadata || {}) as Record<string, unknown>;
      const qty = Math.max(1, Number(meta.quantity || 1));
      const unitInr = Number(meta.unitPriceInr || invoice.amount_inr);
      const addonCycle = meta.addonCycle === 'one_time' ? 'one_time' : invoice.billing_cycle;
      const addonEnd = addonCycle === 'one_time' ? null : periodEnd.toISOString();

      await adminClient.from('restaurant_addons').upsert(
        {
          restaurant_id: restaurantId,
          subscription_id: currentSub?.id ?? invoice.subscription_id ?? null,
          addon_id: invoice.addon_id,
          quantity: qty,
          status: 'active',
          billing_cycle: addonCycle,
          unit_price_inr: unitInr,
          provider_order_id: orderId,
          provider_payment_id: paymentId,
          started_at: now.toISOString(),
          current_period_end: addonEnd,
        },
        { onConflict: 'provider_order_id', ignoreDuplicates: true }
      );

      await adminClient.from('subscription_events').insert({
        restaurant_id: restaurantId,
        subscription_id: currentSub?.id ?? null,
        event_type: 'addon_activated',
        actor_user_id: userData.user.id,
        from_status: currentSub?.status || null,
        to_status: currentSub?.status || null,
        details: {
          addonSlug: meta.addonSlug,
          quantity: qty,
          paymentId,
          amountInr: invoice.amount_inr,
        },
      });

      await adminClient.from('activity_logs').insert({
        restaurant_id: restaurantId,
        actor_user_id: userData.user.id,
        actor_name: userData.user.email || 'Owner',
        action: 'Purchased Add-on',
        module: 'Billing',
        details: `Activated add-on "${meta.addonName || meta.addonSlug}" x${qty} (${paymentId}) · INR ${invoice.amount_inr}`,
      });

      return jsonResponse({
        verified: true,
        invoiceId: invoice.id,
        invoiceType: 'addon',
        planSlug: invoice.plan_slug,
        billingCycle: invoice.billing_cycle,
        currentPeriodEnd: addonEnd,
      });
    }

    // Renewal during remaining active window appends onto current_period_end cleanly
    if (
      invoice.invoice_type === 'renewal' &&
      currentSub?.status === 'active' &&
      currentSub.current_period_end
    ) {
      const existingEnd = new Date(currentSub.current_period_end);
      if (existingEnd.getTime() > now.getTime()) {
        periodEnd = new Date(existingEnd.getTime() + periodDays * 24 * 60 * 60 * 1000);
      }
    }

    const { data: upsertedSub, error: subErr } = await adminClient
      .from('subscriptions')
      .upsert(
        {
          restaurant_id: restaurantId,
          plan_id: invoice.plan_id,
          status: 'active',
          billing_cycle: invoice.billing_cycle,
          current_period_start: now.toISOString(),
          current_period_end: periodEnd.toISOString(),
          cancelled_at: null,
          cancel_at_period_end: false,
          grace_period_ends_at: null,
          scheduled_plan_id: null,
          scheduled_billing_cycle: null,
          scheduled_change_at: null,
          auto_renew: true,
          payment_note: `Paid via Razorpay (${paymentId})`,
        },
        { onConflict: 'restaurant_id' }
      )
      .select('id')
      .single();

    if (subErr) {
      return jsonResponse({ error: subErr.message }, 500);
    }

    const eventType =
      invoice.invoice_type === 'upgrade'
        ? 'upgraded'
        : invoice.invoice_type === 'renewal'
          ? 'renewed'
          : 'activated';

    await adminClient.from('subscription_events').insert({
      restaurant_id: restaurantId,
      subscription_id: upsertedSub?.id ?? currentSub?.id ?? null,
      event_type: eventType,
      actor_user_id: userData.user.id,
      from_status: currentSub?.status || null,
      to_status: 'active',
      to_plan_slug: invoice.plan_slug,
      details: {
        paymentId,
        orderId,
        billingCycle: invoice.billing_cycle,
        amountInr: invoice.amount_inr,
      },
    });

    await adminClient.from('activity_logs').insert({
      restaurant_id: restaurantId,
      actor_user_id: userData.user.id,
      actor_name: userData.user.email || 'Owner',
      action:
        invoice.invoice_type === 'upgrade'
          ? 'Upgraded Subscription Plan'
          : invoice.invoice_type === 'renewal'
            ? 'Renewed Subscription'
            : 'Activated Paid Subscription',
      module: 'Billing',
      details: `Verified Razorpay payment ${paymentId} for ${invoice.plan_slug} (${invoice.billing_cycle}) · INR ${invoice.amount_inr}`,
    });

    return jsonResponse({
      verified: true,
      invoiceId: invoice.id,
      invoiceType: invoice.invoice_type || 'subscription',
      planSlug: invoice.plan_slug,
      billingCycle: invoice.billing_cycle,
      currentPeriodEnd: periodEnd.toISOString(),
    });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected payment verification error' },
      500
    );
  }
});
