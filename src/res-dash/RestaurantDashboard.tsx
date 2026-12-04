import { useEffect, useMemo, useState } from 'react';
import type { FC, ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  Award,
  BarChart3,
  Bell,
  Boxes,
  Brain,
  Calendar,
  Check,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Command,
  Copy,
  CreditCard,
  Download,
  FileText,
  Flame,
  Gift,
  Grid,
  HelpCircle,
  IndianRupee,
  LayoutDashboard,
  Megaphone,
  Menu as MenuIcon,
  MessageSquare,
  Package,
  PauseCircle,
  PlayCircle,
  Plug,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  TrendingDown,
  TrendingUp,
  Truck,
  UserCheck,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import {
  FORECAST_DATA,
  INITIAL_ACTIVITY_LOGS,
  INITIAL_CAMPAIGNS,
  INITIAL_CATEGORIES,
  INITIAL_CUSTOMERS,
  INITIAL_INTEGRATIONS,
  INITIAL_INVENTORY,
  INITIAL_MENU_ITEMS,
  INITIAL_NOTIFICATIONS,
  INITIAL_ORDERS,
  INITIAL_RESERVATIONS,
  INITIAL_RESTAURANTS,
  INITIAL_REVIEWS,
  INITIAL_STAFF,
  INITIAL_SUPPLIERS,
  INITIAL_TABLES,
  INITIAL_TRANSACTIONS,
  REVENUE_SERIES_BY_RANGE,
} from './dashboardData';
import {
  buildQrSvgMarkup,
  downloadCSV,
  downloadQrPng,
  downloadSvgFile,
  formatINR,
  formatTimeAgo,
  getInitials,
  getInventoryStatus,
  getOrderStatusLabel,
  getTableStatusLabel,
  getTimeGreeting,
  isExpiringSoon,
} from './dashboardUtils';
import type {
  ActivityLogRecord,
  CampaignRecord,
  CustomerRecord,
  DashboardMenuItem,
  DashboardOrder,
  DateRangeKey,
  DiningTable,
  ForecastPoint,
  IntegrationRecord,
  InventoryCategory,
  InventoryItem,
  MenuCategoryRecord,
  NavSectionId,
  NotificationItem,
  OrderStatus,
  OrderType,
  PaymentMethod,
  ReservationRecord,
  RestaurantProfile,
  RestaurantStatus,
  RevenuePoint,
  ReviewRecord,
  StaffMember,
  StaffRole,
  SupplierRecord,
  TableStatus,
  TableZone,
  TransactionRecord,
} from './dashboardUtils';
import './RestaurantDashboard.css';

// ============================================================================
// Navigation Structure
// ============================================================================

interface NavGroup {
  label: string;
  items: { id: NavSectionId; label: string; icon: ReactNode }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'OVERVIEW',
    items: [
      { id: 'command-center', label: 'Command Center', icon: <LayoutDashboard size={17} /> },
      { id: 'live-operations', label: 'Live Operations', icon: <Activity size={17} /> },
      { id: 'analytics', label: 'Reports & Analytics', icon: <BarChart3 size={17} /> },
    ],
  },
  {
    label: 'OPERATIONS',
    items: [
      { id: 'orders', label: 'Orders', icon: <ClipboardList size={17} /> },
      { id: 'kitchen', label: 'Kitchen Display', icon: <ChefHat size={17} /> },
      { id: 'tables', label: 'Tables & Floor Plan', icon: <Grid size={17} /> },
      { id: 'reservations', label: 'Reservations', icon: <Calendar size={17} /> },
      { id: 'waiters', label: 'Waiter Management', icon: <UserCheck size={17} /> },
      { id: 'staff', label: 'Staff Management', icon: <Users size={17} /> },
    ],
  },
  {
    label: 'RESTAURANT',
    items: [
      { id: 'menu', label: 'Menu Management', icon: <Utensils size={17} /> },
      { id: 'qr', label: 'QR Management', icon: <QrCode size={17} /> },
      { id: 'customers', label: 'Customers CRM', icon: <Users size={17} /> },
      { id: 'reviews', label: 'Reviews & Feedback', icon: <MessageSquare size={17} /> },
    ],
  },
  {
    label: 'BUSINESS',
    items: [
      { id: 'payments', label: 'Revenue & Payments', icon: <CreditCard size={17} /> },
      { id: 'billing', label: 'Billing & Invoices', icon: <Receipt size={17} /> },
      { id: 'inventory', label: 'Inventory', icon: <Boxes size={17} /> },
      { id: 'suppliers', label: 'Suppliers', icon: <Truck size={17} /> },
      { id: 'marketing', label: 'Marketing & Promos', icon: <Megaphone size={17} /> },
      { id: 'loyalty', label: 'Loyalty Program', icon: <Award size={17} /> },
    ],
  },
  {
    label: 'INTELLIGENCE',
    items: [
      { id: 'scanza-ai', label: 'SCANZA AI', icon: <Sparkles size={17} /> },
      { id: 'forecasting', label: 'Forecasting', icon: <Brain size={17} /> },
    ],
  },
  {
    label: 'ADMINISTRATION',
    items: [
      { id: 'integrations', label: 'Integrations', icon: <Plug size={17} /> },
      { id: 'activity-logs', label: 'Activity Logs', icon: <FileText size={17} /> },
      { id: 'settings', label: 'Settings', icon: <Settings size={17} /> },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) =>
  g.items.map((item) => ({ ...item, group: g.label }))
);

type ModalKind =
  | null
  | 'add-order'
  | 'add-menu-item'
  | 'add-category'
  | 'add-table'
  | 'add-staff'
  | 'add-reservation'
  | 'add-customer'
  | 'add-inventory'
  | 'add-supplier'
  | 'add-campaign'
  | 'add-restaurant'
  | 'help';

interface ConfirmState {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
}

// ============================================================================
// Reusable Charts (Zero external chart dependency required)
// ============================================================================

const MiniSparkline: FC<{ values: number[]; positive?: boolean }> = ({
  values,
  positive = true,
}) => {
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = Math.max(max - min, 1);
  const pts = values
    .map((v, i) => {
      const x = (i / Math.max(values.length - 1, 1)) * 72;
      const y = 22 - ((v - min) / range) * 18;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg width="74" height="26" viewBox="0 0 74 26" aria-hidden="true">
      <polyline
        fill="none"
        stroke={positive ? '#16a34a' : '#dc2626'}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
};

const RevenueSvgChart: FC<{ data: RevenuePoint[]; multiplier: number }> = ({
  data,
  multiplier,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const scaled = data.map((d) => ({
    ...d,
    revenue: Math.round(d.revenue * multiplier),
    previous: Math.round(d.previous * multiplier),
  }));
  const maxVal = Math.max(...scaled.map((d) => Math.max(d.revenue, d.previous)), 1000) * 1.12;
  const w = 640;
  const h = 230;
  const padL = 52;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const coords = scaled.map((d, i) => {
    const x = padL + (i / Math.max(scaled.length - 1, 1)) * plotW;
    const y = padT + plotH - (d.revenue / maxVal) * plotH;
    const prevY = padT + plotH - (d.previous / maxVal) * plotH;
    return { ...d, x, y, prevY };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');
  const prevPath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.prevY}`).join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1]?.x ?? padL} ${padT + plotH} L ${padL} ${padT + plotH} Z`;

  const active = hoveredIdx !== null ? coords[hoveredIdx] : null;

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        <defs>
          <linearGradient id="scanzaRevGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#84cc16" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#84cc16" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
          const y = padT + plotH * (1 - tick);
          return (
            <g key={tick}>
              <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#ECEFE8" strokeDasharray="3 3" />
              <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#858B80">
                {formatINR(Math.round(maxVal * tick), true)}
              </text>
            </g>
          );
        })}
        <path d={areaPath} fill="url(#scanzaRevGrad)" />
        <path d={prevPath} fill="none" stroke="#CBD2C5" strokeWidth="1.8" strokeDasharray="4 4" />
        <path d={linePath} fill="none" stroke="#111310" strokeWidth="2.4" strokeLinecap="round" />
        {coords.map((c, i) => (
          <g
            key={c.label}
            onMouseEnter={() => setHoveredIdx(i)}
            onMouseLeave={() => setHoveredIdx(null)}
            style={{ cursor: 'pointer' }}
          >
            <circle
              cx={c.x}
              cy={c.y}
              r={hoveredIdx === i ? 5.5 : 3.5}
              fill={hoveredIdx === i ? '#C6FF6B' : '#111310'}
              stroke="#111310"
              strokeWidth="1.5"
            />
            <rect x={c.x - 18} y={padT} width={36} height={plotH} fill="transparent" />
            <text x={c.x} y={h - 8} textAnchor="middle" fontSize="10" fill="#858B80">
              {c.label}
            </text>
          </g>
        ))}
      </svg>
      {active && (
        <div
          style={{
            position: 'absolute',
            top: 8,
            right: 12,
            background: '#111310',
            color: '#fff',
            padding: '8px 12px',
            borderRadius: 8,
            fontSize: 12,
            pointerEvents: 'none',
            boxShadow: '0 8px 20px rgba(0,0,0,0.18)',
          }}
        >
          <div style={{ color: '#C6FF6B', fontWeight: 700 }}>{active.label}</div>
          <div>Revenue: {formatINR(active.revenue)}</div>
          <div style={{ color: '#AEB4A8' }}>
            Prev: {formatINR(active.previous)} · {active.orders} orders
          </div>
        </div>
      )}
    </div>
  );
};

const ForecastSvgChart: FC<{ data: ForecastPoint[] }> = ({ data }) => {
  const maxVal = Math.max(...data.map((d) => d.high), 10000) * 1.08;
  const w = 640;
  const h = 220;
  const padL = 54;
  const padR = 18;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const pts = data.map((d, i) => ({
    ...d,
    x: padL + (i / Math.max(data.length - 1, 1)) * plotW,
    yForecast: padT + plotH - (d.forecast / maxVal) * plotH,
    yHigh: padT + plotH - (d.high / maxVal) * plotH,
    yLow: padT + plotH - (d.low / maxVal) * plotH,
    yActual: d.actual !== undefined ? padT + plotH - (d.actual / maxVal) * plotH : null,
  }));

  const bandPath = [
    ...pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.yHigh}`),
    ...[...pts].reverse().map((p) => `L ${p.x} ${p.yLow}`),
    'Z',
  ].join(' ');
  const forecastPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.yForecast}`).join(' ');
  const actualPts = pts.filter((p) => p.yActual !== null);
  const actualPath = actualPts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.yActual}`)
    .join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      {[0, 0.5, 1].map((t) => {
        const y = padT + plotH * (1 - t);
        return (
          <g key={t}>
            <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#ECEFE8" strokeDasharray="3 3" />
            <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#858B80">
              {formatINR(Math.round(maxVal * t), true)}
            </text>
          </g>
        );
      })}
      <path d={bandPath} fill="rgba(198,255,107,0.28)" />
      <path d={forecastPath} fill="none" stroke="#4D7C0F" strokeWidth="2.2" strokeDasharray="5 4" />
      {actualPath && <path d={actualPath} fill="none" stroke="#111310" strokeWidth="2.6" />}
      {pts.map((p) => (
        <g key={p.day}>
          <circle cx={p.x} cy={p.yForecast} r="3.5" fill="#4D7C0F" />
          {p.yActual !== null && <circle cx={p.x} cy={p.yActual} r="4.5" fill="#111310" />}
          <text x={p.x} y={h - 8} textAnchor="middle" fontSize="10" fill="#858B80">
            {p.day}
          </text>
        </g>
      ))}
    </svg>
  );
};

// ============================================================================
// Main SCANZA Restaurant Operating System Component
// ============================================================================

export const RestaurantDashboard: FC = () => {
  // Multi-restaurant state
  const [restaurants, setRestaurants] = useState<RestaurantProfile[]>(INITIAL_RESTAURANTS);
  const [activeRestaurantId, setActiveRestaurantId] = useState<string>(INITIAL_RESTAURANTS[0].id);
  const activeRestaurant = useMemo(
    () => restaurants.find((r) => r.id === activeRestaurantId) || restaurants[0],
    [restaurants, activeRestaurantId]
  );

  // Navigation & shell state
  const [activeNav, setActiveNav] = useState<NavSectionId>('command-center');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [dateRange, setDateRange] = useState<DateRangeKey>('today');
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<ModalKind>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmState | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Domain state (backend-ready client store)
  const [orders, setOrders] = useState<DashboardOrder[]>(INITIAL_ORDERS);
  const [categories, setCategories] = useState<MenuCategoryRecord[]>(INITIAL_CATEGORIES);
  const [menuItems, setMenuItems] = useState<DashboardMenuItem[]>(INITIAL_MENU_ITEMS);
  const [tables, setTables] = useState<DiningTable[]>(INITIAL_TABLES);
  const [reservations, setReservations] = useState<ReservationRecord[]>(INITIAL_RESERVATIONS);
  const [staff, setStaff] = useState<StaffMember[]>(INITIAL_STAFF);
  const [customers, setCustomers] = useState<CustomerRecord[]>(INITIAL_CUSTOMERS);
  const [reviews, setReviews] = useState<ReviewRecord[]>(INITIAL_REVIEWS);
  const [inventory, setInventory] = useState<InventoryItem[]>(INITIAL_INVENTORY);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>(INITIAL_SUPPLIERS);
  const [transactions, setTransactions] = useState<TransactionRecord[]>(INITIAL_TRANSACTIONS);
  const [campaigns, setCampaigns] = useState<CampaignRecord[]>(INITIAL_CAMPAIGNS);
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [activityLogs, setActivityLogs] = useState<ActivityLogRecord[]>(INITIAL_ACTIVITY_LOGS);
  const [integrations, setIntegrations] = useState<IntegrationRecord[]>(INITIAL_INTEGRATIONS);

  // Module-specific interactive states
  const [orderTab, setOrderTab] = useState<'all' | OrderStatus>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderTypeFilter, setOrderTypeFilter] = useState<'all' | OrderType>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const [tableZoneFilter, setTableZoneFilter] = useState<'All' | TableZone>('All');
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);

  const [menuCategoryFilter, setMenuCategoryFilter] = useState<string>('all');
  const [menuSearch, setMenuSearch] = useState('');
  const [menuVegOnly, setMenuVegOnly] = useState(false);

  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);

  const [reviewFilter, setReviewFilter] = useState<'all' | 'positive' | 'negative' | 'unresolved'>('all');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const [inventoryCategoryFilter, setInventoryCategoryFilter] = useState<'All' | InventoryCategory>('All');
  const [inventorySearch, setInventorySearch] = useState('');

  const [txSearch, setTxSearch] = useState('');
  const [txMethodFilter, setTxMethodFilter] = useState<'All' | PaymentMethod>('All');

  const [billingOrderId, setBillingOrderId] = useState<string>(INITIAL_ORDERS[0].id);
  const [billDiscountPct, setBillDiscountPct] = useState<number>(0);
  const [billSplitWays, setBillSplitWays] = useState<number>(1);

  const [qrBaseUrl, setQrBaseUrl] = useState<string>(activeRestaurant.qrBaseUrl);
  const [qrSelectedTableId, setQrSelectedTableId] = useState<string>(INITIAL_TABLES[0].id);

  const [loyaltyPtsPer100, setLoyaltyPtsPer100] = useState<number>(5);
  const [loyaltyRedeemThreshold, setLoyaltyRedeemThreshold] = useState<number>(250);

  const [aiPrompt, setAiPrompt] = useState('');
  const [aiHistory, setAiHistory] = useState<{ q: string; a: string }[]>([
    {
      q: 'Why did prep times spike at 8 PM?',
      a: 'Tandoor station received 11 tikka & kulcha tickets between 7:55 PM and 8:15 PM while Chef Gurmeet was handling 2 rush tables (T-03 and B-02). Pre-batching marinated skewers by 7:30 PM typically cuts peak wait time by 4 minutes (Demo Insight).',
    },
  ]);

  const [analyticsTab, setAnalyticsTab] = useState<'revenue' | 'menu' | 'tables' | 'staff'>('revenue');
  const [settingsTab, setSettingsTab] = useState<
    'general' | 'operations' | 'menu' | 'payments' | 'team' | 'notifications' | 'appearance' | 'integrations' | 'security'
  >('general');
  const [logModuleFilter, setLogModuleFilter] = useState('All');
  const [liveAutoSim, setLiveAutoSim] = useState(false);

  // Form drafts for modals
  const [newOrderForm, setNewOrderForm] = useState({ customerName: '', tableNumber: 'T-02', menuItemId: 'm7', qty: 1, orderType: 'Dine-In' as OrderType });
  const [newMenuForm, setNewMenuForm] = useState({ name: '', categoryId: 'cat_mains', price: 380, prepTimeMins: 15, isVeg: true, description: '' });
  const [newCategoryForm, setNewCategoryForm] = useState({ name: '', description: '' });
  const [newTableForm, setNewTableForm] = useState({ number: 'T-11', zone: 'Main Dining' as TableZone, seats: 4 });
  const [newStaffForm, setNewStaffForm] = useState({ name: '', role: 'Waiter' as StaffRole, shift: '12:00 PM – 10:00 PM', phone: '', zone: 'Main Dining' as TableZone | 'Kitchen' | 'Front Desk' });
  const [newResForm, setNewResForm] = useState({ guestName: '', phone: '', partySize: 4, timeSlot: '08:30 PM', zone: 'Main Dining' as TableZone, tableNumber: 'T-02', notes: '' });
  const [newCustForm, setNewCustForm] = useState({ name: '', phone: '', email: '', notes: '' });
  const [newInvForm, setNewInvForm] = useState({ name: '', category: 'Vegetables' as InventoryCategory, quantity: 10, unit: 'kg', unitCost: 120, minStock: 5, supplierName: 'Punjab Mandi Direct', expiryDate: '2026-12-10' });
  const [newSupForm, setNewSupForm] = useState({ name: '', company: '', phone: '', email: '', products: '' });
  const [newCmpForm, setNewCmpForm] = useState({ name: '', code: '', type: 'Percentage' as CampaignRecord['type'], valueLabel: '15% OFF', validUntil: '31 Dec 2026' });
  const [newRestForm, setNewRestForm] = useState({ name: '', location: '', cuisine: '', managerName: '' });

  // Helpers for toast & audit log
  const notify = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  const logActivity = (action: string, module: string, details: string) => {
    const entry: ActivityLogRecord = {
      id: `act_${Date.now()}`,
      user: activeRestaurant.managerName,
      action,
      module,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      details,
    };
    setActivityLogs((prev) => [entry, ...prev]);
  };

  // Keyboard shortcut: Ctrl+K / Cmd+K for Command Palette, Escape to close
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((open) => !open);
      } else if (e.key === 'Escape') {
        setCommandOpen(false);
        setActiveModal(null);
        setConfirmDialog(null);
        setSelectedOrderId(null);
        setSelectedTableId(null);
        setSelectedCustomerId(null);
        setSelectedStaffId(null);
        setNotifOpen(false);
        setSwitcherOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Optional live operations simulation ticker
  useEffect(() => {
    if (!liveAutoSim) return;
    const timer = window.setInterval(() => {
      setOrders((prev) =>
        prev.map((o) =>
          o.status === 'preparing' || o.status === 'new'
            ? { ...o, elapsedMins: o.elapsedMins + 1 }
            : o
        )
      );
    }, 8000);
    return () => window.clearInterval(timer);
  }, [liveAutoSim]);

  // Derived metrics
  const unreadNotifications = notifications.filter((n) => !n.read).length;
  const activeOrdersCount = orders.filter((o) =>
    ['new', 'accepted', 'preparing', 'ready'].includes(o.status)
  ).length;
  const occupiedTablesCount = tables.filter((t) =>
    ['occupied', 'ordering', 'preparing', 'serving', 'bill-requested'].includes(t.status)
  ).length;
  const lowStockCount = inventory.filter((i) => getInventoryStatus(i) !== 'healthy').length;
  const unresolvedReviewsCount = reviews.filter((r) => !r.resolved).length;
  const waiters = useMemo(() => staff.filter((s) => s.role === 'Waiter'), [staff]);

  const currentNavMeta = ALL_NAV_ITEMS.find((i) => i.id === activeNav) || ALL_NAV_ITEMS[0];

  // Order status mutation
  const updateOrderStatus = (orderId: string, nextStatus: OrderStatus) => {
    const target = orders.find((o) => o.id === orderId);
    if (!target) return;
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: nextStatus,
              paymentStatus: nextStatus === 'completed' ? 'Paid' : nextStatus === 'cancelled' ? 'Refunded' : o.paymentStatus,
            }
          : o
      )
    );
    logActivity(
      `Order ${getOrderStatusLabel(nextStatus)}`,
      'Orders',
      `${target.orderNumber} (${target.tableNumber}) moved to ${getOrderStatusLabel(nextStatus)}.`
    );
    notify(`${target.orderNumber} marked as ${getOrderStatusLabel(nextStatus)}`);
  };

  const toggleKdsItem = (orderId: string, lineId: string) => {
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              items: o.items.map((it) =>
                it.id === lineId ? { ...it, kitchenDone: !it.kitchenDone } : it
              ),
            }
          : o
      )
    );
  };

  const updateRestaurantStatus = (status: RestaurantStatus) => {
    setRestaurants((prev) =>
      prev.map((r) => (r.id === activeRestaurant.id ? { ...r, status } : r))
    );
    logActivity('Restaurant Status Updated', 'Operations', `${activeRestaurant.name} set to ${status.toUpperCase()}.`);
    notify(`Restaurant status set to ${status}`);
  };

  const simulateLiveEvent = () => {
    const sampleEvents = [
      { title: 'New QR Order · Table T-02', msg: '2x Garlic Butter Naan & Paneer Butter Masala received.', cat: 'Orders' as const },
      { title: 'Water Refill Request · T-07', msg: 'Outdoor table T-07 requested chilled water.', cat: 'Tables' as const },
      { title: 'Kitchen Ready · B-02', msg: 'Bhatti Murgh Tikka plated and ready at pass.', cat: 'Kitchen' as const },
    ];
    const picked = sampleEvents[Math.floor(Math.random() * sampleEvents.length)];
    const notif: NotificationItem = {
      id: `n_${Date.now()}`,
      category: picked.cat,
      title: picked.title,
      message: picked.msg,
      timestamp: 'Just now',
      read: false,
      severity: 'info',
      targetNav: 'live-operations',
    };
    setNotifications((prev) => [notif, ...prev]);
    logActivity(picked.title, 'Live Operations', picked.msg);
    notify(`Live event: ${picked.title}`);
  };

  // Filtered Orders
  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderTab !== 'all' && o.status !== orderTab) return false;
      if (orderTypeFilter !== 'all' && o.orderType !== orderTypeFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.tableNumber.toLowerCase().includes(q)
      );
    });
  }, [orders, orderTab, orderTypeFilter, orderSearch]);

  // Global Command Palette Search Results
  const commandResults = useMemo(() => {
    const q = commandQuery.trim().toLowerCase();
    const navMatches = ALL_NAV_ITEMS.filter(
      (n) => !q || n.label.toLowerCase().includes(q) || n.group.toLowerCase().includes(q)
    ).slice(0, 6);
    const orderMatches = q
      ? orders
          .filter(
            (o) =>
              o.orderNumber.toLowerCase().includes(q) ||
              o.customerName.toLowerCase().includes(q) ||
              o.tableNumber.toLowerCase().includes(q)
          )
          .slice(0, 4)
      : [];
    const menuMatches = q
      ? menuItems.filter((m) => m.name.toLowerCase().includes(q)).slice(0, 4)
      : [];
    const custMatches = q
      ? customers.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 3)
      : [];
    return { navMatches, orderMatches, menuMatches, custMatches };
  }, [commandQuery, orders, menuItems, customers]);

  const selectedOrder = orders.find((o) => o.id === selectedOrderId) || null;
  const selectedTable = tables.find((t) => t.id === selectedTableId) || null;
  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId) || null;
  const selectedStaff = staff.find((s) => s.id === selectedStaffId) || null;

  // ==========================================================================
  // Render Helpers for Each Module
  // ==========================================================================

  const renderStatusBadge = (status: OrderStatus) => {
    const tone =
      status === 'new'
        ? 'lime'
        : status === 'preparing' || status === 'accepted'
        ? 'amber'
        : status === 'ready'
        ? 'blue'
        : status === 'completed' || status === 'served'
        ? 'green'
        : 'red';
    return <span className={`os-badge ${tone}`}>{getOrderStatusLabel(status)}</span>;
  };

  const renderCommandCenter = () => {
    const kpi = activeRestaurant.kpiSnapshot;
    const revSeries = REVENUE_SERIES_BY_RANGE[dateRange];

    return (
      <div>
        <div className="os-welcome-bar">
          <div>
            <h2 className="os-welcome-title">
              {getTimeGreeting()}, {activeRestaurant.managerName}
            </h2>
            <p className="os-welcome-sub">
              Here&apos;s what&apos;s happening at <strong>{activeRestaurant.name}</strong> ({activeRestaurant.location}) today.
            </p>
          </div>
          <div className="os-toolbar-group">
            <div className="os-tabs" role="group" aria-label="Restaurant operational status">
              {(['open', 'paused', 'closed'] as RestaurantStatus[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`os-tab ${activeRestaurant.status === st ? 'active' : ''}`}
                  onClick={() => updateRestaurantStatus(st)}
                >
                  <span className={`os-pulse-dot ${st === 'open' ? '' : st}`} />
                  {st === 'open' ? 'Open' : st === 'paused' ? 'Paused' : 'Closed'}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="os-btn os-btn-primary"
              onClick={() => setActiveModal('add-order')}
            >
              <Plus size={15} /> New Order
            </button>
          </div>
        </div>

        {/* 6 KPI Cards */}
        <div className="os-kpi-grid">
          <div className="os-kpi-card" title="Gross dining + QR + takeaway revenue for the active period">
            <div className="os-kpi-top">
              <span>Today&apos;s Revenue</span>
              <IndianRupee size={15} />
            </div>
            <div className="os-kpi-val">{formatINR(kpi.revenue)}</div>
            <div className="os-kpi-foot">
              <span className="os-trend up">
                <TrendingUp size={12} /> +{kpi.revenueDelta}%
              </span>
              <MiniSparkline values={[28, 32, 30, 36, 39, 43]} positive />
            </div>
          </div>

          <div className="os-kpi-card" title="Total orders across QR, Dine-In, and Takeaway">
            <div className="os-kpi-top">
              <span>Today&apos;s Orders</span>
              <ClipboardList size={15} />
            </div>
            <div className="os-kpi-val">{kpi.orders}</div>
            <div className="os-kpi-foot">
              <span className="os-trend up">
                <TrendingUp size={12} /> +{kpi.ordersDelta}%
              </span>
              <MiniSparkline values={[120, 145, 138, 162, 174, 186]} positive />
            </div>
          </div>

          <div className="os-kpi-card" title="Average order subtotal before GST">
            <div className="os-kpi-top">
              <span>Avg Order Value</span>
              <Receipt size={15} />
            </div>
            <div className="os-kpi-val">{formatINR(kpi.aov)}</div>
            <div className="os-kpi-foot">
              <span className="os-trend up">
                <TrendingUp size={12} /> +{kpi.aovDelta}%
              </span>
              <MiniSparkline values={[410, 425, 432, 440, 452, 460]} positive />
            </div>
          </div>

          <div className="os-kpi-card" title="Currently occupied tables vs total dining tables">
            <div className="os-kpi-top">
              <span>Active Tables</span>
              <Grid size={15} />
            </div>
            <div className="os-kpi-val">
              {occupiedTablesCount} / {tables.length}
            </div>
            <div className="os-kpi-foot">
              <span className="os-badge neutral">
                {Math.round((occupiedTablesCount / Math.max(tables.length, 1)) * 100)}% occupancy
              </span>
            </div>
          </div>

          <div className="os-kpi-card" title="Average kitchen ticket completion time">
            <div className="os-kpi-top">
              <span>Avg Prep Time</span>
              <Clock size={15} />
            </div>
            <div className="os-kpi-val">{kpi.prepMins} min</div>
            <div className="os-kpi-foot">
              <span className={`os-trend ${kpi.prepDelta <= 0 ? 'up' : 'down'}`}>
                {kpi.prepDelta <= 0 ? <TrendingDown size={12} /> : <TrendingUp size={12} />}
                {Math.abs(kpi.prepDelta)}%
              </span>
              <MiniSparkline values={[19, 18, 17, 17, 16, 16]} positive={kpi.prepDelta <= 0} />
            </div>
          </div>

          <div className="os-kpi-card" title="Verified guest rating from QR feedback">
            <div className="os-kpi-top">
              <span>Satisfaction</span>
              <Star size={15} />
            </div>
            <div className="os-kpi-val">{kpi.satisfaction} / 5</div>
            <div className="os-kpi-foot">
              <span className="os-trend up">
                <TrendingUp size={12} /> +{kpi.satisfactionDelta}%
              </span>
              <MiniSparkline values={[4.5, 4.6, 4.7, 4.7, 4.8, 4.8]} positive />
            </div>
          </div>
        </div>

        {/* Main Row: Revenue Chart + Live Activity & AI Pulse */}
        <div className="os-grid-main">
          <div className="os-card">
            <div className="os-card-head">
              <div>
                <h3 className="os-card-title">Revenue Trend & Comparison</h3>
                <p className="os-card-sub">
                  Solid line: current period · Dashed line: previous period (hover points for detail)
                </p>
              </div>
              <div className="os-tabs">
                {(
                  [
                    { id: 'today', label: 'Today' },
                    { id: 'yesterday', label: 'Yesterday' },
                    { id: '7d', label: '7D' },
                    { id: '30d', label: '30D' },
                    { id: 'month', label: 'Month' },
                  ] as { id: DateRangeKey; label: string }[]
                ).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className={`os-tab ${dateRange === r.id ? 'active' : ''}`}
                    onClick={() => setDateRange(r.id)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
            <RevenueSvgChart data={revSeries} multiplier={activeRestaurant.revenueMultiplier} />
            <div className="os-grid-3" style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--os-border)' }}>
              {[
                { label: 'QR Table Orders', pct: 64, val: formatINR(Math.round(kpi.revenue * 0.64)) },
                { label: 'Waiter Dine-In', pct: 24, val: formatINR(Math.round(kpi.revenue * 0.24)) },
                { label: 'Takeaway / Direct', pct: 12, val: formatINR(Math.round(kpi.revenue * 0.12)) },
              ].map((m) => (
                <div key={m.label}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                    <span style={{ color: 'var(--os-muted)' }}>{m.label}</span>
                    <strong>{m.val}</strong>
                  </div>
                  <div className="os-bar-track">
                    <div className="os-bar-fill lime" style={{ width: `${m.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="os-card os-card-dark">
              <div className="os-card-head" style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Sparkles size={16} color="#C6FF6B" />
                  <h3 className="os-card-title" style={{ color: '#fff' }}>SCANZA AI Pulse</h3>
                </div>
                <span className="os-badge lime" style={{ background: 'rgba(198,255,107,0.16)' }}>Demo</span>
              </div>
              <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12.5, color: '#D4DBD0', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <li>Paneer Butter Masala sales rose <strong>+24%</strong> this week.</li>
                <li><strong>{lowStockCount} inventory items</strong> need restocking before Friday rush.</li>
                <li>Pair <strong>Patiala Mango Lassi</strong> with Biryani combos to lift AOV by ~₹75.</li>
              </ul>
              <button
                type="button"
                className="os-btn os-btn-accent os-btn-sm"
                style={{ marginTop: 12, width: '100%' }}
                onClick={() => setActiveNav('scanza-ai')}
              >
                Open Intelligence Center <ChevronRight size={14} />
              </button>
            </div>

            <div className="os-card" style={{ flex: 1 }}>
              <div className="os-card-head">
                <h3 className="os-card-title">Live Floor Feed</h3>
                <button
                  type="button"
                  className="os-btn os-btn-sm"
                  onClick={() => setActiveNav('live-operations')}
                >
                  Open Live Ops
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {activityLogs.slice(0, 4).map((act) => (
                  <div key={act.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12.5, paddingBottom: 8, borderBottom: '1px solid var(--os-border)' }}>
                    <div>
                      <strong>{act.action}</strong>
                      <div style={{ color: 'var(--os-muted)' }}>{act.details}</div>
                    </div>
                    <span style={{ color: 'var(--os-muted)', whiteSpace: 'nowrap', fontSize: 11 }}>{act.timestamp}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Row: Payment Breakdown + Active Orders Snapshot */}
        <div className="os-grid-2">
          <div className="os-card">
            <div className="os-card-head">
              <div>
                <h3 className="os-card-title">Revenue by Category & Payment</h3>
                <p className="os-card-sub">Live distribution for {activeRestaurant.name}</p>
              </div>
              <button type="button" className="os-btn os-btn-sm" onClick={() => setActiveNav('analytics')}>
                Full Report
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
              {[
                { label: 'Main Course (Paneer, Dal, Butter Chicken)', pct: 46, amt: Math.round(kpi.revenue * 0.46) },
                { label: 'Starters & Tandoor', pct: 24, amt: Math.round(kpi.revenue * 0.24) },
                { label: 'Biryani & Breads', pct: 18, amt: Math.round(kpi.revenue * 0.18) },
                { label: 'Beverages & Desserts', pct: 12, amt: Math.round(kpi.revenue * 0.12) },
              ].map((row) => (
                <div key={row.label}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 4 }}>
                    <span>{row.label}</span>
                    <strong>{formatINR(row.amt)} ({row.pct}%)</strong>
                  </div>
                  <div className="os-bar-track">
                    <div className="os-bar-fill" style={{ width: `${row.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="os-card">
            <div className="os-card-head">
              <div>
                <h3 className="os-card-title">Active Kitchen & Floor Queue</h3>
                <p className="os-card-sub">{activeOrdersCount} live tickets requiring attention</p>
              </div>
              <button type="button" className="os-btn os-btn-sm" onClick={() => setActiveNav('orders')}>
                View All Orders
              </button>
            </div>
            <div className="os-table-wrap">
              <table className="os-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Table</th>
                    <th>Amount</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.slice(0, 5).map((o) => (
                    <tr key={o.id} onClick={() => setSelectedOrderId(o.id)} style={{ cursor: 'pointer' }}>
                      <td>
                        <strong>{o.orderNumber}</strong>
                        <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>{o.customerName}</div>
                      </td>
                      <td>{o.tableNumber}</td>
                      <td><strong>{formatINR(o.total)}</strong></td>
                      <td>{renderStatusBadge(o.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderLiveOperations = () => {
    const incoming = orders.filter((o) => o.status === 'new' || o.status === 'accepted');
    const preparing = orders.filter((o) => o.status === 'preparing');
    const ready = orders.filter((o) => o.status === 'ready');
    const reqTables = tables.filter((t) => Boolean(t.customerRequest) || t.status === 'bill-requested');

    return (
      <div>
        <div className="os-toolbar">
          <div className="os-toolbar-group">
            <span className="os-live-pill">
              <span className="os-pulse-dot" /> Live Telemetry Active
            </span>
            <button type="button" className="os-btn" onClick={simulateLiveEvent}>
              <RefreshCw size={14} /> Simulate Live Event
            </button>
            <button
              type="button"
              className={`os-btn ${liveAutoSim ? 'os-btn-primary' : ''}`}
              onClick={() => setLiveAutoSim((v) => !v)}
            >
              {liveAutoSim ? <PauseCircle size={14} /> : <PlayCircle size={14} />}
              {liveAutoSim ? 'Auto-Tick On' : 'Auto-Tick Off'}
            </button>
          </div>
          <button type="button" className="os-btn os-btn-primary" onClick={() => setActiveNav('kitchen')}>
            <ChefHat size={15} /> Open Kitchen Screen
          </button>
        </div>

        <div className="os-grid-3" style={{ marginBottom: 16 }}>
          <div className="os-card">
            <div className="os-card-head">
              <h3 className="os-card-title">Incoming ({incoming.length})</h3>
              <span className="os-badge lime">Action Needed</span>
            </div>
            {incoming.map((o) => (
              <div key={o.id} style={{ padding: 10, borderRadius: 8, background: 'var(--os-bg)', marginBottom: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong>{o.orderNumber} · {o.tableNumber}</strong>
                  <span style={{ fontSize: 11, color: 'var(--os-muted)' }}>{formatTimeAgo(o.elapsedMins)}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--os-muted)', margin: '4px 0 8px' }}>
                  {o.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}
                </div>
                <div className="os-toolbar-group">
                  <button type="button" className="os-btn os-btn-sm os-btn-primary" onClick={() => updateOrderStatus(o.id, 'preparing')}>
                    Start Preparing
                  </button>
                  <button type="button" className="os-btn os-btn-sm" onClick={() => setSelectedOrderId(o.id)}>
                    Inspect
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="os-card">
            <div className="os-card-head">
              <h3 className="os-card-title">In Kitchen ({preparing.length})</h3>
              <span className="os-badge amber">Cooking</span>
            </div>
            {preparing.map((o) => (
              <div key={o.id} style={{ padding: 10, borderRadius: 8, background: 'var(--os-bg)', marginBottom: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong>{o.orderNumber} · {o.tableNumber}</strong>
                  <span className={`os-badge ${o.elapsedMins > 18 ? 'red' : 'amber'}`}>{o.elapsedMins}m</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--os-muted)', margin: '4px 0 8px' }}>
                  {o.items.length} items · Waiter: {o.waiterName}
                </div>
                <button type="button" className="os-btn os-btn-sm os-btn-accent" onClick={() => updateOrderStatus(o.id, 'ready')}>
                  Mark Ready
                </button>
              </div>
            ))}
          </div>

          <div className="os-card">
            <div className="os-card-head">
              <h3 className="os-card-title">Ready & Table Alerts ({ready.length + reqTables.length})</h3>
              <span className="os-badge blue">Floor Dispatch</span>
            </div>
            {ready.map((o) => (
              <div key={o.id} style={{ padding: 10, borderRadius: 8, background: '#eff6ff', marginBottom: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong>{o.orderNumber} · {o.tableNumber}</strong>
                  <span className="os-badge blue">Ready</span>
                </div>
                <button type="button" className="os-btn os-btn-sm" style={{ marginTop: 8 }} onClick={() => updateOrderStatus(o.id, 'served')}>
                  Mark Served
                </button>
              </div>
            ))}
            {reqTables.map((t) => (
              <div key={t.id} style={{ padding: 10, borderRadius: 8, background: '#fff7ed', marginBottom: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong>Table {t.number} ({t.zone})</strong>
                  <span className="os-badge red">{getTableStatusLabel(t.status)}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--os-text-soft)', marginTop: 4 }}>
                  {t.customerRequest || 'Guest requested assistance'}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="os-grid-2">
          <div className="os-card">
            <div className="os-card-head">
              <h3 className="os-card-title">Waiter & Kitchen Workload</h3>
              <span className="os-badge neutral">Real-Time Load</span>
            </div>
            {waiters.map((w) => {
              const assignedCount = tables.filter((t) => t.assignedWaiterId === w.id && t.status !== 'available').length;
              const loadPct = Math.min(100, assignedCount * 24 + (w.activeRequests || 0) * 12);
              return (
                <div key={w.id} style={{ marginBottom: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                    <span><strong>{w.name}</strong> ({w.zone})</span>
                    <span>{assignedCount} active tables · {w.avgResponseMins || 2.2}m avg</span>
                  </div>
                  <div className="os-bar-track">
                    <div className={`os-bar-fill ${loadPct > 75 ? 'red' : loadPct > 50 ? 'amber' : 'lime'}`} style={{ width: `${loadPct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="os-card">
            <div className="os-card-head">
              <h3 className="os-card-title">Live Operations Feed</h3>
              <span className="os-badge neutral">{activityLogs.length} events</span>
            </div>
            <div style={{ maxHeight: 260, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
              {activityLogs.slice(0, 10).map((log) => (
                <div key={log.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12.5, paddingBottom: 8, borderBottom: '1px solid var(--os-border)' }}>
                  <div>
                    <span className="os-badge neutral" style={{ marginRight: 6 }}>{log.module}</span>
                    <strong>{log.action}</strong>
                    <div style={{ color: 'var(--os-muted)', marginTop: 2 }}>{log.details}</div>
                  </div>
                  <span style={{ color: 'var(--os-muted)', fontSize: 11, whiteSpace: 'nowrap' }}>{log.timestamp}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderOrders = () => (
    <div>
      <div className="os-toolbar">
        <div className="os-tabs">
          {(['all', 'new', 'accepted', 'preparing', 'ready', 'served', 'completed', 'cancelled'] as ('all' | OrderStatus)[]).map(
            (tab) => (
              <button
                key={tab}
                type="button"
                className={`os-tab ${orderTab === tab ? 'active' : ''}`}
                onClick={() => setOrderTab(tab)}
              >
                {tab === 'all' ? 'All Orders' : getOrderStatusLabel(tab)}
                <span style={{ opacity: 0.65 }}>
                  ({tab === 'all' ? orders.length : orders.filter((o) => o.status === tab).length})
                </span>
              </button>
            )
          )}
        </div>
        <div className="os-toolbar-group">
          <button
            type="button"
            className="os-btn"
            onClick={() => {
              downloadCSV(
                `scanza-orders-${activeRestaurant.slug}.csv`,
                ['Order', 'Customer', 'Table', 'Type', 'Total', 'Payment', 'Status', 'Time'],
                filteredOrders.map((o) => [o.orderNumber, o.customerName, o.tableNumber, o.orderType, o.total, o.paymentMethod, o.status, o.createdAt])
              );
              notify('Exported orders CSV');
            }}
          >
            <Download size={14} /> Export CSV
          </button>
          <button type="button" className="os-btn os-btn-primary" onClick={() => setActiveModal('add-order')}>
            <Plus size={14} /> Create Order
          </button>
        </div>
      </div>

      <div className="os-card">
        <div className="os-toolbar" style={{ marginBottom: 12 }}>
          <div className="os-toolbar-group">
            <input
              className="os-input"
              placeholder="Search order ID, guest, table..."
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              style={{ width: 250 }}
            />
            <select
              className="os-select"
              value={orderTypeFilter}
              onChange={(e) => setOrderTypeFilter(e.target.value as 'all' | OrderType)}
            >
              <option value="all">All Order Types</option>
              <option value="QR Order">QR Order</option>
              <option value="Dine-In">Dine-In</option>
              <option value="Takeaway">Takeaway</option>
            </select>
          </div>
          <span style={{ fontSize: 12, color: 'var(--os-muted)' }}>
            Showing {filteredOrders.length} of {orders.length} orders
          </span>
        </div>

        <div className="os-table-wrap">
          <table className="os-table">
            <thead>
              <tr>
                <th>Order ID</th>
                <th>Customer</th>
                <th>Table</th>
                <th>Items</th>
                <th>Type</th>
                <th>Time</th>
                <th>Total</th>
                <th>Payment</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.map((o) => (
                <tr key={o.id}>
                  <td>
                    <button
                      type="button"
                      style={{ border: 'none', background: 'transparent', fontWeight: 700, padding: 0 }}
                      onClick={() => setSelectedOrderId(o.id)}
                    >
                      {o.orderNumber}
                    </button>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{o.customerName}</div>
                    <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>{o.customerPhone}</div>
                  </td>
                  <td><span className="os-badge neutral">{o.tableNumber}</span></td>
                  <td>{o.items.reduce((s, i) => s + i.qty, 0)} items</td>
                  <td>{o.orderType}</td>
                  <td>{o.createdAt}</td>
                  <td><strong>{formatINR(o.total)}</strong></td>
                  <td>
                    <span className={`os-badge ${o.paymentStatus === 'Paid' ? 'green' : o.paymentStatus === 'Refunded' ? 'red' : 'amber'}`}>
                      {o.paymentMethod} · {o.paymentStatus}
                    </span>
                  </td>
                  <td>{renderStatusBadge(o.status)}</td>
                  <td>
                    <div className="os-toolbar-group" style={{ flexWrap: 'nowrap' }}>
                      {o.status === 'new' && (
                        <button type="button" className="os-btn os-btn-sm os-btn-primary" onClick={() => updateOrderStatus(o.id, 'accepted')}>
                          Accept
                        </button>
                      )}
                      {o.status === 'accepted' && (
                        <button type="button" className="os-btn os-btn-sm os-btn-primary" onClick={() => updateOrderStatus(o.id, 'preparing')}>
                          Prepare
                        </button>
                      )}
                      {o.status === 'preparing' && (
                        <button type="button" className="os-btn os-btn-sm os-btn-accent" onClick={() => updateOrderStatus(o.id, 'ready')}>
                          Ready
                        </button>
                      )}
                      {o.status === 'ready' && (
                        <button type="button" className="os-btn os-btn-sm" onClick={() => updateOrderStatus(o.id, 'served')}>
                          Serve
                        </button>
                      )}
                      {o.status === 'served' && (
                        <button type="button" className="os-btn os-btn-sm" onClick={() => updateOrderStatus(o.id, 'completed')}>
                          Complete
                        </button>
                      )}
                      <button type="button" className="os-btn os-btn-sm" onClick={() => setSelectedOrderId(o.id)}>
                        Details
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  const renderKitchenDisplay = () => {
    const kdsNew = orders.filter((o) => o.status === 'new' || o.status === 'accepted');
    const kdsPrep = orders.filter((o) => o.status === 'preparing');
    const kdsReady = orders.filter((o) => o.status === 'ready');
    const delayedCount = [...kdsNew, ...kdsPrep].filter((o) => o.elapsedMins >= activeRestaurant.avgPrepTargetMins).length;

    const renderTicket = (o: DashboardOrder, actionLabel: string, nextStatus: OrderStatus) => {
      const delayed = o.elapsedMins >= activeRestaurant.avgPrepTargetMins;
      return (
        <div key={o.id} className={`os-kds-ticket ${delayed ? 'delayed' : ''}`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <div>
              <span style={{ fontSize: 17, fontWeight: 800, color: '#C6FF6B' }}>{o.tableNumber}</span>
              <span style={{ marginLeft: 8, fontSize: 12, color: '#AEB4A8' }}>{o.orderNumber}</span>
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              {o.priority === 'rush' && <span className="os-badge red"><Flame size={11} /> RUSH</span>}
              <span className={`os-badge ${delayed ? 'red' : 'neutral'}`} style={!delayed ? { background: '#262A23', color: '#fff' } : undefined}>
                <Clock size={11} /> {o.elapsedMins}m
              </span>
            </div>
          </div>

          {o.items.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`os-kds-item-row ${item.kitchenDone ? 'done' : ''}`}
              onClick={() => toggleKdsItem(o.id, item.id)}
            >
              <CheckCircle2 size={16} color={item.kitchenDone ? '#C6FF6B' : '#6B7266'} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>{item.qty} × {item.name}</strong>
                {item.customizations.length > 0 && (
                  <div style={{ fontSize: 12, color: '#C6FF6B' }}>{item.customizations.join(' · ')}</div>
                )}
                {item.specialNote && (
                  <div style={{ fontSize: 12, color: '#FBBF24' }}>Note: {item.specialNote}</div>
                )}
              </div>
            </button>
          ))}

          {o.notes && (
            <div style={{ marginTop: 8, padding: '6px 8px', borderRadius: 6, background: 'rgba(251,191,36,0.14)', color: '#FDE68A', fontSize: 12 }}>
              Alert: {o.notes}
            </div>
          )}

          <button
            type="button"
            className="os-btn os-btn-accent"
            style={{ width: '100%', marginTop: 12 }}
            onClick={() => updateOrderStatus(o.id, nextStatus)}
          >
            {actionLabel}
          </button>
        </div>
      );
    };

    return (
      <div className="os-kds-shell">
        <div className="os-toolbar" style={{ marginBottom: 0 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Kitchen Display System · Live Pass</h2>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: '#9CA397' }}>
              Tap individual dishes to mark plated · Target SLA: {activeRestaurant.avgPrepTargetMins} mins
            </p>
          </div>
          <div className="os-toolbar-group">
            <span className="os-badge lime">{kdsNew.length + kdsPrep.length} Pending Tickets</span>
            <span className={`os-badge ${delayedCount > 0 ? 'red' : 'green'}`}>{delayedCount} Delayed</span>
            <span className="os-badge neutral" style={{ background: '#262A23', color: '#fff' }}>Avg Prep: {activeRestaurant.kpiSnapshot.prepMins}m</span>
          </div>
        </div>

        <div className="os-kds-columns">
          <div className="os-kds-col">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 13 }}>
              <span>NEW / ACCEPTED</span>
              <span style={{ color: '#C6FF6B' }}>{kdsNew.length}</span>
            </div>
            {kdsNew.map((o) => renderTicket(o, 'Start Preparing', 'preparing'))}
          </div>

          <div className="os-kds-col">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 13 }}>
              <span>PREPARING</span>
              <span style={{ color: '#FBBF24' }}>{kdsPrep.length}</span>
            </div>
            {kdsPrep.map((o) => renderTicket(o, 'Mark Order Ready', 'ready'))}
          </div>

          <div className="os-kds-col">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 13 }}>
              <span>READY FOR PICKUP</span>
              <span style={{ color: '#60A5FA' }}>{kdsReady.length}</span>
            </div>
            {kdsReady.map((o) => renderTicket(o, 'Handed to Waiter (Served)', 'served'))}
          </div>
        </div>
      </div>
    );
  };

  const renderTables = () => {
    const zones: ('All' | TableZone)[] = ['All', 'Main Dining', 'Outdoor', 'Private Dining', 'Bar'];
    const visibleTables = tables.filter((t) => tableZoneFilter === 'All' || t.zone === tableZoneFilter);

    return (
      <div>
        <div className="os-toolbar">
          <div className="os-tabs">
            {zones.map((z) => (
              <button
                key={z}
                type="button"
                className={`os-tab ${tableZoneFilter === z ? 'active' : ''}`}
                onClick={() => setTableZoneFilter(z)}
              >
                {z}
              </button>
            ))}
          </div>
          <div className="os-toolbar-group">
            <span className="os-badge green">{tables.filter((t) => t.status === 'available').length} Available</span>
            <span className="os-badge red">{tables.filter((t) => t.status === 'bill-requested').length} Bill Req</span>
            <button type="button" className="os-btn os-btn-primary" onClick={() => setActiveModal('add-table')}>
              <Plus size={14} /> Add Table
            </button>
          </div>
        </div>

        <div className="os-floor-grid">
          {visibleTables.map((t) => {
            const waiter = staff.find((s) => s.id === t.assignedWaiterId);
            return (
              <button
                key={t.id}
                type="button"
                className={`os-table-tile status-${t.status}`}
                onClick={() => setSelectedTableId(t.id)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                  <strong style={{ fontSize: 17 }}>{t.number}</strong>
                  <span className={`os-badge ${t.status === 'available' ? 'green' : t.status === 'bill-requested' ? 'red' : t.status === 'preparing' ? 'amber' : 'blue'}`}>
                    {getTableStatusLabel(t.status)}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--os-muted)' }}>
                  {t.zone} · {t.seats} seats
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, width: '100%' }}>
                  <span>{t.guestCount > 0 ? `${t.guestCount} guests` : 'Empty'}</span>
                  <strong>{t.currentAmount > 0 ? formatINR(t.currentAmount) : '—'}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--os-muted)', width: '100%' }}>
                  <span>{waiter?.name || 'Unassigned'}</span>
                  <span>{t.occupiedMins > 0 ? `${t.occupiedMins}m` : ''}</span>
                </div>
                {t.customerRequest && (
                  <div style={{ fontSize: 11, fontWeight: 600, color: '#b45309', background: '#fef3c7', padding: '3px 7px', borderRadius: 6 }}>
                    {t.customerRequest}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const renderReservations = () => (
    <div className="os-card">
      <div className="os-card-head">
        <div>
          <h3 className="os-card-title">Table Reservations</h3>
          <p className="os-card-sub">Manage upcoming bookings, VIP notes, and instant seating</p>
        </div>
        <button type="button" className="os-btn os-btn-primary" onClick={() => setActiveModal('add-reservation')}>
          <Plus size={14} /> New Reservation
        </button>
      </div>
      <div className="os-table-wrap">
        <table className="os-table">
          <thead>
            <tr>
              <th>Guest</th>
              <th>Party</th>
              <th>Time</th>
              <th>Zone & Table</th>
              <th>Notes</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {reservations.map((r) => (
              <tr key={r.id}>
                <td>
                  <strong>{r.guestName}</strong>
                  <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>{r.phone}</div>
                </td>
                <td>{r.partySize} guests</td>
                <td>{r.dateLabel}, {r.timeSlot}</td>
                <td>{r.zone} · <strong>{r.tableNumber}</strong></td>
                <td style={{ color: 'var(--os-muted)', maxWidth: 220 }}>{r.notes || '—'}</td>
                <td>
                  <span className={`os-badge ${r.status === 'Seated' ? 'green' : r.status === 'Cancelled' ? 'red' : 'blue'}`}>
                    {r.status}
                  </span>
                </td>
                <td>
                  <div className="os-toolbar-group">
                    {r.status === 'Confirmed' && (
                      <button
                        type="button"
                        className="os-btn os-btn-sm os-btn-primary"
                        onClick={() => {
                          setReservations((prev) => prev.map((x) => (x.id === r.id ? { ...x, status: 'Seated' } : x)));
                          setTables((prev) => prev.map((t) => (t.number === r.tableNumber ? { ...t, status: 'occupied', guestCount: r.partySize } : t)));
                          notify(`Seated ${r.guestName} at ${r.tableNumber}`);
                        }}
                      >
                        Seat Now
                      </button>
                    )}
                    {r.status !== 'Cancelled' && (
                      <button
                        type="button"
                        className="os-btn os-btn-sm os-btn-danger"
                        onClick={() => {
                          setReservations((prev) => prev.map((x) => (x.id === r.id ? { ...x, status: 'Cancelled' } : x)));
                          notify(`Cancelled reservation for ${r.guestName}`);
                        }}
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderWaiters = () => (
    <div className="os-grid-2">
      {waiters.map((w) => {
        const assigned = tables.filter((t) => t.assignedWaiterId === w.id);
        const activeCount = assigned.filter((t) => t.status !== 'available').length;
        const loadPct = Math.min(100, Math.round((activeCount / Math.max(assigned.length, 1)) * 100));
        return (
          <div key={w.id} className="os-card">
            <div className="os-card-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div className="os-user-avatar">{getInitials(w.name)}</div>
                <div>
                  <h3 className="os-card-title">{w.name}</h3>
                  <p className="os-card-sub">{w.zone} · {w.shift}</p>
                </div>
              </div>
              <span className={`os-badge ${w.status === 'On Duty' ? 'green' : 'neutral'}`}>{w.status}</span>
            </div>
            <div className="os-grid-3" style={{ marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>Assigned Tables</div>
                <strong>{assigned.map((t) => t.number).join(', ') || 'None'}</strong>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>Avg Response</div>
                <strong>{w.avgResponseMins || 2.3} mins</strong>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>Performance</div>
                <strong>{w.performanceScore}/100</strong>
              </div>
            </div>
            <div style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                <span>Current Floor Load ({activeCount}/{assigned.length} occupied)</span>
                <strong>{loadPct}%</strong>
              </div>
              <div className="os-bar-track">
                <div className={`os-bar-fill ${loadPct > 75 ? 'red' : loadPct > 50 ? 'amber' : 'lime'}`} style={{ width: `${loadPct}%` }} />
              </div>
            </div>
            <div className="os-toolbar-group">
              <button type="button" className="os-btn os-btn-sm" onClick={() => setActiveNav('tables')}>
                Reassign Tables
              </button>
              <button type="button" className="os-btn os-btn-sm" onClick={() => setSelectedStaffId(w.id)}>
                View Profile
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );

  const renderStaff = () => (
    <div className="os-card">
      <div className="os-card-head">
        <div>
          <h3 className="os-card-title">Staff Directory & Shifts</h3>
          <p className="os-card-sub">{staff.filter((s) => s.status === 'On Duty').length} of {staff.length} team members currently on duty</p>
        </div>
        <button type="button" className="os-btn os-btn-primary" onClick={() => setActiveModal('add-staff')}>
          <Plus size={14} /> Add Staff Member
        </button>
      </div>
      <div className="os-table-wrap">
        <table className="os-table">
          <thead>
            <tr>
              <th>Employee</th>
              <th>Role</th>
              <th>Zone</th>
              <th>Shift</th>
              <th>Attendance</th>
              <th>Score</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {staff.map((s) => (
              <tr key={s.id}>
                <td>
                  <strong>{s.name}</strong>
                  <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>{s.employeeId} · {s.phone}</div>
                </td>
                <td><span className="os-badge neutral">{s.role}</span></td>
                <td>{s.zone}</td>
                <td>{s.shift}</td>
                <td>{s.attendancePct}%</td>
                <td><strong>{s.performanceScore}</strong>/100</td>
                <td>
                  <span className={`os-badge ${s.status === 'On Duty' ? 'green' : s.status === 'Break' ? 'amber' : 'neutral'}`}>
                    {s.status}
                  </span>
                </td>
                <td>
                  <div className="os-toolbar-group">
                    <button
                      type="button"
                      className="os-btn os-btn-sm"
                      onClick={() => {
                        const next = s.status === 'On Duty' ? 'Break' : s.status === 'Break' ? 'Off Duty' : 'On Duty';
                        setStaff((prev) => prev.map((x) => (x.id === s.id ? { ...x, status: next } : x)));
                        notify(`${s.name} marked ${next}`);
                      }}
                    >
                      Toggle Shift
                    </button>
                    <button type="button" className="os-btn os-btn-sm" onClick={() => setSelectedStaffId(s.id)}>
                      Profile
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderMenuManagement = () => {
    const filteredMenu = menuItems.filter((item) => {
      if (menuCategoryFilter !== 'all' && item.categoryId !== menuCategoryFilter) return false;
      if (menuVegOnly && !item.isVeg) return false;
      if (menuSearch.trim() && !item.name.toLowerCase().includes(menuSearch.trim().toLowerCase())) return false;
      return true;
    });

    return (
      <div>
        <div className="os-toolbar">
          <div className="os-tabs">
            <button type="button" className={`os-tab ${menuCategoryFilter === 'all' ? 'active' : ''}`} onClick={() => setMenuCategoryFilter('all')}>
              All ({menuItems.length})
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`os-tab ${menuCategoryFilter === c.id ? 'active' : ''}`}
                onClick={() => setMenuCategoryFilter(c.id)}
              >
                {c.name}
              </button>
            ))}
          </div>
          <div className="os-toolbar-group">
            <button type="button" className="os-btn" onClick={() => setActiveModal('add-category')}>
              <Plus size={14} /> Category
            </button>
            <button type="button" className="os-btn os-btn-primary" onClick={() => setActiveModal('add-menu-item')}>
              <Plus size={14} /> Add Menu Item
            </button>
          </div>
        </div>

        <div className="os-card">
          <div className="os-toolbar" style={{ marginBottom: 12 }}>
            <div className="os-toolbar-group">
              <input
                className="os-input"
                placeholder="Search dishes..."
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                style={{ width: 240 }}
              />
              <button
                type="button"
                className={`os-btn ${menuVegOnly ? 'os-btn-primary' : ''}`}
                onClick={() => setMenuVegOnly((v) => !v)}
              >
                <span className="os-veg-dot" /> Veg Only
              </button>
            </div>
            <span style={{ fontSize: 12, color: 'var(--os-muted)' }}>
              {filteredMenu.filter((i) => i.available).length} available · {filteredMenu.length} shown
            </span>
          </div>

          <div className="os-table-wrap">
            <table className="os-table">
              <thead>
                <tr>
                  <th>Dish</th>
                  <th>Category</th>
                  <th>Price</th>
                  <th>Prep</th>
                  <th>Customizations</th>
                  <th>Weekly Orders</th>
                  <th>Available</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredMenu.map((item) => {
                  const cat = categories.find((c) => c.id === item.categoryId);
                  return (
                    <tr key={item.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className={`os-veg-dot ${item.isVeg ? '' : 'non-veg'}`} />
                          <div>
                            <strong>{item.name}</strong>
                            <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>
                              {item.bestseller && <span className="os-badge lime" style={{ marginRight: 5 }}>Bestseller</span>}
                              {item.featured && <span className="os-badge blue" style={{ marginRight: 5 }}>Featured</span>}
                              {item.allergens.length > 0 ? `Allergens: ${item.allergens.join(', ')}` : 'No major allergens'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>{cat?.name || '—'}</td>
                      <td><strong>{formatINR(item.price)}</strong></td>
                      <td>{item.prepTimeMins}m</td>
                      <td>{item.customizations.length > 0 ? `${item.customizations.length} groups` : 'Standard'}</td>
                      <td>{item.ordersThisWeek}</td>
                      <td>
                        <button
                          type="button"
                          className={`os-switch ${item.available ? 'on' : ''}`}
                          aria-label={`Toggle availability for ${item.name}`}
                          onClick={() => {
                            setMenuItems((prev) => prev.map((m) => (m.id === item.id ? { ...m, available: !m.available } : m)));
                            logActivity('Toggled Availability', 'Menu', `${item.name} marked ${!item.available ? 'Available' : 'Unavailable'}.`);
                            notify(`${item.name} is now ${!item.available ? 'available' : 'unavailable'}`);
                          }}
                        />
                      </td>
                      <td>
                        <div className="os-toolbar-group" style={{ flexWrap: 'nowrap' }}>
                          <button
                            type="button"
                            className="os-btn os-btn-sm"
                            title="Duplicate dish"
                            onClick={() => {
                              const copy: DashboardMenuItem = {
                                ...item,
                                id: `m_${Date.now()}`,
                                name: `${item.name} (Copy)`,
                              };
                              setMenuItems((prev) => [copy, ...prev]);
                              notify(`Duplicated ${item.name}`);
                            }}
                          >
                            <Copy size={13} />
                          </button>
                          <button
                            type="button"
                            className="os-btn os-btn-sm os-btn-danger"
                            title="Delete dish"
                            onClick={() =>
                              setConfirmDialog({
                                title: `Delete ${item.name}?`,
                                description: 'This removes the dish from the demo menu state.',
                                confirmLabel: 'Delete Dish',
                                onConfirm: () => {
                                  setMenuItems((prev) => prev.filter((m) => m.id !== item.id));
                                  logActivity('Deleted Menu Item', 'Menu', `Removed ${item.name}.`);
                                  notify(`Removed ${item.name}`);
                                },
                              })
                            }
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  const renderQrManagement = () => {
    const selectedQrTable = tables.find((t) => t.id === qrSelectedTableId) || tables[0];
    const buildUrl = (tableNum: string) =>
      `${qrBaseUrl.replace(/\/$/, '')}/r/${activeRestaurant.slug}/t/${encodeURIComponent(tableNum)}`;
    const previewUrl = buildUrl(selectedQrTable.number);
    const previewSvg = buildQrSvgMarkup(previewUrl, activeRestaurant.name, `Table ${selectedQrTable.number}`);

    return (
      <div>
        <div className="os-card" style={{ marginBottom: 16 }}>
          <div className="os-grid-main" style={{ marginBottom: 0 }}>
            <div>
              <h3 className="os-card-title">Production QR Base Domain & Bulk Controls</h3>
              <p className="os-card-sub" style={{ marginBottom: 12 }}>
                Every table QR resolves to <code>/r/{activeRestaurant.slug}/t/&lt;table&gt;</code> using your configurable production domain.
              </p>
              <div className="os-toolbar-group" style={{ marginBottom: 12 }}>
                <input
                  className="os-input"
                  style={{ flex: 1, minWidth: 240 }}
                  value={qrBaseUrl}
                  onChange={(e) => setQrBaseUrl(e.target.value)}
                  placeholder="https://menu.scanza.app"
                />
                <button
                  type="button"
                  className="os-btn os-btn-primary"
                  onClick={() => {
                    setTables((prev) => prev.map((t) => ({ ...t, qrActive: true, qrCreatedAt: new Date().toISOString().slice(0, 10) })));
                    logActivity('Generated Bulk QR Codes', 'QR Management', `Regenerated active QR codes for all ${tables.length} tables.`);
                    notify(`Generated QR codes for all ${tables.length} tables`);
                  }}
                >
                  <QrCode size={14} /> Generate All ({tables.length})
                </button>
                <button
                  type="button"
                  className="os-btn"
                  onClick={() => {
                    window.print();
                    notify('Opened print dialog for QR sheet');
                  }}
                >
                  <Printer size={14} /> Print Sheet
                </button>
              </div>
              <div style={{ fontSize: 12, color: 'var(--os-muted)' }}>
                Selected preview URL: <strong>{previewUrl}</strong>
              </div>
            </div>

            <div className="os-qr-preview-box" style={{ flexDirection: 'column', gap: 10 }}>
              <div dangerouslySetInnerHTML={{ __html: previewSvg }} />
              <div className="os-toolbar-group">
                <button
                  type="button"
                  className="os-btn os-btn-sm os-btn-primary"
                  onClick={() => {
                    downloadQrPng(`${activeRestaurant.slug}-${selectedQrTable.number}.png`, previewSvg);
                    notify(`Downloaded PNG for ${selectedQrTable.number}`);
                  }}
                >
                  <Download size={13} /> PNG
                </button>
                <button
                  type="button"
                  className="os-btn os-btn-sm"
                  onClick={() => {
                    downloadSvgFile(`${activeRestaurant.slug}-${selectedQrTable.number}.svg`, previewSvg);
                    notify(`Downloaded SVG for ${selectedQrTable.number}`);
                  }}
                >
                  <Download size={13} /> SVG
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="os-qr-grid">
          {tables.map((t) => {
            const url = buildUrl(t.number);
            const svg = buildQrSvgMarkup(url, activeRestaurant.name, `Table ${t.number}`);
            return (
              <div key={t.id} className="os-qr-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>{t.number} · {t.zone}</strong>
                  <span className={`os-badge ${t.qrActive ? 'green' : 'red'}`}>{t.qrActive ? 'Active' : 'Disabled'}</span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--os-muted)', wordBreak: 'break-all' }}>{url}</div>
                <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>Created: {t.qrCreatedAt}</div>
                <div className="os-toolbar-group">
                  <button type="button" className="os-btn os-btn-sm" onClick={() => setQrSelectedTableId(t.id)}>
                    Preview
                  </button>
                  <button
                    type="button"
                    className="os-btn os-btn-sm"
                    onClick={() => {
                      downloadQrPng(`${activeRestaurant.slug}-${t.number}.png`, svg);
                      notify(`Downloaded ${t.number} QR PNG`);
                    }}
                  >
                    PNG
                  </button>
                  <button
                    type="button"
                    className="os-btn os-btn-sm"
                    onClick={() => {
                      setTables((prev) => prev.map((x) => (x.id === t.id ? { ...x, qrActive: !x.qrActive } : x)));
                      notify(`${t.number} QR ${!t.qrActive ? 'activated' : 'deactivated'}`);
                    }}
                  >
                    {t.qrActive ? 'Pause' : 'Activate'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderCustomers = () => {
    const list = customers.filter((c) => {
      const q = customerSearch.trim().toLowerCase();
      return !q || c.name.toLowerCase().includes(q) || c.phone.includes(q) || c.email.toLowerCase().includes(q);
    });
    return (
      <div className="os-card">
        <div className="os-card-head">
          <div>
            <h3 className="os-card-title">Customer CRM Directory</h3>
            <p className="os-card-sub">Guest lifetime value, loyalty tiers, and favourite dishes</p>
          </div>
          <div className="os-toolbar-group">
            <input
              className="os-input"
              placeholder="Search guests..."
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
            />
            <button type="button" className="os-btn os-btn-primary" onClick={() => setActiveModal('add-customer')}>
              <Plus size={14} /> Add Customer
            </button>
          </div>
        </div>
        <div className="os-table-wrap">
          <table className="os-table">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Orders</th>
                <th>Total Spent</th>
                <th>Avg Spend</th>
                <th>Loyalty</th>
                <th>Last Visit</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.name}</strong>
                    <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>{c.phone} · {c.email}</div>
                  </td>
                  <td>{c.totalOrders}</td>
                  <td><strong>{formatINR(c.totalSpent)}</strong></td>
                  <td>{formatINR(Math.round(c.totalSpent / Math.max(c.totalOrders, 1)))}</td>
                  <td><span className="os-badge lime">{c.tier}</span> {c.loyaltyPoints} pts</td>
                  <td>{c.lastVisit}</td>
                  <td>
                    <span className={`os-badge ${c.status === 'VIP' ? 'green' : c.status === 'At Risk' ? 'red' : 'neutral'}`}>
                      {c.status}
                    </span>
                  </td>
                  <td>
                    <button type="button" className="os-btn os-btn-sm" onClick={() => setSelectedCustomerId(c.id)}>
                      Profile
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderReviews = () => {
    const avg = (reviews.reduce((s, r) => s + r.overall, 0) / Math.max(reviews.length, 1)).toFixed(1);
    const filtered = reviews.filter((r) => {
      if (reviewFilter === 'positive') return r.overall >= 4;
      if (reviewFilter === 'negative') return r.overall <= 3;
      if (reviewFilter === 'unresolved') return !r.resolved;
      return true;
    });

    return (
      <div>
        <div className="os-grid-3" style={{ marginBottom: 16 }}>
          <div className="os-card">
            <div style={{ fontSize: 12, color: 'var(--os-muted)' }}>Average Guest Rating</div>
            <div style={{ fontSize: 32, fontWeight: 800, marginTop: 4 }}>{avg} / 5.0</div>
            <div style={{ fontSize: 12, color: 'var(--os-green)', fontWeight: 600 }}>Based on {reviews.length} recent QR reviews</div>
          </div>
          <div className="os-card">
            <div style={{ fontSize: 12, color: 'var(--os-muted)' }}>Category Averages</div>
            <div style={{ display: 'flex', gap: 14, marginTop: 10 }}>
              <div><strong>4.8</strong><div style={{ fontSize: 11, color: 'var(--os-muted)' }}>Food</div></div>
              <div><strong>4.4</strong><div style={{ fontSize: 11, color: 'var(--os-muted)' }}>Service</div></div>
              <div><strong>4.6</strong><div style={{ fontSize: 11, color: 'var(--os-muted)' }}>Ambience</div></div>
            </div>
          </div>
          <div className="os-card">
            <div style={{ fontSize: 12, color: 'var(--os-muted)' }}>Pending Follow-Ups</div>
            <div style={{ fontSize: 32, fontWeight: 800, marginTop: 4 }}>{unresolvedReviewsCount}</div>
            <div style={{ fontSize: 12, color: 'var(--os-muted)' }}>{reviews.filter((r) => r.flagged).length} flagged for manager review</div>
          </div>
        </div>

        <div className="os-toolbar">
          <div className="os-tabs">
            {(['all', 'positive', 'negative', 'unresolved'] as const).map((f) => (
              <button key={f} type="button" className={`os-tab ${reviewFilter === f ? 'active' : ''}`} onClick={() => setReviewFilter(f)}>
                {f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {filtered.map((r) => (
            <div key={r.id} className="os-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <strong>{r.customerName}</strong> · <span style={{ color: 'var(--os-muted)', fontSize: 12 }}>{r.orderNumber} · {r.date}</span>
                </div>
                <div className="os-toolbar-group">
                  <span className={`os-badge ${r.overall >= 4 ? 'green' : 'amber'}`}>★ {r.overall}.0</span>
                  <span className={`os-badge ${r.resolved ? 'green' : 'neutral'}`}>{r.resolved ? 'Resolved' : 'Open'}</span>
                  {r.flagged && <span className="os-badge red">Flagged</span>}
                </div>
              </div>
              <p style={{ margin: '10px 0', color: 'var(--os-text-soft)' }}>{r.comment}</p>
              <div style={{ fontSize: 11.5, color: 'var(--os-muted)', marginBottom: 10 }}>
                Food: {r.food}/5 · Service: {r.service}/5 · Ambience: {r.ambience}/5
              </div>
              {r.reply && (
                <div style={{ padding: '10px 12px', borderRadius: 8, background: 'var(--os-bg)', fontSize: 12.5, marginBottom: 10 }}>
                  <strong>Manager Reply:</strong> {r.reply}
                </div>
              )}
              <div className="os-toolbar-group">
                <input
                  className="os-input"
                  style={{ flex: 1, minWidth: 220 }}
                  placeholder="Write a guest reply..."
                  value={replyDrafts[r.id] || ''}
                  onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))}
                />
                <button
                  type="button"
                  className="os-btn os-btn-sm os-btn-primary"
                  onClick={() => {
                    const txt = (replyDrafts[r.id] || '').trim();
                    if (!txt) return;
                    setReviews((prev) => prev.map((x) => (x.id === r.id ? { ...x, reply: txt, resolved: true } : x)));
                    setReplyDrafts((prev) => ({ ...prev, [r.id]: '' }));
                    notify(`Replied to ${r.customerName}`);
                  }}
                >
                  <Send size={12} /> Reply
                </button>
                <button
                  type="button"
                  className="os-btn os-btn-sm"
                  onClick={() => setReviews((prev) => prev.map((x) => (x.id === r.id ? { ...x, resolved: !x.resolved } : x)))}
                >
                  {r.resolved ? 'Reopen' : 'Mark Resolved'}
                </button>
                <button
                  type="button"
                  className="os-btn os-btn-sm"
                  onClick={() => setReviews((prev) => prev.map((x) => (x.id === r.id ? { ...x, flagged: !x.flagged } : x)))}
                >
                  {r.flagged ? 'Unflag' : 'Flag'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderPayments = () => {
    const gross = transactions.filter((t) => t.status === 'Paid').reduce((s, t) => s + t.amount, 0);
    const taxes = transactions.filter((t) => t.status === 'Paid').reduce((s, t) => s + t.tax, 0);
    const discounts = transactions.reduce((s, t) => s + t.discount, 0);
    const refunds = transactions.filter((t) => t.status === 'Refunded').reduce((s, t) => s + t.amount, 0);

    const list = transactions.filter((t) => {
      if (txMethodFilter !== 'All' && t.method !== txMethodFilter) return false;
      const q = txSearch.trim().toLowerCase();
      return !q || t.reference.toLowerCase().includes(q) || t.customerName.toLowerCase().includes(q) || t.orderNumber.toLowerCase().includes(q);
    });

    return (
      <div>
        <div className="os-kpi-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
          <div className="os-kpi-card"><div className="os-kpi-top"><span>Settled Revenue</span></div><div className="os-kpi-val">{formatINR(gross)}</div></div>
          <div className="os-kpi-card"><div className="os-kpi-top"><span>GST Collected</span></div><div className="os-kpi-val">{formatINR(taxes)}</div></div>
          <div className="os-kpi-card"><div className="os-kpi-top"><span>Discounts Applied</span></div><div className="os-kpi-val">{formatINR(discounts)}</div></div>
          <div className="os-kpi-card"><div className="os-kpi-top"><span>Refunds</span></div><div className="os-kpi-val">{formatINR(refunds)}</div></div>
        </div>

        <div className="os-card">
          <div className="os-card-head">
            <div className="os-toolbar-group">
              <input className="os-input" placeholder="Search reference, order, guest..." value={txSearch} onChange={(e) => setTxSearch(e.target.value)} />
              <select className="os-select" value={txMethodFilter} onChange={(e) => setTxMethodFilter(e.target.value as 'All' | PaymentMethod)}>
                <option value="All">All Methods</option>
                <option value="UPI">UPI</option>
                <option value="Card">Card</option>
                <option value="Cash">Cash</option>
                <option value="Online">Online</option>
              </select>
            </div>
            <button
              type="button"
              className="os-btn"
              onClick={() => {
                downloadCSV(
                  `scanza-payments-${activeRestaurant.slug}.csv`,
                  ['Reference', 'Order', 'Customer', 'Method', 'Amount', 'Tax', 'Status', 'Time'],
                  list.map((t) => [t.reference, t.orderNumber, t.customerName, t.method, t.amount, t.tax, t.status, t.timestamp])
                );
                notify('Exported payments CSV');
              }}
            >
              <Download size={14} /> Export Ledger
            </button>
          </div>
          <div className="os-table-wrap">
            <table className="os-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Method</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Time</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {list.map((t) => (
                  <tr key={t.id}>
                    <td><code>{t.reference}</code></td>
                    <td><strong>{t.orderNumber}</strong> ({t.tableNumber})</td>
                    <td>{t.customerName}</td>
                    <td><span className="os-badge neutral">{t.method}</span></td>
                    <td><strong>{formatINR(t.amount)}</strong></td>
                    <td><span className={`os-badge ${t.status === 'Paid' ? 'green' : 'red'}`}>{t.status}</span></td>
                    <td>{t.timestamp}</td>
                    <td>
                      {t.status === 'Paid' && (
                        <button
                          type="button"
                          className="os-btn os-btn-sm os-btn-danger"
                          onClick={() =>
                            setConfirmDialog({
                              title: `Issue Refund for ${t.orderNumber}?`,
                              description: `Refund ${formatINR(t.amount)} back to ${t.method} in demo state.`,
                              confirmLabel: 'Confirm Refund',
                              onConfirm: () => {
                                setTransactions((prev) => prev.map((x) => (x.id === t.id ? { ...x, status: 'Refunded' } : x)));
                                logActivity('Issued Refund', 'Payments', `Refunded ${formatINR(t.amount)} for ${t.orderNumber}.`);
                                notify(`Refunded ${t.orderNumber}`);
                              },
                            })
                          }
                        >
                          Refund
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  const renderBilling = () => {
    const billOrder = orders.find((o) => o.id === billingOrderId) || orders[0];
    const discountAmt = Math.round(billOrder.subtotal * (billDiscountPct / 100));
    const taxable = Math.max(0, billOrder.subtotal - discountAmt);
    const gstAmt = Math.round(taxable * (activeRestaurant.gstRate / 100) * 100) / 100;
    const grand = taxable + gstAmt;
    const perPerson = grand / Math.max(1, billSplitWays);

    return (
      <div className="os-grid-2">
        <div className="os-card">
          <h3 className="os-card-title" style={{ marginBottom: 14 }}>Bill Builder & Split Controls</h3>
          <div className="os-field">
            <label>Select Table / Order</label>
            <select className="os-select" value={billOrder.id} onChange={(e) => setBillingOrderId(e.target.value)}>
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.orderNumber} · {o.tableNumber} · {o.customerName} ({formatINR(o.total)})
                </option>
              ))}
            </select>
          </div>
          <div className="os-grid-2">
            <div className="os-field">
              <label>Discount (%)</label>
              <input
                type="number"
                min={0}
                max={50}
                className="os-input"
                value={billDiscountPct}
                onChange={(e) => setBillDiscountPct(Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
              />
            </div>
            <div className="os-field">
              <label>Split Equally (Guests)</label>
              <input
                type="number"
                min={1}
                max={12}
                className="os-input"
                value={billSplitWays}
                onChange={(e) => setBillSplitWays(Math.max(1, Math.min(12, Number(e.target.value) || 1)))}
              />
            </div>
          </div>

          <div style={{ padding: 14, borderRadius: 10, background: 'var(--os-bg)', marginTop: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <span>Split Share ({billSplitWays} ways)</span>
              <strong>{formatINR(perPerson)} / guest</strong>
            </div>
            <div style={{ fontSize: 12, color: 'var(--os-muted)' }}>
              GST ({activeRestaurant.gstRate}%) automatically recalculated on discounted subtotal.
            </div>
          </div>

          <div className="os-toolbar-group" style={{ marginTop: 16 }}>
            <button
              type="button"
              className="os-btn os-btn-primary"
              onClick={() => {
                updateOrderStatus(billOrder.id, 'completed');
                setTables((prev) =>
                  prev.map((t) =>
                    t.number === billOrder.tableNumber ? { ...t, status: 'cleaning', currentAmount: 0, customerRequest: undefined } : t
                  )
                );
                notify(`Settled bill ${billOrder.orderNumber} (${formatINR(grand)})`);
              }}
            >
              <Check size={14} /> Mark Settled & Paid
            </button>
            <button type="button" className="os-btn" onClick={() => { window.print(); notify('Opened print receipt'); }}>
              <Printer size={14} /> Print GST Bill
            </button>
          </div>
        </div>

        <div className="os-card" style={{ fontFamily: 'monospace' }}>
          <div style={{ textAlign: 'center', borderBottom: '1px dashed var(--os-border-strong)', paddingBottom: 12, marginBottom: 12 }}>
            <strong style={{ fontSize: 16 }}>{activeRestaurant.name.toUpperCase()}</strong>
            <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>{activeRestaurant.address}</div>
            <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>GSTIN: {activeRestaurant.gstin}</div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 10 }}>
            <span>Bill: {billOrder.orderNumber}</span>
            <span>Table: {billOrder.tableNumber}</span>
          </div>
          {billOrder.items.map((it) => (
            <div key={it.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 6 }}>
              <span>{it.qty} × {it.name}</span>
              <span>{formatINR(it.qty * it.unitPrice)}</span>
            </div>
          ))}
          <div style={{ borderTop: '1px dashed var(--os-border-strong)', marginTop: 12, paddingTop: 10, fontSize: 12.5 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}><span>Subtotal</span><span>{formatINR(billOrder.subtotal)}</span></div>
            {discountAmt > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, color: '#15803d' }}><span>Discount ({billDiscountPct}%)</span><span>-{formatINR(discountAmt)}</span></div>}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}><span>CGST + SGST ({activeRestaurant.gstRate}%)</span><span>{formatINR(gstAmt)}</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 15, marginTop: 8 }}><span>GRAND TOTAL</span><span>{formatINR(grand)}</span></div>
          </div>
        </div>
      </div>
    );
  };

  const renderInventory = () => {
    const totalVal = inventory.reduce((s, i) => s + i.quantity * i.unitCost, 0);
    const outCount = inventory.filter((i) => getInventoryStatus(i) === 'out').length;
    const lowCount = inventory.filter((i) => getInventoryStatus(i) === 'low').length;
    const filtered = inventory.filter((i) => {
      if (inventoryCategoryFilter !== 'All' && i.category !== inventoryCategoryFilter) return false;
      return !inventorySearch.trim() || i.name.toLowerCase().includes(inventorySearch.trim().toLowerCase());
    });

    return (
      <div>
        <div className="os-kpi-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
          <div className="os-kpi-card"><div className="os-kpi-top"><span>Total Stock Value</span><Package size={15} /></div><div className="os-kpi-val">{formatINR(totalVal)}</div></div>
          <div className="os-kpi-card"><div className="os-kpi-top"><span>Low Stock Alerts</span><AlertTriangle size={15} /></div><div className="os-kpi-val" style={{ color: '#d97706' }}>{lowCount}</div></div>
          <div className="os-kpi-card"><div className="os-kpi-top"><span>Out of Stock</span></div><div className="os-kpi-val" style={{ color: '#dc2626' }}>{outCount}</div></div>
          <div className="os-kpi-card"><div className="os-kpi-top"><span>Expiring Soon</span></div><div className="os-kpi-val">{inventory.filter((i) => isExpiringSoon(i.expiryDate)).length}</div></div>
        </div>

        <div className="os-card">
          <div className="os-card-head">
            <div className="os-toolbar-group">
              <input className="os-input" placeholder="Search ingredients..." value={inventorySearch} onChange={(e) => setInventorySearch(e.target.value)} />
              <select className="os-select" value={inventoryCategoryFilter} onChange={(e) => setInventoryCategoryFilter(e.target.value as 'All' | InventoryCategory)}>
                {(['All', 'Vegetables', 'Dairy', 'Meat', 'Grains', 'Spices', 'Beverages', 'Packaging'] as const).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <button type="button" className="os-btn os-btn-primary" onClick={() => setActiveModal('add-inventory')}>
              <Plus size={14} /> Add Stock Item
            </button>
          </div>
          <div className="os-table-wrap">
            <table className="os-table">
              <thead>
                <tr>
                  <th>Ingredient</th>
                  <th>Category</th>
                  <th>Stock Level</th>
                  <th>Unit Cost</th>
                  <th>Supplier</th>
                  <th>Expiry</th>
                  <th>Status</th>
                  <th>Quick Adjust</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => {
                  const st = getInventoryStatus(item);
                  const expSoon = isExpiringSoon(item.expiryDate);
                  return (
                    <tr key={item.id}>
                      <td><strong>{item.name}</strong></td>
                      <td>{item.category}</td>
                      <td><strong>{item.quantity} {item.unit}</strong> <span style={{ fontSize: 11, color: 'var(--os-muted)' }}>(min {item.minStock})</span></td>
                      <td>{formatINR(item.unitCost)}</td>
                      <td>{item.supplierName}</td>
                      <td><span className={expSoon ? 'os-badge amber' : ''}>{item.expiryDate}</span></td>
                      <td>
                        <span className={`os-badge ${st === 'healthy' ? 'green' : st === 'low' ? 'amber' : 'red'}`}>
                          {st === 'healthy' ? 'In Stock' : st === 'low' ? 'Low Stock' : 'Out of Stock'}
                        </span>
                      </td>
                      <td>
                        <div className="os-toolbar-group" style={{ flexWrap: 'nowrap' }}>
                          <button
                            type="button"
                            className="os-btn os-btn-sm"
                            onClick={() => setInventory((prev) => prev.map((x) => (x.id === item.id ? { ...x, quantity: Math.max(0, x.quantity - 1) } : x)))}
                          >
                            -1
                          </button>
                          <button
                            type="button"
                            className="os-btn os-btn-sm os-btn-primary"
                            onClick={() => setInventory((prev) => prev.map((x) => (x.id === item.id ? { ...x, quantity: x.quantity + 5 } : x)))}
                          >
                            +5 Restock
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  const renderSuppliers = () => (
    <div className="os-card">
      <div className="os-card-head">
        <div>
          <h3 className="os-card-title">Approved Suppliers & Vendors</h3>
          <p className="os-card-sub">Manage dairy, mandi, spice, meat, and packaging partners</p>
        </div>
        <button type="button" className="os-btn os-btn-primary" onClick={() => setActiveModal('add-supplier')}>
          <Plus size={14} /> Add Supplier
        </button>
      </div>
      <div className="os-table-wrap">
        <table className="os-table">
          <thead>
            <tr>
              <th>Company & Contact</th>
              <th>Products Supplied</th>
              <th>Last Order</th>
              <th>Payment Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {suppliers.map((s) => (
              <tr key={s.id}>
                <td>
                  <strong>{s.company}</strong>
                  <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>{s.name} · {s.phone}</div>
                </td>
                <td>{s.products.join(', ')}</td>
                <td>
                  <strong>{formatINR(s.lastOrderAmount)}</strong>
                  <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>{s.lastOrderDate}</div>
                </td>
                <td>
                  <span className={`os-badge ${s.paymentStatus === 'Settled' ? 'green' : s.paymentStatus === 'Due Soon' ? 'amber' : 'red'}`}>
                    {s.paymentStatus}
                  </span>
                </td>
                <td>
                  <button
                    type="button"
                    className="os-btn os-btn-sm"
                    onClick={() => {
                      logActivity('Created Purchase Order', 'Suppliers', `Drafted restock PO with ${s.company}.`);
                      notify(`Draft PO created for ${s.company}`);
                    }}
                  >
                    Create PO
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderMarketing = () => (
    <div>
      <div className="os-toolbar">
        <div>
          <h3 className="os-card-title">Promotions, Coupons & Happy Hours</h3>
          <p className="os-card-sub">Drive higher QR order conversion and weekday footfall</p>
        </div>
        <button type="button" className="os-btn os-btn-primary" onClick={() => setActiveModal('add-campaign')}>
          <Plus size={14} /> Create Campaign
        </button>
      </div>
      <div className="os-grid-2">
        {campaigns.map((c) => (
          <div key={c.id} className="os-card">
            <div className="os-card-head">
              <div>
                <h3 className="os-card-title">{c.name}</h3>
                <p className="os-card-sub">{c.type} · Code: <strong>{c.code}</strong> · {c.valueLabel}</p>
              </div>
              <span className={`os-badge ${c.status === 'Active' ? 'green' : c.status === 'Scheduled' ? 'blue' : 'neutral'}`}>
                {c.status}
              </span>
            </div>
            <div className="os-grid-3" style={{ marginBottom: 12 }}>
              <div><div style={{ fontSize: 11, color: 'var(--os-muted)' }}>Reach</div><strong>{c.reach.toLocaleString()}</strong></div>
              <div><div style={{ fontSize: 11, color: 'var(--os-muted)' }}>Orders</div><strong>{c.ordersGenerated}</strong></div>
              <div><div style={{ fontSize: 11, color: 'var(--os-muted)' }}>Revenue</div><strong>{formatINR(c.revenueGenerated)}</strong></div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: 'var(--os-muted)' }}>Redemption: {c.redemptionRate}% · Valid till {c.validUntil}</span>
              <button
                type="button"
                className="os-btn os-btn-sm"
                onClick={() => {
                  const next = c.status === 'Active' ? 'Paused' : 'Active';
                  setCampaigns((prev) => prev.map((x) => (x.id === c.id ? { ...x, status: next } : x)));
                  notify(`${c.name} set to ${next}`);
                }}
              >
                {c.status === 'Active' ? 'Pause' : 'Activate'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const renderLoyalty = () => (
    <div>
      <div className="os-grid-2" style={{ marginBottom: 16 }}>
        <div className="os-card">
          <h3 className="os-card-title" style={{ marginBottom: 12 }}>Loyalty Rules Configuration (Demo)</h3>
          <div className="os-grid-2">
            <div className="os-field">
              <label>Points per ₹100 spent</label>
              <input type="number" className="os-input" value={loyaltyPtsPer100} onChange={(e) => setLoyaltyPtsPer100(Number(e.target.value) || 1)} />
            </div>
            <div className="os-field">
              <label>Minimum Redeem Threshold (pts)</label>
              <input type="number" className="os-input" value={loyaltyRedeemThreshold} onChange={(e) => setLoyaltyRedeemThreshold(Number(e.target.value) || 100)} />
            </div>
          </div>
          <button type="button" className="os-btn os-btn-primary" onClick={() => notify('Loyalty rules updated locally')}>
            Save Loyalty Rules
          </button>
        </div>

        <div className="os-card">
          <h3 className="os-card-title" style={{ marginBottom: 10 }}>Reward Tiers</h3>
          <div className="os-grid-2">
            {[
              { tier: 'Bronze', min: '0+ pts', perk: 'Welcome dessert on 3rd visit' },
              { tier: 'Silver', min: '400+ pts', perk: '5% cashback in loyalty points' },
              { tier: 'Gold', min: '900+ pts', perk: 'Priority patio & weekend tables' },
              { tier: 'Platinum', min: '1,800+ pts', perk: '10% off Private Dining & VIP line' },
            ].map((t) => (
              <div key={t.tier} style={{ padding: 10, borderRadius: 8, background: 'var(--os-bg)' }}>
                <strong>{t.tier}</strong> <span style={{ fontSize: 11, color: 'var(--os-muted)' }}>({t.min})</span>
                <div style={{ fontSize: 12, color: 'var(--os-text-soft)', marginTop: 2 }}>{t.perk}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="os-card">
        <h3 className="os-card-title" style={{ marginBottom: 12 }}>Top Loyalty Members</h3>
        <div className="os-table-wrap">
          <table className="os-table">
            <thead>
              <tr><th>Member</th><th>Tier</th><th>Points Balance</th><th>Total Spent</th><th>Action</th></tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.id}>
                  <td><strong>{c.name}</strong></td>
                  <td><span className="os-badge lime">{c.tier}</span></td>
                  <td><strong>{c.loyaltyPoints} pts</strong></td>
                  <td>{formatINR(c.totalSpent)}</td>
                  <td>
                    <button
                      type="button"
                      className="os-btn os-btn-sm"
                      onClick={() => {
                        setCustomers((prev) => prev.map((x) => (x.id === c.id ? { ...x, loyaltyPoints: x.loyaltyPoints + 100 } : x)));
                        notify(`Awarded +100 bonus points to ${c.name}`);
                      }}
                    >
                      <Gift size={12} /> +100 Bonus
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  const renderAnalytics = () => {
    const topDishes = [...menuItems].sort((a, b) => b.ordersThisWeek - a.ordersThisWeek).slice(0, 6);
    const lowDishes = [...menuItems].sort((a, b) => a.ordersThisWeek - b.ordersThisWeek).slice(0, 4);

    return (
      <div>
        <div className="os-toolbar">
          <div className="os-tabs">
            {(['revenue', 'menu', 'tables', 'staff'] as const).map((t) => (
              <button key={t} type="button" className={`os-tab ${analyticsTab === t ? 'active' : ''}`} onClick={() => setAnalyticsTab(t)}>
                {t.charAt(0).toUpperCase() + t.slice(1)} Report
              </button>
            ))}
          </div>
          <button
            type="button"
            className="os-btn os-btn-primary"
            onClick={() => {
              downloadCSV(
                `scanza-analytics-${activeRestaurant.slug}.csv`,
                ['Dish', 'Category', 'Price', 'Orders This Week', 'Weekly Revenue'],
                menuItems.map((m) => [m.name, m.categoryId, m.price, m.ordersThisWeek, m.price * m.ordersThisWeek])
              );
              notify('Exported analytics CSV report');
            }}
          >
            <Download size={14} /> Export CSV Report
          </button>
        </div>

        <div className="os-card" style={{ marginBottom: 16 }}>
          <div className="os-card-head">
            <div>
              <h3 className="os-card-title">Revenue & Peak Hours Performance ({dateRange.toUpperCase()})</h3>
              <p className="os-card-sub">Peak dining rush: 1:00 PM – 2:30 PM & 7:30 PM – 9:30 PM · Repeat customer rate: 42.6%</p>
            </div>
          </div>
          <RevenueSvgChart data={REVENUE_SERIES_BY_RANGE[dateRange]} multiplier={activeRestaurant.revenueMultiplier} />
        </div>

        <div className="os-grid-2">
          <div className="os-card">
            <h3 className="os-card-title" style={{ marginBottom: 12 }}>Best-Selling Dishes</h3>
            {topDishes.map((d) => (
              <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--os-border)', fontSize: 13 }}>
                <span><strong>{d.name}</strong> ({d.ordersThisWeek} orders)</span>
                <strong>{formatINR(d.price * d.ordersThisWeek)}</strong>
              </div>
            ))}
          </div>
          <div className="os-card">
            <h3 className="os-card-title" style={{ marginBottom: 12 }}>Slow-Moving Items (Optimization Candidates)</h3>
            {lowDishes.map((d) => (
              <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--os-border)', fontSize: 13 }}>
                <span><strong>{d.name}</strong> ({d.ordersThisWeek} orders)</span>
                <span className="os-badge amber">Consider Bundle</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderScanzaAi = () => {
    const handleAskAi = () => {
      const q = aiPrompt.trim();
      if (!q) return;
      let answer = `Based on ${activeRestaurant.name}'s current demo metrics (${formatINR(activeRestaurant.kpiSnapshot.revenue)} today across ${activeRestaurant.kpiSnapshot.orders} orders), focusing on high-margin combos like Paneer Butter Masala + Patiala Mango Lassi and restocking ${lowStockCount} low-stock items will maximize tonight's margin. (Demo Intelligence Preview)`;
      if (q.toLowerCase().includes('stock') || q.toLowerCase().includes('inventory')) {
        answer = `Alphonso Mango Pulp is at 0 tins, Fresh Malai Paneer is at 6 kg (min 10 kg), and White Butter is at 4.5 kg (min 8 kg). Recommend sending a Verka Fresh Dairy PO before 6 AM. (Demo Intelligence Preview)`;
      } else if (q.toLowerCase().includes('friday') || q.toLowerCase().includes('weekend')) {
        answer = `Friday dinner demand is projected at ₹59,800 (+39% vs weekday avg) with 248 orders. Adding 1 extra tandoor prep cook and 1 patio runner between 7–10 PM will hold prep time under 16 minutes. (Demo Intelligence Preview)`;
      }
      setAiHistory((prev) => [{ q, a: answer }, ...prev]);
      setAiPrompt('');
    };

    return (
      <div>
        <div className="os-ai-banner">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Sparkles size={22} color="#C6FF6B" />
              <div>
                <h2 style={{ margin: 0, fontSize: 20 }}>SCANZA AI — Restaurant Intelligence Center</h2>
                <p style={{ margin: '2px 0 0', fontSize: 12.5, color: '#B4BCB0' }}>
                  Demo-generated operational insights structured for future live LLM & forecasting API integration.
                </p>
              </div>
            </div>
            <span className="os-badge lime" style={{ background: 'rgba(198,255,107,0.18)' }}>Demo Intelligence Engine</span>
          </div>

          <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
            <input
              className="os-input"
              style={{ flex: 1, background: '#1B1D19', borderColor: 'rgba(255,255,255,0.14)', color: '#fff' }}
              placeholder="Ask SCANZA AI about tonight's rush, menu margins, or low-stock risks..."
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAskAi()}
            />
            <button type="button" className="os-btn os-btn-accent" onClick={handleAskAi}>
              <Send size={14} /> Ask AI
            </button>
          </div>
        </div>

        <div className="os-grid-3" style={{ marginBottom: 16 }}>
          {[
            { tag: 'Menu Surge', title: 'Paneer Butter Masala +24% this week', desc: '214 orders placed in 7 days. Promoting a ₹35 Extra Butter add-on can add ₹6,800/week in pure margin.' },
            { tag: 'Demand Alert', title: 'Friday Evening Rush +39%', desc: 'Expected 248 orders between 7 PM and 11 PM. Pre-prep 15 kg extra marinated paneer and chicken.' },
            { tag: 'Stock Risk', title: '3 Ingredients Below Threshold', desc: 'Alphonso Mango Pulp (0), Malai Paneer (6 kg), and White Butter (4.5 kg) risk 86ing top sellers.' },
            { tag: 'Kitchen SLA', title: '8 PM Prep Bottleneck Detected', desc: 'Average ticket time rose from 14m to 19m at 8:05 PM on Tandoor orders. Suggest staggered firing.' },
            { tag: 'Upsell Opportunity', title: 'Pair Lassi with Dum Biryani', desc: '62% of Biryani tables did not add a beverage. Adding a 1-tap QR pairing prompt lifts AOV by ~₹75.' },
            { tag: 'Retention', title: '12 Gold/Silver Guests Overdue', desc: 'Sending a targeted ₹150 comeback voucher has a 14% projected redemption rate.' },
          ].map((ins) => (
            <div key={ins.title} className="os-card">
              <span className="os-badge lime" style={{ marginBottom: 8 }}>{ins.tag}</span>
              <h3 className="os-card-title" style={{ marginBottom: 6 }}>{ins.title}</h3>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--os-text-soft)' }}>{ins.desc}</p>
            </div>
          ))}
        </div>

        <div className="os-card">
          <h3 className="os-card-title" style={{ marginBottom: 12 }}>AI Assistant Transcript (Demo)</h3>
          {aiHistory.map((item, idx) => (
            <div key={idx} style={{ padding: 12, borderRadius: 10, background: 'var(--os-bg)', marginBottom: 10 }}>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>Q: {item.q}</div>
              <div style={{ fontSize: 13, color: 'var(--os-text-soft)' }}>{item.a}</div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderForecasting = () => (
    <div>
      <div className="os-card" style={{ marginBottom: 16 }}>
        <div className="os-card-head">
          <div>
            <h3 className="os-card-title">7-Day Revenue & Order Forecast (Demo Model)</h3>
            <p className="os-card-sub">Solid dark line: actual · Dashed green line: forecast · Shaded band: 90% confidence range</p>
          </div>
          <span className="os-badge lime">Demo Forecast</span>
        </div>
        <ForecastSvgChart data={FORECAST_DATA} />
      </div>

      <div className="os-grid-2">
        <div className="os-card">
          <h3 className="os-card-title" style={{ marginBottom: 12 }}>Projected Ingredient Demand (Next 3 Days)</h3>
          {[
            { name: 'Fresh Malai Paneer', need: '28 kg', onHand: '6 kg', action: 'Order 24 kg' },
            { name: 'Boneless Chicken Thigh', need: '34 kg', onHand: '18 kg', action: 'Order 20 kg' },
            { name: 'Aged Basmati Rice', need: '22 kg', onHand: '42 kg', action: 'Sufficient' },
            { name: 'White Cultured Butter', need: '14 kg', onHand: '4.5 kg', action: 'Order 12 kg' },
          ].map((row) => (
            <div key={row.name} style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 0', borderBottom: '1px solid var(--os-border)', fontSize: 13 }}>
              <div><strong>{row.name}</strong><div style={{ fontSize: 11, color: 'var(--os-muted)' }}>Need: {row.need} · On hand: {row.onHand}</div></div>
              <span className={`os-badge ${row.action === 'Sufficient' ? 'green' : 'amber'}`}>{row.action}</span>
            </div>
          ))}
        </div>

        <div className="os-card">
          <h3 className="os-card-title" style={{ marginBottom: 12 }}>Staffing Recommendations</h3>
          {[
            { slot: 'Friday 7:00 PM – 11:00 PM', rec: '5 Waiters + 3 Chefs', note: 'Peak projected at 248 orders (+39%)' },
            { slot: 'Saturday 1:00 PM – 4:00 PM', rec: '4 Waiters + 2 Chefs', note: 'Strong family lunch occupancy' },
            { slot: 'Saturday 7:00 PM – 11:30 PM', rec: '6 Waiters + 3 Chefs', note: 'Highest weekly load (274 orders)' },
            { slot: 'Monday 12:00 PM – 4:00 PM', rec: '3 Waiters + 2 Chefs', note: 'Standard weekday staffing' },
          ].map((s) => (
            <div key={s.slot} style={{ padding: '9px 0', borderBottom: '1px solid var(--os-border)', fontSize: 13 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <strong>{s.slot}</strong>
                <span className="os-badge neutral">{s.rec}</span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--os-muted)', marginTop: 2 }}>{s.note}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  const renderIntegrations = () => (
    <div className="os-grid-3">
      {integrations.map((intg) => (
        <div key={intg.id} className="os-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="os-badge neutral">{intg.category}</span>
            <button
              type="button"
              className={`os-switch ${intg.connected ? 'on' : ''}`}
              aria-label={`Toggle ${intg.name}`}
              onClick={() => {
                setIntegrations((prev) =>
                  prev.map((x) => (x.id === intg.id ? { ...x, connected: !x.connected, lastSync: !x.connected ? 'Just now' : 'Disconnected' } : x))
                );
                notify(`${intg.name} ${!intg.connected ? 'connected' : 'disconnected'}`);
              }}
            />
          </div>
          <h3 className="os-card-title">{intg.name}</h3>
          <p style={{ margin: 0, fontSize: 12.5, color: 'var(--os-muted)', flex: 1 }}>{intg.description}</p>
          <div style={{ fontSize: 11.5, color: intg.connected ? 'var(--os-green)' : 'var(--os-muted)', fontWeight: 600 }}>
            {intg.connected ? `Connected · Last sync ${intg.lastSync}` : 'Not connected'}
          </div>
        </div>
      ))}
    </div>
  );

  const renderActivityLogs = () => {
    const modules = ['All', ...Array.from(new Set(activityLogs.map((a) => a.module)))];
    const list = activityLogs.filter((a) => logModuleFilter === 'All' || a.module === logModuleFilter);
    return (
      <div className="os-card">
        <div className="os-card-head">
          <div>
            <h3 className="os-card-title">Audit & Activity Logs</h3>
            <p className="os-card-sub">Every operational action performed in this session is recorded below</p>
          </div>
          <select className="os-select" value={logModuleFilter} onChange={(e) => setLogModuleFilter(e.target.value)}>
            {modules.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
        <div className="os-table-wrap">
          <table className="os-table">
            <thead>
              <tr><th>Time</th><th>User</th><th>Module</th><th>Action</th><th>Details</th></tr>
            </thead>
            <tbody>
              {list.map((l) => (
                <tr key={l.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{l.timestamp}</td>
                  <td><strong>{l.user}</strong></td>
                  <td><span className="os-badge neutral">{l.module}</span></td>
                  <td><strong>{l.action}</strong></td>
                  <td style={{ color: 'var(--os-text-soft)' }}>{l.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderSettings = () => {
    const updateActiveRestField = <K extends keyof RestaurantProfile>(key: K, val: RestaurantProfile[K]) => {
      setRestaurants((prev) => prev.map((r) => (r.id === activeRestaurant.id ? { ...r, [key]: val } : r)));
    };

    return (
      <div className="os-card">
        <div className="os-tabs" style={{ marginBottom: 18 }}>
          {(['general', 'operations', 'menu', 'payments', 'team', 'notifications', 'appearance', 'integrations', 'security'] as const).map((t) => (
            <button key={t} type="button" className={`os-tab ${settingsTab === t ? 'active' : ''}`} onClick={() => setSettingsTab(t)}>
              {t.charAt(0).toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>

        {settingsTab === 'general' && (
          <div className="os-grid-2">
            <div className="os-field">
              <label>Restaurant Name</label>
              <input className="os-input" value={activeRestaurant.name} onChange={(e) => updateActiveRestField('name', e.target.value)} />
            </div>
            <div className="os-field">
              <label>Manager Name</label>
              <input className="os-input" value={activeRestaurant.managerName} onChange={(e) => updateActiveRestField('managerName', e.target.value)} />
            </div>
            <div className="os-field">
              <label>Phone</label>
              <input className="os-input" value={activeRestaurant.phone} onChange={(e) => updateActiveRestField('phone', e.target.value)} />
            </div>
            <div className="os-field">
              <label>Operating Hours</label>
              <input className="os-input" value={activeRestaurant.openingHours} onChange={(e) => updateActiveRestField('openingHours', e.target.value)} />
            </div>
            <div className="os-field" style={{ gridColumn: '1 / -1' }}>
              <label>Address</label>
              <input className="os-input" value={activeRestaurant.address} onChange={(e) => updateActiveRestField('address', e.target.value)} />
            </div>
          </div>
        )}

        {settingsTab === 'operations' && (
          <div className="os-grid-2">
            <div className="os-field">
              <label>Target Kitchen Prep Time (mins)</label>
              <input type="number" className="os-input" value={activeRestaurant.avgPrepTargetMins} onChange={(e) => updateActiveRestField('avgPrepTargetMins', Number(e.target.value) || 15)} />
            </div>
            <div className="os-field">
              <label>Operational Status</label>
              <select className="os-select" value={activeRestaurant.status} onChange={(e) => updateRestaurantStatus(e.target.value as RestaurantStatus)}>
                <option value="open">Open & Accepting Orders</option>
                <option value="paused">Temporarily Paused</option>
                <option value="closed">Closed</option>
              </select>
            </div>
          </div>
        )}

        {settingsTab === 'payments' && (
          <div className="os-grid-2">
            <div className="os-field">
              <label>GST Rate (%)</label>
              <input type="number" className="os-input" value={activeRestaurant.gstRate} onChange={(e) => updateActiveRestField('gstRate', Number(e.target.value) || 0)} />
            </div>
            <div className="os-field">
              <label>GSTIN</label>
              <input className="os-input" value={activeRestaurant.gstin} onChange={(e) => updateActiveRestField('gstin', e.target.value)} />
            </div>
          </div>
        )}

        {['menu', 'team', 'notifications', 'appearance', 'integrations', 'security'].includes(settingsTab) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {[
              { label: 'Auto-hide sold-out dishes on Customer QR Menu', enabled: true },
              { label: 'Instant sound & badge alerts for new QR orders', enabled: true },
              { label: 'Require manager PIN for order cancellations & refunds', enabled: true },
              { label: 'Sync SCANZA lime accent (#C6FF6B) across staff screens', enabled: true },
            ].map((pref) => (
              <div key={pref.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: 8, background: 'var(--os-bg)' }}>
                <span style={{ fontWeight: 500 }}>{pref.label}</span>
                <span className="os-badge green">Enabled</span>
              </div>
            ))}
          </div>
        )}

        <div style={{ marginTop: 18 }}>
          <button
            type="button"
            className="os-btn os-btn-primary"
            onClick={() => {
              logActivity('Saved Settings', 'Settings', `Updated ${settingsTab} configuration for ${activeRestaurant.name}.`);
              notify('Settings saved (demo session)');
            }}
          >
            <ShieldCheck size={15} /> Save Changes
          </button>
        </div>
      </div>
    );
  };

  const renderActiveView = () => {
    switch (activeNav) {
      case 'command-center': return renderCommandCenter();
      case 'live-operations': return renderLiveOperations();
      case 'analytics': return renderAnalytics();
      case 'orders': return renderOrders();
      case 'kitchen': return renderKitchenDisplay();
      case 'tables': return renderTables();
      case 'reservations': return renderReservations();
      case 'waiters': return renderWaiters();
      case 'staff': return renderStaff();
      case 'menu': return renderMenuManagement();
      case 'qr': return renderQrManagement();
      case 'customers': return renderCustomers();
      case 'reviews': return renderReviews();
      case 'payments': return renderPayments();
      case 'billing': return renderBilling();
      case 'inventory': return renderInventory();
      case 'suppliers': return renderSuppliers();
      case 'marketing': return renderMarketing();
      case 'loyalty': return renderLoyalty();
      case 'scanza-ai': return renderScanzaAi();
      case 'forecasting': return renderForecasting();
      case 'integrations': return renderIntegrations();
      case 'activity-logs': return renderActivityLogs();
      case 'settings': return renderSettings();
      default: return renderCommandCenter();
    }
  };

  // ==========================================================================
  // Main Shell Render
  // ==========================================================================

  return (
    <div className="scanza-os-root">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div className="os-sidebar-mobile-backdrop" onClick={() => setMobileMenuOpen(false)} />
      )}

      {/* Dark Sidebar */}
      <aside
        className={`os-sidebar ${sidebarCollapsed ? 'collapsed' : ''} ${mobileMenuOpen ? 'mobile-open' : ''}`}
        aria-label="SCANZA Navigation"
      >
        <div className="os-brand-row">
          <div className="os-brand-left">
            <div className="os-logo-mark">S</div>
            {!sidebarCollapsed && (
              <div>
                <div className="os-wordmark">SCANZA</div>
                <div className="os-os-label">Restaurant OS</div>
              </div>
            )}
          </div>
          <button
            type="button"
            className="os-collapse-btn"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
        </div>

        {/* Multi-Restaurant Switcher */}
        <div className="os-switcher-wrap">
          <button
            type="button"
            className="os-switcher-btn"
            onClick={() => setSwitcherOpen((o) => !o)}
            title={activeRestaurant.name}
          >
            <span className="os-rest-avatar">{activeRestaurant.monogram}</span>
            {!sidebarCollapsed && (
              <>
                <span className="os-rest-meta">
                  <span className="os-rest-name" style={{ display: 'block' }}>{activeRestaurant.name}</span>
                  <span className="os-rest-loc" style={{ display: 'block' }}>{activeRestaurant.location}</span>
                </span>
                <ChevronDown size={15} color="#858B80" />
              </>
            )}
          </button>

          <AnimatePresence>
            {switcherOpen && !sidebarCollapsed && (
              <motion.div
                className="os-switcher-menu"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
              >
                {restaurants.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className={`os-switcher-item ${r.id === activeRestaurant.id ? 'active' : ''}`}
                    onClick={() => {
                      setActiveRestaurantId(r.id);
                      setQrBaseUrl(r.qrBaseUrl);
                      setSwitcherOpen(false);
                      notify(`Switched workspace to ${r.name}`);
                    }}
                  >
                    <span className="os-rest-avatar">{r.monogram}</span>
                    <span className="os-rest-meta">
                      <span className="os-rest-name" style={{ display: 'block' }}>{r.name}</span>
                      <span className="os-rest-loc" style={{ display: 'block' }}>{r.location}</span>
                    </span>
                    <span className={`os-pulse-dot ${r.status === 'open' ? '' : r.status}`} />
                  </button>
                ))}
                <button
                  type="button"
                  className="os-switcher-add"
                  onClick={() => {
                    setSwitcherOpen(false);
                    setActiveModal('add-restaurant');
                  }}
                >
                  <Plus size={14} /> Add Restaurant
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Navigation Links */}
        <nav className="os-nav-scroll">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="os-nav-group">
              {!sidebarCollapsed && <div className="os-nav-group-label">{group.label}</div>}
              {group.items.map((item) => {
                const badge =
                  item.id === 'orders'
                    ? activeOrdersCount
                    : item.id === 'inventory' && lowStockCount > 0
                    ? lowStockCount
                    : item.id === 'reviews' && unresolvedReviewsCount > 0
                    ? unresolvedReviewsCount
                    : null;

                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`os-nav-item ${activeNav === item.id ? 'active' : ''}`}
                    title={sidebarCollapsed ? item.label : undefined}
                    onClick={() => {
                      setActiveNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                  >
                    {item.icon}
                    {!sidebarCollapsed && <span>{item.label}</span>}
                    {!sidebarCollapsed && badge !== null && <span className="os-nav-badge">{badge}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="os-sidebar-footer">
          <div className="os-user-avatar">{getInitials(activeRestaurant.managerName)}</div>
          {!sidebarCollapsed && (
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {activeRestaurant.managerName}
              </div>
              <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>Restaurant Manager</div>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="os-main">
        <header className="os-header">
          <div className="os-header-left">
            <button
              type="button"
              className="os-mobile-menu-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
            >
              <MenuIcon size={18} />
            </button>
            <div>
              <div className="os-breadcrumb">
                <span>SCANZA</span>
                <ChevronRight size={11} />
                <span>{currentNavMeta.group}</span>
              </div>
              <h1 className="os-page-title">{currentNavMeta.label}</h1>
            </div>
          </div>

          <div className="os-header-center">
            <button
              type="button"
              className="os-global-search-btn"
              onClick={() => setCommandOpen(true)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Search size={15} /> Search orders, dishes, tables, guests...
              </span>
              <span className="os-kbd">⌘K</span>
            </button>
          </div>

          <div className="os-header-right">
            <span className="os-live-pill" title="Restaurant operational state">
              <span className={`os-pulse-dot ${activeRestaurant.status === 'open' ? '' : activeRestaurant.status}`} />
              <span>{activeRestaurant.status === 'open' ? 'Online' : activeRestaurant.status === 'paused' ? 'Paused' : 'Closed'}</span>
            </span>

            <button
              type="button"
              className="os-header-icon-btn"
              onClick={() => setNotifOpen(true)}
              aria-label="Notifications"
            >
              <Bell size={17} />
              {unreadNotifications > 0 && <span className="os-notif-dot" />}
            </button>

            <button
              type="button"
              className="os-header-icon-btn"
              onClick={() => setActiveModal('help')}
              aria-label="Keyboard shortcuts and help"
            >
              <HelpCircle size={17} />
            </button>

            <button
              type="button"
              className="os-header-icon-btn"
              onClick={() => setActiveNav('settings')}
              aria-label="Settings"
            >
              <Settings size={17} />
            </button>
          </div>
        </header>

        <main className="os-content">
          <AnimatePresence mode="wait">
            <motion.div
              key={`${activeRestaurant.id}-${activeNav}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
            >
              {renderActiveView()}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* ====================================================================
          Command Palette (Ctrl+K / Cmd+K)
         ==================================================================== */}
      <AnimatePresence>
        {commandOpen && (
          <motion.div className="os-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setCommandOpen(false)}>
            <motion.div className="os-cmd-box" initial={{ scale: 0.96 }} animate={{ scale: 1 }} exit={{ scale: 0.96 }} onClick={(e) => e.stopPropagation()}>
              <div className="os-cmd-input-row">
                <Command size={17} color="#858B80" />
                <input
                  autoFocus
                  className="os-cmd-input"
                  placeholder="Jump to module, search order ID, dish, or guest..."
                  value={commandQuery}
                  onChange={(e) => setCommandQuery(e.target.value)}
                />
                <span className="os-kbd">ESC</span>
              </div>
              <div className="os-cmd-list">
                <div style={{ padding: '4px 10px', fontSize: 11, fontWeight: 700, color: 'var(--os-muted)' }}>QUICK ACTIONS</div>
                {[
                  { label: 'Create New Order', run: () => setActiveModal('add-order') },
                  { label: 'Add Menu Item', run: () => setActiveModal('add-menu-item') },
                  { label: 'Add Dining Table', run: () => setActiveModal('add-table') },
                  { label: 'Export Orders CSV Report', run: () => setActiveNav('analytics') },
                ].map((act) => (
                  <button
                    key={act.label}
                    type="button"
                    className="os-cmd-item"
                    onClick={() => {
                      setCommandOpen(false);
                      act.run();
                    }}
                  >
                    <span><Plus size={14} style={{ marginRight: 8, verticalAlign: -2 }} />{act.label}</span>
                    <span className="os-badge neutral">Action</span>
                  </button>
                ))}

                <div style={{ padding: '10px 10px 4px', fontSize: 11, fontWeight: 700, color: 'var(--os-muted)' }}>MODULES</div>
                {commandResults.navMatches.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    className="os-cmd-item"
                    onClick={() => {
                      setActiveNav(n.id);
                      setCommandOpen(false);
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>{n.icon}{n.label}</span>
                    <span style={{ fontSize: 11, color: 'var(--os-muted)' }}>{n.group}</span>
                  </button>
                ))}

                {commandResults.orderMatches.length > 0 && (
                  <>
                    <div style={{ padding: '10px 10px 4px', fontSize: 11, fontWeight: 700, color: 'var(--os-muted)' }}>ORDERS</div>
                    {commandResults.orderMatches.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        className="os-cmd-item"
                        onClick={() => {
                          setSelectedOrderId(o.id);
                          setCommandOpen(false);
                        }}
                      >
                        <span><strong>{o.orderNumber}</strong> · {o.customerName} ({o.tableNumber})</span>
                        <strong>{formatINR(o.total)}</strong>
                      </button>
                    ))}
                  </>
                )}

                {commandResults.menuMatches.length > 0 && (
                  <>
                    <div style={{ padding: '10px 10px 4px', fontSize: 11, fontWeight: 700, color: 'var(--os-muted)' }}>MENU ITEMS</div>
                    {commandResults.menuMatches.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className="os-cmd-item"
                        onClick={() => {
                          setActiveNav('menu');
                          setMenuSearch(m.name);
                          setCommandOpen(false);
                        }}
                      >
                        <span>{m.name}</span>
                        <strong>{formatINR(m.price)}</strong>
                      </button>
                    ))}
                  </>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ====================================================================
          Notifications Drawer
         ==================================================================== */}
      <AnimatePresence>
        {notifOpen && (
          <motion.div className="os-backdrop drawer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setNotifOpen(false)}>
            <motion.div className="os-drawer" initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'tween', duration: 0.22 }} onClick={(e) => e.stopPropagation()}>
              <div className="os-modal-head">
                <div>
                  <h3 className="os-card-title">Notifications Center</h3>
                  <p className="os-card-sub">{unreadNotifications} unread alerts</p>
                </div>
                <div className="os-toolbar-group">
                  <button
                    type="button"
                    className="os-btn os-btn-sm"
                    onClick={() => {
                      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
                      notify('All notifications marked read');
                    }}
                  >
                    Mark All Read
                  </button>
                  <button type="button" className="os-header-icon-btn" onClick={() => setNotifOpen(false)}>
                    <X size={16} />
                  </button>
                </div>
              </div>
              <div className="os-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      border: '1px solid var(--os-border)',
                      background: n.read ? 'var(--os-surface)' : 'var(--os-bg)',
                      cursor: 'pointer',
                    }}
                    onClick={() => {
                      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
                      if (n.targetNav) setActiveNav(n.targetNav);
                      setNotifOpen(false);
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span className={`os-badge ${n.severity === 'urgent' ? 'red' : n.severity === 'warning' ? 'amber' : n.severity === 'success' ? 'green' : 'blue'}`}>
                        {n.category}
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--os-muted)' }}>{n.timestamp}</span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{n.title}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--os-text-soft)', marginTop: 2 }}>{n.message}</div>
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ====================================================================
          Order Detail Drawer
         ==================================================================== */}
      <AnimatePresence>
        {selectedOrder && (
          <motion.div className="os-backdrop drawer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSelectedOrderId(null)}>
            <motion.div className="os-drawer" initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'tween', duration: 0.22 }} onClick={(e) => e.stopPropagation()}>
              <div className="os-modal-head">
                <div>
                  <h3 className="os-card-title">{selectedOrder.orderNumber} · {selectedOrder.tableNumber}</h3>
                  <p className="os-card-sub">{selectedOrder.customerName} · {selectedOrder.createdAt}</p>
                </div>
                <button type="button" className="os-header-icon-btn" onClick={() => setSelectedOrderId(null)}>
                  <X size={16} />
                </button>
              </div>
              <div className="os-modal-body">
                <div className="os-toolbar-group" style={{ marginBottom: 14 }}>
                  {renderStatusBadge(selectedOrder.status)}
                  <span className="os-badge neutral">{selectedOrder.orderType}</span>
                  <span className="os-badge neutral">Waiter: {selectedOrder.waiterName}</span>
                </div>
                <h4 style={{ margin: '0 0 8px', fontSize: 12, textTransform: 'uppercase', color: 'var(--os-muted)' }}>Order Items</h4>
                {selectedOrder.items.map((it) => (
                  <div key={it.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--os-border)' }}>
                    <div>
                      <strong>{it.qty} × {it.name}</strong>
                      {it.customizations.length > 0 && <div style={{ fontSize: 12, color: 'var(--os-muted)' }}>{it.customizations.join(', ')}</div>}
                      {it.specialNote && <div style={{ fontSize: 12, color: '#b45309' }}>Note: {it.specialNote}</div>}
                    </div>
                    <strong>{formatINR(it.qty * it.unitPrice)}</strong>
                  </div>
                ))}
                <div style={{ marginTop: 14, padding: 12, borderRadius: 10, background: 'var(--os-bg)', fontSize: 13 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}><span>Subtotal</span><span>{formatINR(selectedOrder.subtotal)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}><span>GST</span><span>{formatINR(selectedOrder.tax)}</span></div>
                  {selectedOrder.discount > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}><span>Discount</span><span>-{formatINR(selectedOrder.discount)}</span></div>}
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 15, marginTop: 6 }}><span>Total</span><span>{formatINR(selectedOrder.total)}</span></div>
                </div>
              </div>
              <div className="os-modal-foot" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="os-btn os-btn-danger"
                  onClick={() =>
                    setConfirmDialog({
                      title: `Cancel Order ${selectedOrder.orderNumber}?`,
                      description: 'This will mark the order cancelled and issue a demo refund.',
                      confirmLabel: 'Cancel Order',
                      onConfirm: () => {
                        updateOrderStatus(selectedOrder.id, 'cancelled');
                        setSelectedOrderId(null);
                      },
                    })
                  }
                >
                  Cancel Order
                </button>
                <div className="os-toolbar-group">
                  <button type="button" className="os-btn" onClick={() => { setBillingOrderId(selectedOrder.id); setSelectedOrderId(null); setActiveNav('billing'); }}>
                    <Printer size={14} /> Bill / Print
                  </button>
                  {selectedOrder.status !== 'completed' && selectedOrder.status !== 'cancelled' && (
                    <button
                      type="button"
                      className="os-btn os-btn-primary"
                      onClick={() => {
                        const flow: OrderStatus[] = ['new', 'accepted', 'preparing', 'ready', 'served', 'completed'];
                        const idx = flow.indexOf(selectedOrder.status);
                        if (idx >= 0 && idx < flow.length - 1) updateOrderStatus(selectedOrder.id, flow[idx + 1]);
                      }}
                    >
                      Advance Status
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ====================================================================
          Table Detail Drawer
         ==================================================================== */}
      <AnimatePresence>
        {selectedTable && (
          <motion.div className="os-backdrop drawer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSelectedTableId(null)}>
            <motion.div className="os-drawer" initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'tween', duration: 0.22 }} onClick={(e) => e.stopPropagation()}>
              <div className="os-modal-head">
                <div>
                  <h3 className="os-card-title">Table {selectedTable.number} · {selectedTable.zone}</h3>
                  <p className="os-card-sub">{selectedTable.seats} seats · {getTableStatusLabel(selectedTable.status)}</p>
                </div>
                <button type="button" className="os-header-icon-btn" onClick={() => setSelectedTableId(null)}>
                  <X size={16} />
                </button>
              </div>
              <div className="os-modal-body">
                <div className="os-field">
                  <label>Table Status</label>
                  <select
                    className="os-select"
                    value={selectedTable.status}
                    onChange={(e) => {
                      const next = e.target.value as TableStatus;
                      setTables((prev) =>
                        prev.map((t) =>
                          t.id === selectedTable.id
                            ? { ...t, status: next, guestCount: next === 'available' || next === 'cleaning' ? 0 : Math.max(2, t.guestCount), currentAmount: next === 'available' ? 0 : t.currentAmount }
                            : t
                        )
                      );
                      notify(`Table ${selectedTable.number} set to ${getTableStatusLabel(next)}`);
                    }}
                  >
                    {(['available', 'occupied', 'ordering', 'preparing', 'serving', 'bill-requested', 'cleaning', 'reserved'] as TableStatus[]).map((st) => (
                      <option key={st} value={st}>{getTableStatusLabel(st)}</option>
                    ))}
                  </select>
                </div>

                <div className="os-field">
                  <label>Assigned Waiter</label>
                  <select
                    className="os-select"
                    value={selectedTable.assignedWaiterId}
                    onChange={(e) => {
                      setTables((prev) => prev.map((t) => (t.id === selectedTable.id ? { ...t, assignedWaiterId: e.target.value } : t)));
                      notify(`Reassigned waiter for ${selectedTable.number}`);
                    }}
                  >
                    {waiters.map((w) => (
                      <option key={w.id} value={w.id}>{w.name} ({w.zone})</option>
                    ))}
                  </select>
                </div>

                <div style={{ padding: 12, borderRadius: 10, background: 'var(--os-bg)', marginTop: 12, fontSize: 13 }}>
                  <div><strong>Current Bill:</strong> {formatINR(selectedTable.currentAmount)}</div>
                  <div><strong>Occupancy Time:</strong> {selectedTable.occupiedMins} mins</div>
                  {selectedTable.customerRequest && <div style={{ color: '#b45309', marginTop: 4 }}><strong>Request:</strong> {selectedTable.customerRequest}</div>}
                </div>
              </div>
              <div className="os-modal-foot">
                <button
                  type="button"
                  className="os-btn"
                  onClick={() => {
                    setTables((prev) => prev.map((t) => (t.id === selectedTable.id ? { ...t, status: 'available', guestCount: 0, currentAmount: 0, occupiedMins: 0, customerRequest: undefined } : t)));
                    notify(`Table ${selectedTable.number} cleared & available`);
                    setSelectedTableId(null);
                  }}
                >
                  Mark Available
                </button>
                <button
                  type="button"
                  className="os-btn os-btn-primary"
                  onClick={() => {
                    setNewOrderForm((f) => ({ ...f, tableNumber: selectedTable.number }));
                    setSelectedTableId(null);
                    setActiveModal('add-order');
                  }}
                >
                  <Plus size={14} /> Add Order
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Customer / Staff Profile Drawers */}
      <AnimatePresence>
        {(selectedCustomer || selectedStaff) && (
          <motion.div
            className="os-backdrop drawer"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              setSelectedCustomerId(null);
              setSelectedStaffId(null);
            }}
          >
            <motion.div className="os-drawer" initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'tween', duration: 0.22 }} onClick={(e) => e.stopPropagation()}>
              <div className="os-modal-head">
                <h3 className="os-card-title">{selectedCustomer ? selectedCustomer.name : selectedStaff?.name}</h3>
                <button
                  type="button"
                  className="os-header-icon-btn"
                  onClick={() => {
                    setSelectedCustomerId(null);
                    setSelectedStaffId(null);
                  }}
                >
                  <X size={16} />
                </button>
              </div>
              <div className="os-modal-body">
                {selectedCustomer && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div className="os-toolbar-group">
                      <span className="os-badge lime">{selectedCustomer.tier}</span>
                      <span className="os-badge green">{selectedCustomer.loyaltyPoints} pts</span>
                    </div>
                    <div style={{ fontSize: 13 }}><strong>Phone:</strong> {selectedCustomer.phone}</div>
                    <div style={{ fontSize: 13 }}><strong>Email:</strong> {selectedCustomer.email}</div>
                    <div style={{ fontSize: 13 }}><strong>Total Spend:</strong> {formatINR(selectedCustomer.totalSpent)} across {selectedCustomer.totalOrders} orders</div>
                    <div style={{ fontSize: 13 }}><strong>Favourite Dishes:</strong> {selectedCustomer.favoriteItems.join(', ') || '—'}</div>
                    <div style={{ fontSize: 13 }}><strong>Guest Notes:</strong> {selectedCustomer.notes || 'None'}</div>
                  </div>
                )}
                {selectedStaff && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div className="os-toolbar-group">
                      <span className="os-badge neutral">{selectedStaff.role}</span>
                      <span className="os-badge green">{selectedStaff.status}</span>
                    </div>
                    <div style={{ fontSize: 13 }}><strong>Employee ID:</strong> {selectedStaff.employeeId}</div>
                    <div style={{ fontSize: 13 }}><strong>Shift:</strong> {selectedStaff.shift}</div>
                    <div style={{ fontSize: 13 }}><strong>Zone:</strong> {selectedStaff.zone}</div>
                    <div style={{ fontSize: 13 }}><strong>Phone:</strong> {selectedStaff.phone}</div>
                    <div style={{ fontSize: 13 }}><strong>Attendance:</strong> {selectedStaff.attendancePct}% · Score: {selectedStaff.performanceScore}/100</div>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ====================================================================
          Global Form Modal System
         ==================================================================== */}
      <AnimatePresence>
        {activeModal && (
          <motion.div className="os-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setActiveModal(null)}>
            <motion.div className="os-modal" initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.96, opacity: 0 }} onClick={(e) => e.stopPropagation()}>
              <div className="os-modal-head">
                <h3 className="os-card-title">
                  {activeModal === 'add-order' && 'Create New Order'}
                  {activeModal === 'add-menu-item' && 'Add Menu Item'}
                  {activeModal === 'add-category' && 'Create Menu Category'}
                  {activeModal === 'add-table' && 'Add Dining Table'}
                  {activeModal === 'add-staff' && 'Add Staff Member'}
                  {activeModal === 'add-reservation' && 'New Table Reservation'}
                  {activeModal === 'add-customer' && 'Add Customer Profile'}
                  {activeModal === 'add-inventory' && 'Add Inventory Stock'}
                  {activeModal === 'add-supplier' && 'Add Supplier Partner'}
                  {activeModal === 'add-campaign' && 'Create Promotional Campaign'}
                  {activeModal === 'add-restaurant' && 'Add Restaurant Outlet'}
                  {activeModal === 'help' && 'SCANZA Restaurant OS Shortcuts'}
                </h3>
                <button type="button" className="os-header-icon-btn" onClick={() => setActiveModal(null)}>
                  <X size={16} />
                </button>
              </div>

              <div className="os-modal-body">
                {activeModal === 'help' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Open Command Palette</span><span className="os-kbd">Ctrl / ⌘ + K</span></div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Close Modal / Drawer</span><span className="os-kbd">ESC</span></div>
                    <p style={{ color: 'var(--os-muted)', marginTop: 8 }}>
                      All actions operate on local demo state and are structured for future REST/GraphQL backend integration.
                    </p>
                  </div>
                )}

                {activeModal === 'add-order' && (
                  <>
                    <div className="os-field"><label>Customer Name</label><input className="os-input" value={newOrderForm.customerName} onChange={(e) => setNewOrderForm({ ...newOrderForm, customerName: e.target.value })} placeholder="e.g., Vikramjit Singh" /></div>
                    <div className="os-grid-2">
                      <div className="os-field">
                        <label>Table</label>
                        <select className="os-select" value={newOrderForm.tableNumber} onChange={(e) => setNewOrderForm({ ...newOrderForm, tableNumber: e.target.value })}>
                          {tables.map((t) => <option key={t.id} value={t.number}>{t.number} ({t.zone})</option>)}
                          <option value="Takeaway">Takeaway</option>
                        </select>
                      </div>
                      <div className="os-field">
                        <label>Order Type</label>
                        <select className="os-select" value={newOrderForm.orderType} onChange={(e) => setNewOrderForm({ ...newOrderForm, orderType: e.target.value as OrderType })}>
                          <option value="Dine-In">Dine-In</option>
                          <option value="QR Order">QR Order</option>
                          <option value="Takeaway">Takeaway</option>
                        </select>
                      </div>
                    </div>
                    <div className="os-grid-2">
                      <div className="os-field">
                        <label>Dish</label>
                        <select className="os-select" value={newOrderForm.menuItemId} onChange={(e) => setNewOrderForm({ ...newOrderForm, menuItemId: e.target.value })}>
                          {menuItems.map((m) => <option key={m.id} value={m.id}>{m.name} ({formatINR(m.price)})</option>)}
                        </select>
                      </div>
                      <div className="os-field"><label>Quantity</label><input type="number" min={1} className="os-input" value={newOrderForm.qty} onChange={(e) => setNewOrderForm({ ...newOrderForm, qty: Math.max(1, Number(e.target.value) || 1) })} /></div>
                    </div>
                  </>
                )}

                {activeModal === 'add-menu-item' && (
                  <>
                    <div className="os-field"><label>Dish Name</label><input className="os-input" value={newMenuForm.name} onChange={(e) => setNewMenuForm({ ...newMenuForm, name: e.target.value })} placeholder="e.g., Malai Broccoli Tikka" /></div>
                    <div className="os-grid-2">
                      <div className="os-field">
                        <label>Category</label>
                        <select className="os-select" value={newMenuForm.categoryId} onChange={(e) => setNewMenuForm({ ...newMenuForm, categoryId: e.target.value })}>
                          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      </div>
                      <div className="os-field"><label>Price (₹)</label><input type="number" className="os-input" value={newMenuForm.price} onChange={(e) => setNewMenuForm({ ...newMenuForm, price: Number(e.target.value) || 0 })} /></div>
                    </div>
                    <div className="os-field"><label>Description</label><textarea className="os-textarea" value={newMenuForm.description} onChange={(e) => setNewMenuForm({ ...newMenuForm, description: e.target.value })} /></div>
                  </>
                )}

                {activeModal === 'add-category' && (
                  <>
                    <div className="os-field"><label>Category Name</label><input className="os-input" value={newCategoryForm.name} onChange={(e) => setNewCategoryForm({ ...newCategoryForm, name: e.target.value })} placeholder="e.g., Chef Specials" /></div>
                    <div className="os-field"><label>Description</label><input className="os-input" value={newCategoryForm.description} onChange={(e) => setNewCategoryForm({ ...newCategoryForm, description: e.target.value })} /></div>
                  </>
                )}

                {activeModal === 'add-table' && (
                  <div className="os-grid-3">
                    <div className="os-field"><label>Table Code</label><input className="os-input" value={newTableForm.number} onChange={(e) => setNewTableForm({ ...newTableForm, number: e.target.value })} /></div>
                    <div className="os-field">
                      <label>Zone</label>
                      <select className="os-select" value={newTableForm.zone} onChange={(e) => setNewTableForm({ ...newTableForm, zone: e.target.value as TableZone })}>
                        <option value="Main Dining">Main Dining</option>
                        <option value="Outdoor">Outdoor</option>
                        <option value="Private Dining">Private Dining</option>
                        <option value="Bar">Bar</option>
                      </select>
                    </div>
                    <div className="os-field"><label>Seats</label><input type="number" min={1} className="os-input" value={newTableForm.seats} onChange={(e) => setNewTableForm({ ...newTableForm, seats: Number(e.target.value) || 2 })} /></div>
                  </div>
                )}

                {activeModal === 'add-staff' && (
                  <>
                    <div className="os-field"><label>Full Name</label><input className="os-input" value={newStaffForm.name} onChange={(e) => setNewStaffForm({ ...newStaffForm, name: e.target.value })} /></div>
                    <div className="os-grid-2">
                      <div className="os-field">
                        <label>Role</label>
                        <select className="os-select" value={newStaffForm.role} onChange={(e) => setNewStaffForm({ ...newStaffForm, role: e.target.value as StaffRole })}>
                          {(['Manager', 'Chef', 'Kitchen Staff', 'Waiter', 'Cashier', 'Receptionist'] as StaffRole[]).map((r) => <option key={r} value={r}>{r}</option>)}
                        </select>
                      </div>
                      <div className="os-field"><label>Phone</label><input className="os-input" value={newStaffForm.phone} onChange={(e) => setNewStaffForm({ ...newStaffForm, phone: e.target.value })} placeholder="+91 98..." /></div>
                    </div>
                  </>
                )}

                {activeModal === 'add-reservation' && (
                  <>
                    <div className="os-field"><label>Guest Name</label><input className="os-input" value={newResForm.guestName} onChange={(e) => setNewResForm({ ...newResForm, guestName: e.target.value })} /></div>
                    <div className="os-grid-2">
                      <div className="os-field"><label>Phone</label><input className="os-input" value={newResForm.phone} onChange={(e) => setNewResForm({ ...newResForm, phone: e.target.value })} /></div>
                      <div className="os-field"><label>Time Slot</label><input className="os-input" value={newResForm.timeSlot} onChange={(e) => setNewResForm({ ...newResForm, timeSlot: e.target.value })} /></div>
                    </div>
                  </>
                )}

                {activeModal === 'add-customer' && (
                  <>
                    <div className="os-field"><label>Guest Name</label><input className="os-input" value={newCustForm.name} onChange={(e) => setNewCustForm({ ...newCustForm, name: e.target.value })} /></div>
                    <div className="os-grid-2">
                      <div className="os-field"><label>Phone</label><input className="os-input" value={newCustForm.phone} onChange={(e) => setNewCustForm({ ...newCustForm, phone: e.target.value })} /></div>
                      <div className="os-field"><label>Email</label><input className="os-input" value={newCustForm.email} onChange={(e) => setNewCustForm({ ...newCustForm, email: e.target.value })} /></div>
                    </div>
                  </>
                )}

                {activeModal === 'add-inventory' && (
                  <>
                    <div className="os-field"><label>Ingredient Name</label><input className="os-input" value={newInvForm.name} onChange={(e) => setNewInvForm({ ...newInvForm, name: e.target.value })} /></div>
                    <div className="os-grid-3">
                      <div className="os-field"><label>Quantity</label><input type="number" className="os-input" value={newInvForm.quantity} onChange={(e) => setNewInvForm({ ...newInvForm, quantity: Number(e.target.value) || 0 })} /></div>
                      <div className="os-field"><label>Unit</label><input className="os-input" value={newInvForm.unit} onChange={(e) => setNewInvForm({ ...newInvForm, unit: e.target.value })} /></div>
                      <div className="os-field"><label>Unit Cost (₹)</label><input type="number" className="os-input" value={newInvForm.unitCost} onChange={(e) => setNewInvForm({ ...newInvForm, unitCost: Number(e.target.value) || 0 })} /></div>
                    </div>
                  </>
                )}

                {activeModal === 'add-supplier' && (
                  <>
                    <div className="os-field"><label>Company Name</label><input className="os-input" value={newSupForm.company} onChange={(e) => setNewSupForm({ ...newSupForm, company: e.target.value })} /></div>
                    <div className="os-grid-2">
                      <div className="os-field"><label>Contact Person</label><input className="os-input" value={newSupForm.name} onChange={(e) => setNewSupForm({ ...newSupForm, name: e.target.value })} /></div>
                      <div className="os-field"><label>Phone</label><input className="os-input" value={newSupForm.phone} onChange={(e) => setNewSupForm({ ...newSupForm, phone: e.target.value })} /></div>
                    </div>
                  </>
                )}

                {activeModal === 'add-campaign' && (
                  <>
                    <div className="os-field"><label>Campaign Name</label><input className="os-input" value={newCmpForm.name} onChange={(e) => setNewCmpForm({ ...newCmpForm, name: e.target.value })} /></div>
                    <div className="os-grid-2">
                      <div className="os-field"><label>Coupon Code</label><input className="os-input" value={newCmpForm.code} onChange={(e) => setNewCmpForm({ ...newCmpForm, code: e.target.value.toUpperCase() })} placeholder="WELCOME15" /></div>
                      <div className="os-field"><label>Offer Value</label><input className="os-input" value={newCmpForm.valueLabel} onChange={(e) => setNewCmpForm({ ...newCmpForm, valueLabel: e.target.value })} /></div>
                    </div>
                  </>
                )}

                {activeModal === 'add-restaurant' && (
                  <>
                    <div className="os-field"><label>Restaurant Name</label><input className="os-input" value={newRestForm.name} onChange={(e) => setNewRestForm({ ...newRestForm, name: e.target.value })} placeholder="e.g., Saffron Courtyard" /></div>
                    <div className="os-grid-2">
                      <div className="os-field"><label>Location</label><input className="os-input" value={newRestForm.location} onChange={(e) => setNewRestForm({ ...newRestForm, location: e.target.value })} placeholder="Mohali, Punjab" /></div>
                      <div className="os-field"><label>Manager</label><input className="os-input" value={newRestForm.managerName} onChange={(e) => setNewRestForm({ ...newRestForm, managerName: e.target.value })} /></div>
                    </div>
                  </>
                )}
              </div>

              {activeModal !== 'help' && (
                <div className="os-modal-foot">
                  <button type="button" className="os-btn" onClick={() => setActiveModal(null)}>Cancel</button>
                  <button
                    type="button"
                    className="os-btn os-btn-primary"
                    onClick={() => {
                      if (activeModal === 'add-order') {
                        const dish = menuItems.find((m) => m.id === newOrderForm.menuItemId) || menuItems[0];
                        const sub = dish.price * newOrderForm.qty;
                        const tax = Math.round(sub * (activeRestaurant.gstRate / 100) * 100) / 100;
                        const ord: DashboardOrder = {
                          id: `ord_${Date.now()}`,
                          orderNumber: `SCZ-${Math.floor(2850 + Math.random() * 900)}`,
                          customerName: newOrderForm.customerName.trim() || 'Walk-in Guest',
                          customerPhone: '+91 98000 00000',
                          tableNumber: newOrderForm.tableNumber,
                          orderType: newOrderForm.orderType,
                          items: [{ id: `li_${Date.now()}`, menuItemId: dish.id, name: dish.name, qty: newOrderForm.qty, unitPrice: dish.price, customizations: [] }],
                          subtotal: sub,
                          tax,
                          discount: 0,
                          total: sub + tax,
                          paymentMethod: 'UPI',
                          paymentStatus: 'Pending',
                          status: 'new',
                          createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                          elapsedMins: 0,
                          priority: 'normal',
                          waiterName: waiters[0]?.name || 'Arjun Verma',
                        };
                        setOrders((prev) => [ord, ...prev]);
                        logActivity('Created Order', 'Orders', `Created ${ord.orderNumber} for ${ord.tableNumber}.`);
                        notify(`Created order ${ord.orderNumber}`);
                      } else if (activeModal === 'add-menu-item' && newMenuForm.name.trim()) {
                        setMenuItems((prev) => [
                          {
                            id: `m_${Date.now()}`,
                            name: newMenuForm.name.trim(),
                            categoryId: newMenuForm.categoryId,
                            description: newMenuForm.description || 'Freshly prepared signature dish.',
                            price: newMenuForm.price,
                            isVeg: newMenuForm.isVeg,
                            available: true,
                            bestseller: false,
                            featured: false,
                            prepTimeMins: newMenuForm.prepTimeMins,
                            popularity: 80,
                            ordersThisWeek: 0,
                            tags: ['New'],
                            ingredients: [],
                            allergens: [],
                            customizations: [],
                          },
                          ...prev,
                        ]);
                        notify(`Added ${newMenuForm.name} to menu`);
                      } else if (activeModal === 'add-category' && newCategoryForm.name.trim()) {
                        setCategories((prev) => [...prev, { id: `cat_${Date.now()}`, name: newCategoryForm.name.trim(), description: newCategoryForm.description, visible: true, displayOrder: prev.length + 1 }]);
                        notify(`Added category ${newCategoryForm.name}`);
                      } else if (activeModal === 'add-table' && newTableForm.number.trim()) {
                        setTables((prev) => [...prev, { id: `t_${Date.now()}`, number: newTableForm.number.trim(), zone: newTableForm.zone, seats: newTableForm.seats, status: 'available', assignedWaiterId: waiters[0]?.id || 'st3', guestCount: 0, occupiedMins: 0, currentAmount: 0, qrActive: true, qrCreatedAt: new Date().toISOString().slice(0, 10) }]);
                        notify(`Added table ${newTableForm.number}`);
                      } else if (activeModal === 'add-staff' && newStaffForm.name.trim()) {
                        setStaff((prev) => [{ id: `st_${Date.now()}`, employeeId: `EMP-${111 + prev.length}`, name: newStaffForm.name.trim(), role: newStaffForm.role, status: 'On Duty', shift: newStaffForm.shift, phone: newStaffForm.phone || '+91 98140 00000', email: 'staff@scanza.demo', zone: newStaffForm.zone, joinedDate: new Date().toISOString().slice(0, 10), attendancePct: 100, performanceScore: 90 }, ...prev]);
                        notify(`Added ${newStaffForm.name} to staff`);
                      } else if (activeModal === 'add-reservation' && newResForm.guestName.trim()) {
                        setReservations((prev) => [{ id: `res_${Date.now()}`, guestName: newResForm.guestName.trim(), phone: newResForm.phone || '+91 98000 00000', partySize: newResForm.partySize, timeSlot: newResForm.timeSlot, dateLabel: 'Today', zone: newResForm.zone, tableNumber: newResForm.tableNumber, status: 'Confirmed', notes: newResForm.notes }, ...prev]);
                        notify(`Booked table for ${newResForm.guestName}`);
                      } else if (activeModal === 'add-customer' && newCustForm.name.trim()) {
                        setCustomers((prev) => [{ id: `c_${Date.now()}`, name: newCustForm.name.trim(), phone: newCustForm.phone || '+91 98000 00000', email: newCustForm.email || 'guest@scanza.demo', totalOrders: 0, totalSpent: 0, lastVisit: 'Just added', favoriteItems: [], loyaltyPoints: 50, tier: 'Bronze', status: 'New', notes: newCustForm.notes }, ...prev]);
                        notify(`Added customer ${newCustForm.name}`);
                      } else if (activeModal === 'add-inventory' && newInvForm.name.trim()) {
                        setInventory((prev) => [{ id: `inv_${Date.now()}`, ...newInvForm, maxStock: newInvForm.quantity * 3, lastUpdated: 'Just now' }, ...prev]);
                        notify(`Added ${newInvForm.name} to inventory`);
                      } else if (activeModal === 'add-supplier' && newSupForm.company.trim()) {
                        setSuppliers((prev) => [{ id: `sup_${Date.now()}`, name: newSupForm.name || 'Account Manager', company: newSupForm.company.trim(), phone: newSupForm.phone || '+91 98000 00000', email: newSupForm.email || 'vendor@scanza.demo', products: ['General Supplies'], lastOrderDate: 'New', lastOrderAmount: 0, paymentStatus: 'Settled' }, ...prev]);
                        notify(`Added supplier ${newSupForm.company}`);
                      } else if (activeModal === 'add-campaign' && newCmpForm.name.trim()) {
                        setCampaigns((prev) => [{ id: `cmp_${Date.now()}`, name: newCmpForm.name.trim(), code: newCmpForm.code || 'PROMO10', type: newCmpForm.type, valueLabel: newCmpForm.valueLabel, status: 'Active', reach: 0, ordersGenerated: 0, revenueGenerated: 0, redemptionRate: 0, validUntil: newCmpForm.validUntil }, ...prev]);
                        notify(`Launched campaign ${newCmpForm.name}`);
                      } else if (activeModal === 'add-restaurant' && newRestForm.name.trim()) {
                        const slug = newRestForm.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
                        const created: RestaurantProfile = {
                          ...activeRestaurant,
                          id: `rest_${Date.now()}`,
                          slug,
                          name: newRestForm.name.trim(),
                          monogram: getInitials(newRestForm.name.trim()),
                          location: newRestForm.location || 'India',
                          managerName: newRestForm.managerName || 'Store Manager',
                          status: 'open',
                        };
                        setRestaurants((prev) => [...prev, created]);
                        setActiveRestaurantId(created.id);
                        notify(`Created & switched to ${created.name}`);
                      }
                      setActiveModal(null);
                    }}
                  >
                    Save
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Confirmation Dialog (Replaces browser confirm()) */}
      <AnimatePresence>
        {confirmDialog && (
          <motion.div className="os-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setConfirmDialog(null)}>
            <motion.div className="os-modal" style={{ maxWidth: 420 }} initial={{ scale: 0.96 }} animate={{ scale: 1 }} exit={{ scale: 0.96 }} onClick={(e) => e.stopPropagation()}>
              <div className="os-modal-head">
                <h3 className="os-card-title">{confirmDialog.title}</h3>
                <button type="button" className="os-header-icon-btn" onClick={() => setConfirmDialog(null)}><X size={16} /></button>
              </div>
              <div className="os-modal-body">
                <p style={{ margin: 0, color: 'var(--os-text-soft)' }}>{confirmDialog.description}</p>
              </div>
              <div className="os-modal-foot">
                <button type="button" className="os-btn" onClick={() => setConfirmDialog(null)}>Cancel</button>
                <button
                  type="button"
                  className="os-btn os-btn-danger"
                  onClick={() => {
                    confirmDialog.onConfirm();
                    setConfirmDialog(null);
                  }}
                >
                  {confirmDialog.confirmLabel}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast Feedback */}
      <AnimatePresence>
        {toast && (
          <motion.div className="os-toast" role="status" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }}>
            <Check size={15} color="#C6FF6B" />
            <span>{toast}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default RestaurantDashboard;