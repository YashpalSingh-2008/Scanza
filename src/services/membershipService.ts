import { getSupabaseClient } from '../lib/supabase';
import type { Database } from '../lib/supabaseTypes';
import type {
  PendingStaffInvitation,
  ShiftRecord,
  StaffInvitation,
  StaffMember,
  StaffRole,
  TableZone,
} from '../types/scanza';
import {
  dbRoleToStaffRole,
  formatBackendError,
  mapMemberRowToStaff,
  staffRoleToDbRole,
  type BackendResult,
} from './serviceUtils';

export type RestaurantMemberRow = Database['public']['Tables']['restaurant_members']['Row'];

function mapInvitationRow(
  row: Database['public']['Tables']['staff_invitations']['Row']
): StaffInvitation {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    name: row.full_name,
    email: row.email,
    phone: row.phone,
    role: dbRoleToStaffRole(row.role),
    zone: (row.zone || 'Main Dining') as StaffInvitation['zone'],
    status:
      row.status === 'accepted'
        ? 'Accepted'
        : row.status === 'revoked' || row.status === 'rejected' || row.status === 'expired'
          ? 'Revoked'
          : 'Pending',
    invitedAt: row.created_at.slice(0, 10),
  };
}

function mapShiftRow(row: Database['public']['Tables']['staff_shifts']['Row']): ShiftRecord {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    staffId: row.member_id || '',
    staffName: row.staff_name,
    role: (row.role || 'Waiter') as StaffRole,
    dateLabel: row.shift_date,
    startTime: row.start_time,
    endTime: row.end_time,
    zone: (row.zone || 'Main Dining') as ShiftRecord['zone'],
    status:
      row.status === 'active'
        ? 'Active'
        : row.status === 'completed'
          ? 'Completed'
          : row.status === 'missed'
            ? 'Missed'
            : 'Scheduled',
  };
}

export const membershipService = {
  async fetchMyMemberships(userId: string): Promise<BackendResult<RestaurantMemberRow[]>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('restaurant_members')
        .select('*')
        .eq('user_id', userId)
        .eq('status', 'active')
        .order('created_at', { ascending: true });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load restaurant memberships.') };
      }
      return { ok: true, data: data || [] };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load restaurant memberships.') };
    }
  },

  async fetchRestaurantMembers(restaurantId: string): Promise<BackendResult<StaffMember[]>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('restaurant_members')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: false });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load staff roster.') };
      }
      return { ok: true, data: (data || []).map(mapMemberRowToStaff) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load staff roster.') };
    }
  },

  async updateMember(
    memberId: string,
    patch: {
      restaurant_id?: string;
      display_name?: string;
      phone?: string;
      zone?: string;
      shift?: string;
      role?: StaffRole;
      status?: 'active' | 'invited' | 'inactive';
    }
  ): Promise<BackendResult<StaffMember>> {
    try {
      const client = getSupabaseClient();
      if (patch.restaurant_id && (patch.role || patch.status || patch.zone || patch.shift)) {
        const { data, error } = await client.rpc('update_staff_member', {
          p_restaurant_id: patch.restaurant_id,
          p_member_id: memberId,
          p_role: patch.role ? staffRoleToDbRole(patch.role) : null,
          p_status: patch.status === 'inactive' ? 'inactive' : patch.status === 'active' ? 'active' : null,
          p_zone: patch.zone || null,
          p_shift: patch.shift || null,
        });
        if (error) {
          return { ok: false, error: formatBackendError(error, 'Failed to update staff member.') };
        }
        return { ok: true, data: mapMemberRowToStaff(data) };
      }

      const payload: Database['public']['Tables']['restaurant_members']['Update'] = {
        display_name: patch.display_name,
        phone: patch.phone,
        zone: patch.zone,
        shift: patch.shift,
        status: patch.status,
        ...(patch.role ? { role: staffRoleToDbRole(patch.role) } : {}),
      };
      const { data, error } = await client
        .from('restaurant_members')
        .update(payload)
        .eq('id', memberId)
        .select('*')
        .single();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to update staff member.') };
      }
      return { ok: true, data: mapMemberRowToStaff(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to update staff member.') };
    }
  },

  async removeMember(restaurantId: string, memberId: string): Promise<BackendResult<void>> {
    try {
      const client = getSupabaseClient();
      const { error } = await client.rpc('remove_staff_member', {
        p_restaurant_id: restaurantId,
        p_member_id: memberId,
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to remove staff member.') };
      }
      return { ok: true, data: undefined };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to remove staff member.') };
    }
  },

  async fetchInvitations(restaurantId: string): Promise<BackendResult<StaffInvitation[]>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('staff_invitations')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: false });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load staff invitations.') };
      }
      return { ok: true, data: (data || []).map(mapInvitationRow) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load staff invitations.') };
    }
  },

  async inviteStaffMember(input: {
    restaurantId: string;
    email: string;
    name: string;
    phone?: string;
    role: StaffRole;
    zone: TableZone | 'Kitchen' | 'Front Desk';
    shift?: string;
  }): Promise<BackendResult<{ invitation: StaffInvitation; emailDispatched: boolean; emailNotice?: string }>> {
    try {
      const client = getSupabaseClient();
      const dbRole = staffRoleToDbRole(input.role);
      if (dbRole === 'owner') {
        return { ok: false, error: 'Owners cannot be invited via staff invitations.' };
      }

      const { data, error } = await client.rpc('invite_staff_member', {
        p_restaurant_id: input.restaurantId,
        p_email: input.email.trim(),
        p_full_name: input.name.trim(),
        p_role: dbRole,
        p_phone: input.phone?.trim() || '',
        p_zone: input.zone || 'Main Dining',
        p_shift: input.shift || 'Full Day',
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Could not create staff invitation.') };
      }

      let emailDispatched = false;
      let emailNotice: string | undefined;
      try {
        const { data: fnData } = await client.functions.invoke('invite-staff-email', {
          body: {
            inviteId: data.id,
            redirectTo: `${window.location.origin}/onboarding`,
          },
        });
        if (fnData && typeof fnData === 'object') {
          emailDispatched = Boolean((fnData as { delivered?: boolean }).delivered);
          emailNotice = (fnData as { reason?: string }).reason;
        }
      } catch {
        emailDispatched = false;
      }

      return {
        ok: true,
        data: {
          invitation: mapInvitationRow(data),
          emailDispatched,
          emailNotice,
        },
      };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Could not create staff invitation.') };
    }
  },

  async revokeInvitation(restaurantId: string, inviteId: string): Promise<BackendResult<StaffInvitation>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('revoke_staff_invitation', {
        p_restaurant_id: restaurantId,
        p_invite_id: inviteId,
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to revoke invitation.') };
      }
      return { ok: true, data: mapInvitationRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to revoke invitation.') };
    }
  },

  async fetchMyPendingInvitations(): Promise<BackendResult<PendingStaffInvitation[]>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('fetch_my_pending_invitations');
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to check pending invitations.') };
      }
      const rows = (data || []) as Array<{
        id: string;
        restaurant_id: string;
        restaurant_name: string;
        restaurant_slug: string;
        email: string;
        full_name: string;
        role: 'owner' | 'manager' | 'waiter' | 'kitchen_staff';
        zone: string;
        shift: string;
        invited_by_name: string;
        expires_at: string;
        created_at: string;
      }>;
      return {
        ok: true,
        data: rows.map((row) => ({
          id: row.id,
          restaurantId: row.restaurant_id,
          restaurantName: row.restaurant_name,
          restaurantSlug: row.restaurant_slug,
          email: row.email,
          fullName: row.full_name,
          role: dbRoleToStaffRole(row.role),
          zone: row.zone,
          shift: row.shift,
          invitedByName: row.invited_by_name,
          expiresAt: row.expires_at,
          createdAt: row.created_at,
        })),
      };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to check pending invitations.') };
    }
  },

  async acceptInvitation(inviteId: string): Promise<BackendResult<StaffMember>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('accept_staff_invitation', {
        p_invite_id: inviteId,
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Could not accept invitation.') };
      }
      return { ok: true, data: mapMemberRowToStaff(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Could not accept invitation.') };
    }
  },

  async rejectInvitation(inviteId: string): Promise<BackendResult<void>> {
    try {
      const client = getSupabaseClient();
      const { error } = await client.rpc('reject_staff_invitation', {
        p_invite_id: inviteId,
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Could not decline invitation.') };
      }
      return { ok: true, data: undefined };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Could not decline invitation.') };
    }
  },

  async fetchShifts(restaurantId: string): Promise<BackendResult<ShiftRecord[]>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('staff_shifts')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('shift_date', { ascending: false });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load staff shifts.') };
      }
      return { ok: true, data: (data || []).map(mapShiftRow) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load staff shifts.') };
    }
  },

  async createShift(input: {
    restaurantId: string;
    memberId?: string;
    staffName: string;
    role: StaffRole;
    dateLabel: string;
    startTime: string;
    endTime: string;
    zone: string;
  }): Promise<BackendResult<ShiftRecord>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('staff_shifts')
        .insert({
          restaurant_id: input.restaurantId,
          member_id: input.memberId || null,
          staff_name: input.staffName,
          role: input.role,
          shift_date: /^\d{4}-\d{2}-\d{2}$/.test(input.dateLabel)
            ? input.dateLabel
            : new Date().toISOString().slice(0, 10),
          start_time: input.startTime,
          end_time: input.endTime,
          zone: input.zone,
          status: 'scheduled',
        })
        .select('*')
        .single();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to schedule shift.') };
      }
      return { ok: true, data: mapShiftRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to schedule shift.') };
    }
  },

  async updateShiftStatus(
    shiftId: string,
    status: ShiftRecord['status']
  ): Promise<BackendResult<ShiftRecord>> {
    try {
      const client = getSupabaseClient();
      const dbStatus =
        status === 'Active'
          ? 'active'
          : status === 'Completed'
            ? 'completed'
            : status === 'Missed'
              ? 'missed'
              : 'scheduled';
      const { data, error } = await client
        .from('staff_shifts')
        .update({ status: dbStatus })
        .eq('id', shiftId)
        .select('*')
        .single();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to update shift status.') };
      }
      return { ok: true, data: mapShiftRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to update shift status.') };
    }
  },
};
