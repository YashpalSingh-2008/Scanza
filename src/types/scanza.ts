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
  | 'plans'
  | 'analytics'
  | 'orders'
  | 'reviews'
  | 'support'
  | 'activity-logs'
  | 'settings';

export type SubscriptionPlanId = 'starter' | 'growth' | 'enterprise';
export type BillingCycle = 'monthly' | 'annual';
export type SubscriptionStatus = 'trial' | 'active' | 'past_due' | 'expired' | 'cancelled';

export interface SubscriptionPlanConfig {
  id: SubscriptionPlanId;
  name: string;
  tagline: string;
  monthlyPriceInr: number;
  annualPriceInr: number;
  maxTables: number | null;
  maxMenuItems: number | null;
  maxStaff: number | null;
  trialDays: number;
  highlighted?: boolean;
  active: boolean;
  features: string[];
}

export interface RestaurantSubscription {
  id: string;
  restaurantId: string;
  planId: SubscriptionPlanId;
  billingCycle: BillingCycle;
  status: SubscriptionStatus;
  trialEndsAt?: string;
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
  planId: SubscriptionPlanId;
  billingCycle: BillingCycle;
  amountInr: number;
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
