import { Check, Clock, Flame } from 'lucide-react';
import type { OrderStatus, ScanzaOrder } from '../../types/scanza';
import { filterKdsOrders, type KdsStationFilter } from './kdsUtils';

export interface KdsBoardProps {
  orders: ScanzaOrder[];
  filter?: KdsStationFilter;
  onUpdateStatus: (orderId: string, nextStatus: OrderStatus) => void;
  onToggleItemDone: (orderId: string, lineId: string) => void;
}

export function KdsBoard({
  orders,
  filter = 'all',
  onUpdateStatus,
  onToggleItemDone,
}: KdsBoardProps) {
  const filtered = filterKdsOrders(orders, filter);
  const incomingTickets = filtered.filter((o) => o.status === 'new' || o.status === 'accepted');
  const preparingTickets = filtered.filter((o) => o.status === 'preparing');
  const readyTickets = filtered.filter((o) => o.status === 'ready');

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
              onClick={() => onToggleItemDone(order.id, item.id)}
              title="Toggle item completion"
            >
              <div>
                <div className="kds-item-name">
                  {item.qty}x {item.name}
                </div>
                {(item.customizations.length > 0 || item.specialNote) && (
                  <div className="kds-item-mods">
                    {[...item.customizations, item.specialNote].filter(Boolean).join(' · ')}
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
              onClick={() => onUpdateStatus(order.id, 'accepted')}
            >
              Accept
            </button>
          )}
          {nextAction && (
            <button
              type="button"
              className="kds-btn primary"
              onClick={() => onUpdateStatus(order.id, nextAction.status)}
            >
              {nextAction.label}
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="kds-columns">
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
    </div>
  );
}
