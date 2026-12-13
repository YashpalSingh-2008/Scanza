import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Clock,
  Flame,
  LayoutDashboard,
  LogOut,
  QrCode,
  RefreshCw,
  User,
  Utensils,
} from 'lucide-react';
import { ScanzaLogo } from '../components/ScanzaLogo';
import { BackendStatusBanner } from '../components/BackendStatusBanner';
import { buildTableQrPath } from '../services/qrService';
import { buildRestaurantRoute, canAccessRoute } from '../services/permissions';
import { useScanzaStore } from '../store/scanzaStore';
import type { OrderStatus, ScanzaOrder } from '../types/scanza';
import './kds.css';

type StationFilter = 'all' | 'qr' | 'rush';

export default function KDS() {
  const navigate = useNavigate();
  const {
    state,
    activeRestaurant,
    getOrdersForRestaurant,
    getTablesForRestaurant,
    updateOrderStatus,
    toggleOrderItemKitchenDone,
    tickOrderElapsedTimes,
    signOutDemo,
  } = useScanzaStore();

  const [filter, setFilter] = useState<StationFilter>('all');
  const restaurantTables = useMemo(
    () => getTablesForRestaurant(activeRestaurant.id),
    [getTablesForRestaurant, activeRestaurant.id]
  );
  const defaultQrTable =
    restaurantTables.find((t) => t.number === activeRestaurant.defaultTableNumber) ||
    restaurantTables[0];

  useEffect(() => {
    const timer = window.setInterval(() => {
      tickOrderElapsedTimes();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [tickOrderElapsedTimes]);

  const restaurantOrders = useMemo(
    () => getOrdersForRestaurant(activeRestaurant.id),
    [getOrdersForRestaurant, activeRestaurant.id]
  );

  const filteredOrders = useMemo(() => {
    return restaurantOrders.filter((order) => {
      if (filter === 'qr') return order.orderType === 'QR Order';
      if (filter === 'rush') return order.priority === 'rush' || order.elapsedMins >= 14;
      return true;
    });
  }, [restaurantOrders, filter]);

  const incomingTickets = useMemo(
    () => filteredOrders.filter((o) => o.status === 'new' || o.status === 'accepted'),
    [filteredOrders]
  );
  const preparingTickets = useMemo(
    () => filteredOrders.filter((o) => o.status === 'preparing'),
    [filteredOrders]
  );
  const readyTickets = useMemo(
    () => filteredOrders.filter((o) => o.status === 'ready'),
    [filteredOrders]
  );

  const avgPrep = useMemo(() => {
    const active = [...incomingTickets, ...preparingTickets];
    if (active.length === 0) return activeRestaurant.avgPrepTargetMins;
    const sum = active.reduce((acc, o) => acc + o.elapsedMins, 0);
    return Math.round(sum / active.length);
  }, [incomingTickets, preparingTickets, activeRestaurant.avgPrepTargetMins]);

  const rushCount = useMemo(
    () =>
      [...incomingTickets, ...preparingTickets].filter(
        (o) => o.priority === 'rush' || o.elapsedMins >= 14
      ).length,
    [incomingTickets, preparingTickets]
  );

  const renderTicket = (order: ScanzaOrder) => {
    const timerTone =
      order.elapsedMins >= 16 ? 'urgent' : order.elapsedMins >= 10 ? 'warn' : '';
    const isRush = order.priority === 'rush';
    const nextAction: { label: string; status: OrderStatus } | null =
      order.status === 'new' || order.status === 'accepted'
        ? { label: 'Start Cooking', status: 'preparing' }
        : order.status === 'preparing'
        ? { label: 'Mark Ready', status: 'ready' }
        : order.status === 'ready'
        ? { label: 'Dispatch / Served', status: 'served' }
        : null;

    return (
      <article
        key={order.id}
        className={`kds-ticket ${isRush ? 'rush' : ''} ${
          order.status === 'ready' ? 'ready' : ''
        }`}
      >
        <div className="kds-ticket-top">
          <div className="kds-ticket-id">
            <span className="kds-ticket-num">{order.orderNumber}</span>
            <span className="kds-table-chip">{order.tableNumber}</span>
            {isRush && (
              <span className="kds-rush-chip">
                <Flame size={11} />
                Rush
              </span>
            )}
          </div>
          <span className={`kds-timer ${timerTone}`}>
            <Clock size={12} />
            {order.elapsedMins}m
          </span>
        </div>

        <div className="kds-ticket-meta">
          <span>
            {order.orderType} · {order.customerName}
          </span>
          <span>{order.createdAt}</span>
        </div>

        <div className="kds-items">
          {order.items.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`kds-item-row ${item.kitchenDone ? 'done' : ''}`}
              onClick={() => toggleOrderItemKitchenDone(order.id, item.id)}
              title="Toggle item completion"
            >
              <div>
                <div className="kds-item-name">
                  {item.qty}x {item.name}
                </div>
                {(item.customizations.length > 0 || item.specialNote) && (
                  <div className="kds-item-mods">
                    {[...item.customizations, item.specialNote]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
              </div>
              <span className="kds-item-check" aria-hidden="true">
                {item.kitchenDone && <Check size={12} />}
              </span>
            </button>
          ))}
        </div>

        {order.notes && <div className="kds-note-box">Note: {order.notes}</div>}

        <div className="kds-ticket-actions">
          {order.status === 'new' && (
            <button
              type="button"
              className="kds-btn"
              onClick={() => updateOrderStatus(order.id, 'accepted', 'Kitchen Display')}
            >
              Accept
            </button>
          )}
          {nextAction && (
            <button
              type="button"
              className="kds-btn primary"
              onClick={() =>
                updateOrderStatus(order.id, nextAction.status, 'Kitchen Display')
              }
            >
              {nextAction.label}
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="kds-page">
      <header className="kds-topbar">
        <div className="kds-brand">
          <ScanzaLogo variant="dark" size="md" showWordmark={false} />
          <div>
            <h1>SCANZA Kitchen Display · {activeRestaurant.name}</h1>
            <p>
              Synced live with Restaurant Dashboard and Customer QR Order Tracker
            </p>
          </div>
        </div>

        <div className="kds-toolbar">

          <div className="kds-tabs" role="tablist" aria-label="Ticket filter">
            <button
              type="button"
              className={`kds-tab ${filter === 'all' ? 'active' : ''}`}
              onClick={() => setFilter('all')}
            >
              All Tickets
            </button>
            <button
              type="button"
              className={`kds-tab ${filter === 'qr' ? 'active' : ''}`}
              onClick={() => setFilter('qr')}
            >
              QR Orders
            </button>
            <button
              type="button"
              className={`kds-tab ${filter === 'rush' ? 'active' : ''}`}
              onClick={() => setFilter('rush')}
            >
              Priority / Rush
            </button>
          </div>

          <button
            type="button"
            className="kds-action-btn"
            onClick={tickOrderElapsedTimes}
            title="Advance ticket timer by 1 minute"
          >
            <RefreshCw size={14} />
            +1m Timer
          </button>

          <Link
            to={buildTableQrPath(
              activeRestaurant.slug,
              defaultQrTable?.number || activeRestaurant.defaultTableNumber,
              defaultQrTable?.qrToken
            )}
            className="kds-action-link"
          >
            <QrCode size={14} />
            Open QR Menu
          </Link>

          {canAccessRoute(state.authSession, '/waiter') && (
            <Link to={buildRestaurantRoute(activeRestaurant.slug, 'waiter')} className="kds-action-link">
              <Utensils size={14} />
              Waiter Display
            </Link>
          )}

          {canAccessRoute(state.authSession, '/restaurant') && (
            <Link to={buildRestaurantRoute(activeRestaurant.slug, 'res-dash')} className="kds-action-link primary">
              <ArrowLeft size={14} />
              <LayoutDashboard size={14} />
              Dashboard
            </Link>
          )}

          <Link to={buildRestaurantRoute(activeRestaurant.slug, 'account')} className="kds-action-link">
            <User size={14} />
            Account
          </Link>

          <button
            type="button"
            className="kds-action-btn"
            onClick={() => {
              signOutDemo();
              navigate('/login', { replace: true });
            }}
          >
            <LogOut size={14} />
            Logout
          </button>
        </div>
      </header>

      <div style={{ padding: '0 24px', marginTop: 12 }}>
        <BackendStatusBanner />
      </div>

      <section className="kds-summary-strip">
        <div className="kds-stat-card">
          <div>
            <div className="kds-stat-label">Incoming Queue</div>
            <div className="kds-stat-value">{incomingTickets.length}</div>
          </div>
          <span className="kds-stat-pill">New & Accepted</span>
        </div>
        <div className="kds-stat-card">
          <div>
            <div className="kds-stat-label">In Preparation</div>
            <div className="kds-stat-value">{preparingTickets.length}</div>
          </div>
          <span className="kds-stat-pill accent">Active Line</span>
        </div>
        <div className="kds-stat-card">
          <div>
            <div className="kds-stat-label">Ready For Pickup</div>
            <div className="kds-stat-value">{readyTickets.length}</div>
          </div>
          <span className="kds-stat-pill">Pass Window</span>
        </div>
        <div className="kds-stat-card">
          <div>
            <div className="kds-stat-label">Avg Elapsed / Rush</div>
            <div className="kds-stat-value">
              {avgPrep}m · {rushCount} rush
            </div>
          </div>
          <span className="kds-stat-pill">Target {activeRestaurant.avgPrepTargetMins}m</span>
        </div>
      </section>

      <main className="kds-columns">
        <section className="kds-col">
          <div className="kds-col-head">
            <span className="kds-col-title">Incoming Orders</span>
            <span className="kds-col-count">{incomingTickets.length}</span>
          </div>
          <div className="kds-ticket-list">
            {incomingTickets.length > 0 ? (
              incomingTickets.map(renderTicket)
            ) : (
              <div className="kds-empty">No incoming tickets in queue.</div>
            )}
          </div>
        </section>

        <section className="kds-col">
          <div className="kds-col-head">
            <span className="kds-col-title">Preparing</span>
            <span className="kds-col-count">{preparingTickets.length}</span>
          </div>
          <div className="kds-ticket-list">
            {preparingTickets.length > 0 ? (
              preparingTickets.map(renderTicket)
            ) : (
              <div className="kds-empty">No orders currently cooking.</div>
            )}
          </div>
        </section>

        <section className="kds-col">
          <div className="kds-col-head">
            <span className="kds-col-title">Ready to Serve</span>
            <span className="kds-col-count">{readyTickets.length}</span>
          </div>
          <div className="kds-ticket-list">
            {readyTickets.length > 0 ? (
              readyTickets.map(renderTicket)
            ) : (
              <div className="kds-empty">No tickets waiting at the pass.</div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
