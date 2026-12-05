import type { ScanzaAuthSession, StaffRole } from '../types/scanza';

/**
 * SCANZA Authentication Service Abstraction + Isolated Local Dev Implementation
 *
 * SECURITY NOTICE:
 * - Never stores plaintext passwords in localStorage.
 * - Uses Web Crypto API (SHA-256 + per-user random salt) for local development accounts.
 * - Frontend authentication is strictly for local prototyping and UX state; production
 *   requires a trusted backend API issuing HttpOnly cookies or signed JWTs, enforcing
 *   tenant isolation and RBAC on every endpoint.
 */

const DEV_ACCOUNTS_KEY = 'scanza_dev_auth_accounts_v2';
const RESET_TOKENS_KEY = 'scanza_dev_reset_tokens_v2';

export interface DevAuthAccount {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: StaffRole;
  restaurantId: string;
  restaurantSlug?: string;
  restaurantName: string;
  emailVerified: boolean;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

export interface DevResetToken {
  email: string;
  code: string;
  expiresAt: number;
}

export interface LoginCredentials {
  email: string;
  password: string;
  rememberMe: boolean;
}

export interface SignupInput {
  ownerName: string;
  email: string;
  phone: string;
  restaurantName: string;
  restaurantId: string;
  restaurantSlug?: string;
  password: string;
}

/**
 * Isolated local development Platform Admin test fixture.
 * Never ship static admin credentials in production; replace with backend OIDC/IAM auth.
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

export interface AuthResult<T = ScanzaAuthSession> {
  ok: boolean;
  data?: T;
  error?: string;
  info?: string;
}

async function hashPasswordWithSalt(password: string, salt: string): Promise<string> {
  const payload = `${salt}:${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(payload);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic non-plaintext digest when subtle is unavailable (e.g., insecure HTTP test context)
  let h = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fb_${(h >>> 0).toString(16)}`;
}

function generateSalt(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return Math.random().toString(36).slice(2, 14);
}

function loadDevAccounts(): DevAuthAccount[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DEV_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveDevAccounts(accounts: DevAuthAccount[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEV_ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // Ignore storage quota errors
  }
}

function loadResetTokens(): DevResetToken[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RESET_TOKENS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveResetTokens(tokens: DevResetToken[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RESET_TOKENS_KEY, JSON.stringify(tokens));
  } catch {
    // Ignore storage quota errors
  }
}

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
    isDemoSession: params.isDemoSession ?? true,
  };
}

export const scanzaAuthService = {
  async registerOwner(input: SignupInput): Promise<AuthResult<ScanzaAuthSession>> {
    const emailNorm = input.email.trim().toLowerCase();
    const existing = loadDevAccounts();
    if (existing.some((a) => a.email === emailNorm)) {
      return {
        ok: false,
        error: 'An account with this email already exists in local development storage. Sign in instead.',
      };
    }

    const salt = generateSalt();
    const passwordHash = await hashPasswordWithSalt(input.password, salt);
    const account: DevAuthAccount = {
      id: `usr_${Date.now().toString(36)}`,
      name: input.ownerName.trim(),
      email: emailNorm,
      phone: input.phone.trim(),
      role: 'Owner',
      restaurantId: input.restaurantId,
      restaurantSlug: input.restaurantSlug,
      restaurantName: input.restaurantName.trim(),
      emailVerified: false,
      salt,
      passwordHash,
      createdAt: new Date().toISOString(),
    };

    saveDevAccounts([account, ...existing]);

    return {
      ok: true,
      data: buildSessionPayload({
        userId: account.id,
        name: account.name,
        email: account.email,
        phone: account.phone,
        role: 'Owner',
        restaurantId: account.restaurantId,
        restaurantSlug: account.restaurantSlug,
        restaurantName: account.restaurantName,
        emailVerified: false,
        rememberMe: true,
        isDemoSession: true,
      }),
    };
  },

  async loginWithPassword(
    credentials: LoginCredentials
  ): Promise<AuthResult<ScanzaAuthSession>> {
    const emailNorm = credentials.email.trim().toLowerCase();
    const accounts = loadDevAccounts();
    const found = accounts.find((a) => a.email === emailNorm);

    if (!found) {
      return {
        ok: false,
        error:
          'No registered local account matches that email. Use a role quick-access preset below or create a new restaurant account.',
      };
    }

    const computed = await hashPasswordWithSalt(credentials.password, found.salt);
    if (computed !== found.passwordHash) {
      return {
        ok: false,
        error: 'Incorrect email or password.',
      };
    }

    return {
      ok: true,
      data: buildSessionPayload({
        userId: found.id,
        name: found.name,
        email: found.email,
        phone: found.phone,
        role: found.role,
        restaurantId: found.restaurantId,
        restaurantSlug: found.restaurantSlug,
        restaurantName: found.restaurantName,
        emailVerified: found.emailVerified,
        rememberMe: credentials.rememberMe,
        isDemoSession: true,
      }),
    };
  },

  async requestPasswordReset(email: string): Promise<AuthResult<{ devCode: string }>> {
    const emailNorm = email.trim().toLowerCase();
    const accounts = loadDevAccounts();
    const exists = accounts.some((a) => a.email === emailNorm);
    const code = Math.floor(100000 + Math.random() * 900000).toString();

    const tokens = loadResetTokens().filter((t) => t.email !== emailNorm);
    tokens.push({
      email: emailNorm,
      code,
      expiresAt: Date.now() + 15 * 60 * 1000,
    });
    saveResetTokens(tokens);

    return {
      ok: true,
      data: { devCode: code },
      info: exists
        ? 'Local dev reset code generated. Production email delivery requires a backend mail service.'
        : 'If an account exists for that email, reset instructions are prepared. (Local dev mode: no email server connected.)',
    };
  },

  async resetPassword(params: {
    email: string;
    code: string;
    newPassword: string;
  }): Promise<AuthResult<null>> {
    const emailNorm = params.email.trim().toLowerCase();
    const tokens = loadResetTokens();
    const token = tokens.find(
      (t) => t.email === emailNorm && t.code === params.code.trim() && Date.now() < t.expiresAt
    );

    if (!token) {
      return {
        ok: false,
        error: 'Invalid or expired reset code. Request a new reset code from Forgot Password.',
      };
    }

    const accounts = loadDevAccounts();
    const idx = accounts.findIndex((a) => a.email === emailNorm);
    if (idx === -1) {
      return {
        ok: false,
        error: 'No local registered account found for this email.',
      };
    }

    const salt = generateSalt();
    const passwordHash = await hashPasswordWithSalt(params.newPassword, salt);
    accounts[idx] = { ...accounts[idx], salt, passwordHash };
    saveDevAccounts(accounts);
    saveResetTokens(tokens.filter((t) => t.email !== emailNorm));

    return { ok: true, data: null };
  },

  async changePasswordForSession(params: {
    email: string;
    currentPassword: string;
    newPassword: string;
  }): Promise<AuthResult<null>> {
    const emailNorm = params.email.trim().toLowerCase();
    const accounts = loadDevAccounts();
    const idx = accounts.findIndex((a) => a.email === emailNorm);
    if (idx === -1) {
      return {
        ok: false,
        error:
          'Password updates apply to locally registered accounts; demo role presets require a live backend identity server.',
      };
    }

    const currentHash = await hashPasswordWithSalt(params.currentPassword, accounts[idx].salt);
    if (currentHash !== accounts[idx].passwordHash) {
      return { ok: false, error: 'Current password is incorrect.' };
    }

    const salt = generateSalt();
    const passwordHash = await hashPasswordWithSalt(params.newPassword, salt);
    accounts[idx] = { ...accounts[idx], salt, passwordHash };
    saveDevAccounts(accounts);

    return { ok: true, data: null };
  },

  markDevEmailVerified(email: string): void {
    const emailNorm = email.trim().toLowerCase();
    const accounts = loadDevAccounts();
    const updated = accounts.map((a) =>
      a.email === emailNorm ? { ...a, emailVerified: true } : a
    );
    saveDevAccounts(updated);
  },

  updateDevAccountRestaurant(
    email: string,
    patch: { restaurantName: string; restaurantSlug: string }
  ): void {
    const emailNorm = email.trim().toLowerCase();
    const accounts = loadDevAccounts();
    const updated = accounts.map((a) =>
      a.email === emailNorm
        ? { ...a, restaurantName: patch.restaurantName, restaurantSlug: patch.restaurantSlug }
        : a
    );
    saveDevAccounts(updated);
  },
};
