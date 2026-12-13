import { getSupabaseClient } from '../lib/supabase';
import type { Database, Json } from '../lib/supabaseTypes';
import type { CartItem, OrderType, PaymentMethod, ScanzaOrder } from '../types/scanza';
import { formatBackendError, mapOrderRow, type BackendResult } from './serviceUtils';

export const orderService = {
  async fetchOrders(
    restaurantId: string,
    restaurantSlug: string
  ): Promise<BackendResult<ScanzaOrder[]>> {
    try {
      const client = getSupabaseClient();
      const { data: orderRows, error: ordersErr } = await client
        .from('orders')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: false })
        .limit(200);

      if (ordersErr) {
        return { ok: false, error: formatBackendError(ordersErr, 'Failed to load orders.') };
      }

      const orders = orderRows || [];
      if (orders.length === 0) return { ok: true, data: [] };

      const orderIds = orders.map((o) => o.id);
      const { data: itemRows, error: itemsErr } = await client
        .from('order_items')
        .select('*')
        .in('order_id', orderIds);

      if (itemsErr) {
        return { ok: false, error: formatBackendError(itemsErr, 'Failed to load order items.') };
      }

      const itemsByOrder = new Map<string, Database['public']['Tables']['order_items']['Row'][]>();
      (itemRows || []).forEach((it) => {
        const list = itemsByOrder.get(it.order_id) || [];
        list.push(it);
        itemsByOrder.set(it.order_id, list);
      });

      const mapped = orders.map((o) =>
        mapOrderRow(o, restaurantSlug, itemsByOrder.get(o.id) || [])
      );
      return { ok: true, data: mapped };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load orders.') };
    }
  },

  async placeQrOrder(input: {
    restaurantSlug: string;
    tableNumber: string;
    qrToken: string;
    cart: CartItem[];
    customerName?: string;
    customerPhone?: string;
    paymentMethod?: PaymentMethod;
    notes?: string;
    qrSessionId?: string;
    clientRequestId: string;
  }): Promise<BackendResult<ScanzaOrder>> {
    try {
      const client = getSupabaseClient();
      // Notice: client sends ONLY menuItemId, quantity, selectedCustomizations (IDs), and notes.
      // All unit prices, customization deltas, taxes, and totals are calculated strictly server-side.
      const sanitizedItems = input.cart.map((c) => ({
        menuItemId: c.menuItemId,
        quantity: c.quantity,
        specialInstructions: c.specialInstructions || null,
        selectedCustomizations: c.selectedCustomizations.map((sc) => ({
          groupId: sc.groupId,
          optionId: sc.optionId,
        })),
      }));

      const { data, error } = await client.rpc('place_qr_order', {
        p_restaurant_slug: input.restaurantSlug,
        p_table_number: input.tableNumber,
        p_qr_token: input.qrToken,
        p_items: sanitizedItems as unknown as Json,
        p_customer_name: input.customerName?.trim() || 'Table Guest',
        p_customer_phone: input.customerPhone?.trim() || '',
        p_payment_method: input.paymentMethod || 'UPI',
        p_special_instructions: input.notes?.trim() || null,
        p_qr_session_id: input.qrSessionId || null,
        p_client_request_id: input.clientRequestId,
      });

      if (error) {
        return {
          ok: false,
          error: formatBackendError(error, 'Order submission was rejected by the restaurant server.'),
        };
      }

      const raw = data as {
        order?: Database['public']['Tables']['orders']['Row'];
        items?: Database['public']['Tables']['order_items']['Row'][];
      };
      if (!raw?.order) {
        return { ok: false, error: 'Order confirmation was missing from server response.' };
      }

      return {
        ok: true,
        data: mapOrderRow(raw.order, input.restaurantSlug, raw.items || []),
      };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to submit order.') };
    }
  },

  async createManualOrder(input: {
    restaurantId: string;
    restaurantSlug: string;
    tableNumber: string;
    menuItemId: string;
    qty: number;
    orderType: OrderType;
    customerName: string;
    customerPhone?: string;
    priority?: 'normal' | 'rush';
    notes?: string;
  }): Promise<BackendResult<ScanzaOrder>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('create_manual_order', {
        p_restaurant_id: input.restaurantId,
        p_table_number: input.tableNumber,
        p_menu_item_id: input.menuItemId,
        p_quantity: input.qty,
        p_order_type: input.orderType,
        p_customer_name: input.customerName,
        p_customer_phone: input.customerPhone || '',
        p_priority: input.priority || 'normal',
        p_notes: input.notes || null,
      });

      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to create manual order.') };
      }

      const raw = data as {
        order?: Database['public']['Tables']['orders']['Row'];
        items?: Database['public']['Tables']['order_items']['Row'][];
      };
      if (!raw?.order) {
        return { ok: false, error: 'Manual order creation did not return an order.' };
      }

      return {
        ok: true,
        data: mapOrderRow(raw.order, input.restaurantSlug, raw.items || []),
      };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to create manual order.') };
    }
  },
};
