import { getSupabaseClient } from '../lib/supabase';
import type { Database } from '../lib/supabaseTypes';
import type { DiningTable, TableZone } from '../types/scanza';
import { formatBackendError, mapTableRow, type BackendResult } from './serviceUtils';

export type DiningTableWithToken = DiningTable & {
  qrToken?: string;
  qrTokenVersion?: number;
};

export const tableService = {
  async fetchTables(restaurantId: string): Promise<BackendResult<DiningTableWithToken[]>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('dining_tables')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('table_number', { ascending: true });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load dining tables.') };
      }
      return { ok: true, data: (data || []).map(mapTableRow) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load dining tables.') };
    }
  },

  async createTable(input: {
    restaurantId: string;
    tableNumber: string;
    zone: TableZone;
    seats: number;
  }): Promise<BackendResult<DiningTableWithToken>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('dining_tables')
        .insert({
          restaurant_id: input.restaurantId,
          table_number: input.tableNumber,
          table_name: `Table ${input.tableNumber}`,
          zone: input.zone,
          capacity: Math.max(1, input.seats),
          status: 'available',
          is_active: true,
          qr_active: true,
        })
        .select('*')
        .single();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to create dining table.') };
      }
      return { ok: true, data: mapTableRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to create dining table.') };
    }
  },

  async updateTable(
    tableId: string,
    patch: Partial<DiningTable>
  ): Promise<BackendResult<DiningTableWithToken>> {
    try {
      const client = getSupabaseClient();
      const dbPatch: Database['public']['Tables']['dining_tables']['Update'] = {
        ...(patch.number !== undefined ? { table_number: patch.number } : {}),
        ...(patch.zone !== undefined ? { zone: patch.zone } : {}),
        ...(patch.seats !== undefined ? { capacity: Math.max(1, patch.seats) } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.assignedWaiterId !== undefined
          ? { assigned_waiter_id: patch.assignedWaiterId || null }
          : {}),
        ...(patch.isActive !== undefined
          ? {
              is_active: patch.isActive,
              ...(patch.isActive === false ? { qr_active: false } : {}),
            }
          : {}),
        ...(patch.qrActive !== undefined ? { qr_active: patch.qrActive } : {}),
      };

      const { data, error } = await client
        .from('dining_tables')
        .update(dbPatch)
        .eq('id', tableId)
        .select('*')
        .single();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to update table.') };
      }
      return { ok: true, data: mapTableRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to update table.') };
    }
  },

  async deleteTable(tableId: string): Promise<BackendResult<null>> {
    try {
      const client = getSupabaseClient();
      const { error } = await client.from('dining_tables').delete().eq('id', tableId);
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to delete table.') };
      }
      return { ok: true, data: null };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to delete table.') };
    }
  },

  async regenerateTableQr(tableId: string): Promise<BackendResult<DiningTableWithToken>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('regenerate_table_qr', { p_table_id: tableId });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to rotate QR credentials.') };
      }
      return { ok: true, data: mapTableRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to rotate QR credentials.') };
    }
  },

  async waiterUpdateTableStatus(
    tableId: string,
    status: DiningTable['status']
  ): Promise<BackendResult<DiningTableWithToken>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('waiter_update_table_status', {
        p_table_id: tableId,
        p_status: status,
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to update table status.') };
      }
      return { ok: true, data: mapTableRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to update table status.') };
    }
  },
};
