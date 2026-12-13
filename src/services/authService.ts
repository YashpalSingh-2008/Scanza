import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { getSupabaseClient, supabase, supabaseConfigState } from '../lib/supabase';
import type { ScanzaAuthSession, StaffRole } from '../types/scanza';
import { formatBackendError, type BackendResult } from './serviceUtils';

export interface LoginCredentials {
  email: string;
  password: string;
  rememberMe: boolean;
}

export interface SignupInput {
  ownerName: string;
  email: string;
  phone: string;
  password: string;
}

/**
 * Isolated local QA Platform Admin fixture (used ONLY when local Dev QA presets are enabled in dev builds).
 * Production Platform Admin access requires a row in `public.platform_admins` verified via PostgreSQL RLS.
 */
export const DEV_PLATFORM_ADMIN_FIXTURE = {
  userId: 'usr_platform_admin_dev',
  name: 'Rohan Malhotra (Platform Admin)',
  email: 'admin@scanza.platform',
  role: 'Platform Admin' as StaffRole,
  restaurantId: 'platform_root',
  restaurantSlug: 'platform',
  restaurantName: 'SCANZA SaaS Control Plane',
};

export function buildSessionPayload(params: {
  userId: string;
  name: string;
  email: string;
  phone?: string;
  role: StaffRole;
  restaurantId: string;
  restaurantSlug?: string;
  restaurantName: string;
  emailVerified: boolean;
  rememberMe: boolean;
  isDemoSession?: boolean;
}): ScanzaAuthSession {
  const now = Date.now();
  const ttlMs = params.rememberMe ? 7 * 24 * 60 * 60 * 1000 : 8 * 60 * 60 * 1000;
  return {
    signedIn: true,
    userId: params.userId,
    name: params.name,
    email: params.email,
    phone: params.phone,
    role: params.role,
    restaurantId: params.restaurantId,
    restaurantSlug: params.restaurantSlug,
    restaurantName: params.restaurantName,
    emailVerified: params.emailVerified,
    rememberMe: params.rememberMe,
    issuedAt: now,
    expiresAt: now + ttlMs,
    isDemoSession: params.isDemoSession ?? false,
  };
}

export interface SupabaseAuthSignUpResult {
  user: User;
  session: Session | null;
  requiresEmailVerification: boolean;
}

export const scanzaAuthService = {
  isConfigured(): boolean {
    return supabaseConfigState.isConfigured && Boolean(supabase);
  },

  async signUpWithEmail(input: SignupInput): Promise<BackendResult<SupabaseAuthSignUpResult>> {
    try {
      const client = getSupabaseClient();
      const email = input.email.trim().toLowerCase();
      const redirectTo =
        typeof window !== 'undefined' ? `${window.location.origin}/verify-email` : undefined;

      const { data, error } = await client.auth.signUp({
        email,
        password: input.password,
        options: {
          emailRedirectTo: redirectTo,
          data: {
            full_name: input.ownerName.trim(),
            phone: input.phone.trim(),
          },
        },
      });

      if (error) {
        return { ok: false, error: formatBackendError(error, 'Unable to create account.') };
      }

      if (!data.user) {
        return { ok: false, error: 'Signup succeeded without returning a user record.' };
      }

      // Note: Supabase returns identities=[] when email already exists if email confirmation is enabled
      if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return {
          ok: false,
          error: 'An account with this email is already registered. Please sign in instead.',
        };
      }

      return {
        ok: true,
        data: {
          user: data.user,
          session: data.session,
          requiresEmailVerification: !data.session || !data.user.email_confirmed_at,
        },
      };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Unable to create account.') };
    }
  },

  async loginWithPassword(
    credentials: LoginCredentials
  ): Promise<BackendResult<{ user: User; session: Session }>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.auth.signInWithPassword({
        email: credentials.email.trim().toLowerCase(),
        password: credentials.password,
      });

      if (error) {
        return { ok: false, error: formatBackendError(error, 'Unable to sign in.') };
      }
      if (!data.user || !data.session) {
        return { ok: false, error: 'Sign in did not produce a valid authenticated session.' };
      }

      return {
        ok: true,
        data: { user: data.user, session: data.session },
      };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Unable to sign in.') };
    }
  },

  async signOut(): Promise<BackendResult<null>> {
    if (!supabase) return { ok: true, data: null };
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Unable to sign out cleanly.') };
      }
      return { ok: true, data: null };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Unable to sign out cleanly.') };
    }
  },

  async getCurrentSession(): Promise<Session | null> {
    if (!supabase) return null;
    const { data, error } = await supabase.auth.getSession();
    if (error) return null;
    return data.session;
  },

  async getCurrentUser(): Promise<User | null> {
    if (!supabase) return null;
    const { data, error } = await supabase.auth.getUser();
    if (error) return null;
    return data.user;
  },

  onAuthStateChange(
    callback: (event: AuthChangeEvent, session: Session | null) => void
  ): () => void {
    if (!supabase) return () => undefined;
    const { data } = supabase.auth.onAuthStateChange(callback);
    return () => {
      data.subscription.unsubscribe();
    };
  },

  async resendVerificationEmail(email: string): Promise<BackendResult<null>> {
    try {
      const client = getSupabaseClient();
      const redirectTo =
        typeof window !== 'undefined' ? `${window.location.origin}/verify-email` : undefined;
      const { error } = await client.auth.resend({
        type: 'signup',
        email: email.trim().toLowerCase(),
        options: { emailRedirectTo: redirectTo },
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Could not resend verification email.') };
      }
      return {
        ok: true,
        data: null,
        info: 'Verification email requested. Check your inbox and spam folder for the Supabase confirmation link.',
      };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Could not resend verification email.') };
    }
  },

  async requestPasswordReset(email: string): Promise<BackendResult<null>> {
    try {
      const client = getSupabaseClient();
      const redirectTo =
        typeof window !== 'undefined' ? `${window.location.origin}/reset-password` : undefined;
      const { error } = await client.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo,
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Unable to send password reset email.') };
      }
      return {
        ok: true,
        data: null,
        info: 'If an account matches that email, Supabase Auth has dispatched a password recovery link.',
      };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Unable to send password reset email.') };
    }
  },

  async updatePassword(newPassword: string): Promise<BackendResult<null>> {
    try {
      const client = getSupabaseClient();
      const { data: sessionData } = await client.auth.getSession();
      if (!sessionData.session) {
        return {
          ok: false,
          error:
            'No active recovery or authenticated session found. Open the password recovery link sent to your email or sign in first.',
        };
      }

      const { error } = await client.auth.updateUser({ password: newPassword });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Could not update password.') };
      }
      return { ok: true, data: null };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Could not update password.') };
    }
  },
};
