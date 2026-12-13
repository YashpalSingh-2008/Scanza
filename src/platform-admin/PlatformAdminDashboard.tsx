import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  Archive,
  BarChart3,
  Building2,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Eye,
  Flag,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Megaphone,
  Menu,
  PackagePlus,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  Server,
  Settings,
  Shield,
  Sliders,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ScanzaLogo } from '../components/ScanzaLogo';
import { ConfirmDialog } from '../components/ui';
import { supabaseConfigState } from '../lib/supabase';
import { isSubscriptionActiveOrTrial } from '../services/plansService';
import { useScanzaStore } from '../store/scanzaStore';
import type {
  AddonConfig,
  PlatformAdminNavId,
  PlatformAnnouncement,
  PlatformOverviewRestaurant,
  ResourceLimitKey,
  SubscriptionFeatureKey,
  SubscriptionPlanConfig,
  SubscriptionStatus,
} from '../types/scanza';
import './PlatformAdminDashboard.css';

const ADMIN_NAV: { id: PlatformAdminNavId; label: string; icon: React.ReactNode }[] = [
  { id: 'overview', label: 'Platform Overview', icon: <LayoutDashboard size={16} /> },
  { id: 'restaurants', label: 'Restaurants', icon: <Building2 size={16} /> },
  { id: 'subscriptions', label: 'Subscriptions', icon: <CreditCard size={16} /> },
  { id: 'payments', label: 'Payments & Webhooks', icon: <ReceiptText size={16} /> },
  { id: 'plans', label: 'Plans & Pricing', icon: <Layers size={16} /> },
  { id: 'analytics', label: 'Platform Analytics', icon: <BarChart3 size={16} /> },
  { id: 'orders', label: 'Orders Overview', icon: <ClipboardList size={16} /> },
  { id: 'reviews', label: 'Reviews Moderation', icon: <Flag size={16} /> },
  { id: 'support', label: 'Support Requests', icon: <LifeBuoy size={16} /> },
  { id: 'announcements', label: 'Announcements', icon: <Megaphone size={16} /> },
  { id: 'activity-logs', label: 'Activity & Audit Logs', icon: <Activity size={16} /> },
  { id: 'settings', label: 'Platform Settings', icon: <Settings size={16} /> },
];

export default function PlatformAdminDashboard() {
  const navigate = useNavigate();
  const {
    state,
    realtimeStatus,
    platformOverview,
    platformAnnouncements,
    refreshPlatformOverview,
    adminManageAnnouncement,
    adminDeleteAnnouncement,
    subscriptionFeatures,
    planFeaturesMatrix,
    addonsCatalog,
    adminUpdatePlan,
    adminUpsertPlan,
    adminSetPlanFeatures,
    adminUpsertAddon,
    adminManageSubscription,
    adminUpdateSubscriptionStatus,
    adminToggleRestaurantSuspended,
    moderateReview,
    updateSupportTicket,
    updatePlatformSettings,
    signOutDemo,
  } = useScanzaStore();

  const [activeNav, setActiveNav] = useState<PlatformAdminNavId>('overview');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [subStatusFilter, setSubStatusFilter] = useState<string>('all');
  const [invoiceFilter, setInvoiceFilter] = useState<string>('all');
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [announcementForm, setAnnouncementForm] = useState({
    title: '',
    message: '',
    severity: 'info' as PlatformAnnouncement['severity'],
    targetAudience: 'all_restaurants' as PlatformAnnouncement['targetAudience'],
  });
  const [toast, setToast] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [selectedFeaturePlanId, setSelectedFeaturePlanId] = useState<string>('');
  const [showCreatePlanForm, setShowCreatePlanForm] = useState(false);
  const [newPlanForm, setNewPlanForm] = useState({
    slug: '',
    name: '',
    tagline: '',
    monthlyPriceInr: 1999,
    annualPriceInr: 19990,
    trialDays: 14,
    gracePeriodDays: 5,
    maxTables: 20,
    maxMonthlyOrders: 2500,
    maxStaff: 12,
  });
  const [showCreateAddonForm, setShowCreateAddonForm] = useState(false);
  const [newAddonForm, setNewAddonForm] = useState({
    slug: '',
    name: '',
    description: '',
    addonType: 'resource_capacity' as AddonConfig['addonType'],
    monthlyPriceInr: 499,
    annualPriceInr: 4990,
    maxStaffDelta: 5,
    maxOutletsDelta: 0,
    maxTablesDelta: 0,
  });
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    tone: 'danger' | 'warning' | 'primary';
    onConfirm: () => void | Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  useEffect(() => {
    document.title = 'Platform Admin · SCANZA';
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2800);
  };

  const openTicketsCount = useMemo(
    () => state.supportTickets.filter((t) => t.status !== 'resolved').length,
    [state.supportTickets]
  );

  const flaggedReviewsCount = useMemo(
    () => state.reviews.filter((r) => r.flagged || r.moderationStatus === 'flagged').length,
    [state.reviews]
  );

  const [mountNow] = useState(() => Date.now());
  const metrics = useMemo(() => {
    const ov = platformOverview?.summary;
    if (ov) {
      return ov;
    }
    const now = mountNow;
    const weekAhead = now + 7 * 24 * 60 * 60 * 1000;
    const activeSubs = state.subscriptions.filter((s) => isSubscriptionActiveOrTrial(s)).length;
    const paidSubs = state.subscriptions.filter((s) => s.status === 'active');
    const mrr = paidSubs.reduce((sum, s) => {
      const plan = state.subscriptionPlans.find((p) => p.id === s.planId);
      if (!plan) return sum;
      return sum + (s.billingCycle === 'annual' ? Math.round(plan.annualPriceInr / 12) : plan.monthlyPriceInr);
    }, 0);
    const totalGmv = state.orders
      .filter((o) => o.status !== 'cancelled')
      .reduce((sum, o) => sum + o.total, 0);
    const saasRevenue = state.subscriptionInvoices
      .filter((i) => i.status === 'Paid')
      .reduce((sum, i) => sum + i.amountInr, 0);

    return {
      totalRestaurants: state.restaurants.length,
      activeRestaurants: state.restaurants.filter((r) => !r.platformSuspended).length,
      trialRestaurants: state.subscriptions.filter((s) => s.status === 'trial').length,
      graceRestaurants: state.subscriptions.filter((s) => s.status === 'grace_period' || s.status === 'past_due').length,
      suspendedRestaurants: state.restaurants.filter((r) => r.platformSuspended).length,
      cancelledSubscriptions: state.subscriptions.filter((s) => s.status === 'cancelled').length,
      expiredSubscriptions: state.subscriptions.filter((s) => s.status === 'expired').length,
      activeSubscriptionsCount: paidSubs.length,
      expiringTrialsCount: state.subscriptions.filter((s) => {
        if (s.status !== 'trial' || !s.trialEndsAt) return false;
        const ts = new Date(s.trialEndsAt).getTime();
        return ts > now && ts <= weekAhead;
      }).length,
      newRegistrationsLast7Days: 0,
      newRegistrationsLast30Days: state.restaurants.length,
      totalUsers: state.staff.length + state.restaurants.length,
      activeStaffCount: state.staff.filter((s) => s.isActive).length,
      totalTables: state.tables.length,
      totalOrders: state.orders.filter((o) => o.status !== 'cancelled').length,
      restaurantSalesGmvInr: totalGmv,
      subscriptionRevenueInr: saasRevenue,
      mrrInr: mrr,
      renewalsCount: state.subscriptionInvoices.filter((i) => i.invoiceType === 'renewal' && i.status === 'Paid').length,
      failedPaymentsCount: state.subscriptionInvoices.filter((i) => i.status === 'Failed').length,
      pendingPaymentsCount: state.subscriptionInvoices.filter((i) => i.status === 'Pending').length,
      refundedPaymentsCount: state.subscriptionInvoices.filter((i) => i.status === 'Refunded').length,
      openSupportTicketsCount: openTicketsCount,
      totalWebhookEventsCount: 0,
      verifiedWebhookEventsCount: 0,
      activeSubs,
      verifiedOwnerEmail: state.authSession.email,
    };
  }, [
    mountNow,
    platformOverview,
    state.restaurants,
    state.subscriptions,
    state.subscriptionPlans,
    state.orders,
    state.subscriptionInvoices,
    state.staff,
    state.tables.length,
    state.authSession.email,
    openTicketsCount,
  ]);

  const overviewByRestaurant = useMemo(() => {
    const map = new Map<string, PlatformOverviewRestaurant>();
    (platformOverview?.restaurants || []).forEach((r) => map.set(r.id, r));
    return map;
  }, [platformOverview]);

  const allInvoices = useMemo(() => {
    const base = platformOverview?.invoices || state.subscriptionInvoices;
    if (invoiceFilter === 'all') return base;
    return base.filter((inv) => inv.status.toLowerCase() === invoiceFilter);
  }, [platformOverview, state.subscriptionInvoices, invoiceFilter]);

  const selectedRestaurant = useMemo(
    () => state.restaurants.find((r) => r.id === selectedRestaurantId) || null,
    [state.restaurants, selectedRestaurantId]
  );

  const selectedRestaurantOv = selectedRestaurant ? overviewByRestaurant.get(selectedRestaurant.id) : undefined;

  const handleRefreshOverview = async () => {
    setRefreshing(true);
    await refreshPlatformOverview();
    setRefreshing(false);
    showToast('Platform telemetry refreshed from backend.');
  };

  const filteredRestaurants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.restaurants.filter(
      (r) =>
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.location.toLowerCase().includes(q) ||
        r.slug.toLowerCase().includes(q)
    );
  }, [state.restaurants, search]);

  const getRestaurantName = (id: string) =>
    state.restaurants.find((r) => r.id === id)?.name || id;

  const handlePlanPriceSave = (
    plan: SubscriptionPlanConfig,
    monthly: number,
    annual: number,
    maxTables: string
  ) => {
    adminUpdatePlan(plan.id, {
      monthlyPriceInr: Math.max(0, monthly),
      annualPriceInr: Math.max(0, annual),
      maxTables: maxTables === '' ? null : Math.max(1, Number(maxTables)),
    });
    showToast(`Updated ${plan.name} plan configuration.`);
  };

  return (
    <div className="pa-root">
      {mobileOpen && (
        <div className="pa-backdrop" onClick={() => setMobileOpen(false)} aria-hidden="true" />
      )}

      <aside className={`pa-sidebar ${mobileOpen ? 'open' : ''}`} aria-label="Platform admin navigation">
        <div className="pa-brand-row">
          <Link to="/" style={{ textDecoration: 'none' }}>
            <ScanzaLogo variant="dark" size="sm" subtitle="Platform Admin" />
          </Link>
          <button
            type="button"
            className="pa-mobile-btn"
            onClick={() => setMobileOpen(false)}
            aria-label="Close sidebar"
          >
            <X size={16} />
          </button>
        </div>

        <nav className="pa-nav">
          {ADMIN_NAV.map((item) => {
            const badge =
              item.id === 'support'
                ? openTicketsCount
                : item.id === 'reviews'
                  ? flaggedReviewsCount
                  : undefined;
            return (
              <button
                key={item.id}
                type="button"
                className={`pa-nav-item ${activeNav === item.id ? 'active' : ''}`}
                onClick={() => {
                  setActiveNav(item.id);
                  setMobileOpen(false);
                }}
              >
                {item.icon}
                <span>{item.label}</span>
                {badge !== undefined && badge > 0 && <span className="pa-nav-badge">{badge}</span>}
              </button>
            );
          })}
        </nav>

        <div className="pa-sidebar-footer">
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {state.authSession.name}
            </div>
            <div style={{ fontSize: 11, opacity: 0.78 }}>{state.authSession.email}</div>
          </div>
          <button
            type="button"
            className="pa-btn"
            style={{ padding: '7px 10px' }}
            onClick={() => {
              signOutDemo();
              navigate('/login', { replace: true });
            }}
            aria-label="Sign out of Platform Admin"
          >
            <LogOut size={14} />
          </button>
        </div>
      </aside>

      <div className="pa-main">
        <header className="pa-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="pa-mobile-btn"
              onClick={() => setMobileOpen(true)}
              aria-label="Open platform navigation"
            >
              <Menu size={18} />
            </button>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, color: 'var(--color-text-primary)' }}>
              <Shield size={16} color="var(--color-primary)" />
              SCANZA SaaS Operator Console
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {toast && (
              <span className="pa-pill active" role="status">
                <CheckCircle2 size={13} /> {toast}
              </span>
            )}
            <button
              type="button"
              className="pa-btn"
              onClick={() => void handleRefreshOverview()}
              disabled={refreshing}
            >
              <RefreshCw size={14} /> {refreshing ? 'Refreshing...' : 'Refresh Live Metrics'}
            </button>
          </div>
        </header>

        <main className="pa-content">
          {activeNav === 'overview' && (
            <>
              <div className="pa-page-head">
                <div>
                  <h1>Platform Overview</h1>
                  <p>
                    Private Founder Control Center · Verified Owner:{' '}
                    <strong>{metrics.verifiedOwnerEmail || state.authSession.email}</strong>
                  </p>
                </div>
                <span className="pa-pill active">
                  <Server size={13} />{' '}
                  {supabaseConfigState.isConfigured ? `Supabase Live · Realtime ${realtimeStatus}` : 'Local Test Mode'}
                </span>
              </div>

              <div className="pa-kpi-grid">
                <div className="pa-card">
                  <div className="pa-kpi-lbl">Registered Restaurants</div>
                  <div className="pa-kpi-val">{metrics.totalRestaurants}</div>
                  <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                    {metrics.activeRestaurants} active · {metrics.trialRestaurants} trial · {metrics.suspendedRestaurants} suspended
                  </div>
                </div>
                <div className="pa-card">
                  <div className="pa-kpi-lbl">SCANZA Subscription Revenue</div>
                  <div className="pa-kpi-val">₹{Math.round(metrics.subscriptionRevenueInr).toLocaleString('en-IN')}</div>
                  <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                    MRR ₹{Math.round(metrics.mrrInr).toLocaleString('en-IN')} · {metrics.activeSubscriptionsCount} paid subs
                  </div>
                </div>
                <div className="pa-card">
                  <div className="pa-kpi-lbl">Restaurant Sales GMV</div>
                  <div className="pa-kpi-val">₹{Math.round(metrics.restaurantSalesGmvInr).toLocaleString('en-IN')}</div>
                  <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                    {metrics.totalOrders} customer orders processed across tenants
                  </div>
                </div>
                <div className="pa-card">
                  <div className="pa-kpi-lbl">Users, Staff &amp; Payments</div>
                  <div className="pa-kpi-val">{metrics.totalUsers} users</div>
                  <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                    {metrics.activeStaffCount} active staff · {metrics.failedPaymentsCount} failed · {metrics.pendingPaymentsCount} pending
                  </div>
                </div>
              </div>

              <div className="pa-kpi-grid-compact">
                <div className="pa-card">
                  <div className="pa-kpi-lbl">Renewals &amp; Expiring Trials</div>
                  <strong style={{ fontSize: 16 }}>
                    {metrics.renewalsCount} renewals · {metrics.expiringTrialsCount} expiring (7d)
                  </strong>
                </div>
                <div className="pa-card">
                  <div className="pa-kpi-lbl">Cancelled / Grace Subs</div>
                  <strong style={{ fontSize: 16 }}>
                    {metrics.cancelledSubscriptions} cancelled · {metrics.graceRestaurants} grace/past-due
                  </strong>
                </div>
                <div className="pa-card">
                  <div className="pa-kpi-lbl">New Registrations</div>
                  <strong style={{ fontSize: 16 }}>
                    {metrics.newRegistrationsLast7Days} (7d) · {metrics.newRegistrationsLast30Days} (30d)
                  </strong>
                </div>
                <div className="pa-card">
                  <div className="pa-kpi-lbl">Webhook &amp; Support Queue</div>
                  <strong style={{ fontSize: 16 }}>
                    {metrics.verifiedWebhookEventsCount}/{metrics.totalWebhookEventsCount} webhooks · {openTicketsCount} open tickets
                  </strong>
                </div>
              </div>

              <div className="pa-grid-2">
                <div className="pa-card">
                  <h2 style={{ margin: '0 0 12px', fontSize: 16, color: 'var(--color-text-primary)' }}>
                    Tenant Subscription Health
                  </h2>
                  <div className="pa-table-wrap">
                    <table className="pa-table" style={{ minWidth: 420 }}>
                      <thead>
                        <tr>
                          <th>Restaurant</th>
                          <th>Plan</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {state.restaurants.map((rest) => {
                          const sub = state.subscriptions.find((s) => s.restaurantId === rest.id);
                          return (
                            <tr key={rest.id}>
                              <td>
                                <strong>{rest.name}</strong>
                                <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>/res/{rest.slug}/res-dash</div>
                              </td>
                              <td style={{ textTransform: 'capitalize', fontWeight: 600 }}>
                                {sub?.planId || 'None'}
                              </td>
                              <td>
                                <span className={`pa-pill ${rest.platformSuspended ? 'suspended' : sub?.status || 'expired'}`}>
                                  {rest.platformSuspended ? 'Suspended' : sub?.status || 'No Plan'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="pa-card">
                  <h2 style={{ margin: '0 0 12px', fontSize: 16, color: 'var(--color-text-primary)' }}>
                    Latest Support Requests
                  </h2>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {state.supportTickets.slice(0, 4).map((tkt) => (
                      <div
                        key={tkt.id}
                        style={{
                          padding: 12,
                          borderRadius: 12,
                          border: '1px solid var(--color-border)',
                          background: 'var(--color-background-secondary)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                          <strong>{tkt.subject}</strong>
                          <span className={`pa-pill ${tkt.status}`}>{tkt.status.replace('_', ' ')}</span>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 4 }}>
                          {tkt.restaurantName} · {tkt.category} · {tkt.createdAt}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {activeNav === 'restaurants' && (
            <>
              <div className="pa-page-head">
                <div>
                  <h1>Restaurants Directory</h1>
                  <p>Inspect tenant workspaces, active table capacity, and account suspension status.</p>
                </div>
                <div style={{ position: 'relative' }}>
                  <Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--color-text-muted)' }} />
                  <input
                    className="pa-input"
                    style={{ paddingLeft: 32, minWidth: 240 }}
                    placeholder="Search restaurants or slugs..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              </div>

              <div className="pa-card pa-table-wrap">
                <table className="pa-table">
                  <thead>
                    <tr>
                      <th>Restaurant</th>
                      <th>Owner Details</th>
                      <th>Usage (Outlets / Staff / Tables / Orders)</th>
                      <th>Revenue (GMV / SaaS)</th>
                      <th>Subscription</th>
                      <th>Status</th>
                      <th>Controls</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRestaurants.map((rest) => {
                      const ov = overviewByRestaurant.get(rest.id);
                      const sub = state.subscriptions.find((s) => s.restaurantId === rest.id);
                      const tableCount = ov ? ov.tableCount : state.tables.filter((t) => t.restaurantId === rest.id).length;
                      const orderCount = ov ? ov.orderCount : state.orders.filter((o) => o.restaurantId === rest.id).length;
                      const staffCount = ov ? ov.staffCount : state.staff.filter((s) => s.restaurantId === rest.id && s.isActive).length;
                      const outletsCount = ov ? ov.ownerOutletsCount : 1;
                      const gmvInr = ov ? ov.salesGmvInr : 0;
                      const saasInr = ov ? ov.subscriptionRevenueInr : 0;
                      return (
                        <tr key={rest.id}>
                          <td>
                            <strong>{rest.name}</strong>
                            <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
                              {rest.location} · <code>{rest.slug}</code>
                            </div>
                            <div style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>
                              Registered {rest.createdAt ? rest.createdAt.slice(0, 10) : 'Recent'}
                            </div>
                          </td>
                          <td>
                            <div>{ov?.ownerName || rest.managerName}</div>
                            <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
                              {ov?.ownerEmail || rest.email}
                            </div>
                            {(ov?.ownerPhone || rest.phone) && (
                              <div style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>
                                {ov?.ownerPhone || rest.phone}
                              </div>
                            )}
                          </td>
                          <td>
                            {outletsCount} outlet · {staffCount} staff · {tableCount} tables · {orderCount} orders
                          </td>
                          <td>
                            <div>GMV ₹{Math.round(gmvInr).toLocaleString('en-IN')}</div>
                            <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
                              SaaS ₹{Math.round(saasInr).toLocaleString('en-IN')}
                            </div>
                          </td>
                          <td style={{ textTransform: 'capitalize' }}>
                            {ov
                              ? `${ov.subscription.planSlug} (${ov.subscription.status})`
                              : sub
                                ? `${sub.planId} (${sub.status})`
                                : 'No Plan'}
                          </td>
                          <td>
                            <span className={`pa-pill ${rest.platformSuspended ? 'suspended' : 'active'}`}>
                              {rest.platformSuspended ? 'Suspended' : 'Operational'}
                            </span>
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="pa-btn"
                                onClick={() => setSelectedRestaurantId(rest.id)}
                              >
                                <Eye size={13} /> Details
                              </button>
                              <button
                                type="button"
                                className={`pa-btn ${rest.platformSuspended ? 'teal' : 'danger'}`}
                                onClick={() => {
                                  const willSuspend = !rest.platformSuspended;
                                  setPendingConfirm({
                                    title: willSuspend ? `Suspend ${rest.name}?` : `Restore ${rest.name}?`,
                                    description: willSuspend
                                      ? 'Suspending this tenant immediately blocks dashboard operations and public QR ordering until reactivated.'
                                      : 'Restoring access re-enables dashboard and customer QR ordering according to subscription status.',
                                    confirmLabel: willSuspend ? 'Suspend Tenant' : 'Restore Access',
                                    tone: willSuspend ? 'danger' : 'primary',
                                    onConfirm: () => {
                                      adminToggleRestaurantSuspended(rest.id);
                                      showToast(
                                        `${rest.name} ${willSuspend ? 'suspended' : 'restored'}.`
                                      );
                                    },
                                  });
                                }}
                              >
                                {rest.platformSuspended ? 'Restore Access' : 'Suspend Tenant'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {activeNav === 'subscriptions' && (
            <>
              <div className="pa-page-head">
                <div>
                  <h1>Subscriptions, Entitlements &amp; Invoices</h1>
                  <p>
                    Manage tenant plans, trial extensions, grace periods, suspensions, add-ons, and
                    SaaS billing ledger.
                  </p>
                </div>
                <select
                  className="pa-select"
                  value={subStatusFilter}
                  onChange={(e) => setSubStatusFilter(e.target.value)}
                  aria-label="Filter subscriptions by status"
                >
                  <option value="all">All Statuses</option>
                  <option value="trial">Trialing</option>
                  <option value="active">Active</option>
                  <option value="grace_period">Grace Period</option>
                  <option value="past_due">Past Due</option>
                  <option value="expired">Expired</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="suspended">Suspended</option>
                  <option value="pending_payment">Pending Payment</option>
                </select>
              </div>

              <div className="pa-card pa-table-wrap">
                <table className="pa-table">
                  <thead>
                    <tr>
                      <th>Restaurant</th>
                      <th>Assigned Plan</th>
                      <th>Status</th>
                      <th>Period Ends</th>
                      <th>Switch Plan</th>
                      <th>Lifecycle Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.restaurants
                      .filter((rest) => {
                        const sub = state.subscriptions.find((s) => s.restaurantId === rest.id);
                        const matchesQuery =
                          !search.trim() ||
                          rest.name.toLowerCase().includes(search.toLowerCase()) ||
                          rest.slug.toLowerCase().includes(search.toLowerCase());
                        const matchesStatus =
                          subStatusFilter === 'all' || (sub?.status || 'expired') === subStatusFilter;
                        return matchesQuery && matchesStatus;
                      })
                      .map((rest) => {
                        const sub = state.subscriptions.find((s) => s.restaurantId === rest.id);
                        return (
                          <tr key={rest.id}>
                            <td>
                              <strong>{rest.name}</strong>
                              <div style={{ fontSize: 11.5, color: 'var(--color-text-muted)' }}>
                                {rest.slug}
                              </div>
                            </td>
                            <td style={{ textTransform: 'capitalize' }}>
                              {sub ? `${sub.planId} · ${sub.billingCycle}` : 'No subscription'}
                            </td>
                            <td>
                              <span className={`pa-pill ${sub?.status || 'expired'}`}>
                                {sub?.status?.replace('_', ' ') || 'none'}
                              </span>
                            </td>
                            <td>{sub ? sub.currentPeriodEnd.slice(0, 10) : '—'}</td>
                            <td>
                              {sub ? (
                                <select
                                  className="pa-select"
                                  value={sub.planId}
                                  aria-label={`Change plan for ${rest.name}`}
                                  onChange={async (e) => {
                                    const nextPlan = e.target.value;
                                    const res = await adminManageSubscription({
                                      restaurantId: rest.id,
                                      action: 'change_plan',
                                      planSlug: nextPlan,
                                      reason: `Admin changed plan to ${nextPlan}`,
                                    });
                                    showToast(
                                      res.ok
                                        ? `Switched ${rest.name} to ${nextPlan} plan.`
                                        : res.error || 'Failed to switch plan.'
                                    );
                                  }}
                                >
                                  {state.subscriptionPlans.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.name} {p.archivedAt ? '(Archived)' : ''}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td>
                              {sub ? (
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                  <select
                                    className="pa-select"
                                    value={sub.status}
                                    onChange={(e) => {
                                      const nextStatus = e.target.value as SubscriptionStatus;
                                      if (nextStatus === 'suspended' || nextStatus === 'cancelled') {
                                        setPendingConfirm({
                                          title: `Mark ${rest.name} as ${nextStatus}?`,
                                          description:
                                            'Setting a tenant subscription to suspended or cancelled restricts paid operational modules and live QR ordering.',
                                          confirmLabel: `Set ${nextStatus}`,
                                          tone: 'danger',
                                          onConfirm: () => {
                                            adminUpdateSubscriptionStatus(rest.id, nextStatus);
                                            showToast(`Updated ${rest.name} subscription to ${nextStatus}.`);
                                          },
                                        });
                                        return;
                                      }
                                      adminUpdateSubscriptionStatus(rest.id, nextStatus);
                                      showToast(`Updated ${rest.name} subscription to ${nextStatus}.`);
                                    }}
                                    aria-label={`Subscription status for ${rest.name}`}
                                  >
                                    <option value="trial">Trial</option>
                                    <option value="pending_payment">Pending Payment</option>
                                    <option value="active">Active</option>
                                    <option value="grace_period">Grace Period</option>
                                    <option value="past_due">Past Due</option>
                                    <option value="expired">Expired</option>
                                    <option value="cancelled">Cancelled</option>
                                    <option value="suspended">Suspended</option>
                                  </select>
                                  <button
                                    type="button"
                                    className="pa-btn"
                                    onClick={async () => {
                                      const res = await adminManageSubscription({
                                        restaurantId: rest.id,
                                        action: 'extend_trial',
                                        extendDays: 14,
                                        reason: 'Admin extended trial +14d',
                                      });
                                      showToast(
                                        res.ok
                                          ? `Extended ${rest.name} trial by 14 days.`
                                          : res.error || 'Could not extend trial.'
                                      );
                                    }}
                                  >
                                    +14d Trial
                                  </button>
                                  {addonsCatalog.length > 0 && (
                                    <button
                                      type="button"
                                      className="pa-btn teal"
                                      onClick={async () => {
                                        const firstAddon = addonsCatalog[0];
                                        const res = await adminManageSubscription({
                                          restaurantId: rest.id,
                                          action: 'assign_addon',
                                          addonSlug: firstAddon.slug,
                                          addonQuantity: 1,
                                          extendDays: 30,
                                        });
                                        showToast(
                                          res.ok
                                            ? `Granted ${firstAddon.name} to ${rest.name}.`
                                            : res.error || 'Could not assign add-on.'
                                        );
                                      }}
                                    >
                                      Grant +Add-on
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <span style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
                                  Pending onboarding
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>

              <div className="pa-card pa-table-wrap">
                <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>SaaS Subscription Invoices</h2>
                <table className="pa-table">
                  <thead>
                    <tr>
                      <th>Reference</th>
                      <th>Restaurant</th>
                      <th>Type &amp; Plan</th>
                      <th>Amount</th>
                      <th>Issued</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.subscriptionInvoices.map((inv) => (
                      <tr key={inv.id}>
                        <td><code>{inv.reference}</code></td>
                        <td>{inv.restaurantName}</td>
                        <td style={{ textTransform: 'capitalize' }}>
                          {inv.invoiceType || 'subscription'} · {inv.planId} ({inv.billingCycle})
                        </td>
                        <td>₹{inv.amountInr.toLocaleString('en-IN')}</td>
                        <td>{inv.issuedAt}</td>
                        <td><span className="pa-pill active">{inv.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {activeNav === 'plans' && (
            <>
              <div className="pa-page-head">
                <div>
                  <h1>Plans, Feature Matrix &amp; Add-ons</h1>
                  <p>
                    Authoritative database pricing, resource quotas (Unlimited supported), feature
                    entitlement matrix, visibility, archival, and configurable add-ons.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="pa-btn coral"
                    onClick={() => setShowCreatePlanForm((v) => !v)}
                  >
                    <Plus size={14} /> {showCreatePlanForm ? 'Close New Plan' : 'Create New Plan'}
                  </button>
                  <button
                    type="button"
                    className="pa-btn teal"
                    onClick={() => setShowCreateAddonForm((v) => !v)}
                  >
                    <PackagePlus size={14} />{' '}
                    {showCreateAddonForm ? 'Close New Add-on' : 'Create Add-on'}
                  </button>
                </div>
              </div>

              {showCreatePlanForm && (
                <div className="pa-card" style={{ marginBottom: 16 }}>
                  <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>Create Custom Subscription Plan</h2>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                      gap: 10,
                    }}
                  >
                    <input
                      className="pa-input"
                      placeholder="Slug (e.g. cloud-kitchen)"
                      value={newPlanForm.slug}
                      onChange={(e) => setNewPlanForm((p) => ({ ...p, slug: e.target.value }))}
                    />
                    <input
                      className="pa-input"
                      placeholder="Display Name"
                      value={newPlanForm.name}
                      onChange={(e) => setNewPlanForm((p) => ({ ...p, name: e.target.value }))}
                    />
                    <input
                      className="pa-input"
                      placeholder="Tagline"
                      value={newPlanForm.tagline}
                      onChange={(e) => setNewPlanForm((p) => ({ ...p, tagline: e.target.value }))}
                    />
                    <input
                      type="number"
                      className="pa-input"
                      placeholder="Monthly INR"
                      value={newPlanForm.monthlyPriceInr}
                      onChange={(e) =>
                        setNewPlanForm((p) => ({ ...p, monthlyPriceInr: Number(e.target.value) }))
                      }
                    />
                    <input
                      type="number"
                      className="pa-input"
                      placeholder="Annual INR"
                      value={newPlanForm.annualPriceInr}
                      onChange={(e) =>
                        setNewPlanForm((p) => ({ ...p, annualPriceInr: Number(e.target.value) }))
                      }
                    />
                    <input
                      type="number"
                      className="pa-input"
                      placeholder="Max Tables"
                      value={newPlanForm.maxTables}
                      onChange={(e) =>
                        setNewPlanForm((p) => ({ ...p, maxTables: Number(e.target.value) }))
                      }
                    />
                  </div>
                  <div style={{ marginTop: 12 }}>
                    <button
                      type="button"
                      className="pa-btn coral"
                      onClick={async () => {
                        const res = await adminUpsertPlan({
                          slug: newPlanForm.slug,
                          name: newPlanForm.name,
                          tagline: newPlanForm.tagline,
                          monthlyPriceInr: newPlanForm.monthlyPriceInr,
                          annualPriceInr: newPlanForm.annualPriceInr,
                          limits: {
                            max_tables: newPlanForm.maxTables,
                            max_monthly_orders: newPlanForm.maxMonthlyOrders,
                            max_staff: newPlanForm.maxStaff,
                            max_outlets: 1,
                            max_storage_mb: 1024,
                            max_menu_items: 250,
                            max_reservations: 300,
                          },
                          trialDays: newPlanForm.trialDays,
                          trialEnabled: true,
                          gracePeriodDays: newPlanForm.gracePeriodDays,
                          isPopular: false,
                          isPublic: true,
                          isActive: true,
                          isCustomPricing: false,
                          displayOrder: state.subscriptionPlans.length + 1,
                        });
                        if (res.ok) {
                          setShowCreatePlanForm(false);
                          showToast(`Created plan "${newPlanForm.name}".`);
                        } else {
                          showToast(res.error || 'Could not create plan.');
                        }
                      }}
                    >
                      Save New Plan
                    </button>
                  </div>
                </div>
              )}

              {showCreateAddonForm && (
                <div className="pa-card" style={{ marginBottom: 16 }}>
                  <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>Create Subscription Add-on</h2>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                      gap: 10,
                    }}
                  >
                    <input
                      className="pa-input"
                      placeholder="Slug (e.g. extra-tables-10)"
                      value={newAddonForm.slug}
                      onChange={(e) => setNewAddonForm((a) => ({ ...a, slug: e.target.value }))}
                    />
                    <input
                      className="pa-input"
                      placeholder="Add-on Name"
                      value={newAddonForm.name}
                      onChange={(e) => setNewAddonForm((a) => ({ ...a, name: e.target.value }))}
                    />
                    <input
                      className="pa-input"
                      placeholder="Description"
                      value={newAddonForm.description}
                      onChange={(e) =>
                        setNewAddonForm((a) => ({ ...a, description: e.target.value }))
                      }
                    />
                    <input
                      type="number"
                      className="pa-input"
                      placeholder="Monthly INR"
                      value={newAddonForm.monthlyPriceInr}
                      onChange={(e) =>
                        setNewAddonForm((a) => ({ ...a, monthlyPriceInr: Number(e.target.value) }))
                      }
                    />
                    <input
                      type="number"
                      className="pa-input"
                      placeholder="+Staff Seats"
                      value={newAddonForm.maxStaffDelta}
                      onChange={(e) =>
                        setNewAddonForm((a) => ({ ...a, maxStaffDelta: Number(e.target.value) }))
                      }
                    />
                    <input
                      type="number"
                      className="pa-input"
                      placeholder="+Tables"
                      value={newAddonForm.maxTablesDelta}
                      onChange={(e) =>
                        setNewAddonForm((a) => ({ ...a, maxTablesDelta: Number(e.target.value) }))
                      }
                    />
                  </div>
                  <div style={{ marginTop: 12 }}>
                    <button
                      type="button"
                      className="pa-btn teal"
                      onClick={async () => {
                        const deltas: Partial<Record<ResourceLimitKey, number>> = {};
                        if (newAddonForm.maxStaffDelta > 0) deltas.max_staff = newAddonForm.maxStaffDelta;
                        if (newAddonForm.maxOutletsDelta > 0) deltas.max_outlets = newAddonForm.maxOutletsDelta;
                        if (newAddonForm.maxTablesDelta > 0) deltas.max_tables = newAddonForm.maxTablesDelta;

                        const res = await adminUpsertAddon({
                          slug: newAddonForm.slug,
                          name: newAddonForm.name,
                          description: newAddonForm.description,
                          addonType: newAddonForm.addonType,
                          monthlyPriceInr: newAddonForm.monthlyPriceInr,
                          annualPriceInr: newAddonForm.annualPriceInr,
                          isRecurring: true,
                          applicablePlanSlugs: state.subscriptionPlans.map((p) => p.id),
                          grantedFeatureKeys: [],
                          resourceDeltas: deltas,
                          maxQuantityPerRestaurant: 10,
                          isActive: true,
                          isPublic: true,
                          displayOrder: addonsCatalog.length + 1,
                        });
                        if (res.ok) {
                          setShowCreateAddonForm(false);
                          showToast(`Saved add-on "${newAddonForm.name}".`);
                        } else {
                          showToast(res.error || 'Could not save add-on.');
                        }
                      }}
                    >
                      Save Add-on
                    </button>
                  </div>
                </div>
              )}

              <div className="pa-plans-grid" style={{ marginBottom: 18 }}>
                {[...state.subscriptionPlans]
                  .sort((a, b) => a.displayOrder - b.displayOrder)
                  .map((plan) => (
                    <PlanEditorCard
                      key={plan.id}
                      plan={plan}
                      onSave={handlePlanPriceSave}
                      onUpsertFull={async (payload) => {
                        const res = await adminUpsertPlan(payload);
                        showToast(
                          res.ok
                            ? `Saved "${payload.name}" (${payload.archive ? 'archived' : 'published'}).`
                            : res.error || 'Failed to save plan.'
                        );
                      }}
                    />
                  ))}
              </div>

              {/* Authoritative Feature Entitlement Matrix Editor */}
              {subscriptionFeatures.length > 0 && (
                <div className="pa-card" style={{ marginBottom: 18 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12,
                      flexWrap: 'wrap',
                      marginBottom: 14,
                    }}
                  >
                    <div>
                      <h2 style={{ margin: 0, fontSize: 16 }}>Feature Entitlement Matrix</h2>
                      <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--color-text-muted)' }}>
                        Toggle individual capabilities per plan. Changes enforce immediately across
                        PostgreSQL RPCs, RLS, Pricing comparison, and Restaurant Dashboards.
                      </p>
                    </div>
                    <select
                      className="pa-select"
                      value={selectedFeaturePlanId || state.subscriptionPlans[0]?.dbId || ''}
                      onChange={(e) => setSelectedFeaturePlanId(e.target.value)}
                      aria-label="Select plan to edit feature entitlements"
                    >
                      {state.subscriptionPlans
                        .filter((p) => p.dbId)
                        .map((p) => (
                          <option key={p.dbId} value={p.dbId}>
                            Edit Features: {p.name} ({p.id})
                          </option>
                        ))}
                    </select>
                  </div>

                  {(() => {
                    const targetPlanId =
                      selectedFeaturePlanId || state.subscriptionPlans.find((p) => p.dbId)?.dbId;
                    const targetPlan = state.subscriptionPlans.find((p) => p.dbId === targetPlanId);
                    if (!targetPlanId || !targetPlan) return null;

                    return (
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                          gap: 10,
                        }}
                      >
                        {subscriptionFeatures.map((feat) => {
                          const enabled =
                            targetPlan.enabledFeatures?.includes(feat.key) ||
                            planFeaturesMatrix.some(
                              (pf) =>
                                pf.planId === targetPlanId &&
                                pf.featureKey === feat.key &&
                                pf.enabled
                            );
                          return (
                            <label
                              key={feat.key}
                              style={{
                                display: 'flex',
                                alignItems: 'flex-start',
                                gap: 8,
                                padding: '8px 10px',
                                borderRadius: 10,
                                border: '1px solid var(--color-border)',
                                cursor: 'pointer',
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={enabled}
                                onChange={async (e) => {
                                  const nextVal = e.target.checked;
                                  const res = await adminSetPlanFeatures(targetPlanId, {
                                    [feat.key]: nextVal,
                                  } as Partial<Record<SubscriptionFeatureKey, boolean>>);
                                  showToast(
                                    res.ok
                                      ? `${targetPlan.name}: ${feat.name} ${nextVal ? 'enabled' : 'disabled'}.`
                                      : res.error || 'Failed to update feature.'
                                  );
                                }}
                              />
                              <div>
                                <div style={{ fontSize: 12.5, fontWeight: 700 }}>{feat.name}</div>
                                <div style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>
                                  {feat.category} · <code>{feat.key}</code>
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* Add-ons Catalog Overview */}
              <div className="pa-card pa-table-wrap">
                <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>Configured Subscription Add-ons</h2>
                <table className="pa-table">
                  <thead>
                    <tr>
                      <th>Add-on</th>
                      <th>Type</th>
                      <th>Monthly / Annual</th>
                      <th>Eligible Plans</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {addonsCatalog.map((addon) => (
                      <tr key={addon.id}>
                        <td>
                          <strong>{addon.name}</strong>
                          <div style={{ fontSize: 11.5, color: 'var(--color-text-muted)' }}>
                            {addon.slug}
                          </div>
                        </td>
                        <td style={{ textTransform: 'capitalize' }}>
                          {addon.addonType.replace('_', ' ')}
                        </td>
                        <td>
                          ₹{addon.monthlyPriceInr.toLocaleString('en-IN')} / ₹
                          {addon.annualPriceInr.toLocaleString('en-IN')}
                        </td>
                        <td>{addon.applicablePlanSlugs.join(', ')}</td>
                        <td>
                          <span className={`pa-pill ${addon.isActive ? 'active' : 'expired'}`}>
                            {addon.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {activeNav === 'analytics' && (
            <>
              <div className="pa-page-head">
                <div>
                  <h1>Platform Analytics</h1>
                  <p>Tenant utilization, order throughput, and average ticket value across all restaurants.</p>
                </div>
              </div>
              <div className="pa-card pa-table-wrap">
                <table className="pa-table">
                  <thead>
                    <tr>
                      <th>Restaurant</th>
                      <th>Menu Items</th>
                      <th>Active Tables</th>
                      <th>Orders Logged</th>
                      <th>Live Order Volume</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.restaurants.map((rest) => {
                      const itemsCount = state.menuItems.filter((m) => m.restaurantId === rest.id).length;
                      const tblCount = state.tables.filter((t) => t.restaurantId === rest.id).length;
                      const restOrders = state.orders.filter((o) => o.restaurantId === rest.id);
                      const vol = restOrders.reduce((s, o) => s + o.total, 0);
                      return (
                        <tr key={rest.id}>
                          <td><strong>{rest.name}</strong></td>
                          <td>{itemsCount}</td>
                          <td>{tblCount}</td>
                          <td>{restOrders.length}</td>
                          <td>₹{Math.round(vol).toLocaleString('en-IN')}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {activeNav === 'orders' && (
            <>
              <div className="pa-page-head">
                <div>
                  <h1>Cross-Tenant Orders Overview</h1>
                  <p>Read-only operational monitoring stream across active restaurants.</p>
                </div>
              </div>
              <div className="pa-card pa-table-wrap">
                <table className="pa-table">
                  <thead>
                    <tr>
                      <th>Order #</th>
                      <th>Restaurant</th>
                      <th>Table</th>
                      <th>Status</th>
                      <th>Amount</th>
                      <th>Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.orders.slice(0, 20).map((o) => (
                      <tr key={o.id}>
                        <td><strong>{o.orderNumber}</strong></td>
                        <td>{getRestaurantName(o.restaurantId)}</td>
                        <td>{o.tableNumber}</td>
                        <td><span className="pa-pill trial">{o.status}</span></td>
                        <td>₹{Math.round(o.total).toLocaleString('en-IN')}</td>
                        <td>{o.createdAt}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {activeNav === 'reviews' && (
            <>
              <div className="pa-page-head">
                <div>
                  <h1>Reviews &amp; Moderation</h1>
                  <p>Inspect verified guest reviews and moderate flagged or abusive entries.</p>
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {state.reviews.map((rev) => {
                  const status = rev.moderationStatus || (rev.flagged ? 'flagged' : 'published');
                  return (
                    <div key={rev.id} className="pa-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                        <div>
                          <strong>{rev.customerName}</strong> ·{' '}
                          <span style={{ color: 'var(--color-secondary)', fontWeight: 600 }}>
                            {getRestaurantName(rev.restaurantId)}
                          </span>{' '}
                          · Order <code>{rev.orderNumber}</code> · {rev.overall}★
                        </div>
                        <span className={`pa-pill ${status}`}>{status}</span>
                      </div>
                      <p style={{ margin: '8px 0 12px', color: 'var(--color-text-secondary)' }}>{rev.comment}</p>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="pa-btn teal"
                          onClick={() => {
                            moderateReview(rev.id, 'published');
                            showToast('Review marked published.');
                          }}
                        >
                          Publish
                        </button>
                        <button
                          type="button"
                          className="pa-btn coral"
                          onClick={() => {
                            moderateReview(rev.id, 'flagged', 'Flagged by Platform Admin');
                            showToast('Review flagged for investigation.');
                          }}
                        >
                          Flag
                        </button>
                        <button
                          type="button"
                          className="pa-btn"
                          onClick={() => {
                            moderateReview(rev.id, 'hidden', 'Hidden by moderation policy');
                            showToast('Review hidden from public menu.');
                          }}
                        >
                          Hide
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {activeNav === 'support' && (
            <>
              <div className="pa-page-head">
                <div>
                  <h1>Support Requests</h1>
                  <p>Respond to restaurant owner onboarding, QR printing, and billing tickets.</p>
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {state.supportTickets.map((tkt) => (
                  <div key={tkt.id} className="pa-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                      <div>
                        <strong style={{ fontSize: 16 }}>{tkt.subject}</strong>
                        <div style={{ fontSize: 12.5, color: 'var(--color-text-secondary)', marginTop: 2 }}>
                          {tkt.restaurantName} · {tkt.ownerName} ({tkt.ownerEmail}) · {tkt.category} · Priority: {tkt.priority}
                        </div>
                      </div>
                      <span className={`pa-pill ${tkt.status}`}>{tkt.status.replace('_', ' ')}</span>
                    </div>
                    <p style={{ margin: '10px 0', color: 'var(--color-text-primary)' }}>{tkt.message}</p>
                    {tkt.adminReply && (
                      <div
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          background: 'var(--color-primary-soft)',
                          border: '1px solid var(--color-primary-border)',
                          marginBottom: 10,
                          fontSize: 13,
                        }}
                      >
                        <strong>Platform Reply:</strong> {tkt.adminReply}
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <input
                        className="pa-input"
                        style={{ flex: 1, minWidth: 220 }}
                        placeholder="Write reply to restaurant owner..."
                        value={replyDrafts[tkt.id] ?? ''}
                        onChange={(e) =>
                          setReplyDrafts((d) => ({ ...d, [tkt.id]: e.target.value }))
                        }
                      />
                      <button
                        type="button"
                        className="pa-btn teal"
                        onClick={() => {
                          const text = (replyDrafts[tkt.id] || '').trim();
                          updateSupportTicket(tkt.id, {
                            status: 'in_progress',
                            ...(text ? { adminReply: text } : {}),
                          });
                          setReplyDrafts((d) => ({ ...d, [tkt.id]: '' }));
                          showToast('Ticket updated.');
                        }}
                      >
                        Send Reply
                      </button>
                      <button
                        type="button"
                        className="pa-btn coral"
                        onClick={() => {
                          updateSupportTicket(tkt.id, { status: 'resolved' });
                          showToast('Ticket marked resolved.');
                        }}
                      >
                        Mark Resolved
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {activeNav === 'payments' && (
            <>
              <div className="pa-page-head">
                <div>
                  <h1>Subscription Payments &amp; Razorpay Webhooks</h1>
                  <p>Authoritative SCANZA billing ledger, invoice statuses, and deduplicated webhook events.</p>
                </div>
                <select
                  className="pa-select"
                  value={invoiceFilter}
                  onChange={(e) => setInvoiceFilter(e.target.value)}
                  aria-label="Filter invoices by payment status"
                >
                  <option value="all">All Invoices</option>
                  <option value="paid">Paid</option>
                  <option value="pending">Pending</option>
                  <option value="failed">Failed</option>
                  <option value="refunded">Refunded</option>
                </select>
              </div>

              <div className="pa-card pa-table-wrap">
                <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>SCANZA Subscription Invoices ({allInvoices.length})</h2>
                <table className="pa-table">
                  <thead>
                    <tr>
                      <th>Issued</th>
                      <th>Restaurant</th>
                      <th>Plan / Type</th>
                      <th>Cycle</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Reference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allInvoices.map((inv) => (
                      <tr key={inv.id}>
                        <td>{inv.issuedAt}</td>
                        <td><strong>{inv.restaurantName || getRestaurantName(inv.restaurantId)}</strong></td>
                        <td style={{ textTransform: 'capitalize' }}>{inv.planId} ({inv.invoiceType || 'subscription'})</td>
                        <td style={{ textTransform: 'capitalize' }}>{inv.billingCycle}</td>
                        <td><strong>₹{inv.amountInr.toLocaleString('en-IN')}</strong></td>
                        <td>
                          <span className={`pa-pill ${inv.status.toLowerCase()}`}>{inv.status}</span>
                          {inv.failureReason && (
                            <div style={{ fontSize: 11, color: 'var(--color-danger)', marginTop: 2 }}>{inv.failureReason}</div>
                          )}
                        </td>
                        <td><code>{inv.reference}</code></td>
                      </tr>
                    ))}
                    {allInvoices.length === 0 && (
                      <tr>
                        <td colSpan={7} style={{ color: 'var(--color-text-muted)' }}>No subscription invoices recorded yet.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="pa-card pa-table-wrap">
                <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>
                  Razorpay Webhook Delivery Log ({platformOverview?.webhookEvents.length || 0})
                </h2>
                <table className="pa-table">
                  <thead>
                    <tr>
                      <th>Processed</th>
                      <th>Event Type</th>
                      <th>Signature</th>
                      <th>Order ID</th>
                      <th>Payment ID</th>
                      <th>Event ID</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(platformOverview?.webhookEvents || []).map((wh) => (
                      <tr key={wh.id}>
                        <td>{wh.processedAt.slice(0, 19).replace('T', ' ')}</td>
                        <td><strong>{wh.eventType}</strong></td>
                        <td>
                          <span className={`pa-pill ${wh.signatureVerified ? 'active' : 'failed'}`}>
                            {wh.signatureVerified ? 'HMAC Verified' : 'Unverified'}
                          </span>
                        </td>
                        <td><code>{wh.orderId || '—'}</code></td>
                        <td><code>{wh.paymentId || '—'}</code></td>
                        <td><code>{wh.eventId}</code></td>
                      </tr>
                    ))}
                    {(platformOverview?.webhookEvents || []).length === 0 && (
                      <tr>
                        <td colSpan={6} style={{ color: 'var(--color-text-muted)' }}>
                          No webhook events recorded yet. Configure Razorpay webhook secret and endpoint to monitor deliveries.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {activeNav === 'announcements' && (
            <>
              <div className="pa-page-head">
                <div>
                  <h1>Platform Announcements</h1>
                  <p>Broadcast operational advisories, billing updates, or maintenance windows to tenant dashboards.</p>
                </div>
              </div>

              <form
                className="pa-card"
                style={{ maxWidth: 680, display: 'grid', gap: 12 }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!announcementForm.title.trim() || !announcementForm.message.trim()) return;
                  const res = await adminManageAnnouncement({
                    title: announcementForm.title,
                    message: announcementForm.message,
                    severity: announcementForm.severity,
                    targetAudience: announcementForm.targetAudience,
                    isActive: true,
                  });
                  if (res.ok) {
                    setAnnouncementForm({
                      title: '',
                      message: '',
                      severity: 'info',
                      targetAudience: 'all_restaurants',
                    });
                    showToast('Platform announcement published.');
                  } else {
                    showToast(res.error || 'Failed to publish announcement.');
                  }
                }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <label style={{ display: 'grid', gap: 4 }}>
                    <span style={{ fontSize: 12, fontWeight: 600 }}>Severity</span>
                    <select
                      className="pa-select"
                      value={announcementForm.severity}
                      onChange={(e) =>
                        setAnnouncementForm((f) => ({
                          ...f,
                          severity: e.target.value as PlatformAnnouncement['severity'],
                        }))
                      }
                    >
                      <option value="info">Info</option>
                      <option value="warning">Warning</option>
                      <option value="critical">Critical</option>
                      <option value="maintenance">Maintenance</option>
                    </select>
                  </label>
                  <label style={{ display: 'grid', gap: 4 }}>
                    <span style={{ fontSize: 12, fontWeight: 600 }}>Target Audience</span>
                    <select
                      className="pa-select"
                      value={announcementForm.targetAudience}
                      onChange={(e) =>
                        setAnnouncementForm((f) => ({
                          ...f,
                          targetAudience: e.target.value as PlatformAnnouncement['targetAudience'],
                        }))
                      }
                    >
                      <option value="all_restaurants">All Restaurants</option>
                      <option value="owners_only">Owners Only</option>
                      <option value="trial_restaurants">Trial Restaurants</option>
                    </select>
                  </label>
                </div>
                <input
                  className="pa-input"
                  placeholder="Announcement title"
                  required
                  value={announcementForm.title}
                  onChange={(e) => setAnnouncementForm((f) => ({ ...f, title: e.target.value }))}
                />
                <textarea
                  className="pa-input"
                  rows={3}
                  placeholder="Message shown in restaurant workspaces..."
                  required
                  value={announcementForm.message}
                  onChange={(e) => setAnnouncementForm((f) => ({ ...f, message: e.target.value }))}
                />
                <button type="submit" className="pa-btn teal" style={{ justifySelf: 'start' }}>
                  <Megaphone size={14} /> Publish Announcement
                </button>
              </form>

              <div className="pa-card" style={{ display: 'grid', gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: 16 }}>Published Announcements ({platformAnnouncements.length})</h2>
                {platformAnnouncements.map((ann) => (
                  <div
                    key={ann.id}
                    style={{
                      padding: 12,
                      borderRadius: 12,
                      border: '1px solid var(--color-border)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 12,
                      alignItems: 'flex-start',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <strong>{ann.title}</strong>
                        <span className={`pa-pill ${ann.severity}`}>{ann.severity}</span>
                        <span className={`pa-pill ${ann.isActive ? 'active' : 'expired'}`}>
                          {ann.isActive ? 'Active' : 'Archived'}
                        </span>
                      </div>
                      <p style={{ margin: '6px 0 4px', fontSize: 13 }}>{ann.message}</p>
                      <div style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>
                        Audience: {ann.targetAudience} · Published {ann.createdAt.slice(0, 10)}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="pa-btn"
                        onClick={() =>
                          void adminManageAnnouncement({
                            id: ann.id,
                            title: ann.title,
                            message: ann.message,
                            severity: ann.severity,
                            targetAudience: ann.targetAudience,
                            isActive: !ann.isActive,
                          })
                        }
                      >
                        {ann.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        className="pa-btn danger"
                        onClick={() =>
                          setPendingConfirm({
                            title: `Delete announcement "${ann.title}"?`,
                            description:
                              'This broadcast will be permanently removed from all tenant dashboards.',
                            confirmLabel: 'Delete Announcement',
                            tone: 'danger',
                            onConfirm: async () => {
                              const res = await adminDeleteAnnouncement(ann.id);
                              showToast(
                                res.ok
                                  ? `Deleted announcement "${ann.title}".`
                                  : res.error || 'Could not delete announcement.'
                              );
                            },
                          })
                        }
                        aria-label={`Delete ${ann.title}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
                {platformAnnouncements.length === 0 && (
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-muted)' }}>
                    No active platform announcements.
                  </p>
                )}
              </div>
            </>
          )}

          {activeNav === 'activity-logs' && (
            <>
              <div className="pa-page-head">
                <div>
                  <h1>Platform Owner Audit &amp; Activity Logs</h1>
                  <p>Immutable server-side record of Owner administrative actions and tenant operational events.</p>
                </div>
              </div>

              <div className="pa-card pa-table-wrap">
                <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>
                  Platform Owner Audit Trail ({platformOverview?.auditLogs.length || 0})
                </h2>
                <table className="pa-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Owner Email</th>
                      <th>Action</th>
                      <th>Target</th>
                      <th>Summary</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(platformOverview?.auditLogs || []).map((a) => (
                      <tr key={a.id}>
                        <td>{a.createdAt.slice(0, 19).replace('T', ' ')}</td>
                        <td>{a.adminEmail || 'System'}</td>
                        <td><strong>{a.action}</strong></td>
                        <td><code>{a.targetType}:{a.targetId}</code></td>
                        <td>{a.summary}</td>
                      </tr>
                    ))}
                    {(platformOverview?.auditLogs || []).length === 0 && (
                      <tr>
                        <td colSpan={5} style={{ color: 'var(--color-text-muted)' }}>
                          No administrative audit entries logged yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="pa-card pa-table-wrap">
                <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>Tenant Activity Logs</h2>
                <table className="pa-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Restaurant</th>
                      <th>Actor</th>
                      <th>Action</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.activityLogs.slice(0, 40).map((log) => (
                      <tr key={log.id}>
                        <td>{log.timestamp}</td>
                        <td>{getRestaurantName(log.restaurantId)}</td>
                        <td>{log.user}</td>
                        <td><strong>{log.action}</strong></td>
                        <td>{log.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {activeNav === 'settings' && (
            <>
              <div className="pa-page-head">
                <div>
                  <h1>Global Platform Settings</h1>
                  <p>SaaS operator switches governing signups, trial lengths, tax rates, billing mode, and policies.</p>
                </div>
              </div>
              <div className="pa-card" style={{ maxWidth: 680, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--color-primary)', fontWeight: 700 }}>
                  <Sliders size={16} /> Core SaaS Controls
                </div>
                <label style={{ display: 'grid', gap: 6 }}>
                  <span style={{ fontWeight: 600, fontSize: 13 }}>Platform Name</span>
                  <input
                    className="pa-input"
                    value={state.platformSettings.platformName}
                    onChange={(e) => updatePlatformSettings({ platformName: e.target.value })}
                  />
                </label>
                <label style={{ display: 'grid', gap: 6 }}>
                  <span style={{ fontWeight: 600, fontSize: 13 }}>Platform Support Email</span>
                  <input
                    type="email"
                    className="pa-input"
                    value={state.platformSettings.supportEmail}
                    onChange={(e) => updatePlatformSettings({ supportEmail: e.target.value })}
                  />
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={{ fontWeight: 600, fontSize: 13 }}>Default Trial Length (Days)</span>
                    <input
                      type="number"
                      min={1}
                      max={90}
                      className="pa-input"
                      value={state.platformSettings.defaultTrialDays}
                      onChange={(e) =>
                        updatePlatformSettings({ defaultTrialDays: Math.max(1, Number(e.target.value)) })
                      }
                    />
                  </label>
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={{ fontWeight: 600, fontSize: 13 }}>Default Grace Period (Days)</span>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      className="pa-input"
                      value={state.platformSettings.defaultGracePeriodDays ?? 5}
                      onChange={(e) =>
                        updatePlatformSettings({ defaultGracePeriodDays: Math.max(0, Number(e.target.value)) })
                      }
                    />
                  </label>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={{ fontWeight: 600, fontSize: 13 }}>Subscription Tax / GST (%)</span>
                    <input
                      type="number"
                      min={0}
                      max={40}
                      step={0.5}
                      className="pa-input"
                      value={state.platformSettings.billingGstPercentage ?? 0}
                      onChange={(e) =>
                        updatePlatformSettings({ billingGstPercentage: Math.max(0, Number(e.target.value)) })
                      }
                    />
                  </label>
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={{ fontWeight: 600, fontSize: 13 }}>Razorpay Checkout Mode</span>
                    <select
                      className="pa-select"
                      value={state.platformSettings.paymentMode || 'test'}
                      onChange={(e) =>
                        updatePlatformSettings({
                          paymentMode: e.target.value === 'live' ? 'live' : 'test',
                        })
                      }
                    >
                      <option value="test">Test Mode (Sandbox Only)</option>
                      <option value="live">Live Production Mode</option>
                    </select>
                  </label>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input
                    type="checkbox"
                    checked={state.platformSettings.maintenanceMode}
                    onChange={(e) => updatePlatformSettings({ maintenanceMode: e.target.checked })}
                  />
                  <span>Maintenance mode (displays platform maintenance notice)</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input
                    type="checkbox"
                    checked={state.platformSettings.allowNewSignups}
                    onChange={(e) => updatePlatformSettings({ allowNewSignups: e.target.checked })}
                  />
                  <span>Allow new restaurant account registrations</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input
                    type="checkbox"
                    checked={state.platformSettings.enforceVerifiedReviews}
                    onChange={(e) =>
                      updatePlatformSettings({ enforceVerifiedReviews: e.target.checked })
                    }
                  />
                  <span>Enforce verified completed order requirement for customer reviews</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input
                    type="checkbox"
                    checked={state.platformSettings.requireActiveSubscriptionForQr}
                    onChange={(e) =>
                      updatePlatformSettings({ requireActiveSubscriptionForQr: e.target.checked })
                    }
                  />
                  <span>Require active trial or paid subscription for live QR ordering</span>
                </label>
              </div>
            </>
          )}
        </main>
      </div>

      {selectedRestaurant && (
        <div
          className="pa-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect ${selectedRestaurant.name}`}
          onClick={() => setSelectedRestaurantId(null)}
        >
          <div className="pa-drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="pa-drawer-head">
              <div>
                <h2 style={{ margin: 0, fontSize: 18 }}>{selectedRestaurant.name}</h2>
                <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
                  <code>{selectedRestaurant.slug}</code> · Registered{' '}
                  {selectedRestaurant.createdAt ? selectedRestaurant.createdAt.slice(0, 10) : 'Recent'}
                </div>
              </div>
              <button
                type="button"
                className="pa-btn"
                onClick={() => setSelectedRestaurantId(null)}
                aria-label="Close restaurant details"
              >
                <X size={15} />
              </button>
            </div>
            <div className="pa-drawer-body">
              <div className="pa-detail-grid">
                <div className="pa-detail-box">
                  <div style={{ fontSize: 11, opacity: 0.7 }}>Owner Contact</div>
                  <strong>{selectedRestaurantOv?.ownerName || selectedRestaurant.managerName}</strong>
                  <div>{selectedRestaurantOv?.ownerEmail || selectedRestaurant.email}</div>
                  <div>{selectedRestaurantOv?.ownerPhone || selectedRestaurant.phone || '—'}</div>
                </div>
                <div className="pa-detail-box">
                  <div style={{ fontSize: 11, opacity: 0.7 }}>Subscription</div>
                  <strong style={{ textTransform: 'capitalize' }}>
                    {selectedRestaurantOv?.subscription.planName ||
                      state.subscriptions.find((s) => s.restaurantId === selectedRestaurant.id)?.planId ||
                      'Starter'}{' '}
                    ({selectedRestaurantOv?.subscription.status || 'active'})
                  </strong>
                  <div>Cycle: {selectedRestaurantOv?.subscription.billingCycle || 'monthly'}</div>
                  <div>
                    Period End:{' '}
                    {selectedRestaurantOv?.subscription.currentPeriodEnd
                      ? selectedRestaurantOv.subscription.currentPeriodEnd.slice(0, 10)
                      : '—'}
                  </div>
                </div>
                <div className="pa-detail-box">
                  <div style={{ fontSize: 11, opacity: 0.7 }}>Resource Usage</div>
                  <div>Outlets owned: {selectedRestaurantOv?.ownerOutletsCount ?? 1}</div>
                  <div>Active Staff: {selectedRestaurantOv?.staffCount ?? state.staff.filter((s) => s.restaurantId === selectedRestaurant.id).length}</div>
                  <div>Tables: {selectedRestaurantOv?.tableCount ?? state.tables.filter((t) => t.restaurantId === selectedRestaurant.id).length}</div>
                  <div>Storage: {selectedRestaurantOv?.storageMb ?? 0} MB</div>
                </div>
                <div className="pa-detail-box">
                  <div style={{ fontSize: 11, opacity: 0.7 }}>Orders &amp; Revenue</div>
                  <div>Orders: {selectedRestaurantOv?.orderCount ?? state.orders.filter((o) => o.restaurantId === selectedRestaurant.id).length}</div>
                  <div>Sales GMV: ₹{Math.round(selectedRestaurantOv?.salesGmvInr ?? 0).toLocaleString('en-IN')}</div>
                  <div>SCANZA SaaS Paid: ₹{Math.round(selectedRestaurantOv?.subscriptionRevenueInr ?? 0).toLocaleString('en-IN')}</div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`pa-btn ${selectedRestaurant.platformSuspended ? 'teal' : 'danger'}`}
                  onClick={() => {
                    const willSuspend = !selectedRestaurant.platformSuspended;
                    setPendingConfirm({
                      title: willSuspend
                        ? `Suspend ${selectedRestaurant.name}?`
                        : `Reactivate ${selectedRestaurant.name}?`,
                      description: willSuspend
                        ? 'Suspending immediately locks restaurant dashboard actions and public QR ordering.'
                        : 'Reactivating restores dashboard access for this restaurant.',
                      confirmLabel: willSuspend ? 'Suspend Account' : 'Reactivate Account',
                      tone: willSuspend ? 'danger' : 'primary',
                      onConfirm: () => {
                        adminToggleRestaurantSuspended(selectedRestaurant.id);
                        showToast(
                          `${selectedRestaurant.name} ${willSuspend ? 'suspended' : 'reactivated'}.`
                        );
                      },
                    });
                  }}
                >
                  {selectedRestaurant.platformSuspended ? 'Reactivate Account' : 'Suspend Account'}
                </button>
                <button
                  type="button"
                  className="pa-btn teal"
                  onClick={async () => {
                    const res = await adminManageSubscription({
                      restaurantId: selectedRestaurant.id,
                      action: 'extend_trial',
                      extendDays: 14,
                      reason: 'Platform Owner 14-day trial extension',
                    });
                    showToast(res.ok ? 'Extended trial by 14 days.' : res.error || 'Failed');
                  }}
                >
                  Extend Trial +14d
                </button>
              </div>

              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>Payment History</h3>
                {(platformOverview?.invoices || state.subscriptionInvoices)
                  .filter((i) => i.restaurantId === selectedRestaurant.id)
                  .slice(0, 8)
                  .map((inv) => (
                    <div
                      key={inv.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: '8px 0',
                        borderBottom: '1px solid var(--color-border)',
                        fontSize: 12.5,
                      }}
                    >
                      <span>{inv.issuedAt} · {inv.planId} ({inv.billingCycle})</span>
                      <span>
                        <strong>₹{inv.amountInr.toLocaleString('en-IN')}</strong> · {inv.status}
                      </span>
                    </div>
                  ))}
              </div>

              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>Support Requests</h3>
                {state.supportTickets
                  .filter((t) => t.restaurantId === selectedRestaurant.id)
                  .slice(0, 5)
                  .map((tkt) => (
                    <div
                      key={tkt.id}
                      style={{
                        padding: 8,
                        borderRadius: 8,
                        border: '1px solid var(--color-border)',
                        marginBottom: 6,
                        fontSize: 12.5,
                      }}
                    >
                      <strong>{tkt.subject}</strong> · {tkt.status}
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        onClose={() => {
          if (!confirmBusy) setPendingConfirm(null);
        }}
        onConfirm={async () => {
          if (!pendingConfirm) return;
          setConfirmBusy(true);
          try {
            await pendingConfirm.onConfirm();
          } finally {
            setConfirmBusy(false);
            setPendingConfirm(null);
          }
        }}
        title={pendingConfirm?.title || ''}
        description={pendingConfirm?.description || ''}
        confirmLabel={pendingConfirm?.confirmLabel}
        tone={pendingConfirm?.tone}
        busy={confirmBusy}
      />
    </div>
  );
}

function PlanEditorCard({
  plan,
  onSave,
  onUpsertFull,
}: {
  plan: SubscriptionPlanConfig;
  onSave: (plan: SubscriptionPlanConfig, monthly: number, annual: number, maxTables: string) => void;
  onUpsertFull: (payload: {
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
    archive?: boolean;
  }) => Promise<void>;
}) {
  const [name, setName] = useState(plan.name);
  const [tagline, setTagline] = useState(plan.tagline);
  const [monthly, setMonthly] = useState(plan.monthlyPriceInr);
  const [annual, setAnnual] = useState(plan.annualPriceInr);
  const [maxTables, setMaxTables] = useState(plan.maxTables === null ? '' : String(plan.maxTables));
  const [maxOrders, setMaxOrders] = useState(
    plan.maxMonthlyOrders === null ? '' : String(plan.maxMonthlyOrders)
  );
  const [maxStaff, setMaxStaff] = useState(plan.maxStaff === null ? '' : String(plan.maxStaff));
  const [maxOutlets, setMaxOutlets] = useState(
    plan.maxOutlets === null ? '' : String(plan.maxOutlets)
  );
  const [maxStorageMb, setMaxStorageMb] = useState(
    plan.maxStorageMb === null ? '' : String(plan.maxStorageMb)
  );
  const [trialDays, setTrialDays] = useState(plan.trialDays);
  const [trialEnabled, setTrialEnabled] = useState(plan.trialEnabled);
  const [gracePeriodDays, setGracePeriodDays] = useState(plan.gracePeriodDays);
  const [isPopular, setIsPopular] = useState(Boolean(plan.highlighted));
  const [isPublic, setIsPublic] = useState(plan.isPublic !== false);
  const [saving, setSaving] = useState(false);

  const toLimitVal = (raw: string) => (raw.trim() === '' ? null : Math.max(0, Number(raw)));

  const handleFullSave = async (archive = false) => {
    setSaving(true);
    await onUpsertFull({
      slug: plan.id,
      name,
      tagline,
      monthlyPriceInr: Math.max(0, monthly),
      annualPriceInr: Math.max(0, annual),
      limits: {
        max_tables: toLimitVal(maxTables),
        max_monthly_orders: toLimitVal(maxOrders),
        max_staff: toLimitVal(maxStaff),
        max_outlets: toLimitVal(maxOutlets),
        max_storage_mb: toLimitVal(maxStorageMb),
        max_menu_items: plan.maxMenuItems,
        max_reservations: plan.maxReservations,
      },
      trialDays: Math.max(0, trialDays),
      trialEnabled,
      gracePeriodDays: Math.max(0, gracePeriodDays),
      isPopular,
      isPublic: archive ? false : isPublic,
      isActive: archive ? false : true,
      isCustomPricing: plan.isCustomPricing,
      displayOrder: plan.displayOrder,
      archive,
    });
    setSaving(false);
  };

  return (
    <div
      className="pa-card"
      data-testid={`admin-plan-card-${plan.id}`}
      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <strong style={{ fontSize: 17, color: 'var(--color-text-primary)' }}>{plan.name}</strong>
        <div style={{ display: 'flex', gap: 6 }}>
          {isPopular && (
            <span className="pa-pill trial">
              <Sparkles size={11} /> Popular
            </span>
          )}
          <span className={`pa-pill ${plan.active && !plan.archivedAt ? 'active' : 'expired'}`}>
            {plan.archivedAt ? 'Archived' : isPublic ? 'Public' : 'Hidden'}
          </span>
        </div>
      </div>

      <label style={{ display: 'grid', gap: 4 }}>
        <span style={{ fontSize: 11.5, fontWeight: 600 }}>Plan Name</span>
        <input className="pa-input" value={name} onChange={(e) => setName(e.target.value)} />
      </label>

      <label style={{ display: 'grid', gap: 4 }}>
        <span style={{ fontSize: 11.5, fontWeight: 600 }}>Tagline</span>
        <input className="pa-input" value={tagline} onChange={(e) => setTagline(e.target.value)} />
      </label>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <label style={{ display: 'grid', gap: 4 }}>
          <span style={{ fontSize: 11.5, fontWeight: 600 }}>Monthly (INR)</span>
          <input
            type="number"
            className="pa-input"
            value={monthly}
            onChange={(e) => setMonthly(Number(e.target.value))}
          />
        </label>
        <label style={{ display: 'grid', gap: 4 }}>
          <span style={{ fontSize: 11.5, fontWeight: 600 }}>Annual (INR)</span>
          <input
            type="number"
            className="pa-input"
            value={annual}
            onChange={(e) => setAnnual(Number(e.target.value))}
          />
        </label>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <label style={{ display: 'grid', gap: 4 }}>
          <span style={{ fontSize: 11.5, fontWeight: 600 }}>Max Tables (blank=Unlim)</span>
          <input
            type="number"
            className="pa-input"
            value={maxTables}
            placeholder="Unlimited"
            onChange={(e) => setMaxTables(e.target.value)}
          />
        </label>
        <label style={{ display: 'grid', gap: 4 }}>
          <span style={{ fontSize: 11.5, fontWeight: 600 }}>Monthly Orders</span>
          <input
            type="number"
            className="pa-input"
            value={maxOrders}
            placeholder="Unlimited"
            onChange={(e) => setMaxOrders(e.target.value)}
          />
        </label>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
        <label style={{ display: 'grid', gap: 4 }}>
          <span style={{ fontSize: 11.5, fontWeight: 600 }}>Max Staff</span>
          <input
            type="number"
            className="pa-input"
            value={maxStaff}
            placeholder="Unlim"
            onChange={(e) => setMaxStaff(e.target.value)}
          />
        </label>
        <label style={{ display: 'grid', gap: 4 }}>
          <span style={{ fontSize: 11.5, fontWeight: 600 }}>Max Outlets</span>
          <input
            type="number"
            className="pa-input"
            value={maxOutlets}
            placeholder="Unlim"
            onChange={(e) => setMaxOutlets(e.target.value)}
          />
        </label>
        <label style={{ display: 'grid', gap: 4 }}>
          <span style={{ fontSize: 11.5, fontWeight: 600 }}>Storage (MB)</span>
          <input
            type="number"
            className="pa-input"
            value={maxStorageMb}
            placeholder="Unlim"
            onChange={(e) => setMaxStorageMb(e.target.value)}
          />
        </label>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <label style={{ display: 'grid', gap: 4 }}>
          <span style={{ fontSize: 11.5, fontWeight: 600 }}>Trial Days</span>
          <input
            type="number"
            className="pa-input"
            value={trialDays}
            onChange={(e) => setTrialDays(Number(e.target.value))}
          />
        </label>
        <label style={{ display: 'grid', gap: 4 }}>
          <span style={{ fontSize: 11.5, fontWeight: 600 }}>Grace Days</span>
          <input
            type="number"
            className="pa-input"
            value={gracePeriodDays}
            onChange={(e) => setGracePeriodDays(Number(e.target.value))}
          />
        </label>
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 12 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <input
            type="checkbox"
            checked={trialEnabled}
            onChange={(e) => setTrialEnabled(e.target.checked)}
          />
          Trial Enabled
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <input
            type="checkbox"
            checked={isPopular}
            onChange={(e) => setIsPopular(e.target.checked)}
          />
          Popular
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(e) => setIsPublic(e.target.checked)}
          />
          Public Pricing
        </label>
      </div>

      <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
        <button
          type="button"
          className="pa-btn coral"
          style={{ flex: 1 }}
          disabled={saving}
          onClick={() => {
            if (plan.dbId) {
              void handleFullSave(false);
            } else {
              onSave(plan, monthly, annual, maxTables);
            }
          }}
        >
          {saving ? 'Saving...' : 'Save Plan Config'}
        </button>
        {plan.dbId && (
          <button
            type="button"
            className="pa-btn"
            disabled={saving}
            onClick={() => void handleFullSave(!plan.archivedAt)}
            title={plan.archivedAt ? 'Restore Plan' : 'Archive Plan'}
          >
            <Archive size={13} />
            {plan.archivedAt ? 'Restore' : 'Archive'}
          </button>
        )}
      </div>
    </div>
  );
}
