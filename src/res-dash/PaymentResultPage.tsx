import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { ScanzaLogo } from '../components/ScanzaLogo';
import { buildRestaurantRoute } from '../services/permissions';
import { paymentService } from '../services/paymentService';
import { useScanzaStore } from '../store/scanzaStore';
import type { SubscriptionInvoice } from '../types/scanza';
import { formatINR } from '../utils/scanzaFormatters';

type PaymentResultState = 'success' | 'processing' | 'failed' | 'cancelled' | 'pending';

function normalizeState(raw: string | null): PaymentResultState {
  switch (raw) {
    case 'success':
    case 'processing':
    case 'failed':
    case 'cancelled':
    case 'pending':
      return raw;
    default:
      return 'pending';
  }
}

export default function PaymentResultPage() {
  const { restaurantSlug } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { activeRestaurant, state, refreshWorkspace, refreshEntitlements } = useScanzaStore();

  const slug = restaurantSlug || activeRestaurant.slug || state.authSession.restaurantSlug;
  const isLiveSession = state.authSession.signedIn && !state.authSession.isDemoSession;

  const initialState = normalizeState(searchParams.get('status'));
  const invoiceId = searchParams.get('invoiceId') || '';
  const orderId = searchParams.get('orderId') || '';
  const paymentId = searchParams.get('paymentId') || '';
  const planName = searchParams.get('plan') || 'Subscription Plan';
  const billingCycle = searchParams.get('cycle') || 'monthly';
  const amountParam = Number(searchParams.get('amount') || 0);
  const taxParam = Number(searchParams.get('tax') || 0);
  const subtotalParam = Number(searchParams.get('subtotal') || 0);
  const modeParam = searchParams.get('mode') === 'live' ? 'live' : 'test';
  const reasonParam = searchParams.get('reason') || '';

  const [resultState, setResultState] = useState<PaymentResultState>(initialState);
  const [invoice, setInvoice] = useState<SubscriptionInvoice | null>(null);
  const [checking, setChecking] = useState(false);

  const reconcileFromServer = async () => {
    if (!isLiveSession || !invoiceId) return;
    setChecking(true);
    const res = await paymentService.fetchInvoiceById(invoiceId, activeRestaurant.name);
    setChecking(false);
    if (!res.ok || !res.data) return;
    setInvoice(res.data);

    // Authoritative DB status always wins over query string claims
    if (res.data.status === 'Paid') {
      setResultState('success');
      await Promise.all([refreshWorkspace(), refreshEntitlements()]);
    } else if (res.data.status === 'Failed') {
      setResultState('failed');
    } else if (initialState === 'success') {
      setResultState('pending');
    }
  };

  useEffect(() => {
    document.title = 'Payment Status · SCANZA Billing';
  }, []);

  useEffect(() => {
    if (!isLiveSession || !invoiceId) return;
    let active = true;
    void paymentService
      .fetchInvoiceById(invoiceId, activeRestaurant.name)
      .then(async (res) => {
        if (!active || !res.ok || !res.data) return;
        setInvoice(res.data);
        if (res.data.status === 'Paid') {
          setResultState('success');
          await Promise.all([refreshWorkspace(), refreshEntitlements()]);
        } else if (res.data.status === 'Failed') {
          setResultState('failed');
        } else if (initialState === 'success') {
          setResultState('pending');
        }
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoiceId, isLiveSession]);

  const dashboardHome = buildRestaurantRoute(slug, 'res-dash');
  const displayAmount = invoice?.amountInr || amountParam;
  const displayReason = invoice?.failureReason || reasonParam;

  const statusMeta: Record<
    PaymentResultState,
    {
      title: string;
      subtitle: string;
      bg: string;
      border: string;
      color: string;
      icon: React.ReactNode;
    }
  > = {
    success: {
      title: 'Payment Verified & Subscription Active',
      subtitle:
        'Your Razorpay payment was cryptographically verified on the server and workspace entitlements are active.',
      bg: 'var(--color-success-soft)',
      border: 'var(--color-success-border)',
      color: 'var(--color-success)',
      icon: <CheckCircle2 size={32} color="var(--color-success)" />,
    },
    processing: {
      title: 'Processing Payment Verification',
      subtitle:
        'We are confirming your Razorpay signature and syncing subscription entitlements with the billing backend.',
      bg: 'var(--color-info-soft)',
      border: 'var(--color-info-border)',
      color: 'var(--color-info)',
      icon: <Loader2 size={32} className="scz-spin" color="var(--color-info)" />,
    },
    pending: {
      title: 'Payment Verification Pending',
      subtitle:
        'Your bank or Razorpay confirmation is still pending. Access activates automatically once webhook or server verification completes.',
      bg: 'var(--color-warning-soft)',
      border: 'var(--color-warning-border)',
      color: 'var(--color-warning)',
      icon: <Clock size={32} color="var(--color-warning)" />,
    },
    failed: {
      title: 'Payment Failed',
      subtitle:
        displayReason ||
        'Razorpay did not capture this payment. Your existing data remains safe and you can retry checkout anytime.',
      bg: 'var(--color-danger-soft)',
      border: 'var(--color-danger-border)',
      color: 'var(--color-danger)',
      icon: <XCircle size={32} color="var(--color-danger)" />,
    },
    cancelled: {
      title: 'Checkout Cancelled',
      subtitle:
        'You closed the Razorpay payment window before completing payment. No charge was captured.',
      bg: 'var(--color-surface-elevated)',
      border: 'var(--color-border-strong)',
      color: 'var(--color-text-secondary)',
      icon: <AlertTriangle size={32} color="var(--color-text-secondary)" />,
    },
  };

  const currentMeta = statusMeta[resultState];

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--color-background)',
        color: 'var(--color-text-primary)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        fontFamily: 'var(--font-sans)',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 560,
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border-strong)',
          borderRadius: 20,
          padding: 28,
          boxShadow: 'var(--shadow-lg)',
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <ScanzaLogo size="sm" subtitle="Billing Status" />
          <span
            className={`scz-badge ${modeParam === 'test' ? 'scz-badge--info' : 'scz-badge--primary'}`}
          >
            {modeParam === 'test' ? 'Razorpay Test Mode' : 'Razorpay Live'}
          </span>
        </div>

        <div
          style={{
            padding: 18,
            borderRadius: 14,
            background: currentMeta.bg,
            border: `1px solid ${currentMeta.border}`,
            display: 'flex',
            gap: 14,
            alignItems: 'flex-start',
          }}
        >
          <div style={{ flexShrink: 0, marginTop: 2 }}>{currentMeta.icon}</div>
          <div>
            <h1 style={{ margin: '0 0 6px', fontSize: 20, color: currentMeta.color }}>
              {currentMeta.title}
            </h1>
            <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, color: 'var(--color-text-secondary)' }}>
              {currentMeta.subtitle}
            </p>
          </div>
        </div>

        <div
          style={{
            padding: 14,
            borderRadius: 12,
            background: 'var(--color-background-secondary)',
            border: '1px solid var(--color-border)',
            display: 'grid',
            gap: 8,
            fontSize: 13,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--color-text-secondary)' }}>Workspace</span>
            <strong>{activeRestaurant.name}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--color-text-secondary)' }}>Plan / Item</span>
            <strong style={{ textTransform: 'capitalize' }}>
              {invoice ? `${invoice.planId} (${billingCycle})` : `${planName} (${billingCycle})`}
            </strong>
          </div>
          {subtotalParam > 0 && taxParam > 0 && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--color-text-secondary)' }}>Subtotal</span>
                <span>{formatINR(subtotalParam)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--color-text-secondary)' }}>GST / Tax</span>
                <span>{formatINR(taxParam)}</span>
              </div>
            </>
          )}
          {displayAmount > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--color-text-secondary)' }}>Total Amount</span>
              <strong>{formatINR(displayAmount)}</strong>
            </div>
          )}
          {(invoice?.reference || paymentId || orderId) && (
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--color-text-secondary)' }}>Payment Reference</span>
              <code>{invoice?.reference || paymentId || orderId}</code>
            </div>
          )}
          {invoiceId && (
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--color-text-secondary)' }}>Invoice ID</span>
              <code>{invoiceId.slice(0, 12)}</code>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--color-text-muted)' }}>
          <ShieldCheck size={14} color="var(--color-secondary)" />
          Subscriptions activate only after server-side Razorpay signature &amp; amount verification.
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {(resultState === 'pending' || resultState === 'processing') && invoiceId && (
            <button
              type="button"
              onClick={() => void reconcileFromServer()}
              disabled={checking}
              className="scz-btn scz-btn--md scz-btn--secondary"
              style={{ flex: 1, minWidth: 160 }}
            >
              <RefreshCw size={14} /> {checking ? 'Checking...' : 'Check Live Status'}
            </button>
          )}

          {(resultState === 'failed' || resultState === 'cancelled') && (
            <button
              type="button"
              onClick={() => navigate(`${dashboardHome}?section=subscription`)}
              className="scz-btn scz-btn--md scz-btn--primary"
              style={{ flex: 1, minWidth: 160 }}
            >
              <CreditCard size={15} /> Retry Billing &amp; Plans
            </button>
          )}

          <button
            type="button"
            onClick={() => navigate(dashboardHome)}
            className="scz-btn scz-btn--md scz-btn--primary"
            style={{ flex: 1, minWidth: 160 }}
          >
            <ArrowLeft size={15} /> Return to Dashboard
          </button>
        </div>
      </div>
    </div>
  );
}
