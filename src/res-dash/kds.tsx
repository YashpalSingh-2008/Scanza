import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  LayoutDashboard,
  LogOut,
  Maximize2,
  Minimize2,
  QrCode,
  RefreshCw,
  User,
  Utensils,
} from 'lucide-react';
import { ScanzaLogo } from '../components/ScanzaLogo';
import { BackendStatusBanner } from '../components/BackendStatusBanner';
import { KdsBoard } from '../components/kds/KdsBoard';
import { filterKdsOrders, type KdsStationFilter } from '../components/kds/kdsUtils';
import { buildTableQrPath } from '../services/qrService';
import { buildRestaurantRoute, canAccessRoute } from '../services/permissions';
import { useScanzaStore } from '../store/scanzaStore';
import './kds.css';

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

  const [filter, setFilter] = useState<KdsStationFilter>('all');
  const [isFullscreen, setIsFullscreen] = useState(false);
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

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be blocked outside user gesture or in headless tests.
    }
  };

  const restaurantOrders = useMemo(
    () => getOrdersForRestaurant(activeRestaurant.id),
    [getOrdersForRestaurant, activeRestaurant.id]
  );

  const filteredOrders = useMemo(
    () => filterKdsOrders(restaurantOrders, filter),
    [restaurantOrders, filter]
  );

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
            onClick={() => void toggleFullscreen()}
            aria-label={isFullscreen ? 'Exit fullscreen KDS' : 'Enter fullscreen KDS'}
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          </button>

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

      <main>
        <KdsBoard
          orders={restaurantOrders}
          filter={filter}
          onUpdateStatus={(orderId, nextStatus) =>
            updateOrderStatus(orderId, nextStatus, 'Kitchen Display')
          }
          onToggleItemDone={toggleOrderItemKitchenDone}
        />
      </main>
    </div>
  );
}
