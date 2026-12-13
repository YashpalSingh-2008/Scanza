import { getSupabaseClient } from '../lib/supabase';
import type { Database } from '../lib/supabaseTypes';
import type {
  CampaignRecord,
  CustomerRecord,
  IntegrationRecord,
  InventoryCategory,
  InventoryItem,
  PurchaseOrderRecord,
  ReservationRecord,
  SupplierRecord,
  TableZone,
} from '../types/scanza';
import { formatBackendError, type BackendResult } from './serviceUtils';

function mapInventoryRow(row: Database['public']['Tables']['inventory_items']['Row']): InventoryItem {
  const qty = Number(row.current_qty || 0);
  const reorder = Number(row.reorder_level || 5);
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    name: row.name,
    category: (row.category || 'Produce') as InventoryCategory,
    quantity: qty,
    unit: row.unit,
    unitCost: Number(row.unit_cost || 0),
    supplierName: row.supplier_name || 'Direct Vendor',
    minStock: reorder,
    maxStock: Math.max(reorder * 4, qty * 1.5, 20),
    expiryDate: 'Tracked Live',
    lastUpdated: new Date(row.updated_at).toLocaleDateString(),
  };
}

function mapSupplierRow(row: Database['public']['Tables']['suppliers']['Row']): SupplierRecord {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    name: row.name,
    company: row.name,
    phone: row.phone,
    email: row.email,
    products: row.category ? [row.category] : ['General Supplies'],
    lastOrderDate: row.updated_at.slice(0, 10),
    lastOrderAmount: 0,
    paymentStatus: row.status === 'Preferred' ? 'Settled' : row.status === 'Paused' ? 'Overdue' : 'Due Soon',
  };
}

function mapPurchaseOrderRow(
  row: Database['public']['Tables']['purchase_orders']['Row']
): PurchaseOrderRecord {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    poNumber: row.po_number,
    supplierId: row.supplier_id || undefined,
    supplierName: row.supplier_name,
    status: row.status,
    totalCost: Number(row.total_cost || 0),
    expectedDate: row.expected_date || undefined,
    receivedAt: row.received_at || undefined,
    notes: row.notes,
    createdAt: row.created_at,
  };
}

function mapReservationRow(row: Database['public']['Tables']['reservations']['Row']): ReservationRecord {
  const dt = new Date(row.reservation_time);
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    guestName: row.guest_name,
    phone: row.guest_phone,
    partySize: row.party_size,
    timeSlot: Number.isNaN(dt.getTime())
      ? row.reservation_time
      : dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    dateLabel: Number.isNaN(dt.getTime()) ? 'Today' : dt.toISOString().slice(0, 10),
    zone: (row.zone || 'Main Dining') as TableZone,
    tableNumber: row.table_number || 'TBD',
    status:
      row.status === 'seated'
        ? 'Seated'
        : row.status === 'completed'
          ? 'Completed'
          : row.status === 'cancelled' || row.status === 'no_show'
            ? 'Cancelled'
            : 'Confirmed',
    notes: row.notes,
  };
}

function mapCustomerRow(row: Database['public']['Tables']['customers']['Row']): CustomerRecord {
  const pts = row.loyalty_points || 0;
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    totalOrders: row.visits_count || 0,
    totalSpent: Number(row.total_spent || 0),
    lastVisit: row.last_visit_at.slice(0, 10),
    favoriteItems: [],
    loyaltyPoints: pts,
    tier: pts >= 1500 ? 'Gold' : pts >= 600 ? 'Silver' : 'Bronze',
    status: row.segment,
    notes: row.notes,
  };
}

function mapCampaignRow(row: Database['public']['Tables']['marketing_campaigns']['Row']): CampaignRecord {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    name: row.name,
    code: row.channel.toUpperCase(),
    type: 'Percentage',
    valueLabel: row.audience || row.channel,
    status: row.status,
    reach: row.reach_count || 0,
    ordersGenerated: row.redemptions_count || 0,
    revenueGenerated: 0,
    redemptionRate: row.reach_count > 0 ? Math.round((row.redemptions_count / row.reach_count) * 100) : 0,
    validUntil: 'Ongoing',
  };
}

function mapIntegrationRow(
  row: Database['public']['Tables']['restaurant_integrations']['Row']
): IntegrationRecord {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    name: row.name,
    category: (row.category || 'POS') as IntegrationRecord['category'],
    description: row.description,
    connected: row.connected,
    lastSync: row.last_synced_at ? new Date(row.last_synced_at).toLocaleString() : 'Never',
  };
}

export const operationsService = {
  async fetchAllRestaurantOperations(restaurantId: string): Promise<{
    inventory: InventoryItem[];
    suppliers: SupplierRecord[];
    purchaseOrders: PurchaseOrderRecord[];
    reservations: ReservationRecord[];
    customers: CustomerRecord[];
    campaigns: CampaignRecord[];
    integrations: IntegrationRecord[];
  }> {
    const client = getSupabaseClient();
    const [invRes, supRes, poRes, resRes, custRes, campRes, intRes] = await Promise.all([
      client.from('inventory_items').select('*').eq('restaurant_id', restaurantId).order('name'),
      client.from('suppliers').select('*').eq('restaurant_id', restaurantId).order('name'),
      client
        .from('purchase_orders')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: false }),
      client
        .from('reservations')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('reservation_time', { ascending: true }),
      client
        .from('customers')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('last_visit_at', { ascending: false }),
      client
        .from('marketing_campaigns')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: false }),
      client
        .from('restaurant_integrations')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('name'),
    ]);

    return {
      inventory: (invRes.data || []).map(mapInventoryRow),
      suppliers: (supRes.data || []).map(mapSupplierRow),
      purchaseOrders: (poRes.data || []).map(mapPurchaseOrderRow),
      reservations: (resRes.data || []).map(mapReservationRow),
      customers: (custRes.data || []).map(mapCustomerRow),
      campaigns: (campRes.data || []).map(mapCampaignRow),
      integrations: (intRes.data || []).map(mapIntegrationRow),
    };
  },

  async createInventoryItem(input: {
    restaurantId: string;
    name: string;
    category: string;
    quantity: number;
    unit: string;
    unitCost: number;
    supplierName: string;
    minStock: number;
  }): Promise<BackendResult<InventoryItem>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('inventory_items')
        .insert({
          restaurant_id: input.restaurantId,
          name: input.name.trim(),
          category: input.category,
          current_qty: input.quantity,
          unit: input.unit.trim() || 'kg',
          unit_cost: input.unitCost,
          supplier_name: input.supplierName.trim(),
          reorder_level: input.minStock,
        })
        .select('*')
        .single();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to add inventory item.') };
      }
      return { ok: true, data: mapInventoryRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to add inventory item.') };
    }
  },

  async adjustInventoryStock(input: {
    restaurantId: string;
    itemId: string;
    delta: number;
    movementType?: 'restock' | 'usage' | 'waste' | 'adjustment';
    reason?: string;
  }): Promise<BackendResult<InventoryItem>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('adjust_inventory_stock', {
        p_restaurant_id: input.restaurantId,
        p_item_id: input.itemId,
        p_delta: input.delta,
        p_movement_type: input.movementType || (input.delta >= 0 ? 'restock' : 'usage'),
        p_reason: input.reason || '',
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to update stock level.') };
      }
      return { ok: true, data: mapInventoryRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to update stock level.') };
    }
  },

  async createSupplier(input: {
    restaurantId: string;
    name: string;
    category: string;
    phone: string;
    email: string;
  }): Promise<BackendResult<SupplierRecord>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('suppliers')
        .insert({
          restaurant_id: input.restaurantId,
          name: input.name.trim(),
          category: input.category.trim() || 'Produce & Grocery',
          phone: input.phone.trim(),
          email: input.email.trim(),
          status: 'Active',
        })
        .select('*')
        .single();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to add supplier.') };
      }
      return { ok: true, data: mapSupplierRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to add supplier.') };
    }
  },

  async createPurchaseOrder(input: {
    restaurantId: string;
    supplierId?: string;
    supplierName: string;
    inventoryItemId?: string;
    itemName: string;
    quantity: number;
    unit: string;
    unitCost: number;
    notes?: string;
  }): Promise<BackendResult<PurchaseOrderRecord>> {
    try {
      const client = getSupabaseClient();
      const poNumber = `PO-${Math.floor(10000 + Math.random() * 90000)}`;
      const lineTotal = Math.round(input.quantity * input.unitCost * 100) / 100;
      const { data: po, error } = await client
        .from('purchase_orders')
        .insert({
          restaurant_id: input.restaurantId,
          po_number: poNumber,
          supplier_id: input.supplierId || null,
          supplier_name: input.supplierName.trim() || 'Vendor',
          status: 'ordered',
          total_cost: lineTotal,
          notes: input.notes || '',
        })
        .select('*')
        .single();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to create purchase order.') };
      }
      const { error: lineErr } = await client.from('purchase_order_items').insert({
        restaurant_id: input.restaurantId,
        purchase_order_id: po.id,
        inventory_item_id: input.inventoryItemId || null,
        item_name: input.itemName,
        quantity: input.quantity,
        unit: input.unit || 'kg',
        unit_cost: input.unitCost,
        line_total: lineTotal,
      });
      if (lineErr) {
        return { ok: false, error: formatBackendError(lineErr, 'Failed to attach PO line item.') };
      }
      return { ok: true, data: mapPurchaseOrderRow(po) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to create purchase order.') };
    }
  },

  async receivePurchaseOrder(
    restaurantId: string,
    poId: string
  ): Promise<BackendResult<PurchaseOrderRecord>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('receive_purchase_order', {
        p_restaurant_id: restaurantId,
        p_po_id: poId,
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to receive purchase order.') };
      }
      return { ok: true, data: mapPurchaseOrderRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to receive purchase order.') };
    }
  },

  async createReservation(input: {
    restaurantId: string;
    tableId?: string | null;
    guestName: string;
    phone: string;
    partySize: number;
    reservationTimeIso: string;
    zone: TableZone;
    notes?: string;
  }): Promise<BackendResult<ReservationRecord>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('create_table_reservation', {
        p_restaurant_id: input.restaurantId,
        p_guest_name: input.guestName.trim(),
        p_guest_phone: input.phone.trim(),
        p_party_size: input.partySize,
        p_reservation_time: input.reservationTimeIso,
        p_duration_mins: 90,
        p_table_id: input.tableId || null,
        p_zone: input.zone,
        p_notes: input.notes || '',
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to schedule reservation.') };
      }
      return { ok: true, data: mapReservationRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to schedule reservation.') };
    }
  },

  async updateReservationStatus(
    restaurantId: string,
    reservationId: string,
    status: ReservationRecord['status']
  ): Promise<BackendResult<ReservationRecord>> {
    try {
      const client = getSupabaseClient();
      const dbStatus =
        status === 'Seated'
          ? 'seated'
          : status === 'Completed'
            ? 'completed'
            : status === 'Cancelled'
              ? 'cancelled'
              : 'confirmed';
      const { data, error } = await client.rpc('update_reservation_status', {
        p_restaurant_id: restaurantId,
        p_reservation_id: reservationId,
        p_status: dbStatus,
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to update reservation.') };
      }
      return { ok: true, data: mapReservationRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to update reservation.') };
    }
  },

  async createCustomer(input: {
    restaurantId: string;
    name: string;
    phone: string;
    email: string;
    notes?: string;
  }): Promise<BackendResult<CustomerRecord>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('customers')
        .insert({
          restaurant_id: input.restaurantId,
          name: input.name.trim(),
          phone: input.phone.trim(),
          email: input.email.trim(),
          notes: input.notes || '',
          segment: 'New',
        })
        .select('*')
        .single();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to add guest profile.') };
      }
      return { ok: true, data: mapCustomerRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to add guest profile.') };
    }
  },

  async awardCustomerPoints(
    restaurantId: string,
    customerId: string,
    delta: number
  ): Promise<BackendResult<CustomerRecord>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('award_customer_loyalty_points', {
        p_restaurant_id: restaurantId,
        p_customer_id: customerId,
        p_points_delta: delta,
        p_spend_delta: 0,
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to adjust loyalty points.') };
      }
      return { ok: true, data: mapCustomerRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to adjust loyalty points.') };
    }
  },

  async createCampaign(input: {
    restaurantId: string;
    name: string;
    channel: 'SMS' | 'Email' | 'WhatsApp' | 'QR Banner';
    audience: string;
  }): Promise<BackendResult<CampaignRecord>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('marketing_campaigns')
        .insert({
          restaurant_id: input.restaurantId,
          name: input.name.trim(),
          channel: input.channel,
          audience: input.audience.trim() || 'All Guests',
          status: 'Active',
        })
        .select('*')
        .single();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to create campaign.') };
      }
      return { ok: true, data: mapCampaignRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to create campaign.') };
    }
  },

  async toggleCampaignStatus(
    campaignId: string,
    currentStatus: CampaignRecord['status']
  ): Promise<BackendResult<CampaignRecord>> {
    try {
      const client = getSupabaseClient();
      const nextStatus: 'Active' | 'Paused' = currentStatus === 'Active' ? 'Paused' : 'Active';
      const { data, error } = await client
        .from('marketing_campaigns')
        .update({ status: nextStatus })
        .eq('id', campaignId)
        .select('*')
        .single();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to update campaign status.') };
      }
      return { ok: true, data: mapCampaignRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to update campaign status.') };
    }
  },

  async toggleIntegration(
    restaurantId: string,
    integrationKey: string,
    name: string,
    category: string,
    description: string,
    nextConnected: boolean
  ): Promise<BackendResult<IntegrationRecord>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('restaurant_integrations')
        .upsert(
          {
            restaurant_id: restaurantId,
            integration_key: integrationKey,
            name,
            category,
            description,
            connected: nextConnected,
            last_synced_at: nextConnected ? new Date().toISOString() : null,
          },
          { onConflict: 'restaurant_id,integration_key' }
        )
        .select('*')
        .single();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to update integration.') };
      }
      return { ok: true, data: mapIntegrationRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to update integration.') };
    }
  },
};
