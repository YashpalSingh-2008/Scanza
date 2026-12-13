import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './supabaseTypes';

export interface SupabaseEnvValidation {
  isConfigured: boolean;
  missingKeys: string[];
  error: string | null;
  url: string | null;
}

function validateSupabaseEnv(): SupabaseEnvValidation {
  const rawUrl = import.meta.env.VITE_SUPABASE_URL?.trim() || '';
  const rawKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() || '';
  const exposedSecret = import.meta.env.VITE_SUPABASE_SECRET_KEY?.trim() || '';

  if (exposedSecret) {
    return {
      isConfigured: false,
      missingKeys: [],
      error:
        'Security violation detected: VITE_SUPABASE_SECRET_KEY must never be defined in browser environment variables. Remove it immediately and use only VITE_SUPABASE_PUBLISHABLE_KEY.',
      url: null,
    };
  }

  const missingKeys: string[] = [];
  if (!rawUrl) missingKeys.push('VITE_SUPABASE_URL');
  if (!rawKey) missingKeys.push('VITE_SUPABASE_PUBLISHABLE_KEY');

  if (missingKeys.length > 0) {
    return {
      isConfigured: false,
      missingKeys,
      error: `Missing required Supabase configuration: ${missingKeys.join(', ')}. Configure .env.local (see .env.example) and restart Vite.`,
      url: null,
    };
  }

  try {
    const parsed = new URL(rawUrl);
    if (!['https:', 'http:'].includes(parsed.protocol)) {
      return {
        isConfigured: false,
        missingKeys: [],
        error: 'VITE_SUPABASE_URL must be an HTTP(S) URL.',
        url: null,
      };
    }
  } catch {
    return {
      isConfigured: false,
      missingKeys: [],
      error: 'VITE_SUPABASE_URL is not a valid URL.',
      url: null,
    };
  }

  if (rawKey.startsWith('sb_secret_') || rawKey.toLowerCase().includes('service_role')) {
    return {
      isConfigured: false,
      missingKeys: [],
      error:
        'Unsafe key configured in VITE_SUPABASE_PUBLISHABLE_KEY. Only publishable/anon keys are permitted in client code.',
      url: null,
    };
  }

  return {
    isConfigured: true,
    missingKeys: [],
    error: null,
    url: rawUrl,
  };
}

export const supabaseConfigState: SupabaseEnvValidation = validateSupabaseEnv();

const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() || '';

/**
 * Single centralized Supabase browser client instance for SCANZA.
 */
export const supabase: SupabaseClient<Database> | null =
  supabaseConfigState.isConfigured && supabaseConfigState.url
    ? createClient<Database>(supabaseConfigState.url, publishableKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          storageKey: 'scanza-supabase-auth',
        },
        realtime: {
          params: {
            eventsPerSecond: 10,
          },
        },
      })
    : null;

export function getSupabaseClient(): SupabaseClient<Database> {
  if (!supabase) {
    throw new Error(
      supabaseConfigState.error ||
        'Supabase client is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.'
    );
  }
  return supabase;
}

/**
 * Local Dev QA Preset flag: disabled automatically in production builds unless explicitly opted in.
 */
export const IS_LOCAL_DEV_PRESETS_ENABLED =
  import.meta.env.DEV && import.meta.env.VITE_ENABLE_LOCAL_DEV_PRESETS === 'true';
