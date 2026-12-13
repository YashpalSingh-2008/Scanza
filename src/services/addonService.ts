import { getSupabaseClient } from '../lib/supabase';
import type { Database } from '../lib/supabaseTypes';
import type {
  AddonConfig,
  ResourceLimitKey,
  RestaurantAddonRecord,
  SubscriptionEventRecord,
  SubscriptionFeatureKey,
} from '../types/scanza';
import { formatBackendError, type BackendResult } from './serviceUtils';

export const DEFAULT_ADDON_CONFIGS: AddonConfig[] = [
  {
    id: 'addon_extra_staff_5',
    slug: 'extra-staff-5',
    name: 'Additional 5 Staff Seats',
    description: 'Add 5 extra waiters, kitchen staff, or manager accounts to your team roster.',
    addonType: 'resource_capacity',
    monthlyPriceInr: 249,
    annualPriceInr: 2490,
    isRecurring: true,
    applicablePlanSlugs: ['starter', 'growth', 'pro', 'enterprise'],
    grantedFeatureKeys: ['staff_management', 'staff_invitations'],
    resourceDeltas: { max_staff: 5 },
    maxQuantityPerRestaurant: 20,
    isActive: true,
    isPublic: true,
    displayOrder: 1,
  },
  {
    id: 'addon_extra_outlet',
    slug: 'extra-outlet',
    name: 'Additional Restaurant Outlet',
    description: 'Expand your owner workspace to launch and operate an extra dining outlet.',
    addonType: 'resource_capacity',
    monthlyPriceInr: 999,
    annualPriceInr: 9990,
    isRecurring: true,
    applicablePlanSlugs: ['starter', 'growth', 'pro', 'enterprise'],
    grantedFeatureKeys: ['multi_outlet'],
    resourceDeltas: { max_outlets: 1 },
    maxQuantityPerRestaurant: 25,
    isActive: true,
    isPublic: true,
    displayOrder: 2,
  },
  {
    id: 'addon_extra_orders_2000',
    slug: 'extra-orders-2000',
    name: '+2,000 Monthly QR Orders',
    description: 'Increase your monthly QR & manual order quota by 2,000 orders.',
    addonType: 'resource_capacity',
    monthlyPriceInr: 399,
    annualPriceInr: 3990,
    isRecurring: true,
    applicablePlanSlugs: ['starter', 'growth', 'pro'],
    grantedFeatureKeys: [],
    resourceDeltas: { max_monthly_orders: 2000 },
    maxQuantityPerRestaurant: 25,
    isActive: true,
    isPublic: true,
    displayOrder: 3,
  },
  {
    id: 'addon_extra_storage_2gb',
    slug: 'extra-storage-2gb',
    name: '+2 GB Media Storage',
    description: 'Increase Supabase Storage quota for high-resolution dish photography and branding.',
    addonType: 'resource_capacity',
    monthlyPriceInr: 199,
    annualPriceInr: 1990,
    isRecurring: true,
    applicablePlanSlugs: ['starter', 'growth', 'pro', 'enterprise'],
    grantedFeatureKeys: ['custom_branding'],
    resourceDeltas: { max_storage_mb: 2048 },
    maxQuantityPerRestaurant: 10,
    isActive: true,
    isPublic: true,
    displayOrder: 4,
  },
  {
    id: 'addon_advanced_reporting',
    slug: 'advanced-reporting-addon',
    name: 'Advanced Analytics & CSV Exports',
    description: 'Unlock database trend curves, demand forecasting, and CSV financial exports.',
    addonType: 'feature_unlock',
    monthlyPriceInr: 499,
    annualPriceInr: 4990,
    isRecurring: true,
    applicablePlanSlugs: ['starter', 'growth'],
    grantedFeatureKeys: ['advanced_analytics', 'csv_exports'],
    resourceDeltas: {},
    maxQuantityPerRestaurant: 1,
    isActive: true,
    isPublic: true,
    displayOrder: 5,
  },
  {
    id: 'addon_custom_domain',
    slug: 'custom-domain-addon',
    name: 'Custom Branded QR Domain',
    description: 'Serve customer QR menus cleanly under your own restaurant domain.',
    addonType: 'feature_unlock',
    monthlyPriceInr: 299,
    annualPriceInr: 2990,
    isRecurring: true,
    applicablePlanSlugs: ['starter', 'growth', 'pro', 'enterprise'],
    grantedFeatureKeys: ['custom_domain', 'custom_branding'],
    resourceDeltas: {},
    maxQuantityPerRestaurant: 1,
    isActive: true,
    isPublic: true,
    displayOrder: 6,
  },
  {
    id: 'addon_priority_support',
    slug: 'priority-support-addon',
    name: 'Priority Support SLA',
    description: 'Priority ticketing response queue directly with SCANZA specialists.',
    addonType: 'feature_unlock',
    monthlyPriceInr: 349,
    annualPriceInr: 3490,
    isRecurring: true,
    applicablePlanSlugs: ['starter', 'growth'],
    grantedFeatureKeys: ['priority_support'],
    resourceDeltas: {},
    maxQuantityPerRestaurant: 1,
    isActive: true,
    isPublic: true,
    displayOrder: 7,
  },
];

function mapAddonRow(row: Database['public']['Tables']['addons']['Row']): AddonConfig {
  const deltas =
    typeof row.resource_deltas === 'object' && row.resource_deltas && !Array.isArray(row.resource_deltas)
      ? (row.resource_deltas as Partial<Record<ResourceLimitKey, number>>)
      : {};
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    addonType: row.addon_type,
    monthlyPriceInr: Number(row.monthly_price || 0),
    annualPriceInr: Number(row.yearly_price || 0),
    isRecurring: row.is_recurring,
    applicablePlanSlugs: Array.isArray(row.applicable_plan_slugs) ? row.applicable_plan_slugs : [],
    grantedFeatureKeys: (Array.isArray(row.granted_feature_keys)
      ? row.granted_feature_keys
      : []) as SubscriptionFeatureKey[],
    resourceDeltas: deltas,
    maxQuantityPerRestaurant: Number(row.max_quantity_per_restaurant || 1),
    isActive: row.is_active,
    isPublic: row.is_public,
    displayOrder: Number(row.display_order || 1),
  };
}

export const addonService = {
  async fetchAddons(includeInactive = false): Promise<BackendResult<AddonConfig[]>> {
    try {
      const client = getSupabaseClient();
      let query = client.from('addons').select('*').order('display_order', { ascending: true });
      if (!includeInactive) {
        query = query.eq('is_active', true);
      }
      const { data, error } = await query;
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load add-on catalog.') };
      }
      return { ok: true, data: (data || []).map(mapAddonRow) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load add-on catalog.') };
    }
  },

  async fetchRestaurantAddons(
    restaurantId: string,
    addonsCatalog?: AddonConfig[]
  ): Promise<BackendResult<RestaurantAddonRecord[]>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('restaurant_addons')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: false });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load restaurant add-ons.') };
      }
      const catalog = addonsCatalog || [];
      return {
        ok: true,
        data: (data || []).map((row) => {
          const def = catalog.find((a) => a.id === row.addon_id);
          return {
            id: row.id,
            restaurantId: row.restaurant_id,
            addonId: row.addon_id,
            slug: def?.slug || 'addon',
            name: def?.name || 'Add-on',
            addonType: def?.addonType || 'resource_capacity',
            quantity: Number(row.quantity || 1),
            status: row.status,
            billingCycle: row.billing_cycle,
            grantedFeatureKeys: def?.grantedFeatureKeys || [],
            resourceDeltas: def?.resourceDeltas || {},
            startedAt: row.started_at,
            currentPeriodEnd: row.current_period_end,
          };
        }),
      };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load restaurant add-ons.') };
    }
  },

  async fetchSubscriptionEvents(restaurantId: string): Promise<BackendResult<SubscriptionEventRecord[]>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('subscription_events')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: false })
        .limit(40);
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load subscription lifecycle log.') };
      }
      return {
        ok: true,
        data: (data || []).map((row) => ({
          id: row.id,
          restaurantId: row.restaurant_id,
          eventType: row.event_type,
          fromStatus: row.from_status,
          toStatus: row.to_status,
          fromPlanSlug: row.from_plan_slug,
          toPlanSlug: row.to_plan_slug,
          details:
            typeof row.details === 'object' && row.details && !Array.isArray(row.details)
              ? (row.details as Record<string, unknown>)
              : {},
          createdAt: row.created_at,
        })),
      };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load subscription lifecycle log.') };
    }
  },

  async adminUpsertAddon(input: {
    slug: string;
    name: string;
    description: string;
    addonType: AddonConfig['addonType'];
    monthlyPriceInr: number;
    annualPriceInr: number;
    isRecurring: boolean;
    applicablePlanSlugs: string[];
    grantedFeatureKeys: SubscriptionFeatureKey[];
    resourceDeltas: Partial<Record<ResourceLimitKey, number>>;
    maxQuantityPerRestaurant: number;
    isActive: boolean;
    isPublic: boolean;
    displayOrder: number;
  }): Promise<BackendResult<AddonConfig>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('admin_upsert_addon', {
        p_slug: input.slug,
        p_name: input.name,
        p_description: input.description,
        p_addon_type: input.addonType,
        p_monthly_price: input.monthlyPriceInr,
        p_yearly_price: input.annualPriceInr,
        p_is_recurring: input.isRecurring,
        p_applicable_plan_slugs: input.applicablePlanSlugs,
        p_granted_feature_keys: input.grantedFeatureKeys,
        p_resource_deltas: input.resourceDeltas,
        p_max_quantity_per_restaurant: input.maxQuantityPerRestaurant,
        p_is_active: input.isActive,
        p_is_public: input.isPublic,
        p_display_order: input.displayOrder,
      });
      if (error || !data) {
        return { ok: false, error: formatBackendError(error, 'Failed to save add-on configuration.') };
      }
      return { ok: true, data: mapAddonRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to save add-on configuration.') };
    }
  },
};
