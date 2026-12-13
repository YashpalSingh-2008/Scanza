import { getSupabaseClient } from '../lib/supabase';
import type { Database } from '../lib/supabaseTypes';
import type {
  ActivityLogRecord,
  BillingCycle,
  CurrencyCode,
  RestaurantProfile,
  RestaurantStatus,
  RestaurantSubscription,
  ReviewRecord,
  SubscriptionPlanId,
} from '../types/scanza';
import {
  formatBackendError,
  mapActivityLogRow,
  mapRestaurantRowToProfile,
  mapReviewRow,
  mapSubscriptionRow,
  type BackendResult,
} from './serviceUtils';

export interface OnboardingRpcResponse {
  restaurant: RestaurantProfile;
  subscription: RestaurantSubscription | null;
}

export const restaurantService = {
  async createRestaurantOnboarding(input: {
    name: string;
    location: string;
    cuisine?: string;
    planSlug: SubscriptionPlanId;
    billingCycle: BillingCycle;
  }): Promise<BackendResult<OnboardingRpcResponse>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('create_restaurant_onboarding', {
        p_name: input.name.trim(),
        p_location: input.location.trim(),
        p_cuisine: input.cuisine?.trim() || 'Contemporary Dining',
        p_plan_slug: input.planSlug,
        p_billing_cycle: input.billingCycle,
      });
      if (error) {
        return {
          ok: false,
          error: formatBackendError(error, 'Failed to create restaurant workspace.'),
        };
      }

      const raw = data as {
        restaurant?: Database['public']['Tables']['restaurants']['Row'];
        subscription?: Database['public']['Tables']['subscriptions']['Row'];
      };

      if (!raw?.restaurant) {
        return { ok: false, error: 'Onboarding did not return the created restaurant.' };
      }

      return {
        ok: true,
        data: {
          restaurant: mapRestaurantRowToProfile(raw.restaurant),
          subscription: raw.subscription
            ? mapSubscriptionRow(raw.subscription, input.planSlug)
            : null,
        },
      };
    } catch (err) {
      return {
        ok: false,
        error: formatBackendError(err, 'Failed to create restaurant workspace.'),
      };
    }
  },

  async fetchRestaurantsByIds(ids: string[]): Promise<BackendResult<RestaurantProfile[]>> {
    if (ids.length === 0) return { ok: true, data: [] };
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('restaurants')
        .select('*')
        .in('id', ids)
        .order('created_at', { ascending: true });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load restaurants.') };
      }
      return { ok: true, data: (data || []).map(mapRestaurantRowToProfile) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load restaurants.') };
    }
  },

  async fetchAllRestaurantsForAdmin(): Promise<BackendResult<RestaurantProfile[]>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('restaurants')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load tenant directory.') };
      }
      return { ok: true, data: (data || []).map(mapRestaurantRowToProfile) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load tenant directory.') };
    }
  },

  async updateRestaurant(
    restaurantId: string,
    patch: Partial<{
      name: string;
      description: string;
      tagline: string;
      address: string;
      city: string;
      phone: string;
      email: string;
      logoUrl: string;
      coverImage: string;
      gstin: string;
      cuisine: string;
      openingHours: string;
      currency: CurrencyCode;
      gstRate: number;
      serviceChargeRate: number;
      avgPrepTargetMins: number;
      autoAcceptOrders: boolean;
      allowTableServiceCalls: boolean;
      status: RestaurantStatus;
      platformSuspended: boolean;
    }>
  ): Promise<BackendResult<RestaurantProfile>> {
    try {
      const client = getSupabaseClient();
      const dbPatch: Database['public']['Tables']['restaurants']['Update'] = {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.tagline !== undefined ? { tagline: patch.tagline } : {}),
        ...(patch.address !== undefined ? { address: patch.address } : {}),
        ...(patch.city !== undefined ? { city: patch.city } : {}),
        ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
        ...(patch.email !== undefined ? { email: patch.email } : {}),
        ...(patch.logoUrl !== undefined ? { logo_url: patch.logoUrl } : {}),
        ...(patch.coverImage !== undefined ? { cover_image_url: patch.coverImage } : {}),
        ...(patch.gstin !== undefined ? { gstin: patch.gstin } : {}),
        ...(patch.cuisine !== undefined ? { cuisine: patch.cuisine } : {}),
        ...(patch.openingHours !== undefined ? { opening_hours: patch.openingHours } : {}),
        ...(patch.currency !== undefined ? { currency: patch.currency } : {}),
        ...(patch.gstRate !== undefined ? { gst_rate: patch.gstRate } : {}),
        ...(patch.serviceChargeRate !== undefined
          ? { service_charge_rate: patch.serviceChargeRate }
          : {}),
        ...(patch.avgPrepTargetMins !== undefined
          ? { avg_prep_target_mins: patch.avgPrepTargetMins }
          : {}),
        ...(patch.autoAcceptOrders !== undefined
          ? { auto_accept_orders: patch.autoAcceptOrders }
          : {}),
        ...(patch.allowTableServiceCalls !== undefined
          ? { allow_table_service_calls: patch.allowTableServiceCalls }
          : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.platformSuspended !== undefined
          ? { platform_suspended: patch.platformSuspended }
          : {}),
      };

      const { data, error } = await client
        .from('restaurants')
        .update(dbPatch)
        .eq('id', restaurantId)
        .select('*')
        .single();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to update restaurant settings.') };
      }
      return { ok: true, data: mapRestaurantRowToProfile(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to update restaurant settings.') };
    }
  },

  async fetchReviews(restaurantId: string): Promise<BackendResult<ReviewRecord[]>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('reviews')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: false });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load reviews.') };
      }
      return { ok: true, data: (data || []).map(mapReviewRow) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load reviews.') };
    }
  },

  async updateReviewModeration(
    reviewId: string,
    patch: Partial<{
      reply: string | null;
      resolved: boolean;
      flagged: boolean;
      moderationStatus: 'published' | 'flagged' | 'hidden';
      reportReason: string | null;
    }>
  ): Promise<BackendResult<ReviewRecord>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('reviews')
        .update({
          ...(patch.reply !== undefined ? { reply: patch.reply } : {}),
          ...(patch.resolved !== undefined ? { resolved: patch.resolved } : {}),
          ...(patch.flagged !== undefined ? { flagged: patch.flagged } : {}),
          ...(patch.moderationStatus !== undefined
            ? { moderation_status: patch.moderationStatus }
            : {}),
          ...(patch.reportReason !== undefined ? { report_reason: patch.reportReason } : {}),
        })
        .eq('id', reviewId)
        .select('*')
        .single();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to update review.') };
      }
      return { ok: true, data: mapReviewRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to update review.') };
    }
  },

  async fetchActivityLogs(restaurantId: string): Promise<BackendResult<ActivityLogRecord[]>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('activity_logs')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load activity logs.') };
      }
      return { ok: true, data: (data || []).map(mapActivityLogRow) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load activity logs.') };
    }
  },
};
