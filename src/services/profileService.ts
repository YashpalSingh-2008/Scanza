import { getSupabaseClient } from '../lib/supabase';
import type { Database } from '../lib/supabaseTypes';
import { formatBackendError, type BackendResult } from './serviceUtils';

export type ProfileRow = Database['public']['Tables']['profiles']['Row'];

export const profileService = {
  async fetchProfile(userId: string): Promise<BackendResult<ProfileRow | null>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load user profile.') };
      }
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load user profile.') };
    }
  },

  async updateProfile(
    userId: string,
    patch: { full_name?: string; phone?: string | null; avatar_url?: string | null }
  ): Promise<BackendResult<ProfileRow>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('profiles')
        .update(patch)
        .eq('id', userId)
        .select('*')
        .single();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to update profile.') };
      }
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to update profile.') };
    }
  },

  async isPlatformAdmin(userId: string): Promise<boolean> {
    try {
      const client = getSupabaseClient();
      const { data: rpcOk, error: rpcErr } = await client.rpc('is_platform_admin');
      if (!rpcErr && typeof rpcOk === 'boolean') {
        return rpcOk;
      }
      const { data, error } = await client
        .from('platform_admins')
        .select('user_id')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) return false;
      return Boolean(data?.user_id);
    } catch {
      return false;
    }
  },
};
