import { getSupabaseClient } from '../lib/supabase';
import type { PlatformAnalyticsData, RestaurantAnalyticsData } from '../types/scanza';
import { formatBackendError, type BackendResult } from './serviceUtils';

export const analyticsService = {
  async fetchRestaurantAnalytics(
    restaurantId: string,
    days = 14
  ): Promise<BackendResult<RestaurantAnalyticsData>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('get_restaurant_analytics', {
        p_restaurant_id: restaurantId,
        p_days: days,
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to compute analytics.') };
      }
      return { ok: true, data: data as unknown as RestaurantAnalyticsData };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to compute analytics.') };
    }
  },

  async fetchPlatformAnalytics(days = 30): Promise<BackendResult<PlatformAnalyticsData>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('get_platform_analytics', {
        p_days: days,
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to compute platform analytics.') };
      }
      return { ok: true, data: data as unknown as PlatformAnalyticsData };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to compute platform analytics.') };
    }
  },
};
