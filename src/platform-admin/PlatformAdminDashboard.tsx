import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Building2,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Flag,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Search,
  Settings,
  Shield,
  Sliders,
  X,
} from 'lucide-react';
import { ScanzaLogo } from '../components/ScanzaLogo';
import { isSubscriptionActiveOrTrial } from '../services/plansService';
import { useScanzaStore } from '../store/scanzaStore';
import type {
  PlatformAdminNavId,
  SubscriptionPlanConfig,
  SubscriptionStatus,
} from '../types/scanza';
import './PlatformAdminDashboard.css';

const ADMIN_NAV: { id: PlatformAdminNavId; label: string; icon: React.ReactNode }[] = [
  { id: 'overview', label: 'Platform Overview', icon: <LayoutDashboard size={16} /> },
  { id: 'restaurants', label: 'Restaurants', icon: <Building2 size={16} /> },
  { id: 'subscriptions', label: 'Subscriptions', icon: <CreditCard size={16} /> },
  { id: 'plans', label: 'Plans & Pricing', icon: <Layers size={16} /> },
  { id: 'analytics', label: 'Platform Analytics', icon: <BarChart3 size={16} /> },
  { id: 'orders', label: 'Orders Overview', icon: <ClipboardList size={16} /> },
  { id: 'reviews', label: 'Reviews Moderation', icon: <Flag size={16} /> },
  { id: 'support', label: 'Support Requests', icon: <LifeBuoy size={16} /> },
  { id: 'activity-logs', label: 'Activity Logs', icon: <Activity size={16} /> },
  { id: 'settings', label: 'Platform Settings', icon: <Settings size={16} /> },
];

export default function PlatformAdminDashboard() {
  const navigate = useNavigate();
  const {
    state,
    adminUpdatePlan,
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
  const [toast, setToast] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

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

  const metrics = useMemo(() => {
    const activeSubs = state.subscriptions.filter((s) => isSubscriptionActiveOrTrial(s)).length;
    const paidSubs = state.subscriptions.filter((s) => s.status === 'active');
    const mrr = paidSubs.reduce((sum, s) => {
      const plan = state.subscriptionPlans.find((p) => p.id === s.planId);
      if (!plan) return sum;
      return sum + (s.billingCycle === 'annual' ? Math.round(plan.annualPriceInr / 12) : plan.monthlyPriceInr);
    }, 0);
    const totalGmv = state.orders.reduce((sum, o) => sum + o.total, 0);
    return {
      totalRestaurants: state.restaurants.length,
      activeSubs,
      mrr,
      totalGmv,
      totalOrders: state.orders.length,
    };
  }, [state.restaurants.length, state.subscriptions, state.subscriptionPlans, state.orders]);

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
            style={{ background: 'rgba(255,255,255,0.12)', borderColor: 'transparent', color: '#fff' }}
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
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, color: '#006159' }}>
              <Shield size={16} color="#EF8478" />
              SCANZA SaaS Operator Console
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {toast && (
              <span className="pa-pill active" role="status">
                <CheckCircle2 size={13} /> {toast}
              </span>
            )}
            <Link to="/" className="pa-btn" style={{ textDecoration: 'none' }}>
              Public Site
            </Link>
          </div>
        </header>

        <main className="pa-content">
          {activeNav === 'overview' && (
            <>
              <div className="pa-page-head">
                <div>
                  <h1>Platform Overview</h1>
                  <p>Multi-tenant health, SaaS MRR, restaurant subscriptions, and moderation queues.</p>
                </div>
              </div>

              <div className="pa-kpi-grid">
                <div className="pa-card">
                  <div className="pa-kpi-lbl">Onboarded Restaurants</div>
                  <div className="pa-kpi-val">{metrics.totalRestaurants}</div>
                  <div style={{ fontSize: 12, color: '#435755' }}>
                    {metrics.activeSubs} eligible / active plans
                  </div>
                </div>
                <div className="pa-card">
                  <div className="pa-kpi-lbl">Estimated Monthly SaaS MRR</div>
                  <div className="pa-kpi-val">₹{metrics.mrr.toLocaleString('en-IN')}</div>
                  <div style={{ fontSize: 12, color: '#435755' }}>
                    From paid active tenant plans
                  </div>
                </div>
                <div className="pa-card">
                  <div className="pa-kpi-lbl">Cross-Tenant Orders Tracked</div>
                  <div className="pa-kpi-val">{metrics.totalOrders}</div>
                  <div style={{ fontSize: 12, color: '#435755' }}>
                    GMV ₹{Math.round(metrics.totalGmv).toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="pa-card">
                  <div className="pa-kpi-lbl">Support &amp; Moderation Queue</div>
                  <div className="pa-kpi-val">{openTicketsCount + flaggedReviewsCount}</div>
                  <div style={{ fontSize: 12, color: '#435755' }}>
                    {openTicketsCount} open tickets · {flaggedReviewsCount} flagged reviews
                  </div>
                </div>
              </div>

              <div className="pa-grid-2">
                <div className="pa-card">
                  <h2 style={{ margin: '0 0 12px', fontSize: 16, color: '#004842' }}>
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
                                <div style={{ fontSize: 12, color: '#6c7e7b' }}>/res/{rest.slug}/res-dash</div>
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
                  <h2 style={{ margin: '0 0 12px', fontSize: 16, color: '#004842' }}>
                    Latest Support Requests
                  </h2>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {state.supportTickets.slice(0, 4).map((tkt) => (
                      <div
                        key={tkt.id}
                        style={{
                          padding: 12,
                          borderRadius: 12,
                          border: '1px solid var(--scz-border)',
                          background: 'var(--scz-bg-secondary)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                          <strong>{tkt.subject}</strong>
                          <span className={`pa-pill ${tkt.status}`}>{tkt.status.replace('_', ' ')}</span>
                        </div>
                        <div style={{ fontSize: 12, color: '#435755', marginTop: 4 }}>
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
                  <Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: '#6c7e7b' }} />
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
                      <th>Owner / Manager</th>
                      <th>Tables / Orders</th>
                      <th>Subscription</th>
                      <th>Status</th>
                      <th>Control</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRestaurants.map((rest) => {
                      const sub = state.subscriptions.find((s) => s.restaurantId === rest.id);
                      const tableCount = state.tables.filter((t) => t.restaurantId === rest.id).length;
                      const orderCount = state.orders.filter((o) => o.restaurantId === rest.id).length;
                      return (
                        <tr key={rest.id}>
                          <td>
                            <strong>{rest.name}</strong>
                            <div style={{ fontSize: 12, color: '#6c7e7b' }}>
                              {rest.location} · <code>{rest.slug}</code>
                            </div>
                          </td>
                          <td>
                            {rest.managerName}
                            <div style={{ fontSize: 12, color: '#6c7e7b' }}>{rest.email}</div>
                          </td>
                          <td>
                            {tableCount} tables · {orderCount} orders
                          </td>
                          <td style={{ textTransform: 'capitalize' }}>
                            {sub ? `${sub.planId} (${sub.status})` : 'No Plan'}
                          </td>
                          <td>
                            <span className={`pa-pill ${rest.platformSuspended ? 'suspended' : 'active'}`}>
                              {rest.platformSuspended ? 'Suspended' : 'Operational'}
                            </span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className={`pa-btn ${rest.platformSuspended ? 'teal' : ''}`}
                              onClick={() => {
                                adminToggleRestaurantSuspended(rest.id);
                                showToast(
                                  `${rest.name} ${rest.platformSuspended ? 'restored' : 'suspended'}.`
                                );
                              }}
                            >
                              {rest.platformSuspended ? 'Restore Access' : 'Suspend Tenant'}
                            </button>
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
                  <h1>Subscriptions &amp; Invoices</h1>
                  <p>Manage trial extensions, renewals, status overrides, and billing ledger.</p>
                </div>
              </div>

              <div className="pa-card pa-table-wrap">
                <table className="pa-table">
                  <thead>
                    <tr>
                      <th>Restaurant</th>
                      <th>Plan &amp; Cycle</th>
                      <th>Status</th>
                      <th>Period Ends</th>
                      <th>Override Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.restaurants.map((rest) => {
                      const sub = state.subscriptions.find((s) => s.restaurantId === rest.id);
                      return (
                        <tr key={rest.id}>
                          <td>
                            <strong>{rest.name}</strong>
                          </td>
                          <td style={{ textTransform: 'capitalize' }}>
                            {sub ? `${sub.planId} · ${sub.billingCycle}` : 'No subscription'}
                          </td>
                          <td>
                            <span className={`pa-pill ${sub?.status || 'expired'}`}>
                              {sub?.status || 'none'}
                            </span>
                          </td>
                          <td>{sub ? sub.currentPeriodEnd.slice(0, 10) : '—'}</td>
                          <td>
                            {sub ? (
                              <select
                                className="pa-select"
                                value={sub.status}
                                onChange={(e) => {
                                  adminUpdateSubscriptionStatus(
                                    rest.id,
                                    e.target.value as SubscriptionStatus
                                  );
                                  showToast(`Updated ${rest.name} subscription to ${e.target.value}.`);
                                }}
                                aria-label={`Subscription status for ${rest.name}`}
                              >
                                <option value="trial">Trial</option>
                                <option value="active">Active</option>
                                <option value="past_due">Past Due</option>
                                <option value="expired">Expired</option>
                                <option value="cancelled">Cancelled</option>
                              </select>
                            ) : (
                              <span style={{ fontSize: 12, color: '#6c7e7b' }}>Pending onboarding</span>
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
                      <th>Plan</th>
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
                        <td style={{ textTransform: 'capitalize' }}>{inv.planId} ({inv.billingCycle})</td>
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
                  <h1>Plans &amp; Pricing Controls</h1>
                  <p>Configure SaaS tiers, table limits, and pricing reflected across onboarding and billing.</p>
                </div>
              </div>

              <div className="pa-plans-grid">
                {state.subscriptionPlans.map((plan) => (
                  <PlanEditorCard key={plan.id} plan={plan} onSave={handlePlanPriceSave} />
                ))}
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
                          <span style={{ color: '#006159', fontWeight: 600 }}>
                            {getRestaurantName(rev.restaurantId)}
                          </span>{' '}
                          · Order <code>{rev.orderNumber}</code> · {rev.overall}★
                        </div>
                        <span className={`pa-pill ${status}`}>{status}</span>
                      </div>
                      <p style={{ margin: '8px 0 12px', color: '#435755' }}>{rev.comment}</p>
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
                        <div style={{ fontSize: 12.5, color: '#435755', marginTop: 2 }}>
                          {tkt.restaurantName} · {tkt.ownerName} ({tkt.ownerEmail}) · {tkt.category} · Priority: {tkt.priority}
                        </div>
                      </div>
                      <span className={`pa-pill ${tkt.status}`}>{tkt.status.replace('_', ' ')}</span>
                    </div>
                    <p style={{ margin: '10px 0', color: '#0e2422' }}>{tkt.message}</p>
                    {tkt.adminReply && (
                      <div
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          background: 'var(--scz-teal-tint)',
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

          {activeNav === 'activity-logs' && (
            <>
              <div className="pa-page-head">
                <div>
                  <h1>Platform Activity Logs</h1>
                  <p>System-wide operational and subscription audit trail across restaurants.</p>
                </div>
              </div>
              <div className="pa-card pa-table-wrap">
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
                    {state.activityLogs.slice(0, 25).map((log) => (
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
                  <p>SaaS operator switches governing signups, trial lengths, and verification policy.</p>
                </div>
              </div>
              <div className="pa-card" style={{ maxWidth: 680, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#006159', fontWeight: 700 }}>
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
                  <span style={{ fontWeight: 600, fontSize: 13 }}>Default Trial Length (Days)</span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    className="pa-input"
                    value={state.platformSettings.defaultTrialDays}
                    onChange={(e) =>
                      updatePlatformSettings({ defaultTrialDays: Math.max(1, Number(e.target.value)) })
                    }
                  />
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
    </div>
  );
}

function PlanEditorCard({
  plan,
  onSave,
}: {
  plan: SubscriptionPlanConfig;
  onSave: (plan: SubscriptionPlanConfig, monthly: number, annual: number, maxTables: string) => void;
}) {
  const [monthly, setMonthly] = useState(plan.monthlyPriceInr);
  const [annual, setAnnual] = useState(plan.annualPriceInr);
  const [maxTables, setMaxTables] = useState(plan.maxTables === null ? '' : String(plan.maxTables));

  return (
    <div className="pa-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong style={{ fontSize: 17, color: '#004842' }}>{plan.name}</strong>
        <span className="pa-pill active">{plan.active ? 'Published' : 'Archived'}</span>
      </div>
      <p style={{ margin: 0, fontSize: 12.5, color: '#435755' }}>{plan.tagline}</p>
      <label style={{ display: 'grid', gap: 4 }}>
        <span style={{ fontSize: 12, fontWeight: 600 }}>Monthly Price (INR)</span>
        <input
          type="number"
          className="pa-input"
          value={monthly}
          onChange={(e) => setMonthly(Number(e.target.value))}
        />
      </label>
      <label style={{ display: 'grid', gap: 4 }}>
        <span style={{ fontSize: 12, fontWeight: 600 }}>Annual Price (INR)</span>
        <input
          type="number"
          className="pa-input"
          value={annual}
          onChange={(e) => setAnnual(Number(e.target.value))}
        />
      </label>
      <label style={{ display: 'grid', gap: 4 }}>
        <span style={{ fontSize: 12, fontWeight: 600 }}>Max Tables (blank = Unlimited)</span>
        <input
          type="number"
          className="pa-input"
          value={maxTables}
          placeholder="Unlimited"
          onChange={(e) => setMaxTables(e.target.value)}
        />
      </label>
      <button
        type="button"
        className="pa-btn coral"
        onClick={() => onSave(plan, monthly, annual, maxTables)}
      >
        Save Plan Config
      </button>
    </div>
  );
}
