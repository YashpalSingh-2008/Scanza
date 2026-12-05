import type { DiningTable, RestaurantProfile, RestaurantSubscription } from '../types/scanza';
import { normalizeTableNumber } from '../utils/scanzaFormatters';
import { isSubscriptionActiveOrTrial } from './plansService';

/**
 * QR Entry Token & Customer Session Isolation Helper
 *
 * SECURITY NOTE:
 * A QR code is a locator, not an authentication secret. On a frontend-only prototype,
 * deterministic client tokens prevent accidental route typos and malformed links,
 * while real production security requires a backend-issued HMAC-signed or rotating
 * short-lived QR session token verified server-side on every menu/order API request.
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

export function buildTableQrPath(slug: string, tableNumber: string): string {
  const normalizedTable = normalizeTableNumber(tableNumber);
  const token = computeClientToken(slug, normalizedTable);
  return `/res/${encodeURIComponent(slug)}/menu/${encodeURIComponent(normalizedTable)}?tkn=${encodeURIComponent(token)}`;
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
