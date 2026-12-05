import { useState } from 'react';
import type { FC } from 'react';
import { Download, Plus } from 'lucide-react';
import {
  formatINR,
  getInventoryStatus,
  isExpiringSoon,
} from '../../utils/scanzaFormatters';
import type {
  CampaignRecord,
  CustomerRecord,
  InventoryItem,
  PaymentMethod,
  ScanzaOrder,
  SupplierRecord,
  TransactionRecord,
} from '../../types/scanza';

export const PaymentsView: FC<{
  transactions: TransactionRecord[];
  onRefund: (id: string) => void;
  onExportPayments: () => void;
}> = ({ transactions, onRefund, onExportPayments }) => (
  <div>
    <div className="os-page-head">
      <div>
        <h1 className="os-page-title">Revenue & Payments</h1>
        <p className="os-page-sub">UPI, card, and cash settlements reconciled with live orders</p>
      </div>
      <button type="button" className="os-btn os-btn-primary" onClick={onExportPayments}>
        <Download size={15} />
        Export Ledger
      </button>
    </div>

    <div className="os-card">
      {transactions.length === 0 ? (
        <div className="os-empty-state">No payment transactions recorded yet.</div>
      ) : (
      <div className="os-table-wrap">
        <table className="os-table">
          <thead>
            <tr>
              <th>Reference</th>
              <th>Order #</th>
              <th>Customer</th>
              <th>Table</th>
              <th>Method</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {transactions.map((tx) => (
              <tr key={tx.id}>
                <td>
                  <strong>{tx.reference}</strong>
                </td>
                <td>{tx.orderNumber}</td>
                <td>{tx.customerName}</td>
                <td>{tx.tableNumber}</td>
                <td>{tx.method}</td>
                <td>
                  <strong>{formatINR(tx.amount)}</strong>
                </td>
                <td>
                  <span
                    className={`os-badge ${
                      tx.status === 'Paid'
                        ? 'green'
                        : tx.status === 'Pending'
                        ? 'amber'
                        : 'red'
                    }`}
                  >
                    {tx.status}
                  </span>
                </td>
                <td>
                  {tx.status === 'Paid' && (
                    <button
                      type="button"
                      className="os-btn os-btn-sm os-btn-danger"
                      onClick={() => onRefund(tx.id)}
                    >
                      Refund
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </div>
  </div>
);

export const BillingView: FC<{
  orders: ScanzaOrder[];
  onSettleBill: (orderId: string, discountPct: number, method: PaymentMethod) => void;
}> = ({ orders, onSettleBill }) => {
  const [discountPct, setDiscountPct] = useState(0);
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const openBills = orders.filter((o) => o.paymentStatus === 'Pending' && o.status !== 'cancelled');

  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">Billing & Invoices</h1>
          <p className="os-page-sub">Settle open table checks, apply discounts, and finalize guest bills</p>
        </div>
        <div className="os-head-actions">
          <select
            className="os-select"
            value={method}
            onChange={(e) => setMethod(e.target.value as PaymentMethod)}
          >
            <option value="UPI">UPI</option>
            <option value="Card">Card</option>
            <option value="Cash">Cash</option>
            <option value="Online">Online</option>
          </select>
          <select
            className="os-select"
            value={discountPct}
            onChange={(e) => setDiscountPct(Number(e.target.value))}
          >
            <option value={0}>No Discount</option>
            <option value={10}>10% Discount</option>
            <option value={15}>15% VIP Discount</option>
          </select>
        </div>
      </div>

      <div className="os-card">
        {openBills.length === 0 ? (
          <p style={{ color: 'var(--os-muted)' }}>All active checks are settled.</p>
        ) : (
          <div className="os-table-wrap">
            <table className="os-table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Table & Guest</th>
                  <th>Subtotal</th>
                  <th>Tax + Service</th>
                  <th>Net Due</th>
                  <th>Settle</th>
                </tr>
              </thead>
              <tbody>
                {openBills.map((o) => {
                  const disc = Math.round((o.subtotal * discountPct) / 100);
                  const netTotal = Math.max(0, o.subtotal - disc + o.tax + o.serviceCharge);
                  return (
                    <tr key={o.id}>
                      <td>
                        <strong>{o.orderNumber}</strong>
                      </td>
                      <td>
                        {o.tableNumber} · {o.customerName}
                      </td>
                      <td>{formatINR(o.subtotal)}</td>
                      <td>{formatINR(o.tax + o.serviceCharge)}</td>
                      <td>
                        <strong>{formatINR(netTotal)}</strong>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="os-btn os-btn-sm os-btn-primary"
                          onClick={() => onSettleBill(o.id, discountPct, method)}
                        >
                          Collect via {method}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export const InventoryView: FC<{
  inventory: InventoryItem[];
  onOpenAddInventory: () => void;
  onAdjustQuantity: (id: string, delta: number) => void;
}> = ({ inventory, onOpenAddInventory, onAdjustQuantity }) => (
  <div>
    <div className="os-page-head">
      <div>
        <h1 className="os-page-title">Inventory & Stock</h1>
        <p className="os-page-sub">Track ingredient par levels, unit costs, and expiry warnings</p>
      </div>
      <button type="button" className="os-btn os-btn-primary" onClick={onOpenAddInventory}>
        <Plus size={15} />
        Add Stock SKU
      </button>
    </div>

    <div className="os-card">
      {inventory.length === 0 ? (
        <div className="os-empty-state">No inventory SKUs added yet.</div>
      ) : (
      <div className="os-table-wrap">
        <table className="os-table">
          <thead>
            <tr>
              <th>Ingredient</th>
              <th>Category</th>
              <th>Stock</th>
              <th>Min Par</th>
              <th>Unit Cost</th>
              <th>Status</th>
              <th>Adjust</th>
            </tr>
          </thead>
          <tbody>
            {inventory.map((item) => {
              const status = getInventoryStatus(item);
              const exp = isExpiringSoon(item.expiryDate);
              return (
                <tr key={item.id}>
                  <td>
                    <strong>{item.name}</strong>
                    <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>
                      {item.supplierName} · Exp {item.expiryDate} {exp ? '(Soon)' : ''}
                    </div>
                  </td>
                  <td>{item.category}</td>
                  <td>
                    <strong>
                      {item.quantity} {item.unit}
                    </strong>
                  </td>
                  <td>
                    {item.minStock} {item.unit}
                  </td>
                  <td>{formatINR(item.unitCost)}</td>
                  <td>
                    <span
                      className={`os-badge ${
                        status === 'healthy' ? 'green' : status === 'low' ? 'amber' : 'red'
                      }`}
                    >
                      {status.toUpperCase()}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="os-btn os-btn-sm"
                        onClick={() => onAdjustQuantity(item.id, -1)}
                      >
                        -1
                      </button>
                      <button
                        type="button"
                        className="os-btn os-btn-sm os-btn-primary"
                        onClick={() => onAdjustQuantity(item.id, 5)}
                      >
                        +5
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      )}
    </div>
  </div>
);

export const SuppliersView: FC<{
  suppliers: SupplierRecord[];
  onOpenAddSupplier: () => void;
}> = ({ suppliers, onOpenAddSupplier }) => (
  <div>
    <div className="os-page-head">
      <div>
        <h1 className="os-page-title">Suppliers & Vendors</h1>
        <p className="os-page-sub">Manage food distributors, payment status, and purchase history</p>
      </div>
      <button type="button" className="os-btn os-btn-primary" onClick={onOpenAddSupplier}>
        <Plus size={15} />
        Add Supplier
      </button>
    </div>

    {suppliers.length === 0 ? (
      <div className="os-card">
        <div className="os-empty-state">No suppliers added yet.</div>
      </div>
    ) : (
    <div className="os-grid-2">
      {suppliers.map((sup) => (
        <div key={sup.id} className="os-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>{sup.company}</strong>
            <span
              className={`os-badge ${
                sup.paymentStatus === 'Settled'
                  ? 'green'
                  : sup.paymentStatus === 'Due Soon'
                  ? 'amber'
                  : 'red'
              }`}
            >
              {sup.paymentStatus}
            </span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--os-text-soft)', marginTop: 6 }}>
            Contact: {sup.name} · {sup.phone}
          </div>
          <div style={{ fontSize: 12, color: 'var(--os-muted)', marginTop: 4 }}>
            Supplies: {sup.products.join(', ')}
          </div>
          <div style={{ marginTop: 10, fontSize: 13 }}>
            Last Order: <strong>{formatINR(sup.lastOrderAmount)}</strong> on {sup.lastOrderDate}
          </div>
        </div>
      ))}
    </div>
    )}
  </div>
);

export const MarketingView: FC<{
  campaigns: CampaignRecord[];
  onOpenAddCampaign: () => void;
  onToggleCampaign: (id: string) => void;
}> = ({ campaigns, onOpenAddCampaign, onToggleCampaign }) => (
  <div>
    <div className="os-page-head">
      <div>
        <h1 className="os-page-title">Marketing & Promos</h1>
        <p className="os-page-sub">Promo codes, happy hour rules, and QR menu upsell attribution</p>
      </div>
      <button type="button" className="os-btn os-btn-primary" onClick={onOpenAddCampaign}>
        <Plus size={15} />
        New Campaign
      </button>
    </div>

    {campaigns.length === 0 ? (
      <div className="os-card">
        <div className="os-empty-state">No promotional campaigns created yet.</div>
      </div>
    ) : (
    <div className="os-grid-2">
      {campaigns.map((cmp) => (
        <div key={cmp.id} className="os-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <strong>{cmp.name}</strong>
              <div style={{ fontSize: 12, color: 'var(--os-text-soft)' }}>
                Code: <strong>{cmp.code}</strong> · {cmp.valueLabel}
              </div>
            </div>
            <button
              type="button"
              className={`os-badge ${cmp.status === 'Active' ? 'lime' : 'neutral'}`}
              style={{ border: 'none', cursor: 'pointer' }}
              onClick={() => onToggleCampaign(cmp.id)}
            >
              {cmp.status}
            </button>
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginTop: 12,
              fontSize: 12,
              color: 'var(--os-text-soft)',
            }}
          >
            <span>Reach: {cmp.reach}</span>
            <span>Orders: {cmp.ordersGenerated}</span>
            <span>Revenue: {formatINR(cmp.revenueGenerated)}</span>
          </div>
        </div>
      ))}
    </div>
    )}
  </div>
);

export const LoyaltyView: FC<{
  customers: CustomerRecord[];
  onAwardPoints: (id: string, pts: number) => void;
}> = ({ customers, onAwardPoints }) => {
  const tiers = (['Platinum', 'Gold', 'Silver', 'Bronze'] as const).map((tier) => ({
    tier,
    count: customers.filter((c) => c.tier === tier).length,
  }));

  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">Loyalty Program</h1>
          <p className="os-page-sub">Reward repeat QR guests with automatic point tiers and bonus perks</p>
        </div>
      </div>

      <div className="os-grid-4" style={{ marginBottom: 16 }}>
        {tiers.map((t) => (
          <div key={t.tier} className="os-kpi-card">
            <div className="os-kpi-top">
              <span>{t.tier} Tier</span>
            </div>
            <div className="os-kpi-val">{t.count}</div>
            <span className="os-kpi-delta up">Active guests</span>
          </div>
        ))}
      </div>

      <div className="os-card">
        <h2 className="os-card-title" style={{ marginBottom: 12 }}>
          Top Loyalty Members
        </h2>
        <div className="os-table-wrap">
          <table className="os-table">
            <thead>
              <tr>
                <th>Member</th>
                <th>Tier</th>
                <th>Points</th>
                <th>Total Spend</th>
                <th>Quick Reward</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.name}</strong>
                  </td>
                  <td>
                    <span className="os-badge lime">{c.tier}</span>
                  </td>
                  <td>{c.loyaltyPoints} pts</td>
                  <td>{formatINR(c.totalSpent)}</td>
                  <td>
                    <button
                      type="button"
                      className="os-btn os-btn-sm os-btn-primary"
                      onClick={() => onAwardPoints(c.id, 150)}
                    >
                      Gift +150 pts
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
