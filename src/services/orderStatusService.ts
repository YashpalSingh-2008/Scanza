import { getSupabaseClient } from '../lib/supabase';
import type { OrderStatus } from '../types/scanza';
import { appOrderStatusToDb, formatBackendError, type BackendResult } from './serviceUtils';

export const orderStatusService = {
  async transitionStatus(
    orderId: string,
    nextStatus: OrderStatus
  ): Promise<BackendResult<null>> {
    try {
      const client = getSupabaseClient();
      const { error } = await client.rpc('transition_order_status', {
        p_order_id: orderId,
        p_new_status: appOrderStatusToDb(nextStatus),
      });
      if (error) {
        return {
          ok: false,
          error: formatBackendError(error, 'Could not update order status.'),
        };
      }
      return { ok: true, data: null };
    } catch (err) {
      return {
        ok: false,
        error: formatBackendError(err, 'Could not update order status.'),
      };
    }
  },

  async toggleKitchenItemDone(orderId: string, orderItemId: string): Promise<BackendResult<null>> {
    try {
      const client = getSupabaseClient();
      const { error } = await client.rpc('toggle_order_item_kitchen_done', {
        p_order_id: orderId,
        p_order_item_id: orderItemId,
      });
      if (error) {
        return {
          ok: false,
          error: formatBackendError(error, 'Could not toggle kitchen checklist item.'),
        };
      }
      return { ok: true, data: null };
    } catch (err) {
      return {
        ok: false,
        error: formatBackendError(err, 'Could not toggle kitchen checklist item.'),
      };
    }
  },
};
