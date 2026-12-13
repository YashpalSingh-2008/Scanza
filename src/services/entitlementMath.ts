import type {
  AddonConfig,
  PlanFeatureMapping,
  ResourceLimitKey,
  RestaurantAddonRecord,
  RestaurantSubscription,
  SubscriptionEntitlementsSnapshot,
  SubscriptionFeatureKey,
  SubscriptionPlanConfig,
  SubscriptionStatus,
} from '../types/scanza';

export const RESOURCE_LIMIT_LABELS: Record<ResourceLimitKey, { label: string; unit: string }> = {
  max_tables: { label: 'Dining Tables', unit: 'tables' },
  max_monthly_orders: { label: 'Monthly Orders', unit: 'orders / mo' },
  max_staff: { label: 'Staff Seats', unit: 'seats' },
  max_outlets: { label: 'Restaurant Outlets', unit: 'outlets' },
  max_storage_mb: { label: 'Media Storage', unit: 'MB' },
  max_menu_items: { label: 'Menu Items', unit: 'items' },
  max_reservations: { label: 'Active Reservations', unit: 'reservations' },
};

export function isStatusOperational(status: SubscriptionStatus | string | null | undefined): boolean {
  return status === 'trial' || status === 'trialing' || status === 'active' || status === 'grace_period';
}

export function resolveEffectiveStatus(
  sub: RestaurantSubscription | null | undefined,
  plan?: SubscriptionPlanConfig | null,
  platformSuspended = false
): SubscriptionStatus {
  if (platformSuspended || sub?.status === 'suspended') return 'suspended';
  if (!sub) return 'expired';
  const now = Date.now();
  const periodEndMs = sub.currentPeriodEnd ? new Date(sub.currentPeriodEnd).getTime() : 0;

  if (sub.status === 'trial') {
    const trialEndMs = sub.trialEndsAt ? new Date(sub.trialEndsAt).getTime() : periodEndMs;
    if (trialEndMs > 0 && trialEndMs <= now) return 'expired';
    return 'trial';
  }

  if (sub.status === 'grace_period') {
    const graceDays = Math.max(0, sub.graceDaysOverride ?? plan?.gracePeriodDays ?? 5);
    const graceEndMs = sub.gracePeriodEndsAt
      ? new Date(sub.gracePeriodEndsAt).getTime()
      : periodEndMs + graceDays * 86400 * 1000;
    return graceEndMs > now ? 'grace_period' : 'past_due';
  }

  if (sub.status === 'active') {
    if (periodEndMs > 0 && periodEndMs <= now) {
      if (sub.cancelAtPeriodEnd) return 'cancelled';
      const graceDays = Math.max(0, sub.graceDaysOverride ?? plan?.gracePeriodDays ?? 5);
      if (graceDays > 0 && periodEndMs + graceDays * 86400 * 1000 > now) {
        return 'grace_period';
      }
      return 'past_due';
    }
    return 'active';
  }

  return sub.status;
}

export function mergeEffectiveFeatures(
  planFeatures: SubscriptionFeatureKey[],
  activeAddons: Array<Pick<RestaurantAddonRecord, 'status' | 'grantedFeatureKeys' | 'currentPeriodEnd'>>
): SubscriptionFeatureKey[] {
  const now = Date.now();
  const set = new Set<SubscriptionFeatureKey>(planFeatures);
  for (const ra of activeAddons) {
    if (ra.status !== 'active') continue;
    if (ra.currentPeriodEnd && new Date(ra.currentPeriodEnd).getTime() <= now) continue;
    for (const fk of ra.grantedFeatureKeys || []) {
      set.add(fk);
    }
  }
  return Array.from(set).sort();
}

export function mergeEffectiveLimits(
  plan: SubscriptionPlanConfig | undefined | null,
  activeAddons: Array<Pick<RestaurantAddonRecord, 'status' | 'quantity' | 'resourceDeltas' | 'currentPeriodEnd'>>
): Record<ResourceLimitKey, number | null> {
  const baseLimits: Record<ResourceLimitKey, number | null> = {
    max_tables: plan ? plan.maxTables : 0,
    max_menu_items: plan ? plan.maxMenuItems : 0,
    max_staff: plan ? plan.maxStaff : 0,
    max_monthly_orders: plan ? plan.maxMonthlyOrders : 0,
    max_outlets: plan ? plan.maxOutlets : 0,
    max_storage_mb: plan ? plan.maxStorageMb : 0,
    max_reservations: plan ? plan.maxReservations : 0,
  };

  const now = Date.now();
  for (const ra of activeAddons) {
    if (ra.status !== 'active') continue;
    if (ra.currentPeriodEnd && new Date(ra.currentPeriodEnd).getTime() <= now) continue;
    const qty = Math.max(1, Number(ra.quantity || 1));
    for (const key of Object.keys(baseLimits) as ResourceLimitKey[]) {
      const current = baseLimits[key];
      if (current === null) continue; // Null strictly preserves Unlimited
      const delta = Number(ra.resourceDeltas?.[key] || 0);
      if (delta > 0) {
        baseLimits[key] = current + delta * qty;
      }
    }
  }
  return baseLimits;
}

export function buildLocalEntitlementsSnapshot(params: {
  restaurantId: string;
  subscription: RestaurantSubscription | null;
  plan?: SubscriptionPlanConfig | null;
  planFeaturesMatrix: PlanFeatureMapping[];
  activeAddons: RestaurantAddonRecord[];
  usage?: Partial<SubscriptionEntitlementsSnapshot['usage']>;
  platformSuspended?: boolean;
}): SubscriptionEntitlementsSnapshot {
  const { restaurantId, subscription, plan, planFeaturesMatrix, activeAddons, platformSuspended } = params;
  const effStatus = resolveEffectiveStatus(subscription, plan, Boolean(platformSuspended));
  const operational = isStatusOperational(effStatus);

  const planDbId = plan?.dbId || subscription?.planUuid;
  const basePlanFeatures: SubscriptionFeatureKey[] = plan?.enabledFeatures?.length
    ? plan.enabledFeatures
    : planDbId
      ? planFeaturesMatrix
          .filter((pf) => pf.planId === planDbId && pf.enabled)
          .map((pf) => pf.featureKey)
      : [];

  const now = Date.now();
  const validAddons = activeAddons.filter(
    (ra) =>
      ra.status === 'active' &&
      (!ra.currentPeriodEnd || new Date(ra.currentPeriodEnd).getTime() > now)
  );
  const addonFeatures = Array.from(
    new Set(validAddons.flatMap((a) => a.grantedFeatureKeys || []))
  ) as SubscriptionFeatureKey[];

  const enabledFeatures = operational
    ? mergeEffectiveFeatures(basePlanFeatures, validAddons)
    : [];

  const limits = mergeEffectiveLimits(plan, validAddons);

  const trialEndMs = subscription?.trialEndsAt ? new Date(subscription.trialEndsAt).getTime() : 0;
  const graceEndMs = subscription?.gracePeriodEndsAt
    ? new Date(subscription.gracePeriodEndsAt).getTime()
    : subscription?.currentPeriodEnd
      ? new Date(subscription.currentPeriodEnd).getTime() +
        Math.max(0, subscription.graceDaysOverride ?? plan?.gracePeriodDays ?? 5) * 86400 * 1000
      : 0;

  return {
    restaurantId,
    effectiveStatus: effStatus,
    isOperational: operational,
    isReadOnly: !operational,
    isTrial: effStatus === 'trial',
    inGracePeriod: effStatus === 'grace_period',
    trialDaysLeft:
      effStatus === 'trial' && trialEndMs > now
        ? Math.max(0, Math.ceil((trialEndMs - now) / 86400000))
        : 0,
    graceDaysLeft:
      effStatus === 'grace_period' && graceEndMs > now
        ? Math.max(0, Math.ceil((graceEndMs - now) / 86400000))
        : 0,
    enabledFeatures,
    planFeatures: basePlanFeatures,
    addonFeatures,
    activeAddons: validAddons,
    limits,
    usage: {
      tables: params.usage?.tables ?? 0,
      menu_items: params.usage?.menu_items ?? 0,
      staff: params.usage?.staff ?? 0,
      monthly_orders: params.usage?.monthly_orders ?? 0,
      outlets: params.usage?.outlets ?? 1,
      storage_bytes: params.usage?.storage_bytes ?? 0,
      storage_mb: params.usage?.storage_mb ?? 0,
      reservations: params.usage?.reservations ?? 0,
      billingPeriodStart: params.usage?.billingPeriodStart ?? subscription?.currentPeriodStart ?? null,
      billingPeriodEnd: params.usage?.billingPeriodEnd ?? subscription?.currentPeriodEnd ?? null,
    },
    computedAt: new Date(now).toISOString(),
  };
}

export function hasFeatureEntitlement(
  entitlements: SubscriptionEntitlementsSnapshot | null | undefined,
  featureKey: SubscriptionFeatureKey
): boolean {
  if (!entitlements || !entitlements.isOperational) return false;
  return entitlements.enabledFeatures.includes(featureKey);
}

export interface ResourceQuotaEvaluation {
  allowed: boolean;
  used: number;
  limit: number | null;
  remaining: number | null;
  isUnlimited: boolean;
  percentUsed: number;
  reason?: string;
}

const RESOURCE_USAGE_FIELD_MAP: Record<ResourceLimitKey, keyof SubscriptionEntitlementsSnapshot['usage']> = {
  max_tables: 'tables',
  max_menu_items: 'menu_items',
  max_staff: 'staff',
  max_monthly_orders: 'monthly_orders',
  max_outlets: 'outlets',
  max_storage_mb: 'storage_mb',
  max_reservations: 'reservations',
};

export function checkResourceLimit(
  entitlements: SubscriptionEntitlementsSnapshot | null | undefined,
  limitKey: ResourceLimitKey,
  increment = 1
): ResourceQuotaEvaluation {
  if (!entitlements || !entitlements.isOperational) {
    return {
      allowed: false,
      used: 0,
      limit: 0,
      remaining: 0,
      isUnlimited: false,
      percentUsed: 100,
      reason: 'Subscription is inactive or suspended. Renew to create resources.',
    };
  }

  const usageField = RESOURCE_USAGE_FIELD_MAP[limitKey];
  const rawUsed = Number(entitlements.usage[usageField] ?? 0);
  const limit = entitlements.limits[limitKey];

  if (limit === null || limit === undefined) {
    return {
      allowed: true,
      used: rawUsed,
      limit: null,
      remaining: null,
      isUnlimited: true,
      percentUsed: 0,
    };
  }

  const remaining = Math.max(0, limit - rawUsed);
  const allowed = rawUsed + Math.max(1, increment) <= limit;
  const percentUsed = limit <= 0 ? 100 : Math.min(100, Math.round((rawUsed / limit) * 100));
  const meta = RESOURCE_LIMIT_LABELS[limitKey];

  return {
    allowed,
    used: rawUsed,
    limit,
    remaining,
    isUnlimited: false,
    percentUsed,
    reason: allowed
      ? undefined
      : `${meta.label} limit reached (${rawUsed}/${limit} ${meta.unit}). Upgrade your plan or purchase capacity add-ons.`,
  };
}

export function suggestMinimumUpgradePlan(params: {
  plans: SubscriptionPlanConfig[];
  planFeatures: PlanFeatureMapping[];
  currentPlanSlug?: string;
  requiredFeature?: SubscriptionFeatureKey;
  resourceKey?: ResourceLimitKey;
  neededCapacity?: number;
}): SubscriptionPlanConfig | null {
  const { plans, planFeatures, currentPlanSlug, requiredFeature, resourceKey, neededCapacity } = params;
  const candidates = plans
    .filter((p) => p.active && !p.archivedAt && p.id !== currentPlanSlug)
    .sort((a, b) => a.monthlyPriceInr - b.monthlyPriceInr || a.displayOrder - b.displayOrder);

  for (const plan of candidates) {
    if (requiredFeature) {
      const enabledViaPlan =
        plan.enabledFeatures?.includes(requiredFeature) ||
        (plan.dbId && planFeatures.some((pf) => pf.planId === plan.dbId && pf.featureKey === requiredFeature && pf.enabled));
      if (!enabledViaPlan) continue;
    }
    if (resourceKey) {
      const lim =
        resourceKey === 'max_tables'
          ? plan.maxTables
          : resourceKey === 'max_menu_items'
            ? plan.maxMenuItems
            : resourceKey === 'max_staff'
              ? plan.maxStaff
              : resourceKey === 'max_monthly_orders'
                ? plan.maxMonthlyOrders
                : resourceKey === 'max_outlets'
                  ? plan.maxOutlets
                  : resourceKey === 'max_storage_mb'
                    ? plan.maxStorageMb
                    : plan.maxReservations;
      if (lim !== null && neededCapacity !== undefined && lim < neededCapacity) continue;
    }
    return plan;
  }
  return null;
}

export function findApplicableAddonForNeed(params: {
  addons: AddonConfig[];
  currentPlanSlug?: string;
  requiredFeature?: SubscriptionFeatureKey;
  resourceKey?: ResourceLimitKey;
}): AddonConfig | null {
  const { addons, currentPlanSlug, requiredFeature, resourceKey } = params;
  return (
    addons.find((addon) => {
      if (!addon.isActive) return false;
      if (
        currentPlanSlug &&
        addon.applicablePlanSlugs.length > 0 &&
        !addon.applicablePlanSlugs.includes(currentPlanSlug)
      ) {
        return false;
      }
      if (requiredFeature && addon.grantedFeatureKeys.includes(requiredFeature)) return true;
      if (resourceKey && Number(addon.resourceDeltas[resourceKey] || 0) > 0) return true;
      return false;
    }) || null
  );
}
