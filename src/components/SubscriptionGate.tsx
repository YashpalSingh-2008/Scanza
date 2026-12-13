import type { ReactNode } from 'react';
import { CreditCard, Lock, PlusCircle, RefreshCw, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { entitlementService } from '../services/entitlementService';
import { checkSubscriptionEntitlement, type GatedOperationalFeature } from '../services/plansService';
import { useScanzaStore } from '../store/scanzaStore';
import type { ResourceLimitKey, SubscriptionFeatureKey } from '../types/scanza';

interface SubscriptionGateProps {
  restaurantId: string;
  feature?: GatedOperationalFeature;
  requiredFeature?: SubscriptionFeatureKey;
  resource?: ResourceLimitKey | 'tables' | 'menuItems' | 'staff' | 'monthlyOrders' | 'outlets' | 'storageMb' | 'reservations';
  onOpenBilling?: () => void;
  compact?: boolean;
  children: ReactNode;
}

/**
 * Centralized UX enforcement wrapper powered by `activeEntitlements`.
 * Preserves existing tenant records cleanly and presents actionable plan upgrade or add-on CTAs.
 */
export function SubscriptionGate({
  restaurantId,
  feature,
  requiredFeature,
  resource,
  onOpenBilling,
  compact = false,
  children,
}: SubscriptionGateProps) {
  const {
    state,
    activeEntitlements,
    planFeaturesMatrix,
    addonsCatalog,
    subscriptionFeatures,
    getSubscriptionForRestaurant,
    renewSubscription,
  } = useScanzaStore();

  const restaurant = state.restaurants.find((r) => r.id === restaurantId);
  const subscription = getSubscriptionForRestaurant(restaurantId);
  const entitlements =
    activeEntitlements.restaurantId === restaurantId ? activeEntitlements : undefined;

  const result = checkSubscriptionEntitlement({
    restaurant,
    subscription,
    entitlements,
    feature,
    requiredFeature,
    resource,
    plans: state.subscriptionPlans,
  });

  if (result.allowed) {
    return <>{children}</>;
  }

  const effectiveStatus = entitlements?.effectiveStatus || subscription?.status || 'none';
  const suggestedPlan = entitlementService.suggestUpgradePlan({
    plans: state.subscriptionPlans,
    planFeatures: planFeaturesMatrix,
    currentPlanSlug: subscription?.planId,
    requiredFeature: result.missingFeature || requiredFeature,
    resourceKey: result.limitKey,
    neededCapacity: result.limit !== null && result.limit !== undefined ? result.limit + 1 : undefined,
  });
  const matchingAddon = entitlementService.findAddonForNeed({
    addons: addonsCatalog,
    currentPlanSlug: subscription?.planId,
    requiredFeature: result.missingFeature || requiredFeature,
    resourceKey: result.limitKey,
  });
  const missingFeatureLabel = result.missingFeature
    ? subscriptionFeatures.find((f) => f.key === result.missingFeature)?.name || result.missingFeature
    : null;

  return (
    <div
      data-testid={`subscription-gate-${feature || requiredFeature || resource || 'general'}`}
      style={{
        background: 'var(--color-surface, #FAF7F5)',
        border: '1.5px solid var(--color-coral-border, rgba(236, 103, 69, 0.52))',
        borderRadius: 16,
        padding: compact ? 16 : 24,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        boxShadow: '0 8px 24px rgba(35, 78, 75, 0.08)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: 11,
            background: 'var(--color-teal, #234E4B)',
            color: 'var(--color-teal-ink, #FAF7F5)',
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
            <strong style={{ fontSize: compact ? 14.5 : 16, color: 'var(--color-text-primary, #234E4B)' }}>
              {missingFeatureLabel
                ? `${missingFeatureLabel} Locked`
                : result.code === 'RESOURCE_LIMIT_REACHED'
                  ? 'Plan Quota Reached'
                  : 'Subscription Action Required'}
            </strong>
            <span
              style={{
                padding: '2px 9px',
                borderRadius: 999,
                background: 'var(--color-coral, #EC6745)',
                color: 'var(--color-coral-ink, #FAF7F5)',
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
              }}
            >
              {effectiveStatus === 'none' ? 'Unassigned' : effectiveStatus.replace('_', ' ')}
            </span>
          </div>
          <p
            style={{
              margin: '6px 0 0',
              fontSize: 13.5,
              color: 'var(--color-text-secondary, #355D5A)',
              lineHeight: 1.5,
            }}
          >
            {result.reason}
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
            {suggestedPlan
              ? `Upgrade to ${suggestedPlan.name} (₹${suggestedPlan.monthlyPriceInr.toLocaleString('en-IN')}/mo)`
              : 'View Plans & Subscribe'}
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

        {matchingAddon && onOpenBilling && (
          <button
            type="button"
            className="os-btn"
            onClick={onOpenBilling}
          >
            <PlusCircle size={14} />
            Add {matchingAddon.name} (₹{matchingAddon.monthlyPriceInr.toLocaleString('en-IN')}/mo)
          </button>
        )}

        {subscription &&
          ['cancelled', 'expired', 'past_due', 'pending_payment'].includes(subscription.status) &&
          !restaurant?.platformSuspended && (
            <button
              type="button"
              className="os-btn"
              onClick={() => renewSubscription(restaurantId)}
            >
              <RefreshCw size={14} />
              Renew {result.planName || subscription.planId} Plan
            </button>
          )}
      </div>
    </div>
  );
}
