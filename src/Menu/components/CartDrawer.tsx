import React from 'react';
import { motion } from 'framer-motion';
import { Info, Minus, Plus, ShoppingBag, X } from 'lucide-react';
import type { CartItem, PaymentMethod, RestaurantProfile } from '../../types/scanza';
import { DietaryMark, MenuImage } from './MenuShared';
import { formatMenuPrice } from '../menuUtils';

interface CartDrawerProps {
  restaurant: RestaurantProfile;
  tableNumber: string;
  cart: CartItem[];
  guestName: string;
  onGuestNameChange: (val: string) => void;
  orderNotes: string;
  onOrderNotesChange: (val: string) => void;
  paymentMethod: PaymentMethod;
  onPaymentMethodChange: (method: PaymentMethod) => void;
  subtotal: number;
  taxAmount: number;
  serviceChargeAmount: number;
  grandTotal: number;
  isSubmitting: boolean;
  onUpdateQuantity: (cartKey: string, delta: number) => void;
  onPlaceOrder: () => void;
  onClose: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  restaurant,
  tableNumber,
  cart,
  guestName,
  onGuestNameChange,
  orderNotes,
  onOrderNotesChange,
  paymentMethod,
  onPaymentMethodChange,
  subtotal,
  taxAmount,
  serviceChargeAmount,
  grandTotal,
  isSubmitting,
  onUpdateQuantity,
  onPlaceOrder,
  onClose,
}) => {
  const canOrder = restaurant.status === 'open';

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
        aria-label="Your Order Cart"
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'tween', duration: 0.22 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm-sheet-header">
          <div>
            <h2 className="sm-sheet-title">Your Order</h2>
            <span style={{ fontSize: 12, color: 'var(--sm-muted)' }}>
              {restaurant.name} · Table {tableNumber}
            </span>
          </div>
          <button
            type="button"
            className="sm-close-btn"
            onClick={onClose}
            aria-label="Close cart"
          >
            <X size={18} />
          </button>
        </div>

        <div className="sm-sheet-body">
          {cart.length === 0 ? (
            <div className="sm-empty-state" style={{ marginTop: 0 }}>
              <ShoppingBag size={32} color="var(--sm-muted)" />
              <h3>Your plate is empty</h3>
              <p>Explore the menu and add dishes to start your table order.</p>
              <button type="button" className="sm-secondary-btn" onClick={onClose}>
                Browse Menu
              </button>
            </div>
          ) : (
            <>
              {cart.map((entry) => (
                <div key={entry.cartKey} className="sm-cart-item">
                  <div className="sm-cart-thumb">
                    <MenuImage src={entry.image} alt={entry.name} />
                  </div>
                  <div className="sm-cart-item-main">
                    <div className="sm-cart-item-top">
                      <h3 className="sm-cart-item-name">
                        <DietaryMark dietary={entry.dietary} />
                        {entry.name}
                      </h3>
                      <strong style={{ fontSize: 14 }}>
                        {formatMenuPrice(entry.unitPrice * entry.quantity)}
                      </strong>
                    </div>

                    {entry.selectedCustomizations.length > 0 && (
                      <p className="sm-cart-customs">
                        {entry.selectedCustomizations.map((c) => c.optionName).join(' · ')}
                      </p>
                    )}

                    {entry.specialInstructions && (
                      <p className="sm-cart-note">“{entry.specialInstructions}”</p>
                    )}

                    <div className="sm-cart-item-bottom">
                      <span style={{ fontSize: 12, color: 'var(--sm-muted)' }}>
                        {formatMenuPrice(entry.unitPrice)} each
                      </span>
                      <div className="sm-mini-stepper">
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(entry.cartKey, -1)}
                          aria-label={`Decrease quantity of ${entry.name}`}
                        >
                          <Minus size={13} />
                        </button>
                        <span>{entry.quantity}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(entry.cartKey, 1)}
                          aria-label={`Increase quantity of ${entry.name}`}
                        >
                          <Plus size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}

              <div style={{ marginTop: 16 }}>
                <label
                  htmlFor="sm-guest-name"
                  className="sm-detail-block-title"
                  style={{ display: 'block' }}
                >
                  Your Name (Optional)
                </label>
                <input
                  id="sm-guest-name"
                  type="text"
                  className="sm-search-input"
                  style={{ paddingLeft: 14, paddingRight: 14, borderRadius: 10, height: 40 }}
                  placeholder={`e.g., Guest at ${tableNumber}`}
                  value={guestName}
                  onChange={(e) => onGuestNameChange(e.target.value)}
                  maxLength={60}
                />
              </div>

              <div style={{ marginTop: 14 }}>
                <label
                  htmlFor="sm-order-notes"
                  className="sm-detail-block-title"
                  style={{ display: 'block' }}
                >
                  Kitchen / Table Notes
                </label>
                <textarea
                  id="sm-order-notes"
                  className="sm-textarea"
                  placeholder="Add allergy notes, serving order, or special requests..."
                  value={orderNotes}
                  onChange={(e) => onOrderNotesChange(e.target.value)}
                  maxLength={240}
                />
              </div>

              <div style={{ marginTop: 14 }}>
                <span className="sm-detail-block-title" style={{ display: 'block' }}>
                  Preferred Settlement Method
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  {(['UPI', 'Card', 'Cash'] as PaymentMethod[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onPaymentMethodChange(m)}
                      style={{
                        height: 36,
                        borderRadius: 10,
                        border:
                          paymentMethod === m
                            ? '1.5px solid var(--sm-text)'
                            : '1px solid var(--sm-border)',
                        background: paymentMethod === m ? 'var(--sm-accent)' : 'var(--sm-surface)',
                        color: 'var(--sm-text)',
                        fontWeight: 600,
                        fontSize: 13,
                      }}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="sm-bill-box">
                <div className="sm-bill-row">
                  <span>Item Subtotal</span>
                  <span>{formatMenuPrice(subtotal)}</span>
                </div>
                <div className="sm-bill-row">
                  <span>GST ({restaurant.gstRate}%)</span>
                  <span>{formatMenuPrice(taxAmount)}</span>
                </div>
                {restaurant.serviceChargeRate > 0 && (
                  <div className="sm-bill-row">
                    <span>Service Charge ({restaurant.serviceChargeRate}%)</span>
                    <span>{formatMenuPrice(serviceChargeAmount)}</span>
                  </div>
                )}
                <div className="sm-bill-row total">
                  <span>Total Payable</span>
                  <span>{formatMenuPrice(grandTotal)}</span>
                </div>
              </div>

              <div className="sm-demo-banner">
                <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  <strong>Direct Kitchen Dispatch:</strong> Your order is sent straight to the
                  kitchen pass and assigned to your table server for live progress tracking.
                </span>
              </div>
            </>
          )}
        </div>

        {cart.length > 0 && (
          <div className="sm-sheet-footer">
            <button
              type="button"
              className="sm-primary-btn"
              style={{ width: '100%' }}
              disabled={isSubmitting || !canOrder}
              onClick={onPlaceOrder}
            >
              {!canOrder
                ? 'Ordering Paused by Restaurant'
                : isSubmitting
                ? 'Sending to Kitchen...'
                : `Place Order · ${formatMenuPrice(grandTotal)}`}
            </button>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
};
