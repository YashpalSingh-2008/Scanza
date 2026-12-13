import { getSupabaseClient } from '../lib/supabase';
import type { Database } from '../lib/supabaseTypes';
import type {
  DiningTable,
  MenuCategory,
  MenuItem,
  RestaurantProfile,
  RestaurantSubscription,
  ReviewRecord,
  ScanzaOrder,
  ServiceRequestRecord,
} from '../types/scanza';
import { normalizeTableNumber } from '../utils/scanzaFormatters';
import { isSubscriptionActiveOrTrial } from './plansService';
import {
  formatBackendError,
  mapCategoryRow,
  mapMenuItemRow,
  mapOrderRow,
  mapRestaurantRowToProfile,
  mapReviewRow,
  mapServiceRequestRow,
  type BackendResult,
} from './serviceUtils';

/**
 * QR Entry Token & Customer Session Isolation Helper
 *
 * Production mode verifies table QR links via Supabase `validate_table_qr` RPC (backed by
 * random server-rotated `dining_tables.qr_token` values that are never exposed to `anon` reads).
 * Local Dev QA Preset fixtures retain deterministic tokens solely for unconnected sandbox tables.
 */

const DEV_QR_SALT = 'scanza-qr-v2-locator';
const CUSTOMER_SESSION_STORAGE_PREFIX = 'scanza_customer_session_v2_';

function computeClientToken(slug: string, tableNumber: string): string {
  const input = `${DEV_QR_SALT}:${slug.toLowerCase()}:${tableNumber.toUpperCase()}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const partA = (h1 >>> 0).toString(36).padStart(6, '0').slice(0, 6);
  const partB = (h2 >>> 0).toString(36).padStart(6, '0').slice(0, 6);
  return `${partA}${partB}`;
}

export function buildTableQrPath(
  slug: string,
  tableNumber: string,
  serverQrToken?: string
): string {
  const normalizedTable = normalizeTableNumber(tableNumber);
  const token = serverQrToken || computeClientToken(slug, normalizedTable);
  return `/res/${encodeURIComponent(slug)}/menu/${encodeURIComponent(normalizedTable)}?tkn=${encodeURIComponent(token)}`;
}

export interface RemoteQrValidationPayload {
  valid: boolean;
  reason?: string;
  title?: string;
  message?: string;
  tokenVerified?: boolean;
  guestSessionToken?: string;
  restaurant?: RestaurantProfile;
  table?: DiningTable;
  categories?: MenuCategory[];
  menuItems?: MenuItem[];
  reviews?: ReviewRecord[];
}

function getGuestSessionStorageKey(slug: string, tableNumber: string): string {
  return `scanza_qr_guest_session::${slug.toLowerCase()}::${normalizeTableNumber(tableNumber)}`;
}

export function getStoredGuestSessionToken(slug: string, tableNumber: string): string | null {
  try {
    return window.sessionStorage.getItem(getGuestSessionStorageKey(slug, tableNumber));
  } catch {
    return null;
  }
}

export function setStoredGuestSessionToken(slug: string, tableNumber: string, token: string): void {
  try {
    window.sessionStorage.setItem(getGuestSessionStorageKey(slug, tableNumber), token);
  } catch {
    // Ignore storage quota / privacy mode failures
  }
}

export async function validateTableQrRemote(params: {
  slug: string;
  tableNumber: string;
  token: string | null;
  guestSessionToken?: string | null;
}): Promise<BackendResult<RemoteQrValidationPayload>> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('validate_table_qr', {
      p_restaurant_slug: params.slug,
      p_table_number: params.tableNumber,
      p_qr_token: params.token,
      p_guest_session_token: params.guestSessionToken ?? null,
    });
    if (error) {
      return { ok: false, error: formatBackendError(error, 'Unable to verify table QR code.') };
    }
    const raw = data as {
      valid: boolean;
      reason?: string;
      title?: string;
      message?: string;
      tokenVerified?: boolean;
      guestSessionToken?: string;
      restaurant?: Database['public']['Tables']['restaurants']['Row'];
      table?: {
        id: string;
        restaurant_id: string;
        table_number: string;
        zone: DiningTable['zone'];
        capacity: number;
        status: DiningTable['status'];
        is_active: boolean;
      };
      categories?: Database['public']['Tables']['menu_categories']['Row'][];
      menuItems?: Database['public']['Tables']['menu_items']['Row'][];
      reviews?: Database['public']['Tables']['reviews']['Row'][];
    };

    if (!raw.valid || !raw.restaurant || !raw.table) {
      return {
        ok: true,
        data: {
          valid: false,
          reason: raw.reason || 'invalid-token',
          title: raw.title || 'Invalid QR Code',
          message: raw.message || 'Please scan the physical QR standee on your table.',
        },
      };
    }

    return {
      ok: true,
      data: {
        valid: true,
        tokenVerified: Boolean(raw.tokenVerified),
        guestSessionToken: raw.guestSessionToken,
        restaurant: mapRestaurantRowToProfile(raw.restaurant),
        table: {
          id: raw.table.id,
          restaurantId: raw.table.restaurant_id,
          number: raw.table.table_number,
          zone: raw.table.zone,
          seats: raw.table.capacity,
          status: raw.table.status || 'available',
          assignedWaiterId: '',
          guestCount: 0,
          occupiedMins: 0,
          currentAmount: 0,
          isActive: raw.table.is_active,
          qrActive: true,
          qrCreatedAt: new Date().toISOString().slice(0, 10),
        },
        categories: (raw.categories || []).map(mapCategoryRow),
        menuItems: (raw.menuItems || []).map(mapMenuItemRow),
        reviews: (raw.reviews || []).map(mapReviewRow),
      },
    };
  } catch (err) {
    return { ok: false, error: formatBackendError(err, 'Unable to verify table QR code.') };
  }
}

export async function fetchQrTableSessionStateRemote(params: {
  slug: string;
  tableNumber: string;
  token: string;
  qrSessionId: string;
}): Promise<BackendResult<{ orders: ScanzaOrder[]; serviceRequests: ServiceRequestRecord[] }>> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('get_qr_table_session_state', {
      p_restaurant_slug: params.slug,
      p_table_number: params.tableNumber,
      p_qr_token: params.token,
      p_qr_session_id: params.qrSessionId,
    });
    if (error) {
      return { ok: false, error: formatBackendError(error, 'Failed to sync order tracker.') };
    }
    const raw = data as {
      orders?: (Database['public']['Tables']['orders']['Row'] & {
        items?: Database['public']['Tables']['order_items']['Row'][];
      })[];
      serviceRequests?: Database['public']['Tables']['service_requests']['Row'][];
    };

    return {
      ok: true,
      data: {
        orders: (raw?.orders || []).map((o) => mapOrderRow(o, params.slug, o.items || [])),
        serviceRequests: (raw?.serviceRequests || []).map(mapServiceRequestRow),
      },
    };
  } catch (err) {
    return { ok: false, error: formatBackendError(err, 'Failed to sync order tracker.') };
  }
}

export async function submitVerifiedReviewRemote(params: {
  slug: string;
  tableNumber: string;
  token: string;
  qrSessionId: string;
  orderId: string;
  customerName: string;
  overall: number;
  food: number;
  service: number;
  ambience: number;
  comment: string;
}): Promise<BackendResult<ReviewRecord>> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('submit_verified_order_review', {
      p_restaurant_slug: params.slug,
      p_table_number: params.tableNumber,
      p_qr_token: params.token,
      p_qr_session_id: params.qrSessionId,
      p_order_id: params.orderId,
      p_customer_name: params.customerName,
      p_overall: params.overall,
      p_food: params.food,
      p_service: params.service,
      p_ambience: params.ambience,
      p_comment: params.comment,
    });
    if (error) {
      return { ok: false, error: formatBackendError(error, 'Unable to submit review.') };
    }
    return { ok: true, data: mapReviewRow(data) };
  } catch (err) {
    return { ok: false, error: formatBackendError(err, 'Unable to submit review.') };
  }
}

export function validateQrToken(slug: string, tableNumber: string, token: string | null): boolean {
  if (!token) return false;
  return token === computeClientToken(slug, normalizeTableNumber(tableNumber));
}

export type QrValidationResult =
  | {
      valid: true;
      restaurant: RestaurantProfile;
      table: DiningTable;
      tokenVerified: boolean;
    }
  | {
      valid: false;
      reason:
        | 'missing-qr'
        | 'invalid-restaurant'
        | 'restaurant-closed'
        | 'subscription-inactive'
        | 'invalid-table'
        | 'table-unavailable'
        | 'invalid-token';
      title: string;
      message: string;
      restaurant?: RestaurantProfile;
    };

export function validateCustomerQrEntry(params: {
  restaurants: RestaurantProfile[];
  tables: DiningTable[];
  subscriptions?: RestaurantSubscription[];
  slug?: string;
  tableParam?: string;
  token?: string | null;
}): QrValidationResult {
  const { restaurants, tables, subscriptions, slug, tableParam, token } = params;

  if (!slug || !tableParam) {
    return {
      valid: false,
      reason: 'missing-qr',
      title: 'Scan a Table QR Code',
      message:
        'This menu requires a valid restaurant and table QR code. Please scan the QR standee on your table to browse and order.',
    };
  }

  const normalizedSlug = slug.trim().toLowerCase();
  const restaurant = restaurants.find(
    (r) =>
      r.slug.toLowerCase() === normalizedSlug ||
      (r.aliases || []).some((a) => a.toLowerCase() === normalizedSlug)
  );

  if (!restaurant) {
    return {
      valid: false,
      reason: 'invalid-restaurant',
      title: 'Restaurant Not Found',
      message:
        'The QR code you scanned does not match an active restaurant on SCANZA. Ask your server for a fresh table QR code.',
    };
  }

  if (restaurant.platformSuspended) {
    return {
      valid: false,
      reason: 'subscription-inactive',
      title: `${restaurant.name} QR Ordering Paused`,
      message:
        'Digital table ordering is currently paused for this restaurant. Please place your order directly with your server.',
      restaurant,
    };
  }

  if (subscriptions && subscriptions.length > 0) {
    const sub = subscriptions.find((s) => s.restaurantId === restaurant.id);
    if (sub && !isSubscriptionActiveOrTrial(sub)) {
      return {
        valid: false,
        reason: 'subscription-inactive',
        title: `${restaurant.name} QR Menu Temporarily Unavailable`,
        message:
          'Online QR ordering for this restaurant is currently paused pending subscription renewal. Please order with your server.',
        restaurant,
      };
    }
  }

  if (restaurant.status === 'closed') {
    return {
      valid: false,
      reason: 'restaurant-closed',
      title: `${restaurant.name} is Currently Closed`,
      message: `Digital ordering is closed right now. Opening hours: ${restaurant.openingHours}.`,
      restaurant,
    };
  }

  const normalizedTable = normalizeTableNumber(tableParam, '');
  const restaurantTables = tables.filter((t) => t.restaurantId === restaurant.id);
  const table = restaurantTables.find(
    (t) => t.number.toUpperCase() === normalizedTable.toUpperCase()
  );

  if (!table) {
    return {
      valid: false,
      reason: 'invalid-table',
      title: 'Table Reference Not Recognized',
      message: `Table "${tableParam}" is not registered at ${restaurant.name}. Please rescan the QR standee at your table.`,
      restaurant,
    };
  }

  if (table.isActive === false || !table.qrActive) {
    return {
      valid: false,
      reason: 'table-unavailable',
      title: `Table ${table.number} QR is Disabled`,
      message:
        'QR ordering for this table is currently inactive or disabled by the restaurant team. Please ask your waiter for assistance.',
      restaurant,
    };
  }

  const tokenVerified = token ? validateQrToken(restaurant.slug, table.number, token) : false;
  if (token && !tokenVerified) {
    return {
      valid: false,
      reason: 'invalid-token',
      title: 'Invalid or Expired QR Link',
      message:
        'This table QR signature is invalid or outdated. Please scan the physical QR code at your table again.',
      restaurant,
    };
  }

  return {
    valid: true,
    restaurant,
    table,
    tokenVerified,
  };
}

export interface CustomerTableSession {
  sessionId: string;
  restaurantId: string;
  tableNumber: string;
  orderIds: string[];
  reviewedOrderIds?: string[];
  createdAt: string;
}

export function getOrCreateCustomerSession(
  restaurantId: string,
  tableNumber: string
): CustomerTableSession {
  const key = `${CUSTOMER_SESSION_STORAGE_PREFIX}${restaurantId}_${tableNumber.toUpperCase()}`;
  const fallback: CustomerTableSession = {
    sessionId: `qrs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    restaurantId,
    tableNumber: tableNumber.toUpperCase(),
    orderIds: [],
    reviewedOrderIds: [],
    createdAt: new Date().toISOString(),
  };

  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as CustomerTableSession;
      if (parsed && parsed.sessionId && Array.isArray(parsed.orderIds)) {
        return {
          ...parsed,
          reviewedOrderIds: Array.isArray(parsed.reviewedOrderIds) ? parsed.reviewedOrderIds : [],
        };
      }
    }
    window.sessionStorage.setItem(key, JSON.stringify(fallback));
    return fallback;
  } catch {
    return fallback;
  }
}

export function recordOrderInCustomerSession(
  restaurantId: string,
  tableNumber: string,
  orderId: string
): CustomerTableSession {
  const key = `${CUSTOMER_SESSION_STORAGE_PREFIX}${restaurantId}_${tableNumber.toUpperCase()}`;
  const current = getOrCreateCustomerSession(restaurantId, tableNumber);
  const updated: CustomerTableSession = {
    ...current,
    orderIds: current.orderIds.includes(orderId) ? current.orderIds : [orderId, ...current.orderIds],
  };
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(key, JSON.stringify(updated));
    } catch {
      // Ignore storage failures
    }
  }
  return updated;
}

export function recordReviewInCustomerSession(
  restaurantId: string,
  tableNumber: string,
  orderId: string
): CustomerTableSession {
  const key = `${CUSTOMER_SESSION_STORAGE_PREFIX}${restaurantId}_${tableNumber.toUpperCase()}`;
  const current = getOrCreateCustomerSession(restaurantId, tableNumber);
  const existing = current.reviewedOrderIds || [];
  const updated: CustomerTableSession = {
    ...current,
    reviewedOrderIds: existing.includes(orderId) ? existing : [orderId, ...existing],
  };
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(key, JSON.stringify(updated));
    } catch {
      // Ignore storage failures
    }
  }
  return updated;
}
