// ============================================================================
// SCANZA Restaurant OS — Shared Types & Utility Functions
// Strict TypeScript (verbatimModuleSyntax-safe)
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
  | 'settings';

export type RestaurantStatus = 'open' | 'paused' | 'closed';
export type DateRangeKey = 'today' | 'yesterday' | '7d' | '30d' | 'month';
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
  | 'serving'
  | 'bill-requested'
  | 'cleaning'
  | 'reserved';
export type StaffRole =
  | 'Owner'
  | 'Manager'
  | 'Chef'
  | 'Kitchen Staff'
  | 'Waiter'
  | 'Cashier'
  | 'Receptionist';
export type LoyaltyTier = 'Bronze' | 'Silver' | 'Gold' | 'Platinum';
export type InventoryCategory =
  | 'Vegetables'
  | 'Dairy'
  | 'Meat'
  | 'Grains'
  | 'Spices'
  | 'Beverages'
  | 'Packaging';

export interface RestaurantProfile {
  id: string;
  slug: string;
  name: string;
  monogram: string;
  location: string;
  address: string;
  phone: string;
  email: string;
  gstin: string;
  cuisine: string;
  managerName: string;
  status: RestaurantStatus;
  openingHours: string;
  gstRate: number;
  serviceChargeRate: number;
  avgPrepTargetMins: number;
  qrBaseUrl: string;
  accentColor: string;
  revenueMultiplier: number;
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

export interface OrderLineItem {
  id: string;
  menuItemId: string;
  name: string;
  qty: number;
  unitPrice: number;
  customizations: string[];
  specialNote?: string;
  kitchenDone?: boolean;
}

export interface DashboardOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  tableNumber: string;
  orderType: OrderType;
  items: OrderLineItem[];
  subtotal: number;
  tax: number;
  discount: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  createdAt: string;
  elapsedMins: number;
  priority: 'normal' | 'rush';
  waiterName: string;
  notes?: string;
}

export interface MenuCategoryRecord {
  id: string;
  name: string;
  description: string;
  visible: boolean;
  displayOrder: number;
}

export interface MenuCustomizationGroup {
  name: string;
  required: boolean;
  multiple: boolean;
  options: { label: string; priceDelta: number }[];
}

export interface DashboardMenuItem {
  id: string;
  name: string;
  categoryId: string;
  description: string;
  price: number;
  isVeg: boolean;
  available: boolean;
  bestseller: boolean;
  featured: boolean;
  seasonal?: boolean;
  prepTimeMins: number;
  popularity: number;
  ordersThisWeek: number;
  tags: string[];
  ingredients: string[];
  allergens: string[];
  customizations: MenuCustomizationGroup[];
}

export interface DiningTable {
  id: string;
  number: string;
  zone: TableZone;
  seats: number;
  status: TableStatus;
  assignedWaiterId: string;
  guestCount: number;
  occupiedMins: number;
  currentAmount: number;
  activeOrderId?: string;
  customerRequest?: string;
  qrActive: boolean;
  qrCreatedAt: string;
}

export interface ReservationRecord {
  id: string;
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

export interface StaffMember {
  id: string;
  employeeId: string;
  name: string;
  role: StaffRole;
  status: 'On Duty' | 'Break' | 'Off Duty';
  shift: string;
  phone: string;
  email: string;
  zone: TableZone | 'Kitchen' | 'Front Desk';
  joinedDate: string;
  attendancePct: number;
  performanceScore: number;
  avgResponseMins?: number;
  activeRequests?: number;
}

export interface CustomerRecord {
  id: string;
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
}

export interface InventoryItem {
  id: string;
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
  category: 'Orders' | 'Kitchen' | 'Tables' | 'Payments' | 'Inventory' | 'Staff' | 'System';
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  severity: 'info' | 'warning' | 'urgent' | 'success';
  targetNav?: NavSectionId;
}

export interface ActivityLogRecord {
  id: string;
  user: string;
  action: string;
  module: string;
  timestamp: string;
  details: string;
}

export interface IntegrationRecord {
  id: string;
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

// ============================================================================
// Formatting & Calculation Helpers
// ============================================================================

export function formatINR(amount: number, compact = false): string {
  if (compact && Math.abs(amount) >= 100000) {
    return `₹${(amount / 100000).toFixed(2)}L`;
  }
  if (compact && Math.abs(amount) >= 1000) {
    return `₹${(amount / 1000).toFixed(1)}k`;
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);
}

export function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

export function formatTimeAgo(mins: number): string {
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

export function getOrderStatusLabel(status: OrderStatus): string {
  const map: Record<OrderStatus, string> = {
    new: 'New',
    accepted: 'Accepted',
    preparing: 'Preparing',
    ready: 'Ready',
    served: 'Served',
    completed: 'Completed',
    cancelled: 'Cancelled',
  };
  return map[status];
}

export function getTableStatusLabel(status: TableStatus): string {
  const map: Record<TableStatus, string> = {
    available: 'Available',
    occupied: 'Occupied',
    ordering: 'Ordering',
    preparing: 'Preparing',
    serving: 'Serving',
    'bill-requested': 'Bill Requested',
    cleaning: 'Cleaning',
    reserved: 'Reserved',
  };
  return map[status];
}

export function getInventoryStatus(item: InventoryItem): 'out' | 'low' | 'healthy' {
  if (item.quantity <= 0) return 'out';
  if (item.quantity <= item.minStock) return 'low';
  return 'healthy';
}

export function isExpiringSoon(expiryDate: string): boolean {
  const exp = new Date(expiryDate).getTime();
  if (Number.isNaN(exp)) return false;
  const diffDays = (exp - Date.now()) / (1000 * 60 * 60 * 24);
  return diffDays <= 4;
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Generates a deterministic, scannable-style 21x21 QR SVG matrix string
 * for preview, SVG export, and PNG export without requiring extra npm packages.
 */
export function buildQrMatrix(payload: string): boolean[][] {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCore = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = isBorder || isCore;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;

      if (r === 6 || c === 6) {
        grid[r][c] = (r + c) % 2 === 0;
        continue;
      }
      hash = Math.imul(hash ^ (r * 31 + c * 17), 16777619);
      grid[r][c] = ((hash >>> 0) % 100) < 48;
    }
  }
  return grid;
}

export function buildQrSvgMarkup(
  url: string,
  restaurantName: string,
  tableLabel: string,
  accentColor = '#111310'
): string {
  const matrix = buildQrMatrix(url);
  const cell = 8;
  const pad = 20;
  const qrSize = matrix.length * cell;
  const width = qrSize + pad * 2;
  const height = width + 58;

  const rects: string[] = [];
  matrix.forEach((row, r) => {
    row.forEach((filled, c) => {
      if (filled) {
        rects.push(
          `<rect x="${pad + c * cell}" y="${pad + r * cell}" width="${cell}" height="${cell}" rx="1.5" fill="${accentColor}"/>`
        );
      }
    });
  });

  const safeName = restaurantName.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const safeTable = tableLabel.replace(/&/g, '&amp;').replace(/</g, '&lt;');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" rx="16" fill="#FFFFFF"/>
  ${rects.join('')}
  <text x="${width / 2}" y="${width + 20}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="700" fill="#111310">${safeName}</text>
  <text x="${width / 2}" y="${width + 40}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="11" font-weight="600" fill="#5A6156">SCANZA · ${safeTable}</text>
</svg>`;
}

export function downloadSvgFile(filename: string, svgMarkup: string): void {
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadQrPng(filename: string, svgMarkup: string): void {
  const img = new Image();
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = img.width * 2;
    canvas.height = img.height * 2;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(2, 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, img.width, img.height);
      ctx.drawImage(img, 0, 0);
      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
    URL.revokeObjectURL(url);
  };
  img.src = url;
}