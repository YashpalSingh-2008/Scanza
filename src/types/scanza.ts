// ============================================================================
// SCANZA — Unified Canonical Domain Types
// Shared across Customer Menu, Restaurant Dashboard, KDS, Waiter & Staff OS.
// ============================================================================

export type NavSectionId =
  | 'command-center'
  | 'live-operations'
  | 'analytics'
  | 'orders'
  | 'kitchen'
  | 'tables'
  | 'reservations'
  | 'waiters'
  | 'staff'
  | 'menu'
  | 'qr'
  | 'customers'
  | 'reviews'
  | 'payments'
  | 'billing'
  | 'inventory'
  | 'suppliers'
  | 'marketing'
  | 'loyalty'
  | 'scanza-ai'
  | 'forecasting'
  | 'integrations'
  | 'activity-logs'
  | 'settings'
  | 'subscription'
  | 'reports'
  | 'support';

export type PlatformAdminNavId =
  | 'overview'
  | 'restaurants'
  | 'subscriptions'
  | 'payments'
  | 'plans'
  | 'analytics'
  | 'orders'
  | 'reviews'
  | 'support'
  | 'announcements'
  | 'activity-logs'
  | 'settings';

export type SubscriptionPlanId = string;
export type BillingCycle = 'monthly' | 'annual';
export type SubscriptionStatus =
  | 'trial'
  | 'pending_payment'
  | 'active'
  | 'past_due'
  | 'grace_period'
  | 'expired'
  | 'cancelled'
  | 'suspended';

export type SubscriptionFeatureKey =
  | 'qr_menu'
  | 'qr_ordering'
  | 'menu_management'
  | 'menu_customizations'
  | 'menu_scheduling'
  | 'table_management'
  | 'manual_orders'
  | 'order_management'
  | 'billing_pos'
  | 'kitchen_display'
  | 'waiter_display'
  | 'staff_display'
  | 'staff_management'
  | 'staff_invitations'
  | 'staff_shifts'
  | 'basic_analytics'
  | 'advanced_analytics'
  | 'csv_exports'
  | 'inventory_management'
  | 'suppliers_purchasing'
  | 'reservations'
  | 'customer_crm'
  | 'verified_reviews'
  | 'loyalty_program'
  | 'marketing_campaigns'
  | 'custom_branding'
  | 'custom_integrations'
  | 'multi_outlet'
  | 'custom_domain'
  | 'priority_support';

export type ResourceLimitKey =
  | 'max_tables'
  | 'max_monthly_orders'
  | 'max_staff'
  | 'max_outlets'
  | 'max_storage_mb'
  | 'max_menu_items'
  | 'max_reservations';

export interface SubscriptionFeatureDef {
  key: SubscriptionFeatureKey;
  name: string;
  category:
    | 'Ordering & Menu'
    | 'Operations & Displays'
    | 'Analytics & Insights'
    | 'Inventory & Procurement'
    | 'Guest CRM & Growth'
    | 'Platform & Scale';
  description: string;
  sortOrder: number;
}

export interface PlanFeatureMapping {
  planId: string;
  featureKey: SubscriptionFeatureKey;
  enabled: boolean;
}

export interface AddonConfig {
  id: string;
  slug: string;
  name: string;
  description: string;
  addonType: 'resource_capacity' | 'feature_unlock' | 'service';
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
}

export interface RestaurantAddonRecord {
  id: string;
  restaurantId: string;
  addonId: string;
  slug: string;
  name: string;
  addonType: 'resource_capacity' | 'feature_unlock' | 'service';
  quantity: number;
  status: 'pending_payment' | 'active' | 'past_due' | 'cancelled' | 'expired';
  billingCycle: 'monthly' | 'annual' | 'one_time';
  grantedFeatureKeys: SubscriptionFeatureKey[];
  resourceDeltas: Partial<Record<ResourceLimitKey, number>>;
  startedAt: string | null;
  currentPeriodEnd: string | null;
}

export interface SubscriptionEventRecord {
  id: string;
  restaurantId: string;
  eventType: string;
  fromStatus: string | null;
  toStatus: string | null;
  fromPlanSlug: string | null;
  toPlanSlug: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface SubscriptionEntitlementsSnapshot {
  restaurantId: string;
  effectiveStatus: string;
  isOperational: boolean;
  isReadOnly: boolean;
  isTrial: boolean;
  inGracePeriod: boolean;
  trialDaysLeft: number;
  graceDaysLeft: number;
  enabledFeatures: SubscriptionFeatureKey[];
  planFeatures: SubscriptionFeatureKey[];
  addonFeatures: SubscriptionFeatureKey[];
  activeAddons: RestaurantAddonRecord[];
  limits: Record<ResourceLimitKey, number | null>;
  usage: {
    tables: number;
    menu_items: number;
    staff: number;
    monthly_orders: number;
    outlets: number;
    storage_bytes: number;
    storage_mb: number;
    reservations: number;
    billingPeriodStart: string | null;
    billingPeriodEnd: string | null;
  };
  computedAt: string;
}

export interface SubscriptionPlanConfig {
  dbId?: string;
  id: SubscriptionPlanId;
  name: string;
  tagline: string;
  monthlyPriceInr: number;
  annualPriceInr: number;
  maxTables: number | null;
  maxMenuItems: number | null;
  maxStaff: number | null;
  maxMonthlyOrders: number | null;
  maxOutlets: number | null;
  maxStorageMb: number | null;
  maxReservations: number | null;
  trialDays: number;
  trialEnabled: boolean;
  gracePeriodDays: number;
  displayOrder: number;
  isPublic: boolean;
  isCustomPricing: boolean;
  archivedAt?: string | null;
  highlighted?: boolean;
  active: boolean;
  features: string[];
  enabledFeatures?: SubscriptionFeatureKey[];
}

export interface RestaurantSubscription {
  id: string;
  restaurantId: string;
  planId: SubscriptionPlanId;
  planUuid?: string;
  billingCycle: BillingCycle;
  status: SubscriptionStatus;
  trialEndsAt?: string;
  gracePeriodEndsAt?: string;
  graceDaysOverride?: number | null;
  scheduledPlanId?: string | null;
  scheduledPlanSlug?: string | null;
  scheduledBillingCycle?: BillingCycle | null;
  scheduledChangeAt?: string | null;
  suspendedAt?: string | null;
  suspensionReason?: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  autoRenew: boolean;
  amountPaidInr: number;
  paymentNote: string;
  updatedAt: string;
}

export interface SubscriptionInvoice {
  id: string;
  restaurantId: string;
  restaurantName: string;
  restaurantSlug?: string;
  planId: SubscriptionPlanId;
  invoiceType?: 'subscription' | 'upgrade' | 'renewal' | 'addon';
  addonId?: string | null;
  billingCycle: BillingCycle;
  amountInr: number;
  subtotalInr?: number;
  taxRatePct?: number;
  taxAmountInr?: number;
  paymentMode?: 'test' | 'live';
  failureReason?: string;
  status: 'Paid' | 'Pending' | 'Failed' | 'Refunded';
  issuedAt: string;
  periodLabel: string;
  reference: string;
}

export interface SupportTicket {
  id: string;
  restaurantId: string;
  restaurantName: string;
  ownerName: string;
  ownerEmail: string;
  subject: string;
  category: 'Onboarding' | 'Billing & Subscription' | 'QR & Menu' | 'Technical' | 'Moderation';
  priority: 'Low' | 'Medium' | 'High';
  status: 'open' | 'in_progress' | 'resolved';
  message: string;
  adminReply?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformSettings {
  platformName: string;
  supportEmail: string;
  defaultTrialDays: number;
  maintenanceMode: boolean;
  allowNewSignups: boolean;
  enforceVerifiedReviews: boolean;
  requireActiveSubscriptionForQr: boolean;
  billingGstPercentage?: number;
  defaultGracePeriodDays?: number;
  paymentMode?: 'test' | 'live';
}

export interface PlatformOverviewSummary {
  totalRestaurants: number;
  activeRestaurants: number;
  trialRestaurants: number;
  graceRestaurants: number;
  suspendedRestaurants: number;
  cancelledSubscriptions: number;
  expiredSubscriptions: number;
  activeSubscriptionsCount: number;
  expiringTrialsCount: number;
  newRegistrationsLast7Days: number;
  newRegistrationsLast30Days: number;
  totalUsers: number;
  activeStaffCount: number;
  totalTables: number;
  totalOrders: number;
  restaurantSalesGmvInr: number;
  subscriptionRevenueInr: number;
  mrrInr: number;
  renewalsCount: number;
  failedPaymentsCount: number;
  pendingPaymentsCount: number;
  refundedPaymentsCount: number;
  openSupportTicketsCount: number;
  totalWebhookEventsCount: number;
  verifiedWebhookEventsCount: number;
  dbServerTime?: string;
  verifiedOwnerEmail?: string;
}

export interface PlatformOverviewRestaurant {
  id: string;
  name: string;
  slug: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  country: string;
  cuisine: string;
  status: RestaurantStatus;
  platformSuspended: boolean;
  createdAt: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
  ownerOutletsCount: number;
  staffCount: number;
  tableCount: number;
  menuItemCount: number;
  orderCount: number;
  completedOrderCount: number;
  salesGmvInr: number;
  storageMb: number;
  subscriptionRevenueInr: number;
  paidInvoicesCount: number;
  failedInvoicesCount: number;
  subscription: {
    id?: string;
    planSlug: SubscriptionPlanId;
    planName: string;
    status: SubscriptionStatus | string;
    billingCycle: BillingCycle;
    currentPeriodStart?: string;
    currentPeriodEnd?: string;
    trialEnd?: string;
    cancelAtPeriodEnd: boolean;
    autoRenew: boolean;
    suspensionReason?: string;
  };
}

export interface PlatformOverviewWebhookEvent {
  id: string;
  provider: string;
  eventId: string;
  eventType: string;
  signatureVerified: boolean;
  processedAt: string;
  orderId: string;
  paymentId: string;
}

export interface PlatformAdminAuditLog {
  id: string;
  adminUserId?: string | null;
  adminEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  restaurantId?: string | null;
  summary: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface PlatformAnnouncement {
  id: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical' | 'maintenance';
  targetAudience: 'all_restaurants' | 'owners_only' | 'trial_restaurants';
  isActive: boolean;
  startsAt: string;
  endsAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformOverviewSnapshot {
  summary: PlatformOverviewSummary;
  restaurants: PlatformOverviewRestaurant[];
  invoices: SubscriptionInvoice[];
  webhookEvents: PlatformOverviewWebhookEvent[];
  subscriptionEvents: Array<{
    id: string;
    restaurantId: string;
    restaurantName: string;
    eventType: string;
    fromStatus?: string;
    toStatus?: string;
    fromPlanSlug?: string;
    toPlanSlug?: string;
    createdAt: string;
  }>;
  activityLogs: ActivityLogRecord[];
  auditLogs: PlatformAdminAuditLog[];
  announcements: PlatformAnnouncement[];
}

export type RestaurantStatus = 'open' | 'paused' | 'closed';
export type DateRangeKey = 'today' | 'yesterday' | '7d' | '30d' | 'month';
export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP';

/**
 * Canonical order status shared across Customer Menu, Restaurant Dashboard, KDS, and Waiter Display.
 */
export type OrderStatus =
  | 'new'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'completed'
  | 'cancelled';

export type OrderType = 'Dine-In' | 'QR Order' | 'Takeaway';
export type PaymentMethod = 'UPI' | 'Card' | 'Cash' | 'Online';
export type PaymentStatus = 'Paid' | 'Pending' | 'Refunded';

export type TableZone = 'Main Dining' | 'Outdoor' | 'Private Dining' | 'Bar';
export type TableStatus =
  | 'available'
  | 'occupied'
  | 'ordering'
  | 'preparing'
  | 'food-ready'
  | 'serving'
  | 'served'
  | 'bill-requested'
  | 'cleaning'
  | 'reserved';

export type StaffRole =
  | 'Platform Admin'
  | 'Owner'
  | 'Manager'
  | 'Waiter'
  | 'Kitchen Staff'
  | 'Chef'
  | 'Cashier'
  | 'Receptionist';

export type CoreRbacRole = 'Owner' | 'Manager' | 'Waiter' | 'Kitchen Staff';

export type LoyaltyTier = 'Bronze' | 'Silver' | 'Gold' | 'Platinum';
export type InventoryCategory =
  | 'Vegetables'
  | 'Dairy'
  | 'Meat'
  | 'Grains'
  | 'Spices'
  | 'Beverages'
  | 'Packaging';

export type DietaryType = 'veg' | 'non-veg' | 'egg';
export type DietaryFilter = 'all' | 'veg' | 'vegan' | 'non-veg' | 'bestseller';
export type SpiceLevel = 'none' | 'mild' | 'medium' | 'hot' | 'extra-hot';
export type ServiceIconType = 'bell' | 'droplets' | 'receipt' | 'utensils' | 'sparkles';

export interface OpeningHour {
  day: string;
  open: string;
  close: string;
  isClosed?: boolean;
}

export interface ServiceRequestOption {
  id: string;
  label: string;
  description: string;
  icon: ServiceIconType;
}

export interface NotificationPreferences {
  newOrders: boolean;
  readyOrders: boolean;
  serviceCalls: boolean;
  billRequests: boolean;
  lowStock: boolean;
}

export interface RestaurantProfile {
  id: string;
  slug: string;
  aliases?: string[];
  name: string;
  monogram: string;
  logoUrl?: string;
  tagline: string;
  description: string;
  heroHeadline: string;
  heroSubtext: string;
  coverImage: string;
  location: string;
  address: string;
  phone: string;
  email: string;
  gstin: string;
  cuisine: string;
  cuisineTags: string[];
  managerName: string;
  status: RestaurantStatus;
  openingHours: string;
  schedule: OpeningHour[];
  estimatedPrepTime: string;
  rating: number;
  reviewCount: number;
  foodPolicies: string[];
  allergenNotice: string;
  currency?: CurrencyCode;
  gstRate: number;
  serviceChargeRate: number;
  avgPrepTargetMins: number;
  qrBaseUrl: string;
  revenueMultiplier: number;
  defaultTableNumber: string;
  autoAcceptOrders?: boolean;
  allowTableServiceCalls?: boolean;
  onboardingCompleted?: boolean;
  platformSuspended?: boolean;
  createdAt?: string;
  notificationPreferences?: NotificationPreferences;
  serviceRequestOptions: ServiceRequestOption[];
  kpiSnapshot: {
    revenue: number;
    revenueDelta: number;
    orders: number;
    ordersDelta: number;
    aov: number;
    aovDelta: number;
    prepMins: number;
    prepDelta: number;
    satisfaction: number;
    satisfactionDelta: number;
  };
}

export interface MenuCategory {
  id: string;
  restaurantId: string;
  name: string;
  description: string;
  visible: boolean;
  displayOrder: number;
  badge?: string;
}

export interface CustomizationOption {
  id: string;
  name: string;
  priceDelta: number;
  isAvailable: boolean;
  isDefault?: boolean;
  dietary?: DietaryType;
}

export interface CustomizationGroup {
  id: string;
  name: string;
  description?: string;
  required: boolean;
  selectionType: 'single' | 'multiple';
  minSelection: number;
  maxSelection: number;
  options: CustomizationOption[];
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  categoryId: string;
  name: string;
  description: string;
  fullDescription?: string;
  image: string;
  price: number;
  dietary: DietaryType;
  isVegan?: boolean;
  available: boolean;
  bestseller: boolean;
  featured: boolean;
  seasonal?: boolean;
  rating?: number;
  spiceLevel?: SpiceLevel;
  calories?: number;
  prepTimeMins: number;
  displayOrder: number;
  popularity: number;
  ordersThisWeek: number;
  tags: string[];
  ingredients: string[];
  allergens: string[];
  customizations: CustomizationGroup[];
  availabilitySchedule?: {
    enabled: boolean;
    days: string[];
    startTime: string;
    endTime: string;
  };
  promo?: {
    label: string;
    originalPrice?: number;
  };
}

export interface SelectedCustomization {
  groupId: string;
  groupName: string;
  optionId: string;
  optionName: string;
  priceDelta: number;
}

export interface OrderLineItem {
  id: string;
  menuItemId: string;
  name: string;
  qty: number;
  basePrice: number;
  unitPrice: number;
  dietary?: DietaryType;
  image?: string;
  customizations: string[];
  selectedCustomizations?: SelectedCustomization[];
  specialNote?: string;
  kitchenDone?: boolean;
}

export interface ScanzaOrder {
  id: string;
  orderNumber: string;
  restaurantId: string;
  restaurantSlug: string;
  customerName: string;
  customerPhone: string;
  tableNumber: string;
  orderType: OrderType;
  items: OrderLineItem[];
  subtotal: number;
  tax: number;
  taxPercentage: number;
  serviceCharge: number;
  discount: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  createdAt: string;
  createdAtIso: string;
  estimatedReadyTime: string;
  elapsedMins: number;
  priority: 'normal' | 'rush';
  waiterName: string;
  notes?: string;
  pickedUpAt?: string;
  pickedUpBy?: string;
  servedAt?: string;
  qrSessionId?: string;
}

export interface CartItem {
  cartKey: string;
  menuItemId: string;
  name: string;
  image: string;
  dietary: DietaryType;
  basePrice: number;
  unitPrice: number;
  quantity: number;
  selectedCustomizations: SelectedCustomization[];
  specialInstructions?: string;
}

export type ServiceRequestStatus = 'pending' | 'accepted' | 'in_progress' | 'completed';

export interface ServiceRequestHistoryEntry {
  status: ServiceRequestStatus;
  timestamp: string;
  actor: string;
}

export interface ServiceRequestRecord {
  id: string;
  restaurantId: string;
  typeId: string;
  label: string;
  tableNumber: string;
  note?: string;
  createdAt: string;
  status: ServiceRequestStatus;
  assignedWaiterId?: string;
  assignedWaiterName?: string;
  acceptedAt?: string;
  completedAt?: string;
  history: ServiceRequestHistoryEntry[];
}

export interface DiningTable {
  id: string;
  restaurantId: string;
  number: string;
  zone: TableZone;
  seats: number;
  status: TableStatus;
  assignedWaiterId: string;
  guestCount: number;
  occupiedMins: number;
  lastActivityAt?: string;
  currentAmount: number;
  activeOrderId?: string;
  customerRequest?: string;
  isActive?: boolean;
  qrActive: boolean;
  qrCreatedAt: string;
  qrToken?: string;
  qrTokenVersion?: number;
}

export interface ReservationRecord {
  id: string;
  restaurantId: string;
  guestName: string;
  phone: string;
  partySize: number;
  timeSlot: string;
  dateLabel: string;
  zone: TableZone;
  tableNumber: string;
  status: 'Confirmed' | 'Seated' | 'Completed' | 'Cancelled';
  notes?: string;
}

export type StaffAvailability = 'Available' | 'Busy' | 'On Break' | 'Unavailable';

export interface StaffMember {
  id: string;
  restaurantId: string;
  employeeId: string;
  name: string;
  role: StaffRole;
  status: 'On Duty' | 'Break' | 'Off Duty';
  isActive: boolean;
  availability: StaffAvailability;
  shift: string;
  phone: string;
  email: string;
  zone: TableZone | 'Kitchen' | 'Front Desk';
  joinedDate: string;
  attendancePct: number;
  performanceScore: number;
  avgResponseMins?: number;
  activeRequests?: number;
  completedTasksCount?: number;
}

export interface ShiftRecord {
  id: string;
  restaurantId: string;
  staffId: string;
  staffName: string;
  role: StaffRole;
  dateLabel: string;
  startTime: string;
  endTime: string;
  zone: TableZone | 'Kitchen' | 'Front Desk';
  status: 'Scheduled' | 'Active' | 'Completed' | 'Missed';
  notes?: string;
}

export interface StaffInvitation {
  id: string;
  restaurantId: string;
  name: string;
  email: string;
  phone: string;
  role: StaffRole;
  zone: TableZone | 'Kitchen' | 'Front Desk';
  status: 'Pending' | 'Accepted' | 'Revoked';
  invitedAt: string;
}

export interface CustomerRecord {
  id: string;
  restaurantId: string;
  name: string;
  phone: string;
  email: string;
  totalOrders: number;
  totalSpent: number;
  lastVisit: string;
  favoriteItems: string[];
  loyaltyPoints: number;
  tier: LoyaltyTier;
  status: 'VIP' | 'Regular' | 'New' | 'At Risk';
  notes: string;
}

export interface ReviewRecord {
  id: string;
  restaurantId: string;
  orderId?: string;
  customerName: string;
  orderNumber: string;
  date: string;
  overall: number;
  food: number;
  service: number;
  ambience: number;
  comment: string;
  reply?: string;
  resolved: boolean;
  flagged: boolean;
  verifiedPurchase?: boolean;
  moderationStatus?: 'published' | 'flagged' | 'hidden';
  reportReason?: string;
}

export interface InventoryItem {
  id: string;
  restaurantId: string;
  name: string;
  category: InventoryCategory;
  quantity: number;
  unit: string;
  unitCost: number;
  supplierName: string;
  minStock: number;
  maxStock: number;
  expiryDate: string;
  lastUpdated: string;
}

export interface SupplierRecord {
  id: string;
  restaurantId: string;
  name: string;
  company: string;
  phone: string;
  email: string;
  products: string[];
  lastOrderDate: string;
  lastOrderAmount: number;
  paymentStatus: 'Settled' | 'Due Soon' | 'Overdue';
}

export interface TransactionRecord {
  id: string;
  restaurantId: string;
  reference: string;
  orderNumber: string;
  customerName: string;
  tableNumber: string;
  amount: number;
  tax: number;
  discount: number;
  method: PaymentMethod;
  status: PaymentStatus;
  timestamp: string;
}

export interface CampaignRecord {
  id: string;
  restaurantId: string;
  name: string;
  code: string;
  type: 'Percentage' | 'Fixed Amount' | 'Happy Hour' | 'Category Offer';
  valueLabel: string;
  status: 'Active' | 'Scheduled' | 'Paused';
  reach: number;
  ordersGenerated: number;
  revenueGenerated: number;
  redemptionRate: number;
  validUntil: string;
}

export interface NotificationItem {
  id: string;
  restaurantId: string;
  category: 'Orders' | 'Kitchen' | 'Tables' | 'Payments' | 'Inventory' | 'Staff' | 'System';
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  severity: 'info' | 'warning' | 'urgent' | 'success';
  targetNav?: NavSectionId;
  targetRoute?: string;
}

export interface ActivityLogRecord {
  id: string;
  restaurantId: string;
  user: string;
  action: string;
  module: string;
  timestamp: string;
  details: string;
}

export interface IntegrationRecord {
  id: string;
  restaurantId: string;
  name: string;
  category: 'Payments' | 'Delivery' | 'POS' | 'Accounting' | 'Messaging';
  description: string;
  connected: boolean;
  lastSync: string;
}

export interface RevenuePoint {
  label: string;
  revenue: number;
  orders: number;
  previous: number;
}

export interface ForecastPoint {
  day: string;
  actual?: number;
  forecast: number;
  low: number;
  high: number;
  expectedOrders: number;
}

export interface PendingStaffInvitation {
  id: string;
  restaurantId: string;
  restaurantName: string;
  restaurantSlug: string;
  email: string;
  fullName: string;
  role: StaffRole;
  zone: string;
  shift: string;
  invitedByName: string;
  expiresAt: string;
  createdAt: string;
}

export interface PurchaseOrderRecord {
  id: string;
  restaurantId: string;
  poNumber: string;
  supplierId?: string;
  supplierName: string;
  status: 'draft' | 'ordered' | 'received' | 'cancelled';
  totalCost: number;
  expectedDate?: string;
  receivedAt?: string;
  notes: string;
  createdAt: string;
}

export interface RestaurantAnalyticsData {
  summary: {
    totalOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    grossRevenue: number;
    paidRevenue: number;
    avgOrderValue: number;
  };
  series: Array<{
    day_date: string;
    label: string;
    revenue: number;
    orders: number;
  }>;
  topDishes: Array<{
    name: string;
    quantity: number;
    revenue: number;
  }>;
}

export interface PlatformAnalyticsData {
  kpis: {
    totalRestaurants: number;
    suspendedRestaurants: number;
    activeSubscriptions: number;
    paidMrrInr: number;
    windowOrders: number;
    windowGmv: number;
    settledSubscriptionRevenueInr: number;
    openTickets: number;
    flaggedReviews: number;
  };
  planBreakdown: Array<{
    slug: SubscriptionPlanId;
    name: string;
    total_tenants: number;
    active_tenants: number;
    trial_tenants: number;
  }>;
}

export interface ScanzaAuthSession {
  signedIn: boolean;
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
  issuedAt: number;
  expiresAt: number;
  isDemoSession: boolean;
}
