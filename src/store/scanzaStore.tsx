import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { createEmptyAuthSession, createSeedSnapshot, scanzaDemoRepository } from '../services/scanzaRepository';
import type { ScanzaStateSnapshot } from '../services/scanzaRepository';
import { buildSessionPayload, scanzaAuthService } from '../services/authService';
import { addonService, DEFAULT_ADDON_CONFIGS } from '../services/addonService';
import { entitlementService } from '../services/entitlementService';
import { membershipService } from '../services/membershipService';
import { menuService } from '../services/menuService';
import { operationsService } from '../services/operationsService';
import { orderService } from '../services/orderService';
import { orderStatusService } from '../services/orderStatusService';
import { paymentService } from '../services/paymentService';
import { computePlanPriceInr, DEFAULT_SUBSCRIPTION_FEATURES } from '../services/plansService';
import { profileService } from '../services/profileService';
import { subscribeToRestaurantRealtime, type RealtimeStatus } from '../services/realtimeService';
import { restaurantService } from '../services/restaurantService';
import { serviceRequestService } from '../services/serviceRequestService';
import { dbRoleToStaffRole } from '../services/serviceUtils';
import { subscriptionService } from '../services/subscriptionService';
import { supportService } from '../services/supportService';
import { tableService } from '../services/tableService';
import { getSupabaseClient, IS_LOCAL_DEV_PRESETS_ENABLED, supabaseConfigState } from '../lib/supabase';
import { getOrderStatusLabel, normalizeTableNumber } from '../utils/scanzaFormatters';
import type {
  ActivityLogRecord,
  AddonConfig,
  BillingCycle,
  CampaignRecord,
  CurrencyCode,
  CustomerRecord,
  DietaryType,
  DiningTable,
  IntegrationRecord,
  InventoryItem,
  MenuCategory,
  MenuItem,
  NotificationItem,
  OrderLineItem,
  OrderStatus,
  OrderType,
  PaymentMethod,
  PendingStaffInvitation,
  PlanFeatureMapping,
  PlatformAnnouncement,
  PlatformOverviewSnapshot,
  PlatformSettings,
  PurchaseOrderRecord,
  ReservationRecord,
  ResourceLimitKey,
  RestaurantAddonRecord,
  RestaurantProfile,
  RestaurantStatus,
  RestaurantSubscription,
  ReviewRecord,
  ScanzaAuthSession,
  ScanzaOrder,
  ServiceRequestOption,
  ServiceRequestRecord,
  ServiceRequestStatus,
  ShiftRecord,
  StaffInvitation,
  StaffMember,
  StaffRole,
  SubscriptionEntitlementsSnapshot,
  SubscriptionEventRecord,
  SubscriptionFeatureDef,
  SubscriptionFeatureKey,
  SubscriptionPlanConfig,
  SubscriptionPlanId,
  SubscriptionStatus,
  SupplierRecord,
  SupportTicket,
  TableStatus,
  TableZone,
  TransactionRecord,
} from '../types/scanza';

function createUniqueId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function mapOrderStatusToTableStatus(status: OrderStatus): TableStatus | null {
  switch (status) {
    case 'new':
    case 'accepted':
      return 'ordering';
    case 'preparing':
      return 'preparing';
    case 'ready':
      return 'food-ready';
    case 'served':
      return 'served';
    case 'completed':
      return 'cleaning';
    case 'cancelled':
      return 'available';
    default:
      return null;
  }
}

export interface PlaceCustomerOrderInput {
  restaurantId: string;
  tableNumber: string;
  cart: CartItem[];
  notes?: string;
  customerName?: string;
  customerPhone?: string;
  paymentMethod?: PaymentMethod;
  qrSessionId?: string;
}

export interface CreateManualOrderInput {
  restaurantId: string;
  customerName: string;
  customerPhone?: string;
  tableNumber: string;
  orderType: OrderType;
  menuItemId: string;
  qty: number;
  priority?: 'normal' | 'rush';
  notes?: string;
}

export interface OnboardingPayload {
  name: string;
  logoUrl?: string;
  address: string;
  location: string;
  phone: string;
  email: string;
  cuisine: string;
  openingHours: string;
  currency: CurrencyCode;
  gstRate: number;
  serviceChargeRate: number;
  initialTables: { number: string; zone: TableZone; seats: number }[];
  initialMenuItems: {
    categoryName: string;
    name: string;
    price: number;
    dietary: DietaryType;
    description: string;
  }[];
}

export interface SubmitCustomerReviewInput {
  restaurantId: string;
  orderId: string;
  customerName: string;
  overall: number;
  food: number;
  service: number;
  ambience: number;
  comment: string;
}

export interface ScanzaStoreContextValue {
  state: ScanzaStateSnapshot;
  activeRestaurant: RestaurantProfile;
  isExplicitLogout: boolean;
  authLoading: boolean;
  dataLoading: boolean;
  backendError: string | null;
  realtimeStatus: RealtimeStatus;
  clearBackendError: () => void;
  refreshWorkspace: () => Promise<void>;
  hydrateSupabaseUser: (user: User, rememberMe?: boolean) => Promise<ScanzaAuthSession | null>;
  signOutSession: () => Promise<void>;
  setActiveRestaurantId: (id: string) => void;
  getRestaurantBySlug: (slug?: string) => RestaurantProfile | undefined;

  // Tenant-scoped selectors
  getCategoriesForRestaurant: (restaurantId: string) => MenuCategory[];
  getMenuItemsForRestaurant: (restaurantId: string) => MenuItem[];
  getTablesForRestaurant: (restaurantId: string) => DiningTable[];
  getOrdersForRestaurant: (restaurantId: string) => ScanzaOrder[];
  getServiceRequestsForRestaurant: (restaurantId: string) => ServiceRequestRecord[];
  getStaffForRestaurant: (restaurantId: string) => StaffMember[];
  getShiftsForRestaurant: (restaurantId: string) => ShiftRecord[];
  getInvitationsForRestaurant: (restaurantId: string) => StaffInvitation[];
  getReservationsForRestaurant: (restaurantId: string) => ReservationRecord[];
  getCustomersForRestaurant: (restaurantId: string) => CustomerRecord[];
  getReviewsForRestaurant: (restaurantId: string) => ReviewRecord[];
  getInventoryForRestaurant: (restaurantId: string) => InventoryItem[];
  getSuppliersForRestaurant: (restaurantId: string) => SupplierRecord[];
  getTransactionsForRestaurant: (restaurantId: string) => TransactionRecord[];
  getCampaignsForRestaurant: (restaurantId: string) => CampaignRecord[];
  getNotificationsForRestaurant: (restaurantId: string) => NotificationItem[];
  getActivityLogsForRestaurant: (restaurantId: string) => ActivityLogRecord[];
  getIntegrationsForRestaurant: (restaurantId: string) => IntegrationRecord[];
  getSubscriptionForRestaurant: (restaurantId: string) => RestaurantSubscription | undefined;
  getPurchaseOrdersForRestaurant: (restaurantId: string) => PurchaseOrderRecord[];
  pendingInvitations: PendingStaffInvitation[];
  refreshPendingInvitations: () => Promise<void>;
  acceptPendingInvitation: (inviteId: string) => Promise<{ ok: boolean; error?: string }>;
  rejectPendingInvitation: (inviteId: string) => Promise<{ ok: boolean; error?: string }>;

  // Shared Ordering Lifecycle Actions
  placeCustomerOrder: (input: PlaceCustomerOrderInput) => ScanzaOrder;
  createManualOrder: (input: CreateManualOrderInput) => ScanzaOrder | null;
  updateOrderStatus: (orderId: string, nextStatus: OrderStatus, actorName?: string) => void;
  confirmOrderPickup: (orderId: string, waiterName: string) => void;
  markOrderServed: (orderId: string, waiterName: string) => void;
  toggleOrderItemKitchenDone: (orderId: string, lineId: string) => void;
  tickOrderElapsedTimes: () => void;
  settleOrderBill: (orderId: string, discountPct: number, method?: PaymentMethod) => void;

  // Service Requests
  sendServiceRequest: (
    restaurantId: string,
    tableNumber: string,
    option: ServiceRequestOption,
    note?: string
  ) => ServiceRequestRecord;
  acknowledgeServiceRequest: (requestId: string, actorName?: string) => void;
  updateServiceRequestStatus: (
    requestId: string,
    status: ServiceRequestStatus,
    actorName?: string,
    waiterId?: string
  ) => void;

  // Menu Management
  toggleMenuItemAvailability: (itemId: string) => void;
  duplicateMenuItem: (itemId: string) => void;
  deleteMenuItem: (itemId: string) => void;
  addMenuItem: (item: Omit<MenuItem, 'id' | 'displayOrder' | 'popularity' | 'ordersThisWeek'>) => void;
  updateMenuItem: (itemId: string, patch: Partial<MenuItem>) => void;
  addCategory: (restaurantId: string, name: string, description: string) => void;
  updateCategory: (categoryId: string, patch: Partial<MenuCategory>) => void;
  deleteCategory: (categoryId: string) => void;

  // Table & Restaurant Management
  updateTable: (tableId: string, patch: Partial<DiningTable>) => void;
  assignWaiterToTable: (tableId: string, waiterId: string, actorName?: string) => void;
  addTable: (restaurantId: string, table: Pick<DiningTable, 'number' | 'zone' | 'seats'>) => void;
  deleteTable: (tableId: string) => void;
  regenerateTableQr: (tableId: string) => void;
  toggleAllTableQrs: (restaurantId: string) => void;
  updateRestaurant: (restaurantId: string, patch: Partial<RestaurantProfile>) => void;
  updateRestaurantStatus: (restaurantId: string, status: RestaurantStatus) => void;
  addRestaurant: (input: {
    name: string;
    location: string;
    cuisine: string;
    managerName: string;
    email?: string;
    phone?: string;
  }) => RestaurantProfile;
  completeOnboarding: (restaurantId: string, payload: OnboardingPayload) => void;

  // Staff, Roles & Shift Management
  addStaffMember: (
    member: Omit<
      StaffMember,
      'id' | 'restaurantId' | 'employeeId' | 'joinedDate' | 'attendancePct' | 'performanceScore' | 'isActive' | 'availability' | 'completedTasksCount'
    > & { restaurantId?: string }
  ) => void;
  updateStaffMember: (staffId: string, patch: Partial<StaffMember>) => void;
  toggleStaffShift: (staffId: string) => void;
  toggleStaffActive: (staffId: string) => void;
  inviteStaffMember: (input: {
    restaurantId: string;
    name: string;
    email: string;
    phone: string;
    role: StaffRole;
    zone: StaffMember['zone'];
  }) => void;
  revokeStaffInvitation: (invId: string) => void;
  removeStaffMember: (staffId: string) => void;
  createShift: (input: Omit<ShiftRecord, 'id' | 'status'>) => void;
  updateShiftStatus: (shiftId: string, status: ShiftRecord['status']) => void;

  // Operations & Business CRUD
  addReservation: (res: Omit<ReservationRecord, 'id' | 'restaurantId' | 'dateLabel' | 'status'>) => void;
  updateReservationStatus: (resId: string, status: ReservationRecord['status']) => void;
  addCustomer: (cust: Pick<CustomerRecord, 'name' | 'phone' | 'email' | 'notes'>) => void;
  awardCustomerPoints: (customerId: string, points: number) => void;
  replyToReview: (reviewId: string, reply: string) => void;
  toggleReviewResolved: (reviewId: string) => void;
  toggleReviewFlagged: (reviewId: string) => void;
  submitCustomerReview: (input: SubmitCustomerReviewInput) => { ok: boolean; review?: ReviewRecord; error?: string };
  moderateReview: (reviewId: string, status: 'published' | 'flagged' | 'hidden', reason?: string) => void;

  // Subscriptions, Support & Platform Admin
  platformOverview: PlatformOverviewSnapshot | null;
  platformAnnouncements: PlatformAnnouncement[];
  refreshPlatformOverview: () => Promise<void>;
  adminManageAnnouncement: (input: {
    id?: string | null;
    title: string;
    message: string;
    severity: PlatformAnnouncement['severity'];
    targetAudience: PlatformAnnouncement['targetAudience'];
    isActive: boolean;
    endsAt?: string | null;
  }) => Promise<{ ok: boolean; error?: string }>;
  adminDeleteAnnouncement: (id: string) => Promise<{ ok: boolean; error?: string }>;
  subscriptionFeatures: SubscriptionFeatureDef[];
  planFeaturesMatrix: PlanFeatureMapping[];
  addonsCatalog: AddonConfig[];
  restaurantAddons: RestaurantAddonRecord[];
  subscriptionEvents: SubscriptionEventRecord[];
  activeEntitlements: SubscriptionEntitlementsSnapshot;
  refreshEntitlements: () => Promise<void>;
  activateSubscription: (
    restaurantId: string,
    planId: SubscriptionPlanId,
    billingCycle: BillingCycle,
    startTrial?: boolean
  ) => RestaurantSubscription;
  cancelSubscription: (restaurantId: string) => void;
  scheduleSubscriptionChange: (input: {
    restaurantId: string;
    planSlug?: string | null;
    billingCycle?: BillingCycle | null;
    cancelAtPeriodEnd?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  reactivateSubscription: (restaurantId: string) => Promise<{ ok: boolean; error?: string }>;
  renewSubscription: (restaurantId: string) => void;
  adminUpdatePlan: (planId: SubscriptionPlanId, patch: Partial<SubscriptionPlanConfig>) => void;
  adminUpsertPlan: (input: {
    slug: string;
    name: string;
    tagline: string;
    monthlyPriceInr: number;
    annualPriceInr: number;
    limits: Partial<Record<ResourceLimitKey, number | null>>;
    trialDays: number;
    trialEnabled: boolean;
    gracePeriodDays: number;
    isPopular: boolean;
    isPublic: boolean;
    isActive: boolean;
    isCustomPricing: boolean;
    displayOrder: number;
    features?: Partial<Record<SubscriptionFeatureKey, boolean>> | null;
    archive?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  adminSetPlanFeatures: (
    planDbId: string,
    featureMap: Partial<Record<SubscriptionFeatureKey, boolean>>
  ) => Promise<{ ok: boolean; error?: string }>;
  adminUpsertAddon: (input: {
    slug: string;
    name: string;
    description: string;
    addonType: AddonConfig['addonType'];
    monthlyPriceInr: number;
    annualPriceInr: number;
    isRecurring: boolean;
    applicablePlanSlugs: string[];
    grantedFeatureKeys: SubscriptionFeatureKey[];
    resourceDeltas: Partial<Record<ResourceLimitKey, number>>;
    maxQuantityPerRestaurant: number;
    isActive: boolean;
    isPublic: boolean;
    displayOrder: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  adminManageSubscription: (input: {
    restaurantId: string;
    action:
      | 'activate'
      | 'extend_trial'
      | 'set_grace'
      | 'change_plan'
      | 'suspend'
      | 'unsuspend'
      | 'assign_addon'
      | 'revoke_addon';
    planSlug?: string | null;
    billingCycle?: BillingCycle | null;
    extendDays?: number;
    graceDaysOverride?: number | null;
    reason?: string | null;
    addonSlug?: string | null;
    addonQuantity?: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  adminUpdateSubscriptionStatus: (restaurantId: string, status: SubscriptionStatus) => void;
  adminToggleRestaurantSuspended: (restaurantId: string) => void;
  updatePlatformSettings: (patch: Partial<PlatformSettings>) => void;
  submitSupportTicket: (input: {
    restaurantId: string;
    subject: string;
    category: SupportTicket['category'];
    priority: SupportTicket['priority'];
    message: string;
  }) => SupportTicket;
  updateSupportTicket: (ticketId: string, patch: Partial<SupportTicket>) => void;
  refundTransaction: (txId: string) => void;
  addInventoryItem: (item: Omit<InventoryItem, 'id' | 'restaurantId' | 'maxStock' | 'lastUpdated'>) => void;
  adjustInventoryQuantity: (itemId: string, delta: number) => void;
  addSupplier: (sup: Pick<SupplierRecord, 'company' | 'name' | 'phone' | 'email'>) => void;
  createPurchaseOrder: (input: {
    supplierName: string;
    inventoryItemId?: string;
    itemName: string;
    quantity: number;
    unit: string;
    unitCost: number;
    notes?: string;
  }) => void;
  receivePurchaseOrder: (poId: string) => void;
  addCampaign: (cmp: Pick<CampaignRecord, 'name' | 'code' | 'type' | 'valueLabel' | 'validUntil'>) => void;
  toggleCampaignStatus: (cmpId: string) => void;
  toggleIntegration: (intId: string) => void;

  // Notifications & Logs
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: (restaurantId?: string) => void;
  logActivity: (action: string, module: string, details: string, user?: string, restaurantId?: string) => void;

  // Auth Session Management
  setAuthSession: (session: ScanzaAuthSession) => void;
  updateAuthSession: (patch: Partial<ScanzaAuthSession>) => void;
  signInDemo: (session: Partial<ScanzaAuthSession>) => void;
  signOutDemo: () => void;
  resetDemoWorkspace: () => void;
}

import type { CartItem } from '../types/scanza';

function createEmptyLiveSnapshot(authSession: ScanzaAuthSession): ScanzaStateSnapshot {
  const base = createSeedSnapshot();
  return {
    ...base,
    restaurants: [],
    activeRestaurantId: '',
    categories: [],
    menuItems: [],
    tables: [],
    orders: [],
    serviceRequests: [],
    reservations: [],
    staff: [],
    shifts: [],
    staffInvitations: [],
    customers: [],
    reviews: [],
    inventory: [],
    suppliers: [],
    transactions: [],
    campaigns: [],
    notifications: [],
    activityLogs: [],
    integrations: [],
    subscriptions: [],
    subscriptionInvoices: [],
    supportTickets: [],
    authSession,
  };
}

function createUnassignedRestaurantPlaceholder(): RestaurantProfile {
  return {
    ...createSeedSnapshot().restaurants[0],
    id: '',
    slug: '',
    name: 'Workspace Setup Pending',
    monogram: 'SC',
    tagline: 'Complete restaurant onboarding to launch your workspace',
    description: '',
    location: 'Location Pending',
    address: '',
    phone: '',
    email: '',
    onboardingCompleted: false,
    kpiSnapshot: {
      revenue: 0,
      revenueDelta: 0,
      orders: 0,
      ordersDelta: 0,
      aov: 0,
      aovDelta: 0,
      prepMins: 0,
      prepDelta: 0,
      satisfaction: 0,
      satisfactionDelta: 0,
    },
  };
}

const UNASSIGNED_PLACEHOLDER = createUnassignedRestaurantPlaceholder();

const ScanzaStoreContext = createContext<ScanzaStoreContextValue | null>(null);

export function ScanzaStoreProvider({ children }: { children: ReactNode }) {
  const clientIdRef = useRef<string>(createUniqueId('tab'));
  const [state, setState] = useState<ScanzaStateSnapshot>(() =>
    IS_LOCAL_DEV_PRESETS_ENABLED
      ? scanzaDemoRepository.loadSnapshot()
      : createEmptyLiveSnapshot(createEmptyAuthSession())
  );
  const [platformOverview, setPlatformOverview] = useState<PlatformOverviewSnapshot | null>(null);
  const [platformAnnouncements, setPlatformAnnouncements] = useState<PlatformAnnouncement[]>([]);
  const [isExplicitLogout, setIsExplicitLogout] = useState(false);
  const [authLoading, setAuthLoading] = useState<boolean>(supabaseConfigState.isConfigured);
  const [dataLoading, setDataLoading] = useState<boolean>(false);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>('connecting');
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderRecord[]>([]);
  const [pendingInvitations, setPendingInvitations] = useState<PendingStaffInvitation[]>([]);
  const [subscriptionFeatures, setSubscriptionFeatures] = useState<SubscriptionFeatureDef[]>(
    () => DEFAULT_SUBSCRIPTION_FEATURES
  );
  const [planFeaturesMatrix, setPlanFeaturesMatrix] = useState<PlanFeatureMapping[]>([]);
  const [addonsCatalog, setAddonsCatalog] = useState<AddonConfig[]>(() => DEFAULT_ADDON_CONFIGS);
  const addonsCatalogRef = useRef<AddonConfig[]>(addonsCatalog);
  useEffect(() => {
    addonsCatalogRef.current = addonsCatalog;
  }, [addonsCatalog]);
  const [restaurantAddons, setRestaurantAddons] = useState<RestaurantAddonRecord[]>([]);
  const [subscriptionEvents, setSubscriptionEvents] = useState<SubscriptionEventRecord[]>([]);
  const [serverEntitlements, setServerEntitlements] =
    useState<SubscriptionEntitlementsSnapshot | null>(null);

  const clearBackendError = useCallback(() => setBackendError(null), []);

  // Persist & broadcast to sibling browser tabs ONLY for explicit local Dev QA demo sessions.
  // Live Supabase sessions use PostgreSQL + Supabase Realtime as the single source of truth.
  const commit = useCallback((updater: (prev: ScanzaStateSnapshot) => ScanzaStateSnapshot) => {
    setState((prev) => {
      const next = updater(prev);
      if (next.authSession.isDemoSession !== false) {
        scanzaDemoRepository.saveSnapshot(next, clientIdRef.current);
      }
      return next;
    });
  }, []);

  const loadRestaurantOperationalData = useCallback(
    async (restaurantId: string, restaurantSlug: string) => {
      if (!restaurantId || restaurantId === 'platform_root') return;
      setDataLoading(true);
      const [catsRes, itemsRes, tablesRes, ordersRes, reqsRes, membersRes, reviewsRes, logsRes, plansRes, subRes, featCatalogRes, pfMatrixRes, addonsRes] =
        await Promise.all([
          menuService.fetchCategories(restaurantId),
          menuService.fetchMenuItems(restaurantId),
          tableService.fetchTables(restaurantId),
          orderService.fetchOrders(restaurantId, restaurantSlug),
          serviceRequestService.fetchServiceRequests(restaurantId),
          membershipService.fetchRestaurantMembers(restaurantId),
          restaurantService.fetchReviews(restaurantId),
          restaurantService.fetchActivityLogs(restaurantId),
          subscriptionService.fetchPlans(),
          subscriptionService.fetchSubscriptionForRestaurant(restaurantId),
          subscriptionService.fetchFeatureCatalog().catch(() => null),
          subscriptionService.fetchPlanFeatures().catch(() => null),
          addonService.fetchAddons().catch(() => null),
        ]);

      // Phase 2/3 operational & entitlement calls: fail-soft on older DB snapshots
      const [opsData, txRes, invsRes, shiftsRes, ticketsRes, billingInvsRes, entRes, raRes, evRes] =
        await Promise.all([
          operationsService.fetchAllRestaurantOperations(restaurantId).catch(() => null),
          paymentService.fetchTransactions(restaurantId).catch(() => null),
          membershipService.fetchInvitations(restaurantId).catch(() => null),
          membershipService.fetchShifts(restaurantId).catch(() => null),
          supportService.fetchTicketsForRestaurant(restaurantId).catch(() => null),
          paymentService.fetchInvoices(restaurantId, restaurantSlug).catch(() => null),
          entitlementService.fetchRestaurantEntitlements(restaurantId).catch(() => null),
          addonService.fetchRestaurantAddons(restaurantId, addonsCatalogRef.current).catch(() => null),
          addonService.fetchSubscriptionEvents(restaurantId).catch(() => null),
        ]);

      setDataLoading(false);

      const firstError = [
        catsRes,
        itemsRes,
        tablesRes,
        ordersRes,
        reqsRes,
        membersRes,
        reviewsRes,
        logsRes,
      ].find((r) => !r.ok);

      if (firstError && !firstError.ok) {
        setBackendError(firstError.error);
        return;
      }

      setBackendError(null);
      if (opsData?.purchaseOrders) {
        setPurchaseOrders(opsData.purchaseOrders);
      }
      if (featCatalogRes?.ok) setSubscriptionFeatures(featCatalogRes.data);
      if (pfMatrixRes?.ok) setPlanFeaturesMatrix(pfMatrixRes.data);
      if (addonsRes?.ok) setAddonsCatalog(addonsRes.data);
      if (entRes?.ok) setServerEntitlements(entRes.data);
      if (raRes?.ok) setRestaurantAddons(raRes.data);
      if (evRes?.ok) setSubscriptionEvents(evRes.data);
      setState((prev) => ({
        ...prev,
        categories: catsRes.ok ? catsRes.data : prev.categories,
        menuItems: itemsRes.ok ? itemsRes.data : prev.menuItems,
        tables: tablesRes.ok ? tablesRes.data : prev.tables,
        orders: ordersRes.ok ? ordersRes.data : prev.orders,
        serviceRequests: reqsRes.ok ? reqsRes.data : prev.serviceRequests,
        staff: membersRes.ok ? membersRes.data : prev.staff,
        reviews: reviewsRes.ok ? reviewsRes.data : prev.reviews,
        activityLogs: logsRes.ok ? logsRes.data : prev.activityLogs,
        subscriptionPlans: plansRes.ok && plansRes.data.length > 0 ? plansRes.data : prev.subscriptionPlans,
        subscriptions: subRes.ok && subRes.data ? [subRes.data] : prev.subscriptions,
        transactions: txRes?.ok ? txRes.data : prev.transactions,
        staffInvitations: invsRes?.ok ? invsRes.data : prev.staffInvitations,
        shifts: shiftsRes?.ok ? shiftsRes.data : prev.shifts,
        supportTickets: ticketsRes?.ok ? ticketsRes.data : prev.supportTickets,
        subscriptionInvoices: billingInvsRes?.ok ? billingInvsRes.data : prev.subscriptionInvoices,
        inventory: opsData?.inventory ?? prev.inventory,
        suppliers: opsData?.suppliers ?? prev.suppliers,
        reservations: opsData?.reservations ?? prev.reservations,
        customers: opsData?.customers ?? prev.customers,
        campaigns: opsData?.campaigns ?? prev.campaigns,
        integrations: opsData?.integrations ?? prev.integrations,
      }));
    },
    []
  );

  const hydrateSupabaseUser = useCallback(
    async (user: User, rememberMe = true): Promise<ScanzaAuthSession | null> => {
      try {
        const isAdmin = await profileService.isPlatformAdmin(user.id);
        const [profileRes, membershipsRes, plansRes, featRes, pfRes, addonsRes] = await Promise.all([
          profileService.fetchProfile(user.id),
          membershipService.fetchMyMemberships(user.id),
          subscriptionService.fetchPlans(isAdmin),
          subscriptionService.fetchFeatureCatalog().catch(() => null),
          subscriptionService.fetchPlanFeatures().catch(() => null),
          addonService.fetchAddons(isAdmin).catch(() => null),
        ]);
        if (featRes?.ok) setSubscriptionFeatures(featRes.data);
        if (pfRes?.ok) setPlanFeaturesMatrix(pfRes.data);
        if (addonsRes?.ok) setAddonsCatalog(addonsRes.data);

        if (!membershipsRes.ok) {
          setBackendError(membershipsRes.error);
          return null;
        }

        const profile = profileRes.ok ? profileRes.data : null;
        const displayName =
          profile?.full_name ||
          (typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : '') ||
          (user.email ? user.email.split('@')[0] : 'User');
        const email = profile?.email || user.email || '';
        const phone =
          profile?.phone ||
          (typeof user.user_metadata?.phone === 'string' ? user.user_metadata.phone : '');
        const emailVerified = Boolean(user.email_confirmed_at);

        if (isAdmin) {
          const adminSession = buildSessionPayload({
            userId: user.id,
            name: displayName,
            email,
            phone,
            role: 'Platform Admin',
            restaurantId: 'platform_root',
            restaurantSlug: 'platform',
            restaurantName: 'SCANZA SaaS Control Plane',
            emailVerified,
            rememberMe,
            isDemoSession: false,
          });
          const plans = plansRes.ok && plansRes.data.length > 0 ? plansRes.data : [];
          const [allRestaurantsRes, adminWorkspaceRes, overviewRes] = await Promise.all([
            restaurantService.fetchAllRestaurantsForAdmin(),
            supportService.fetchPlatformAdminWorkspace(plans).catch(() => null),
            supportService.fetchPlatformOverview().catch(() => null),
          ]);
          const allRestaurants = allRestaurantsRes.ok ? allRestaurantsRes.data : [];
          const orderLists = await Promise.all(
            allRestaurants.slice(0, 20).map((r) => orderService.fetchOrders(r.id, r.slug).catch(() => null))
          );
          const allAdminOrders = orderLists.flatMap((res) => (res && res.ok ? res.data : []));
          const adminData = adminWorkspaceRes && adminWorkspaceRes.ok ? adminWorkspaceRes.data : null;
          if (overviewRes?.ok) {
            setPlatformOverview(overviewRes.data);
            setPlatformAnnouncements(overviewRes.data.announcements || []);
          }

          setState((prev) => ({
            ...createEmptyLiveSnapshot(adminSession),
            restaurants: allRestaurants,
            orders: allAdminOrders,
            subscriptionPlans: plans.length > 0 ? plans : prev.subscriptionPlans,
            subscriptions: adminData?.subscriptions ?? [],
            supportTickets: adminData?.tickets ?? [],
            reviews: adminData?.reviews ?? [],
            subscriptionInvoices: overviewRes?.ok
              ? overviewRes.data.invoices
              : adminData?.invoices ?? [],
            activityLogs: overviewRes?.ok
              ? overviewRes.data.activityLogs
              : adminData?.activityLogs ?? [],
            platformSettings: adminData?.platformSettings ?? prev.platformSettings,
          }));
          setPendingInvitations([]);
          return adminSession;
        }

        setPlatformOverview(null);
        const [pendingRes, announcementsRes] = await Promise.all([
          membershipService.fetchMyPendingInvitations().catch(() => null),
          supportService.fetchActiveAnnouncements().catch(() => null),
        ]);
        setPendingInvitations(pendingRes && pendingRes.ok ? pendingRes.data : []);
        setPlatformAnnouncements(announcementsRes && announcementsRes.ok ? announcementsRes.data : []);

        const memberships = membershipsRes.data;
        const restaurantIds = memberships.map((m) => m.restaurant_id);
        const restaurantsRes = await restaurantService.fetchRestaurantsByIds(restaurantIds);
        if (!restaurantsRes.ok) {
          setBackendError(restaurantsRes.error);
          return null;
        }

        const restaurants = restaurantsRes.data;
        const primaryMembership = memberships[0];
        const primaryRestaurant = primaryMembership
          ? restaurants.find((r) => r.id === primaryMembership.restaurant_id) || restaurants[0]
          : undefined;

        const session = buildSessionPayload({
          userId: user.id,
          name: displayName,
          email,
          phone,
          role: primaryMembership ? dbRoleToStaffRole(primaryMembership.role) : 'Owner',
          restaurantId: primaryRestaurant?.id || '',
          restaurantSlug: primaryRestaurant?.slug || '',
          restaurantName: primaryRestaurant?.name || 'Onboarding Pending',
          emailVerified,
          rememberMe,
          isDemoSession: false,
        });

        setIsExplicitLogout(false);
        setState((prev) => ({
          ...createEmptyLiveSnapshot(session),
          restaurants,
          activeRestaurantId: primaryRestaurant?.id || '',
          subscriptionPlans: plansRes.ok && plansRes.data.length > 0 ? plansRes.data : prev.subscriptionPlans,
        }));

        if (primaryRestaurant?.id) {
          await loadRestaurantOperationalData(primaryRestaurant.id, primaryRestaurant.slug);
        }

        return session;
      } catch (err) {
        setBackendError(
          err instanceof Error ? err.message : 'Failed to hydrate authenticated workspace.'
        );
        return null;
      }
    },
    [loadRestaurantOperationalData]
  );

  // Restore Supabase Auth session on app startup & listen to auth events
  useEffect(() => {
    let mounted = true;
    if (!supabaseConfigState.isConfigured) {
      return;
    }

    const syncPublicCatalog = async () => {
      try {
        const hasV3 = await subscriptionService.supportsEntitlementSchemaV3();
        if (!mounted || !hasV3) return;
        const [pubPlans, pubFeat, pubMatrix, pubAddons] = await Promise.all([
          subscriptionService.fetchPlans(false).catch(() => null),
          subscriptionService.fetchFeatureCatalog().catch(() => null),
          subscriptionService.fetchPlanFeatures().catch(() => null),
          addonService.fetchAddons(false).catch(() => null),
        ]);
        if (!mounted) return;
        if (pubFeat?.ok && pubFeat.data.length > 0) setSubscriptionFeatures(pubFeat.data);
        if (pubMatrix?.ok) setPlanFeaturesMatrix(pubMatrix.data);
        if (pubAddons?.ok && pubAddons.data.length > 0) setAddonsCatalog(pubAddons.data);
        if (pubPlans?.ok && pubPlans.data.length > 0) {
          setState((prev) =>
            prev.authSession.signedIn && !prev.authSession.isDemoSession
              ? prev
              : { ...prev, subscriptionPlans: pubPlans.data }
          );
        }
      } catch {
        // Non-blocking public catalog sync
      }
    };

    const init = async () => {
      try {
        const supaSession = await scanzaAuthService.getCurrentSession();
        if (!mounted) return;
        if (supaSession?.user) {
          await hydrateSupabaseUser(supaSession.user, true);
        }
      } catch (err) {
        if (mounted) {
          setBackendError(
            err instanceof Error ? err.message : 'Unable to initialize Supabase session.'
          );
        }
      } finally {
        if (mounted) setAuthLoading(false);
      }
    };

    void init();
    void syncPublicCatalog();

    const unsubscribe = scanzaAuthService.onAuthStateChange((event, supaSession) => {
      if (!mounted) return;
      if (event === 'SIGNED_OUT') {
        setState((prev) => {
          if (!prev.authSession.isDemoSession) {
            return createEmptyLiveSnapshot(createEmptyAuthSession());
          }
          return prev;
        });
      } else if (
        (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') &&
        supaSession?.user
      ) {
        void hydrateSupabaseUser(supaSession.user, true);
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [hydrateSupabaseUser]);

  // Subscribe to updates from sibling tabs ONLY for explicit local Dev QA demo sessions
  useEffect(() => {
    if (!IS_LOCAL_DEV_PRESETS_ENABLED) {
      return;
    }
    return scanzaDemoRepository.subscribe(clientIdRef.current, (remoteSnapshot) => {
      setState((prev) => {
        if (prev.authSession.signedIn && !prev.authSession.isDemoSession) {
          return prev;
        }
        return remoteSnapshot;
      });
    });
  }, []);

  const isLiveSupabaseSession = state.authSession.signedIn && !state.authSession.isDemoSession;

  const activeRestaurant = useMemo(() => {
    if (isLiveSupabaseSession) {
      const found =
        state.restaurants.find((r) => r.id === state.authSession.restaurantId) ||
        state.restaurants.find((r) => r.id === state.activeRestaurantId) ||
        state.restaurants[0];
      return found || UNASSIGNED_PLACEHOLDER;
    }
    if (state.authSession.signedIn && state.authSession.restaurantId) {
      const userRest = state.restaurants.find((r) => r.id === state.authSession.restaurantId);
      if (userRest) return userRest;
    }
    return (
      state.restaurants.find((r) => r.id === state.activeRestaurantId) ||
      state.restaurants[0] ||
      UNASSIGNED_PLACEHOLDER
    );
  }, [isLiveSupabaseSession, state.restaurants, state.activeRestaurantId, state.authSession]);

  // Tenant-scoped Supabase Realtime subscription for authenticated live users
  useEffect(() => {
    if (!isLiveSupabaseSession || !activeRestaurant.id || activeRestaurant.id === 'platform_root') {
      return;
    }

    const restId = activeRestaurant.id;
    const restSlug = activeRestaurant.slug;

    const refreshOrders = () => {
      void orderService.fetchOrders(restId, restSlug).then((res) => {
        if (res.ok) setState((prev) => ({ ...prev, orders: res.data }));
      });
    };
    const refreshTables = () => {
      void tableService.fetchTables(restId).then((res) => {
        if (res.ok) setState((prev) => ({ ...prev, tables: res.data }));
      });
    };
    const refreshRequests = () => {
      void serviceRequestService.fetchServiceRequests(restId).then((res) => {
        if (res.ok) setState((prev) => ({ ...prev, serviceRequests: res.data }));
      });
    };
    const refreshMenu = () => {
      void Promise.all([
        menuService.fetchCategories(restId),
        menuService.fetchMenuItems(restId),
      ]).then(([cats, items]) => {
        setState((prev) => ({
          ...prev,
          categories: cats.ok ? cats.data : prev.categories,
          menuItems: items.ok ? items.data : prev.menuItems,
        }));
      });
    };
    const refreshSub = () => {
      void Promise.all([
        subscriptionService.fetchPlans(false).catch(() => null),
        subscriptionService.fetchPlanFeatures().catch(() => null),
        addonService.fetchAddons(false).catch(() => null),
        subscriptionService.fetchSubscriptionForRestaurant(restId),
        entitlementService.fetchRestaurantEntitlements(restId).catch(() => null),
        addonService.fetchRestaurantAddons(restId, addonsCatalogRef.current).catch(() => null),
        addonService.fetchSubscriptionEvents(restId).catch(() => null),
      ]).then(([plansRes, pfRes, addonsRes, subRes, entRes, raRes, evRes]) => {
        if (pfRes?.ok) setPlanFeaturesMatrix(pfRes.data);
        if (addonsRes?.ok) setAddonsCatalog(addonsRes.data);
        if (entRes?.ok) setServerEntitlements(entRes.data);
        if (raRes?.ok) setRestaurantAddons(raRes.data);
        if (evRes?.ok) setSubscriptionEvents(evRes.data);
        setState((prev) => ({
          ...prev,
          subscriptionPlans:
            plansRes?.ok && plansRes.data.length > 0 ? plansRes.data : prev.subscriptionPlans,
          subscriptions: subRes.ok && subRes.data ? [subRes.data] : prev.subscriptions,
        }));
      });
    };

    const refreshOperations = () => {
      void loadRestaurantOperationalData(restId, restSlug);
    };

    return subscribeToRestaurantRealtime(restId, {
      onOrdersChange: refreshOrders,
      onTablesChange: refreshTables,
      onServiceRequestsChange: refreshRequests,
      onMenuChange: refreshMenu,
      onSubscriptionChange: refreshSub,
      onOperationsChange: refreshOperations,
      onStatusChange: setRealtimeStatus,
    });
  }, [isLiveSupabaseSession, activeRestaurant.id, activeRestaurant.slug, loadRestaurantOperationalData]);

  const refreshEntitlements = useCallback(async () => {
    if (!activeRestaurant.id || activeRestaurant.id === 'platform_root') return;
    if (!isLiveSupabaseSession) return;
    const [plansRes, pfRes, addonsRes, subRes, entRes, raRes, evRes] = await Promise.all([
      subscriptionService.fetchPlans(false).catch(() => null),
      subscriptionService.fetchPlanFeatures().catch(() => null),
      addonService.fetchAddons(false).catch(() => null),
      subscriptionService.fetchSubscriptionForRestaurant(activeRestaurant.id).catch(() => null),
      entitlementService.fetchRestaurantEntitlements(activeRestaurant.id).catch(() => null),
      addonService.fetchRestaurantAddons(activeRestaurant.id, addonsCatalog).catch(() => null),
      addonService.fetchSubscriptionEvents(activeRestaurant.id).catch(() => null),
    ]);
    if (pfRes?.ok) setPlanFeaturesMatrix(pfRes.data);
    if (addonsRes?.ok) setAddonsCatalog(addonsRes.data);
    if (entRes?.ok) setServerEntitlements(entRes.data);
    if (raRes?.ok) setRestaurantAddons(raRes.data);
    if (evRes?.ok) setSubscriptionEvents(evRes.data);
    setState((prev) => ({
      ...prev,
      subscriptionPlans:
        plansRes?.ok && plansRes.data.length > 0 ? plansRes.data : prev.subscriptionPlans,
      subscriptions: subRes?.ok && subRes.data ? [subRes.data] : prev.subscriptions,
    }));
  }, [activeRestaurant.id, isLiveSupabaseSession, addonsCatalog]);

  const activeEntitlements = useMemo<SubscriptionEntitlementsSnapshot>(() => {
    if (isLiveSupabaseSession && serverEntitlements && serverEntitlements.restaurantId === activeRestaurant.id) {
      return serverEntitlements;
    }
    const sub = state.subscriptions.find((s) => s.restaurantId === activeRestaurant.id) || null;
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const liveTables = state.tables.filter((t) => t.restaurantId === activeRestaurant.id).length;
    const liveMenuItems = state.menuItems.filter((m) => m.restaurantId === activeRestaurant.id).length;
    const liveStaff =
      state.staff.filter((s) => s.restaurantId === activeRestaurant.id && s.isActive !== false).length +
      state.staffInvitations.filter(
        (i) => i.restaurantId === activeRestaurant.id && i.status === 'Pending'
      ).length;
    const liveMonthlyOrders = state.orders.filter(
      (o) =>
        o.restaurantId === activeRestaurant.id &&
        o.status !== 'cancelled' &&
        (!o.createdAt || new Date(o.createdAt) >= monthStart)
    ).length;
    const liveReservations = state.reservations.filter(
      (r) =>
        r.restaurantId === activeRestaurant.id &&
        (r.status === 'Confirmed' || r.status === 'Seated')
    ).length;

    return entitlementService.buildSnapshotFromState({
      restaurantId: activeRestaurant.id,
      subscription: sub,
      plans: state.subscriptionPlans,
      planFeaturesMatrix,
      activeAddons: restaurantAddons.filter((ra) => ra.restaurantId === activeRestaurant.id),
      platformSuspended: activeRestaurant.platformSuspended,
      usage: {
        tables: liveTables,
        menu_items: liveMenuItems,
        staff: liveStaff,
        monthly_orders: liveMonthlyOrders,
        outlets: Math.max(1, state.restaurants.length),
        storage_bytes: 0,
        storage_mb: 0,
        reservations: liveReservations,
      },
    });
  }, [
    isLiveSupabaseSession,
    serverEntitlements,
    activeRestaurant.id,
    activeRestaurant.platformSuspended,
    state.subscriptions,
    state.subscriptionPlans,
    state.tables,
    state.menuItems,
    state.staff,
    state.staffInvitations,
    state.orders,
    state.reservations,
    state.restaurants.length,
    planFeaturesMatrix,
    restaurantAddons,
  ]);

  const scheduleSubscriptionChange = useCallback(
    async (input: {
      restaurantId: string;
      planSlug?: string | null;
      billingCycle?: BillingCycle | null;
      cancelAtPeriodEnd?: boolean;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (isLiveSupabaseSession) {
        const res = await subscriptionService.scheduleSubscriptionChange(input);
        if (!res.ok) {
          setBackendError(res.error);
          return { ok: false, error: res.error };
        }
        await refreshEntitlements();
        return { ok: true };
      }
      commit((prev) => ({
        ...prev,
        subscriptions: prev.subscriptions.map((s) =>
          s.restaurantId === input.restaurantId
            ? {
                ...s,
                cancelAtPeriodEnd: Boolean(input.cancelAtPeriodEnd),
                scheduledPlanSlug: input.cancelAtPeriodEnd ? null : (input.planSlug || s.scheduledPlanSlug),
                scheduledBillingCycle: input.billingCycle || s.scheduledBillingCycle,
                scheduledChangeAt: s.currentPeriodEnd,
                updatedAt: new Date().toISOString(),
              }
            : s
        ),
      }));
      return { ok: true };
    },
    [isLiveSupabaseSession, refreshEntitlements, commit]
  );

  const reactivateSubscription = useCallback(
    async (restaurantId: string): Promise<{ ok: boolean; error?: string }> => {
      if (isLiveSupabaseSession) {
        const res = await subscriptionService.reactivateSubscription(restaurantId);
        if (!res.ok) {
          setBackendError(res.error);
          return { ok: false, error: res.error };
        }
        await refreshEntitlements();
        return { ok: true };
      }
      commit((prev) => ({
        ...prev,
        subscriptions: prev.subscriptions.map((s) =>
          s.restaurantId === restaurantId
            ? {
                ...s,
                status: 'active',
                cancelAtPeriodEnd: false,
                autoRenew: true,
                updatedAt: new Date().toISOString(),
              }
            : s
        ),
      }));
      return { ok: true };
    },
    [isLiveSupabaseSession, refreshEntitlements, commit]
  );

  const adminUpsertPlan = useCallback(
    async (input: {
      slug: string;
      name: string;
      tagline: string;
      monthlyPriceInr: number;
      annualPriceInr: number;
      limits: Partial<Record<ResourceLimitKey, number | null>>;
      trialDays: number;
      trialEnabled: boolean;
      gracePeriodDays: number;
      isPopular: boolean;
      isPublic: boolean;
      isActive: boolean;
      isCustomPricing: boolean;
      displayOrder: number;
      features?: Partial<Record<SubscriptionFeatureKey, boolean>> | null;
      archive?: boolean;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (isLiveSupabaseSession) {
        const res = await subscriptionService.adminUpsertPlan(input);
        if (!res.ok) {
          setBackendError(res.error);
          return { ok: false, error: res.error };
        }
        const [plansRes, pfRes] = await Promise.all([
          subscriptionService.fetchPlans(true),
          subscriptionService.fetchPlanFeatures().catch(() => null),
        ]);
        if (pfRes?.ok) setPlanFeaturesMatrix(pfRes.data);
        if (plansRes.ok) {
          setState((prev) => ({ ...prev, subscriptionPlans: plansRes.data }));
        }
        return { ok: true };
      }
      commit((prev) => {
        const exists = prev.subscriptionPlans.some((p) => p.id === input.slug);
        const updatedPlan: SubscriptionPlanConfig = {
          id: input.slug,
          name: input.name,
          tagline: input.tagline,
          monthlyPriceInr: input.monthlyPriceInr,
          annualPriceInr: input.annualPriceInr,
          maxTables: input.limits.max_tables ?? null,
          maxMenuItems: input.limits.max_menu_items ?? null,
          maxStaff: input.limits.max_staff ?? null,
          maxMonthlyOrders: input.limits.max_monthly_orders ?? null,
          maxOutlets: input.limits.max_outlets ?? null,
          maxStorageMb: input.limits.max_storage_mb ?? null,
          maxReservations: input.limits.max_reservations ?? null,
          trialDays: input.trialDays,
          trialEnabled: input.trialEnabled,
          gracePeriodDays: input.gracePeriodDays,
          displayOrder: input.displayOrder,
          isPublic: input.isPublic,
          isCustomPricing: input.isCustomPricing,
          archivedAt: input.archive ? new Date().toISOString() : null,
          highlighted: input.isPopular,
          active: input.archive ? false : input.isActive,
          features: [],
        };
        return {
          ...prev,
          subscriptionPlans: exists
            ? prev.subscriptionPlans.map((p) => (p.id === input.slug ? { ...p, ...updatedPlan } : p))
            : [...prev.subscriptionPlans, updatedPlan],
        };
      });
      return { ok: true };
    },
    [isLiveSupabaseSession, commit]
  );

  const adminSetPlanFeatures = useCallback(
    async (
      planDbId: string,
      featureMap: Partial<Record<SubscriptionFeatureKey, boolean>>
    ): Promise<{ ok: boolean; error?: string }> => {
      if (isLiveSupabaseSession) {
        const res = await subscriptionService.adminSetPlanFeatures(planDbId, featureMap);
        if (!res.ok) {
          setBackendError(res.error);
          return { ok: false, error: res.error };
        }
        const [plansRes, pfRes] = await Promise.all([
          subscriptionService.fetchPlans(true),
          subscriptionService.fetchPlanFeatures().catch(() => null),
        ]);
        if (pfRes?.ok) setPlanFeaturesMatrix(pfRes.data);
        if (plansRes.ok) {
          setState((prev) => ({ ...prev, subscriptionPlans: plansRes.data }));
        }
        return { ok: true };
      }
      return { ok: true };
    },
    [isLiveSupabaseSession]
  );

  const adminUpsertAddon = useCallback(
    async (input: {
      slug: string;
      name: string;
      description: string;
      addonType: AddonConfig['addonType'];
      monthlyPriceInr: number;
      annualPriceInr: number;
      isRecurring: boolean;
      applicablePlanSlugs: string[];
      grantedFeatureKeys: SubscriptionFeatureKey[];
      resourceDeltas: Partial<Record<ResourceLimitKey, number>>;
      maxQuantityPerRestaurant: number;
      isActive: boolean;
      isPublic: boolean;
      displayOrder: number;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (isLiveSupabaseSession) {
        const res = await addonService.adminUpsertAddon(input);
        if (!res.ok) {
          setBackendError(res.error);
          return { ok: false, error: res.error };
        }
        const list = await addonService.fetchAddons(true);
        if (list.ok) setAddonsCatalog(list.data);
        return { ok: true };
      }
      return { ok: true };
    },
    [isLiveSupabaseSession]
  );

  const adminManageSubscription = useCallback(
    async (input: {
      restaurantId: string;
      action:
        | 'activate'
        | 'extend_trial'
        | 'set_grace'
        | 'change_plan'
        | 'suspend'
        | 'unsuspend'
        | 'assign_addon'
        | 'revoke_addon';
      planSlug?: string | null;
      billingCycle?: BillingCycle | null;
      extendDays?: number;
      graceDaysOverride?: number | null;
      reason?: string | null;
      addonSlug?: string | null;
      addonQuantity?: number;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (isLiveSupabaseSession) {
        const res = await subscriptionService.adminManageSubscription(input);
        if (!res.ok) {
          setBackendError(res.error);
          return { ok: false, error: res.error };
        }
        const [adminWs, restsRes, overviewRes] = await Promise.all([
          supportService.fetchPlatformAdminWorkspace(state.subscriptionPlans).catch(() => null),
          restaurantService.fetchAllRestaurantsForAdmin().catch(() => null),
          supportService.fetchPlatformOverview().catch(() => null),
        ]);
        if (overviewRes?.ok) {
          setPlatformOverview(overviewRes.data);
          setPlatformAnnouncements(overviewRes.data.announcements || []);
        }
        setState((prev) => ({
          ...prev,
          restaurants: restsRes?.ok ? restsRes.data : prev.restaurants,
          subscriptions: adminWs?.ok ? adminWs.data.subscriptions : prev.subscriptions,
        }));
        return { ok: true };
      }
      return { ok: true };
    },
    [isLiveSupabaseSession, state.subscriptionPlans]
  );

  const refreshPlatformOverview = useCallback(async () => {
    if (!isLiveSupabaseSession || state.authSession.role !== 'Platform Admin') {
      return;
    }
    const [adminWs, restsRes, overviewRes] = await Promise.all([
      supportService.fetchPlatformAdminWorkspace(state.subscriptionPlans).catch(() => null),
      restaurantService.fetchAllRestaurantsForAdmin().catch(() => null),
      supportService.fetchPlatformOverview().catch(() => null),
    ]);
    if (overviewRes?.ok) {
      setPlatformOverview(overviewRes.data);
      setPlatformAnnouncements(overviewRes.data.announcements || []);
    }
    setState((prev) => ({
      ...prev,
      restaurants: restsRes?.ok ? restsRes.data : prev.restaurants,
      subscriptions: adminWs?.ok ? adminWs.data.subscriptions : prev.subscriptions,
      supportTickets: adminWs?.ok ? adminWs.data.tickets : prev.supportTickets,
      reviews: adminWs?.ok ? adminWs.data.reviews : prev.reviews,
      subscriptionInvoices: overviewRes?.ok
        ? overviewRes.data.invoices
        : adminWs?.ok
          ? adminWs.data.invoices
          : prev.subscriptionInvoices,
      activityLogs: overviewRes?.ok
        ? overviewRes.data.activityLogs
        : adminWs?.ok
          ? adminWs.data.activityLogs
          : prev.activityLogs,
      platformSettings: adminWs?.ok && adminWs.data.platformSettings
        ? adminWs.data.platformSettings
        : prev.platformSettings,
    }));
  }, [isLiveSupabaseSession, state.authSession.role, state.subscriptionPlans]);

  const adminManageAnnouncement = useCallback(
    async (input: {
      id?: string | null;
      title: string;
      message: string;
      severity: PlatformAnnouncement['severity'];
      targetAudience: PlatformAnnouncement['targetAudience'];
      isActive: boolean;
      endsAt?: string | null;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (isLiveSupabaseSession) {
        const res = await supportService.adminManageAnnouncement(input);
        if (!res.ok) {
          setBackendError(res.error);
          return { ok: false, error: res.error };
        }
        await refreshPlatformOverview();
        return { ok: true };
      }
      const nowIso = new Date().toISOString();
      const next: PlatformAnnouncement = {
        id: input.id || createUniqueId('ann'),
        title: input.title.trim(),
        message: input.message.trim(),
        severity: input.severity,
        targetAudience: input.targetAudience,
        isActive: input.isActive,
        startsAt: nowIso,
        endsAt: input.endsAt || null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setPlatformAnnouncements((prev) =>
        input.id ? prev.map((a) => (a.id === input.id ? next : a)) : [next, ...prev]
      );
      return { ok: true };
    },
    [isLiveSupabaseSession, refreshPlatformOverview]
  );

  const adminDeleteAnnouncement = useCallback(
    async (id: string): Promise<{ ok: boolean; error?: string }> => {
      if (isLiveSupabaseSession) {
        const res = await supportService.adminDeleteAnnouncement(id);
        if (!res.ok) {
          setBackendError(res.error);
          return { ok: false, error: res.error };
        }
        await refreshPlatformOverview();
        return { ok: true };
      }
      setPlatformAnnouncements((prev) => prev.filter((a) => a.id !== id));
      return { ok: true };
    },
    [isLiveSupabaseSession, refreshPlatformOverview]
  );

  const refreshWorkspace = useCallback(async () => {
    if (isLiveSupabaseSession && state.authSession.role === 'Platform Admin') {
      await refreshPlatformOverview();
      return;
    }
    if (isLiveSupabaseSession && activeRestaurant.id && activeRestaurant.id !== 'platform_root') {
      await loadRestaurantOperationalData(activeRestaurant.id, activeRestaurant.slug);
    }
  }, [
    isLiveSupabaseSession,
    state.authSession.role,
    refreshPlatformOverview,
    activeRestaurant.id,
    activeRestaurant.slug,
    loadRestaurantOperationalData,
  ]);

  const setActiveRestaurantId = useCallback(
    (id: string) => {
      const target = state.restaurants.find((r) => r.id === id);
      if (!target) return;
      if (isLiveSupabaseSession && state.authSession.role !== 'Platform Admin') {
        setState((prev) => ({
          ...prev,
          activeRestaurantId: target.id,
          authSession: {
            ...prev.authSession,
            restaurantId: target.id,
            restaurantSlug: target.slug,
            restaurantName: target.name,
          },
        }));
        void loadRestaurantOperationalData(target.id, target.slug);
        return;
      }
      commit((prev) => {
        if (prev.authSession.signedIn && prev.authSession.role !== 'Platform Admin') {
          return prev;
        }
        return {
          ...prev,
          activeRestaurantId: id,
        };
      });
    },
    [state.restaurants, isLiveSupabaseSession, state.authSession.role, loadRestaurantOperationalData, commit]
  );

  const getRestaurantBySlug = useCallback(
    (slug?: string): RestaurantProfile | undefined => {
      if (!slug) return undefined;
      const normalized = slug.trim().toLowerCase();
      return state.restaurants.find(
        (r) =>
          r.slug.toLowerCase() === normalized ||
          (r.aliases || []).some((a) => a.toLowerCase() === normalized)
      );
    },
    [state.restaurants]
  );

  // Tenant-scoped selectors (strictly isolated per restaurantId)
  const getCategoriesForRestaurant = useCallback(
    (restaurantId: string) =>
      state.categories
        .filter((c) => c.restaurantId === restaurantId)
        .sort((a, b) => a.displayOrder - b.displayOrder),
    [state.categories]
  );

  const getMenuItemsForRestaurant = useCallback(
    (restaurantId: string) =>
      state.menuItems
        .filter((m) => m.restaurantId === restaurantId)
        .sort((a, b) => a.displayOrder - b.displayOrder),
    [state.menuItems]
  );

  const getTablesForRestaurant = useCallback(
    (restaurantId: string) => state.tables.filter((t) => t.restaurantId === restaurantId),
    [state.tables]
  );

  const getOrdersForRestaurant = useCallback(
    (restaurantId: string) => state.orders.filter((o) => o.restaurantId === restaurantId),
    [state.orders]
  );

  const getServiceRequestsForRestaurant = useCallback(
    (restaurantId: string) => state.serviceRequests.filter((r) => r.restaurantId === restaurantId),
    [state.serviceRequests]
  );

  const getStaffForRestaurant = useCallback(
    (restaurantId: string) => state.staff.filter((s) => s.restaurantId === restaurantId),
    [state.staff]
  );

  const getShiftsForRestaurant = useCallback(
    (restaurantId: string) => state.shifts.filter((s) => s.restaurantId === restaurantId),
    [state.shifts]
  );

  const getInvitationsForRestaurant = useCallback(
    (restaurantId: string) => state.staffInvitations.filter((i) => i.restaurantId === restaurantId),
    [state.staffInvitations]
  );

  const getReservationsForRestaurant = useCallback(
    (restaurantId: string) => state.reservations.filter((r) => r.restaurantId === restaurantId),
    [state.reservations]
  );

  const getCustomersForRestaurant = useCallback(
    (restaurantId: string) => state.customers.filter((c) => c.restaurantId === restaurantId),
    [state.customers]
  );

  const getReviewsForRestaurant = useCallback(
    (restaurantId: string) => state.reviews.filter((r) => r.restaurantId === restaurantId),
    [state.reviews]
  );

  const getInventoryForRestaurant = useCallback(
    (restaurantId: string) => state.inventory.filter((i) => i.restaurantId === restaurantId),
    [state.inventory]
  );

  const getSuppliersForRestaurant = useCallback(
    (restaurantId: string) => state.suppliers.filter((s) => s.restaurantId === restaurantId),
    [state.suppliers]
  );

  const getTransactionsForRestaurant = useCallback(
    (restaurantId: string) => state.transactions.filter((t) => t.restaurantId === restaurantId),
    [state.transactions]
  );

  const getCampaignsForRestaurant = useCallback(
    (restaurantId: string) => state.campaigns.filter((c) => c.restaurantId === restaurantId),
    [state.campaigns]
  );

  const getNotificationsForRestaurant = useCallback(
    (restaurantId: string) => state.notifications.filter((n) => n.restaurantId === restaurantId),
    [state.notifications]
  );

  const getActivityLogsForRestaurant = useCallback(
    (restaurantId: string) => state.activityLogs.filter((l) => l.restaurantId === restaurantId),
    [state.activityLogs]
  );

  const getIntegrationsForRestaurant = useCallback(
    (restaurantId: string) => state.integrations.filter((i) => i.restaurantId === restaurantId),
    [state.integrations]
  );

  const getSubscriptionForRestaurant = useCallback(
    (restaurantId: string) =>
      state.subscriptions.find((s) => s.restaurantId === restaurantId),
    [state.subscriptions]
  );

  const getPurchaseOrdersForRestaurant = useCallback(
    (restaurantId: string) => purchaseOrders.filter((po) => po.restaurantId === restaurantId),
    [purchaseOrders]
  );

  const refreshPendingInvitations = useCallback(async () => {
    if (!isLiveSupabaseSession) return;
    const res = await membershipService.fetchMyPendingInvitations();
    if (res.ok) setPendingInvitations(res.data);
  }, [isLiveSupabaseSession]);

  const acceptPendingInvitation = useCallback(
    async (inviteId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!isLiveSupabaseSession) return { ok: false, error: 'Live session required.' };
      const res = await membershipService.acceptInvitation(inviteId);
      if (!res.ok) return { ok: false, error: res.error };
      const supaSession = await scanzaAuthService.getCurrentSession();
      if (supaSession?.user) {
        await hydrateSupabaseUser(supaSession.user, true);
      }
      return { ok: true };
    },
    [isLiveSupabaseSession, hydrateSupabaseUser]
  );

  const rejectPendingInvitation = useCallback(
    async (inviteId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!isLiveSupabaseSession) return { ok: false, error: 'Live session required.' };
      const res = await membershipService.rejectInvitation(inviteId);
      if (!res.ok) return { ok: false, error: res.error };
      setPendingInvitations((prev) => prev.filter((i) => i.id !== inviteId));
      return { ok: true };
    },
    [isLiveSupabaseSession]
  );

  const placeCustomerOrder = useCallback(
    (input: PlaceCustomerOrderInput): ScanzaOrder => {
      const restaurant =
        state.restaurants.find((r) => r.id === input.restaurantId) || activeRestaurant;
      const tableNum = normalizeTableNumber(input.tableNumber, restaurant.defaultTableNumber);

      const lineItems: OrderLineItem[] = input.cart.map((c) => ({
        id: createUniqueId('li'),
        menuItemId: c.menuItemId,
        name: c.name,
        qty: c.quantity,
        basePrice: c.basePrice,
        unitPrice: c.unitPrice,
        dietary: c.dietary,
        image: c.image,
        customizations: c.selectedCustomizations.map((sc) => sc.optionName),
        selectedCustomizations: c.selectedCustomizations,
        specialNote: c.specialInstructions,
        kitchenDone: false,
      }));

      const subtotal =
        Math.round(input.cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0) * 100) /
        100;
      const tax = Math.round(subtotal * (restaurant.gstRate / 100) * 100) / 100;
      const serviceCharge =
        Math.round(subtotal * (restaurant.serviceChargeRate / 100) * 100) / 100;
      const total = Math.round((subtotal + tax + serviceCharge) * 100) / 100;

      const randomNum = Math.floor(2850 + Math.random() * 7100);
      const assignedTable = state.tables.find(
        (t) =>
          t.restaurantId === restaurant.id && t.number.toUpperCase() === tableNum.toUpperCase()
      );
      const assignedWaiter = state.staff.find(
        (s) => s.restaurantId === restaurant.id && s.id === assignedTable?.assignedWaiterId
      );

      const newOrder: ScanzaOrder = {
        id: createUniqueId('ord'),
        orderNumber: `SCZ-${randomNum}`,
        restaurantId: restaurant.id,
        restaurantSlug: restaurant.slug,
        customerName: input.customerName?.trim() || `Table ${tableNum} Guest`,
        customerPhone: input.customerPhone?.trim() || 'QR Dine-In',
        tableNumber: tableNum,
        orderType: tableNum === 'Takeaway' ? 'Takeaway' : 'QR Order',
        items: lineItems,
        subtotal,
        tax,
        taxPercentage: restaurant.gstRate,
        serviceCharge,
        discount: 0,
        total,
        paymentMethod: input.paymentMethod || 'UPI',
        paymentStatus: 'Pending',
        status: restaurant.autoAcceptOrders ? 'accepted' : 'new',
        createdAt: nowTimeLabel(),
        createdAtIso: new Date().toISOString(),
        estimatedReadyTime: restaurant.estimatedPrepTime,
        elapsedMins: 0,
        priority: 'normal',
        waiterName: assignedWaiter?.name || 'Floor Team',
        notes: input.notes?.trim() || undefined,
        qrSessionId: input.qrSessionId,
      };

      const itemQtyMap = new Map<string, number>();
      input.cart.forEach((c) => {
        itemQtyMap.set(c.menuItemId, (itemQtyMap.get(c.menuItemId) || 0) + c.quantity);
      });

      commit((prev) => ({
        ...prev,
        orders: [newOrder, ...prev.orders],
        menuItems: prev.menuItems.map((m) => {
          const addQty = itemQtyMap.get(m.id);
          return addQty ? { ...m, ordersThisWeek: m.ordersThisWeek + addQty } : m;
        }),
        tables: prev.tables.map((t) =>
          t.restaurantId === restaurant.id && t.number.toUpperCase() === tableNum.toUpperCase()
            ? {
                ...t,
                status: 'ordering',
                guestCount: Math.max(t.guestCount, 2),
                lastActivityAt: 'Just now',
                currentAmount: Math.round((t.currentAmount + newOrder.total) * 100) / 100,
                activeOrderId: newOrder.id,
              }
            : t
        ),
        notifications: [
          {
            id: createUniqueId('notif'),
            restaurantId: restaurant.id,
            category: 'Orders',
            title: `New QR Order · ${newOrder.orderNumber}`,
            message: `${tableNum} placed ${lineItems.reduce((s, i) => s + i.qty, 0)} items (${newOrder.orderNumber}) via QR Menu.`,
            timestamp: 'Just now',
            read: false,
            severity: 'success',
            targetNav: 'kitchen',
            targetRoute: '/restaurant/kds',
          },
          ...prev.notifications,
        ],
        activityLogs: [
          {
            id: createUniqueId('act'),
            restaurantId: restaurant.id,
            user: newOrder.customerName,
            action: 'Placed QR Order',
            module: 'Customer Menu',
            timestamp: nowTimeLabel(),
            details: `${newOrder.orderNumber} (${tableNum}) sent to kitchen (${lineItems.length} dishes).`,
          },
          ...prev.activityLogs,
        ],
      }));

      return newOrder;
    },
    [state.restaurants, state.tables, state.staff, activeRestaurant, commit]
  );

  const createManualOrder = useCallback(
    (input: CreateManualOrderInput): ScanzaOrder | null => {
      if (isLiveSupabaseSession) {
        const restaurant =
          state.restaurants.find((r) => r.id === input.restaurantId) || activeRestaurant;
        void orderService
          .createManualOrder({
            restaurantId: restaurant.id,
            restaurantSlug: restaurant.slug,
            tableNumber: normalizeTableNumber(input.tableNumber, 'T-02'),
            menuItemId: input.menuItemId,
            qty: Math.max(1, input.qty),
            orderType: input.orderType,
            customerName: input.customerName.trim() || 'Walk-in Guest',
            customerPhone: input.customerPhone,
            priority: input.priority,
            notes: input.notes,
          })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({
              ...prev,
              orders: [res.data, ...prev.orders.filter((o) => o.id !== res.data.id)],
            }));
          });
        return null;
      }

      const restaurant =
        state.restaurants.find((r) => r.id === input.restaurantId) || activeRestaurant;
      const dish = state.menuItems.find(
        (m) => m.id === input.menuItemId && m.restaurantId === restaurant.id
      );
      if (!dish) return null;

      const qty = Math.max(1, input.qty);
      const sub = dish.price * qty;
      const tax = Math.round(sub * (restaurant.gstRate / 100) * 100) / 100;
      const tableNum = normalizeTableNumber(input.tableNumber, 'T-02');
      const assignedTable = state.tables.find(
        (t) => t.restaurantId === restaurant.id && t.number.toUpperCase() === tableNum.toUpperCase()
      );
      const assignedWaiter = state.staff.find(
        (s) => s.restaurantId === restaurant.id && s.id === assignedTable?.assignedWaiterId
      );

      const order: ScanzaOrder = {
        id: createUniqueId('ord'),
        orderNumber: `SCZ-${Math.floor(2850 + Math.random() * 7100)}`,
        restaurantId: restaurant.id,
        restaurantSlug: restaurant.slug,
        customerName: input.customerName.trim() || 'Walk-in Guest',
        customerPhone: input.customerPhone?.trim() || 'Dine-In',
        tableNumber: tableNum,
        orderType: input.orderType,
        items: [
          {
            id: createUniqueId('li'),
            menuItemId: dish.id,
            name: dish.name,
            qty,
            basePrice: dish.price,
            unitPrice: dish.price,
            dietary: dish.dietary,
            image: dish.image,
            customizations: [],
            kitchenDone: false,
          },
        ],
        subtotal: sub,
        tax,
        taxPercentage: restaurant.gstRate,
        serviceCharge: 0,
        discount: 0,
        total: sub + tax,
        paymentMethod: 'UPI',
        paymentStatus: 'Pending',
        status: 'new',
        createdAt: nowTimeLabel(),
        createdAtIso: new Date().toISOString(),
        estimatedReadyTime: restaurant.estimatedPrepTime,
        elapsedMins: 0,
        priority: input.priority || 'normal',
        waiterName:
          assignedWaiter?.name ||
          state.staff.find((s) => s.restaurantId === restaurant.id && s.role === 'Waiter')?.name ||
          'Floor Team',
        notes: input.notes?.trim() || undefined,
      };

      commit((prev) => ({
        ...prev,
        orders: [order, ...prev.orders],
        tables: prev.tables.map((t) =>
          t.restaurantId === restaurant.id && t.number === tableNum
            ? {
                ...t,
                status: 'ordering',
                guestCount: Math.max(t.guestCount, 2),
                lastActivityAt: 'Just now',
                currentAmount: t.currentAmount + order.total,
                activeOrderId: order.id,
              }
            : t
        ),
        notifications: [
          {
            id: createUniqueId('notif'),
            restaurantId: restaurant.id,
            category: 'Orders',
            title: `New Manual Order · ${order.orderNumber}`,
            message: `${tableNum} · ${qty}× ${dish.name} sent to Kitchen Display.`,
            timestamp: 'Just now',
            read: false,
            severity: 'info',
            targetNav: 'kitchen',
            targetRoute: '/restaurant/kds',
          },
          ...prev.notifications,
        ],
        activityLogs: [
          {
            id: createUniqueId('act'),
            restaurantId: restaurant.id,
            user: state.authSession.name || restaurant.managerName,
            action: 'Created Order',
            module: 'Orders',
            timestamp: nowTimeLabel(),
            details: `Created ${order.orderNumber} for ${tableNum}.`,
          },
          ...prev.activityLogs,
        ],
      }));

      return order;
    },
    [isLiveSupabaseSession, state.restaurants, state.menuItems, state.tables, state.staff, state.authSession.name, activeRestaurant, commit]
  );

  const updateOrderStatus = useCallback(
    (orderId: string, nextStatus: OrderStatus, actorName?: string) => {
      if (isLiveSupabaseSession) {
        void orderStatusService.transitionStatus(orderId, nextStatus).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          void refreshWorkspace();
        });
        return;
      }

      commit((prev) => {
        const target = prev.orders.find((o) => o.id === orderId);
        if (!target) return prev;
        const rest = prev.restaurants.find((r) => r.id === target.restaurantId);
        const mappedTableStatus = mapOrderStatusToTableStatus(nextStatus);

        const nextOrders = prev.orders.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status: nextStatus,
                servedAt: nextStatus === 'served' ? nowTimeLabel() : o.servedAt,
                paymentStatus:
                  nextStatus === 'completed'
                    ? ('Paid' as const)
                    : nextStatus === 'cancelled'
                    ? ('Refunded' as const)
                    : o.paymentStatus,
              }
            : o
        );

        const nextTables = mappedTableStatus
          ? prev.tables.map((t) => {
              if (t.restaurantId !== target.restaurantId || t.number !== target.tableNumber) {
                return t;
              }
              return {
                ...t,
                status: mappedTableStatus,
                lastActivityAt: 'Just now',
                currentAmount:
                  nextStatus === 'completed' || nextStatus === 'cancelled' ? 0 : t.currentAmount,
                guestCount: nextStatus === 'cancelled' ? 0 : t.guestCount,
                customerRequest:
                  nextStatus === 'completed' || nextStatus === 'cancelled'
                    ? undefined
                    : t.customerRequest,
              };
            })
          : prev.tables;

        const nextNotifications =
          nextStatus === 'ready'
            ? [
                {
                  id: createUniqueId('notif'),
                  restaurantId: target.restaurantId,
                  category: 'Kitchen' as const,
                  title: `Order Ready for Pickup · ${target.orderNumber}`,
                  message: `${target.tableNumber} is plated and ready at the pass for waiter delivery.`,
                  timestamp: 'Just now',
                  read: false,
                  severity: 'info' as const,
                  targetNav: 'waiters' as const,
                  targetRoute: '/waiter' as const,
                },
                ...prev.notifications,
              ]
            : prev.notifications;

        return {
          ...prev,
          orders: nextOrders,
          tables: nextTables,
          notifications: nextNotifications,
          activityLogs: [
            {
              id: createUniqueId('act'),
              restaurantId: target.restaurantId,
              user: actorName || rest?.managerName || 'Kitchen Display',
              action: `Order ${getOrderStatusLabel(nextStatus)}`,
              module: 'Kitchen & Orders',
              timestamp: nowTimeLabel(),
              details: `${target.orderNumber} (${target.tableNumber}) moved to ${getOrderStatusLabel(nextStatus)}.`,
            },
            ...prev.activityLogs,
          ],
        };
      });
    },
    [isLiveSupabaseSession, refreshWorkspace, commit]
  );

  const confirmOrderPickup = useCallback(
    (orderId: string, waiterName: string) => {
      if (isLiveSupabaseSession) {
        setState((prev) => ({
          ...prev,
          orders: prev.orders.map((o) =>
            o.id === orderId ? { ...o, pickedUpAt: nowTimeLabel(), pickedUpBy: waiterName } : o
          ),
        }));
        return;
      }
      commit((prev) => {
        const target = prev.orders.find((o) => o.id === orderId);
        if (!target) return prev;
        return {
          ...prev,
          orders: prev.orders.map((o) =>
            o.id === orderId
              ? { ...o, pickedUpAt: nowTimeLabel(), pickedUpBy: waiterName }
              : o
          ),
          tables: prev.tables.map((t) =>
            t.restaurantId === target.restaurantId && t.number === target.tableNumber
              ? { ...t, status: 'serving', lastActivityAt: 'Just now' }
              : t
          ),
          activityLogs: [
            {
              id: createUniqueId('act'),
              restaurantId: target.restaurantId,
              user: waiterName,
              action: 'Picked Up Order',
              module: 'Waiter Display',
              timestamp: nowTimeLabel(),
              details: `${waiterName} picked up ${target.orderNumber} for ${target.tableNumber}.`,
            },
            ...prev.activityLogs,
          ],
        };
      });
    },
    [isLiveSupabaseSession, commit]
  );

  const markOrderServed = useCallback(
    (orderId: string, waiterName: string) => {
      if (isLiveSupabaseSession) {
        void orderStatusService.transitionStatus(orderId, 'served').then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          void refreshWorkspace();
        });
        return;
      }
      commit((prev) => {
        const target = prev.orders.find((o) => o.id === orderId);
        if (!target) return prev;
        return {
          ...prev,
          orders: prev.orders.map((o) =>
            o.id === orderId
              ? {
                  ...o,
                  status: 'served',
                  pickedUpAt: o.pickedUpAt || nowTimeLabel(),
                  pickedUpBy: o.pickedUpBy || waiterName,
                  servedAt: nowTimeLabel(),
                }
              : o
          ),
          tables: prev.tables.map((t) =>
            t.restaurantId === target.restaurantId && t.number === target.tableNumber
              ? { ...t, status: 'served', lastActivityAt: 'Just now' }
              : t
          ),
          staff: prev.staff.map((s) =>
            s.restaurantId === target.restaurantId && s.name === waiterName
              ? { ...s, completedTasksCount: (s.completedTasksCount ?? 0) + 1 }
              : s
          ),
          activityLogs: [
            {
              id: createUniqueId('act'),
              restaurantId: target.restaurantId,
              user: waiterName,
              action: 'Served Order',
              module: 'Waiter Display',
              timestamp: nowTimeLabel(),
              details: `Delivered ${target.orderNumber} to ${target.tableNumber}.`,
            },
            ...prev.activityLogs,
          ],
        };
      });
    },
    [isLiveSupabaseSession, refreshWorkspace, commit]
  );

  const toggleOrderItemKitchenDone = useCallback(
    (orderId: string, lineId: string) => {
      if (isLiveSupabaseSession) {
        void orderStatusService.toggleKitchenItemDone(orderId, lineId).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          void refreshWorkspace();
        });
        return;
      }
      commit((prev) => {
        const targetBefore = prev.orders.find((o) => o.id === orderId);
        if (!targetBefore) return prev;
        const updatedItems = targetBefore.items.map((it) =>
          it.id === lineId ? { ...it, kitchenDone: !it.kitchenDone } : it
        );
        const allDone = updatedItems.length > 0 && updatedItems.every((it) => it.kitchenDone);
        const nextStatus: OrderStatus =
          allDone && (targetBefore.status === 'preparing' || targetBefore.status === 'accepted')
            ? 'ready'
            : targetBefore.status;
        const becameReady = nextStatus === 'ready' && targetBefore.status !== 'ready';

        const nextOrders = prev.orders.map((o) =>
          o.id === orderId ? { ...o, items: updatedItems, status: nextStatus } : o
        );

        const updatedTables = becameReady
          ? prev.tables.map((t) =>
              t.restaurantId === targetBefore.restaurantId &&
              t.number === targetBefore.tableNumber
                ? { ...t, status: 'food-ready' as const, lastActivityAt: 'Just now' }
                : t
            )
          : prev.tables;

        const updatedNotifs = becameReady
          ? [
              {
                id: createUniqueId('notif'),
                restaurantId: targetBefore.restaurantId,
                category: 'Kitchen' as const,
                title: `Order Ready · ${targetBefore.orderNumber}`,
                message: `${targetBefore.tableNumber} all items done and ready for pickup.`,
                timestamp: 'Just now',
                read: false,
                severity: 'info' as const,
                targetNav: 'waiters' as const,
                targetRoute: '/waiter' as const,
              },
              ...prev.notifications,
            ]
          : prev.notifications;

        return {
          ...prev,
          orders: nextOrders,
          tables: updatedTables,
          notifications: updatedNotifs,
        };
      });
    },
    [isLiveSupabaseSession, refreshWorkspace, commit]
  );

  const tickOrderElapsedTimes = useCallback(() => {
    commit((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.status === 'new' || o.status === 'accepted' || o.status === 'preparing'
          ? { ...o, elapsedMins: o.elapsedMins + 1 }
          : o
      ),
    }));
  }, [commit]);

  const settleOrderBill = useCallback(
    (orderId: string, discountPct: number, method: PaymentMethod = 'UPI') => {
      if (isLiveSupabaseSession) {
        const target = state.orders.find((o) => o.id === orderId);
        if (!target) return;
        void paymentService
          .settleOrderBill({
            restaurantId: target.restaurantId,
            orderId,
            method,
          })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({
              ...prev,
              transactions: [res.data, ...prev.transactions],
              orders: prev.orders.map((o) =>
                o.id === orderId ? { ...o, paymentStatus: 'Paid', paymentMethod: method } : o
              ),
            }));
            void loadRestaurantOperationalData(target.restaurantId, target.restaurantSlug);
          });
        return;
      }

      commit((prev) => {
        const target = prev.orders.find((o) => o.id === orderId);
        if (!target) return prev;
        const rest = prev.restaurants.find((r) => r.id === target.restaurantId);
        const gstRate = rest?.gstRate ?? target.taxPercentage ?? 5;
        const discountAmt = Math.round(target.subtotal * (discountPct / 100) * 100) / 100;
        const taxable = Math.max(0, target.subtotal - discountAmt);
        const tax = Math.round(taxable * (gstRate / 100) * 100) / 100;
        const total = Math.round((taxable + tax) * 100) / 100;

        const tx: TransactionRecord = {
          id: createUniqueId('tx'),
          restaurantId: target.restaurantId,
          reference: `${method.slice(0, 3).toUpperCase()}-${Math.floor(10000000 + Math.random() * 89999999)}`,
          orderNumber: target.orderNumber,
          customerName: target.customerName,
          tableNumber: target.tableNumber,
          amount: total,
          tax,
          discount: discountAmt,
          method,
          status: 'Paid',
          timestamp: nowTimeLabel(),
        };

        return {
          ...prev,
          orders: prev.orders.map((o) =>
            o.id === orderId
              ? {
                  ...o,
                  discount: discountAmt,
                  tax,
                  total,
                  paymentMethod: method,
                  paymentStatus: 'Paid',
                  status: 'completed',
                }
              : o
          ),
          tables: prev.tables.map((t) =>
            t.restaurantId === target.restaurantId && t.number === target.tableNumber
              ? {
                  ...t,
                  status: 'cleaning',
                  currentAmount: 0,
                  customerRequest: undefined,
                  lastActivityAt: 'Just now',
                }
              : t
          ),
          transactions: [tx, ...prev.transactions],
          activityLogs: [
            {
              id: createUniqueId('act'),
              restaurantId: target.restaurantId,
              user: prev.authSession.name || rest?.managerName || 'Cashier',
              action: 'Settled Bill',
              module: 'Billing',
              timestamp: nowTimeLabel(),
              details: `Settled ${target.orderNumber} (${target.tableNumber}) via ${method}.`,
            },
            ...prev.activityLogs,
          ],
        };
      });
    },
    [isLiveSupabaseSession, state.orders, loadRestaurantOperationalData, commit]
  );

  const sendServiceRequest = useCallback(
    (
      restaurantId: string,
      tableNumber: string,
      option: ServiceRequestOption,
      note?: string
    ): ServiceRequestRecord => {
      const normalizedTable = normalizeTableNumber(tableNumber);
      const tableObj = state.tables.find(
        (t) => t.restaurantId === restaurantId && t.number === normalizedTable
      );
      const assignedWaiter = state.staff.find(
        (s) => s.restaurantId === restaurantId && s.id === tableObj?.assignedWaiterId
      );
      const now = nowTimeLabel();
      const record: ServiceRequestRecord = {
        id: createUniqueId('srv'),
        restaurantId,
        typeId: option.id,
        label: option.label,
        tableNumber: normalizedTable,
        note: note?.trim() || undefined,
        createdAt: now,
        status: 'pending',
        assignedWaiterId: assignedWaiter?.id,
        assignedWaiterName: assignedWaiter?.name,
        history: [{ status: 'pending', timestamp: now, actor: `Table ${normalizedTable}` }],
      };

      const requestSummary = note?.trim() ? `${option.label}: ${note.trim()}` : option.label;
      const isBillRequest = option.id === 'request-bill';

      commit((prev) => ({
        ...prev,
        serviceRequests: [record, ...prev.serviceRequests],
        tables: prev.tables.map((t) =>
          t.restaurantId === restaurantId && t.number === normalizedTable
            ? {
                ...t,
                customerRequest: requestSummary,
                status: isBillRequest ? 'bill-requested' : t.status,
                lastActivityAt: 'Just now',
              }
            : t
        ),
        notifications: [
          {
            id: createUniqueId('notif'),
            restaurantId,
            category: 'Tables',
            title: `${option.label} · ${normalizedTable}`,
            message:
              note?.trim() || `Table ${normalizedTable} requested ${option.label.toLowerCase()}.`,
            timestamp: 'Just now',
            read: false,
            severity: isBillRequest ? 'warning' : 'info',
            targetNav: 'waiters',
            targetRoute: '/waiter',
          },
          ...prev.notifications,
        ],
        activityLogs: [
          {
            id: createUniqueId('act'),
            restaurantId,
            user: `Table ${normalizedTable}`,
            action: option.label,
            module: 'Table Service',
            timestamp: now,
            details: requestSummary,
          },
          ...prev.activityLogs,
        ],
      }));

      return record;
    },
    [state.tables, state.staff, commit]
  );

  const updateServiceRequestStatus = useCallback(
    (
      requestId: string,
      status: ServiceRequestStatus,
      actorName?: string,
      waiterId?: string
    ) => {
      if (isLiveSupabaseSession) {
        void serviceRequestService.updateStatus(requestId, status, waiterId).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({
            ...prev,
            serviceRequests: prev.serviceRequests.map((r) =>
              r.id === requestId ? res.data : r
            ),
          }));
        });
        return;
      }

      commit((prev) => {
        const req = prev.serviceRequests.find((r) => r.id === requestId);
        if (!req) return prev;
        const actor = actorName || prev.authSession.name || req.assignedWaiterName || 'Waiter';
        const ts = nowTimeLabel();
        const waiterObj = waiterId
          ? prev.staff.find((s) => s.id === waiterId)
          : undefined;

        const nextRequests = prev.serviceRequests.map((r) =>
          r.id === requestId
            ? {
                ...r,
                status,
                assignedWaiterId: waiterObj?.id ?? r.assignedWaiterId,
                assignedWaiterName: waiterObj?.name ?? r.assignedWaiterName ?? actor,
                acceptedAt: status === 'accepted' ? ts : r.acceptedAt,
                completedAt: status === 'completed' ? ts : r.completedAt,
                history: [...r.history, { status, timestamp: ts, actor }],
              }
            : r
        );

        const nextTables =
          status === 'completed'
            ? prev.tables.map((t) =>
                t.restaurantId === req.restaurantId && t.number === req.tableNumber
                  ? { ...t, customerRequest: undefined, lastActivityAt: 'Just now' }
                  : t
              )
            : prev.tables;

        const nextStaff =
          status === 'completed'
            ? prev.staff.map((s) =>
                s.restaurantId === req.restaurantId &&
                (s.id === req.assignedWaiterId || s.name === actor)
                  ? { ...s, completedTasksCount: (s.completedTasksCount ?? 0) + 1 }
                  : s
              )
            : prev.staff;

        return {
          ...prev,
          serviceRequests: nextRequests,
          tables: nextTables,
          staff: nextStaff,
          activityLogs: [
            {
              id: createUniqueId('act'),
              restaurantId: req.restaurantId,
              user: actor,
              action: `Service Request ${status.replace('_', ' ')}`,
              module: 'Waiter Service',
              timestamp: ts,
              details: `${req.tableNumber} (${req.label}) marked ${status.replace('_', ' ')}.`,
            },
            ...prev.activityLogs,
          ],
        };
      });
    },
    [isLiveSupabaseSession, commit]
  );

  const acknowledgeServiceRequest = useCallback(
    (requestId: string, actorName?: string) => {
      updateServiceRequestStatus(requestId, 'completed', actorName);
    },
    [updateServiceRequestStatus]
  );

  const toggleMenuItemAvailability = useCallback(
    (itemId: string) => {
      if (isLiveSupabaseSession) {
        const target = state.menuItems.find((m) => m.id === itemId);
        if (!target) return;
        void menuService.updateMenuItem(itemId, { available: !target.available }).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({
            ...prev,
            menuItems: prev.menuItems.map((m) => (m.id === itemId ? res.data : m)),
          }));
        });
        return;
      }
      commit((prev) => {
        const target = prev.menuItems.find((m) => m.id === itemId);
        if (!target) return prev;
        const nextAvail = !target.available;
        return {
          ...prev,
          menuItems: prev.menuItems.map((m) =>
            m.id === itemId ? { ...m, available: nextAvail } : m
          ),
          activityLogs: [
            {
              id: createUniqueId('act'),
              restaurantId: target.restaurantId,
              user: prev.authSession.name || 'Menu Manager',
              action: 'Toggled Availability',
              module: 'Menu',
              timestamp: nowTimeLabel(),
              details: `${target.name} marked ${nextAvail ? 'Available' : 'Sold Out'} on live QR menu.`,
            },
            ...prev.activityLogs,
          ],
        };
      });
    },
    [isLiveSupabaseSession, state.menuItems, commit]
  );

  const duplicateMenuItem = useCallback(
    (itemId: string) => {
      if (isLiveSupabaseSession) {
        const target = state.menuItems.find((m) => m.id === itemId);
        if (!target) return;
        void menuService
          .createMenuItem({
            ...target,
            name: `${target.name} (Copy)`,
            displayOrder: state.menuItems.filter((m) => m.restaurantId === target.restaurantId).length + 1,
          })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({ ...prev, menuItems: [res.data, ...prev.menuItems] }));
          });
        return;
      }
      commit((prev) => {
        const target = prev.menuItems.find((m) => m.id === itemId);
        if (!target) return prev;
        const copy: MenuItem = {
          ...target,
          id: createUniqueId('m'),
          name: `${target.name} (Copy)`,
          ordersThisWeek: 0,
        };
        return {
          ...prev,
          menuItems: [copy, ...prev.menuItems],
        };
      });
    },
    [isLiveSupabaseSession, state.menuItems, commit]
  );

  const deleteMenuItem = useCallback(
    (itemId: string) => {
      if (isLiveSupabaseSession) {
        void menuService.deleteMenuItem(itemId).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({
            ...prev,
            menuItems: prev.menuItems.filter((m) => m.id !== itemId),
          }));
        });
        return;
      }
      commit((prev) => {
        const target = prev.menuItems.find((m) => m.id === itemId);
        return {
          ...prev,
          menuItems: prev.menuItems.filter((m) => m.id !== itemId),
          activityLogs: target
            ? [
                {
                  id: createUniqueId('act'),
                  restaurantId: target.restaurantId,
                  user: prev.authSession.name || 'Menu Manager',
                  action: 'Deleted Menu Item',
                  module: 'Menu',
                  timestamp: nowTimeLabel(),
                  details: `Removed ${target.name}.`,
                },
                ...prev.activityLogs,
              ]
            : prev.activityLogs,
        };
      });
    },
    [isLiveSupabaseSession, commit]
  );

  const addMenuItem = useCallback(
    (item: Omit<MenuItem, 'id' | 'displayOrder' | 'popularity' | 'ordersThisWeek'>) => {
      if (isLiveSupabaseSession) {
        const nextOrder =
          state.menuItems.filter((m) => m.restaurantId === item.restaurantId).length + 1;
        void menuService.createMenuItem({ ...item, displayOrder: nextOrder }).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({ ...prev, menuItems: [res.data, ...prev.menuItems] }));
        });
        return;
      }
      commit((prev) => {
        let resolvedCategoryId = item.categoryId;
        let nextCategories = prev.categories;
        const restCats = prev.categories.filter((c) => c.restaurantId === item.restaurantId);
        if (!resolvedCategoryId || !restCats.some((c) => c.id === resolvedCategoryId)) {
          if (restCats.length > 0) {
            resolvedCategoryId = restCats[0].id;
          } else {
            const defaultCat: MenuCategory = {
              id: createUniqueId('cat'),
              restaurantId: item.restaurantId,
              name: 'Signature Dishes',
              description: 'Prepared fresh to order',
              visible: true,
              displayOrder: 1,
            };
            resolvedCategoryId = defaultCat.id;
            nextCategories = [...prev.categories, defaultCat];
          }
        }
        return {
          ...prev,
          categories: nextCategories,
          menuItems: [
            {
              ...item,
              categoryId: resolvedCategoryId,
              id: createUniqueId('m'),
              displayOrder:
                prev.menuItems.filter((m) => m.restaurantId === item.restaurantId).length + 1,
              popularity: 80,
              ordersThisWeek: 0,
            },
            ...prev.menuItems,
          ],
        };
      });
    },
    [isLiveSupabaseSession, state.menuItems, commit]
  );

  const updateMenuItem = useCallback(
    (itemId: string, patch: Partial<MenuItem>) => {
      if (isLiveSupabaseSession) {
        void menuService.updateMenuItem(itemId, patch).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({
            ...prev,
            menuItems: prev.menuItems.map((m) => (m.id === itemId ? res.data : m)),
          }));
        });
        return;
      }
      commit((prev) => ({
        ...prev,
        menuItems: prev.menuItems.map((m) => (m.id === itemId ? { ...m, ...patch } : m)),
      }));
    },
    [isLiveSupabaseSession, commit]
  );

  const addCategory = useCallback(
    (restaurantId: string, name: string, description: string) => {
      if (isLiveSupabaseSession) {
        const displayOrder =
          state.categories.filter((c) => c.restaurantId === restaurantId).length + 1;
        void menuService
          .createCategory({ restaurantId, name, description, displayOrder })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({ ...prev, categories: [...prev.categories, res.data] }));
          });
        return;
      }
      commit((prev) => ({
        ...prev,
        categories: [
          ...prev.categories,
          {
            id: createUniqueId('cat'),
            restaurantId,
            name: name.trim(),
            description: description.trim(),
            visible: true,
            displayOrder: prev.categories.filter((c) => c.restaurantId === restaurantId).length + 1,
          },
        ],
      }));
    },
    [isLiveSupabaseSession, state.categories, commit]
  );

  const updateCategory = useCallback(
    (categoryId: string, patch: Partial<MenuCategory>) => {
      if (isLiveSupabaseSession) {
        void menuService.updateCategory(categoryId, patch).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({
            ...prev,
            categories: prev.categories.map((c) => (c.id === categoryId ? res.data : c)),
          }));
        });
        return;
      }
      commit((prev) => ({
        ...prev,
        categories: prev.categories.map((c) =>
          c.id === categoryId ? { ...c, ...patch } : c
        ),
      }));
    },
    [isLiveSupabaseSession, commit]
  );

  const deleteCategory = useCallback(
    (categoryId: string) => {
      if (isLiveSupabaseSession) {
        void menuService.deleteCategory(categoryId).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({
            ...prev,
            categories: prev.categories.filter((c) => c.id !== categoryId),
            menuItems: prev.menuItems.filter((m) => m.categoryId !== categoryId),
          }));
        });
        return;
      }
      commit((prev) => ({
        ...prev,
        categories: prev.categories.filter((c) => c.id !== categoryId),
        menuItems: prev.menuItems.filter((m) => m.categoryId !== categoryId),
      }));
    },
    [isLiveSupabaseSession, commit]
  );

  const updateTable = useCallback(
    (tableId: string, patch: Partial<DiningTable>) => {
      if (isLiveSupabaseSession) {
        const isWaiterStatusOnlyUpdate =
          state.authSession.role === 'Waiter' &&
          patch.status !== undefined &&
          Object.keys(patch).length === 1;
        const request = isWaiterStatusOnlyUpdate
          ? tableService.waiterUpdateTableStatus(tableId, patch.status!)
          : tableService.updateTable(tableId, patch);
        void request.then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({
            ...prev,
            tables: prev.tables.map((t) => (t.id === tableId ? res.data : t)),
          }));
        });
        return;
      }
      commit((prev) => ({
        ...prev,
        tables: prev.tables.map((t) => {
          if (t.id !== tableId) return t;
          const next = { ...t, ...patch, lastActivityAt: 'Just now' };
          if (next.isActive === false) {
            next.qrActive = false;
          }
          return next;
        }),
      }));
    },
    [isLiveSupabaseSession, state.authSession.role, commit]
  );

  const assignWaiterToTable = useCallback(
    (tableId: string, waiterId: string, actorName?: string) => {
      if (isLiveSupabaseSession) {
        void tableService.updateTable(tableId, { assignedWaiterId: waiterId }).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({
            ...prev,
            tables: prev.tables.map((t) => (t.id === tableId ? res.data : t)),
          }));
        });
        return;
      }
      commit((prev) => {
        const table = prev.tables.find((t) => t.id === tableId);
        const waiter = prev.staff.find((s) => s.id === waiterId);
        if (!table) return prev;
        return {
          ...prev,
          tables: prev.tables.map((t) =>
            t.id === tableId
              ? { ...t, assignedWaiterId: waiterId, lastActivityAt: 'Just now' }
              : t
          ),
          activityLogs: [
            {
              id: createUniqueId('act'),
              restaurantId: table.restaurantId,
              user: actorName || prev.authSession.name || 'Manager',
              action: 'Assigned Table',
              module: 'Staff & Floor',
              timestamp: nowTimeLabel(),
              details: `Assigned ${waiter?.name || 'Waiter'} to Table ${table.number}.`,
            },
            ...prev.activityLogs,
          ],
        };
      });
    },
    [isLiveSupabaseSession, commit]
  );

  const addTable = useCallback(
    (restaurantId: string, table: Pick<DiningTable, 'number' | 'zone' | 'seats'>) => {
      if (isLiveSupabaseSession) {
        void tableService
          .createTable({
            restaurantId,
            tableNumber: normalizeTableNumber(table.number, 'T-01'),
            zone: table.zone,
            seats: table.seats,
          })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({ ...prev, tables: [...prev.tables, res.data] }));
          });
        return;
      }
      commit((prev) => ({
        ...prev,
        tables: [
          ...prev.tables,
          {
            id: createUniqueId('t'),
            restaurantId,
            number: normalizeTableNumber(table.number, 'T-01'),
            zone: table.zone,
            seats: table.seats,
            status: 'available',
            assignedWaiterId:
              prev.staff.find((s) => s.restaurantId === restaurantId && s.role === 'Waiter')?.id || '',
            guestCount: 0,
            occupiedMins: 0,
            lastActivityAt: 'Just added',
            currentAmount: 0,
            isActive: true,
            qrActive: true,
            qrCreatedAt: new Date().toISOString().slice(0, 10),
          },
        ],
      }));
    },
    [isLiveSupabaseSession, commit]
  );

  const deleteTable = useCallback(
    (tableId: string) => {
      if (isLiveSupabaseSession) {
        void tableService.deleteTable(tableId).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({
            ...prev,
            tables: prev.tables.filter((t) => t.id !== tableId),
          }));
        });
        return;
      }
      commit((prev) => ({
        ...prev,
        tables: prev.tables.filter((t) => t.id !== tableId),
      }));
    },
    [isLiveSupabaseSession, commit]
  );

  const regenerateTableQr = useCallback(
    (tableId: string) => {
      if (isLiveSupabaseSession) {
        void tableService.regenerateTableQr(tableId).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({
            ...prev,
            tables: prev.tables.map((t) => (t.id === tableId ? res.data : t)),
          }));
        });
        return;
      }
      const today = new Date().toISOString().slice(0, 10);
      commit((prev) => ({
        ...prev,
        tables: prev.tables.map((t) => {
          if (t.id !== tableId || t.isActive === false) return t;
          return { ...t, qrActive: true, qrCreatedAt: today, lastActivityAt: 'QR regenerated' };
        }),
      }));
    },
    [isLiveSupabaseSession, commit]
  );

  const toggleAllTableQrs = useCallback(
    (restaurantId: string) => {
      const today = new Date().toISOString().slice(0, 10);
      commit((prev) => {
        const activeTables = prev.tables.filter(
          (t) => t.restaurantId === restaurantId && t.isActive !== false
        );
        const allActive = activeTables.length > 0 && activeTables.every((t) => t.qrActive);
        const nextActive = !allActive;
        return {
          ...prev,
          tables: prev.tables.map((t) =>
            t.restaurantId === restaurantId
              ? {
                  ...t,
                  qrActive: t.isActive === false ? false : nextActive,
                  qrCreatedAt: today,
                }
              : t
          ),
        };
      });
    },
    [commit]
  );

  const updateRestaurant = useCallback(
    (restaurantId: string, patch: Partial<RestaurantProfile>) => {
      if (isLiveSupabaseSession) {
        void restaurantService.updateRestaurant(restaurantId, patch).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({
            ...prev,
            restaurants: prev.restaurants.map((r) => (r.id === restaurantId ? res.data : r)),
          }));
        });
        return;
      }
      commit((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) => (r.id === restaurantId ? { ...r, ...patch } : r)),
      }));
    },
    [isLiveSupabaseSession, commit]
  );

  const updateRestaurantStatus = useCallback(
    (restaurantId: string, status: RestaurantStatus) => {
      if (isLiveSupabaseSession) {
        void restaurantService.updateRestaurant(restaurantId, { status }).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({
            ...prev,
            restaurants: prev.restaurants.map((r) => (r.id === restaurantId ? res.data : r)),
          }));
        });
        return;
      }
      commit((prev) => {
        const rest = prev.restaurants.find((r) => r.id === restaurantId);
        return {
          ...prev,
          restaurants: prev.restaurants.map((r) =>
            r.id === restaurantId ? { ...r, status } : r
          ),
          activityLogs: rest
            ? [
                {
                  id: createUniqueId('act'),
                  restaurantId,
                  user: prev.authSession.name || rest.managerName,
                  action: 'Restaurant Status Updated',
                  module: 'Operations',
                  timestamp: nowTimeLabel(),
                  details: `${rest.name} set to ${status.toUpperCase()}.`,
                },
                ...prev.activityLogs,
              ]
            : prev.activityLogs,
        };
      });
    },
    [isLiveSupabaseSession, commit]
  );

  const addRestaurant = useCallback(
    (input: {
      name: string;
      location: string;
      cuisine: string;
      managerName: string;
      email?: string;
      phone?: string;
    }) => {
      const baseSlug =
        input.name
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'restaurant';
      const uniqueSuffix = Math.random().toString(36).slice(2, 5);
      const slugExists = state.restaurants.some((r) => r.slug === baseSlug);
      const slug = slugExists ? `${baseSlug}-${uniqueSuffix}` : baseSlug;
      const newId = createUniqueId('rest');

      const monogram =
        input.name
          .trim()
          .split(' ')
          .filter(Boolean)
          .slice(0, 2)
          .map((p) => p[0].toUpperCase())
          .join('') || 'SC';

      const created: RestaurantProfile = {
        id: newId,
        slug,
        name: input.name.trim(),
        monogram,
        tagline: `${input.cuisine.trim() || 'Modern Dining'} · Digital QR Ordering`,
        description: `Welcome to ${input.name.trim()}. Browse our freshly prepared menu and order directly from your table.`,
        heroHeadline: `Welcome to ${input.name.trim()}.`,
        heroSubtext: 'Browse our live menu, customize dishes, and track your order in real time.',
        coverImage:
          'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1600&q=80',
        location: input.location.trim() || 'India',
        address: input.location.trim() || 'Address not configured yet',
        phone: input.phone?.trim() || '',
        email: input.email?.trim() || '',
        gstin: '',
        cuisine: input.cuisine.trim() || 'Contemporary Dining',
        cuisineTags: [input.cuisine.trim() || 'Contemporary Dining'],
        managerName: input.managerName.trim() || 'Owner',
        status: 'open',
        openingHours: '11:00 AM – 11:00 PM',
        schedule: [
          { day: 'Monday', open: '11:00 AM', close: '11:00 PM' },
          { day: 'Tuesday', open: '11:00 AM', close: '11:00 PM' },
          { day: 'Wednesday', open: '11:00 AM', close: '11:00 PM' },
          { day: 'Thursday', open: '11:00 AM', close: '11:00 PM' },
          { day: 'Friday', open: '11:00 AM', close: '11:30 PM' },
          { day: 'Saturday', open: '11:00 AM', close: '11:30 PM' },
          { day: 'Sunday', open: '11:00 AM', close: '11:00 PM' },
        ],
        estimatedPrepTime: '15–20 mins',
        rating: 0,
        reviewCount: 0,
        foodPolicies: ['All dishes are cooked fresh to order.'],
        allergenNotice: 'Please inform the kitchen of any food allergies in dish notes.',
        currency: 'INR',
        gstRate: 5,
        serviceChargeRate: 0,
        avgPrepTargetMins: 18,
        qrBaseUrl: typeof window !== 'undefined' ? window.location.origin : 'https://menu.scanza.app',
        revenueMultiplier: 1,
        defaultTableNumber: 'T-01',
        autoAcceptOrders: false,
        allowTableServiceCalls: true,
        onboardingCompleted: false,
        platformSuspended: false,
        createdAt: new Date().toISOString(),
        notificationPreferences: {
          newOrders: true,
          readyOrders: true,
          serviceCalls: true,
          billRequests: true,
          lowStock: true,
        },
        serviceRequestOptions: [
          { id: 'call-waiter', label: 'Call Waiter', description: 'Request a team member at your table', icon: 'bell' },
          { id: 'request-water', label: 'Request Water', description: 'Still or chilled table water', icon: 'droplets' },
          { id: 'request-bill', label: 'Request Bill', description: 'Ask for your check', icon: 'receipt' },
          { id: 'extra-cutlery', label: 'Cutlery & Napkins', description: 'Fresh plates or cutlery', icon: 'utensils' },
        ],
        // Clean zeroed KPI snapshot for newly created restaurants (no fake analytics!)
        kpiSnapshot: {
          revenue: 0,
          revenueDelta: 0,
          orders: 0,
          ordersDelta: 0,
          aov: 0,
          aovDelta: 0,
          prepMins: 0,
          prepDelta: 0,
          satisfaction: 0,
          satisfactionDelta: 0,
        },
      };

      const ownerStaffRecord: StaffMember = {
        id: createUniqueId('st'),
        restaurantId: newId,
        employeeId: 'EMP-001',
        name: input.managerName.trim() || 'Owner',
        role: 'Owner',
        status: 'On Duty',
        isActive: true,
        availability: 'Available',
        shift: 'Full Day',
        phone: input.phone?.trim() || '',
        email: input.email?.trim() || '',
        zone: 'Front Desk',
        joinedDate: new Date().toISOString().slice(0, 10),
        attendancePct: 100,
        performanceScore: 100,
        completedTasksCount: 0,
      };

      if (isLiveSupabaseSession) {
        const currentSub = state.subscriptions.find((s) => s.restaurantId === activeRestaurant.id);
        void restaurantService
          .createRestaurantOnboarding({
            name: input.name,
            location: input.location,
            cuisine: input.cuisine,
            planSlug: currentSub?.planId || 'enterprise',
            billingCycle: currentSub?.billingCycle || 'monthly',
          })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            const nextRest = res.data.restaurant;
            setState((prev) => ({
              ...prev,
              restaurants: [...prev.restaurants, nextRest],
            }));
          });
        return created;
      }

      commit((prev) => ({
        ...prev,
        restaurants: [...prev.restaurants, created],
        activeRestaurantId: created.id,
        staff: [ownerStaffRecord, ...prev.staff],
        activityLogs: [
          {
            id: createUniqueId('act'),
            restaurantId: created.id,
            user: ownerStaffRecord.name,
            action: 'Created Workspace',
            module: 'Onboarding',
            timestamp: nowTimeLabel(),
            details: `Initialized clean restaurant workspace for ${created.name}.`,
          },
          ...prev.activityLogs,
        ],
      }));
      return created;
    },
    [state.restaurants, isLiveSupabaseSession, state.subscriptions, activeRestaurant.id, commit]
  );

  const completeOnboarding = useCallback(
    (restaurantId: string, payload: OnboardingPayload) => {
      commit((prev) => {
        const rest = prev.restaurants.find((r) => r.id === restaurantId);
        if (!rest) return prev;

        const firstTable = payload.initialTables[0]?.number
          ? normalizeTableNumber(payload.initialTables[0].number, 'T-01')
          : rest.defaultTableNumber;

        const newTables: DiningTable[] = payload.initialTables.map((t) => ({
          id: createUniqueId('t'),
          restaurantId,
          number: normalizeTableNumber(t.number, 'T-01'),
          zone: t.zone,
          seats: Math.max(1, t.seats),
          status: 'available',
          assignedWaiterId: '',
          guestCount: 0,
          occupiedMins: 0,
          lastActivityAt: 'Just added',
          currentAmount: 0,
          qrActive: true,
          qrCreatedAt: new Date().toISOString().slice(0, 10),
        }));

        const categoryMap = new Map<string, MenuCategory>();
        const newCategories: MenuCategory[] = [];
        payload.initialMenuItems.forEach((item) => {
          const catName = item.categoryName.trim() || 'Signature Dishes';
          if (!categoryMap.has(catName.toLowerCase())) {
            const cat: MenuCategory = {
              id: createUniqueId('cat'),
              restaurantId,
              name: catName,
              description: `${catName} prepared fresh`,
              visible: true,
              displayOrder: newCategories.length + 1,
            };
            categoryMap.set(catName.toLowerCase(), cat);
            newCategories.push(cat);
          }
        });

        const newMenuItems: MenuItem[] = payload.initialMenuItems.map((item, idx) => {
          const cat = categoryMap.get((item.categoryName.trim() || 'Signature Dishes').toLowerCase())!;
          return {
            id: createUniqueId('m'),
            restaurantId,
            categoryId: cat.id,
            name: item.name.trim(),
            description: item.description.trim() || 'Freshly prepared to order.',
            image:
              'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=900&q=80',
            price: Math.max(1, item.price),
            dietary: item.dietary,
            available: true,
            bestseller: idx === 0,
            featured: idx < 2,
            prepTimeMins: 15,
            displayOrder: idx + 1,
            popularity: 85,
            ordersThisWeek: 0,
            tags: [payload.cuisine || 'Signature'],
            ingredients: [],
            allergens: [],
            customizations: [],
          };
        });

        const updatedRest: RestaurantProfile = {
          ...rest,
          name: payload.name.trim() || rest.name,
          logoUrl: payload.logoUrl?.trim() || rest.logoUrl,
          address: payload.address.trim() || rest.address,
          location: payload.location.trim() || rest.location,
          phone: payload.phone.trim() || rest.phone,
          email: payload.email.trim() || rest.email,
          cuisine: payload.cuisine.trim() || rest.cuisine,
          cuisineTags: [payload.cuisine.trim() || rest.cuisine],
          openingHours: payload.openingHours.trim() || rest.openingHours,
          currency: payload.currency,
          gstRate: payload.gstRate,
          serviceChargeRate: payload.serviceChargeRate,
          defaultTableNumber: firstTable,
          onboardingCompleted: true,
        };

        return {
          ...prev,
          restaurants: prev.restaurants.map((r) => (r.id === restaurantId ? updatedRest : r)),
          tables: [...prev.tables, ...newTables],
          categories: [...prev.categories, ...newCategories],
          menuItems: [...prev.menuItems, ...newMenuItems],
          authSession:
            prev.authSession.signedIn && prev.authSession.restaurantId === restaurantId
              ? { ...prev.authSession, restaurantName: updatedRest.name }
              : prev.authSession,
          activityLogs: [
            {
              id: createUniqueId('act'),
              restaurantId,
              user: prev.authSession.name || updatedRest.managerName,
              action: 'Completed Onboarding',
              module: 'Setup',
              timestamp: nowTimeLabel(),
              details: `Configured ${updatedRest.name} with ${newTables.length} tables and ${newMenuItems.length} menu dishes.`,
            },
            ...prev.activityLogs,
          ],
        };
      });
    },
    [commit]
  );

  const addStaffMember = useCallback(
    (
      member: Omit<
        StaffMember,
        'id' | 'restaurantId' | 'employeeId' | 'joinedDate' | 'attendancePct' | 'performanceScore' | 'isActive' | 'availability' | 'completedTasksCount'
      > & { restaurantId?: string }
    ) => {
      const restId = member.restaurantId || activeRestaurant.id;
      if (isLiveSupabaseSession) {
        if (!member.email.trim()) {
          setBackendError('Staff email is required to send an authenticated workspace invitation.');
          return;
        }
        void membershipService
          .inviteStaffMember({
            restaurantId: restId,
            email: member.email,
            name: member.name,
            phone: member.phone,
            role: member.role,
            zone: member.zone,
            shift: member.shift,
          })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({
              ...prev,
              staffInvitations: [res.data.invitation, ...prev.staffInvitations],
            }));
          });
        return;
      }

      commit((prev) => {
        const countForRest = prev.staff.filter((s) => s.restaurantId === restId).length;
        return {
          ...prev,
          staff: [
            {
              ...member,
              restaurantId: restId,
              id: createUniqueId('st'),
              employeeId: `EMP-${101 + countForRest}`,
              joinedDate: new Date().toISOString().slice(0, 10),
              attendancePct: 100,
              performanceScore: 95,
              isActive: true,
              availability: member.status === 'On Duty' ? 'Available' : 'Unavailable',
              completedTasksCount: 0,
            },
            ...prev.staff,
          ],
          activityLogs: [
            {
              id: createUniqueId('act'),
              restaurantId: restId,
              user: prev.authSession.name || activeRestaurant.managerName,
              action: 'Added Staff Member',
              module: 'Staff Management',
              timestamp: nowTimeLabel(),
              details: `Added ${member.name} as ${member.role} (${member.zone}).`,
            },
            ...prev.activityLogs,
          ],
        };
      });
    },
    [isLiveSupabaseSession, activeRestaurant.id, activeRestaurant.managerName, commit]
  );

  const updateStaffMember = useCallback(
    (staffId: string, patch: Partial<StaffMember>) => {
      if (isLiveSupabaseSession) {
        const current = state.staff.find((s) => s.id === staffId);
        void membershipService
          .updateMember(staffId, {
            restaurant_id: current?.restaurantId || activeRestaurant.id,
            display_name: patch.name,
            phone: patch.phone,
            zone: patch.zone,
            shift: patch.shift,
            role: patch.role,
            status:
              patch.isActive === false
                ? 'inactive'
                : patch.isActive === true
                  ? 'active'
                  : undefined,
          })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({
              ...prev,
              staff: prev.staff.map((s) => (s.id === staffId ? res.data : s)),
            }));
          });
        return;
      }

      commit((prev) => ({
        ...prev,
        staff: prev.staff.map((s) => (s.id === staffId ? { ...s, ...patch } : s)),
      }));
    },
    [isLiveSupabaseSession, state.staff, activeRestaurant.id, commit]
  );

  const toggleStaffShift = useCallback(
    (staffId: string) => {
      commit((prev) => ({
        ...prev,
        staff: prev.staff.map((s) => {
          if (s.id !== staffId) return s;
          const nextStatus =
            s.status === 'On Duty' ? 'Break' : s.status === 'Break' ? 'Off Duty' : 'On Duty';
          return {
            ...s,
            status: nextStatus,
            availability:
              nextStatus === 'On Duty'
                ? 'Available'
                : nextStatus === 'Break'
                ? 'On Break'
                : 'Unavailable',
          };
        }),
      }));
    },
    [commit]
  );

  const toggleStaffActive = useCallback(
    (staffId: string) => {
      if (isLiveSupabaseSession) {
        const current = state.staff.find((s) => s.id === staffId);
        if (!current) return;
        void membershipService
          .updateMember(staffId, {
            restaurant_id: current.restaurantId,
            status: current.isActive ? 'inactive' : 'active',
          })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({
              ...prev,
              staff: prev.staff.map((s) => (s.id === staffId ? res.data : s)),
            }));
          });
        return;
      }

      commit((prev) => ({
        ...prev,
        staff: prev.staff.map((s) =>
          s.id === staffId
            ? {
                ...s,
                isActive: !s.isActive,
                status: !s.isActive ? s.status : 'Off Duty',
                availability: !s.isActive ? 'Available' : 'Unavailable',
              }
            : s
        ),
      }));
    },
    [isLiveSupabaseSession, state.staff, commit]
  );

  const inviteStaffMember = useCallback(
    (input: {
      restaurantId: string;
      name: string;
      email: string;
      phone: string;
      role: StaffRole;
      zone: StaffMember['zone'];
    }) => {
      if (isLiveSupabaseSession) {
        if (!input.email.trim()) {
          setBackendError('Staff email is required to issue a verified workspace invitation.');
          return;
        }
        void membershipService
          .inviteStaffMember({
            restaurantId: input.restaurantId,
            email: input.email,
            name: input.name,
            phone: input.phone,
            role: input.role,
            zone: input.zone,
          })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({
              ...prev,
              staffInvitations: [res.data.invitation, ...prev.staffInvitations],
            }));
          });
        return;
      }

      commit((prev) => ({
        ...prev,
        staffInvitations: [
          {
            id: createUniqueId('inv_st'),
            ...input,
            status: 'Pending',
            invitedAt: nowTimeLabel(),
          },
          ...prev.staffInvitations,
        ],
        activityLogs: [
          {
            id: createUniqueId('act'),
            restaurantId: input.restaurantId,
            user: prev.authSession.name || 'Manager',
            action: 'Sent Staff Invitation',
            module: 'Staff Management',
            timestamp: nowTimeLabel(),
            details: `Invited ${input.name} (${input.role}) via ${input.email}.`,
          },
          ...prev.activityLogs,
        ],
      }));
    },
    [isLiveSupabaseSession, commit]
  );

  const revokeStaffInvitation = useCallback(
    (invId: string) => {
      if (isLiveSupabaseSession) {
        const inv = state.staffInvitations.find((i) => i.id === invId);
        const restId = inv?.restaurantId || activeRestaurant.id;
        void membershipService.revokeInvitation(restId, invId).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({
            ...prev,
            staffInvitations: prev.staffInvitations.map((i) => (i.id === invId ? res.data : i)),
          }));
        });
        return;
      }

      commit((prev) => ({
        ...prev,
        staffInvitations: prev.staffInvitations.map((inv) =>
          inv.id === invId ? { ...inv, status: 'Revoked' } : inv
        ),
      }));
    },
    [isLiveSupabaseSession, state.staffInvitations, activeRestaurant.id, commit]
  );

  const removeStaffMember = useCallback(
    (staffId: string) => {
      if (isLiveSupabaseSession) {
        const target = state.staff.find((s) => s.id === staffId);
        const restId = target?.restaurantId || activeRestaurant.id;
        void membershipService.removeMember(restId, staffId).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({
            ...prev,
            staff: prev.staff.filter((s) => s.id !== staffId),
          }));
        });
        return;
      }
      commit((prev) => ({
        ...prev,
        staff: prev.staff.filter((s) => s.id !== staffId),
      }));
    },
    [isLiveSupabaseSession, state.staff, activeRestaurant.id, commit]
  );

  const createShift = useCallback(
    (input: Omit<ShiftRecord, 'id' | 'status'>) => {
      if (isLiveSupabaseSession) {
        void membershipService
          .createShift({
            restaurantId: input.restaurantId,
            memberId: input.staffId || undefined,
            staffName: input.staffName,
            role: input.role,
            dateLabel: input.dateLabel,
            startTime: input.startTime,
            endTime: input.endTime,
            zone: input.zone,
          })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({ ...prev, shifts: [res.data, ...prev.shifts] }));
          });
        return;
      }

      commit((prev) => ({
        ...prev,
        shifts: [
          {
            ...input,
            id: createUniqueId('sh'),
            status: input.dateLabel === 'Today' ? 'Active' : 'Scheduled',
          },
          ...prev.shifts,
        ],
        activityLogs: [
          {
            id: createUniqueId('act'),
            restaurantId: input.restaurantId,
            user: prev.authSession.name || 'Manager',
            action: 'Created Shift',
            module: 'Shift Management',
            timestamp: nowTimeLabel(),
            details: `Scheduled ${input.staffName} (${input.startTime} – ${input.endTime}) in ${input.zone}.`,
          },
          ...prev.activityLogs,
        ],
      }));
    },
    [isLiveSupabaseSession, commit]
  );

  const updateShiftStatus = useCallback(
    (shiftId: string, status: ShiftRecord['status']) => {
      if (isLiveSupabaseSession) {
        void membershipService.updateShiftStatus(shiftId, status).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({
            ...prev,
            shifts: prev.shifts.map((sh) => (sh.id === shiftId ? res.data : sh)),
          }));
        });
        return;
      }
      commit((prev) => ({
        ...prev,
        shifts: prev.shifts.map((sh) => (sh.id === shiftId ? { ...sh, status } : sh)),
      }));
    },
    [isLiveSupabaseSession, commit]
  );

  const addReservation = useCallback(
    (res: Omit<ReservationRecord, 'id' | 'restaurantId' | 'dateLabel' | 'status'>) => {
      if (isLiveSupabaseSession) {
        const restId = activeRestaurant.id;
        const matchedTable = state.tables.find(
          (t) => t.restaurantId === restId && t.number === res.tableNumber
        );
        const nowIso = new Date().toISOString().slice(0, 10);
        const parsedTime = res.timeSlot.match(/^(\d{1,2}):(\d{2})/);
        const isoDate = parsedTime
          ? new Date(
              `${nowIso}T${parsedTime[1].padStart(2, '0')}:${parsedTime[2]}:00`
            ).toISOString()
          : new Date(Date.now() + 60 * 60 * 1000).toISOString();

        void operationsService
          .createReservation({
            restaurantId: restId,
            tableId: matchedTable?.id || null,
            guestName: res.guestName,
            phone: res.phone,
            partySize: res.partySize,
            reservationTimeIso: isoDate,
            zone: res.zone,
            notes: res.notes,
          })
          .then((result) => {
            if (!result.ok) {
              setBackendError(result.error);
              return;
            }
            setState((prev) => ({
              ...prev,
              reservations: [result.data, ...prev.reservations],
            }));
          });
        return;
      }

      commit((prev) => ({
        ...prev,
        reservations: [
          {
            ...res,
            restaurantId: activeRestaurant.id,
            id: createUniqueId('res'),
            dateLabel: 'Today',
            status: 'Confirmed',
          },
          ...prev.reservations,
        ],
      }));
    },
    [isLiveSupabaseSession, activeRestaurant.id, state.tables, commit]
  );

  const updateReservationStatus = useCallback(
    (resId: string, status: ReservationRecord['status']) => {
      if (isLiveSupabaseSession) {
        const resObj = state.reservations.find((r) => r.id === resId);
        const restId = resObj?.restaurantId || activeRestaurant.id;
        void operationsService.updateReservationStatus(restId, resId, status).then((result) => {
          if (!result.ok) {
            setBackendError(result.error);
            return;
          }
          setState((prev) => ({
            ...prev,
            reservations: prev.reservations.map((r) => (r.id === resId ? result.data : r)),
          }));
          if (status === 'Seated' || status === 'Completed' || status === 'Cancelled') {
            void loadRestaurantOperationalData(restId, activeRestaurant.slug);
          }
        });
        return;
      }

      commit((prev) => {
        const res = prev.reservations.find((r) => r.id === resId);
        return {
          ...prev,
          reservations: prev.reservations.map((r) => (r.id === resId ? { ...r, status } : r)),
          tables:
            status === 'Seated' && res
              ? prev.tables.map((t) =>
                  t.restaurantId === res.restaurantId && t.number === res.tableNumber
                    ? { ...t, status: 'occupied', guestCount: res.partySize, lastActivityAt: 'Just now' }
                    : t
                )
              : prev.tables,
        };
      });
    },
    [
      isLiveSupabaseSession,
      state.reservations,
      activeRestaurant.id,
      activeRestaurant.slug,
      loadRestaurantOperationalData,
      commit,
    ]
  );

  const addCustomer = useCallback(
    (cust: Pick<CustomerRecord, 'name' | 'phone' | 'email' | 'notes'>) => {
      if (isLiveSupabaseSession) {
        void operationsService
          .createCustomer({
            restaurantId: activeRestaurant.id,
            name: cust.name,
            phone: cust.phone,
            email: cust.email,
            notes: cust.notes,
          })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({ ...prev, customers: [res.data, ...prev.customers] }));
          });
        return;
      }

      commit((prev) => ({
        ...prev,
        customers: [
          {
            id: createUniqueId('c'),
            restaurantId: activeRestaurant.id,
            name: cust.name.trim(),
            phone: cust.phone.trim() || 'Not provided',
            email: cust.email.trim() || 'Not provided',
            totalOrders: 0,
            totalSpent: 0,
            lastVisit: 'Just added',
            favoriteItems: [],
            loyaltyPoints: 50,
            tier: 'Bronze',
            status: 'New',
            notes: cust.notes,
          },
          ...prev.customers,
        ],
      }));
    },
    [isLiveSupabaseSession, activeRestaurant.id, commit]
  );

  const awardCustomerPoints = useCallback(
    (customerId: string, points: number) => {
      if (isLiveSupabaseSession) {
        void operationsService
          .awardCustomerPoints(activeRestaurant.id, customerId, points)
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({
              ...prev,
              customers: prev.customers.map((c) => (c.id === customerId ? res.data : c)),
            }));
          });
        return;
      }

      commit((prev) => ({
        ...prev,
        customers: prev.customers.map((c) =>
          c.id === customerId ? { ...c, loyaltyPoints: c.loyaltyPoints + points } : c
        ),
      }));
    },
    [isLiveSupabaseSession, activeRestaurant.id, commit]
  );

  const replyToReview = useCallback(
    (reviewId: string, reply: string) => {
      if (isLiveSupabaseSession) {
        void restaurantService
          .updateReviewModeration(reviewId, { reply: reply.trim(), resolved: true })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({
              ...prev,
              reviews: prev.reviews.map((r) => (r.id === reviewId ? res.data : r)),
            }));
          });
        return;
      }

      commit((prev) => ({
        ...prev,
        reviews: prev.reviews.map((r) =>
          r.id === reviewId ? { ...r, reply: reply.trim(), resolved: true } : r
        ),
      }));
    },
    [isLiveSupabaseSession, commit]
  );

  const toggleReviewResolved = useCallback(
    (reviewId: string) => {
      if (isLiveSupabaseSession) {
        const rev = state.reviews.find((r) => r.id === reviewId);
        if (!rev) return;
        void restaurantService
          .updateReviewModeration(reviewId, { resolved: !rev.resolved })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({
              ...prev,
              reviews: prev.reviews.map((r) => (r.id === reviewId ? res.data : r)),
            }));
          });
        return;
      }

      commit((prev) => ({
        ...prev,
        reviews: prev.reviews.map((r) =>
          r.id === reviewId ? { ...r, resolved: !r.resolved } : r
        ),
      }));
    },
    [isLiveSupabaseSession, state.reviews, commit]
  );

  const toggleReviewFlagged = useCallback(
    (reviewId: string) => {
      if (isLiveSupabaseSession) {
        const rev = state.reviews.find((r) => r.id === reviewId);
        if (!rev) return;
        const nextFlagged = !rev.flagged;
        void restaurantService
          .updateReviewModeration(reviewId, {
            flagged: nextFlagged,
            moderationStatus: nextFlagged ? 'flagged' : 'published',
          })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({
              ...prev,
              reviews: prev.reviews.map((r) => (r.id === reviewId ? res.data : r)),
            }));
          });
        return;
      }

      commit((prev) => ({
        ...prev,
        reviews: prev.reviews.map((r) =>
          r.id === reviewId
            ? {
                ...r,
                flagged: !r.flagged,
                moderationStatus: !r.flagged ? 'flagged' : 'published',
              }
            : r
        ),
      }));
    },
    [isLiveSupabaseSession, state.reviews, commit]
  );

  const submitCustomerReview = useCallback(
    (input: SubmitCustomerReviewInput): { ok: boolean; review?: ReviewRecord; error?: string } => {
      const order = state.orders.find(
        (o) => o.id === input.orderId && o.restaurantId === input.restaurantId
      );
      if (!order) {
        return { ok: false, error: 'Order not found for this restaurant.' };
      }
      if (order.status !== 'served' && order.status !== 'completed') {
        return {
          ok: false,
          error: 'Reviews open once your order has been served or completed.',
        };
      }
      const alreadyReviewed = state.reviews.some(
        (r) =>
          r.restaurantId === input.restaurantId &&
          (r.orderId === order.id || r.orderNumber === order.orderNumber)
      );
      if (alreadyReviewed) {
        return { ok: false, error: 'You have already submitted a review for this order.' };
      }

      const newReview: ReviewRecord = {
        id: createUniqueId('rev'),
        restaurantId: input.restaurantId,
        orderId: order.id,
        customerName: input.customerName.trim() || order.customerName || 'Dining Guest',
        orderNumber: order.orderNumber,
        date: `Today, ${nowTimeLabel()}`,
        overall: Math.min(5, Math.max(1, Math.round(input.overall))),
        food: Math.min(5, Math.max(1, Math.round(input.food))),
        service: Math.min(5, Math.max(1, Math.round(input.service))),
        ambience: Math.min(5, Math.max(1, Math.round(input.ambience))),
        comment: input.comment.trim(),
        resolved: false,
        flagged: false,
        verifiedPurchase: true,
        moderationStatus: 'published',
      };

      commit((prev) => {
        const nextReviews = [newReview, ...prev.reviews];
        const restReviews = nextReviews.filter(
          (r) => r.restaurantId === input.restaurantId && r.moderationStatus !== 'hidden'
        );
        const avg =
          restReviews.length > 0
            ? Math.round(
                (restReviews.reduce((s, r) => s + r.overall, 0) / restReviews.length) * 10
              ) / 10
            : 0;
        return {
          ...prev,
          reviews: nextReviews,
          restaurants: prev.restaurants.map((r) =>
            r.id === input.restaurantId
              ? {
                  ...r,
                  rating: avg,
                  reviewCount: restReviews.length,
                  kpiSnapshot: { ...r.kpiSnapshot, satisfaction: avg },
                }
              : r
          ),
          notifications: [
            {
              id: createUniqueId('n'),
              restaurantId: input.restaurantId,
              category: 'Orders',
              title: `New ${newReview.overall}★ Verified Review`,
              message: `${newReview.customerName} reviewed order ${newReview.orderNumber}.`,
              timestamp: 'Just now',
              read: false,
              severity: newReview.overall >= 4 ? 'success' : 'warning',
              targetNav: 'reviews',
            },
            ...prev.notifications,
          ],
        };
      });

      return { ok: true, review: newReview };
    },
    [state.orders, state.reviews, commit]
  );

  const moderateReview = useCallback(
    (reviewId: string, status: 'published' | 'flagged' | 'hidden', reason?: string) => {
      if (isLiveSupabaseSession) {
        void supportService
          .adminModerateReview({ reviewId, moderationStatus: status, reportReason: reason })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({
              ...prev,
              reviews: prev.reviews.map((r) => (r.id === reviewId ? res.data : r)),
            }));
          });
        return;
      }

      commit((prev) => ({
        ...prev,
        reviews: prev.reviews.map((r) =>
          r.id === reviewId
            ? {
                ...r,
                moderationStatus: status,
                flagged: status === 'flagged',
                reportReason: reason || r.reportReason,
              }
            : r
        ),
      }));
    },
    [isLiveSupabaseSession, commit]
  );

  const activateSubscription = useCallback(
    (
      restaurantId: string,
      planId: SubscriptionPlanId,
      billingCycle: BillingCycle,
      startTrial = false
    ): RestaurantSubscription => {
      if (isLiveSupabaseSession) {
        setBackendError(
          'Paid subscription checkout (Stripe/Razorpay) is scheduled for Phase 2. Initial free trials are provisioned on onboarding and managed by Platform Admin.'
        );
        const existing = state.subscriptions.find((s) => s.restaurantId === restaurantId);
        return (
          existing || {
            id: '',
            restaurantId,
            planId,
            billingCycle,
            status: 'past_due',
            currentPeriodStart: new Date().toISOString(),
            currentPeriodEnd: new Date().toISOString(),
            cancelAtPeriodEnd: false,
            autoRenew: false,
            amountPaidInr: 0,
            paymentNote: 'Payment gateway required (Phase 2)',
            updatedAt: new Date().toISOString(),
          }
        );
      }

      const now = Date.now();
      const dayMs = 24 * 60 * 60 * 1000;
      const plan = state.subscriptionPlans.find((p) => p.id === planId);
      const trialDays = plan?.trialDays ?? 14;
      const periodDays = startTrial ? trialDays : billingCycle === 'annual' ? 365 : 30;
      const priceInr = startTrial
        ? 0
        : computePlanPriceInr(planId, billingCycle, state.subscriptionPlans);
      const targetRest = state.restaurants.find((r) => r.id === restaurantId);

      const sub: RestaurantSubscription = {
        id: createUniqueId('sub'),
        restaurantId,
        planId,
        billingCycle,
        status: startTrial ? 'trial' : 'active',
        trialEndsAt: startTrial ? new Date(now + trialDays * dayMs).toISOString() : undefined,
        currentPeriodStart: new Date(now).toISOString(),
        currentPeriodEnd: new Date(now + periodDays * dayMs).toISOString(),
        cancelAtPeriodEnd: false,
        autoRenew: !startTrial,
        amountPaidInr: priceInr,
        paymentNote: startTrial
          ? `${trialDays}-day free trial activated (Dev demo mode)`
          : `${billingCycle === 'annual' ? 'Annual' : 'Monthly'} demo checkout · No real charge`,
        updatedAt: new Date(now).toISOString(),
      };

      commit((prev) => {
        const restExists = prev.subscriptions.some((s) => s.restaurantId === restaurantId);
        const nextSubs = restExists
          ? prev.subscriptions.map((s) => (s.restaurantId === restaurantId ? { ...sub, id: s.id } : s))
          : [sub, ...prev.subscriptions];

        const nextInvoices =
          priceInr > 0
            ? [
                {
                  id: createUniqueId('inv_sub'),
                  restaurantId,
                  restaurantName: targetRest?.name || 'Restaurant',
                  planId,
                  billingCycle,
                  amountInr: priceInr,
                  status: 'Paid' as const,
                  issuedAt: new Date(now).toISOString().slice(0, 10),
                  periodLabel: billingCycle === 'annual' ? 'Annual Plan' : 'Monthly Plan',
                  reference: `SCZ-SUB-${Math.floor(1000 + Math.random() * 9000)}`,
                },
                ...prev.subscriptionInvoices,
              ]
            : prev.subscriptionInvoices;

        return {
          ...prev,
          subscriptions: nextSubs,
          subscriptionInvoices: nextInvoices,
          activityLogs: [
            {
              id: createUniqueId('act'),
              restaurantId,
              user: prev.authSession.name || targetRest?.managerName || 'Owner',
              action: startTrial ? 'Started Subscription Trial' : 'Activated Subscription Plan',
              module: 'Subscription',
              timestamp: nowTimeLabel(),
              details: `${plan?.name || planId} (${billingCycle}) — ${sub.status.toUpperCase()}.`,
            },
            ...prev.activityLogs,
          ],
        };
      });

      return sub;
    },
    [isLiveSupabaseSession, state.subscriptions, state.subscriptionPlans, state.restaurants, commit]
  );

  const cancelSubscription = useCallback(
    (restaurantId: string) => {
      if (isLiveSupabaseSession) {
        void subscriptionService.cancelSubscription(restaurantId).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({
            ...prev,
            subscriptions: prev.subscriptions.map((s) =>
              s.restaurantId === restaurantId ? res.data : s
            ),
          }));
        });
        return;
      }

      commit((prev) => ({
        ...prev,
        subscriptions: prev.subscriptions.map((s) =>
          s.restaurantId === restaurantId
            ? {
                ...s,
                status: 'cancelled',
                cancelAtPeriodEnd: true,
                autoRenew: false,
                updatedAt: new Date().toISOString(),
              }
            : s
        ),
        activityLogs: [
          {
            id: createUniqueId('act'),
            restaurantId,
            user: prev.authSession.name || 'Owner',
            action: 'Cancelled Subscription',
            module: 'Subscription',
            timestamp: nowTimeLabel(),
            details: 'Subscription cancelled; QR ordering & creation features paused.',
          },
          ...prev.activityLogs,
        ],
      }));
    },
    [isLiveSupabaseSession, commit]
  );

  const renewSubscription = useCallback(
    (restaurantId: string) => {
      const existing = state.subscriptions.find((s) => s.restaurantId === restaurantId);
      const planId: SubscriptionPlanId = existing?.planId || 'growth';
      const cycle: BillingCycle = existing?.billingCycle || 'monthly';
      activateSubscription(restaurantId, planId, cycle, false);
    },
    [state.subscriptions, activateSubscription]
  );

  const adminUpdatePlan = useCallback(
    (planId: SubscriptionPlanId, patch: Partial<SubscriptionPlanConfig>) => {
      if (isLiveSupabaseSession) {
        const existing = state.subscriptionPlans.find((p) => p.id === planId);
        if (!existing) return;
        const merged = { ...existing, ...patch };
        void supportService.adminUpdatePlan(merged).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({
            ...prev,
            subscriptionPlans: prev.subscriptionPlans.map((p) =>
              p.id === planId ? res.data : p
            ),
          }));
        });
        return;
      }

      commit((prev) => ({
        ...prev,
        subscriptionPlans: prev.subscriptionPlans.map((p) =>
          p.id === planId ? { ...p, ...patch } : p
        ),
      }));
    },
    [isLiveSupabaseSession, state.subscriptionPlans, commit]
  );

  const adminUpdateSubscriptionStatus = useCallback(
    (restaurantId: string, status: SubscriptionStatus) => {
      if (isLiveSupabaseSession) {
        const client = getSupabaseClient();
        const dbStatus = status === 'trial' ? 'trialing' : status;
        void client
          .rpc('admin_update_subscription', {
            p_restaurant_id: restaurantId,
            p_status: dbStatus,
            p_extend_days: dbStatus === 'trialing' ? 14 : 30,
          })
          .then(({ error }) => {
            if (error) {
              setBackendError(error.message);
              return;
            }
            void supportService
              .fetchPlatformAdminWorkspace(state.subscriptionPlans)
              .then((res) => {
                if (res.ok) {
                  setState((prev) => ({ ...prev, subscriptions: res.data.subscriptions }));
                }
              });
          });
        return;
      }

      const dayMs = 24 * 60 * 60 * 1000;
      commit((prev) => ({
        ...prev,
        subscriptions: prev.subscriptions.map((s) =>
          s.restaurantId === restaurantId
            ? {
                ...s,
                status,
                currentPeriodEnd:
                  status === 'active' || status === 'trial'
                    ? new Date(Date.now() + 30 * dayMs).toISOString()
                    : s.currentPeriodEnd,
                updatedAt: new Date().toISOString(),
              }
            : s
        ),
      }));
    },
    [isLiveSupabaseSession, state.subscriptionPlans, commit]
  );

  const adminToggleRestaurantSuspended = useCallback(
    (restaurantId: string) => {
      if (isLiveSupabaseSession) {
        const target = state.restaurants.find((r) => r.id === restaurantId);
        if (!target) return;
        const nextAction = target.platformSuspended ? 'unsuspend' : 'suspend';
        void adminManageSubscription({
          restaurantId,
          action: nextAction,
          reason: target.platformSuspended
            ? 'Reactivated by verified Platform Owner'
            : 'Suspended by verified Platform Owner',
        });
        return;
      }

      commit((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) =>
          r.id === restaurantId ? { ...r, platformSuspended: !r.platformSuspended } : r
        ),
      }));
    },
    [isLiveSupabaseSession, state.restaurants, adminManageSubscription, commit]
  );

  const updatePlatformSettings = useCallback(
    (patch: Partial<PlatformSettings>) => {
      if (isLiveSupabaseSession) {
        void supportService.adminUpdatePlatformSettings(patch).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({ ...prev, platformSettings: res.data }));
        });
        return;
      }

      commit((prev) => ({
        ...prev,
        platformSettings: { ...prev.platformSettings, ...patch },
      }));
    },
    [isLiveSupabaseSession, commit]
  );

  const submitSupportTicket = useCallback(
    (input: {
      restaurantId: string;
      subject: string;
      category: SupportTicket['category'];
      priority: SupportTicket['priority'];
      message: string;
    }): SupportTicket => {
      const rest = state.restaurants.find((r) => r.id === input.restaurantId);
      const tkt: SupportTicket = {
        id: createUniqueId('tkt'),
        restaurantId: input.restaurantId,
        restaurantName: rest?.name || 'Restaurant',
        ownerName: state.authSession.name || rest?.managerName || 'Owner',
        ownerEmail: state.authSession.email || rest?.email || '',
        subject: input.subject.trim(),
        category: input.category,
        priority: input.priority,
        status: 'open',
        message: input.message.trim(),
        createdAt: `Today, ${nowTimeLabel()}`,
        updatedAt: `Today, ${nowTimeLabel()}`,
      };

      if (isLiveSupabaseSession) {
        void supportService
          .createSupportTicket({
            restaurantId: input.restaurantId,
            restaurantName: rest?.name || 'Restaurant',
            ownerUserId: state.authSession.userId || undefined,
            ownerName: tkt.ownerName,
            ownerEmail: tkt.ownerEmail,
            subject: input.subject,
            category: input.category,
            priority: input.priority,
            message: input.message,
          })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({
              ...prev,
              supportTickets: [res.data, ...prev.supportTickets],
            }));
          });
        return tkt;
      }

      commit((prev) => ({
        ...prev,
        supportTickets: [tkt, ...prev.supportTickets],
      }));
      return tkt;
    },
    [
      isLiveSupabaseSession,
      state.restaurants,
      state.authSession.userId,
      state.authSession.name,
      state.authSession.email,
      commit,
    ]
  );

  const updateSupportTicket = useCallback(
    (ticketId: string, patch: Partial<SupportTicket>) => {
      if (isLiveSupabaseSession) {
        const current = state.supportTickets.find((t) => t.id === ticketId);
        void supportService
          .adminUpdateSupportTicket({
            ticketId,
            status: patch.status || current?.status || 'in_progress',
            adminReply: patch.adminReply,
          })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({
              ...prev,
              supportTickets: prev.supportTickets.map((t) => (t.id === ticketId ? res.data : t)),
            }));
          });
        return;
      }

      commit((prev) => ({
        ...prev,
        supportTickets: prev.supportTickets.map((t) =>
          t.id === ticketId
            ? { ...t, ...patch, updatedAt: `Today, ${nowTimeLabel()}` }
            : t
        ),
      }));
    },
    [isLiveSupabaseSession, state.supportTickets, commit]
  );

  const refundTransaction = useCallback(
    (txId: string) => {
      if (isLiveSupabaseSession) {
        const tx = state.transactions.find((t) => t.id === txId);
        const restId = tx?.restaurantId || activeRestaurant.id;
        void paymentService.refundTransaction({ restaurantId: restId, transactionId: txId }).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({
            ...prev,
            transactions: prev.transactions.map((t) => (t.id === txId ? res.data : t)),
          }));
        });
        return;
      }

      commit((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === txId ? { ...t, status: 'Refunded' } : t
        ),
      }));
    },
    [isLiveSupabaseSession, state.transactions, activeRestaurant.id, commit]
  );

  const addInventoryItem = useCallback(
    (item: Omit<InventoryItem, 'id' | 'restaurantId' | 'maxStock' | 'lastUpdated'>) => {
      if (isLiveSupabaseSession) {
        void operationsService
          .createInventoryItem({
            restaurantId: activeRestaurant.id,
            name: item.name,
            category: item.category,
            quantity: item.quantity,
            unit: item.unit,
            unitCost: item.unitCost,
            supplierName: item.supplierName,
            minStock: item.minStock,
          })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({ ...prev, inventory: [res.data, ...prev.inventory] }));
          });
        return;
      }

      commit((prev) => ({
        ...prev,
        inventory: [
          {
            ...item,
            restaurantId: activeRestaurant.id,
            id: createUniqueId('inv'),
            maxStock: Math.max(10, item.quantity * 3),
            lastUpdated: 'Just now',
          },
          ...prev.inventory,
        ],
      }));
    },
    [isLiveSupabaseSession, activeRestaurant.id, commit]
  );

  const adjustInventoryQuantity = useCallback(
    (itemId: string, delta: number) => {
      if (isLiveSupabaseSession) {
        const item = state.inventory.find((i) => i.id === itemId);
        const restId = item?.restaurantId || activeRestaurant.id;
        void operationsService
          .adjustInventoryStock({
            restaurantId: restId,
            itemId,
            delta,
            movementType: delta >= 0 ? 'restock' : 'usage',
          })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({
              ...prev,
              inventory: prev.inventory.map((i) => (i.id === itemId ? res.data : i)),
            }));
          });
        return;
      }

      commit((prev) => ({
        ...prev,
        inventory: prev.inventory.map((i) =>
          i.id === itemId
            ? {
                ...i,
                quantity: Math.max(0, Math.round((i.quantity + delta) * 10) / 10),
                lastUpdated: 'Just now',
              }
            : i
        ),
      }));
    },
    [isLiveSupabaseSession, state.inventory, activeRestaurant.id, commit]
  );

  const addSupplier = useCallback(
    (sup: Pick<SupplierRecord, 'company' | 'name' | 'phone' | 'email'>) => {
      if (isLiveSupabaseSession) {
        void operationsService
          .createSupplier({
            restaurantId: activeRestaurant.id,
            name: sup.company.trim() || sup.name.trim(),
            category: 'Produce & Grocery',
            phone: sup.phone,
            email: sup.email,
          })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({ ...prev, suppliers: [res.data, ...prev.suppliers] }));
          });
        return;
      }

      commit((prev) => ({
        ...prev,
        suppliers: [
          {
            id: createUniqueId('sup'),
            restaurantId: activeRestaurant.id,
            name: sup.name.trim() || 'Account Manager',
            company: sup.company.trim(),
            phone: sup.phone.trim() || 'Not provided',
            email: sup.email.trim() || 'Not provided',
            products: ['General Supplies'],
            lastOrderDate: 'New',
            lastOrderAmount: 0,
            paymentStatus: 'Settled',
          },
          ...prev.suppliers,
        ],
      }));
    },
    [isLiveSupabaseSession, activeRestaurant.id, commit]
  );

  const createPurchaseOrder = useCallback(
    (input: {
      supplierName: string;
      inventoryItemId?: string;
      itemName: string;
      quantity: number;
      unit: string;
      unitCost: number;
      notes?: string;
    }) => {
      if (isLiveSupabaseSession) {
        const sup = state.suppliers.find(
          (s) => s.restaurantId === activeRestaurant.id && s.company === input.supplierName
        );
        void operationsService
          .createPurchaseOrder({
            restaurantId: activeRestaurant.id,
            supplierId: sup?.id,
            supplierName: input.supplierName,
            inventoryItemId: input.inventoryItemId,
            itemName: input.itemName,
            quantity: input.quantity,
            unit: input.unit,
            unitCost: input.unitCost,
            notes: input.notes,
          })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setPurchaseOrders((prev) => [res.data, ...prev]);
          });
        return;
      }

      setPurchaseOrders((prev) => [
        {
          id: createUniqueId('po'),
          restaurantId: activeRestaurant.id,
          poNumber: `PO-${Math.floor(10000 + Math.random() * 90000)}`,
          supplierName: input.supplierName,
          status: 'ordered',
          totalCost: Math.round(input.quantity * input.unitCost * 100) / 100,
          notes: input.notes || '',
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
    },
    [isLiveSupabaseSession, activeRestaurant.id, state.suppliers]
  );

  const receivePurchaseOrder = useCallback(
    (poId: string) => {
      if (isLiveSupabaseSession) {
        void operationsService.receivePurchaseOrder(activeRestaurant.id, poId).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setPurchaseOrders((prev) => prev.map((p) => (p.id === poId ? res.data : p)));
          void loadRestaurantOperationalData(activeRestaurant.id, activeRestaurant.slug);
        });
        return;
      }

      setPurchaseOrders((prev) =>
        prev.map((p) =>
          p.id === poId ? { ...p, status: 'received', receivedAt: new Date().toISOString() } : p
        )
      );
    },
    [isLiveSupabaseSession, activeRestaurant.id, activeRestaurant.slug, loadRestaurantOperationalData]
  );

  const addCampaign = useCallback(
    (cmp: Pick<CampaignRecord, 'name' | 'code' | 'type' | 'valueLabel' | 'validUntil'>) => {
      if (isLiveSupabaseSession) {
        void operationsService
          .createCampaign({
            restaurantId: activeRestaurant.id,
            name: cmp.name,
            channel: 'WhatsApp',
            audience: cmp.valueLabel || 'All Guests',
          })
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({ ...prev, campaigns: [res.data, ...prev.campaigns] }));
          });
        return;
      }

      commit((prev) => ({
        ...prev,
        campaigns: [
          {
            id: createUniqueId('cmp'),
            restaurantId: activeRestaurant.id,
            name: cmp.name.trim(),
            code: cmp.code.trim().toUpperCase() || 'PROMO10',
            type: cmp.type,
            valueLabel: cmp.valueLabel,
            status: 'Active',
            reach: 0,
            ordersGenerated: 0,
            revenueGenerated: 0,
            redemptionRate: 0,
            validUntil: cmp.validUntil,
          },
          ...prev.campaigns,
        ],
      }));
    },
    [isLiveSupabaseSession, activeRestaurant.id, commit]
  );

  const toggleCampaignStatus = useCallback(
    (cmpId: string) => {
      if (isLiveSupabaseSession) {
        const cmp = state.campaigns.find((c) => c.id === cmpId);
        if (!cmp) return;
        void operationsService.toggleCampaignStatus(cmpId, cmp.status).then((res) => {
          if (!res.ok) {
            setBackendError(res.error);
            return;
          }
          setState((prev) => ({
            ...prev,
            campaigns: prev.campaigns.map((c) => (c.id === cmpId ? res.data : c)),
          }));
        });
        return;
      }

      commit((prev) => ({
        ...prev,
        campaigns: prev.campaigns.map((c) =>
          c.id === cmpId ? { ...c, status: c.status === 'Active' ? 'Paused' : 'Active' } : c
        ),
      }));
    },
    [isLiveSupabaseSession, state.campaigns, commit]
  );

  const toggleIntegration = useCallback(
    (intId: string) => {
      if (isLiveSupabaseSession) {
        const target = state.integrations.find((x) => x.id === intId);
        if (!target) return;
        void operationsService
          .toggleIntegration(
            activeRestaurant.id,
            target.id,
            target.name,
            target.category,
            target.description,
            !target.connected
          )
          .then((res) => {
            if (!res.ok) {
              setBackendError(res.error);
              return;
            }
            setState((prev) => ({
              ...prev,
              integrations: prev.integrations.map((x) => (x.id === intId ? res.data : x)),
            }));
          });
        return;
      }

      commit((prev) => ({
        ...prev,
        integrations: prev.integrations.map((x) =>
          x.id === intId
            ? {
                ...x,
                connected: !x.connected,
                lastSync: !x.connected ? 'Just now' : 'Disconnected',
              }
            : x
        ),
      }));
    },
    [isLiveSupabaseSession, state.integrations, activeRestaurant.id, commit]
  );

  const markNotificationRead = useCallback(
    (id: string) => {
      commit((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
      }));
    },
    [commit]
  );

  const markAllNotificationsRead = useCallback(
    (restaurantId?: string) => {
      const targetRestId = restaurantId || activeRestaurant.id;
      commit((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) =>
          n.restaurantId === targetRestId ? { ...n, read: true } : n
        ),
      }));
    },
    [activeRestaurant.id, commit]
  );

  const logActivity = useCallback(
    (action: string, module: string, details: string, user?: string, restaurantId?: string) => {
      const restId = restaurantId || activeRestaurant.id;
      commit((prev) => ({
        ...prev,
        activityLogs: [
          {
            id: createUniqueId('act'),
            restaurantId: restId,
            user: user || prev.authSession.name || activeRestaurant.managerName,
            action,
            module,
            timestamp: nowTimeLabel(),
            details,
          },
          ...prev.activityLogs,
        ],
      }));
    },
    [activeRestaurant.id, activeRestaurant.managerName, commit]
  );

  const setAuthSession = useCallback(
    (session: ScanzaAuthSession) => {
      setIsExplicitLogout(false);
      commit((prev) => ({
        ...prev,
        activeRestaurantId:
          session.role === 'Platform Admin'
            ? prev.activeRestaurantId
            : session.restaurantId || prev.activeRestaurantId,
        authSession: session,
      }));
    },
    [commit]
  );

  const updateAuthSession = useCallback(
    (patch: Partial<ScanzaAuthSession>) => {
      commit((prev) => ({
        ...prev,
        authSession: {
          ...prev.authSession,
          ...patch,
        },
      }));
    },
    [commit]
  );

  const signInDemo = useCallback(
    (session: Partial<ScanzaAuthSession>) => {
      if (!IS_LOCAL_DEV_PRESETS_ENABLED) {
        return;
      }
      setIsExplicitLogout(false);
      commit((prev) => {
        const base = prev.restaurants.length > 0 ? prev : scanzaDemoRepository.loadSnapshot();
        if (session.role === 'Platform Admin') {
          const nextSession = buildSessionPayload({
            userId: session.userId || 'usr_platform_admin_dev',
            name: session.name || 'Rohan Malhotra (Platform Admin)',
            email: session.email || 'admin@scanza.platform',
            role: 'Platform Admin',
            restaurantId: 'platform_root',
            restaurantSlug: 'platform',
            restaurantName: 'SCANZA SaaS Control Plane',
            emailVerified: true,
            rememberMe: session.rememberMe ?? true,
            isDemoSession: true,
          });
          return {
            ...base,
            authSession: nextSession,
          };
        }

        const rest =
          base.restaurants.find((r) => r.id === session.restaurantId) ||
          base.restaurants.find((r) => r.name === session.restaurantName) ||
          base.restaurants[0];

        const nextSession = buildSessionPayload({
          userId: session.userId || createUniqueId('usr'),
          name: session.name || 'Harpreet Gill',
          email: session.email || rest.email || 'ops@thepunjabhouse.in',
          phone: session.phone,
          role: session.role || 'Manager',
          restaurantId: rest.id,
          restaurantSlug: rest.slug,
          restaurantName: rest.name,
          emailVerified: session.emailVerified ?? true,
          rememberMe: session.rememberMe ?? true,
          isDemoSession: true,
        });

        return {
          ...base,
          activeRestaurantId: rest.id,
          authSession: nextSession,
        };
      });
    },
    [commit]
  );

  const signOutSession = useCallback(async () => {
    setIsExplicitLogout(true);
    if (isLiveSupabaseSession) {
      await scanzaAuthService.signOut();
      setState((prev) => ({
        ...createEmptyLiveSnapshot(createEmptyAuthSession()),
        subscriptionPlans: prev.subscriptionPlans,
      }));
      return;
    }
    commit((prev) => ({
      ...prev,
      authSession: createEmptyAuthSession(),
    }));
  }, [isLiveSupabaseSession, commit]);

  const signOutDemo = useCallback(() => {
    void signOutSession();
  }, [signOutSession]);

  const resetDemoWorkspace = useCallback(() => {
    if (!IS_LOCAL_DEV_PRESETS_ENABLED) {
      return;
    }
    const fresh = scanzaDemoRepository.resetSnapshot(clientIdRef.current);
    setState(fresh);
  }, []);

  const value: ScanzaStoreContextValue = useMemo(
    () => ({
      state,
      activeRestaurant,
      isExplicitLogout,
      authLoading,
      dataLoading,
      backendError,
      realtimeStatus,
      clearBackendError,
      refreshWorkspace,
      hydrateSupabaseUser,
      signOutSession,
      setActiveRestaurantId,
      getRestaurantBySlug,
      getCategoriesForRestaurant,
      getMenuItemsForRestaurant,
      getTablesForRestaurant,
      getOrdersForRestaurant,
      getServiceRequestsForRestaurant,
      getStaffForRestaurant,
      getShiftsForRestaurant,
      getInvitationsForRestaurant,
      getReservationsForRestaurant,
      getCustomersForRestaurant,
      getReviewsForRestaurant,
      getInventoryForRestaurant,
      getSuppliersForRestaurant,
      getTransactionsForRestaurant,
      getCampaignsForRestaurant,
      getNotificationsForRestaurant,
      getActivityLogsForRestaurant,
      getIntegrationsForRestaurant,
      getSubscriptionForRestaurant,
      getPurchaseOrdersForRestaurant,
      pendingInvitations,
      refreshPendingInvitations,
      acceptPendingInvitation,
      rejectPendingInvitation,
      placeCustomerOrder,
      createManualOrder,
      updateOrderStatus,
      confirmOrderPickup,
      markOrderServed,
      toggleOrderItemKitchenDone,
      tickOrderElapsedTimes,
      settleOrderBill,
      sendServiceRequest,
      acknowledgeServiceRequest,
      updateServiceRequestStatus,
      toggleMenuItemAvailability,
      duplicateMenuItem,
      deleteMenuItem,
      addMenuItem,
      updateMenuItem,
      addCategory,
      updateCategory,
      deleteCategory,
      updateTable,
      assignWaiterToTable,
      addTable,
      deleteTable,
      regenerateTableQr,
      toggleAllTableQrs,
      updateRestaurant,
      updateRestaurantStatus,
      addRestaurant,
      completeOnboarding,
      addStaffMember,
      updateStaffMember,
      toggleStaffShift,
      toggleStaffActive,
      inviteStaffMember,
      revokeStaffInvitation,
      removeStaffMember,
      createShift,
      updateShiftStatus,
      addReservation,
      updateReservationStatus,
      addCustomer,
      awardCustomerPoints,
      replyToReview,
      toggleReviewResolved,
      toggleReviewFlagged,
      submitCustomerReview,
      moderateReview,
      platformOverview,
      platformAnnouncements,
      refreshPlatformOverview,
      adminManageAnnouncement,
      adminDeleteAnnouncement,
      subscriptionFeatures,
      planFeaturesMatrix,
      addonsCatalog,
      restaurantAddons,
      subscriptionEvents,
      activeEntitlements,
      refreshEntitlements,
      activateSubscription,
      cancelSubscription,
      scheduleSubscriptionChange,
      reactivateSubscription,
      renewSubscription,
      adminUpdatePlan,
      adminUpsertPlan,
      adminSetPlanFeatures,
      adminUpsertAddon,
      adminManageSubscription,
      adminUpdateSubscriptionStatus,
      adminToggleRestaurantSuspended,
      updatePlatformSettings,
      submitSupportTicket,
      updateSupportTicket,
      refundTransaction,
      addInventoryItem,
      adjustInventoryQuantity,
      addSupplier,
      createPurchaseOrder,
      receivePurchaseOrder,
      addCampaign,
      toggleCampaignStatus,
      toggleIntegration,
      markNotificationRead,
      markAllNotificationsRead,
      logActivity,
      setAuthSession,
      updateAuthSession,
      signInDemo,
      signOutDemo,
      resetDemoWorkspace,
    }),
    [
      state,
      activeRestaurant,
      isExplicitLogout,
      authLoading,
      dataLoading,
      backendError,
      realtimeStatus,
      clearBackendError,
      refreshWorkspace,
      hydrateSupabaseUser,
      signOutSession,
      setActiveRestaurantId,
      getRestaurantBySlug,
      getCategoriesForRestaurant,
      getMenuItemsForRestaurant,
      getTablesForRestaurant,
      getOrdersForRestaurant,
      getServiceRequestsForRestaurant,
      getStaffForRestaurant,
      getShiftsForRestaurant,
      getInvitationsForRestaurant,
      getReservationsForRestaurant,
      getCustomersForRestaurant,
      getReviewsForRestaurant,
      getInventoryForRestaurant,
      getSuppliersForRestaurant,
      getTransactionsForRestaurant,
      getCampaignsForRestaurant,
      getNotificationsForRestaurant,
      getActivityLogsForRestaurant,
      getIntegrationsForRestaurant,
      getSubscriptionForRestaurant,
      getPurchaseOrdersForRestaurant,
      pendingInvitations,
      refreshPendingInvitations,
      acceptPendingInvitation,
      rejectPendingInvitation,
      placeCustomerOrder,
      createManualOrder,
      updateOrderStatus,
      confirmOrderPickup,
      markOrderServed,
      toggleOrderItemKitchenDone,
      tickOrderElapsedTimes,
      settleOrderBill,
      sendServiceRequest,
      acknowledgeServiceRequest,
      updateServiceRequestStatus,
      toggleMenuItemAvailability,
      duplicateMenuItem,
      deleteMenuItem,
      addMenuItem,
      updateMenuItem,
      addCategory,
      updateCategory,
      deleteCategory,
      updateTable,
      assignWaiterToTable,
      addTable,
      deleteTable,
      regenerateTableQr,
      toggleAllTableQrs,
      updateRestaurant,
      updateRestaurantStatus,
      addRestaurant,
      completeOnboarding,
      addStaffMember,
      updateStaffMember,
      toggleStaffShift,
      toggleStaffActive,
      inviteStaffMember,
      revokeStaffInvitation,
      removeStaffMember,
      createShift,
      updateShiftStatus,
      addReservation,
      updateReservationStatus,
      addCustomer,
      awardCustomerPoints,
      replyToReview,
      toggleReviewResolved,
      toggleReviewFlagged,
      submitCustomerReview,
      moderateReview,
      platformOverview,
      platformAnnouncements,
      refreshPlatformOverview,
      adminManageAnnouncement,
      adminDeleteAnnouncement,
      subscriptionFeatures,
      planFeaturesMatrix,
      addonsCatalog,
      restaurantAddons,
      subscriptionEvents,
      activeEntitlements,
      refreshEntitlements,
      activateSubscription,
      cancelSubscription,
      scheduleSubscriptionChange,
      reactivateSubscription,
      renewSubscription,
      adminUpdatePlan,
      adminUpsertPlan,
      adminSetPlanFeatures,
      adminUpsertAddon,
      adminManageSubscription,
      adminUpdateSubscriptionStatus,
      adminToggleRestaurantSuspended,
      updatePlatformSettings,
      submitSupportTicket,
      updateSupportTicket,
      refundTransaction,
      addInventoryItem,
      adjustInventoryQuantity,
      addSupplier,
      createPurchaseOrder,
      receivePurchaseOrder,
      addCampaign,
      toggleCampaignStatus,
      toggleIntegration,
      markNotificationRead,
      markAllNotificationsRead,
      logActivity,
      setAuthSession,
      updateAuthSession,
      signInDemo,
      signOutDemo,
      resetDemoWorkspace,
    ]
  );

  return (
    <ScanzaStoreContext.Provider value={value}>{children}</ScanzaStoreContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useScanzaStore(): ScanzaStoreContextValue {
  const ctx = useContext(ScanzaStoreContext);
  if (!ctx) {
    throw new Error('useScanzaStore must be used inside <ScanzaStoreProvider>');
  }
  return ctx;
}
