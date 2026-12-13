import React from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, Circle, ClipboardList, X } from 'lucide-react';
import type { OrderStatus, ScanzaOrder } from '../../types/scanza';
import { getCustomerOrderStageLabel } from '../../utils/scanzaFormatters';
import { formatMenuPrice } from '../menuUtils';

const ORDER_STEPS: { statuses: OrderStatus[]; label: string }[] = [
  { statuses: ['new'], label: 'Order Received' },
  { statuses: ['accepted'], label: 'Confirmed by Kitchen' },
  { statuses: ['preparing'], label: 'Being Prepared' },
  { statuses: ['ready'], label: 'Ready to Serve' },
  { statuses: ['served', 'completed'], label: 'Served at Table' },
];

function getStepIndex(status: OrderStatus): number {
  const idx = ORDER_STEPS.findIndex((s) => s.statuses.includes(status));
  return idx === -1 ? 0 : idx;
}

interface OrderTrackerDrawerProps {
  tableNumber: string;
  orders: ScanzaOrder[];
  onClose: () => void;
}

export const OrderTrackerDrawer: React.FC<OrderTrackerDrawerProps> = ({
  tableNumber,
  orders,
  onClose,
}) => {
  return (
    <motion.div
      className="sm-backdrop drawer"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="sm-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Order Tracking"
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'tween', duration: 0.22 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm-sheet-header">
          <div>
            <h2 className="sm-sheet-title">Table {tableNumber} Orders</h2>
            <span style={{ fontSize: 12, color: 'var(--sm-muted)' }}>
              Live status updates from the kitchen &amp; service team
            </span>
          </div>
          <button
            type="button"
            className="sm-close-btn"
            onClick={onClose}
            aria-label="Close order tracker"
          >
            <X size={18} />
          </button>
        </div>

        <div className="sm-sheet-body">
          {orders.length === 0 ? (
            <div className="sm-empty-state" style={{ marginTop: 0 }}>
              <ClipboardList size={32} color="var(--sm-muted)" />
              <h3>No active orders for {tableNumber}</h3>
              <p>Once you place an order, you can follow live kitchen progress right here.</p>
            </div>
          ) : (
            orders.map((order) => {
              const isCancelled = order.status === 'cancelled';
              const currentIdx = getStepIndex(order.status);

              return (
                <div key={order.id} className="sm-order-card">
                  <div className="sm-order-head">
                    <div>
                      <strong>{order.orderNumber}</strong>
                      <div style={{ fontSize: 12, color: 'var(--sm-muted)' }}>
                        Placed at {order.createdAt} · Est. {order.estimatedReadyTime}
                      </div>
                    </div>
                    <span
                      className="sm-table-pill"
                      style={
                        isCancelled
                          ? { background: 'var(--color-danger-soft)', borderColor: 'var(--color-danger-border)', color: 'var(--color-danger)' }
                          : undefined
                      }
                    >
                      {getCustomerOrderStageLabel(order.status)}
                    </span>
                  </div>

                  {!isCancelled && (
                    <div className="sm-timeline">
                      {ORDER_STEPS.map((step, idx) => {
                        const completed = idx <= currentIdx;
                        return (
                          <div
                            key={step.label}
                            className={`sm-timeline-step ${completed ? 'done' : ''}`}
                          >
                            {completed ? (
                              <CheckCircle2 size={16} color="var(--color-success)" />
                            ) : (
                              <Circle size={16} color="var(--color-text-muted)" />
                            )}
                            <span>{step.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div
                    style={{
                      borderTop: '1px solid var(--sm-border)',
                      paddingTop: 10,
                      fontSize: 13,
                    }}
                  >
                    {order.items.map((item) => (
                      <div
                        key={item.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          marginBottom: 4,
                        }}
                      >
                        <span>
                          {item.qty} × {item.name}
                          {item.kitchenDone && ' ✓'}
                        </span>
                        <span>{formatMenuPrice(item.unitPrice * item.qty)}</span>
                      </div>
                    ))}
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontWeight: 700,
                        marginTop: 8,
                      }}
                    >
                      <span>Total (incl. GST)</span>
                      <span>{formatMenuPrice(order.total)}</span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};
