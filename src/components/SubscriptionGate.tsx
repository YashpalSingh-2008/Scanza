import type { ReactNode } from 'react';
import { CreditCard, Lock, RefreshCw, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { checkSubscriptionEntitlement, type GatedOperationalFeature } from '../services/plansService';
import { useScanzaStore } from '../store/scanzaStore';

interface SubscriptionGateProps {
  restaurantId: string;
  feature: GatedOperationalFeature;
  onOpenBilling?: () => void;
  compact?: boolean;
  children: ReactNode;
}

/**
 * Enforces mandatory subscription eligibility before allowing operational creation/management
 * (tables, categories, menu items, QR codes, or ordering).
 * Preserves existing data cleanly when a plan expires or is cancelled.
 */
export function SubscriptionGate({
  restaurantId,
  feature,
  onOpenBilling,
  compact = false,
  children,
}: SubscriptionGateProps) {
  const {
    state,
    getSubscriptionForRestaurant,
    getTablesForRestaurant,
    getMenuItemsForRestaurant,
    getStaffForRestaurant,
    renewSubscription,
  } = useScanzaStore();

  const restaurant = state.restaurants.find((r) => r.id === restaurantId);
  const subscription = getSubscriptionForRestaurant(restaurantId);

  const result = checkSubscriptionEntitlement({
    restaurant,
    subscription,
    feature,
    plans: state.subscriptionPlans,
    currentCounts: {
      tables: getTablesForRestaurant(restaurantId).length,
      menuItems: getMenuItemsForRestaurant(restaurantId).length,
      staff: getStaffForRestaurant(restaurantId).length,
    },
  });

  if (result.allowed) {
    return <>{children}</>;
  }

  return (
    <div
      data-testid={`subscription-gate-${feature}`}
      style={{
        background: 'linear-gradient(135deg, #ffffff 0%, #fdf2f0 100%)',
        border: '1.5px solid rgba(239, 132, 120, 0.55)',
        borderRadius: 16,
        padding: compact ? 16 : 24,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        boxShadow: '0 8px 24px rgba(14, 36, 34, 0.06)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: 11,
            background: '#006159',
            color: '#ffffff',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <Lock size={18} />
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: compact ? 14.5 : 16, color: '#0e2422' }}>
              {result.reason}
            </strong>
            <span
              style={{
                padding: '2px 9px',
                borderRadius: 999,
                background: '#ef8478',
                color: '#0e2422',
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
              }}
            >
              {result.status === 'none' ? 'Unassigned' : result.status}
            </span>
          </div>
          <p style={{ margin: '5px 0 0', fontSize: 13.5, color: '#435755', lineHeight: 1.5 }}>
            {result.detail}
          </p>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        {onOpenBilling ? (
          <button
            type="button"
            className="os-btn os-btn-primary"
            onClick={onOpenBilling}
          >
            <CreditCard size={14} />
            View Plans &amp; Subscribe
          </button>
        ) : (
          <Link
            to="/onboarding"
            className="os-btn os-btn-primary"
            style={{ textDecoration: 'none' }}
          >
            <Sparkles size={14} />
            View Plans
          </Link>
        )}

        {subscription &&
          ['cancelled', 'expired', 'past_due'].includes(subscription.status) &&
          !restaurant?.platformSuspended && (
            <button
              type="button"
              className="os-btn"
              onClick={() => renewSubscription(restaurantId)}
            >
              <RefreshCw size={14} />
              Renew {result.planName} Plan
            </button>
          )}
      </div>
    </div>
  );
}
