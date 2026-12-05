import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FC, ReactNode } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  Boxes,
  Brain,
  Calendar,
  CheckCircle2,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  CreditCard,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Grid,
  HelpCircle,
  LayoutDashboard,
  LifeBuoy,
  Megaphone,
  Menu as MenuIcon,
  MessageSquare,
  Plug,
  QrCode,
  Receipt,
  Search,
  Settings,
  Sparkles,
  Truck,
  User,
  UserCheck,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { Link, useNavigate } from 'react-router-dom';
import { ScanzaLogo } from '../components/ScanzaLogo';
import { SubscriptionGate } from '../components/SubscriptionGate';
import { buildTableQrPath } from '../services/qrService';
import { buildRestaurantRoute, canAccessDashboardSection, canAccessRoute } from '../services/permissions';
import { checkSubscriptionEntitlement } from '../services/plansService';
import { useScanzaStore } from '../store/scanzaStore';
import { downloadCSV, formatINR, getInitials } from '../utils/scanzaFormatters';
import type {
  DateRangeKey,
  NavSectionId,
  OrderStatus,
  TableZone,
} from '../types/scanza';
import {
  AnalyticsView,
  CommandCenterView,
  ForecastingView,
  LiveOperationsView,
  ScanzaAiView,
} from './components/OverviewViews';
import {
  KitchenDisplayView,
  OrdersView,
  ReservationsView,
  StaffView,
  TablesView,
  WaitersView,
} from './components/OperationsViews';
import {
  CustomersView,
  MenuManagementView,
  QrManagementView,
  ReviewsView,
} from './components/RestaurantViews';
import {
  BillingView,
  InventoryView,
  LoyaltyView,
  MarketingView,
  PaymentsView,
  SuppliersView,
} from './components/BusinessViews';
import {
  ActivityLogsView,
  IntegrationsView,
  SettingsView,
} from './components/AdminViews';
import {
  ReportsExportsView,
  SubscriptionManagementView,
  SupportTicketsView,
} from './components/SubscriptionAndSupportViews';
import {
  CommandPaletteModal,
  EntityFormModal,
  NotificationsDrawer,
  OrderDetailDrawer,
  TableDetailDrawer,
} from './components/DashboardDrawers';
import type { ModalKind } from './components/DashboardDrawers';
import './RestaurantDashboard.css';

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
      { id: 'analytics', label: 'Analytics', icon: <BarChart3 size={17} /> },
      { id: 'reports', label: 'Reports & CSV', icon: <FileSpreadsheet size={17} /> },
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
      { id: 'subscription', label: 'Subscription & Plan', icon: <CreditCard size={17} /> },
      { id: 'integrations', label: 'Integrations', icon: <Plug size={17} /> },
      { id: 'activity-logs', label: 'Activity Logs', icon: <FileText size={17} /> },
      { id: 'settings', label: 'Settings', icon: <Settings size={17} /> },
      { id: 'support', label: 'Help & Support', icon: <LifeBuoy size={17} /> },
    ],
  },
];

const RANGE_MULTIPLIER: Record<DateRangeKey, number> = {
  today: 1,
  yesterday: 0.92,
  '7d': 6.4,
  '30d': 26.5,
  month: 24.8,
};

export const RestaurantDashboard: FC = () => {
  const navigate = useNavigate();
  const {
    state,
    activeRestaurant,
    getCategoriesForRestaurant,
    getMenuItemsForRestaurant,
    getTablesForRestaurant,
    getOrdersForRestaurant,
    getServiceRequestsForRestaurant,
    getStaffForRestaurant,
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
    createManualOrder,
    updateOrderStatus,
    toggleOrderItemKitchenDone,
    tickOrderElapsedTimes,
    settleOrderBill,
    acknowledgeServiceRequest,
    toggleMenuItemAvailability,
    duplicateMenuItem,
    deleteMenuItem,
    addMenuItem,
    updateMenuItem,
    addCategory,
    updateCategory,
    deleteCategory,
    updateTable,
    addTable,
    deleteTable,
    regenerateTableQr,
    toggleAllTableQrs,
    updateRestaurant,
    updateRestaurantStatus,
    addRestaurant,
    addStaffMember,
    toggleStaffShift,
    addReservation,
    updateReservationStatus,
    addCustomer,
    awardCustomerPoints,
    replyToReview,
    toggleReviewResolved,
    toggleReviewFlagged,
    activateSubscription,
    cancelSubscription,
    renewSubscription,
    submitSupportTicket,
    refundTransaction,
    addInventoryItem,
    adjustInventoryQuantity,
    addSupplier,
    addCampaign,
    toggleCampaignStatus,
    toggleIntegration,
    markNotificationRead,
    markAllNotificationsRead,
    resetDemoWorkspace,
    signOutDemo,
  } = useScanzaStore();

  const [activeNav, setActiveNav] = useState<NavSectionId>('command-center');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dateRange, setDateRange] = useState<DateRangeKey>('today');

  const [ordersSearch, setOrdersSearch] = useState('');
  const [ordersStatusFilter, setOrdersStatusFilter] = useState<'all' | OrderStatus>('all');
  const [zoneFilter, setZoneFilter] = useState<'All' | TableZone>('All');

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<ModalKind>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMsg(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3200);
  }, []);

  const currentSubscription = getSubscriptionForRestaurant(activeRestaurant.id);
  const subscriptionEntitlement = useMemo(
    () =>
      checkSubscriptionEntitlement({
        restaurant: activeRestaurant,
        subscription: currentSubscription,
        feature: 'general',
        plans: state.subscriptionPlans,
      }),
    [activeRestaurant, currentSubscription, state.subscriptionPlans]
  );
  const canCreateOperationalResources = subscriptionEntitlement.allowed;

  const openModalGuarded = useCallback(
    (kind: ModalKind) => {
      if (
        kind &&
        ['add-order', 'add-menu-item', 'add-category', 'add-table'].includes(kind) &&
        !canCreateOperationalResources
      ) {
        setActiveNav('subscription');
        showToast('Active subscription required to create or manage operational resources.');
        return;
      }
      setActiveModal(kind);
    },
    [canCreateOperationalResources, showToast]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setCommandOpen(false);
        setNotificationsOpen(false);
        setSelectedOrderId(null);
        setSelectedTableId(null);
        setActiveModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const restaurantCategories = useMemo(
    () => getCategoriesForRestaurant(activeRestaurant.id),
    [getCategoriesForRestaurant, activeRestaurant.id]
  );
  const restaurantMenuItems = useMemo(
    () => getMenuItemsForRestaurant(activeRestaurant.id),
    [getMenuItemsForRestaurant, activeRestaurant.id]
  );
  const restaurantTables = useMemo(
    () => getTablesForRestaurant(activeRestaurant.id),
    [getTablesForRestaurant, activeRestaurant.id]
  );
  const restaurantOrders = useMemo(
    () => getOrdersForRestaurant(activeRestaurant.id),
    [getOrdersForRestaurant, activeRestaurant.id]
  );
  const restaurantServiceRequests = useMemo(
    () => getServiceRequestsForRestaurant(activeRestaurant.id),
    [getServiceRequestsForRestaurant, activeRestaurant.id]
  );
  const restaurantStaff = useMemo(
    () => getStaffForRestaurant(activeRestaurant.id),
    [getStaffForRestaurant, activeRestaurant.id]
  );
  const restaurantReservations = useMemo(
    () => getReservationsForRestaurant(activeRestaurant.id),
    [getReservationsForRestaurant, activeRestaurant.id]
  );
  const restaurantCustomers = useMemo(
    () => getCustomersForRestaurant(activeRestaurant.id),
    [getCustomersForRestaurant, activeRestaurant.id]
  );
  const restaurantReviews = useMemo(
    () => getReviewsForRestaurant(activeRestaurant.id),
    [getReviewsForRestaurant, activeRestaurant.id]
  );
  const restaurantInventory = useMemo(
    () => getInventoryForRestaurant(activeRestaurant.id),
    [getInventoryForRestaurant, activeRestaurant.id]
  );
  const restaurantSuppliers = useMemo(
    () => getSuppliersForRestaurant(activeRestaurant.id),
    [getSuppliersForRestaurant, activeRestaurant.id]
  );
  const restaurantTransactions = useMemo(
    () => getTransactionsForRestaurant(activeRestaurant.id),
    [getTransactionsForRestaurant, activeRestaurant.id]
  );
  const restaurantCampaigns = useMemo(
    () => getCampaignsForRestaurant(activeRestaurant.id),
    [getCampaignsForRestaurant, activeRestaurant.id]
  );
  const restaurantNotifications = useMemo(
    () => getNotificationsForRestaurant(activeRestaurant.id),
    [getNotificationsForRestaurant, activeRestaurant.id]
  );
  const restaurantActivityLogs = useMemo(
    () => getActivityLogsForRestaurant(activeRestaurant.id),
    [getActivityLogsForRestaurant, activeRestaurant.id]
  );
  const restaurantIntegrations = useMemo(
    () => getIntegrationsForRestaurant(activeRestaurant.id),
    [getIntegrationsForRestaurant, activeRestaurant.id]
  );

  const visibleNavGroups = useMemo(
    () =>
      NAV_GROUPS.map((g) => ({
        ...g,
        items: g.items.filter((item) =>
          canAccessDashboardSection(state.authSession.role, item.id)
        ),
      })).filter((g) => g.items.length > 0),
    [state.authSession.role]
  );

  const visibleNavItems = useMemo(
    () =>
      visibleNavGroups.flatMap((g) =>
        g.items.map((item) => ({ id: item.id, label: item.label, group: g.label }))
      ),
    [visibleNavGroups]
  );

  const unreadCount = useMemo(
    () => restaurantNotifications.filter((n) => !n.read).length,
    [restaurantNotifications]
  );
  const activeOrdersCount = useMemo(
    () =>
      restaurantOrders.filter((o) =>
        ['new', 'accepted', 'preparing', 'ready'].includes(o.status)
      ).length,
    [restaurantOrders]
  );
  const lowStockCount = useMemo(
    () => restaurantInventory.filter((i) => i.quantity <= i.minStock).length,
    [restaurantInventory]
  );

  const selectedOrder = useMemo(
    () => restaurantOrders.find((o) => o.id === selectedOrderId) || null,
    [restaurantOrders, selectedOrderId]
  );
  const selectedTable = useMemo(
    () => restaurantTables.find((t) => t.id === selectedTableId) || null,
    [restaurantTables, selectedTableId]
  );

  const navBadges: Partial<Record<NavSectionId, number>> = {
    orders: activeOrdersCount,
    kitchen: restaurantOrders.filter((o) =>
      ['new', 'accepted', 'preparing', 'ready'].includes(o.status)
    ).length,
    inventory: lowStockCount,
  };

  const handleExportSummary = () => {
    downloadCSV(
      `${activeRestaurant.slug}-orders.csv`,
      ['Order #', 'Table', 'Guest', 'Type', 'Status', 'Payment', 'Total'],
      restaurantOrders.map((o) => [
        o.orderNumber,
        o.tableNumber,
        o.customerName,
        o.orderType,
        o.status,
        `${o.paymentStatus} (${o.paymentMethod})`,
        o.total,
      ])
    );
    showToast('Exported order summary CSV.');
  };

  const handleNavClick = (id: NavSectionId) => {
    setActiveNav(id);
    setMobileMenuOpen(false);
  };

  const renderActiveView = () => {
    switch (activeNav) {
      case 'command-center':
        return (
          <CommandCenterView
            activeRestaurant={activeRestaurant}
            dateRange={dateRange}
            setDateRange={setDateRange}
            orders={restaurantOrders}
            tables={restaurantTables}
            menuItems={restaurantMenuItems}
            serviceRequests={restaurantServiceRequests}
            customers={restaurantCustomers}
            reviews={restaurantReviews}
            inventory={restaurantInventory}
            staff={restaurantStaff}
            rangeMultiplier={RANGE_MULTIPLIER[dateRange]}
            canCreateOrders={canCreateOperationalResources}
            setActiveNav={setActiveNav}
            onOpenNewOrderModal={() => openModalGuarded('add-order')}
            onSelectOrder={setSelectedOrderId}
            onUpdateRestaurantStatus={(id, st) => {
              updateRestaurantStatus(id, st);
              showToast(`Outlet status set to ${st}.`);
            }}
            onUpdateOrderStatus={(id, st) => {
              updateOrderStatus(id, st, state.authSession.name);
              showToast(`Order updated to ${st}.`);
            }}
            onAcknowledgeRequest={(reqId) => {
              acknowledgeServiceRequest(reqId);
              showToast('Guest request acknowledged.');
            }}
            onExportSummary={handleExportSummary}
            onNotify={showToast}
          />
        );
      case 'live-operations':
        return (
          <LiveOperationsView
            activeRestaurant={activeRestaurant}
            dateRange={dateRange}
            setDateRange={setDateRange}
            orders={restaurantOrders}
            tables={restaurantTables}
            menuItems={restaurantMenuItems}
            serviceRequests={restaurantServiceRequests}
            customers={restaurantCustomers}
            reviews={restaurantReviews}
            inventory={restaurantInventory}
            staff={restaurantStaff}
            rangeMultiplier={RANGE_MULTIPLIER[dateRange]}
            canCreateOrders={canCreateOperationalResources}
            setActiveNav={setActiveNav}
            onOpenNewOrderModal={() => openModalGuarded('add-order')}
            onSelectOrder={setSelectedOrderId}
            onUpdateRestaurantStatus={updateRestaurantStatus}
            onUpdateOrderStatus={(id, st) => {
              updateOrderStatus(id, st, state.authSession.name);
              showToast(`Order moved to ${st}.`);
            }}
            onAcknowledgeRequest={(reqId) => {
              acknowledgeServiceRequest(reqId);
              showToast('Guest service call resolved.');
            }}
            onExportSummary={handleExportSummary}
            onNotify={showToast}
          />
        );
      case 'analytics':
        return (
          <AnalyticsView
            activeRestaurant={activeRestaurant}
            dateRange={dateRange}
            setDateRange={setDateRange}
            orders={restaurantOrders}
            menuItems={restaurantMenuItems}
            onExportSummary={handleExportSummary}
          />
        );
      case 'orders':
        return (
          <OrdersView
            restaurantSlug={activeRestaurant.slug}
            orders={restaurantOrders}
            search={ordersSearch}
            setSearch={setOrdersSearch}
            statusFilter={ordersStatusFilter}
            setStatusFilter={setOrdersStatusFilter}
            onSelectOrder={setSelectedOrderId}
            canCreateOrders={canCreateOperationalResources}
            onOpenNewOrder={() => openModalGuarded('add-order')}
            onUpdateStatus={(id, st) => {
              updateOrderStatus(id, st, state.authSession.name);
              showToast(`Order updated to ${st}.`);
            }}
            subscriptionGateNode={
              <SubscriptionGate
                restaurantId={activeRestaurant.id}
                feature="ordering"
                compact
                onOpenBilling={() => setActiveNav('subscription')}
              >
                {null}
              </SubscriptionGate>
            }
          />
        );
      case 'kitchen':
        return (
          <KitchenDisplayView
            restaurantSlug={activeRestaurant.slug}
            orders={restaurantOrders}
            onUpdateStatus={(id, st) => {
              updateOrderStatus(id, st, 'Kitchen Display');
              showToast(`Ticket updated to ${st}.`);
            }}
            onToggleLineDone={toggleOrderItemKitchenDone}
            onTickTimer={() => {
              tickOrderElapsedTimes();
              showToast('Ticket timers +1m.');
            }}
          />
        );
      case 'tables':
        return (
          <SubscriptionGate
            restaurantId={activeRestaurant.id}
            feature="tables"
            onOpenBilling={() => setActiveNav('subscription')}
          >
            <TablesView
              activeRestaurant={activeRestaurant}
              tables={restaurantTables}
              staff={restaurantStaff}
              zoneFilter={zoneFilter}
              setZoneFilter={setZoneFilter}
              onSelectTable={setSelectedTableId}
              onOpenAddTable={() => setActiveModal('add-table')}
              onToggleTableActive={(id, nextActive) => {
                updateTable(id, { isActive: nextActive, qrActive: nextActive });
                showToast(`Table marked ${nextActive ? 'active' : 'inactive (QR disabled)'}.`);
              }}
              onDeleteTable={(id) => {
                deleteTable(id);
                showToast('Table removed.');
              }}
            />
          </SubscriptionGate>
        );
      case 'reservations':
        return (
          <ReservationsView
            reservations={restaurantReservations}
            onOpenAddReservation={() => setActiveModal('add-reservation')}
            onUpdateStatus={(id, st) => {
              updateReservationStatus(id, st);
              showToast(`Reservation marked ${st}.`);
            }}
          />
        );
      case 'waiters':
        return (
          <WaitersView
            restaurantSlug={activeRestaurant.slug}
            staff={restaurantStaff}
            tables={restaurantTables}
            serviceRequests={restaurantServiceRequests}
            onAcknowledgeRequest={(id) => {
              acknowledgeServiceRequest(id);
              showToast('Table call marked handled.');
            }}
          />
        );
      case 'staff':
        return (
          <StaffView
            restaurantSlug={activeRestaurant.slug}
            staff={restaurantStaff}
            onOpenAddStaff={() => setActiveModal('add-staff')}
            onToggleShift={(id) => {
              toggleStaffShift(id);
              showToast('Staff duty status updated.');
            }}
          />
        );
      case 'menu':
        return (
          <SubscriptionGate
            restaurantId={activeRestaurant.id}
            feature="menu"
            onOpenBilling={() => setActiveNav('subscription')}
          >
            <MenuManagementView
              activeRestaurant={activeRestaurant}
              categories={restaurantCategories}
              menuItems={restaurantMenuItems}
              onToggleAvailability={(id) => {
                toggleMenuItemAvailability(id);
                showToast('Live QR menu availability updated.');
              }}
              onDuplicateItem={(id) => {
                duplicateMenuItem(id);
                showToast('Dish duplicated.');
              }}
              onDeleteItem={(id) => {
                deleteMenuItem(id);
                showToast('Dish removed from menu.');
              }}
              onUpdateMenuItem={(id, patch) => {
                updateMenuItem(id, patch);
                showToast('Menu dish updated.');
              }}
              onUpdateCategory={(id, patch) => {
                updateCategory(id, patch);
                showToast('Category updated.');
              }}
              onDeleteCategory={(id) => {
                deleteCategory(id);
                showToast('Category removed.');
              }}
              onOpenAddCategory={() => setActiveModal('add-category')}
              onOpenAddMenuItem={() => setActiveModal('add-menu-item')}
            />
          </SubscriptionGate>
        );
      case 'qr':
        return (
          <SubscriptionGate
            restaurantId={activeRestaurant.id}
            feature="qr"
            onOpenBilling={() => setActiveNav('subscription')}
          >
            <QrManagementView
              activeRestaurant={activeRestaurant}
              tables={restaurantTables}
              onToggleTableQr={(id) => {
                const target = restaurantTables.find((t) => t.id === id);
                if (target && target.isActive !== false) {
                  updateTable(id, { qrActive: !target.qrActive });
                }
              }}
              onRegenerateTableQr={(id) => regenerateTableQr(id)}
              onToggleAllQrs={() => {
                toggleAllTableQrs(activeRestaurant.id);
                showToast('Toggled QR active state across active tables.');
              }}
              onNotify={showToast}
            />
          </SubscriptionGate>
        );
      case 'customers':
        return (
          <CustomersView
            customers={restaurantCustomers}
            onOpenAddCustomer={() => setActiveModal('add-customer')}
            onAwardPoints={(id, pts) => {
              awardCustomerPoints(id, pts);
              showToast(`Awarded +${pts} loyalty points.`);
            }}
          />
        );
      case 'reviews':
        return (
          <ReviewsView
            reviews={restaurantReviews}
            onReply={(id, reply) => {
              replyToReview(id, reply);
              showToast('Reply published.');
            }}
            onToggleResolved={toggleReviewResolved}
            onToggleFlagged={toggleReviewFlagged}
          />
        );
      case 'payments':
        return (
          <PaymentsView
            transactions={restaurantTransactions}
            onRefund={(id) => {
              refundTransaction(id);
              showToast('Transaction marked refunded.');
            }}
            onExportPayments={() => {
              downloadCSV(
                `${activeRestaurant.slug}-payments.csv`,
                ['Reference', 'Order #', 'Customer', 'Table', 'Method', 'Amount', 'Status'],
                restaurantTransactions.map((t) => [
                  t.reference,
                  t.orderNumber,
                  t.customerName,
                  t.tableNumber,
                  t.method,
                  t.amount,
                  t.status,
                ])
              );
              showToast('Exported payment ledger.');
            }}
          />
        );
      case 'billing':
        return (
          <BillingView
            orders={restaurantOrders}
            onSettleBill={(id, disc, method) => {
              settleOrderBill(id, disc, method);
              showToast('Check settled and ledger updated.');
            }}
          />
        );
      case 'inventory':
        return (
          <InventoryView
            inventory={restaurantInventory}
            onOpenAddInventory={() => setActiveModal('add-inventory')}
            onAdjustQuantity={(id, delta) => {
              adjustInventoryQuantity(id, delta);
              showToast('Inventory adjusted.');
            }}
          />
        );
      case 'suppliers':
        return (
          <SuppliersView
            suppliers={restaurantSuppliers}
            onOpenAddSupplier={() => setActiveModal('add-supplier')}
          />
        );
      case 'marketing':
        return (
          <MarketingView
            campaigns={restaurantCampaigns}
            onOpenAddCampaign={() => setActiveModal('add-campaign')}
            onToggleCampaign={(id) => {
              toggleCampaignStatus(id);
              showToast('Campaign status toggled.');
            }}
          />
        );
      case 'loyalty':
        return (
          <LoyaltyView
            customers={restaurantCustomers}
            onAwardPoints={(id, pts) => {
              awardCustomerPoints(id, pts);
              showToast(`Gifted +${pts} loyalty points.`);
            }}
          />
        );
      case 'scanza-ai':
        return (
          <ScanzaAiView
            activeRestaurant={activeRestaurant}
            inventory={restaurantInventory}
            reviews={restaurantReviews}
            orders={restaurantOrders}
            onNotify={showToast}
          />
        );
      case 'forecasting':
        return <ForecastingView activeRestaurant={activeRestaurant} orders={restaurantOrders} />;
      case 'integrations':
        return (
          <IntegrationsView
            integrations={restaurantIntegrations}
            onToggleIntegration={(id) => {
              toggleIntegration(id);
              showToast('Integration status updated.');
            }}
          />
        );
      case 'activity-logs':
        return <ActivityLogsView logs={restaurantActivityLogs} />;
      case 'subscription':
        return (
          <SubscriptionManagementView
            activeRestaurant={activeRestaurant}
            subscription={getSubscriptionForRestaurant(activeRestaurant.id)}
            plans={state.subscriptionPlans}
            invoices={state.subscriptionInvoices}
            onActivatePlan={(planId, cycle, trial) => {
              activateSubscription(activeRestaurant.id, planId, cycle, trial);
              showToast(`${planId.toUpperCase()} subscription updated.`);
            }}
            onCancelSubscription={() => {
              cancelSubscription(activeRestaurant.id);
              showToast('Subscription cancelled.');
            }}
            onRenewSubscription={() => {
              renewSubscription(activeRestaurant.id);
              showToast('Subscription renewed & workspace unlocked.');
            }}
          />
        );
      case 'reports':
        return (
          <ReportsExportsView
            activeRestaurant={activeRestaurant}
            orders={restaurantOrders}
            menuItems={restaurantMenuItems}
            transactions={restaurantTransactions}
            onNotify={showToast}
          />
        );
      case 'support':
        return (
          <SupportTicketsView
            activeRestaurant={activeRestaurant}
            tickets={state.supportTickets}
            onSubmitTicket={(input) => {
              submitSupportTicket({ restaurantId: activeRestaurant.id, ...input });
              showToast('Support ticket sent to Platform Admin.');
            }}
          />
        );
      case 'settings':
        return (
          <SettingsView
            activeRestaurant={activeRestaurant}
            onUpdateRestaurant={updateRestaurant}
            onResetWorkspace={() => {
              resetDemoWorkspace();
              showToast('Workspace reset to default seed data.');
            }}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div className="scanza-os-root">
      {mobileMenuOpen && (
        <div
          className="os-sidebar-mobile-backdrop"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside
        className={`os-sidebar ${sidebarCollapsed ? 'collapsed' : ''} ${
          mobileMenuOpen ? 'mobile-open' : ''
        }`}
      >
        <div className="os-brand-row">
          <Link
            to="/"
            className="os-brand-left"
            style={{ textDecoration: 'none' }}
            title="Back to SCANZA Website"
          >
            <ScanzaLogo
              variant="dark"
              size="sm"
              showWordmark={!sidebarCollapsed}
              subtitle={!sidebarCollapsed ? 'Restaurant OS' : undefined}
            />
          </Link>
          <button
            type="button"
            className="os-collapse-btn"
            onClick={() => setSidebarCollapsed((p) => !p)}
            aria-label="Toggle sidebar width"
          >
            {sidebarCollapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
          <button
            type="button"
            className="os-mobile-close-btn"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation drawer"
          >
            <X size={15} />
          </button>
        </div>

        <div className="os-switcher-wrap">
          <div
            className="os-switcher-btn"
            title="Tenant-isolated restaurant workspace"
          >
            <div className="os-rest-avatar">{activeRestaurant.monogram}</div>
            {!sidebarCollapsed && (
              <div className="os-rest-meta">
                <div className="os-rest-name">{activeRestaurant.name}</div>
                <div className="os-rest-loc">{activeRestaurant.location}</div>
              </div>
            )}
          </div>
        </div>

        <nav className="os-nav-scroll" aria-label="Dashboard sections">
          {visibleNavGroups.map((group) => (
            <div key={group.label} className="os-nav-group">
              {!sidebarCollapsed && <div className="os-nav-group-label">{group.label}</div>}
              {group.items.map((item) => {
                const badge = navBadges[item.id];
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`os-nav-item ${activeNav === item.id ? 'active' : ''}`}
                    onClick={() => handleNavClick(item.id)}
                    title={sidebarCollapsed ? item.label : undefined}
                  >
                    {item.icon}
                    {!sidebarCollapsed && <span>{item.label}</span>}
                    {!sidebarCollapsed && badge !== undefined && badge > 0 && (
                      <span className="os-nav-badge">{badge}</span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="os-sidebar-footer">
          <div className="os-user-avatar">{getInitials(state.authSession.name)}</div>
          {!sidebarCollapsed && (
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  fontSize: 13,
                  fontWeight: 600,
                  color: '#ffffff',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {state.authSession.name}
              </div>
              <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.78)' }}>
                {state.authSession.role} ·{' '}
                <button
                  type="button"
                  onClick={() => {
                    signOutDemo();
                    navigate('/login', { replace: true });
                  }}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: '#ef8478',
                    textDecoration: 'underline',
                    fontSize: 11,
                    fontWeight: 600,
                    padding: 0,
                  }}
                >
                  Sign out
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>

      <div className="os-main">
        <header className="os-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="os-icon-btn os-mobile-menu-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
            >
              <MenuIcon size={18} />
            </button>

            <button
              type="button"
              className="os-search-trigger"
              onClick={() => setCommandOpen(true)}
            >
              <Search size={14} />
              <span>Search orders, sections, or actions...</span>
              <span className="os-kbd">⌘K</span>
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <Link
              to={buildTableQrPath(activeRestaurant.slug, activeRestaurant.defaultTableNumber)}
              target="_blank"
              rel="noopener noreferrer"
              className="os-btn os-btn-sm"
              style={{ textDecoration: 'none' }}
            >
              <QrCode size={14} />
              <span className="os-header-quick-label">QR Menu</span>
              <ExternalLink size={12} />
            </Link>

            {canAccessRoute(state.authSession, '/waiter') && (
              <Link
                to={buildRestaurantRoute(activeRestaurant.slug, 'waiter')}
                className="os-btn os-btn-sm"
                style={{ textDecoration: 'none' }}
              >
                <Utensils size={14} />
                <span className="os-header-quick-label">Waiter</span>
              </Link>
            )}

            {canAccessRoute(state.authSession, '/staff') && (
              <Link
                to={buildRestaurantRoute(activeRestaurant.slug, 'staff')}
                className="os-btn os-btn-sm"
                style={{ textDecoration: 'none' }}
              >
                <Users size={14} />
                <span className="os-header-quick-label">Staff</span>
              </Link>
            )}

            {canAccessRoute(state.authSession, '/restaurant/kds') && (
              <Link
                to={buildRestaurantRoute(activeRestaurant.slug, 'kds')}
                className="os-btn os-btn-sm os-btn-primary"
                style={{ textDecoration: 'none' }}
              >
                <ChefHat size={14} />
                <span className="os-header-quick-label">KDS</span>
              </Link>
            )}

            <Link
              to={buildRestaurantRoute(activeRestaurant.slug, 'account')}
              className="os-icon-btn"
              aria-label="Account & Profile"
              title="Account & Profile"
            >
              <User size={16} />
            </Link>

            <button
              type="button"
              className="os-icon-btn"
              onClick={() => setNotificationsOpen(true)}
              aria-label="Open notifications"
              style={{ position: 'relative' }}
            >
              <Bell size={16} />
              {unreadCount > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: -4,
                    right: -4,
                    minWidth: 16,
                    height: 16,
                    borderRadius: 99,
                    background: 'var(--os-accent)',
                    border: '1px solid var(--os-accent-border)',
                    color: 'var(--os-text)',
                    fontSize: 10,
                    fontWeight: 800,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              className="os-icon-btn"
              onClick={() => setActiveModal('help')}
              aria-label="Keyboard shortcuts"
            >
              <HelpCircle size={16} />
            </button>
          </div>
        </header>

        <main className="os-content">{renderActiveView()}</main>
      </div>

      <AnimatePresence>
        {selectedOrder && (
          <OrderDetailDrawer
            order={selectedOrder}
            onClose={() => setSelectedOrderId(null)}
            onUpdateStatus={(id, st) => {
              updateOrderStatus(id, st, state.authSession.name);
              showToast(`Order moved to ${st}.`);
            }}
            onSettleBill={(id) => {
              settleOrderBill(id, 0, 'UPI');
              showToast('Bill marked paid.');
            }}
          />
        )}

        {selectedTable && (
          <TableDetailDrawer
            table={selectedTable}
            activeRestaurant={activeRestaurant}
            staff={restaurantStaff}
            onClose={() => setSelectedTableId(null)}
            onUpdateTable={(id, patch) => {
              updateTable(id, patch);
              showToast('Table details updated.');
            }}
          />
        )}

        {notificationsOpen && (
          <NotificationsDrawer
            notifications={restaurantNotifications}
            onClose={() => setNotificationsOpen(false)}
            onMarkAllRead={() => markAllNotificationsRead(activeRestaurant.id)}
            onSelectNotification={(n) => {
              markNotificationRead(n.id);
              if (n.targetNav) setActiveNav(n.targetNav);
              setNotificationsOpen(false);
            }}
          />
        )}

        {commandOpen && (
          <CommandPaletteModal
            navItems={visibleNavItems}
            orders={restaurantOrders}
            onClose={() => setCommandOpen(false)}
            onNavigate={setActiveNav}
            onOpenModal={openModalGuarded}
            onSelectOrder={setSelectedOrderId}
          />
        )}

        {activeModal && (
          <EntityFormModal
            activeModal={activeModal}
            activeRestaurant={activeRestaurant}
            categories={restaurantCategories}
            menuItems={restaurantMenuItems}
            onClose={() => setActiveModal(null)}
            onSubmitOrder={(payload) => {
              const created = createManualOrder({
                restaurantId: activeRestaurant.id,
                ...payload,
              });
              if (created) showToast(`Order ${created.orderNumber} created & sent to KDS.`);
            }}
            onSubmitMenuItem={(payload) => {
              addMenuItem({
                restaurantId: activeRestaurant.id,
                categoryId: payload.categoryId,
                name: payload.name,
                description: payload.description,
                image:
                  'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=900&q=80',
                price: payload.price,
                dietary: payload.dietary,
                available: true,
                bestseller: false,
                featured: false,
                prepTimeMins: 14,
                tags: ['Chef Special'],
                ingredients: ['Chef house blend'],
                allergens: [],
                customizations: [],
              });
              showToast(`Added ${payload.name} to live QR menu.`);
            }}
            onSubmitCategory={(name, desc) => {
              addCategory(activeRestaurant.id, name, desc);
              showToast(`Category "${name}" created.`);
            }}
            onSubmitTable={(number, zone, seats) => {
              addTable(activeRestaurant.id, { number, zone, seats });
              showToast(`Table ${number} added.`);
            }}
            onSubmitStaff={(name, role, phone, zone) => {
              addStaffMember({
                name,
                role,
                status: 'On Duty',
                shift: '11:00 AM - 08:00 PM',
                phone,
                email: `${name.toLowerCase().replace(/\s+/g, '.')}@scanza.app`,
                zone,
              });
              showToast(`${name} added to team.`);
            }}
            onSubmitReservation={(guestName, phone, partySize, timeSlot) => {
              addReservation({
                guestName,
                phone,
                partySize,
                timeSlot,
                zone: 'Main Dining',
                tableNumber: restaurantTables[0]?.number || 'T-01',
              });
              showToast(`Reservation booked for ${guestName}.`);
            }}
            onSubmitCustomer={(name, phone, email) => {
              addCustomer({ name, phone, email, notes: 'Added via Restaurant OS' });
              showToast(`Added ${name} to CRM.`);
            }}
            onSubmitInventory={(name, category, quantity, unit, minStock, unitCost) => {
              addInventoryItem({
                name,
                category,
                quantity,
                unit,
                unitCost,
                supplierName: restaurantSuppliers[0]?.company || 'Local Supplier',
                minStock,
                expiryDate: '2026-12-31',
              });
              showToast(`Added ${name} to inventory.`);
            }}
            onSubmitSupplier={(company, name, phone, email) => {
              addSupplier({ company, name, phone, email });
              showToast(`Supplier ${company} added.`);
            }}
            onSubmitCampaign={(name, code, type, valueLabel) => {
              addCampaign({
                name,
                code,
                type,
                valueLabel,
                validUntil: '2026-12-31',
              });
              showToast(`Campaign "${name}" created.`);
            }}
            onSubmitRestaurant={(name, location, cuisine, managerName) => {
              const created = addRestaurant({ name, location, cuisine, managerName });
              showToast(`Outlet "${created.name}" created & activated.`);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toastMsg && (
          <motion.div
            className="os-toast"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
          >
            <CheckCircle2 size={16} color="var(--os-green)" />
            <span>{toastMsg} · </span>
            <span style={{ color: 'var(--os-muted)', fontWeight: 500 }}>
              {formatINR(restaurantOrders[0]?.total ?? 0)} latest
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default RestaurantDashboard;
