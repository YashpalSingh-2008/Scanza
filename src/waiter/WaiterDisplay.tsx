import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  ClipboardCheck,
  LayoutDashboard,
  LogOut,
  PackageCheck,
  Receipt,
  Sparkles,
  User,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { ScanzaLogo } from '../components/ScanzaLogo';
import { BackendStatusBanner } from '../components/BackendStatusBanner';
import { useScanzaStore } from '../store/scanzaStore';
import { buildRestaurantRoute, canAccessRoute } from '../services/permissions';
import {
  formatMoney,
  getOrderStatusLabel,
  getServiceRequestStatusLabel,
  getTableStatusLabel,
} from '../utils/scanzaFormatters';
import type {
  DiningTable,
  ServiceRequestRecord,
  ServiceRequestStatus,
  TableStatus,
} from '../types/scanza';
import './WaiterDisplay.css';

type WaiterTab = 'command' | 'tables' | 'requests' | 'delivery' | 'completed';

export default function WaiterDisplay() {
  const navigate = useNavigate();
  const {
    state,
    activeRestaurant,
    getTablesForRestaurant,
    getOrdersForRestaurant,
    getServiceRequestsForRestaurant,
    getStaffForRestaurant,
    getNotificationsForRestaurant,
    confirmOrderPickup,
    markOrderServed,
    updateServiceRequestStatus,
    updateTable,
    markNotificationRead,
    markAllNotificationsRead,
    signOutDemo,
  } = useScanzaStore();

  const session = state.authSession;
  const currency = activeRestaurant.currency || 'INR';

  const staffList = useMemo(
    () => getStaffForRestaurant(activeRestaurant.id),
    [getStaffForRestaurant, activeRestaurant.id]
  );
  const waiters = useMemo(
    () => staffList.filter((s) => s.role === 'Waiter' && s.isActive),
    [staffList]
  );

  // If signed in as Waiter, try matching their staff record by email/name
  const matchedSessionWaiter = useMemo(
    () =>
      waiters.find(
        (w) =>
          w.email.toLowerCase() === session.email.toLowerCase() ||
          w.name.toLowerCase() === session.name.toLowerCase()
      ),
    [waiters, session.email, session.name]
  );

  const [selectedWaiterId, setSelectedWaiterId] = useState<string>(() =>
    session.role === 'Waiter' && matchedSessionWaiter ? matchedSessionWaiter.id : 'all'
  );
  const [activeTab, setActiveTab] = useState<WaiterTab>('command');
  const [tableStatusFilter, setTableStatusFilter] = useState<'all' | TableStatus>('all');
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  const tables = useMemo(
    () => getTablesForRestaurant(activeRestaurant.id),
    [getTablesForRestaurant, activeRestaurant.id]
  );
  const orders = useMemo(
    () => getOrdersForRestaurant(activeRestaurant.id),
    [getOrdersForRestaurant, activeRestaurant.id]
  );
  const serviceRequests = useMemo(
    () => getServiceRequestsForRestaurant(activeRestaurant.id),
    [getServiceRequestsForRestaurant, activeRestaurant.id]
  );
  const notifications = useMemo(
    () => getNotificationsForRestaurant(activeRestaurant.id),
    [getNotificationsForRestaurant, activeRestaurant.id]
  );

  const activeWaiter = useMemo(
    () => waiters.find((w) => w.id === selectedWaiterId) || null,
    [waiters, selectedWaiterId]
  );

  const actorName = activeWaiter?.name || session.name || 'Floor Waiter';

  const assignedTables = useMemo(() => {
    if (selectedWaiterId === 'all') return tables;
    return tables.filter((t) => t.assignedWaiterId === selectedWaiterId);
  }, [tables, selectedWaiterId]);

  const assignedTableNumbers = useMemo(
    () => new Set(assignedTables.map((t) => t.number.toUpperCase())),
    [assignedTables]
  );

  const relevantRequests = useMemo(() => {
    if (selectedWaiterId === 'all') return serviceRequests;
    return serviceRequests.filter(
      (r) =>
        r.assignedWaiterId === selectedWaiterId ||
        assignedTableNumbers.has(r.tableNumber.toUpperCase())
    );
  }, [serviceRequests, selectedWaiterId, assignedTableNumbers]);

  const relevantOrders = useMemo(() => {
    if (selectedWaiterId === 'all') return orders;
    return orders.filter(
      (o) =>
        assignedTableNumbers.has(o.tableNumber.toUpperCase()) ||
        o.waiterName.toLowerCase() === (activeWaiter?.name || '').toLowerCase()
    );
  }, [orders, selectedWaiterId, assignedTableNumbers, activeWaiter]);

  const activeRequests = useMemo(
    () => relevantRequests.filter((r) => r.status !== 'completed'),
    [relevantRequests]
  );
  const completedRequests = useMemo(
    () => relevantRequests.filter((r) => r.status === 'completed'),
    [relevantRequests]
  );

  const readyForDelivery = useMemo(
    () => relevantOrders.filter((o) => o.status === 'ready'),
    [relevantOrders]
  );
  const pendingAttentionOrders = useMemo(
    () => relevantOrders.filter((o) => o.status === 'new' || o.status === 'accepted' || o.status === 'preparing'),
    [relevantOrders]
  );
  const completedDeliveries = useMemo(
    () => relevantOrders.filter((o) => o.status === 'served' || o.status === 'completed'),
    [relevantOrders]
  );
  const billRequests = useMemo(
    () => assignedTables.filter((t) => t.status === 'bill-requested'),
    [assignedTables]
  );
  const assistanceTables = useMemo(
    () => assignedTables.filter((t) => Boolean(t.customerRequest) || t.status === 'bill-requested'),
    [assignedTables]
  );

  const unreadNotifications = notifications.filter((n) => !n.read).length;

  const handleRequestAction = (req: ServiceRequestRecord, next: ServiceRequestStatus) => {
    updateServiceRequestStatus(req.id, next, actorName, activeWaiter?.id);
    showToast(`${req.tableNumber} · ${req.label} marked ${getServiceRequestStatusLabel(next)}.`);
  };

  const handleTableStatusChange = (table: DiningTable, nextStatus: TableStatus) => {
    updateTable(table.id, {
      status: nextStatus,
      ...(nextStatus === 'available'
        ? { currentAmount: 0, guestCount: 0, customerRequest: undefined, activeOrderId: undefined }
        : {}),
    });
    showToast(`Table ${table.number} set to ${getTableStatusLabel(nextStatus)}.`);
  };

  const renderTableCard = (t: DiningTable) => {
    const waiter = staffList.find((s) => s.id === t.assignedWaiterId);
    const activeOrder = orders.find((o) => o.id === t.activeOrderId) ||
      orders.find((o) => o.tableNumber === t.number && o.status !== 'completed' && o.status !== 'cancelled');

    return (
      <article key={t.id} className={`wt-table-card status-${t.status}`}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <strong style={{ fontSize: 17 }}>{t.number}</strong>
            <div style={{ fontSize: 12, color: 'var(--wt-text-soft)' }}>
              {t.zone} · {t.seats} seats
            </div>
          </div>
          <span
            className={`wt-pill ${
              t.status === 'available'
                ? 'green'
                : t.status === 'food-ready'
                ? 'lime'
                : t.status === 'bill-requested'
                ? 'red'
                : t.status === 'cleaning'
                ? 'neutral'
                : 'amber'
            }`}
          >
            {getTableStatusLabel(t.status)}
          </span>
        </div>

        <div style={{ fontSize: 12.5, color: 'var(--wt-text-soft)', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div>
            Waiter: <strong style={{ color: 'var(--wt-text)' }}>{waiter?.name || 'Unassigned'}</strong>
          </div>
          <div>
            Order:{' '}
            <strong style={{ color: 'var(--wt-text)' }}>
              {activeOrder ? `${activeOrder.orderNumber} (${getOrderStatusLabel(activeOrder.status)})` : 'No active order'}
            </strong>
          </div>
          <div>
            Last activity: <span>{t.lastActivityAt || (t.occupiedMins > 0 ? `${t.occupiedMins}m` : 'Idle')}</span>
            {t.currentAmount > 0 && (
              <span> · Check {formatMoney(t.currentAmount, currency)}</span>
            )}
          </div>
        </div>

        {t.customerRequest && (
          <div
            style={{
              padding: '8px 10px',
              borderRadius: 9,
              background: 'var(--color-warning-soft)',
              border: '1px solid var(--color-warning-border)',
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--color-warning)',
            }}
          >
            Request: {t.customerRequest}
          </div>
        )}

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 'auto' }}>
          {t.status === 'available' && (
            <button
              type="button"
              className="wt-btn wt-btn-sm wt-btn-primary"
              onClick={() => handleTableStatusChange(t, 'occupied')}
            >
              Seat Guests
            </button>
          )}
          {t.status === 'cleaning' && (
            <button
              type="button"
              className="wt-btn wt-btn-sm wt-btn-primary"
              onClick={() => handleTableStatusChange(t, 'available')}
            >
              Mark Available
            </button>
          )}
          {(t.status === 'served' || t.status === 'serving' || t.status === 'occupied') && (
            <button
              type="button"
              className="wt-btn wt-btn-sm"
              onClick={() => handleTableStatusChange(t, 'bill-requested')}
            >
              <Receipt size={13} /> Request Bill
            </button>
          )}
          {t.status === 'bill-requested' && (
            <button
              type="button"
              className="wt-btn wt-btn-sm"
              onClick={() => handleTableStatusChange(t, 'cleaning')}
            >
              Clear to Cleaning
            </button>
          )}
          {t.status !== 'available' && t.status !== 'cleaning' && (
            <button
              type="button"
              className="wt-btn wt-btn-sm"
              onClick={() => handleTableStatusChange(t, 'cleaning')}
            >
              Mark Cleaning
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="scanza-waiter-root">
      <header className="wt-topbar">
        <div className="wt-brand">
          <ScanzaLogo variant="dark" size="md" showWordmark={false} />
          <div>
            <h1>SCANZA Waiter Display · {activeRestaurant.name}</h1>
            <p>
              Signed in as <strong>{session.name}</strong> ({session.role}) · Live Floor &amp; Pass Sync
            </p>
          </div>
        </div>

        <div className="wt-topbar-actions">
          <select
            className="wt-select"
            aria-label="Filter by waiter assignment"
            value={selectedWaiterId}
            onChange={(e) => setSelectedWaiterId(e.target.value)}
          >
            <option value="all">All Floor Waiters ({tables.length} tables)</option>
            {waiters.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} ({w.zone})
              </option>
            ))}
          </select>

          <button
            type="button"
            className="wt-icon-btn"
            onClick={() => setNotificationsOpen(true)}
            aria-label="Open notifications"
          >
            <Bell size={17} />
            {unreadNotifications > 0 && (
              <span className="wt-notif-badge">{unreadNotifications}</span>
            )}
          </button>

          {canAccessRoute(session, '/staff') && (
            <Link to={buildRestaurantRoute(activeRestaurant.slug, 'staff')} className="wt-btn">
              <Users size={15} />
              Staff
            </Link>
          )}

          {canAccessRoute(session, '/restaurant') && (
            <Link to={buildRestaurantRoute(activeRestaurant.slug, 'res-dash')} className="wt-btn">
              <LayoutDashboard size={15} />
              Dashboard
            </Link>
          )}

          <Link to={buildRestaurantRoute(activeRestaurant.slug, 'account')} className="wt-btn" aria-label="Account settings">
            <User size={15} />
            Account
          </Link>

          <button
            type="button"
            className="wt-btn"
            onClick={() => {
              signOutDemo();
              navigate('/login', { replace: true });
            }}
          >
            <LogOut size={15} />
            Logout
          </button>
        </div>
      </header>

      <main className="wt-container">
        <BackendStatusBanner />
        {/* KPI Command Strip */}
        <section className="wt-kpis" aria-label="Waiter shift summary">
          <div className="wt-kpi">
            <div className="wt-kpi-label">
              Assigned Tables <Utensils size={14} />
            </div>
            <div className="wt-kpi-val">{assignedTables.length}</div>
          </div>

          <div className={`wt-kpi ${readyForDelivery.length > 0 ? 'highlight' : ''}`}>
            <div className="wt-kpi-label">
              Ready for Pickup <PackageCheck size={14} />
            </div>
            <div className="wt-kpi-val">{readyForDelivery.length}</div>
          </div>

          <div className="wt-kpi">
            <div className="wt-kpi-label">
              Active Service Calls <Bell size={14} />
            </div>
            <div className="wt-kpi-val">{activeRequests.length}</div>
          </div>

          <div className="wt-kpi">
            <div className="wt-kpi-label">
              Bill Requests <Receipt size={14} />
            </div>
            <div className="wt-kpi-val">{billRequests.length}</div>
          </div>

          <div className="wt-kpi">
            <div className="wt-kpi-label">
              Completed Tasks <CheckCircle2 size={14} />
            </div>
            <div className="wt-kpi-val">
              {completedRequests.length + completedDeliveries.length}
            </div>
          </div>
        </section>

        {/* Workspace Mode Tabs */}
        <nav className="wt-tabs" role="tablist" aria-label="Waiter workspace sections">
          {(
            [
              { id: 'command', label: 'Command Center', count: readyForDelivery.length + activeRequests.length },
              { id: 'delivery', label: 'Order Delivery', count: readyForDelivery.length },
              { id: 'requests', label: 'Service Requests', count: activeRequests.length },
              { id: 'tables', label: 'Table Floor', count: assignedTables.length },
              { id: 'completed', label: 'Completed History', count: completedRequests.length + completedDeliveries.length },
            ] as { id: WaiterTab; label: string; count: number }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`wt-tab ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <span>{tab.label}</span>
              <span className="wt-tab-count">{tab.count}</span>
            </button>
          ))}
        </nav>

        {/* COMMAND CENTER */}
        {activeTab === 'command' && (
          <div className="wt-grid-2">
            <section className="wt-card">
              <div className="wt-card-head">
                <h2 className="wt-card-title">
                  <ChefHat size={17} /> Ready at Kitchen Pass ({readyForDelivery.length})
                </h2>
                <button
                  type="button"
                  className="wt-btn wt-btn-sm"
                  onClick={() => setActiveTab('delivery')}
                >
                  View All
                </button>
              </div>

              {readyForDelivery.length === 0 ? (
                <div className="wt-empty">No plated orders waiting at the kitchen pass right now.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {readyForDelivery.map((order) => (
                    <div key={order.id} className="wt-ticket-card ready">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <strong>{order.orderNumber}</strong>
                          <span className="wt-pill lime">{order.tableNumber}</span>
                          {order.pickedUpAt && (
                            <span className="wt-pill blue">Picked up at {order.pickedUpAt}</span>
                          )}
                        </div>
                        <span style={{ fontSize: 12, color: 'var(--wt-text-soft)' }}>
                          <Clock size={12} style={{ verticalAlign: 'middle' }} /> {order.elapsedMins}m
                        </span>
                      </div>

                      <div style={{ fontSize: 13 }}>
                        {order.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}
                      </div>

                      {order.notes && (
                        <div style={{ fontSize: 12, color: 'var(--color-warning)', background: 'var(--color-warning-soft)', border: '1px solid var(--color-warning-border)', padding: '6px 9px', borderRadius: 8 }}>
                          Note: {order.notes}
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {!order.pickedUpAt && (
                          <button
                            type="button"
                            className="wt-btn wt-btn-sm"
                            onClick={() => {
                              confirmOrderPickup(order.id, actorName);
                              showToast(`Confirmed pickup for ${order.orderNumber}.`);
                            }}
                          >
                            <PackageCheck size={14} /> Confirm Pickup
                          </button>
                        )}
                        <button
                          type="button"
                          className="wt-btn wt-btn-sm wt-btn-primary"
                          onClick={() => {
                            markOrderServed(order.id, actorName);
                            showToast(`Marked ${order.orderNumber} (${order.tableNumber}) served.`);
                          }}
                        >
                          <Check size={14} /> Mark Served
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="wt-card">
              <div className="wt-card-head">
                <h2 className="wt-card-title">
                  <Bell size={17} /> Active Table Requests &amp; Bills ({activeRequests.length})
                </h2>
                <button
                  type="button"
                  className="wt-btn wt-btn-sm"
                  onClick={() => setActiveTab('requests')}
                >
                  Manage Queue
                </button>
              </div>

              {activeRequests.length === 0 && assistanceTables.length === 0 ? (
                <div className="wt-empty">All table service requests are cleared.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {activeRequests.map((req) => (
                    <div key={req.id} className="wt-ticket-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <strong>{req.tableNumber}</strong> · {req.label}
                          <div style={{ fontSize: 12, color: 'var(--wt-text-soft)' }}>
                            {req.createdAt} {req.note ? `· "${req.note}"` : ''}
                          </div>
                        </div>
                        <span
                          className={`wt-pill ${
                            req.status === 'pending'
                              ? 'red'
                              : req.status === 'accepted'
                              ? 'amber'
                              : 'blue'
                          }`}
                        >
                          {getServiceRequestStatusLabel(req.status)}
                        </span>
                      </div>

                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {req.status === 'pending' && (
                          <button
                            type="button"
                            className="wt-btn wt-btn-sm"
                            onClick={() => handleRequestAction(req, 'accepted')}
                          >
                            Accept
                          </button>
                        )}
                        {(req.status === 'pending' || req.status === 'accepted') && (
                          <button
                            type="button"
                            className="wt-btn wt-btn-sm"
                            onClick={() => handleRequestAction(req, 'in_progress')}
                          >
                            In Progress
                          </button>
                        )}
                        <button
                          type="button"
                          className="wt-btn wt-btn-sm wt-btn-primary"
                          onClick={() => handleRequestAction(req, 'completed')}
                        >
                          <Check size={14} /> Complete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {pendingAttentionOrders.length > 0 && (
                <div style={{ marginTop: 18 }}>
                  <h3 style={{ margin: '0 0 10px', fontSize: 13.5, fontWeight: 700 }}>
                    In-Kitchen Orders ({pendingAttentionOrders.length})
                  </h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {pendingAttentionOrders.slice(0, 4).map((o) => (
                      <div
                        key={o.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '9px 12px',
                          borderRadius: 10,
                          border: '1px solid var(--wt-border)',
                          fontSize: 13,
                        }}
                      >
                        <div>
                          <strong>{o.tableNumber}</strong> · {o.orderNumber} ({o.items.length} dishes)
                        </div>
                        <span className="wt-pill amber">{getOrderStatusLabel(o.status)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {/* ORDER DELIVERY TAB */}
        {activeTab === 'delivery' && (
          <section className="wt-card">
            <div className="wt-card-head">
              <h2 className="wt-card-title">
                <PackageCheck size={18} /> Ready Orders for Pickup &amp; Table Delivery
              </h2>
              <span className="wt-pill lime">{readyForDelivery.length} Ready</span>
            </div>

            {readyForDelivery.length === 0 ? (
              <div className="wt-empty">
                No orders are marked Ready by the Kitchen Display right now.
              </div>
            ) : (
              <div className="wt-grid-3">
                {readyForDelivery.map((order) => (
                  <article key={order.id} className="wt-ticket-card ready">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <strong style={{ fontSize: 16 }}>{order.tableNumber}</strong>
                        <div style={{ fontSize: 12, color: 'var(--wt-text-soft)' }}>
                          {order.orderNumber} · {order.customerName}
                        </div>
                      </div>
                      <span className="wt-pill lime">{order.elapsedMins}m</span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {order.items.map((item) => (
                        <div
                          key={item.id}
                          style={{
                            padding: '7px 9px',
                            borderRadius: 8,
                            background: 'var(--wt-surface)',
                            border: '1px solid var(--wt-border)',
                            fontSize: 13,
                          }}
                        >
                          <strong>
                            {item.qty}× {item.name}
                          </strong>
                          {(item.customizations.length > 0 || item.specialNote) && (
                            <div style={{ fontSize: 11.5, color: 'var(--wt-text-soft)', marginTop: 2 }}>
                              {[...item.customizations, item.specialNote].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    {order.notes && (
                      <div style={{ fontSize: 12, background: 'var(--color-warning-soft)', border: '1px solid var(--color-warning-border)', color: 'var(--color-warning)', padding: '7px 9px', borderRadius: 8 }}>
                        Special instructions: {order.notes}
                      </div>
                    )}

                    <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                      {!order.pickedUpAt && (
                        <button
                          type="button"
                          className="wt-btn wt-btn-sm"
                          style={{ flex: 1 }}
                          onClick={() => {
                            confirmOrderPickup(order.id, actorName);
                            showToast(`Pickup confirmed for ${order.orderNumber}.`);
                          }}
                        >
                          Confirm Pickup
                        </button>
                      )}
                      <button
                        type="button"
                        className="wt-btn wt-btn-sm wt-btn-primary"
                        style={{ flex: 1 }}
                        onClick={() => {
                          markOrderServed(order.id, actorName);
                          showToast(`${order.orderNumber} delivered to ${order.tableNumber}.`);
                        }}
                      >
                        Mark Served
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* SERVICE REQUESTS TAB */}
        {activeTab === 'requests' && (
          <section className="wt-card">
            <div className="wt-card-head">
              <h2 className="wt-card-title">
                <Bell size={18} /> Live Guest Service Requests
              </h2>
              <span className="wt-pill amber">{activeRequests.length} Open</span>
            </div>

            {activeRequests.length === 0 ? (
              <div className="wt-empty">No pending service requests from assigned tables.</div>
            ) : (
              <div className="wt-grid-2">
                {activeRequests.map((req) => (
                  <article key={req.id} className="wt-ticket-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <strong style={{ fontSize: 16 }}>
                          {req.tableNumber} · {req.label}
                        </strong>
                        <div style={{ fontSize: 12, color: 'var(--wt-text-soft)' }}>
                          Requested at {req.createdAt} · Assigned: {req.assignedWaiterName || 'Floor Team'}
                        </div>
                      </div>
                      <span
                        className={`wt-pill ${
                          req.status === 'pending'
                            ? 'red'
                            : req.status === 'accepted'
                            ? 'amber'
                            : 'blue'
                        }`}
                      >
                        {getServiceRequestStatusLabel(req.status)}
                      </span>
                    </div>

                    {req.note && (
                      <div style={{ fontSize: 13, background: 'var(--wt-surface)', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--wt-border)' }}>
                        “{req.note}”
                      </div>
                    )}

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {req.status === 'pending' && (
                        <button
                          type="button"
                          className="wt-btn wt-btn-sm"
                          onClick={() => handleRequestAction(req, 'accepted')}
                        >
                          Accept Request
                        </button>
                      )}
                      {req.status !== 'in_progress' && (
                        <button
                          type="button"
                          className="wt-btn wt-btn-sm"
                          onClick={() => handleRequestAction(req, 'in_progress')}
                        >
                          Mark In Progress
                        </button>
                      )}
                      <button
                        type="button"
                        className="wt-btn wt-btn-sm wt-btn-primary"
                        onClick={() => handleRequestAction(req, 'completed')}
                      >
                        <CheckCircle2 size={14} /> Complete Request
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TABLES TAB */}
        {activeTab === 'tables' && (
          <section className="wt-card">
            <div className="wt-card-head" style={{ flexWrap: 'wrap' }}>
              <h2 className="wt-card-title">Table Management ({assignedTables.length})</h2>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(
                  [
                    'all',
                    'available',
                    'occupied',
                    'ordering',
                    'preparing',
                    'food-ready',
                    'served',
                    'bill-requested',
                    'cleaning',
                  ] as const
                ).map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`wt-btn wt-btn-sm ${tableStatusFilter === st ? 'wt-btn-primary' : ''}`}
                    onClick={() => setTableStatusFilter(st)}
                  >
                    {st === 'all' ? 'All' : getTableStatusLabel(st)}
                  </button>
                ))}
              </div>
            </div>

            {assignedTables.length === 0 ? (
              <div className="wt-empty">No tables assigned to this filter yet.</div>
            ) : (
              <div className="wt-table-grid">
                {assignedTables
                  .filter((t) => tableStatusFilter === 'all' || t.status === tableStatusFilter)
                  .map(renderTableCard)}
              </div>
            )}
          </section>
        )}

        {/* COMPLETED HISTORY TAB */}
        {activeTab === 'completed' && (
          <div className="wt-grid-2">
            <section className="wt-card">
              <div className="wt-card-head">
                <h2 className="wt-card-title">
                  <ClipboardCheck size={17} /> Completed Service Requests ({completedRequests.length})
                </h2>
              </div>
              {completedRequests.length === 0 ? (
                <div className="wt-empty">No completed service requests logged yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {completedRequests.map((req) => (
                    <div key={req.id} className="wt-ticket-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <strong>
                          {req.tableNumber} · {req.label}
                        </strong>
                        <span className="wt-pill green">Completed {req.completedAt || ''}</span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--wt-text-soft)' }}>
                        {req.history.map((h) => `${h.status} (${h.timestamp} by ${h.actor})`).join(' → ')}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="wt-card">
              <div className="wt-card-head">
                <h2 className="wt-card-title">
                  <Sparkles size={17} /> Delivered Orders ({completedDeliveries.length})
                </h2>
              </div>
              {completedDeliveries.length === 0 ? (
                <div className="wt-empty">No delivered orders in this shift yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {completedDeliveries.map((o) => (
                    <div key={o.id} className="wt-ticket-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <strong>
                          {o.orderNumber} · {o.tableNumber}
                        </strong>
                        <span className="wt-pill green">{getOrderStatusLabel(o.status)}</span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--wt-text-soft)' }}>
                        {o.items.map((i) => `${i.qty}× ${i.name}`).join(', ')} ·{' '}
                        {o.servedAt ? `Served at ${o.servedAt}` : o.createdAt}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Notifications Drawer */}
      {notificationsOpen && (
        <div className="wt-drawer-backdrop" onClick={() => setNotificationsOpen(false)}>
          <div className="wt-drawer" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                padding: '16px 18px',
                borderBottom: '1px solid var(--wt-border)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <strong style={{ fontSize: 16 }}>Live Floor Notifications</strong>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="wt-btn wt-btn-sm"
                  onClick={() => markAllNotificationsRead(activeRestaurant.id)}
                >
                  Mark all read
                </button>
                <button
                  type="button"
                  className="wt-icon-btn"
                  onClick={() => setNotificationsOpen(false)}
                  aria-label="Close notifications"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div style={{ padding: 16, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
              {notifications.length === 0 ? (
                <div className="wt-empty">No notifications for {activeRestaurant.name}.</div>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      markNotificationRead(n.id);
                      if (n.category === 'Kitchen') setActiveTab('delivery');
                      if (n.category === 'Tables') setActiveTab('requests');
                      setNotificationsOpen(false);
                    }}
                    style={{
                      textAlign: 'left',
                      padding: 12,
                      borderRadius: 12,
                      border: '1px solid var(--wt-border)',
                      background: n.read ? 'var(--wt-surface)' : 'var(--color-primary-soft)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <strong style={{ fontSize: 13 }}>{n.title}</strong>
                      <span style={{ fontSize: 11, color: 'var(--wt-muted)' }}>{n.timestamp}</span>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--wt-text-soft)' }}>{n.message}</div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="wt-toast" role="status" aria-live="polite">
          <CheckCircle2 size={16} color="var(--color-success)" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
