import type {
  BillingCycle,
  ResourceLimitKey,
  RestaurantProfile,
  RestaurantSubscription,
  SubscriptionEntitlementsSnapshot,
  SubscriptionFeatureDef,
  SubscriptionFeatureKey,
  SubscriptionPlanConfig,
  SubscriptionPlanId,
} from '../types/scanza';
import {
  checkResourceLimit,
  hasFeatureEntitlement,
  isStatusOperational,
} from './entitlementMath.ts';

export type GatedOperationalFeature =
  | 'general'
  | 'qr'
  | 'tables'
  | 'menu'
  | 'orders'
  | 'staff'
  | SubscriptionFeatureKey;

export const DEFAULT_SUBSCRIPTION_FEATURES: SubscriptionFeatureDef[] = [
  { key: 'qr_menu', name: 'Digital QR Menu', category: 'Ordering & Menu', description: 'Mobile web QR menu per dining table.', sortOrder: 1 },
  { key: 'qr_ordering', name: 'QR Table Ordering', category: 'Ordering & Menu', description: 'Guest cart checkout and real-time order tracking.', sortOrder: 2 },
  { key: 'menu_management', name: 'Menu & Category Manager', category: 'Ordering & Menu', description: 'Create, edit, duplicate, and toggle live dish availability.', sortOrder: 3 },
  { key: 'menu_customizations', name: 'Menu Modifiers & Add-ons', category: 'Ordering & Menu', description: 'Configurable single/multi option groups and spice levels.', sortOrder: 4 },
  { key: 'menu_scheduling', name: 'Timed Menu Availability', category: 'Ordering & Menu', description: 'Restrict menu item visibility by time window and day.', sortOrder: 5 },
  { key: 'table_management', name: 'Floor Tables & QR Generation', category: 'Operations & Displays', description: 'Table zones, capacities, SVG/PNG QRs, and token rotation.', sortOrder: 6 },
  { key: 'manual_orders', name: 'POS Manual / Walk-In Orders', category: 'Operations & Displays', description: 'Waiter and manager order entry from the dashboard.', sortOrder: 7 },
  { key: 'order_management', name: 'Order Queue & Lifecycle', category: 'Operations & Displays', description: 'Accept, advance status, prioritize rush orders, and complete.', sortOrder: 8 },
  { key: 'billing_pos', name: 'Check Settlement & Refunds', category: 'Operations & Displays', description: 'Order bill settlement, transaction ledger, and refund control.', sortOrder: 9 },
  { key: 'kitchen_display', name: 'Kitchen Display System (KDS)', category: 'Operations & Displays', description: 'Live kitchen ticket board and per-item completion sync.', sortOrder: 10 },
  { key: 'waiter_display', name: 'Waiter Floor Display', category: 'Operations & Displays', description: 'Real-time call bells, bill requests, and ready pickups.', sortOrder: 11 },
  { key: 'staff_display', name: 'Staff Operations Terminal', category: 'Operations & Displays', description: 'Manager & floor staff console for requests and tasks.', sortOrder: 12 },
  { key: 'staff_management', name: 'Staff Directory & Roles', category: 'Operations & Displays', description: 'Manage staff profiles, roles, and workspace access.', sortOrder: 13 },
  { key: 'staff_invitations', name: 'Verified Staff Invitations', category: 'Operations & Displays', description: 'Email-bound workspace invitations with accept/revoke flow.', sortOrder: 14 },
  { key: 'staff_shifts', name: 'Shift Roster & Attendance', category: 'Operations & Displays', description: 'Schedule staff shifts and track active/completed status.', sortOrder: 15 },
  { key: 'basic_analytics', name: 'Basic Revenue & Order KPIs', category: 'Analytics & Insights', description: 'Daily order velocity, AOV, and top dishes summary.', sortOrder: 16 },
  { key: 'advanced_analytics', name: 'Advanced Analytics & Forecasting', category: 'Analytics & Insights', description: 'Multi-day database trend curves and demand forecasting.', sortOrder: 17 },
  { key: 'csv_exports', name: 'Exportable CSV Reports', category: 'Analytics & Insights', description: 'Download orders, menu performance, and payment CSV reports.', sortOrder: 18 },
  { key: 'inventory_management', name: 'Pantry Inventory & Stock Ledger', category: 'Inventory & Procurement', description: 'Live stock quantities, par thresholds, and atomic adjustments.', sortOrder: 19 },
  { key: 'suppliers_purchasing', name: 'Suppliers & Purchase Orders', category: 'Inventory & Procurement', description: 'Vendor directory and atomic PO stock receiving.', sortOrder: 20 },
  { key: 'reservations', name: 'Table Reservations', category: 'Guest CRM & Growth', description: 'Time-window conflict-checked table bookings.', sortOrder: 21 },
  { key: 'customer_crm', name: 'Customer CRM Directory', category: 'Guest CRM & Growth', description: 'Guest profiles, visit counts, and lifetime spend tracking.', sortOrder: 22 },
  { key: 'verified_reviews', name: 'Verified Guest Reviews', category: 'Guest CRM & Growth', description: 'Order-verified post-meal ratings and manager replies.', sortOrder: 23 },
  { key: 'loyalty_program', name: 'Loyalty Points & Tier Rewards', category: 'Guest CRM & Growth', description: 'Points awarding and VIP/Gold/Silver/Bronze tiers.', sortOrder: 24 },
  { key: 'marketing_campaigns', name: 'Promo & Marketing Campaigns', category: 'Guest CRM & Growth', description: 'Promo banner campaigns and redemption status toggles.', sortOrder: 25 },
  { key: 'custom_branding', name: 'Custom Restaurant Branding', category: 'Platform & Scale', description: 'Upload restaurant logo, cover banner, and menu media.', sortOrder: 26 },
  { key: 'custom_integrations', name: 'Custom Integrations', category: 'Platform & Scale', description: 'Configure external POS, delivery, and webhook connectors.', sortOrder: 27 },
  { key: 'multi_outlet', name: 'Multi-Outlet Operations', category: 'Platform & Scale', description: 'Operate and switch across multiple restaurant branches.', sortOrder: 28 },
  { key: 'custom_domain', name: 'Custom Domain Mapping', category: 'Platform & Scale', description: 'Serve guest QR menus on your branded restaurant domain.', sortOrder: 29 },
  { key: 'priority_support', name: 'Priority Support Queue', category: 'Platform & Scale', description: 'Priority support SLA escalation with Platform Admin.', sortOrder: 30 },
];

// Structural fallback used only prior to hydrating live plans from PostgreSQL
export const DEFAULT_PLAN_CONFIGS: SubscriptionPlanConfig[] = [
  {
    id: 'starter',
    name: 'Starter',
    tagline: 'Essential QR menu & order management for single cafes & bistros',
    monthlyPriceInr: 999,
    annualPriceInr: 9990,
    maxTables: 8,
    maxMenuItems: 60,
    maxStaff: 6,
    maxMonthlyOrders: 1000,
    maxOutlets: 1,
    maxStorageMb: 250,
    maxReservations: 100,
    trialDays: 14,
    trialEnabled: true,
    gracePeriodDays: 5,
    displayOrder: 1,
    isPublic: true,
    isCustomPricing: false,
    active: true,
    enabledFeatures: [
      'qr_menu',
      'qr_ordering',
      'menu_management',
      'table_management',
      'manual_orders',
      'order_management',
      'billing_pos',
      'verified_reviews',
      'basic_analytics',
    ],
    features: [
      'Digital QR Menu & Table Ordering',
      'Live Order Queue & POS Bill Settlement',
      'Menu & Table Management',
      'Verified Guest Reviews & Basic Analytics',
    ],
  },
  {
    id: 'growth',
    name: 'Growth',
    tagline: 'Kitchen Display, Waiter Station, Reservations & Pantry Inventory',
    monthlyPriceInr: 2499,
    annualPriceInr: 24990,
    maxTables: 25,
    maxMenuItems: 250,
    maxStaff: 20,
    maxMonthlyOrders: 3000,
    maxOutlets: 1,
    maxStorageMb: 1024,
    maxReservations: 500,
    trialDays: 14,
    trialEnabled: true,
    gracePeriodDays: 5,
    displayOrder: 2,
    isPublic: true,
    isCustomPricing: false,
    highlighted: true,
    active: true,
    enabledFeatures: [
      'qr_menu',
      'qr_ordering',
      'menu_management',
      'menu_customizations',
      'menu_scheduling',
      'table_management',
      'manual_orders',
      'order_management',
      'billing_pos',
      'kitchen_display',
      'waiter_display',
      'staff_display',
      'staff_management',
      'staff_invitations',
      'staff_shifts',
      'basic_analytics',
      'inventory_management',
      'reservations',
      'verified_reviews',
    ],
    features: [
      'Everything in Starter',
      'Live Kitchen Display (KDS) & Waiter Display',
      'Staff Invitations, Roles & Shift Schedules',
      'Pantry Inventory & Conflict-Checked Reservations',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    tagline: 'CRM, Loyalty, Suppliers, Advanced Analytics & CSV Exports',
    monthlyPriceInr: 3999,
    annualPriceInr: 39990,
    maxTables: 60,
    maxMenuItems: 600,
    maxStaff: 50,
    maxMonthlyOrders: 10000,
    maxOutlets: 2,
    maxStorageMb: 4096,
    maxReservations: null,
    trialDays: 14,
    trialEnabled: true,
    gracePeriodDays: 7,
    displayOrder: 3,
    isPublic: true,
    isCustomPricing: false,
    active: true,
    enabledFeatures: [
      'qr_menu',
      'qr_ordering',
      'menu_management',
      'menu_customizations',
      'menu_scheduling',
      'table_management',
      'manual_orders',
      'order_management',
      'billing_pos',
      'kitchen_display',
      'waiter_display',
      'staff_display',
      'staff_management',
      'staff_invitations',
      'staff_shifts',
      'basic_analytics',
      'advanced_analytics',
      'csv_exports',
      'inventory_management',
      'suppliers_purchasing',
      'reservations',
      'customer_crm',
      'verified_reviews',
      'loyalty_program',
      'marketing_campaigns',
      'custom_branding',
      'priority_support',
    ],
    features: [
      'Everything in Growth',
      'Suppliers Directory & Purchase Order Receiving',
      'Customer CRM, Loyalty Tiers & Marketing Campaigns',
      'Multi-Week Advanced Analytics & CSV Exports',
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    tagline: 'Multi-outlet operations, custom integrations, domains & unlimited scale',
    monthlyPriceInr: 4999,
    annualPriceInr: 49990,
    maxTables: null,
    maxMenuItems: null,
    maxStaff: null,
    maxMonthlyOrders: null,
    maxOutlets: null,
    maxStorageMb: null,
    maxReservations: null,
    trialDays: 14,
    trialEnabled: true,
    gracePeriodDays: 14,
    displayOrder: 4,
    isPublic: true,
    isCustomPricing: false,
    active: true,
    enabledFeatures: [
      'qr_menu',
      'qr_ordering',
      'menu_management',
      'menu_customizations',
      'menu_scheduling',
      'table_management',
      'manual_orders',
      'order_management',
      'billing_pos',
      'kitchen_display',
      'waiter_display',
      'staff_display',
      'staff_management',
      'staff_invitations',
      'staff_shifts',
      'basic_analytics',
      'advanced_analytics',
      'csv_exports',
      'inventory_management',
      'suppliers_purchasing',
      'reservations',
      'customer_crm',
      'verified_reviews',
      'loyalty_program',
      'marketing_campaigns',
      'custom_branding',
      'custom_integrations',
      'multi_outlet',
      'custom_domain',
      'priority_support',
    ],
    features: [
      'Multi-outlet restaurant operations',
      'Unlimited tables, orders, staff & storage',
      'Custom integrations & custom domain',
      'Dedicated priority support & audit logs',
    ],
  },
];

export function getPlanConfig(
  plans: SubscriptionPlanConfig[],
  planId: SubscriptionPlanId
): SubscriptionPlanConfig {
  return (
    plans.find((p) => p.id === planId) ||
    DEFAULT_PLAN_CONFIGS.find((p) => p.id === planId) ||
    plans[0] ||
    DEFAULT_PLAN_CONFIGS[0]
  );
}

export function computePlanPriceInr(
  planId: SubscriptionPlanId,
  billingCycle: BillingCycle,
  plans?: SubscriptionPlanConfig[]
): number {
  const plan = getPlanConfig(plans || DEFAULT_PLAN_CONFIGS, planId);
  return billingCycle === 'annual' ? plan.annualPriceInr : plan.monthlyPriceInr;
}

export function isSubscriptionActiveOrTrial(subscription?: RestaurantSubscription | null): boolean {
  if (!subscription) return false;
  return isStatusOperational(subscription.status);
}

const LEGACY_TO_LIMIT_KEY: Record<string, ResourceLimitKey> = {
  tables: 'max_tables',
  menu: 'max_menu_items',
  menuItems: 'max_menu_items',
  staff: 'max_staff',
  orders: 'max_monthly_orders',
  monthlyOrders: 'max_monthly_orders',
  outlets: 'max_outlets',
  storageMb: 'max_storage_mb',
  reservations: 'max_reservations',
};

const LEGACY_TO_FEATURE_KEY: Record<string, SubscriptionFeatureKey> = {
  qr: 'qr_menu',
  tables: 'table_management',
  menu: 'menu_management',
  orders: 'order_management',
  staff: 'staff_management',
};

export function checkSubscriptionEntitlement(params: {
  restaurant?: RestaurantProfile | null;
  subscription?: RestaurantSubscription | null;
  plans: SubscriptionPlanConfig[];
  entitlements?: SubscriptionEntitlementsSnapshot | null;
  feature?: GatedOperationalFeature;
  requiredFeature?: SubscriptionFeatureKey;
  resource?: ResourceLimitKey | 'tables' | 'menuItems' | 'staff' | 'monthlyOrders' | 'outlets' | 'storageMb' | 'reservations';
  currentCount?: number;
  currentCounts?: { tables?: number; menuItems?: number; staff?: number; monthlyOrders?: number };
  increment?: number;
}): {
  allowed: boolean;
  reason?: string;
  code?: 'WORKSPACE_SUSPENDED' | 'SUBSCRIPTION_INACTIVE' | 'FEATURE_NOT_INCLUDED' | 'RESOURCE_LIMIT_REACHED';
  missingFeature?: SubscriptionFeatureKey;
  limitKey?: ResourceLimitKey;
  planName?: string;
  used?: number;
  limit?: number | null;
} {
  const {
    restaurant,
    subscription,
    plans,
    entitlements,
    feature,
    requiredFeature,
    resource,
    currentCount,
    currentCounts,
    increment = 1,
  } = params;

  if (restaurant?.platformSuspended || subscription?.status === 'suspended') {
    return {
      allowed: false,
      code: 'WORKSPACE_SUSPENDED',
      reason:
        subscription?.suspensionReason ||
        'Your restaurant workspace is suspended. Contact platform support.',
    };
  }

  if (!subscription) {
    return {
      allowed: false,
      code: 'SUBSCRIPTION_INACTIVE',
      reason: 'No subscription found for this restaurant.',
    };
  }

  if (!isSubscriptionActiveOrTrial(subscription)) {
    return {
      allowed: false,
      code: 'SUBSCRIPTION_INACTIVE',
      reason: `Your subscription is ${subscription.status.replace('_', ' ')}. Renew or reactivate your plan to unlock creation & live ordering.`,
    };
  }

  const plan = getPlanConfig(plans, subscription.planId);

  // Determine canonical feature key if any
  const featureKey: SubscriptionFeatureKey | undefined =
    requiredFeature ||
    (feature && feature !== 'general'
      ? LEGACY_TO_FEATURE_KEY[feature] || (feature as SubscriptionFeatureKey)
      : undefined);

  if (featureKey) {
    const fallbackFeatures =
      plan.enabledFeatures ??
      getPlanConfig(DEFAULT_PLAN_CONFIGS, subscription.planId).enabledFeatures ??
      [];
    const allowedByFeature = entitlements
      ? hasFeatureEntitlement(entitlements, featureKey)
      : fallbackFeatures.includes(featureKey);
    if (!allowedByFeature) {
      return {
        allowed: false,
        code: 'FEATURE_NOT_INCLUDED',
        missingFeature: featureKey,
        planName: plan.name,
        reason: `This capability requires upgrading beyond the ${plan.name} plan or activating an add-on.`,
      };
    }
  }

  // Determine canonical limit key only when an explicit resource or creation count check is requested
  const limitKey: ResourceLimitKey | undefined = resource
    ? (resource in LEGACY_TO_LIMIT_KEY ? LEGACY_TO_LIMIT_KEY[resource] : (resource as ResourceLimitKey))
    : (currentCount !== undefined || currentCounts !== undefined) &&
        feature &&
        feature !== 'general' &&
        feature in LEGACY_TO_LIMIT_KEY
      ? LEGACY_TO_LIMIT_KEY[feature]
      : undefined;

  if (!limitKey) {
    return { allowed: true };
  }

  if (entitlements) {
    const quota = checkResourceLimit(entitlements, limitKey, increment);
    if (!quota.allowed) {
      return {
        allowed: false,
        code: 'RESOURCE_LIMIT_REACHED',
        limitKey,
        planName: plan.name,
        used: quota.used,
        limit: quota.limit,
        reason: quota.reason,
      };
    }
    return { allowed: true, used: quota.used, limit: quota.limit };
  }

  const fallbackUsed =
    currentCount ??
    (limitKey === 'max_tables'
      ? currentCounts?.tables ?? 0
      : limitKey === 'max_menu_items'
        ? currentCounts?.menuItems ?? 0
        : limitKey === 'max_staff'
          ? currentCounts?.staff ?? 0
          : currentCounts?.monthlyOrders ?? 0);

  const fallbackLim =
    limitKey === 'max_tables'
      ? plan.maxTables
      : limitKey === 'max_menu_items'
        ? plan.maxMenuItems
        : limitKey === 'max_staff'
          ? plan.maxStaff
          : limitKey === 'max_monthly_orders'
            ? plan.maxMonthlyOrders
            : limitKey === 'max_outlets'
              ? plan.maxOutlets
              : limitKey === 'max_storage_mb'
                ? plan.maxStorageMb
                : plan.maxReservations;

  if (fallbackLim !== null && fallbackLim !== undefined && fallbackUsed + increment > fallbackLim) {
    return {
      allowed: false,
      code: 'RESOURCE_LIMIT_REACHED',
      limitKey,
      planName: plan.name,
      used: fallbackUsed,
      limit: fallbackLim,
      reason: `${plan.name} plan allows up to ${fallbackLim}. Upgrade or purchase a capacity add-on.`,
    };
  }

  return { allowed: true, used: fallbackUsed, limit: fallbackLim ?? null };
}
