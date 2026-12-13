import { getSupabaseClient, supabaseConfigState } from '../lib/supabase';
import type { Json } from '../lib/supabaseTypes';
import type {
  BillingCycle,
  PlanFeatureMapping,
  ResourceLimitKey,
  RestaurantSubscription,
  SubscriptionEntitlementsSnapshot,
  SubscriptionFeatureDef,
  SubscriptionFeatureKey,
  SubscriptionPlanConfig,
  SubscriptionPlanId,
} from '../types/scanza';
import {
  formatBackendError,
  mapPlanRowToConfig,
  mapSubscriptionRow,
  type BackendResult,
} from './serviceUtils';

let cachedEntitlementSchemaSupport: boolean | null = null;
let entitlementSchemaProbePromise: Promise<boolean> | null = null;

export const subscriptionService = {
  /**
   * Probes public.plans (available since 0001 with HTTP 200) once to detect
   * whether migrations 0006/0007 (archived_at, addons, feature matrix) are live remotely.
   */
  async supportsEntitlementSchemaV3(): Promise<boolean> {
    if (cachedEntitlementSchemaSupport !== null) return cachedEntitlementSchemaSupport;
    if (!supabaseConfigState.isConfigured) {
      cachedEntitlementSchemaSupport = false;
      return false;
    }
    if (!entitlementSchemaProbePromise) {
      entitlementSchemaProbePromise = (async () => {
        try {
          const client = getSupabaseClient();
          const { data, error } = await client.from('plans').select('*').limit(1);
          if (error || !data || data.length === 0) {
            cachedEntitlementSchemaSupport = false;
            return false;
          }
          cachedEntitlementSchemaSupport = Object.prototype.hasOwnProperty.call(
            data[0],
            'archived_at'
          );
          return cachedEntitlementSchemaSupport;
        } catch {
          cachedEntitlementSchemaSupport = false;
          return false;
        }
      })();
    }
    return entitlementSchemaProbePromise;
  },

  async fetchFeatureCatalog(): Promise<BackendResult<SubscriptionFeatureDef[]>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('subscription_features')
        .select('*')
        .order('display_order', { ascending: true });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load feature catalog.') };
      }
      return {
        ok: true,
        data: (data || []).map((row) => ({
          key: row.key as SubscriptionFeatureKey,
          name: row.name,
          category: row.category as SubscriptionFeatureDef['category'],
          description: row.description,
          sortOrder: Number(row.display_order || 1),
        })),
      };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load feature catalog.') };
    }
  },

  async fetchPlanFeatures(): Promise<BackendResult<PlanFeatureMapping[]>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.from('plan_features').select('plan_id, feature_key, enabled');
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load plan feature matrix.') };
      }
      return {
        ok: true,
        data: (data || []).map((row) => ({
          planId: row.plan_id,
          featureKey: row.feature_key as SubscriptionFeatureKey,
          enabled: Boolean(row.enabled),
        })),
      };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load plan feature matrix.') };
    }
  },

  async fetchPlans(includeArchived = false): Promise<BackendResult<SubscriptionPlanConfig[]>> {
    try {
      const client = getSupabaseClient();
      let query = client
        .from('plans')
        .select('*')
        .order('display_order', { ascending: true })
        .order('monthly_price', { ascending: true });
      if (!includeArchived) {
        query = query.eq('is_active', true).is('archived_at', null);
      }

      const [{ data, error }, pfRes] = await Promise.all([query, this.fetchPlanFeatures()]);
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load subscription plans.') };
      }

      const pfRows = pfRes.ok ? pfRes.data : [];
      const mapped = (data || []).map((row) => {
        const enabled = pfRows
          .filter((pf) => pf.planId === row.id && pf.enabled)
          .map((pf) => pf.featureKey);
        return mapPlanRowToConfig(row, enabled.length > 0 ? enabled : undefined);
      });

      return { ok: true, data: mapped };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load subscription plans.') };
    }
  },

  async fetchSubscriptionForRestaurant(
    restaurantId: string,
    plans?: SubscriptionPlanConfig[]
  ): Promise<BackendResult<RestaurantSubscription | null>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('subscriptions')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .maybeSingle();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load subscription.') };
      }
      if (!data) return { ok: true, data: null };

      let planSlug: SubscriptionPlanId = 'growth';
      let scheduledPlanSlug: string | null = null;

      const { data: planRow } = await client
        .from('plans')
        .select('slug')
        .eq('id', data.plan_id)
        .maybeSingle();
      if (planRow?.slug) {
        planSlug = planRow.slug;
      } else if (plans && plans.length > 0) {
        planSlug = plans.find((p) => p.dbId === data.plan_id)?.id || plans[0].id;
      }

      if (data.scheduled_plan_id) {
        const scheduledMatch = plans?.find((p) => p.dbId === data.scheduled_plan_id);
        if (scheduledMatch) {
          scheduledPlanSlug = scheduledMatch.id;
        } else {
          const { data: sp } = await client
            .from('plans')
            .select('slug')
            .eq('id', data.scheduled_plan_id)
            .maybeSingle();
          scheduledPlanSlug = sp?.slug || null;
        }
      }

      const sub = mapSubscriptionRow(data, planSlug);
      sub.scheduledPlanSlug = scheduledPlanSlug;
      return { ok: true, data: sub };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load subscription.') };
    }
  },

  async cancelSubscription(restaurantId: string): Promise<BackendResult<RestaurantSubscription>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('cancel_restaurant_subscription', {
        p_restaurant_id: restaurantId,
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Could not cancel subscription.') };
      }
      const { data: planRow } = await client
        .from('plans')
        .select('slug')
        .eq('id', data.plan_id)
        .maybeSingle();
      return { ok: true, data: mapSubscriptionRow(data, planRow?.slug || 'growth') };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Could not cancel subscription.') };
    }
  },

  async scheduleSubscriptionChange(input: {
    restaurantId: string;
    planSlug?: string | null;
    billingCycle?: BillingCycle | null;
    cancelAtPeriodEnd?: boolean;
  }): Promise<BackendResult<RestaurantSubscription>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('schedule_subscription_change', {
        p_restaurant_id: input.restaurantId,
        p_plan_slug: input.planSlug ?? null,
        p_billing_cycle: input.billingCycle ?? null,
        p_cancel_at_period_end: Boolean(input.cancelAtPeriodEnd),
      });
      if (error || !data) {
        return {
          ok: false,
          error: formatBackendError(error, 'Unable to schedule subscription change.'),
        };
      }
      const { data: planRow } = await client
        .from('plans')
        .select('slug')
        .eq('id', data.plan_id)
        .maybeSingle();
      return { ok: true, data: mapSubscriptionRow(data, planRow?.slug || 'growth') };
    } catch (err) {
      return {
        ok: false,
        error: formatBackendError(err, 'Unable to schedule subscription change.'),
      };
    }
  },

  async reactivateSubscription(restaurantId: string): Promise<BackendResult<RestaurantSubscription>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('reactivate_restaurant_subscription', {
        p_restaurant_id: restaurantId,
      });
      if (error || !data) {
        return { ok: false, error: formatBackendError(error, 'Could not reactivate subscription.') };
      }
      const { data: planRow } = await client
        .from('plans')
        .select('slug')
        .eq('id', data.plan_id)
        .maybeSingle();
      return { ok: true, data: mapSubscriptionRow(data, planRow?.slug || 'growth') };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Could not reactivate subscription.') };
    }
  },

  async adminUpsertPlan(input: {
    slug: string;
    name: string;
    tagline: string;
    monthlyPriceInr: number;
    annualPriceInr: number;
    limits: Partial<Record<ResourceLimitKey, number | null>>;
    trialDays: number;
    trialEnabled: boolean;
    gracePeriodDays: number;
    isPopular: boolean;
    isPublic: boolean;
    isActive: boolean;
    isCustomPricing: boolean;
    displayOrder: number;
    features?: Partial<Record<SubscriptionFeatureKey, boolean>> | null;
    archive?: boolean;
  }): Promise<BackendResult<SubscriptionPlanConfig>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('admin_upsert_plan', {
        p_slug: input.slug,
        p_name: input.name,
        p_tagline: input.tagline,
        p_monthly_price: input.monthlyPriceInr,
        p_yearly_price: input.annualPriceInr,
        p_limits: input.limits as unknown as Json,
        p_trial_days: input.trialDays,
        p_trial_enabled: input.trialEnabled,
        p_grace_period_days: input.gracePeriodDays,
        p_is_popular: input.isPopular,
        p_is_public: input.isPublic,
        p_is_active: input.isActive,
        p_is_custom_pricing: input.isCustomPricing,
        p_display_order: input.displayOrder,
        p_features: (input.features ?? null) as unknown as Json | null,
        p_archive: Boolean(input.archive),
      });
      if (error || !data) {
        return { ok: false, error: formatBackendError(error, 'Failed to save subscription plan.') };
      }
      return { ok: true, data: mapPlanRowToConfig(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to save subscription plan.') };
    }
  },

  async adminSetPlanFeatures(
    planDbId: string,
    featureMap: Partial<Record<SubscriptionFeatureKey, boolean>>
  ): Promise<BackendResult<Record<string, boolean>>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('admin_set_plan_features', {
        p_plan_id: planDbId,
        p_feature_map: featureMap as unknown as Json,
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to update plan features.') };
      }
      return { ok: true, data: (data || {}) as Record<string, boolean> };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to update plan features.') };
    }
  },

  async adminManageSubscription(input: {
    restaurantId: string;
    action:
      | 'activate'
      | 'extend_trial'
      | 'set_grace'
      | 'change_plan'
      | 'suspend'
      | 'unsuspend'
      | 'assign_addon'
      | 'revoke_addon';
    planSlug?: string | null;
    billingCycle?: BillingCycle | null;
    extendDays?: number;
    graceDaysOverride?: number | null;
    reason?: string | null;
    addonSlug?: string | null;
    addonQuantity?: number;
  }): Promise<BackendResult<SubscriptionEntitlementsSnapshot>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('admin_manage_restaurant_subscription', {
        p_restaurant_id: input.restaurantId,
        p_action: input.action,
        p_plan_slug: input.planSlug ?? null,
        p_billing_cycle: input.billingCycle ?? null,
        p_extend_days: input.extendDays ?? 30,
        p_grace_days_override: input.graceDaysOverride ?? null,
        p_reason: input.reason ?? null,
        p_addon_slug: input.addonSlug ?? null,
        p_addon_quantity: input.addonQuantity ?? 1,
      });
      if (error || !data) {
        return {
          ok: false,
          error: formatBackendError(error, 'Failed to update restaurant subscription.'),
        };
      }
      return { ok: true, data: data as unknown as SubscriptionEntitlementsSnapshot };
    } catch (err) {
      return {
        ok: false,
        error: formatBackendError(err, 'Failed to update restaurant subscription.'),
      };
    }
  },
};
