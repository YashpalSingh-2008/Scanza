import { useEffect, useMemo, useState } from 'react';
import {
  ChefHat, Clock3, Maximize2, Minimize2, RefreshCw, Search,
  Volume2, VolumeX, Check, Play, Bell, Utensils, Flame,
  CircleDot, ArrowRight, X
} from 'lucide-react';
import { INITIAL_ORDERS } from './dashboardData';
import type { DashboardOrder, OrderLineItem, OrderStatus } from './dashboardUtils';
import './kds.css';

type Filter = 'active' | 'new' | 'preparing' | 'ready' | 'all';

const ACTIVE_STATUSES: OrderStatus[] = ['new', 'accepted', 'preparing', 'ready'];

function nextStatus(status: OrderStatus): OrderStatus {
  if (status === 'new') return 'accepted';
  if (status === 'accepted') return 'preparing';
  if (status === 'preparing') return 'ready';
  return status;
}

function elapsedLabel(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function formatClock(date: Date) {
  return date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function playNewOrderTone() {
  try {
    const AudioContextClass = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(880, ctx.currentTime);
    oscillator.frequency.setValueAtTime(1174, ctx.currentTime + 0.13);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.13, ctx.currentTime + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.42);
    oscillator.start();
    oscillator.stop(ctx.currentTime + 0.44);
    oscillator.onended = () => void ctx.close();
  } catch {
    // Audio is optional; the KDS remains fully usable if the browser blocks it.
  }
}

export default function KDS() {
  const [orders, setOrders] = useState<DashboardOrder[]>(() => INITIAL_ORDERS.map(order => ({
    ...order,
    items: order.items.map(item => ({ ...item })),
  })));
  const [filter, setFilter] = useState<Filter>('active');
  const [query, setQuery] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [selectedOrder, setSelectedOrder] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!soundEnabled) return;
    const latestNew = orders.filter(order => order.status === 'new').length;
    const key = `scanza-kds-new-${latestNew}`;
    const previous = sessionStorage.getItem('scanza-kds-new-count');
    if (previous !== null && Number(previous) < latestNew) playNewOrderTone();
    sessionStorage.setItem('scanza-kds-new-count', String(latestNew));
    void key;
  }, [orders, soundEnabled]);

  useEffect(() => {
    const onFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => document.removeEventListener('fullscreenchange', onFullscreen);
  }, []);

  const updateStatus = (orderId: string, status: OrderStatus) => {
    setOrders(current => current.map(order => order.id === orderId ? { ...order, status } : order));
  };

  const toggleItemDone = (orderId: string, itemId: string) => {
    setOrders(current => current.map(order => {
      if (order.id !== orderId) return order;
      const items = order.items.map(item => item.id === itemId ? { ...item, kitchenDone: !item.kitchenDone } : item);
      const allDone = items.every(item => item.kitchenDone);
      return { ...order, items, ...(allDone && order.status === 'preparing' ? { status: 'ready' as OrderStatus } : {}) };
    }));
  };

  const visibleOrders = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return orders
      .filter(order => {
        if (filter === 'active' && !ACTIVE_STATUSES.includes(order.status)) return false;
        if (filter !== 'active' && filter !== 'all' && order.status !== filter) return false;
        if (!normalized) return true;
        return [order.orderNumber, order.tableNumber, order.customerName, order.waiterName,
          ...order.items.map(item => item.name)].join(' ').toLowerCase().includes(normalized);
      })
      .sort((a, b) => {
        const rush = Number(b.priority === 'rush') - Number(a.priority === 'rush');
        return rush || b.elapsedMins - a.elapsedMins;
      });
  }, [orders, filter, query]);

  const counts = {
    new: orders.filter(order => order.status === 'new').length,
    preparing: orders.filter(order => order.status === 'preparing' || order.status === 'accepted').length,
    ready: orders.filter(order => order.status === 'ready').length,
    active: orders.filter(order => ACTIVE_STATUSES.includes(order.status)).length,
  };

  const selected = orders.find(order => order.id === selectedOrder) ?? null;

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      setFullscreen(Boolean(document.fullscreenElement));
    }
  };

  const actionLabel = (status: OrderStatus) => {
    if (status === 'new') return 'Accept order';
    if (status === 'accepted') return 'Start preparing';
    if (status === 'preparing') return 'Mark as ready';
    return 'Ready for pickup';
  };

  return (
    <main className="sc-kds">
      <header className="sc-kds-topbar">
        <div className="sc-kds-brand">
          <div className="sc-kds-mark"><ChefHat size={21} strokeWidth={2.2} /></div>
          <div><strong>SCANZA<span>.</span></strong><small>KITCHEN DISPLAY</small></div>
        </div>
        <div className="sc-kds-restaurant">
          <span className="sc-kds-live-dot" />
          <div><strong>The Punjab House</strong><small>Sector 26, Chandigarh · Main Kitchen</small></div>
        </div>
        <div className="sc-kds-top-actions">
          <div className="sc-kds-clock"><strong>{formatClock(now)}</strong><small>Kitchen is live</small></div>
          <button className={`sc-kds-icon-btn ${soundEnabled ? 'is-on' : ''}`} onClick={() => setSoundEnabled(v => !v)} aria-label={soundEnabled ? 'Mute alerts' : 'Enable alerts'} title={soundEnabled ? 'Mute alerts' : 'Enable sound alerts'}>
            {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
          <button className="sc-kds-icon-btn" onClick={toggleFullscreen} aria-label="Toggle fullscreen" title="Fullscreen">
            {fullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>
        </div>
      </header>

      <section className="sc-kds-content">
        <div className="sc-kds-heading">
          <div>
            <div className="sc-kds-eyebrow"><span /> LIVE ORDER FLOW</div>
            <h1>Kitchen <em>display</em></h1>
            <p>Every order, clearly organised. Keep service moving.</p>
          </div>
          <div className="sc-kds-summary">
            <div><span className="summary-icon new"><Bell size={16} /></span><strong>{counts.new}</strong><small>New orders</small></div>
            <div><span className="summary-icon prep"><Flame size={16} /></span><strong>{counts.preparing}</strong><small>In preparation</small></div>
            <div><span className="summary-icon ready"><Check size={16} /></span><strong>{counts.ready}</strong><small>Ready to serve</small></div>
          </div>
        </div>

        <div className="sc-kds-toolbar">
          <nav className="sc-kds-tabs" aria-label="Order filters">
            {([
              ['active', 'All active', counts.active],
              ['new', 'New', counts.new],
              ['preparing', 'Preparing', counts.preparing],
              ['ready', 'Ready', counts.ready],
              ['all', 'All orders', orders.length],
            ] as [Filter, string, number][]).map(([id, label, count]) => (
              <button key={id} className={filter === id ? 'active' : ''} onClick={() => setFilter(id)}>
                {label}<span>{count}</span>
              </button>
            ))}
          </nav>
          <label className="sc-kds-search"><Search size={16} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search order, table, item..." /><kbd>⌘ K</kbd></label>
          <button className="sc-kds-refresh" onClick={() => setOrders(current => [...current])} title="Refresh list"><RefreshCw size={16} /></button>
        </div>

        <div className="sc-kds-list-head">
          <span>{filter === 'active' ? 'ACTIVE TICKETS' : `${filter.toUpperCase()} ORDERS`}</span>
          <span>{visibleOrders.length} {visibleOrders.length === 1 ? 'ticket' : 'tickets'} · Sorted by priority</span>
        </div>

        {visibleOrders.length ? (
          <div className="sc-kds-grid">
            {visibleOrders.map(order => {
              const status = order.status;
              const doneCount = order.items.filter(item => item.kitchenDone).length;
              const isLate = order.elapsedMins > 18 && status !== 'ready';
              const next = nextStatus(status);
              const canAdvance = ['new', 'accepted', 'preparing'].includes(status);
              return (
                <article className={`sc-kds-ticket status-${status} ${order.priority === 'rush' ? 'rush' : ''}`} key={order.id}>
                  <div className="ticket-topline">
                    <div className="ticket-id"><span className="ticket-hash">#</span>{order.orderNumber}</div>
                    <div className={`ticket-status ${status}`}><i />{status === 'accepted' ? 'Accepted' : status.charAt(0).toUpperCase() + status.slice(1)}</div>
                  </div>
                  <div className="ticket-meta">
                    <div className="ticket-table"><span>{order.tableNumber === 'Takeaway' ? 'TAKEAWAY' : 'TABLE'}</span><strong>{order.tableNumber}</strong></div>
                    <div className={`ticket-time ${isLate ? 'late' : ''}`}><Clock3 size={14} /><strong>{elapsedLabel(order.elapsedMins)}</strong>{isLate && <span>OVER TARGET</span>}</div>
                  </div>
                  <div className="ticket-customer">
                    <div className="customer-avatar">{order.customerName.split(' ').map(part => part[0]).slice(0, 2).join('').replace('&', '')}</div>
                    <div><strong>{order.customerName}</strong><small>{order.orderType} · {order.createdAt}</small></div>
                    {order.priority === 'rush' && <span className="rush-label"><Flame size={12} /> RUSH</span>}
                  </div>
                  <div className="ticket-items">
                    <div className="ticket-items-heading"><span>ORDER ITEMS</span><span>{doneCount}/{order.items.length} DONE</span></div>
                    {order.items.map((item: OrderLineItem) => (
                      <div className={`ticket-item ${item.kitchenDone ? 'done' : ''}`} key={item.id}>
                        <button className="item-check" onClick={() => toggleItemDone(order.id, item.id)} aria-label={`${item.kitchenDone ? 'Mark' : 'Complete'} ${item.name}`}>
                          {item.kitchenDone && <Check size={12} />}
                        </button>
                        <div className="item-copy">
                          <div><strong>{item.name}</strong><b>×{item.qty}</b></div>
                          {item.customizations.length > 0 && <small>{item.customizations.join(' · ')}</small>}
                          {item.specialNote && <p><span>NOTE</span>{item.specialNote}</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                  {order.notes && <div className="ticket-note"><span>!</span><div><small>ORDER NOTE</small>{order.notes}</div></div>}
                  <div className="ticket-footer">
                    <span><Utensils size={14} /> {order.waiterName}</span>
                    {canAdvance ? (
                      <button className={`ticket-action ${next}`} onClick={() => updateStatus(order.id, next)}>
                        {status === 'new' ? <Check size={15} /> : status === 'accepted' ? <Play size={14} /> : <Check size={15} />}
                        {actionLabel(status)}<ArrowRight size={14} />
                      </button>
                    ) : (
                      <button className="ticket-details" onClick={() => setSelectedOrder(order.id)}>View ticket <ArrowRight size={14} /></button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="sc-kds-empty">
            <div><ChefHat size={28} /></div><h3>No orders in this view</h3>
            <p>New tickets will appear here as soon as customers place an order.</p>
            {query && <button onClick={() => setQuery('')}>Clear search</button>}
          </div>
        )}
        <footer className="sc-kds-footnote"><span className="sc-kds-live-dot" /> LIVE KITCHEN VIEW <span>·</span> Last refreshed {formatClock(now)} <span>·</span> Changes in this screen are local demo state.</footer>
      </section>

      {selected && (
        <div className="sc-kds-overlay" role="presentation" onClick={() => setSelectedOrder(null)}>
          <section className="sc-kds-drawer" role="dialog" aria-modal="true" aria-label={`Order ${selected.orderNumber}`} onClick={e => e.stopPropagation()}>
            <button className="drawer-close" onClick={() => setSelectedOrder(null)} aria-label="Close"><X size={19} /></button>
            <span className="sc-kds-eyebrow">ORDER DETAILS</span><h2>{selected.orderNumber}</h2>
            <p>{selected.customerName} · {selected.tableNumber}</p>
            {selected.items.map(item => <div className="drawer-item" key={item.id}><strong>{item.qty} × {item.name}</strong><span>{item.customizations.join(' · ')}</span></div>)}
            <div className="drawer-total"><span>Order total</span><strong>₹{selected.total.toLocaleString('en-IN')}</strong></div>
          </section>
        </div>
      )}
    </main>
  );
}
