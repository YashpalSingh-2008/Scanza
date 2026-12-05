import {
  INITIAL_ACTIVITY_LOGS,
  INITIAL_CAMPAIGNS,
  INITIAL_CATEGORIES,
  INITIAL_CUSTOMERS,
  INITIAL_INTEGRATIONS,
  INITIAL_INVENTORY,
  INITIAL_INVITATIONS,
  INITIAL_MENU_ITEMS,
  INITIAL_NOTIFICATIONS,
  INITIAL_ORDERS,
  INITIAL_PLATFORM_SETTINGS,
  INITIAL_RESERVATIONS,
  INITIAL_RESTAURANTS,
  INITIAL_REVIEWS,
  INITIAL_SERVICE_REQUESTS,
  INITIAL_SHIFTS,
  INITIAL_STAFF,
  INITIAL_SUBSCRIPTIONS,
  INITIAL_SUBSCRIPTION_INVOICES,
  INITIAL_SUBSCRIPTION_PLANS,
  INITIAL_SUPPLIERS,
  INITIAL_SUPPORT_TICKETS,
  INITIAL_TABLES,
  INITIAL_TRANSACTIONS,
} from '../data/seedData';
import type {
  ActivityLogRecord,
  CampaignRecord,
  CustomerRecord,
  DiningTable,
  IntegrationRecord,
  InventoryItem,
  MenuCategory,
  MenuItem,
  NotificationItem,
  PlatformSettings,
  ReservationRecord,
  RestaurantProfile,
  RestaurantSubscription,
  ReviewRecord,
  ScanzaAuthSession,
  ScanzaOrder,
  ServiceRequestRecord,
  ShiftRecord,
  StaffInvitation,
  StaffMember,
  SubscriptionInvoice,
  SubscriptionPlanConfig,
  SupplierRecord,
  SupportTicket,
  TransactionRecord,
} from '../types/scanza';

/**
 * Snapshot of the unified SCANZA operational state.
 * In production, each slice maps to backend REST/GraphQL endpoints and WebSocket subscriptions.
 */
export interface ScanzaStateSnapshot {
  version: number;
  restaurants: RestaurantProfile[];
  activeRestaurantId: string;
  categories: MenuCategory[];
  menuItems: MenuItem[];
  tables: DiningTable[];
  orders: ScanzaOrder[];
  serviceRequests: ServiceRequestRecord[];
  reservations: ReservationRecord[];
  staff: StaffMember[];
  shifts: ShiftRecord[];
  staffInvitations: StaffInvitation[];
  customers: CustomerRecord[];
  reviews: ReviewRecord[];
  inventory: InventoryItem[];
  suppliers: SupplierRecord[];
  transactions: TransactionRecord[];
  campaigns: CampaignRecord[];
  notifications: NotificationItem[];
  activityLogs: ActivityLogRecord[];
  integrations: IntegrationRecord[];
  subscriptions: RestaurantSubscription[];
  subscriptionPlans: SubscriptionPlanConfig[];
  subscriptionInvoices: SubscriptionInvoice[];
  supportTickets: SupportTicket[];
  platformSettings: PlatformSettings;
  authSession: ScanzaAuthSession;
}

const STORAGE_KEY = 'scanza_workspace_v3';
const SYNC_CHANNEL_NAME = 'scanza-sync-v3';
const STATE_VERSION = 3;

export function createEmptyAuthSession(): ScanzaAuthSession {
  return {
    signedIn: false,
    userId: '',
    name: '',
    email: '',
    role: 'Waiter',
    restaurantId: INITIAL_RESTAURANTS[0].id,
    restaurantSlug: INITIAL_RESTAURANTS[0].slug,
    restaurantName: INITIAL_RESTAURANTS[0].name,
    emailVerified: false,
    rememberMe: false,
    issuedAt: 0,
    expiresAt: 0,
    isDemoSession: true,
  };
}

export function createSeedSnapshot(): ScanzaStateSnapshot {
  return {
    version: STATE_VERSION,
    restaurants: structuredClone(INITIAL_RESTAURANTS),
    activeRestaurantId: INITIAL_RESTAURANTS[0].id,
    categories: structuredClone(INITIAL_CATEGORIES),
    menuItems: structuredClone(INITIAL_MENU_ITEMS),
    tables: structuredClone(INITIAL_TABLES),
    orders: structuredClone(INITIAL_ORDERS),
    serviceRequests: structuredClone(INITIAL_SERVICE_REQUESTS),
    reservations: structuredClone(INITIAL_RESERVATIONS),
    staff: structuredClone(INITIAL_STAFF),
    shifts: structuredClone(INITIAL_SHIFTS),
    staffInvitations: structuredClone(INITIAL_INVITATIONS),
    customers: structuredClone(INITIAL_CUSTOMERS),
    reviews: structuredClone(INITIAL_REVIEWS),
    inventory: structuredClone(INITIAL_INVENTORY),
    suppliers: structuredClone(INITIAL_SUPPLIERS),
    transactions: structuredClone(INITIAL_TRANSACTIONS),
    campaigns: structuredClone(INITIAL_CAMPAIGNS),
    notifications: structuredClone(INITIAL_NOTIFICATIONS),
    activityLogs: structuredClone(INITIAL_ACTIVITY_LOGS),
    integrations: structuredClone(INITIAL_INTEGRATIONS),
    subscriptions: structuredClone(INITIAL_SUBSCRIPTIONS),
    subscriptionPlans: structuredClone(INITIAL_SUBSCRIPTION_PLANS),
    subscriptionInvoices: structuredClone(INITIAL_SUBSCRIPTION_INVOICES),
    supportTickets: structuredClone(INITIAL_SUPPORT_TICKETS),
    platformSettings: structuredClone(INITIAL_PLATFORM_SETTINGS),
    authSession: createEmptyAuthSession(),
  };
}

/**
 * Local browser-tab repository.
 * Note: localStorage + BroadcastChannel syncs tabs inside the same browser for local testing.
 * Replace loadSnapshot/saveSnapshot/subscribe with API + WebSocket calls for real multi-device sync.
 */
export const scanzaDemoRepository = {
  loadSnapshot(): ScanzaStateSnapshot {
    if (typeof window === 'undefined') return createSeedSnapshot();
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return createSeedSnapshot();
      const parsed = JSON.parse(raw) as Partial<ScanzaStateSnapshot>;
      if (
        parsed.version !== STATE_VERSION ||
        !Array.isArray(parsed.orders) ||
        !Array.isArray(parsed.restaurants)
      ) {
        return createSeedSnapshot();
      }
      const seed = createSeedSnapshot();
      return {
        ...seed,
        ...parsed,
      };
    } catch {
      return createSeedSnapshot();
    }
  },

  saveSnapshot(snapshot: ScanzaStateSnapshot, senderId: string): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
      if ('BroadcastChannel' in window) {
        const channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
        channel.postMessage({ type: 'SYNC_STATE', senderId, snapshot });
        channel.close();
      }
    } catch {
      // Ignore storage quota errors in private browsing contexts
    }
  },

  resetSnapshot(senderId: string): ScanzaStateSnapshot {
    const fresh = createSeedSnapshot();
    this.saveSnapshot(fresh, senderId);
    return fresh;
  },

  subscribe(
    currentClientId: string,
    onRemoteSnapshot: (snapshot: ScanzaStateSnapshot) => void
  ): () => void {
    if (typeof window === 'undefined') return () => undefined;

    let channel: BroadcastChannel | null = null;
    if ('BroadcastChannel' in window) {
      channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      channel.onmessage = (
        event: MessageEvent<{ type?: string; senderId?: string; snapshot?: ScanzaStateSnapshot }>
      ) => {
        if (
          event.data?.type === 'SYNC_STATE' &&
          event.data.senderId !== currentClientId &&
          event.data.snapshot
        ) {
          onRemoteSnapshot(event.data.snapshot);
        }
      };
    }

    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as ScanzaStateSnapshot;
          if (parsed && parsed.version === STATE_VERSION) {
            onRemoteSnapshot(parsed);
          }
        } catch {
          // Ignore malformed external writes
        }
      }
    };

    window.addEventListener('storage', handleStorage);

    return () => {
      window.removeEventListener('storage', handleStorage);
      channel?.close();
    };
  },
};
