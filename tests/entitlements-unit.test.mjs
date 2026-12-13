import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLocalEntitlementsSnapshot,
  checkResourceLimit,
  findApplicableAddonForNeed,
  hasFeatureEntitlement,
  isStatusOperational,
  mergeEffectiveFeatures,
  mergeEffectiveLimits,
  resolveEffectiveStatus,
  suggestMinimumUpgradePlan,
} from '../src/services/entitlementMath.ts';
import { DEFAULT_PLAN_CONFIGS } from '../src/services/plansService.ts';

test('Entitlement Math: status evaluation & grace period', () => {
  assert.equal(isStatusOperational('trial'), true);
  assert.equal(isStatusOperational('active'), true);
  assert.equal(isStatusOperational('grace_period'), true);
  assert.equal(isStatusOperational('expired'), false);
  assert.equal(isStatusOperational('past_due'), false);
  assert.equal(isStatusOperational('cancelled'), false);
  assert.equal(isStatusOperational('suspended'), false);

  const expiredTrialSub = {
    id: 's1',
    restaurantId: 'r1',
    planId: 'starter',
    billingCycle: 'monthly',
    status: 'trial',
    trialEndsAt: new Date(Date.now() - 3600_000).toISOString(),
    currentPeriodStart: new Date(Date.now() - 15 * 86400_000).toISOString(),
    currentPeriodEnd: new Date(Date.now() - 3600_000).toISOString(),
    cancelAtPeriodEnd: false,
    autoRenew: false,
    amountPaidInr: 0,
    paymentNote: '',
    updatedAt: new Date().toISOString(),
  };
  assert.equal(resolveEffectiveStatus(expiredTrialSub, DEFAULT_PLAN_CONFIGS[0], false), 'expired');

  // Suspended platform flag overrides active status immediately
  const activeSub = {
    ...expiredTrialSub,
    status: 'active',
    currentPeriodEnd: new Date(Date.now() + 20 * 86400_000).toISOString(),
  };
  assert.equal(resolveEffectiveStatus(activeSub, DEFAULT_PLAN_CONFIGS[1], true), 'suspended');

  // Elapsed active period within grace window enters grace_period cleanly
  const justElapsedActive = {
    ...activeSub,
    currentPeriodEnd: new Date(Date.now() - 24 * 3600_000).toISOString(),
  };
  assert.equal(resolveEffectiveStatus(justElapsedActive, DEFAULT_PLAN_CONFIGS[1], false), 'grace_period');
});

test('Entitlement Math: null=Unlimited, zero=0, and add-on stacking merges cleanly', () => {
  const starterPlan = DEFAULT_PLAN_CONFIGS.find((p) => p.id === 'starter');
  const enterprisePlan = DEFAULT_PLAN_CONFIGS.find((p) => p.id === 'enterprise');
  assert.ok(starterPlan && enterprisePlan);

  const zeroPlan = { ...starterPlan, maxTables: 0 };
  const mergedZero = mergeEffectiveLimits(zeroPlan, []);
  assert.equal(mergedZero.max_tables, 0, 'Zero must strictly remain zero, never Unlimited');

  const mergedWithAddon = mergeEffectiveLimits(starterPlan, [
    {
      status: 'active',
      quantity: 2,
      resourceDeltas: { max_staff: 5, max_outlets: 1 },
      currentPeriodEnd: new Date(Date.now() + 86400_000).toISOString(),
    },
    {
      status: 'expired',
      quantity: 10,
      resourceDeltas: { max_staff: 100 },
      currentPeriodEnd: new Date(Date.now() - 86400_000).toISOString(),
    },
  ]);

  assert.equal(mergedWithAddon.max_staff, (starterPlan.maxStaff || 0) + 10);
  assert.equal(mergedWithAddon.max_outlets, (starterPlan.maxOutlets || 1) + 2);

  const enterpriseMerged = mergeEffectiveLimits(enterprisePlan, [
    {
      status: 'active',
      quantity: 1,
      resourceDeltas: { max_tables: 5 },
      currentPeriodEnd: null,
    },
  ]);
  assert.equal(enterpriseMerged.max_tables, null, 'Unlimited (null) must remain null');
});

test('Entitlement Math: feature matrix + add-on unlocks & quota checking', () => {
  const starterPlan = DEFAULT_PLAN_CONFIGS.find((p) => p.id === 'starter');
  const mergedFeatures = mergeEffectiveFeatures(starterPlan.enabledFeatures, [
    {
      status: 'active',
      grantedFeatureKeys: ['advanced_analytics', 'csv_exports'],
      currentPeriodEnd: null,
    },
  ]);
  assert.ok(mergedFeatures.includes('advanced_analytics'));
  assert.ok(mergedFeatures.includes('csv_exports'));
  assert.ok(!mergedFeatures.includes('custom_domain'));

  const snap = buildLocalEntitlementsSnapshot({
    restaurantId: 'r1',
    subscription: {
      id: 's1',
      restaurantId: 'r1',
      planId: 'starter',
      billingCycle: 'monthly',
      status: 'active',
      currentPeriodStart: new Date().toISOString(),
      currentPeriodEnd: new Date(Date.now() + 86400_000 * 20).toISOString(),
      cancelAtPeriodEnd: false,
      autoRenew: true,
      amountPaidInr: 999,
      paymentNote: 'Paid',
      updatedAt: new Date().toISOString(),
    },
    plan: starterPlan,
    planFeaturesMatrix: [],
    activeAddons: [
      {
        id: 'ra1',
        restaurantId: 'r1',
        addonId: 'ad1',
        slug: 'advanced-reporting-addon',
        name: 'Advanced Reporting',
        addonType: 'feature_unlock',
        quantity: 1,
        status: 'active',
        billingCycle: 'monthly',
        grantedFeatureKeys: ['advanced_analytics'],
        resourceDeltas: {},
        startedAt: new Date().toISOString(),
        currentPeriodEnd: null,
      },
    ],
    usage: { tables: 8, menu_items: 10 },
  });

  assert.equal(hasFeatureEntitlement(snap, 'advanced_analytics'), true);
  assert.equal(hasFeatureEntitlement(snap, 'suppliers_purchasing'), false);

  const tablesQuota = checkResourceLimit(snap, 'max_tables', 1);
  assert.equal(tablesQuota.allowed, false);
  assert.equal(tablesQuota.remaining, 0);

  const menuQuota = checkResourceLimit(snap, 'max_menu_items', 1);
  assert.equal(menuQuota.allowed, true);
  assert.equal(menuQuota.remaining, 50);

  const upgradePlan = suggestMinimumUpgradePlan({
    plans: DEFAULT_PLAN_CONFIGS,
    planFeatures: [],
    currentPlanSlug: 'starter',
    requiredFeature: 'suppliers_purchasing',
  });
  assert.equal(upgradePlan?.id, 'pro');

  const addonHint = findApplicableAddonForNeed({
    addons: [
      {
        id: 'a1',
        slug: 'extra-staff-5',
        name: '+5 Staff Seats',
        description: 'Extra seats',
        addonType: 'resource_capacity',
        monthlyPriceInr: 249,
        annualPriceInr: 2490,
        isRecurring: true,
        applicablePlanSlugs: ['starter', 'growth'],
        grantedFeatureKeys: [],
        resourceDeltas: { max_staff: 5 },
        maxQuantityPerRestaurant: 10,
        isActive: true,
        isPublic: true,
        displayOrder: 1,
      },
    ],
    currentPlanSlug: 'starter',
    resourceKey: 'max_staff',
  });
  assert.equal(addonHint?.slug, 'extra-staff-5');
});
