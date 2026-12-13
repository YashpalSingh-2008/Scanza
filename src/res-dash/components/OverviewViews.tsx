import { useEffect, useState } from 'react';
import type { FC } from 'react';
import {
  Activity,
  ChefHat,
  Clock,
  DollarSign,
  Download,
  ExternalLink,
  Plus,
  QrCode,
  ShoppingBag,
  Sparkles,
  Star,
  TrendingUp,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { FORECAST_DATA, REVENUE_SERIES_BY_RANGE } from '../../data/seedData';
import { analyticsService } from '../../services/analyticsService';
import { buildRestaurantRoute } from '../../services/permissions';
import { buildTableQrPath } from '../../services/qrService';
import {
  formatINR,
  getServiceRequestStatusLabel,
  getTimeGreeting,
  getTableStatusLabel,
} from '../../utils/scanzaFormatters';
import type {
  CustomerRecord,
  DateRangeKey,
  DiningTable,
  InventoryItem,
  MenuItem,
  NavSectionId,
  RestaurantAnalyticsData,
  RestaurantProfile,
  RestaurantStatus,
  ReviewRecord,
  ScanzaOrder,
  ServiceRequestRecord,
  StaffMember,
} from '../../types/scanza';
import { ForecastSvgChart, OrderStatusBadge, RevenueSvgChart } from './DashboardCharts';

export interface OverviewViewsProps {
  activeRestaurant: RestaurantProfile;
  dateRange: DateRangeKey;
  setDateRange: (range: DateRangeKey) => void;
  orders: ScanzaOrder[];
  tables: DiningTable[];
  menuItems: MenuItem[];
  serviceRequests: ServiceRequestRecord[];
  customers: CustomerRecord[];
  reviews: ReviewRecord[];
  inventory: InventoryItem[];
  staff: StaffMember[];
  rangeMultiplier: number;
  canCreateOrders?: boolean;
  isLiveSession?: boolean;
  setActiveNav: (nav: NavSectionId) => void;
  onOpenNewOrderModal: () => void;
  onSelectOrder: (orderId: string) => void;
  onUpdateRestaurantStatus: (id: string, status: RestaurantStatus) => void;
  onUpdateOrderStatus: (id: string, status: ScanzaOrder['status']) => void;
  onAcknowledgeRequest: (requestId: string) => void;
  onExportSummary: () => void;
  onNotify: (msg: string) => void;
}

export const CommandCenterView: FC<OverviewViewsProps> = ({
  activeRestaurant,
  dateRange,
  setDateRange,
  orders,
  tables,
  menuItems,
  serviceRequests,
  reviews,
  rangeMultiplier,
  canCreateOrders = true,
  isLiveSession = false,
  onOpenNewOrderModal,
  onSelectOrder,
  onUpdateRestaurantStatus,
  onAcknowledgeRequest,
  onExportSummary,
  setActiveNav,
}) => {
  const [liveAnalytics, setLiveAnalytics] = useState<RestaurantAnalyticsData | null>(null);

  useEffect(() => {
    if (!isLiveSession || !activeRestaurant.id) return;
    const days = dateRange === 'today' ? 1 : dateRange === '7d' ? 7 : 14;
    let active = true;
    void analyticsService.fetchRestaurantAnalytics(activeRestaurant.id, days).then((res) => {
      if (active && res.ok) setLiveAnalytics(res.data);
    });
    return () => {
      active = false;
    };
  }, [isLiveSession, activeRestaurant.id, dateRange, orders.length]);

  const occupiedTables = tables.filter((t) => t.status !== 'available' && t.status !== 'cleaning');
  const activeOrders = orders.filter((o) =>
    ['new', 'accepted', 'preparing', 'ready'].includes(o.status)
  );
  const billRequests = tables.filter((t) => t.status === 'bill-requested');
  const delayedOrders = activeOrders.filter((o) => o.elapsedMins >= 14);
  const topDishes = menuItems
    .slice()
    .sort((a, b) => b.ordersThisWeek - a.ordersThisWeek)
    .slice(0, 5);

  const revenueSeries = isLiveSession
    ? (liveAnalytics?.series || []).map((pt) => ({
        label: pt.label,
        revenue: Number(pt.revenue || 0),
        orders: pt.orders || 0,
        previous: 0,
      }))
    : REVENUE_SERIES_BY_RANGE[dateRange];
  const hasSeedKpi = !isLiveSession && activeRestaurant.kpiSnapshot.orders > 0;
  const dynamicOrdersRevenue = orders
    .filter((o) => o.status !== 'cancelled')
    .reduce((sum, o) => sum + o.total, 0);
  const baseRevenue = hasSeedKpi
    ? Math.round(activeRestaurant.kpiSnapshot.revenue * rangeMultiplier)
    : 0;
  const revDisplay = isLiveSession && liveAnalytics
    ? Math.max(Number(liveAnalytics.summary.grossRevenue || 0), dynamicOrdersRevenue)
    : Math.max(baseRevenue, dynamicOrdersRevenue);
  const ordersDisplay = isLiveSession && liveAnalytics
    ? Math.max(liveAnalytics.summary.totalOrders || 0, orders.length)
    : hasSeedKpi
      ? Math.max(Math.round(activeRestaurant.kpiSnapshot.orders * rangeMultiplier), orders.length)
      : orders.length;
  const aovDisplay = isLiveSession && liveAnalytics
    ? Math.round(Number(liveAnalytics.summary.avgOrderValue || 0)) || (orders.length > 0 ? Math.round(dynamicOrdersRevenue / orders.length) : 0)
    : hasSeedKpi
      ? activeRestaurant.kpiSnapshot.aov
      : orders.length > 0
        ? Math.round(dynamicOrdersRevenue / orders.length)
        : 0;
  const defaultQrTable =
    tables.find((t) => t.number === activeRestaurant.defaultTableNumber) || tables[0];
  const avgPrepDisplay = hasSeedKpi
    ? activeRestaurant.kpiSnapshot.prepMins
    : activeOrders.length > 0
      ? Math.max(1, Math.round(activeOrders.reduce((sum, o) => sum + o.elapsedMins, 0) / activeOrders.length))
      : activeRestaurant.avgPrepTargetMins || 15;
  const ratingDisplay = hasSeedKpi
    ? activeRestaurant.kpiSnapshot.satisfaction
    : reviews.length > 0
      ? Number((reviews.reduce((sum, r) => sum + r.overall, 0) / reviews.length).toFixed(1))
      : activeRestaurant.rating > 0
        ? Number(activeRestaurant.rating.toFixed(1))
        : 0;

  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">
            {getTimeGreeting()}, {activeRestaurant.managerName}
          </h1>
          <p className="os-page-sub">
            {activeRestaurant.name} · {activeRestaurant.location} · Live QR, POS & Kitchen Sync
          </p>
        </div>

        <div className="os-head-actions">
          <div className="os-seg">
            {(['today', '7d', '30d'] as DateRangeKey[]).map((r) => (
              <button
                key={r}
                type="button"
                className={`os-seg-btn ${dateRange === r ? 'active' : ''}`}
                onClick={() => setDateRange(r)}
              >
                {r === 'today' ? 'Today' : r === '7d' ? '7 Days' : '30 Days'}
              </button>
            ))}
          </div>

          <div className="os-seg">
            {(['open', 'paused', 'closed'] as RestaurantStatus[]).map((st) => (
              <button
                key={st}
                type="button"
                className={`os-seg-btn ${activeRestaurant.status === st ? 'active' : ''}`}
                onClick={() => onUpdateRestaurantStatus(activeRestaurant.id, st)}
              >
                {st === 'open' ? 'Open' : st === 'paused' ? 'Paused' : 'Closed'}
              </button>
            ))}
          </div>

          <Link
            to={buildTableQrPath(
              activeRestaurant.slug,
              defaultQrTable?.number || activeRestaurant.defaultTableNumber,
              defaultQrTable?.qrToken
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="os-btn"
            style={{ textDecoration: 'none' }}
          >
            <QrCode size={15} />
            Live QR Menu
            <ExternalLink size={13} />
          </Link>

          <button type="button" className="os-btn" onClick={onExportSummary}>
            <Download size={15} />
            Export
          </button>

          <button
            type="button"
            className="os-btn os-btn-primary"
            disabled={!canCreateOrders}
            title={canCreateOrders ? 'Create new order' : 'Active subscription required to create orders'}
            onClick={onOpenNewOrderModal}
          >
            <Plus size={15} />
            {canCreateOrders ? 'New Order' : 'Plan Required'}
          </button>
        </div>
      </div>

      {/* 6 Executive KPIs */}
      <div className="os-kpi-grid">
        <div className="os-kpi-card">
          <div className="os-kpi-top">
            <span>Revenue</span>
            <DollarSign size={14} />
          </div>
          <div className="os-kpi-val">{formatINR(revDisplay)}</div>
          <span className="os-kpi-delta up">
            {hasSeedKpi ? `+${activeRestaurant.kpiSnapshot.revenueDelta}%` : 'Live total'}
          </span>
        </div>

        <div className="os-kpi-card">
          <div className="os-kpi-top">
            <span>Total Orders</span>
            <ShoppingBag size={14} />
          </div>
          <div className="os-kpi-val">{ordersDisplay}</div>
          <span className="os-kpi-delta up">
            {hasSeedKpi ? `+${activeRestaurant.kpiSnapshot.ordersDelta}%` : `${activeOrders.length} active`}
          </span>
        </div>

        <div className="os-kpi-card">
          <div className="os-kpi-top">
            <span>Avg Order Value</span>
            <TrendingUp size={14} />
          </div>
          <div className="os-kpi-val">{formatINR(aovDisplay)}</div>
          <span className="os-kpi-delta up">
            {hasSeedKpi ? `+${activeRestaurant.kpiSnapshot.aovDelta}%` : 'Live orders'}
          </span>
        </div>

        <div className="os-kpi-card">
          <div className="os-kpi-top">
            <span>Table Occupancy</span>
            <Users size={14} />
          </div>
          <div className="os-kpi-val">
            {occupiedTables.length}/{tables.length}
          </div>
          <span className="os-kpi-delta up">
            {Math.round((occupiedTables.length / Math.max(tables.length, 1)) * 100)}% active
          </span>
        </div>

        <div className="os-kpi-card">
          <div className="os-kpi-top">
            <span>Avg Prep Time</span>
            <Clock size={14} />
          </div>
          <div className="os-kpi-val">{avgPrepDisplay} min</div>
          <span className="os-kpi-delta up">Target {activeRestaurant.avgPrepTargetMins}m</span>
        </div>

        <div className="os-kpi-card">
          <div className="os-kpi-top">
            <span>Guest Rating</span>
            <Star size={14} />
          </div>
          <div className="os-kpi-val">{ratingDisplay > 0 ? `${ratingDisplay}★` : '—'}</div>
          <span className="os-kpi-delta up">
            {hasSeedKpi ? `+${activeRestaurant.kpiSnapshot.satisfactionDelta}` : `${reviews.length} reviews`}
          </span>
        </div>
      </div>

      {/* Main Analytics + Action Center */}
      <div className="os-grid-main">
        <div className="os-card">
          <div className="os-card-head">
            <div>
              <h2 className="os-card-title">Revenue & Order Velocity</h2>
              <p className="os-card-sub">
                Live outlet revenue vs previous cycle ({activeRestaurant.name})
              </p>
            </div>
            <button type="button" className="os-btn os-btn-sm" onClick={() => setActiveNav('analytics')}>
              Deep Analytics
            </button>
          </div>
          <RevenueSvgChart
            data={
              revenueSeries.length > 0
                ? revenueSeries
                : [{ label: 'Today', revenue: dynamicOrdersRevenue, orders: orders.length, previous: 0 }]
            }
            multiplier={isLiveSession ? 1 : activeRestaurant.revenueMultiplier}
          />
        </div>

        <div className="os-card">
          <div className="os-card-head">
            <div>
              <h2 className="os-card-title">Live Attention Queue</h2>
              <p className="os-card-sub">Kitchen alerts & guest service pings</p>
            </div>
            <span className="os-badge lime">
              {serviceRequests.filter((r) => r.status !== 'completed').length + delayedOrders.length} open
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {serviceRequests.length === 0 && delayedOrders.length === 0 && billRequests.length === 0 && (
              <div className="os-empty-state">No urgent alerts or pending table pings.</div>
            )}
            {serviceRequests.slice(0, 3).map((req) => (
              <div
                key={req.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: '1px solid var(--os-border)',
                  background: req.status !== 'completed' ? 'var(--color-coral-tint, #F6E4DE)' : 'var(--os-bg)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>
                    {req.tableNumber} · {req.label}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--os-text-soft)' }}>
                    {req.createdAt} {req.note ? `· ${req.note}` : ''}
                  </div>
                </div>
                {req.status !== 'completed' ? (
                  <button
                    type="button"
                    className="os-btn os-btn-sm os-btn-primary"
                    onClick={() => onAcknowledgeRequest(req.id)}
                  >
                    Acknowledge
                  </button>
                ) : (
                  <span className="os-badge green">{getServiceRequestStatusLabel(req.status)}</span>
                )}
              </div>
            ))}

            {delayedOrders.slice(0, 2).map((ord) => (
              <button
                key={ord.id}
                type="button"
                className="os-btn"
                style={{ justifyContent: 'space-between', height: 'auto', padding: '10px 12px' }}
                onClick={() => onSelectOrder(ord.id)}
              >
                <span>
                  <strong>{ord.orderNumber}</strong> ({ord.tableNumber}) delayed · {ord.elapsedMins}m
                </span>
                <span className="os-badge red">Inspect</span>
              </button>
            ))}

            {billRequests.length > 0 && (
              <button
                type="button"
                className="os-btn"
                style={{ justifyContent: 'space-between', height: 'auto', padding: '10px 12px' }}
                onClick={() => setActiveNav('billing')}
              >
                <span>
                  {billRequests.map((t) => t.number).join(', ')} requested check settlement
                </span>
                <span className="os-badge amber">Settle</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Live Orders Preview + Top Dishes */}
      <div className="os-grid-2">
        <div className="os-card">
          <div className="os-card-head">
            <div>
              <h2 className="os-card-title">Recent Live Orders</h2>
              <p className="os-card-sub">Synced instantly with Customer QR Menu & KDS</p>
            </div>
            <button type="button" className="os-btn os-btn-sm" onClick={() => setActiveNav('orders')}>
              All Orders ({orders.length})
            </button>
          </div>
          <div className="os-table-wrap">
            <table className="os-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Table</th>
                  <th>Items</th>
                  <th>Total</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {orders.slice(0, 6).map((o) => (
                  <tr
                    key={o.id}
                    style={{ cursor: 'pointer' }}
                    onClick={() => onSelectOrder(o.id)}
                  >
                    <td>
                      <strong>{o.orderNumber}</strong>
                      <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>{o.orderType}</div>
                    </td>
                    <td>{o.tableNumber}</td>
                    <td>{o.items.reduce((s, i) => s + i.qty, 0)} items</td>
                    <td>
                      <strong>{formatINR(o.total)}</strong>
                    </td>
                    <td><OrderStatusBadge status={o.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="os-card">
          <div className="os-card-head">
            <div>
              <h2 className="os-card-title">Top Menu Performers</h2>
              <p className="os-card-sub">Best-selling dishes this week</p>
            </div>
            <button type="button" className="os-btn os-btn-sm" onClick={() => setActiveNav('menu')}>
              Manage Menu
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {topDishes.map((dish, idx) => (
              <div
                key={dish.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  paddingBottom: 10,
                  borderBottom: idx < topDishes.length - 1 ? '1px solid var(--os-border)' : 'none',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className={`os-veg-dot ${dish.dietary === 'non-veg' ? 'non-veg' : ''}`} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{dish.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--os-text-soft)' }}>
                      {dish.ordersThisWeek} orders · {dish.prepTimeMins}m prep
                    </div>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 700 }}>{formatINR(dish.price)}</div>
                  <span className={`os-badge ${dish.available ? 'green' : 'red'}`}>
                    {dish.available ? 'Live' : '86’d'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const LiveOperationsView: FC<OverviewViewsProps> = ({
  activeRestaurant,
  orders,
  tables,
  serviceRequests,
  onSelectOrder,
  onUpdateOrderStatus,
  onAcknowledgeRequest,
  setActiveNav,
}) => {
  const activeOrders = orders.filter((o) =>
    ['new', 'accepted', 'preparing', 'ready', 'served'].includes(o.status)
  );
  const pendingRequests = serviceRequests.filter((r) => r.status !== 'completed');

  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">Live Operations Pulse</h1>
          <p className="os-page-sub">Real-time view across QR dining tables, floor waiters, and kitchen pass</p>
        </div>
        <div className="os-head-actions">
          <Link to={buildRestaurantRoute(activeRestaurant.slug, 'kds')} className="os-btn os-btn-primary" style={{ textDecoration: 'none' }}>
            <ChefHat size={15} />
            Dedicated KDS Screen
          </Link>
          <button type="button" className="os-btn" onClick={() => setActiveNav('tables')}>
            Floor Plan
          </button>
        </div>
      </div>

      <div className="os-grid-2">
        <div className="os-card">
          <div className="os-card-head">
            <h2 className="os-card-title">Active Order Pipeline ({activeOrders.length})</h2>
            <span className="os-badge lime">Live Sync</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {activeOrders.map((o) => (
              <div
                key={o.id}
                style={{
                  border: '1px solid var(--os-border)',
                  borderRadius: 10,
                  padding: 12,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ cursor: 'pointer' }} onClick={() => onSelectOrder(o.id)}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <strong>{o.orderNumber}</strong>
                    <span className="os-badge neutral">{o.tableNumber}</span>
                    <OrderStatusBadge status={o.status} />
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--os-text-soft)', marginTop: 4 }}>
                    {o.items.map((i) => `${i.qty}× ${i.name}`).join(', ')} · {o.elapsedMins}m ago
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {o.status === 'new' && (
                    <button
                      type="button"
                      className="os-btn os-btn-sm os-btn-primary"
                      onClick={() => onUpdateOrderStatus(o.id, 'accepted')}
                    >
                      Accept
                    </button>
                  )}
                  {o.status === 'accepted' && (
                    <button
                      type="button"
                      className="os-btn os-btn-sm os-btn-primary"
                      onClick={() => onUpdateOrderStatus(o.id, 'preparing')}
                    >
                      Cook
                    </button>
                  )}
                  {o.status === 'preparing' && (
                    <button
                      type="button"
                      className="os-btn os-btn-sm os-btn-primary"
                      onClick={() => onUpdateOrderStatus(o.id, 'ready')}
                    >
                      Ready
                    </button>
                  )}
                  {o.status === 'ready' && (
                    <button
                      type="button"
                      className="os-btn os-btn-sm"
                      onClick={() => onUpdateOrderStatus(o.id, 'served')}
                    >
                      Served
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="os-card">
            <div className="os-card-head">
              <h2 className="os-card-title">Guest Table Service Pings ({pendingRequests.length})</h2>
              <Activity size={16} />
            </div>
            {serviceRequests.length === 0 ? (
              <p style={{ color: 'var(--os-muted)', fontSize: 13 }}>No table pings logged yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {serviceRequests.slice(0, 5).map((req) => (
                  <div
                    key={req.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 12px',
                      borderRadius: 10,
                      border: '1px solid var(--os-border)',
                      background: 'var(--os-bg)',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>
                        {req.tableNumber} · {req.label}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--os-text-soft)' }}>
                        {req.createdAt} {req.note ? `· "${req.note}"` : ''}
                      </div>
                    </div>
                    {req.status !== 'completed' ? (
                      <button
                        type="button"
                        className="os-btn os-btn-sm os-btn-primary"
                        onClick={() => onAcknowledgeRequest(req.id)}
                      >
                        Resolve
                      </button>
                    ) : (
                      <span className="os-badge green">{getServiceRequestStatusLabel(req.status)}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="os-card">
            <div className="os-card-head">
              <h2 className="os-card-title">Floor Occupancy Snapshot</h2>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              {tables.slice(0, 8).map((t) => (
                <div
                  key={t.id}
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    border: '1px solid var(--os-border)',
                    background: t.status === 'available' ? 'var(--os-surface)' : 'var(--os-bg)',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{t.number}</div>
                  <div style={{ fontSize: 11, color: 'var(--os-text-soft)' }}>
                    {getTableStatusLabel(t.status)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const AnalyticsView: FC<{
  activeRestaurant: RestaurantProfile;
  dateRange: DateRangeKey;
  setDateRange: (range: DateRangeKey) => void;
  orders: ScanzaOrder[];
  menuItems: MenuItem[];
  isLiveSession?: boolean;
  onExportSummary: () => void;
}> = ({
  activeRestaurant,
  dateRange,
  setDateRange,
  orders,
  menuItems,
  isLiveSession = false,
  onExportSummary,
}) => {
  const [liveAnalytics, setLiveAnalytics] = useState<RestaurantAnalyticsData | null>(null);

  useEffect(() => {
    if (!isLiveSession || !activeRestaurant.id) return;
    const days = dateRange === 'today' ? 1 : dateRange === '7d' ? 7 : 30;
    let active = true;
    void analyticsService.fetchRestaurantAnalytics(activeRestaurant.id, days).then((res) => {
      if (active && res.ok) setLiveAnalytics(res.data);
    });
    return () => {
      active = false;
    };
  }, [isLiveSession, activeRestaurant.id, dateRange, orders.length]);

  const paidOrders = orders.filter((o) => o.paymentStatus === 'Paid');
  const qrOrdersCount = orders.filter((o) => o.orderType === 'QR Order').length;
  const qrShare = Math.round((qrOrdersCount / Math.max(orders.length, 1)) * 100);
  const hasRealData = isLiveSession
    ? orders.length > 0 || (liveAnalytics?.summary.totalOrders || 0) > 0
    : activeRestaurant.kpiSnapshot.orders > 0 || orders.length > 0;
  const chartSeries = isLiveSession
    ? (liveAnalytics?.series || []).map((pt) => ({
        label: pt.label,
        revenue: Number(pt.revenue || 0),
        orders: pt.orders || 0,
        previous: 0,
      }))
    : REVENUE_SERIES_BY_RANGE[dateRange];

  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">Reports & Analytics</h1>
          <p className="os-page-sub">Revenue curves, QR adoption rate, and dish contribution margins</p>
        </div>
        <div className="os-head-actions">
          <div className="os-seg">
            {(['today', '7d', '30d'] as DateRangeKey[]).map((r) => (
              <button
                key={r}
                type="button"
                className={`os-seg-btn ${dateRange === r ? 'active' : ''}`}
                onClick={() => setDateRange(r)}
              >
                {r === 'today' ? 'Today' : r === '7d' ? '7 Days' : '30 Days'}
              </button>
            ))}
          </div>
          <button type="button" className="os-btn os-btn-primary" onClick={onExportSummary}>
            <Download size={15} />
            Export CSV Report
          </button>
        </div>
      </div>

      <div className="os-card" style={{ marginBottom: 16 }}>
        <div className="os-card-head">
          <h2 className="os-card-title">Sales Curve Comparison</h2>
          <span className="os-badge lime">QR Adoption {qrShare}%</span>
        </div>
        {hasRealData && chartSeries.length > 0 ? (
          <RevenueSvgChart
            data={chartSeries}
            multiplier={isLiveSession ? 1 : activeRestaurant.revenueMultiplier}
          />
        ) : (
          <div className="os-empty-state">
            No orders recorded for {activeRestaurant.name} yet. Sales curves will populate once
            guests or staff record orders.
          </div>
        )}
      </div>

      <div className="os-grid-2">
        <div className="os-card">
          <h2 className="os-card-title" style={{ marginBottom: 12 }}>
            Channel Breakdown
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {[
              { label: 'QR Table Ordering', pct: qrShare, count: qrOrdersCount },
              {
                label: 'Waiter / POS Dine-In',
                pct: Math.max(0, 100 - qrShare),
                count: orders.length - qrOrdersCount,
              },
              {
                label: 'Settled Invoices',
                pct: Math.round((paidOrders.length / Math.max(orders.length, 1)) * 100),
                count: paidOrders.length,
              },
            ].map((row) => (
              <div key={row.label}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 13,
                    marginBottom: 5,
                  }}
                >
                  <span>{row.label}</span>
                  <strong>
                    {row.count} ({row.pct}%)
                  </strong>
                </div>
                <div className="os-bar-track">
                  <div className="os-bar-fill lime" style={{ width: `${row.pct}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="os-card">
          <h2 className="os-card-title" style={{ marginBottom: 12 }}>
            Highest Volume Menu Items
          </h2>
          <div className="os-table-wrap">
            <table className="os-table">
              <thead>
                <tr>
                  <th>Dish</th>
                  <th>Orders</th>
                  <th>Popularity</th>
                  <th>Est. Revenue</th>
                </tr>
              </thead>
              <tbody>
                {menuItems
                  .slice()
                  .sort((a, b) => b.ordersThisWeek - a.ordersThisWeek)
                  .slice(0, 5)
                  .map((item) => (
                    <tr key={item.id}>
                      <td>{item.name}</td>
                      <td>{item.ordersThisWeek}</td>
                      <td>{item.popularity}%</td>
                      <td>
                        <strong>{formatINR(item.ordersThisWeek * item.price)}</strong>
                      </td>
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

export const ScanzaAiView: FC<{
  activeRestaurant: RestaurantProfile;
  inventory: InventoryItem[];
  reviews: ReviewRecord[];
  orders: ScanzaOrder[];
  onNotify: (msg: string) => void;
  onNavigateSection?: (section: NavSectionId) => void;
}> = ({ activeRestaurant, inventory, reviews, orders, onNotify, onNavigateSection }) => {
  const lowStock = inventory.filter((i) => i.quantity <= i.minStock);
  const flaggedReviews = reviews.filter((r) => !r.resolved);
  const peakOrders = orders.filter((o) => o.elapsedMins >= 14);

  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">SCANZA AI Co-Pilot</h1>
          <p className="os-page-sub">Operational recommendations generated from your live workspace signals</p>
        </div>
      </div>

      <div className="os-ai-banner">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <span className="os-badge lime">
            <Sparkles size={12} /> AI Shift Briefing
          </span>
          <span style={{ fontSize: 12, color: 'var(--os-text-soft)' }}>
            {activeRestaurant.name}
          </span>
        </div>
        <h2 style={{ margin: '0 0 6px', fontSize: 18 }}>
          {orders.length === 0
            ? `Ready for service: ${lowStock.length} stock alerts and ${flaggedReviews.length} pending review follow-ups.`
            : `Live shift summary: ${orders.length} active/recent orders, ${lowStock.length} stock alerts, and ${peakOrders.length} kitchen watch items.`}
        </h2>
        <p style={{ margin: 0, color: 'var(--os-text-soft)', fontSize: 13 }}>
          {orders.length === 0
            ? 'Recommendations update automatically as guests scan table QRs, kitchen tickets move through prep, and inventory changes.'
            : `${peakOrders.length} active tickets have exceeded 14 minutes elapsed time. Keep kitchen prep and floor pickup aligned.`}
        </p>
      </div>

      <div className="os-grid-3">
        <div className="os-card">
          <h3 className="os-card-title">Prep Bottleneck Guard</h3>
          <p className="os-card-sub" style={{ marginTop: 6, marginBottom: 14 }}>
            {peakOrders.length > 0
              ? `${peakOrders.length} orders exceed 14 minutes elapsed. Inspect the Kitchen Display queue to prioritize delayed tickets.`
              : 'All current kitchen tickets are within target prep time.'}
          </p>
          <button
            type="button"
            className="os-btn os-btn-primary"
            onClick={() => {
              onNavigateSection?.('kitchen');
              onNotify('Opened Kitchen Display queue to inspect elapsed prep tickets.');
            }}
          >
            Prioritize Kitchen Pass
          </button>
        </div>

        <div className="os-card">
          <h3 className="os-card-title">Low Stock Reorder Draft</h3>
          <p className="os-card-sub" style={{ marginTop: 6, marginBottom: 14 }}>
            {lowStock.length} pantry SKUs are below minimum par ({lowStock.map((i) => i.name).slice(0, 2).join(', ') || 'None'}).
          </p>
          <button
            type="button"
            className="os-btn os-btn-primary"
            onClick={() => {
              onNavigateSection?.('suppliers');
              onNotify('Opened Suppliers & Purchasing to create replenishment orders.');
            }}
          >
            Generate PO Draft
          </button>
        </div>

        <div className="os-card">
          <h3 className="os-card-title">Guest Sentiment Follow-Up</h3>
          <p className="os-card-sub" style={{ marginTop: 6, marginBottom: 14 }}>
            {flaggedReviews.length} guest reviews are awaiting resolution or a reply from the manager.
          </p>
          <button
            type="button"
            className="os-btn"
            onClick={() => {
              onNavigateSection?.('reviews');
              onNotify('Opened Guest Reviews awaiting manager replies.');
            }}
          >
            Review Draft Replies
          </button>
        </div>
      </div>
    </div>
  );
};

export const ForecastingView: FC<{
  activeRestaurant: RestaurantProfile;
  orders: ScanzaOrder[];
  isLiveSession?: boolean;
}> = ({ activeRestaurant, orders, isLiveSession = false }) => {
  const hasData = isLiveSession
    ? orders.length > 0
    : activeRestaurant.kpiSnapshot.orders > 0 || orders.length > 0;
  const avgOrder =
    orders.length > 0
      ? orders.reduce((s, o) => s + o.total, 0) / orders.length
      : activeRestaurant.kpiSnapshot.aov || 650;
  const forecastSeries = isLiveSession
    ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, idx) => {
        const expectedOrders = Math.max(1, Math.round(orders.length * (0.9 + (idx % 3) * 0.15)));
        const forecast = Math.round(expectedOrders * avgOrder);
        return {
          day,
          expectedOrders,
          forecast,
          low: Math.round(forecast * 0.85),
          high: Math.round(forecast * 1.15),
        };
      })
    : FORECAST_DATA;
  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">Demand Forecasting</h1>
          <p className="os-page-sub">
            7-day projected revenue and cover volume for {activeRestaurant.name}
          </p>
        </div>
      </div>

      {!hasData ? (
        <div className="os-card">
          <div className="os-empty-state">
            Demand forecasting requires baseline order history for {activeRestaurant.name}. Complete
            orders to unlock 7-day cover predictions.
          </div>
        </div>
      ) : (
        <>
          <div className="os-card" style={{ marginBottom: 16 }}>
            <div className="os-card-head">
              <h2 className="os-card-title">Projected Daily Revenue Range</h2>
              <span className="os-badge lime">91% Confidence Band</span>
            </div>
            <ForecastSvgChart data={forecastSeries} />
          </div>

          <div className="os-card">
            <h2 className="os-card-title" style={{ marginBottom: 12 }}>
              Daily Staffing &amp; Prep Outlook
            </h2>
            <div className="os-table-wrap">
              <table className="os-table">
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>Expected Orders</th>
                    <th>Baseline Forecast</th>
                    <th>Confidence Range</th>
                  </tr>
                </thead>
                <tbody>
                  {forecastSeries.map((pt) => (
                    <tr key={pt.day}>
                      <td>
                        <strong>{pt.day}</strong>
                      </td>
                      <td>{pt.expectedOrders} orders</td>
                      <td>
                        <strong>{formatINR(pt.forecast)}</strong>
                      </td>
                      <td>
                        {formatINR(pt.low)} – {formatINR(pt.high)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
