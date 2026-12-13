import type { RealtimeChannel, REALTIME_SUBSCRIBE_STATES } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

export type RealtimeStatus = 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface RestaurantRealtimeHandlers {
  onOrdersChange?: () => void;
  onTablesChange?: () => void;
  onServiceRequestsChange?: () => void;
  onMenuChange?: () => void;
  onSubscriptionChange?: () => void;
  onOperationsChange?: () => void;
  onStatusChange?: (status: RealtimeStatus) => void;
}

const activeChannels = new Map<string, RealtimeChannel>();

/**
 * Manages deduplicated, tenant-scoped Supabase Realtime subscriptions.
 * Relies on PostgreSQL RLS to prevent cross-tenant Realtime leakage and triggers
 * authoritative refetch on reconnect so dropped packets never leave stale state.
 */
export function subscribeToRestaurantRealtime(
  restaurantId: string,
  handlers: RestaurantRealtimeHandlers
): () => void {
  if (!supabase || !restaurantId) {
    return () => undefined;
  }

  const channelName = `scanza-tenant-${restaurantId}`;
  const existing = activeChannels.get(channelName);
  if (existing) {
    void supabase.removeChannel(existing);
    activeChannels.delete(channelName);
  }

  let hasConnectedOnce = false;
  handlers.onStatusChange?.('connecting');

  const channel = supabase
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'orders',
        filter: `restaurant_id=eq.${restaurantId}`,
      },
      () => handlers.onOrdersChange?.()
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'order_items',
        filter: `restaurant_id=eq.${restaurantId}`,
      },
      () => handlers.onOrdersChange?.()
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'dining_tables',
        filter: `restaurant_id=eq.${restaurantId}`,
      },
      () => handlers.onTablesChange?.()
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'service_requests',
        filter: `restaurant_id=eq.${restaurantId}`,
      },
      () => handlers.onServiceRequestsChange?.()
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'menu_categories',
        filter: `restaurant_id=eq.${restaurantId}`,
      },
      () => handlers.onMenuChange?.()
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'menu_items',
        filter: `restaurant_id=eq.${restaurantId}`,
      },
      () => handlers.onMenuChange?.()
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'subscriptions',
        filter: `restaurant_id=eq.${restaurantId}`,
      },
      () => handlers.onSubscriptionChange?.()
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'restaurant_addons',
        filter: `restaurant_id=eq.${restaurantId}`,
      },
      () => handlers.onSubscriptionChange?.()
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'plans',
      },
      () => handlers.onSubscriptionChange?.()
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'plan_features',
      },
      () => handlers.onSubscriptionChange?.()
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'addons',
      },
      () => handlers.onSubscriptionChange?.()
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'payment_transactions',
        filter: `restaurant_id=eq.${restaurantId}`,
      },
      () => handlers.onOperationsChange?.()
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'inventory_items',
        filter: `restaurant_id=eq.${restaurantId}`,
      },
      () => handlers.onOperationsChange?.()
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'reservations',
        filter: `restaurant_id=eq.${restaurantId}`,
      },
      () => handlers.onOperationsChange?.()
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'staff_invitations',
        filter: `restaurant_id=eq.${restaurantId}`,
      },
      () => handlers.onOperationsChange?.()
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'support_tickets',
        filter: `restaurant_id=eq.${restaurantId}`,
      },
      () => handlers.onOperationsChange?.()
    )
    .subscribe((status: REALTIME_SUBSCRIBE_STATES) => {
      if (status === 'SUBSCRIBED') {
        handlers.onStatusChange?.('connected');
        // After any reconnect, trigger authoritative DB sync
        if (hasConnectedOnce) {
          handlers.onOrdersChange?.();
          handlers.onTablesChange?.();
          handlers.onServiceRequestsChange?.();
          handlers.onMenuChange?.();
          handlers.onOperationsChange?.();
        }
        hasConnectedOnce = true;
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        handlers.onStatusChange?.(hasConnectedOnce ? 'reconnecting' : 'error');
      } else if (status === 'CLOSED') {
        handlers.onStatusChange?.('reconnecting');
      }
    });

  activeChannels.set(channelName, channel);

  return () => {
    const ch = activeChannels.get(channelName);
    if (ch === channel && supabase) {
      activeChannels.delete(channelName);
      void supabase.removeChannel(ch);
    }
  };
}

/**
 * Customer QR menu realtime listener for public menu item/category updates scoped to restaurantId.
 */
export function subscribeToPublicMenuRealtime(
  restaurantId: string,
  onMenuOrReviewChange: () => void
): () => void {
  if (!supabase || !restaurantId) return () => undefined;

  const channelName = `scanza-public-menu-${restaurantId}`;
  const existing = activeChannels.get(channelName);
  if (existing) {
    void supabase.removeChannel(existing);
    activeChannels.delete(channelName);
  }

  const channel = supabase
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'menu_categories',
        filter: `restaurant_id=eq.${restaurantId}`,
      },
      onMenuOrReviewChange
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'menu_items',
        filter: `restaurant_id=eq.${restaurantId}`,
      },
      onMenuOrReviewChange
    )
    .subscribe();

  activeChannels.set(channelName, channel);

  return () => {
    const ch = activeChannels.get(channelName);
    if (ch === channel && supabase) {
      activeChannels.delete(channelName);
      void supabase.removeChannel(ch);
    }
  };
}
