import { useState } from 'react';
import type { FC, FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  FileSpreadsheet,
  LifeBuoy,
  PackagePlus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { RESOURCE_LIMIT_LABELS } from '../../services/entitlementMath';
import { computePlanPriceInr, getPlanConfig } from '../../services/plansService';
import { buildRestaurantRoute } from '../../services/permissions';
import { paymentService } from '../../services/paymentService';
import { useScanzaStore } from '../../store/scanzaStore';
import { downloadCSV, formatINR } from '../../utils/scanzaFormatters';
import type {
  AddonConfig,
  BillingCycle,
  MenuItem,
  ResourceLimitKey,
  RestaurantProfile,
  RestaurantSubscription,
  ScanzaOrder,
  SubscriptionInvoice,
  SubscriptionPlanConfig,
  SubscriptionPlanId,
  SupportTicket,
  TransactionRecord,
} from '../../types/scanza';

export const SubscriptionManagementView: FC<{
  activeRestaurant: RestaurantProfile;
  subscription?: RestaurantSubscription;
  plans: SubscriptionPlanConfig[];
  invoices: SubscriptionInvoice[];
  isLiveSession?: boolean;
  onRefreshWorkspace?: () => Promise<void>;
  onActivatePlan: (planId: SubscriptionPlanId, cycle: BillingCycle, trial: boolean) => void;
  onCancelSubscription: () => void;
  onRenewSubscription: () => void;
}> = ({
  activeRestaurant,
  subscription,
  plans,
  invoices,
  isLiveSession = false,
  onRefreshWorkspace,
  onActivatePlan,
  onCancelSubscription,
  onRenewSubscription,
}) => {
  const navigate = useNavigate();
  const {
    state,
    activeEntitlements,
    addonsCatalog,
    restaurantAddons,
    subscriptionFeatures,
    subscriptionEvents,
    scheduleSubscriptionChange,
    reactivateSubscription,
    refreshEntitlements,
  } = useScanzaStore();

  const [cycle, setCycle] = useState<BillingCycle>(subscription?.billingCycle || 'monthly');
  const [checkoutBusy, setCheckoutBusy] = useState<string | null>(null);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [addonQuantities, setAddonQuantities] = useState<Record<string, number>>({});
  const [checkoutReview, setCheckoutReview] = useState<{
    busyKey: string;
    planSlug?: SubscriptionPlanId;
    invoiceType: 'subscription' | 'upgrade' | 'renewal' | 'addon';
    addonSlug?: string;
    quantity?: number;
    title: string;
    description: string;
    basePriceInr: number;
    prorationCreditEstimateInr: number;
  } | null>(null);
  const [gatewayNotice, setGatewayNotice] = useState<{
    kind: 'error' | 'info' | 'success';
    text: string;
  } | null>(null);

  const gstRatePct = Math.max(0, Number(state.platformSettings.billingGstPercentage || 0));
  const paymentMode = state.platformSettings.paymentMode === 'live' ? 'live' : 'test';

  const currentPlan = subscription ? getPlanConfig(plans, subscription.planId) : null;
  const restInvoices = invoices.filter((i) => i.restaurantId === activeRestaurant.id);
  const visiblePlans = [...plans]
    .filter((p) => p.active && !p.archivedAt)
    .sort((a, b) => a.displayOrder - b.displayOrder || a.monthlyPriceInr - b.monthlyPriceInr);

  const loadRazorpayScript = (): Promise<boolean> =>
    new Promise((resolve) => {
      if ((window as unknown as { Razorpay?: unknown }).Razorpay) {
        resolve(true);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });

  const launchRazorpayFlow = async (opts: {
    busyKey: string;
    planSlug?: SubscriptionPlanId;
    invoiceType: 'subscription' | 'upgrade' | 'renewal' | 'addon';
    addonSlug?: string;
    quantity?: number;
    description: string;
  }) => {
    setCheckoutBusy(opts.busyKey);
    setGatewayNotice(null);

    const orderRes = await paymentService.createRazorpaySubscriptionCheckout({
      restaurantId: activeRestaurant.id,
      planSlug: opts.planSlug,
      billingCycle: cycle,
      invoiceType: opts.invoiceType,
      addonSlug: opts.addonSlug,
      quantity: opts.quantity,
    });

    if (!orderRes.ok) {
      setCheckoutBusy(null);
      setGatewayNotice({
        kind: orderRes.code === 'PAYMENT_GATEWAY_UNCONFIGURED' ? 'info' : 'error',
        text: orderRes.error,
      });
      return;
    }

    const loaded = await loadRazorpayScript();
    const RazorpayCtor = (
      window as unknown as {
        Razorpay?: new (options: Record<string, unknown>) => {
          open: () => void;
          on?: (event: string, cb: (res: unknown) => void) => void;
        };
      }
    ).Razorpay;

    if (!loaded || !RazorpayCtor) {
      setCheckoutBusy(null);
      setGatewayNotice({
        kind: 'error',
        text: 'Unable to load Razorpay Checkout script. Check network/CSP access.',
      });
      return;
    }

    const buildResultUrl = (
      status: 'success' | 'processing' | 'failed' | 'cancelled' | 'pending',
      extra: Record<string, string | number | undefined> = {}
    ) => {
      const qs = new URLSearchParams({
        status,
        invoiceId: orderRes.data.invoiceId || '',
        orderId: orderRes.data.orderId || '',
        plan: orderRes.data.planName || opts.description,
        cycle,
        amount: String(orderRes.data.amountInr ?? 0),
        tax: String(orderRes.data.taxAmountInr ?? 0),
        subtotal: String(orderRes.data.subtotalInr ?? 0),
        mode: orderRes.data.paymentMode || paymentMode,
      });
      Object.entries(extra).forEach(([k, v]) => {
        if (v !== undefined && String(v) !== '') {
          qs.set(k, String(v));
        }
      });
      return `${buildRestaurantRoute(activeRestaurant.slug, 'payment-result')}?${qs.toString()}`;
    };

    let paymentTerminalHandled = false;

    const rzp = new RazorpayCtor({
      key: orderRes.data.keyId,
      amount: orderRes.data.amountPaise,
      currency: orderRes.data.currency || 'INR',
      name: 'SCANZA SaaS',
      description: opts.description,
      order_id: orderRes.data.orderId,
      prefill: {
        email: orderRes.data.prefillEmail || activeRestaurant.email,
      },
      theme: { color: '#2563EB' },
      handler: async (response: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }) => {
        paymentTerminalHandled = true;
        setGatewayNotice({
          kind: 'info',
          text: 'Verifying Razorpay payment signature and amount on the server...',
        });
        const verifyRes = await paymentService.verifyRazorpayPayment({
          restaurantId: activeRestaurant.id,
          razorpayOrderId: response.razorpay_order_id,
          razorpayPaymentId: response.razorpay_payment_id,
          razorpaySignature: response.razorpay_signature,
        });
        setCheckoutBusy(null);
        setCheckoutReview(null);
        if (!verifyRes.ok) {
          navigate(
            buildResultUrl('failed', {
              paymentId: response.razorpay_payment_id,
              reason: verifyRes.error,
            })
          );
          return;
        }
        if (verifyRes.data?.pending) {
          navigate(
            buildResultUrl('pending', {
              paymentId: response.razorpay_payment_id,
            })
          );
          return;
        }
        await Promise.all([onRefreshWorkspace?.(), refreshEntitlements()]);
        navigate(
          buildResultUrl('success', {
            paymentId: response.razorpay_payment_id,
          })
        );
      },
      modal: {
        ondismiss: () => {
          setCheckoutBusy(null);
          if (!paymentTerminalHandled) {
            navigate(buildResultUrl('cancelled'));
          }
        },
      },
    });

    if (typeof rzp.on === 'function') {
      rzp.on('payment.failed', (failurePayload: unknown) => {
        paymentTerminalHandled = true;
        setCheckoutBusy(null);
        const errObj = (failurePayload as { error?: { description?: string; metadata?: { payment_id?: string } } })?.error;
        navigate(
          buildResultUrl('failed', {
            paymentId: errObj?.metadata?.payment_id,
            reason: errObj?.description || 'Razorpay payment could not be captured.',
          })
        );
      });
    }

    rzp.open();
  };

  const handlePlanPayment = async (plan: SubscriptionPlanConfig, isTrial: boolean) => {
    if (!isLiveSession || isTrial) {
      onActivatePlan(plan.id, cycle, isTrial);
      return;
    }
    const isSamePlan = subscription?.planId === plan.id;
    const isUpgrade =
      subscription &&
      subscription.status === 'active' &&
      currentPlan &&
      plan.monthlyPriceInr > currentPlan.monthlyPriceInr;

    const basePrice = computePlanPriceInr(plan.id, cycle, plans);
    let prorationEstimate = 0;
    if (isUpgrade && currentPlan && subscription?.currentPeriodStart && subscription?.currentPeriodEnd) {
      const startMs = new Date(subscription.currentPeriodStart).getTime();
      const endMs = new Date(subscription.currentPeriodEnd).getTime();
      const nowMs = Date.now();
      if (endMs > nowMs && endMs > startMs) {
        const prevPrice = computePlanPriceInr(currentPlan.id, subscription.billingCycle, plans);
        const rem = Math.max(0, Math.min(1, (endMs - nowMs) / (endMs - startMs)));
        const est = Math.floor(prevPrice * rem);
        if (basePrice > est) prorationEstimate = est;
      }
    }

    setCheckoutReview({
      busyKey: plan.id,
      planSlug: plan.id,
      invoiceType: isSamePlan ? 'renewal' : isUpgrade ? 'upgrade' : 'subscription',
      title: `${plan.name} Plan`,
      description: `${plan.name} Plan (${cycle})`,
      basePriceInr: basePrice,
      prorationCreditEstimateInr: prorationEstimate,
    });
  };

  const handleScheduleDowngrade = async (targetPlan: SubscriptionPlanConfig) => {
    setLifecycleBusy(true);
    setGatewayNotice(null);
    const res = await scheduleSubscriptionChange({
      restaurantId: activeRestaurant.id,
      planSlug: targetPlan.id,
      billingCycle: cycle,
      cancelAtPeriodEnd: false,
    });
    setLifecycleBusy(false);
    setGatewayNotice(
      res.ok
        ? {
            kind: 'success',
            text: `Scheduled switch to ${targetPlan.name} (${cycle}) at current period end (${subscription?.currentPeriodEnd.slice(0, 10)}). Your current plan remains active until then.`,
          }
        : { kind: 'error', text: res.error || 'Could not schedule plan change.' }
    );
  };

  const handleScheduleCancelAtPeriodEnd = async () => {
    setLifecycleBusy(true);
    setGatewayNotice(null);
    const res = await scheduleSubscriptionChange({
      restaurantId: activeRestaurant.id,
      cancelAtPeriodEnd: true,
    });
    setLifecycleBusy(false);
    setGatewayNotice(
      res.ok
        ? {
            kind: 'info',
            text: `Cancellation scheduled for ${subscription?.currentPeriodEnd.slice(0, 10)}. Workspace stays operational until the period ends.`,
          }
        : { kind: 'error', text: res.error || 'Could not schedule cancellation.' }
    );
  };

  const handleReactivate = async () => {
    setLifecycleBusy(true);
    setGatewayNotice(null);
    const res = await reactivateSubscription(activeRestaurant.id);
    setLifecycleBusy(false);
    setGatewayNotice(
      res.ok
        ? { kind: 'success', text: 'Subscription auto-renewal & active access restored.' }
        : { kind: 'error', text: res.error || 'Renewal checkout required to reactivate.' }
    );
  };

  const handlePurchaseAddon = async (addon: AddonConfig) => {
    const qty = Math.max(1, addonQuantities[addon.slug] || 1);
    if (!isLiveSession) {
      setGatewayNotice({
        kind: 'info',
        text: 'Sign in with a live Supabase workspace session to purchase add-ons via Razorpay or assign via Platform Admin.',
      });
      return;
    }
    const unitPrice = cycle === 'annual' ? addon.annualPriceInr : addon.monthlyPriceInr;
    setCheckoutReview({
      busyKey: `addon:${addon.slug}`,
      invoiceType: 'addon',
      addonSlug: addon.slug,
      quantity: qty,
      title: `${addon.name} (x${qty})`,
      description: `${addon.name} x${qty}`,
      basePriceInr: Math.round(unitPrice * qty * 100) / 100,
      prorationCreditEstimateInr: 0,
    });
  };

  const quotaEntries: Array<{ key: ResourceLimitKey; used: number }> = [
    { key: 'max_tables', used: activeEntitlements.usage.tables },
    { key: 'max_monthly_orders', used: activeEntitlements.usage.monthly_orders },
    { key: 'max_staff', used: activeEntitlements.usage.staff },
    { key: 'max_menu_items', used: activeEntitlements.usage.menu_items },
    { key: 'max_reservations', used: activeEntitlements.usage.reservations },
    { key: 'max_outlets', used: activeEntitlements.usage.outlets },
    { key: 'max_storage_mb', used: activeEntitlements.usage.storage_mb },
  ];

  const effStatus = activeEntitlements.effectiveStatus || subscription?.status || 'expired';

  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">Subscription, Quotas &amp; Billing</h1>
          <p className="os-page-sub">
            Centralized plan entitlements, live resource usage, add-ons, and Razorpay billing for{' '}
            {activeRestaurant.name}
          </p>
        </div>
        <div className="os-head-actions">
          <div className="os-seg">
            <button
              type="button"
              className={`os-seg-btn ${cycle === 'monthly' ? 'active' : ''}`}
              onClick={() => setCycle('monthly')}
            >
              Monthly
            </button>
            <button
              type="button"
              className={`os-seg-btn ${cycle === 'annual' ? 'active' : ''}`}
              onClick={() => setCycle('annual')}
            >
              Annual (-20%)
            </button>
          </div>
        </div>
      </div>

      {gatewayNotice && (
        <div
          role={gatewayNotice.kind === 'error' ? 'alert' : 'status'}
          className="os-card"
          style={{
            marginBottom: 16,
            borderColor:
              gatewayNotice.kind === 'error'
                ? 'var(--color-danger-border)'
                : gatewayNotice.kind === 'success'
                  ? 'var(--color-success-border)'
                  : 'var(--color-primary-border)',
            background:
              gatewayNotice.kind === 'error'
                ? 'var(--color-danger-soft)'
                : gatewayNotice.kind === 'success'
                  ? 'var(--color-success-soft)'
                  : 'var(--color-surface-elevated)',
            fontSize: 13,
          }}
        >
          <strong>
            {gatewayNotice.kind === 'error'
              ? 'Billing Notice: '
              : gatewayNotice.kind === 'success'
                ? 'Confirmed: '
                : 'Information: '}
          </strong>
          {gatewayNotice.text}
        </div>
      )}

      {/* Status & Lifecycle Banner */}
      <div className="os-card" style={{ marginBottom: 18 }} data-testid="subscription-status-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 14,
            alignItems: 'center',
          }}
        >
          <div>
            <div
              style={{
                fontSize: 12,
                color: 'var(--os-muted)',
                fontWeight: 700,
                textTransform: 'uppercase',
              }}
            >
              Authoritative Subscription State
            </div>
            <div
              style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4, flexWrap: 'wrap' }}
            >
              <strong style={{ fontSize: 20, color: 'var(--color-text-primary)' }}>
                {currentPlan ? `${currentPlan.name} Plan` : 'No Active Plan'}
              </strong>
              <span
                className={`os-badge ${
                  effStatus === 'active'
                    ? 'green'
                    : effStatus === 'trial' || effStatus === 'trialing'
                      ? 'lime'
                      : 'red'
                }`}
              >
                {effStatus.replace('_', ' ').toUpperCase()}
              </span>
              {activeEntitlements.isTrial && activeEntitlements.trialDaysLeft > 0 && (
                <span className="os-badge lime">{activeEntitlements.trialDaysLeft}d trial left</span>
              )}
              {activeEntitlements.inGracePeriod && (
                <span className="os-badge red">
                  <AlertTriangle size={12} /> Grace period: {activeEntitlements.graceDaysLeft}d left
                </span>
              )}
            </div>
            <div style={{ fontSize: 13, color: 'var(--os-text-soft)', marginTop: 6 }}>
              {subscription
                ? `${subscription.paymentNote || 'Active billing cycle'} · Period ends ${subscription.currentPeriodEnd.slice(0, 10)}`
                : 'Select a plan below to unlock table setup, menu builder, QR ordering, and team tools.'}
            </div>
            {subscription?.cancelAtPeriodEnd && (
              <div style={{ fontSize: 12.5, color: 'var(--color-warning)', marginTop: 4, fontWeight: 600 }}>
                <Clock size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Scheduled to cancel on {subscription.currentPeriodEnd.slice(0, 10)} (full access stays
                on until then).
              </div>
            )}
            {subscription?.scheduledPlanSlug && !subscription.cancelAtPeriodEnd && (
              <div style={{ fontSize: 12.5, color: 'var(--os-teal)', marginTop: 4, fontWeight: 600 }}>
                <Clock size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Scheduled transition to{' '}
                <strong style={{ textTransform: 'capitalize' }}>
                  {subscription.scheduledPlanSlug}
                </strong>{' '}
                on {subscription.currentPeriodEnd.slice(0, 10)}.
              </div>
            )}
            {effStatus === 'suspended' && (
              <div style={{ fontSize: 12.5, color: 'var(--color-danger)', marginTop: 4, fontWeight: 600 }}>
                <ShieldAlert size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Workspace suspended: {subscription?.suspensionReason || 'Contact platform admin.'}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {subscription &&
              ['cancelled', 'expired', 'past_due', 'grace_period', 'pending_payment'].includes(
                effStatus
              ) &&
              effStatus !== 'suspended' && (
                <button
                  type="button"
                  className="os-btn os-btn-primary"
                  disabled={lifecycleBusy}
                  onClick={() =>
                    isLiveSession && currentPlan
                      ? void handlePlanPayment(currentPlan, false)
                      : onRenewSubscription()
                  }
                >
                  <RefreshCw size={14} />{' '}
                  {isLiveSession ? 'Pay & Activate Subscription' : 'Renew Subscription'}
                </button>
              )}

            {subscription &&
              (subscription.cancelAtPeriodEnd || effStatus === 'cancelled') &&
              effStatus !== 'suspended' && (
                <button
                  type="button"
                  className="os-btn"
                  disabled={lifecycleBusy}
                  onClick={() => void handleReactivate()}
                >
                  <CheckCircle2 size={14} /> Restore Renewal
                </button>
              )}

            {subscription &&
              ['active', 'trial', 'trialing'].includes(effStatus) &&
              !subscription.cancelAtPeriodEnd && (
                <>
                  <button
                    type="button"
                    className="os-btn"
                    disabled={lifecycleBusy}
                    onClick={() => void handleScheduleCancelAtPeriodEnd()}
                  >
                    <Clock size={14} /> Cancel at Period End
                  </button>
                  <button
                    type="button"
                    className="os-btn os-btn-danger"
                    disabled={lifecycleBusy}
                    onClick={onCancelSubscription}
                  >
                    <XCircle size={14} /> Cancel Plan Immediately
                  </button>
                </>
              )}
          </div>
        </div>
      </div>

      {/* Live Usage & Resource Quotas */}
      <div className="os-card" style={{ marginBottom: 18 }} data-testid="subscription-usage-panel">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            marginBottom: 12,
            flexWrap: 'wrap',
          }}
        >
          <h2 className="os-card-title" style={{ margin: 0 }}>
            Live Resource Quotas (Plan + Add-ons)
          </h2>
          <span style={{ fontSize: 12, color: 'var(--os-muted)' }}>
            {activeEntitlements.enabledFeatures.length} of {subscriptionFeatures.length || 30}{' '}
            capabilities unlocked
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: 12,
          }}
        >
          {quotaEntries.map(({ key, used }) => {
            const meta = RESOURCE_LIMIT_LABELS[key];
            const limit = activeEntitlements.limits[key];
            const isUnlimited = limit === null || limit === undefined;
            const pct = isUnlimited
              ? 18
              : limit <= 0
                ? 100
                : Math.min(100, Math.round((used / limit) * 100));
            const atOrNearLimit = !isUnlimited && pct >= 85;

            return (
              <div
                key={key}
                style={{
                  padding: '10px 12px',
                  borderRadius: 12,
                  border: `1px solid ${atOrNearLimit ? 'var(--color-warning-border)' : 'var(--color-border)'}`,
                  background: 'var(--color-background-secondary)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 12,
                    fontWeight: 700,
                    color: 'var(--color-text-primary)',
                    marginBottom: 6,
                  }}
                >
                  <span>{meta.label}</span>
                  <span>
                    {used.toLocaleString('en-IN')} /{' '}
                    {isUnlimited ? 'Unlimited' : limit.toLocaleString('en-IN')}
                  </span>
                </div>
                <div
                  style={{
                    height: 6,
                    borderRadius: 999,
                    background: 'var(--color-surface-elevated)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${pct}%`,
                      height: '100%',
                      borderRadius: 999,
                      background: atOrNearLimit
                        ? 'var(--color-warning)'
                        : 'var(--color-primary)',
                      transition: 'width 0.25s ease',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Plans Grid (Database-driven) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(245px, 1fr))',
          gap: 14,
          marginBottom: 18,
        }}
      >
        {visiblePlans.map((plan) => {
          const isCurrent =
            subscription?.planId === plan.id &&
            ['active', 'trial', 'grace_period'].includes(effStatus);
          const price = computePlanPriceInr(plan.id, cycle, plans);
          const isLowerTier =
            Boolean(currentPlan) &&
            plan.id !== currentPlan?.id &&
            plan.monthlyPriceInr < (currentPlan?.monthlyPriceInr || 0);

          return (
            <div
              key={plan.id}
              data-testid={`billing-plan-card-${plan.id}`}
              className="os-card"
              style={{
                borderColor: isCurrent ? 'var(--color-primary-border)' : undefined,
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 17, color: 'var(--color-text-primary)' }}>
                  {plan.name}
                </strong>
                {isCurrent && <span className="os-badge green">Current</span>}
                {!isCurrent && plan.highlighted && <span className="os-badge lime">Popular</span>}
              </div>
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--os-text-soft)' }}>
                {plan.tagline}
              </p>
              <div style={{ fontSize: 25, fontWeight: 800, color: 'var(--color-secondary)' }}>
                {formatINR(price)}
                <span style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--os-muted)' }}>
                  /{cycle === 'annual' ? 'year' : 'month'}
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--os-muted)' }}>
                {plan.maxTables === null ? 'Unlimited' : plan.maxTables} tables ·{' '}
                {plan.maxMonthlyOrders === null
                  ? 'Unlimited'
                  : plan.maxMonthlyOrders.toLocaleString('en-IN')}{' '}
                orders/mo · {plan.maxStaff === null ? 'Unlimited' : plan.maxStaff} staff
              </div>
              <ul
                style={{
                  margin: 0,
                  padding: 0,
                  listStyle: 'none',
                  display: 'grid',
                  gap: 6,
                  fontSize: 12.5,
                  flex: 1,
                }}
              >
                {plan.features.map((f) => (
                  <li key={f} style={{ display: 'flex', gap: 7, alignItems: 'flex-start' }}>
                    <Check
                      size={14}
                      color="var(--color-secondary)"
                      style={{ flexShrink: 0, marginTop: 2 }}
                    />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {!subscription && plan.trialEnabled && plan.trialDays > 0 && (
                  <button
                    type="button"
                    className="os-btn"
                    style={{ flex: 1 }}
                    onClick={() => void handlePlanPayment(plan, true)}
                  >
                    Start {plan.trialDays}-Day Trial
                  </button>
                )}

                {isLiveSession && isLowerTier && subscription?.status === 'active' ? (
                  <button
                    type="button"
                    className="os-btn"
                    style={{ flex: 1 }}
                    disabled={lifecycleBusy}
                    onClick={() => void handleScheduleDowngrade(plan)}
                  >
                    <Clock size={14} /> Schedule Downgrade
                  </button>
                ) : (
                  <button
                    type="button"
                    className="os-btn os-btn-primary"
                    style={{ flex: 1 }}
                    disabled={checkoutBusy === plan.id}
                    onClick={() => void handlePlanPayment(plan, false)}
                  >
                    <CreditCard size={14} />
                    {checkoutBusy === plan.id
                      ? 'Starting Checkout...'
                      : isLiveSession
                        ? isCurrent
                          ? 'Renew via Razorpay'
                          : currentPlan && plan.monthlyPriceInr > currentPlan.monthlyPriceInr
                            ? 'Upgrade via Razorpay'
                            : 'Pay with Razorpay'
                        : isCurrent
                          ? 'Re-activate / Switch'
                          : 'Activate Plan'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Pre-Checkout Order Review & Tax Breakdown */}
      {checkoutReview && (
        <div
          className="os-card"
          data-testid="checkout-review-card"
          style={{
            marginBottom: 18,
            border: '2px solid var(--color-primary-border)',
            background: 'var(--color-surface)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div>
              <h2 className="os-card-title" style={{ margin: 0 }}>
                Review Subscription Checkout · {checkoutReview.title}
              </h2>
              <div style={{ fontSize: 12, color: 'var(--os-muted)', marginTop: 2 }}>
                Authoritative pricing &amp; signature verification enforced server-side via Razorpay ({paymentMode === 'test' ? 'Test Mode' : 'Live Mode'}).
              </div>
            </div>
            <button
              type="button"
              className="os-btn"
              onClick={() => setCheckoutReview(null)}
              aria-label="Close checkout review"
            >
              <X size={14} /> Cancel
            </button>
          </div>

          {(() => {
            const subtotal = Math.max(
              0,
              Math.round((checkoutReview.basePriceInr - checkoutReview.prorationCreditEstimateInr) * 100) / 100
            );
            const taxAmt = gstRatePct > 0 ? Math.round(subtotal * (gstRatePct / 100) * 100) / 100 : 0;
            const totalPayable = Math.round((subtotal + taxAmt) * 100) / 100;
            return (
              <div style={{ display: 'grid', gap: 10, fontSize: 13 }}>
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: 'var(--color-surface-elevated)',
                    border: '1px solid var(--color-border)',
                    display: 'grid',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Selected Item</span>
                    <strong>{checkoutReview.title}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Billing Frequency</span>
                    <strong style={{ textTransform: 'capitalize' }}>{cycle}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Configured Base Price</span>
                    <span>{formatINR(checkoutReview.basePriceInr)}</span>
                  </div>
                  {checkoutReview.prorationCreditEstimateInr > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-success)' }}>
                      <span>Unused Period Credit (Estimated)</span>
                      <span>-{formatINR(checkoutReview.prorationCreditEstimateInr)}</span>
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Tax / GST ({gstRatePct}%)</span>
                    <span>{formatINR(taxAmt)}</span>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      paddingTop: 8,
                      borderTop: '1px solid var(--color-border)',
                      fontSize: 15,
                    }}
                  >
                    <strong>Total Payable</strong>
                    <strong>{formatINR(totalPayable)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--os-muted)' }}>
                    <span>Payment Method</span>
                    <span>Razorpay Checkout (UPI, Cards, NetBanking, Wallets)</span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--os-muted)' }}>
                  <ShieldCheck size={14} color="var(--color-secondary)" />
                  <span>
                    Billing Terms: Plan renews on your chosen {cycle} cycle unless cancelled before renewal date. Subscription activates only after backend Razorpay HMAC &amp; amount verification.
                  </span>
                </div>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="os-btn os-btn-primary"
                    disabled={checkoutBusy !== null}
                    onClick={() => void launchRazorpayFlow(checkoutReview)}
                  >
                    <CreditCard size={14} />
                    {checkoutBusy ? 'Connecting to Razorpay...' : `Proceed to Razorpay (${formatINR(totalPayable)})`}
                  </button>
                  <button
                    type="button"
                    className="os-btn"
                    onClick={() => setCheckoutReview(null)}
                    disabled={checkoutBusy !== null}
                  >
                    Edit Selection
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Add-ons Marketplace & Active Workspace Add-ons */}
      <div className="os-card" style={{ marginBottom: 18 }} data-testid="subscription-addons-panel">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            marginBottom: 12,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h2 className="os-card-title" style={{ margin: 0 }}>
              <PackagePlus size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Capacity &amp; Feature Add-ons
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--os-muted)' }}>
              Add staff seats, additional outlets, storage, or unlocked modules cleanly without
              changing your core plan tier.
            </p>
          </div>
          {restaurantAddons.filter((ra) => ra.status === 'active').length > 0 && (
            <span className="os-badge green">
              {restaurantAddons.filter((ra) => ra.status === 'active').length} Active Add-on(s)
            </span>
          )}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
            gap: 12,
          }}
        >
          {addonsCatalog
            .filter((a) => a.isActive)
            .map((addon) => {
              const eligible =
                !currentPlan ||
                addon.applicablePlanSlugs.length === 0 ||
                addon.applicablePlanSlugs.includes(currentPlan.id);
              const activePurchased = restaurantAddons.find(
                (ra) => ra.addonId === addon.id && ra.status === 'active'
              );
              const addonPrice =
                cycle === 'annual' ? addon.annualPriceInr : addon.monthlyPriceInr;
              const qty = addonQuantities[addon.slug] || 1;

              return (
                <div
                  key={addon.id}
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    border: `1px solid ${activePurchased ? 'var(--color-secondary-border)' : 'var(--color-border)'}`,
                    background: 'var(--color-background-secondary)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <strong style={{ fontSize: 14, color: 'var(--os-teal)' }}>{addon.name}</strong>
                    {activePurchased ? (
                      <span className="os-badge green">Active (x{activePurchased.quantity})</span>
                    ) : (
                      <span className="os-badge">
                        {formatINR(addonPrice)}
                        {addon.isRecurring ? (cycle === 'annual' ? '/yr' : '/mo') : ' one-time'}
                      </span>
                    )}
                  </div>
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--os-text-soft)', flex: 1 }}>
                    {addon.description}
                  </p>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    {addon.maxQuantityPerRestaurant > 1 && (
                      <input
                        type="number"
                        min={1}
                        max={addon.maxQuantityPerRestaurant}
                        value={qty}
                        onChange={(e) =>
                          setAddonQuantities((prev) => ({
                            ...prev,
                            [addon.slug]: Math.max(
                              1,
                              Math.min(addon.maxQuantityPerRestaurant, Number(e.target.value) || 1)
                            ),
                          }))
                        }
                        style={{ width: 58, padding: '6px 8px', borderRadius: 8 }}
                        aria-label={`Quantity for ${addon.name}`}
                      />
                    )}
                    <button
                      type="button"
                      className="os-btn os-btn-primary"
                      style={{ flex: 1, fontSize: 12.5 }}
                      disabled={!eligible || checkoutBusy === `addon:${addon.slug}`}
                      onClick={() => void handlePurchaseAddon(addon)}
                    >
                      <Sparkles size={13} />
                      {!eligible
                        ? 'Requires Higher Plan'
                        : checkoutBusy === `addon:${addon.slug}`
                          ? 'Starting Checkout...'
                          : `Add (${formatINR(addonPrice * qty)})`}
                    </button>
                  </div>
                </div>
              );
            })}
        </div>
      </div>

      {/* Invoices & Lifecycle Audit */}
      <div className="os-grid-2" style={{ gap: 16 }}>
        <div className="os-card">
          <h2 className="os-card-title" style={{ marginBottom: 12 }}>
            SaaS Subscription &amp; Add-on Invoices
          </h2>
          {restInvoices.length === 0 ? (
            <div className="os-empty-state">No paid SaaS plan invoices recorded yet.</div>
          ) : (
            <div className="os-table-wrap">
              <table className="os-table">
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Type / Plan</th>
                    <th>Amount</th>
                    <th>Issued</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {restInvoices.map((inv) => (
                    <tr key={inv.id}>
                      <td>
                        <code>{inv.reference}</code>
                      </td>
                      <td style={{ textTransform: 'capitalize' }}>
                        {inv.invoiceType || 'subscription'} · {inv.planId} ({inv.billingCycle})
                      </td>
                      <td>
                        <strong>{formatINR(inv.amountInr)}</strong>
                      </td>
                      <td>{inv.issuedAt}</td>
                      <td>
                        <span
                          className={`os-badge ${inv.status === 'Paid' ? 'green' : inv.status === 'Failed' ? 'red' : ''}`}
                        >
                          {inv.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="os-card">
          <h2 className="os-card-title" style={{ marginBottom: 12 }}>
            Subscription Lifecycle Events
          </h2>
          {subscriptionEvents.length === 0 ? (
            <div className="os-empty-state">No subscription lifecycle events recorded yet.</div>
          ) : (
            <div className="os-table-wrap">
              <table className="os-table">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Transition</th>
                    <th>When</th>
                  </tr>
                </thead>
                <tbody>
                  {subscriptionEvents.slice(0, 12).map((ev) => (
                    <tr key={ev.id}>
                      <td>
                        <strong style={{ textTransform: 'capitalize' }}>
                          {ev.eventType.replace(/_/g, ' ')}
                        </strong>
                      </td>
                      <td style={{ fontSize: 12 }}>
                        {ev.fromStatus || '—'} → {ev.toStatus || '—'}
                        {ev.toPlanSlug ? ` (${ev.toPlanSlug})` : ''}
                      </td>
                      <td style={{ fontSize: 12 }}>{ev.createdAt.slice(0, 10)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const ReportsExportsView: FC<{
  activeRestaurant: RestaurantProfile;
  orders: ScanzaOrder[];
  menuItems: MenuItem[];
  transactions: TransactionRecord[];
  onNotify: (msg: string) => void;
}> = ({ activeRestaurant, orders, menuItems, transactions, onNotify }) => {
  const totalRevenue = orders.reduce((s, o) => s + o.total, 0);
  const settledTx = transactions.filter((t) => t.status === 'Paid').reduce((s, t) => s + t.amount, 0);

  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">Reports &amp; Exports</h1>
          <p className="os-page-sub">Download audit-ready CSV exports scoped to {activeRestaurant.name}</p>
        </div>
      </div>

      <div className="os-grid-3">
        <div className="os-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--color-primary)', fontWeight: 700, marginBottom: 8 }}>
            <FileSpreadsheet size={18} /> Full Orders Ledger
          </div>
          <p style={{ fontSize: 13, color: 'var(--os-text-soft)', margin: '0 0 14px' }}>
            {orders.length} orders · Total value {formatINR(totalRevenue)}.
          </p>
          <button
            type="button"
            className="os-btn os-btn-primary"
            onClick={() => {
              downloadCSV(
                `${activeRestaurant.slug}-orders-report.csv`,
                ['Order #', 'Table', 'Guest', 'Type', 'Status', 'Subtotal', 'Tax', 'Total', 'Payment'],
                orders.map((o) => [
                  o.orderNumber,
                  o.tableNumber,
                  o.customerName,
                  o.orderType,
                  o.status,
                  o.subtotal,
                  o.tax,
                  o.total,
                  o.paymentStatus,
                ])
              );
              onNotify('Downloaded orders report CSV.');
            }}
          >
            <Download size={14} /> Export Orders CSV
          </button>
        </div>

        <div className="os-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--color-secondary)', fontWeight: 700, marginBottom: 8 }}>
            <FileSpreadsheet size={18} /> Menu Catalog &amp; Velocity
          </div>
          <p style={{ fontSize: 13, color: 'var(--os-text-soft)', margin: '0 0 14px' }}>
            {menuItems.length} dishes tracked with availability &amp; weekly order velocity.
          </p>
          <button
            type="button"
            className="os-btn os-btn-primary"
            onClick={() => {
              downloadCSV(
                `${activeRestaurant.slug}-menu-report.csv`,
                ['Dish', 'Price', 'Dietary', 'Available', 'Orders This Week', 'Prep Mins'],
                menuItems.map((m) => [
                  m.name,
                  m.price,
                  m.dietary,
                  m.available ? 'Yes' : 'No',
                  m.ordersThisWeek,
                  m.prepTimeMins,
                ])
              );
              onNotify('Downloaded menu performance CSV.');
            }}
          >
            <Download size={14} /> Export Menu CSV
          </button>
        </div>

        <div className="os-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--color-highlight)', fontWeight: 700, marginBottom: 8 }}>
            <FileSpreadsheet size={18} /> Payments Reconciliation
          </div>
          <p style={{ fontSize: 13, color: 'var(--os-text-soft)', margin: '0 0 14px' }}>
            {transactions.length} transactions · Settled total {formatINR(settledTx)}.
          </p>
          <button
            type="button"
            className="os-btn os-btn-primary"
            onClick={() => {
              downloadCSV(
                `${activeRestaurant.slug}-payments-report.csv`,
                ['Ref', 'Order #', 'Table', 'Method', 'Amount', 'Tax', 'Status', 'Timestamp'],
                transactions.map((t) => [
                  t.reference,
                  t.orderNumber,
                  t.tableNumber,
                  t.method,
                  t.amount,
                  t.tax,
                  t.status,
                  t.timestamp,
                ])
              );
              onNotify('Downloaded payments CSV.');
            }}
          >
            <Download size={14} /> Export Payments CSV
          </button>
        </div>
      </div>
    </div>
  );
};

export const SupportTicketsView: FC<{
  activeRestaurant: RestaurantProfile;
  tickets: SupportTicket[];
  onSubmitTicket: (input: {
    subject: string;
    category: SupportTicket['category'];
    priority: SupportTicket['priority'];
    message: string;
  }) => void;
}> = ({ activeRestaurant, tickets, onSubmitTicket }) => {
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<SupportTicket['category']>('Technical');
  const [priority, setPriority] = useState<SupportTicket['priority']>('Medium');
  const [message, setMessage] = useState('');
  const [sentNotice, setSentNotice] = useState(false);

  const restTickets = tickets.filter((t) => t.restaurantId === activeRestaurant.id);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) return;
    onSubmitTicket({ subject, category, priority, message });
    setSubject('');
    setMessage('');
    setSentNotice(true);
    window.setTimeout(() => setSentNotice(false), 3000);
  };

  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">Help &amp; Support</h1>
          <p className="os-page-sub">
            Submit requests directly to the SCANZA Platform Admin team and track responses
          </p>
        </div>
      </div>

      <div className="os-grid-2">
        <form className="os-card" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, color: 'var(--color-primary)' }}>
            <LifeBuoy size={17} /> Submit Support Ticket
          </div>
          {sentNotice && (
            <div style={{ padding: 10, borderRadius: 10, background: 'var(--color-success-soft)', border: '1px solid var(--color-success-border)', color: 'var(--color-success)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={15} /> Ticket submitted to Platform Admin queue.
            </div>
          )}
          <div className="os-field">
            <label>Subject</label>
            <input
              className="os-input"
              required
              placeholder="e.g., Need custom A5 table standee QR layout"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </div>
          <div className="os-form-grid">
            <div className="os-field">
              <label>Category</label>
              <select
                className="os-select"
                value={category}
                onChange={(e) => setCategory(e.target.value as SupportTicket['category'])}
              >
                <option value="Technical">Technical</option>
                <option value="QR & Menu">QR &amp; Menu</option>
                <option value="Billing & Subscription">Billing &amp; Subscription</option>
                <option value="Onboarding">Onboarding</option>
                <option value="Moderation">Moderation</option>
              </select>
            </div>
            <div className="os-field">
              <label>Priority</label>
              <select
                className="os-select"
                value={priority}
                onChange={(e) => setPriority(e.target.value as SupportTicket['priority'])}
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
              </select>
            </div>
          </div>
          <div className="os-field">
            <label>Message</label>
            <textarea
              className="os-textarea"
              required
              placeholder="Describe the issue or request clearly..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </div>
          <button type="submit" className="os-btn os-btn-primary">
            <Send size={14} /> Submit Ticket
          </button>
        </form>

        <div className="os-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 className="os-card-title">Your Tickets ({restTickets.length})</h2>
          {restTickets.length === 0 ? (
            <div className="os-empty-state">No support tickets submitted by this restaurant yet.</div>
          ) : (
            restTickets.map((tkt) => (
              <div
                key={tkt.id}
                style={{
                  padding: 12,
                  borderRadius: 10,
                  border: '1px solid var(--os-border)',
                  background: 'var(--os-bg)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <strong>{tkt.subject}</strong>
                  <span
                    className={`os-badge ${
                      tkt.status === 'resolved'
                        ? 'green'
                        : tkt.status === 'in_progress'
                          ? 'lime'
                          : 'amber'
                    }`}
                  >
                    {tkt.status.replace('_', ' ')}
                  </span>
                </div>
                <p style={{ margin: '6px 0', fontSize: 12.5, color: 'var(--os-text-soft)' }}>
                  {tkt.message}
                </p>
                {tkt.adminReply && (
                  <div
                    style={{
                      padding: 8,
                      borderRadius: 8,
                      background: 'var(--color-surface-elevated)',
                      color: 'var(--color-text-primary)',
                      border: '1px solid var(--color-border)',
                      fontSize: 12,
                    }}
                  >
                    <strong>Platform Reply:</strong> {tkt.adminReply}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
