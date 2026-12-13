import { getSupabaseClient } from '../lib/supabase';
import type {
  AddonConfig,
  PlanFeatureMapping,
  ResourceLimitKey,
  RestaurantAddonRecord,
  RestaurantSubscription,
  SubscriptionEntitlementsSnapshot,
  SubscriptionFeatureKey,
  SubscriptionPlanConfig,
} from '../types/scanza';
import {
  buildLocalEntitlementsSnapshot,
  checkResourceLimit,
  findApplicableAddonForNeed,
  hasFeatureEntitlement,
  isStatusOperational,
  mergeEffectiveFeatures,
  mergeEffectiveLimits,
  RESOURCE_LIMIT_LABELS,
  resolveEffectiveStatus,
  suggestMinimumUpgradePlan,
  type ResourceQuotaEvaluation,
} from './entitlementMath';
import { formatBackendError, type BackendResult } from './serviceUtils';

export {
  buildLocalEntitlementsSnapshot,
  checkResourceLimit,
  findApplicableAddonForNeed,
  hasFeatureEntitlement,
  isStatusOperational,
  mergeEffectiveFeatures,
  mergeEffectiveLimits,
  RESOURCE_LIMIT_LABELS,
  resolveEffectiveStatus,
  suggestMinimumUpgradePlan,
  type ResourceQuotaEvaluation,
};

interface RpcEntitlementPayload {
  restaurantId: string;
  effectiveStatus: string;
  isOperational: boolean;
  isReadOnly: boolean;
  isTrial: boolean;
  inGracePeriod: boolean;
  trialDaysLeft: number;
  graceDaysLeft: number;
  enabledFeatures: SubscriptionFeatureKey[];
  planFeatures: SubscriptionFeatureKey[];
  addonFeatures: SubscriptionFeatureKey[];
  activeAddons: Array<{
    id: string;
    addonId: string;
    slug: string;
    name: string;
    addonType: AddonConfig['addonType'];
    quantity: number;
    status: RestaurantAddonRecord['status'];
    billingCycle: RestaurantAddonRecord['billingCycle'];
    grantedFeatureKeys: SubscriptionFeatureKey[];
    resourceDeltas: Partial<Record<ResourceLimitKey, number>>;
    startedAt: string | null;
    currentPeriodEnd: string | null;
  }>;
  limits: Record<ResourceLimitKey, number | null>;
  usage: SubscriptionEntitlementsSnapshot['usage'];
  computedAt: string;
}

export const entitlementService = {
  isStatusOperational,
  hasFeature: hasFeatureEntitlement,
  checkLimit: checkResourceLimit,
  suggestUpgradePlan: suggestMinimumUpgradePlan,
  findAddonForNeed: findApplicableAddonForNeed,

  buildSnapshotFromState(params: {
    restaurantId: string;
    subscription: RestaurantSubscription | null;
    plans: SubscriptionPlanConfig[];
    planFeaturesMatrix: PlanFeatureMapping[];
    activeAddons: RestaurantAddonRecord[];
    usage?: Partial<SubscriptionEntitlementsSnapshot['usage']>;
    platformSuspended?: boolean;
  }): SubscriptionEntitlementsSnapshot {
    const plan =
      params.plans.find(
        (p) =>
          (Boolean(p.dbId) &&
            Boolean(params.subscription?.planUuid) &&
            p.dbId === params.subscription?.planUuid) ||
          p.id === params.subscription?.planId
      ) || null;
    return buildLocalEntitlementsSnapshot({
      restaurantId: params.restaurantId,
      subscription: params.subscription,
      plan,
      planFeaturesMatrix: params.planFeaturesMatrix,
      activeAddons: params.activeAddons,
      usage: params.usage,
      platformSuspended: params.platformSuspended,
    });
  },

  async fetchRestaurantEntitlements(
    restaurantId: string
  ): Promise<BackendResult<SubscriptionEntitlementsSnapshot>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('get_restaurant_entitlements', {
        p_restaurant_id: restaurantId,
      });
      if (error || !data) {
        return {
          ok: false,
          error: formatBackendError(error, 'Failed to resolve subscription entitlements.'),
        };
      }
      const p = data as unknown as RpcEntitlementPayload;
      const snapshot: SubscriptionEntitlementsSnapshot = {
        restaurantId: p.restaurantId || restaurantId,
        effectiveStatus: p.effectiveStatus || 'expired',
        isOperational: Boolean(p.isOperational),
        isReadOnly: Boolean(p.isReadOnly),
        isTrial: Boolean(p.isTrial),
        inGracePeriod: Boolean(p.inGracePeriod),
        trialDaysLeft: Number(p.trialDaysLeft ?? 0),
        graceDaysLeft: Number(p.graceDaysLeft ?? 0),
        enabledFeatures: Array.isArray(p.enabledFeatures) ? p.enabledFeatures : [],
        planFeatures: Array.isArray(p.planFeatures) ? p.planFeatures : [],
        addonFeatures: Array.isArray(p.addonFeatures) ? p.addonFeatures : [],
        activeAddons: (p.activeAddons || []).map((a) => ({
          id: a.id,
          restaurantId,
          addonId: a.addonId,
          slug: a.slug,
          name: a.name,
          addonType: a.addonType,
          quantity: Number(a.quantity || 1),
          status: a.status,
          billingCycle: a.billingCycle,
          grantedFeatureKeys: Array.isArray(a.grantedFeatureKeys) ? a.grantedFeatureKeys : [],
          resourceDeltas: a.resourceDeltas || {},
          startedAt: a.startedAt || null,
          currentPeriodEnd: a.currentPeriodEnd || null,
        })),
        limits: {
          max_tables: p.limits?.max_tables ?? null,
          max_menu_items: p.limits?.max_menu_items ?? null,
          max_staff: p.limits?.max_staff ?? null,
          max_monthly_orders: p.limits?.max_monthly_orders ?? null,
          max_outlets: p.limits?.max_outlets ?? null,
          max_storage_mb: p.limits?.max_storage_mb ?? null,
          max_reservations: p.limits?.max_reservations ?? null,
        },
        usage: {
          tables: Number(p.usage?.tables ?? 0),
          menu_items: Number(p.usage?.menu_items ?? 0),
          staff: Number(p.usage?.staff ?? 0),
          monthly_orders: Number(p.usage?.monthly_orders ?? 0),
          outlets: Number(p.usage?.outlets ?? 1),
          storage_bytes: Number(p.usage?.storage_bytes ?? 0),
          storage_mb: Number(p.usage?.storage_mb ?? 0),
          reservations: Number(p.usage?.reservations ?? 0),
          billingPeriodStart: p.usage?.billingPeriodStart || null,
          billingPeriodEnd: p.usage?.billingPeriodEnd || null,
        },
        computedAt: p.computedAt || new Date().toISOString(),
      };
      return { ok: true, data: snapshot };
    } catch (err) {
      return {
        ok: false,
        error: formatBackendError(err, 'Failed to resolve subscription entitlements.'),
      };
    }
  },
};
