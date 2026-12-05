import type {
  BillingCycle,
  RestaurantProfile,
  RestaurantSubscription,
  SubscriptionPlanConfig,
  SubscriptionPlanId,
  SubscriptionStatus,
} from '../types/scanza';

export const DEFAULT_PLAN_CONFIGS: SubscriptionPlanConfig[] = [
  {
    id: 'starter',
    name: 'Starter',
    tagline: 'Single-outlet dining rooms adopting QR ordering and live kitchen tickets.',
    monthlyPriceInr: 1499,
    annualPriceInr: 14390,
    maxTables: 15,
    maxMenuItems: 120,
    maxStaff: 12,
    trialDays: 14,
    active: true,
    features: [
      'Up to 15 active QR tables',
      'Digital menu & category manager',
      'Live Kitchen Display System (KDS)',
      'Waiter alerts & table status board',
      'Verified order reviews',
    ],
  },
  {
    id: 'growth',
    name: 'Growth',
    tagline: 'Full floor orchestration for high-volume restaurants, cafes, and bistros.',
    monthlyPriceInr: 3499,
    annualPriceInr: 33590,
    maxTables: 60,
    maxMenuItems: null,
    maxStaff: 45,
    trialDays: 14,
    highlighted: true,
    active: true,
    features: [
      'Up to 60 QR tables & multi-zone floor',
      'Unlimited menu items, variants & add-ons',
      'KDS + Waiter + Staff Roster & Shifts',
      'Revenue analytics, CSV reports & CRM',
      'Priority onboarding & menu scheduling',
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    tagline: 'High-capacity hospitality groups needing custom controls & dedicated support.',
    monthlyPriceInr: 6999,
    annualPriceInr: 67190,
    maxTables: null,
    maxMenuItems: null,
    maxStaff: null,
    trialDays: 14,
    active: true,
    features: [
      'Unlimited tables, menu items & staff seats',
      'Advanced demand forecasting & insights',
      'Custom SLA, branding & dedicated support',
      'Bulk QR export & compliance audit logs',
      'Dedicated account specialist',
    ],
  },
];

export type GatedOperationalFeature =
  | 'tables'
  | 'categories'
  | 'menu'
  | 'qr'
  | 'ordering'
  | 'staff'
  | 'general';

export interface SubscriptionEntitlementResult {
  allowed: boolean;
  status: SubscriptionStatus | 'none';
  planId: SubscriptionPlanId | null;
  planName: string;
  reason?: string;
  detail?: string;
  daysRemaining?: number;
}

export function getPlanConfig(
  planId: SubscriptionPlanId,
  plans: SubscriptionPlanConfig[] = DEFAULT_PLAN_CONFIGS
): SubscriptionPlanConfig {
  return plans.find((p) => p.id === planId) || DEFAULT_PLAN_CONFIGS[1];
}

export function computePlanPriceInr(
  planId: SubscriptionPlanId,
  cycle: BillingCycle,
  plans: SubscriptionPlanConfig[] = DEFAULT_PLAN_CONFIGS
): number {
  const plan = getPlanConfig(planId, plans);
  return cycle === 'annual' ? plan.annualPriceInr : plan.monthlyPriceInr;
}

export function isSubscriptionActiveOrTrial(sub?: RestaurantSubscription): boolean {
  if (!sub) return false;
  if (sub.status === 'active') {
    const periodEndMs = Date.parse(sub.currentPeriodEnd);
    return Number.isNaN(periodEndMs) ? true : periodEndMs > Date.now();
  }
  if (sub.status === 'trial') {
    const trialEndMs = Date.parse(sub.trialEndsAt || sub.currentPeriodEnd);
    return Number.isNaN(trialEndMs) ? true : trialEndMs > Date.now();
  }
  return false;
}

export function checkSubscriptionEntitlement(params: {
  restaurant?: RestaurantProfile;
  subscription?: RestaurantSubscription;
  feature?: GatedOperationalFeature;
  plans?: SubscriptionPlanConfig[];
  currentCounts?: { tables?: number; menuItems?: number; staff?: number };
}): SubscriptionEntitlementResult {
  const { restaurant, subscription, feature = 'general', plans, currentCounts } = params;

  if (restaurant?.platformSuspended) {
    return {
      allowed: false,
      status: subscription?.status || 'cancelled',
      planId: subscription?.planId || null,
      planName: subscription ? getPlanConfig(subscription.planId, plans).name : 'Suspended',
      reason: 'Restaurant Workspace Suspended',
      detail:
        'This restaurant has been suspended by the SCANZA platform administrator. Contact support to restore access.',
    };
  }

  if (!subscription) {
    return {
      allowed: false,
      status: 'none',
      planId: null,
      planName: 'No Plan Selected',
      reason: 'Active Subscription Required',
      detail:
        'Select a SCANZA subscription plan (14-day free trial or paid plan) before creating tables, categories, menu items, or QR codes.',
    };
  }

  const plan = getPlanConfig(subscription.planId, plans);

  if (subscription.status === 'cancelled' || subscription.status === 'expired' || subscription.status === 'past_due') {
    const labelMap: Record<'cancelled' | 'expired' | 'past_due', string> = {
      cancelled: 'Subscription Cancelled',
      expired: 'Subscription Expired',
      past_due: 'Payment Past Due',
    };
    return {
      allowed: false,
      status: subscription.status,
      planId: subscription.planId,
      planName: plan.name,
      reason: labelMap[subscription.status],
      detail:
        'Operational creation and QR ordering are paused until you renew or reactivate your subscription. All existing data remains safely preserved.',
    };
  }

  const endRef =
    subscription.status === 'trial'
      ? subscription.trialEndsAt || subscription.currentPeriodEnd
      : subscription.currentPeriodEnd;
  const endMs = Date.parse(endRef);
  const daysRemaining = Number.isNaN(endMs)
    ? 14
    : Math.max(0, Math.ceil((endMs - Date.now()) / (24 * 60 * 60 * 1000)));

  if (!Number.isNaN(endMs) && endMs <= Date.now()) {
    return {
      allowed: false,
      status: 'expired',
      planId: subscription.planId,
      planName: plan.name,
      reason: 'Subscription Period Ended',
      detail:
        'Your trial or billing period has ended. Renew your plan to unlock table, menu, QR, and ordering operations.',
      daysRemaining: 0,
    };
  }

  if (feature === 'tables' && plan.maxTables !== null && (currentCounts?.tables ?? 0) >= plan.maxTables) {
    return {
      allowed: false,
      status: subscription.status,
      planId: subscription.planId,
      planName: plan.name,
      reason: `${plan.name} Table Limit Reached (${plan.maxTables})`,
      detail: `Upgrade to a higher plan to add more than ${plan.maxTables} tables.`,
      daysRemaining,
    };
  }

  if (feature === 'menu' && plan.maxMenuItems !== null && (currentCounts?.menuItems ?? 0) >= plan.maxMenuItems) {
    return {
      allowed: false,
      status: subscription.status,
      planId: subscription.planId,
      planName: plan.name,
      reason: `${plan.name} Menu Limit Reached (${plan.maxMenuItems})`,
      detail: `Upgrade your plan to list more than ${plan.maxMenuItems} menu items.`,
      daysRemaining,
    };
  }

  return {
    allowed: true,
    status: subscription.status,
    planId: subscription.planId,
    planName: plan.name,
    daysRemaining,
  };
}
