import { getSupabaseClient } from '../lib/supabase';
import type { Database } from '../lib/supabaseTypes';
import type { ServiceRequestRecord, ServiceRequestStatus } from '../types/scanza';
import {
  appServiceTypeToDb,
  formatBackendError,
  mapServiceRequestRow,
  type BackendResult,
} from './serviceUtils';

export const serviceRequestService = {
  async fetchServiceRequests(restaurantId: string): Promise<BackendResult<ServiceRequestRecord[]>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('service_requests')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load service requests.') };
      }
      return { ok: true, data: (data || []).map(mapServiceRequestRow) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load service requests.') };
    }
  },

  async createServiceRequest(input: {
    restaurantSlug: string;
    tableNumber: string;
    qrToken: string;
    qrSessionId: string;
    typeId: string;
    label: string;
    message?: string;
  }): Promise<BackendResult<ServiceRequestRecord>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('create_service_request', {
        p_restaurant_slug: input.restaurantSlug,
        p_table_number: input.tableNumber,
        p_qr_token: input.qrToken,
        p_request_type: appServiceTypeToDb(input.typeId),
        p_label: input.label,
        p_message: input.message?.trim() || null,
        p_qr_session_id: input.qrSessionId,
      });
      if (error) {
        return {
          ok: false,
          error: formatBackendError(error, 'Unable to send table service request.'),
        };
      }
      const row = data as Database['public']['Tables']['service_requests']['Row'];
      return { ok: true, data: mapServiceRequestRow(row) };
    } catch (err) {
      return {
        ok: false,
        error: formatBackendError(err, 'Unable to send table service request.'),
      };
    }
  },

  async updateStatus(
    requestId: string,
    status: ServiceRequestStatus,
    assignedMemberId?: string
  ): Promise<BackendResult<ServiceRequestRecord>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('update_service_request_status', {
        p_request_id: requestId,
        p_status: status,
        p_assigned_member_id: assignedMemberId || null,
      });
      if (error) {
        return {
          ok: false,
          error: formatBackendError(error, 'Could not update service request.'),
        };
      }
      return { ok: true, data: mapServiceRequestRow(data) };
    } catch (err) {
      return {
        ok: false,
        error: formatBackendError(err, 'Could not update service request.'),
      };
    }
  },
};
