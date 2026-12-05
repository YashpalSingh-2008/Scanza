import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createEmptyAuthSession, scanzaDemoRepository } from '../services/scanzaRepository';
import type { ScanzaStateSnapshot } from '../services/scanzaRepository';
import { buildSessionPayload } from '../services/authService';
import { computePlanPriceInr } from '../services/plansService';
import { getOrderStatusLabel, normalizeTableNumber } from '../utils/scanzaFormatters';
import type {
  ActivityLogRecord,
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
  PlatformSettings,
  ReservationRecord,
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
  activateSubscription: (
    restaurantId: string,
    planId: SubscriptionPlanId,
    billingCycle: BillingCycle,
    startTrial?: boolean
  ) => RestaurantSubscription;
  cancelSubscription: (restaurantId: string) => void;
  renewSubscription: (restaurantId: string) => void;
  adminUpdatePlan: (planId: SubscriptionPlanId, patch: Partial<SubscriptionPlanConfig>) => void;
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

const ScanzaStoreContext = createContext<ScanzaStoreContextValue | null>(null);

export function ScanzaStoreProvider({ children }: { children: ReactNode }) {
  const clientIdRef = useRef<string>(createUniqueId('tab'));
  const [state, setState] = useState<ScanzaStateSnapshot>(() =>
    scanzaDemoRepository.loadSnapshot()
  );
  const [isExplicitLogout, setIsExplicitLogout] = useState(false);

  // Persist & broadcast to sibling browser tabs on local mutations
  const commit = useCallback((updater: (prev: ScanzaStateSnapshot) => ScanzaStateSnapshot) => {
    setState((prev) => {
      const next = updater(prev);
      scanzaDemoRepository.saveSnapshot(next, clientIdRef.current);
      return next;
    });
  }, []);

  // Subscribe to updates from other tabs (e.g. Customer Menu <-> Dashboard <-> KDS <-> Waiter <-> Staff)
  useEffect(() => {
    return scanzaDemoRepository.subscribe(clientIdRef.current, (remoteSnapshot) => {
      setState(remoteSnapshot);
    });
  }, []);

  const activeRestaurant = useMemo(() => {
    if (state.authSession.signedIn && state.authSession.restaurantId) {
      const userRest = state.restaurants.find((r) => r.id === state.authSession.restaurantId);
      if (userRest) return userRest;
    }
    return state.restaurants.find((r) => r.id === state.activeRestaurantId) || state.restaurants[0];
  }, [state.restaurants, state.activeRestaurantId, state.authSession]);

  const setActiveRestaurantId = useCallback(
    (id: string) => {
      commit((prev) => {
        if (prev.authSession.signedIn && prev.authSession.role !== 'Platform Admin') {
          return prev;
        }
        const target = prev.restaurants.find((r) => r.id === id);
        if (!target) return prev;
        return {
          ...prev,
          activeRestaurantId: id,
        };
      });
    },
    [commit]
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
    [state.restaurants, state.menuItems, state.tables, state.staff, state.authSession.name, activeRestaurant, commit]
  );

  const updateOrderStatus = useCallback(
    (orderId: string, nextStatus: OrderStatus, actorName?: string) => {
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
    [commit]
  );

  const confirmOrderPickup = useCallback(
    (orderId: string, waiterName: string) => {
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
    [commit]
  );

  const markOrderServed = useCallback(
    (orderId: string, waiterName: string) => {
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
    [commit]
  );

  const toggleOrderItemKitchenDone = useCallback(
    (orderId: string, lineId: string) => {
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
    [commit]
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
    [commit]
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
    [commit]
  );

  const acknowledgeServiceRequest = useCallback(
    (requestId: string, actorName?: string) => {
      updateServiceRequestStatus(requestId, 'completed', actorName);
    },
    [updateServiceRequestStatus]
  );

  const toggleMenuItemAvailability = useCallback(
    (itemId: string) => {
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
    [commit]
  );

  const duplicateMenuItem = useCallback(
    (itemId: string) => {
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
    [commit]
  );

  const deleteMenuItem = useCallback(
    (itemId: string) => {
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
    [commit]
  );

  const addMenuItem = useCallback(
    (item: Omit<MenuItem, 'id' | 'displayOrder' | 'popularity' | 'ordersThisWeek'>) => {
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
    [commit]
  );

  const updateMenuItem = useCallback(
    (itemId: string, patch: Partial<MenuItem>) => {
      commit((prev) => ({
        ...prev,
        menuItems: prev.menuItems.map((m) => (m.id === itemId ? { ...m, ...patch } : m)),
      }));
    },
    [commit]
  );

  const addCategory = useCallback(
    (restaurantId: string, name: string, description: string) => {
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
    [commit]
  );

  const updateCategory = useCallback(
    (categoryId: string, patch: Partial<MenuCategory>) => {
      commit((prev) => ({
        ...prev,
        categories: prev.categories.map((c) =>
          c.id === categoryId ? { ...c, ...patch } : c
        ),
      }));
    },
    [commit]
  );

  const deleteCategory = useCallback(
    (categoryId: string) => {
      commit((prev) => ({
        ...prev,
        categories: prev.categories.filter((c) => c.id !== categoryId),
        menuItems: prev.menuItems.filter((m) => m.categoryId !== categoryId),
      }));
    },
    [commit]
  );

  const updateTable = useCallback(
    (tableId: string, patch: Partial<DiningTable>) => {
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
    [commit]
  );

  const assignWaiterToTable = useCallback(
    (tableId: string, waiterId: string, actorName?: string) => {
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
    [commit]
  );

  const addTable = useCallback(
    (restaurantId: string, table: Pick<DiningTable, 'number' | 'zone' | 'seats'>) => {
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
    [commit]
  );

  const deleteTable = useCallback(
    (tableId: string) => {
      commit((prev) => ({
        ...prev,
        tables: prev.tables.filter((t) => t.id !== tableId),
      }));
    },
    [commit]
  );

  const regenerateTableQr = useCallback(
    (tableId: string) => {
      const today = new Date().toISOString().slice(0, 10);
      commit((prev) => ({
        ...prev,
        tables: prev.tables.map((t) => {
          if (t.id !== tableId || t.isActive === false) return t;
          return { ...t, qrActive: true, qrCreatedAt: today, lastActivityAt: 'QR regenerated' };
        }),
      }));
    },
    [commit]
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
      commit((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) => (r.id === restaurantId ? { ...r, ...patch } : r)),
      }));
    },
    [commit]
  );

  const updateRestaurantStatus = useCallback(
    (restaurantId: string, status: RestaurantStatus) => {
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
    [commit]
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
    [state.restaurants, commit]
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
    [activeRestaurant.id, activeRestaurant.managerName, commit]
  );

  const updateStaffMember = useCallback(
    (staffId: string, patch: Partial<StaffMember>) => {
      commit((prev) => ({
        ...prev,
        staff: prev.staff.map((s) => (s.id === staffId ? { ...s, ...patch } : s)),
      }));
    },
    [commit]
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
    [commit]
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
    [commit]
  );

  const revokeStaffInvitation = useCallback(
    (invId: string) => {
      commit((prev) => ({
        ...prev,
        staffInvitations: prev.staffInvitations.map((inv) =>
          inv.id === invId ? { ...inv, status: 'Revoked' } : inv
        ),
      }));
    },
    [commit]
  );

  const createShift = useCallback(
    (input: Omit<ShiftRecord, 'id' | 'status'>) => {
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
    [commit]
  );

  const updateShiftStatus = useCallback(
    (shiftId: string, status: ShiftRecord['status']) => {
      commit((prev) => ({
        ...prev,
        shifts: prev.shifts.map((sh) => (sh.id === shiftId ? { ...sh, status } : sh)),
      }));
    },
    [commit]
  );

  const addReservation = useCallback(
    (res: Omit<ReservationRecord, 'id' | 'restaurantId' | 'dateLabel' | 'status'>) => {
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
    [activeRestaurant.id, commit]
  );

  const updateReservationStatus = useCallback(
    (resId: string, status: ReservationRecord['status']) => {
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
    [commit]
  );

  const addCustomer = useCallback(
    (cust: Pick<CustomerRecord, 'name' | 'phone' | 'email' | 'notes'>) => {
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
    [activeRestaurant.id, commit]
  );

  const awardCustomerPoints = useCallback(
    (customerId: string, points: number) => {
      commit((prev) => ({
        ...prev,
        customers: prev.customers.map((c) =>
          c.id === customerId ? { ...c, loyaltyPoints: c.loyaltyPoints + points } : c
        ),
      }));
    },
    [commit]
  );

  const replyToReview = useCallback(
    (reviewId: string, reply: string) => {
      commit((prev) => ({
        ...prev,
        reviews: prev.reviews.map((r) =>
          r.id === reviewId ? { ...r, reply: reply.trim(), resolved: true } : r
        ),
      }));
    },
    [commit]
  );

  const toggleReviewResolved = useCallback(
    (reviewId: string) => {
      commit((prev) => ({
        ...prev,
        reviews: prev.reviews.map((r) =>
          r.id === reviewId ? { ...r, resolved: !r.resolved } : r
        ),
      }));
    },
    [commit]
  );

  const toggleReviewFlagged = useCallback(
    (reviewId: string) => {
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
    [commit]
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
    [commit]
  );

  const activateSubscription = useCallback(
    (
      restaurantId: string,
      planId: SubscriptionPlanId,
      billingCycle: BillingCycle,
      startTrial = false
    ): RestaurantSubscription => {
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
    [state.subscriptionPlans, state.restaurants, commit]
  );

  const cancelSubscription = useCallback(
    (restaurantId: string) => {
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
    [commit]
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
      commit((prev) => ({
        ...prev,
        subscriptionPlans: prev.subscriptionPlans.map((p) =>
          p.id === planId ? { ...p, ...patch } : p
        ),
      }));
    },
    [commit]
  );

  const adminUpdateSubscriptionStatus = useCallback(
    (restaurantId: string, status: SubscriptionStatus) => {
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
    [commit]
  );

  const adminToggleRestaurantSuspended = useCallback(
    (restaurantId: string) => {
      commit((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) =>
          r.id === restaurantId ? { ...r, platformSuspended: !r.platformSuspended } : r
        ),
      }));
    },
    [commit]
  );

  const updatePlatformSettings = useCallback(
    (patch: Partial<PlatformSettings>) => {
      commit((prev) => ({
        ...prev,
        platformSettings: { ...prev.platformSettings, ...patch },
      }));
    },
    [commit]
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
      commit((prev) => ({
        ...prev,
        supportTickets: [tkt, ...prev.supportTickets],
      }));
      return tkt;
    },
    [state.restaurants, state.authSession.name, state.authSession.email, commit]
  );

  const updateSupportTicket = useCallback(
    (ticketId: string, patch: Partial<SupportTicket>) => {
      commit((prev) => ({
        ...prev,
        supportTickets: prev.supportTickets.map((t) =>
          t.id === ticketId
            ? { ...t, ...patch, updatedAt: `Today, ${nowTimeLabel()}` }
            : t
        ),
      }));
    },
    [commit]
  );

  const refundTransaction = useCallback(
    (txId: string) => {
      commit((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === txId ? { ...t, status: 'Refunded' } : t
        ),
      }));
    },
    [commit]
  );

  const addInventoryItem = useCallback(
    (item: Omit<InventoryItem, 'id' | 'restaurantId' | 'maxStock' | 'lastUpdated'>) => {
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
    [activeRestaurant.id, commit]
  );

  const adjustInventoryQuantity = useCallback(
    (itemId: string, delta: number) => {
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
    [commit]
  );

  const addSupplier = useCallback(
    (sup: Pick<SupplierRecord, 'company' | 'name' | 'phone' | 'email'>) => {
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
    [activeRestaurant.id, commit]
  );

  const addCampaign = useCallback(
    (cmp: Pick<CampaignRecord, 'name' | 'code' | 'type' | 'valueLabel' | 'validUntil'>) => {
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
    [activeRestaurant.id, commit]
  );

  const toggleCampaignStatus = useCallback(
    (cmpId: string) => {
      commit((prev) => ({
        ...prev,
        campaigns: prev.campaigns.map((c) =>
          c.id === cmpId ? { ...c, status: c.status === 'Active' ? 'Paused' : 'Active' } : c
        ),
      }));
    },
    [commit]
  );

  const toggleIntegration = useCallback(
    (intId: string) => {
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
    [commit]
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
      setIsExplicitLogout(false);
      commit((prev) => {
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
            ...prev,
            authSession: nextSession,
          };
        }

        const rest =
          prev.restaurants.find((r) => r.id === session.restaurantId) ||
          prev.restaurants.find((r) => r.name === session.restaurantName) ||
          prev.restaurants[0];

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
          ...prev,
          activeRestaurantId: rest.id,
          authSession: nextSession,
        };
      });
    },
    [commit]
  );

  const signOutDemo = useCallback(() => {
    setIsExplicitLogout(true);
    commit((prev) => ({
      ...prev,
      authSession: createEmptyAuthSession(),
    }));
  }, [commit]);

  const resetDemoWorkspace = useCallback(() => {
    const fresh = scanzaDemoRepository.resetSnapshot(clientIdRef.current);
    setState(fresh);
  }, []);

  const value: ScanzaStoreContextValue = useMemo(
    () => ({
      state,
      activeRestaurant,
      isExplicitLogout,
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
      activateSubscription,
      cancelSubscription,
      renewSubscription,
      adminUpdatePlan,
      adminUpdateSubscriptionStatus,
      adminToggleRestaurantSuspended,
      updatePlatformSettings,
      submitSupportTicket,
      updateSupportTicket,
      refundTransaction,
      addInventoryItem,
      adjustInventoryQuantity,
      addSupplier,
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
      activateSubscription,
      cancelSubscription,
      renewSubscription,
      adminUpdatePlan,
      adminUpdateSubscriptionStatus,
      adminToggleRestaurantSuspended,
      updatePlatformSettings,
      submitSupportTicket,
      updateSupportTicket,
      refundTransaction,
      addInventoryItem,
      adjustInventoryQuantity,
      addSupplier,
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
