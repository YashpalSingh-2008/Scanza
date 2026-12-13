// Supabase Edge Function: create-subscription-checkout
// Authoritatively creates a Razorpay Order from server-side DB plan or add-on pricing
// and records a pending subscription_invoices row. Never trusts client-supplied amounts.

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

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return jsonResponse(
        { configured: false, error: 'Supabase server credentials are not configured.' },
        500
      );
    }

    if (!razorpayKeyId || !razorpayKeySecret) {
      return jsonResponse(
        {
          configured: false,
          code: 'PAYMENT_GATEWAY_UNCONFIGURED',
          error:
            'Razorpay gateway secrets (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET) are not configured in Supabase Edge Function secrets.',
        },
        503
      );
    }

    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
      return jsonResponse({ error: 'Missing Authorization bearer token' }, 401);
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) {
      return jsonResponse({ error: 'Unauthorized session' }, 401);
    }

    const body = (await req.json()) as {
      restaurantId?: string;
      planSlug?: string;
      billingCycle?: 'monthly' | 'annual';
      invoiceType?: 'subscription' | 'upgrade' | 'renewal' | 'addon';
      addonSlug?: string;
      quantity?: number;
    };

    const restaurantId = String(body.restaurantId || '').trim();
    const billingCycle = body.billingCycle === 'annual' ? 'annual' : 'monthly';
    const invoiceType =
      body.invoiceType === 'upgrade' ||
      body.invoiceType === 'renewal' ||
      body.invoiceType === 'addon'
        ? body.invoiceType
        : 'subscription';
    const planSlug = String(body.planSlug || '').trim().toLowerCase();
    const addonSlug = String(body.addonSlug || '').trim().toLowerCase();

    if (!restaurantId) {
      return jsonResponse({ error: 'Invalid restaurantId' }, 400);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Authorize caller as active owner of the target restaurant
    const { data: memberRow, error: memberErr } = await adminClient
      .from('restaurant_members')
      .select('role, status')
      .eq('restaurant_id', restaurantId)
      .eq('user_id', userData.user.id)
      .eq('status', 'active')
      .maybeSingle();

    if (memberErr || !memberRow || memberRow.role !== 'owner') {
      return jsonResponse(
        { error: 'Only the active restaurant owner can initiate billing checkout' },
        403
      );
    }

    const [
      { data: restaurant },
      { data: subscription },
      { data: platformSettings },
    ] = await Promise.all([
      adminClient
        .from('restaurants')
        .select('id, name, email, platform_suspended')
        .eq('id', restaurantId)
        .single(),
      adminClient
        .from('subscriptions')
        .select('id, plan_id, status, billing_cycle, current_period_start, current_period_end')
        .eq('restaurant_id', restaurantId)
        .maybeSingle(),
      adminClient
        .from('platform_settings')
        .select('billing_gst_percentage, payment_mode')
        .eq('id', 1)
        .maybeSingle(),
    ]);

    const paymentMode = platformSettings?.payment_mode === 'live' ? 'live' : 'test';
    if (paymentMode === 'test' && razorpayKeyId.startsWith('rzp_live_')) {
      return jsonResponse(
        { error: 'Live Razorpay keys cannot be used while platform payment_mode is set to test.' },
        400
      );
    }

    if (!restaurant || restaurant.platform_suspended || subscription?.status === 'suspended') {
      return jsonResponse({ error: 'Restaurant workspace is not eligible for checkout' }, 403);
    }

    let currentPlan: {
      id: string;
      slug: string;
      name: string;
      monthly_price: number;
      yearly_price: number;
    } | null = null;
    if (subscription?.plan_id) {
      const { data: cp } = await adminClient
        .from('plans')
        .select('id, slug, name, monthly_price, yearly_price')
        .eq('id', subscription.plan_id)
        .maybeSingle();
      currentPlan = cp;
    }

    let targetPlanId: string;
    let targetPlanSlug: string;
    let targetPlanName: string;
    let addonId: string | null = null;
    let amountInr = 0;
    let itemLabel = '';
    const extraMetadata: Record<string, unknown> = { invoiceType };

    if (invoiceType === 'addon') {
      if (!addonSlug || !/^[a-z0-9][a-z0-9-]{1,40}$/.test(addonSlug)) {
        return jsonResponse({ error: 'Valid addonSlug is required for add-on checkout' }, 400);
      }
      const { data: addon } = await adminClient
        .from('addons')
        .select('*')
        .eq('slug', addonSlug)
        .eq('is_active', true)
        .maybeSingle();

      if (!addon) {
        return jsonResponse({ error: 'Selected add-on is unavailable' }, 404);
      }
      if (!currentPlan) {
        return jsonResponse({ error: 'Active restaurant subscription required before purchasing add-ons' }, 400);
      }
      if (
        Array.isArray(addon.applicable_plan_slugs) &&
        addon.applicable_plan_slugs.length > 0 &&
        !addon.applicable_plan_slugs.includes(currentPlan.slug)
      ) {
        return jsonResponse(
          { error: `Add-on "${addon.name}" is not applicable on your ${currentPlan.name} plan` },
          400
        );
      }

      const maxQty = Math.max(1, Number(addon.max_quantity_per_restaurant || 1));
      const qty = Math.max(1, Math.min(maxQty, Math.floor(Number(body.quantity || 1))));
      const unitInr = Number(billingCycle === 'annual' ? addon.yearly_price : addon.monthly_price);
      amountInr = Math.round(unitInr * qty * 100) / 100;

      targetPlanId = currentPlan.id;
      targetPlanSlug = currentPlan.slug;
      targetPlanName = addon.name;
      addonId = addon.id;
      itemLabel = `${addon.name} (x${qty})`;
      extraMetadata.addonId = addon.id;
      extraMetadata.addonSlug = addon.slug;
      extraMetadata.addonName = addon.name;
      extraMetadata.quantity = qty;
      extraMetadata.unitPriceInr = unitInr;
      extraMetadata.addonCycle = addon.is_recurring ? billingCycle : 'one_time';
    } else {
      if (!planSlug || !/^[a-z0-9][a-z0-9-]{1,40}$/.test(planSlug)) {
        return jsonResponse({ error: 'Invalid planSlug format' }, 400);
      }

      const { data: plan } = await adminClient
        .from('plans')
        .select('id, slug, name, monthly_price, yearly_price, is_active, archived_at')
        .eq('slug', planSlug)
        .maybeSingle();

      if (!plan || !plan.is_active || plan.archived_at) {
        return jsonResponse({ error: 'Selected plan is unavailable or archived' }, 404);
      }

      const fullPrice = Number(billingCycle === 'annual' ? plan.yearly_price : plan.monthly_price);
      amountInr = fullPrice;

      // Authoritative server-side upgrade credit calculation when upgrading mid-cycle on an active paid plan
      if (
        invoiceType === 'upgrade' &&
        subscription?.status === 'active' &&
        subscription.current_period_end &&
        subscription.current_period_start &&
        currentPlan &&
        currentPlan.id !== plan.id
      ) {
        const nowMs = Date.now();
        const startMs = new Date(subscription.current_period_start).getTime();
        const endMs = new Date(subscription.current_period_end).getTime();
        if (endMs > nowMs && endMs > startMs) {
          const prevCyclePrice = Number(
            subscription.billing_cycle === 'annual' ? currentPlan.yearly_price : currentPlan.monthly_price
          );
          const remainingFraction = Math.max(0, Math.min(1, (endMs - nowMs) / (endMs - startMs)));
          const unusedCredit = Math.floor(prevCyclePrice * remainingFraction);
          if (fullPrice > unusedCredit) {
            amountInr = Math.max(1, Math.round((fullPrice - unusedCredit) * 100) / 100);
            extraMetadata.prorationCreditInr = unusedCredit;
            extraMetadata.listPriceInr = fullPrice;
          }
        }
      }

      targetPlanId = plan.id;
      targetPlanSlug = plan.slug;
      targetPlanName = plan.name;
      itemLabel = `${plan.name} (${billingCycle})`;
    }

    const subtotalInr = Math.round(amountInr * 100) / 100;
    const taxRatePct = Math.max(0, Number(platformSettings?.billing_gst_percentage || 0));
    const taxAmountInr = taxRatePct > 0 ? Math.round(subtotalInr * (taxRatePct / 100) * 100) / 100 : 0;
    amountInr = Math.round((subtotalInr + taxAmountInr) * 100) / 100;
    extraMetadata.subtotalInr = subtotalInr;
    extraMetadata.taxRatePct = taxRatePct;
    extraMetadata.taxAmountInr = taxAmountInr;
    extraMetadata.paymentMode = paymentMode;
    extraMetadata.totalAmountInr = amountInr;

    const amountPaise = Math.round(amountInr * 100);
    if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
      return jsonResponse({ error: 'Invalid authoritative pricing computed on server' }, 400);
    }

    const receipt = `scz_${restaurantId.slice(0, 8)}_${Date.now()}`;
    extraMetadata.receipt = receipt;
    const basicAuth = btoa(`${razorpayKeyId}:${razorpayKeySecret}`);

    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt,
        notes: {
          restaurant_id: restaurantId,
          plan_id: targetPlanId,
          plan_slug: targetPlanSlug,
          addon_id: addonId || '',
          addon_slug: addonSlug || '',
          invoice_type: invoiceType,
          billing_cycle: billingCycle,
          initiated_by: userData.user.id,
        },
      }),
    });

    const rzpJson = (await rzpRes.json()) as {
      id?: string;
      error?: { description?: string };
    };

    if (!rzpRes.ok || !rzpJson.id) {
      return jsonResponse(
        { error: rzpJson.error?.description || 'Failed to create Razorpay order' },
        502
      );
    }

    const { data: invoice, error: invErr } = await adminClient
      .from('subscription_invoices')
      .insert({
        restaurant_id: restaurantId,
        subscription_id: subscription?.id ?? null,
        plan_id: targetPlanId,
        plan_slug: targetPlanSlug,
        addon_id: addonId,
        invoice_type: invoiceType,
        billing_cycle: billingCycle,
        amount_inr: amountInr,
        currency: 'INR',
        provider: 'razorpay',
        provider_order_id: rzpJson.id,
        status: 'created',
        initiated_by: userData.user.id,
        metadata: extraMetadata,
      })
      .select('id')
      .single();

    if (invErr || !invoice) {
      return jsonResponse({ error: invErr?.message || 'Failed to persist invoice record' }, 500);
    }

    return jsonResponse({
      configured: true,
      orderId: rzpJson.id,
      amountPaise,
      amountInr,
      subtotalInr,
      taxRatePct,
      taxAmountInr,
      paymentMode,
      currency: 'INR',
      keyId: razorpayKeyId,
      invoiceId: invoice.id,
      invoiceType,
      planName: itemLabel || targetPlanName,
      restaurantName: restaurant.name,
      prefillEmail: userData.user.email || restaurant.email || '',
    });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected checkout creation failure' },
      500
    );
  }
});
