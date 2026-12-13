import type { NavSectionId, RestaurantProfile, ScanzaAuthSession, StaffRole } from '../types/scanza';

export type PermissionKey =
  | 'view:platform_admin'
  | 'manage:platform'
  | 'view:dashboard'
  | 'view:waiter'
  | 'view:staff'
  | 'view:kds'
  | 'view:analytics'
  | 'manage:menu'
  | 'manage:tables'
  | 'manage:qr'
  | 'manage:staff'
  | 'manage:shifts'
  | 'manage:roles'
  | 'manage:settings'
  | 'manage:billing'
  | 'manage:subscription'
  | 'manage:orders'
  | 'manage:kitchen'
  | 'manage:service_requests'
  | 'manage:deliveries'
  | 'manage:inventory';

export type ProtectedAppRoute =
  | '/platform-admin'
  | '/restaurant'
  | '/restaurant/kds'
  | '/waiter'
  | '/staff'
  | '/onboarding'
  | '/account';

export type RestaurantWorkspaceLeaf =
  | 'res-dash'
  | 'kds'
  | 'waiter'
  | 'staff'
  | 'account'
  | 'payment-result';

const ALL_RESTAURANT_OWNER_PERMISSIONS: PermissionKey[] = [
  'view:dashboard',
  'view:waiter',
  'view:staff',
  'view:kds',
  'view:analytics',
  'manage:menu',
  'manage:tables',
  'manage:qr',
  'manage:staff',
  'manage:shifts',
  'manage:roles',
  'manage:settings',
  'manage:billing',
  'manage:subscription',
  'manage:orders',
  'manage:kitchen',
  'manage:service_requests',
  'manage:deliveries',
  'manage:inventory',
];

const ROLE_PERMISSION_MAP: Record<StaffRole, PermissionKey[]> = {
  'Platform Admin': ['view:platform_admin', 'manage:platform'],
  Owner: ALL_RESTAURANT_OWNER_PERMISSIONS,
  Manager: [
    'view:dashboard',
    'view:waiter',
    'view:staff',
    'view:kds',
    'view:analytics',
    'manage:menu',
    'manage:tables',
    'manage:qr',
    'manage:staff',
    'manage:shifts',
    'manage:billing',
    'manage:orders',
    'manage:kitchen',
    'manage:service_requests',
    'manage:deliveries',
    'manage:inventory',
  ],
  Waiter: [
    'view:waiter',
    'manage:tables',
    'manage:orders',
    'manage:service_requests',
    'manage:deliveries',
  ],
  'Kitchen Staff': ['view:kds', 'manage:orders', 'manage:kitchen'],
  Chef: ['view:kds', 'manage:orders', 'manage:kitchen'],
  Cashier: ['view:dashboard', 'manage:billing', 'manage:orders'],
  Receptionist: ['view:dashboard', 'manage:tables'],
};

const ROUTE_ALLOWED_ROLES: Record<ProtectedAppRoute, StaffRole[]> = {
  '/platform-admin': ['Platform Admin'],
  '/restaurant': ['Owner', 'Manager', 'Cashier', 'Receptionist'],
  '/restaurant/kds': ['Owner', 'Manager', 'Kitchen Staff', 'Chef'],
  '/waiter': ['Owner', 'Manager', 'Waiter'],
  '/staff': ['Owner', 'Manager'],
  '/onboarding': ['Owner'],
  '/account': [
    'Platform Admin',
    'Owner',
    'Manager',
    'Waiter',
    'Kitchen Staff',
    'Chef',
    'Cashier',
    'Receptionist',
  ],
};

const MANAGER_ALLOWED_SECTIONS: Set<NavSectionId> = new Set([
  'command-center',
  'live-operations',
  'analytics',
  'reports',
  'orders',
  'kitchen',
  'tables',
  'reservations',
  'waiters',
  'staff',
  'menu',
  'qr',
  'customers',
  'reviews',
  'payments',
  'billing',
  'inventory',
  'suppliers',
  'marketing',
  'loyalty',
  'scanza-ai',
  'forecasting',
  'activity-logs',
  'support',
]);

const CASHIER_ALLOWED_SECTIONS: Set<NavSectionId> = new Set([
  'orders',
  'billing',
  'payments',
  'tables',
  'customers',
]);

const RECEPTIONIST_ALLOWED_SECTIONS: Set<NavSectionId> = new Set([
  'tables',
  'reservations',
  'customers',
]);

export function buildRestaurantRoute(
  restaurantSlug: string | undefined,
  leaf: RestaurantWorkspaceLeaf
): string {
  const clean = (restaurantSlug || '').trim();
  if (!clean) {
    if (leaf === 'kds') return '/restaurant/kds';
    if (leaf === 'waiter') return '/waiter';
    if (leaf === 'staff') return '/staff';
    if (leaf === 'account') return '/account';
    return '/restaurant';
  }
  const safeSlug = encodeURIComponent(clean);
  return `/res/${safeSlug}/${leaf}`;
}

export function getPermissionsForRole(role: StaffRole): PermissionKey[] {
  return ROLE_PERMISSION_MAP[role] ?? [];
}

export function isSessionValid(session: ScanzaAuthSession | null | undefined): boolean {
  if (!session || !session.signedIn) return false;
  if (!session.expiresAt) return true;
  return Date.now() < session.expiresAt;
}

export function hasPermission(
  session: ScanzaAuthSession | null | undefined,
  permission: PermissionKey
): boolean {
  if (!session || !isSessionValid(session)) return false;
  return getPermissionsForRole(session.role).includes(permission);
}

export function canAccessRoute(
  session: ScanzaAuthSession | null | undefined,
  route: ProtectedAppRoute
): boolean {
  if (!session || !isSessionValid(session)) return false;
  const allowed = ROUTE_ALLOWED_ROLES[route];
  return allowed.includes(session.role);
}

export function canAccessDashboardSection(
  role: StaffRole,
  sectionId: NavSectionId
): boolean {
  if (role === 'Owner') return true;
  if (role === 'Manager') return MANAGER_ALLOWED_SECTIONS.has(sectionId);
  if (role === 'Cashier') return CASHIER_ALLOWED_SECTIONS.has(sectionId);
  if (role === 'Receptionist') return RECEPTIONIST_ALLOWED_SECTIONS.has(sectionId);
  return false;
}

export function getDefaultHomeRoute(
  role: StaffRole,
  restaurantSlug = ''
): string {
  switch (role) {
    case 'Platform Admin':
      return '/platform-admin';
    case 'Owner':
    case 'Manager':
    case 'Cashier':
    case 'Receptionist':
      return buildRestaurantRoute(restaurantSlug, 'res-dash');
    case 'Waiter':
      return buildRestaurantRoute(restaurantSlug, 'waiter');
    case 'Kitchen Staff':
    case 'Chef':
      return buildRestaurantRoute(restaurantSlug, 'kds');
    default:
      return '/login';
  }
}

export type TenantAccessCheck =
  | { ok: true; restaurant: RestaurantProfile }
  | { ok: false; reason: 'not-found' | 'cross-tenant-denied'; targetRestaurant?: RestaurantProfile };

/**
 * Enforces strict multi-tenant boundary on restaurant-scoped URLs (`/res/:restaurantSlug/...`).
 * A restaurant user can ONLY access their own `session.restaurantId` tenant.
 */
export function validateTenantSlugAccess(
  session: ScanzaAuthSession,
  requestedSlug: string | undefined,
  restaurants: RestaurantProfile[]
): TenantAccessCheck {
  if (!requestedSlug) {
    const own = restaurants.find((r) => r.id === session.restaurantId);
    return own ? { ok: true, restaurant: own } : { ok: false, reason: 'not-found' };
  }

  const norm = requestedSlug.trim().toLowerCase();
  const target = restaurants.find(
    (r) =>
      r.slug.toLowerCase() === norm ||
      (r.aliases || []).some((a) => a.toLowerCase() === norm)
  );

  if (!target) {
    return { ok: false, reason: 'not-found' };
  }

  // Platform Admin has a dedicated /platform-admin console and does not impersonate tenant staff consoles
  if (session.role === 'Platform Admin' || target.id !== session.restaurantId) {
    return { ok: false, reason: 'cross-tenant-denied', targetRestaurant: target };
  }

  return { ok: true, restaurant: target };
}

export interface RoleDefinitionMeta {
  role: 'Owner' | 'Manager' | 'Waiter' | 'Kitchen Staff';
  summary: string;
  routes: string[];
  permissions: { label: string; granted: boolean }[];
}

export const CORE_ROLE_MATRIX: RoleDefinitionMeta[] = [
  {
    role: 'Owner',
    summary: 'Complete tenant authority over orders, menu, tables, subscription, staff, and configuration.',
    routes: [
      '/res/:slug/res-dash',
      '/res/:slug/staff',
      '/res/:slug/waiter',
      '/res/:slug/kds',
      '/onboarding',
      '/res/:slug/account',
    ],
    permissions: [
      { label: 'Full Tenant Dashboard, Reports & Analytics', granted: true },
      { label: 'Restaurant Settings, Tax, Billing & Plan', granted: true },
      { label: 'Staff Directory, Invites & Role Matrix', granted: true },
      { label: 'Waiter Display & KDS Access', granted: true },
    ],
  },
  {
    role: 'Manager',
    summary: 'Operational command over floor service, shifts, orders, menu, and staff coordination.',
    routes: ['/res/:slug/res-dash', '/res/:slug/staff', '/res/:slug/waiter', '/res/:slug/kds'],
    permissions: [
      { label: 'Operational Dashboard & Live Floor', granted: true },
      { label: 'Staff Roster, Shifts & Table Assignments', granted: true },
      { label: 'Waiter Display & KDS Access', granted: true },
      { label: 'Role Matrix, Subscription & Tax Settings', granted: false },
    ],
  },
  {
    role: 'Waiter',
    summary: 'Focused floor execution: assigned tables, service calls, food pickup, and delivery.',
    routes: ['/res/:slug/waiter', '/res/:slug/account'],
    permissions: [
      { label: 'Waiter Command Center & Tables', granted: true },
      { label: 'Accept & Complete Service Calls', granted: true },
      { label: 'Confirm Food Pickup & Mark Served', granted: true },
      { label: 'Owner Dashboard, Staff & KDS', granted: false },
    ],
  },
  {
    role: 'Kitchen Staff',
    summary: 'Dedicated kitchen pass execution: ticket acceptance, item prep, and ready handoff.',
    routes: ['/res/:slug/kds', '/res/:slug/account'],
    permissions: [
      { label: 'Kitchen Display System (KDS)', granted: true },
      { label: 'Item Prep Checklists & Ready Triggers', granted: true },
      { label: 'Owner Dashboard, Staff & Waiter Views', granted: false },
      { label: 'Billing & Restaurant Settings', granted: false },
    ],
  },
];
