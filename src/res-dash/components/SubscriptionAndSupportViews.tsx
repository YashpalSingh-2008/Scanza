import { useState } from 'react';
import type { FC, FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  CreditCard,
  Download,
  FileSpreadsheet,
  LifeBuoy,
  RefreshCw,
  Send,
  XCircle,
} from 'lucide-react';
import { computePlanPriceInr, getPlanConfig } from '../../services/plansService';
import { downloadCSV, formatINR } from '../../utils/scanzaFormatters';
import type {
  BillingCycle,
  MenuItem,
  RestaurantProfile,
  RestaurantSubscription,
  ScanzaOrder,
  SubscriptionInvoice,
  SubscriptionPlanConfig,
  SubscriptionPlanId,
  SupportTicket,
  TransactionRecord,
} from '../../types/scanza';

export const SubscriptionManagementView: FC<{
  activeRestaurant: RestaurantProfile;
  subscription?: RestaurantSubscription;
  plans: SubscriptionPlanConfig[];
  invoices: SubscriptionInvoice[];
  onActivatePlan: (planId: SubscriptionPlanId, cycle: BillingCycle, trial: boolean) => void;
  onCancelSubscription: () => void;
  onRenewSubscription: () => void;
}> = ({
  activeRestaurant,
  subscription,
  plans,
  invoices,
  onActivatePlan,
  onCancelSubscription,
  onRenewSubscription,
}) => {
  const [cycle, setCycle] = useState<BillingCycle>(subscription?.billingCycle || 'monthly');
  const currentPlan = subscription ? getPlanConfig(subscription.planId, plans) : null;
  const restInvoices = invoices.filter((i) => i.restaurantId === activeRestaurant.id);

  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">Subscription &amp; Plans</h1>
          <p className="os-page-sub">
            Manage {activeRestaurant.name}&apos;s plan eligibility, billing cycle, and SaaS invoices
          </p>
        </div>
        <div className="os-head-actions">
          <div className="os-seg">
            <button
              type="button"
              className={`os-seg-btn ${cycle === 'monthly' ? 'active' : ''}`}
              onClick={() => setCycle('monthly')}
            >
              Monthly
            </button>
            <button
              type="button"
              className={`os-seg-btn ${cycle === 'annual' ? 'active' : ''}`}
              onClick={() => setCycle('annual')}
            >
              Annual (-20%)
            </button>
          </div>
        </div>
      </div>

      <div className="os-card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14, alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: 12, color: 'var(--os-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
              Current Workspace Subscription
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 20, color: '#006159' }}>
                {currentPlan ? `${currentPlan.name} Plan` : 'No Active Plan'}
              </strong>
              <span
                className={`os-badge ${
                  subscription?.status === 'active'
                    ? 'green'
                    : subscription?.status === 'trial'
                      ? 'lime'
                      : 'red'
                }`}
              >
                {subscription?.status?.toUpperCase() || 'INACTIVE'}
              </span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--os-text-soft)', marginTop: 4 }}>
              {subscription
                ? `${subscription.paymentNote} · Period ends ${subscription.currentPeriodEnd.slice(0, 10)}`
                : 'Select a plan below to unlock table creation, menu items, QR codes, and customer ordering.'}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {subscription && ['cancelled', 'expired', 'past_due'].includes(subscription.status) && (
              <button type="button" className="os-btn os-btn-primary" onClick={onRenewSubscription}>
                <RefreshCw size={14} /> Renew Subscription
              </button>
            )}
            {subscription && ['active', 'trial'].includes(subscription.status) && (
              <button type="button" className="os-btn os-btn-danger" onClick={onCancelSubscription}>
                <XCircle size={14} /> Cancel Plan
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="os-grid-3" style={{ marginBottom: 18 }}>
        {plans.filter((p) => p.active).map((plan) => {
          const isCurrent =
            subscription?.planId === plan.id &&
            ['active', 'trial'].includes(subscription.status);
          const price = computePlanPriceInr(plan.id, cycle, plans);
          return (
            <div
              key={plan.id}
              className="os-card"
              style={{
                borderColor: isCurrent ? '#006159' : undefined,
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 17, color: '#004842' }}>{plan.name}</strong>
                {isCurrent && <span className="os-badge green">Current</span>}
                {!isCurrent && plan.highlighted && <span className="os-badge lime">Popular</span>}
              </div>
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--os-text-soft)' }}>{plan.tagline}</p>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#006159' }}>
                {formatINR(price)}
                <span style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--os-muted)' }}>
                  /{cycle === 'annual' ? 'year' : 'month'}
                </span>
              </div>
              <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 6, fontSize: 12.5, flex: 1 }}>
                {plan.features.map((f) => (
                  <li key={f} style={{ display: 'flex', gap: 7, alignItems: 'flex-start' }}>
                    <Check size={14} color="#006159" style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {!subscription && (
                  <button
                    type="button"
                    className="os-btn"
                    style={{ flex: 1 }}
                    onClick={() => onActivatePlan(plan.id, cycle, true)}
                  >
                    Start {plan.trialDays}-Day Trial
                  </button>
                )}
                <button
                  type="button"
                  className="os-btn os-btn-primary"
                  style={{ flex: 1 }}
                  onClick={() => onActivatePlan(plan.id, cycle, false)}
                >
                  <CreditCard size={14} />
                  {isCurrent ? 'Re-activate / Switch' : 'Activate Plan'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="os-card">
        <h2 className="os-card-title" style={{ marginBottom: 12 }}>
          SaaS Subscription Invoices
        </h2>
        {restInvoices.length === 0 ? (
          <div className="os-empty-state">No paid SaaS plan invoices recorded yet.</div>
        ) : (
          <div className="os-table-wrap">
            <table className="os-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Plan</th>
                  <th>Period</th>
                  <th>Amount</th>
                  <th>Issued</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {restInvoices.map((inv) => (
                  <tr key={inv.id}>
                    <td><code>{inv.reference}</code></td>
                    <td style={{ textTransform: 'capitalize' }}>{inv.planId}</td>
                    <td>{inv.periodLabel}</td>
                    <td><strong>{formatINR(inv.amountInr)}</strong></td>
                    <td>{inv.issuedAt}</td>
                    <td><span className="os-badge green">{inv.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export const ReportsExportsView: FC<{
  activeRestaurant: RestaurantProfile;
  orders: ScanzaOrder[];
  menuItems: MenuItem[];
  transactions: TransactionRecord[];
  onNotify: (msg: string) => void;
}> = ({ activeRestaurant, orders, menuItems, transactions, onNotify }) => {
  const totalRevenue = orders.reduce((s, o) => s + o.total, 0);
  const settledTx = transactions.filter((t) => t.status === 'Paid').reduce((s, t) => s + t.amount, 0);

  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">Reports &amp; Exports</h1>
          <p className="os-page-sub">Download audit-ready CSV exports scoped to {activeRestaurant.name}</p>
        </div>
      </div>

      <div className="os-grid-3">
        <div className="os-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#006159', fontWeight: 700, marginBottom: 8 }}>
            <FileSpreadsheet size={18} /> Full Orders Ledger
          </div>
          <p style={{ fontSize: 13, color: 'var(--os-text-soft)', margin: '0 0 14px' }}>
            {orders.length} orders · Total value {formatINR(totalRevenue)}.
          </p>
          <button
            type="button"
            className="os-btn os-btn-primary"
            onClick={() => {
              downloadCSV(
                `${activeRestaurant.slug}-orders-report.csv`,
                ['Order #', 'Table', 'Guest', 'Type', 'Status', 'Subtotal', 'Tax', 'Total', 'Payment'],
                orders.map((o) => [
                  o.orderNumber,
                  o.tableNumber,
                  o.customerName,
                  o.orderType,
                  o.status,
                  o.subtotal,
                  o.tax,
                  o.total,
                  o.paymentStatus,
                ])
              );
              onNotify('Downloaded orders report CSV.');
            }}
          >
            <Download size={14} /> Export Orders CSV
          </button>
        </div>

        <div className="os-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#006159', fontWeight: 700, marginBottom: 8 }}>
            <FileSpreadsheet size={18} /> Menu Catalog &amp; Velocity
          </div>
          <p style={{ fontSize: 13, color: 'var(--os-text-soft)', margin: '0 0 14px' }}>
            {menuItems.length} dishes tracked with availability &amp; weekly order velocity.
          </p>
          <button
            type="button"
            className="os-btn os-btn-primary"
            onClick={() => {
              downloadCSV(
                `${activeRestaurant.slug}-menu-report.csv`,
                ['Dish', 'Price', 'Dietary', 'Available', 'Orders This Week', 'Prep Mins'],
                menuItems.map((m) => [
                  m.name,
                  m.price,
                  m.dietary,
                  m.available ? 'Yes' : 'No',
                  m.ordersThisWeek,
                  m.prepTimeMins,
                ])
              );
              onNotify('Downloaded menu performance CSV.');
            }}
          >
            <Download size={14} /> Export Menu CSV
          </button>
        </div>

        <div className="os-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#006159', fontWeight: 700, marginBottom: 8 }}>
            <FileSpreadsheet size={18} /> Payments Reconciliation
          </div>
          <p style={{ fontSize: 13, color: 'var(--os-text-soft)', margin: '0 0 14px' }}>
            {transactions.length} transactions · Settled total {formatINR(settledTx)}.
          </p>
          <button
            type="button"
            className="os-btn os-btn-primary"
            onClick={() => {
              downloadCSV(
                `${activeRestaurant.slug}-payments-report.csv`,
                ['Ref', 'Order #', 'Table', 'Method', 'Amount', 'Tax', 'Status', 'Timestamp'],
                transactions.map((t) => [
                  t.reference,
                  t.orderNumber,
                  t.tableNumber,
                  t.method,
                  t.amount,
                  t.tax,
                  t.status,
                  t.timestamp,
                ])
              );
              onNotify('Downloaded payments CSV.');
            }}
          >
            <Download size={14} /> Export Payments CSV
          </button>
        </div>
      </div>
    </div>
  );
};

export const SupportTicketsView: FC<{
  activeRestaurant: RestaurantProfile;
  tickets: SupportTicket[];
  onSubmitTicket: (input: {
    subject: string;
    category: SupportTicket['category'];
    priority: SupportTicket['priority'];
    message: string;
  }) => void;
}> = ({ activeRestaurant, tickets, onSubmitTicket }) => {
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<SupportTicket['category']>('Technical');
  const [priority, setPriority] = useState<SupportTicket['priority']>('Medium');
  const [message, setMessage] = useState('');
  const [sentNotice, setSentNotice] = useState(false);

  const restTickets = tickets.filter((t) => t.restaurantId === activeRestaurant.id);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) return;
    onSubmitTicket({ subject, category, priority, message });
    setSubject('');
    setMessage('');
    setSentNotice(true);
    window.setTimeout(() => setSentNotice(false), 3000);
  };

  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">Help &amp; Support</h1>
          <p className="os-page-sub">
            Submit requests directly to the SCANZA Platform Admin team and track responses
          </p>
        </div>
      </div>

      <div className="os-grid-2">
        <form className="os-card" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, color: '#006159' }}>
            <LifeBuoy size={17} /> Submit Support Ticket
          </div>
          {sentNotice && (
            <div style={{ padding: 10, borderRadius: 10, background: '#ecfdf5', color: '#065f46', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={15} /> Ticket submitted to Platform Admin queue.
            </div>
          )}
          <div className="os-field">
            <label>Subject</label>
            <input
              className="os-input"
              required
              placeholder="e.g., Need custom A5 table standee QR layout"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </div>
          <div className="os-form-grid">
            <div className="os-field">
              <label>Category</label>
              <select
                className="os-select"
                value={category}
                onChange={(e) => setCategory(e.target.value as SupportTicket['category'])}
              >
                <option value="Technical">Technical</option>
                <option value="QR & Menu">QR &amp; Menu</option>
                <option value="Billing & Subscription">Billing &amp; Subscription</option>
                <option value="Onboarding">Onboarding</option>
                <option value="Moderation">Moderation</option>
              </select>
            </div>
            <div className="os-field">
              <label>Priority</label>
              <select
                className="os-select"
                value={priority}
                onChange={(e) => setPriority(e.target.value as SupportTicket['priority'])}
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
              </select>
            </div>
          </div>
          <div className="os-field">
            <label>Message</label>
            <textarea
              className="os-textarea"
              required
              placeholder="Describe the issue or request clearly..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </div>
          <button type="submit" className="os-btn os-btn-primary">
            <Send size={14} /> Submit Ticket
          </button>
        </form>

        <div className="os-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 className="os-card-title">Your Tickets ({restTickets.length})</h2>
          {restTickets.length === 0 ? (
            <div className="os-empty-state">No support tickets submitted by this restaurant yet.</div>
          ) : (
            restTickets.map((tkt) => (
              <div
                key={tkt.id}
                style={{
                  padding: 12,
                  borderRadius: 10,
                  border: '1px solid var(--os-border)',
                  background: 'var(--os-bg)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <strong>{tkt.subject}</strong>
                  <span
                    className={`os-badge ${
                      tkt.status === 'resolved'
                        ? 'green'
                        : tkt.status === 'in_progress'
                          ? 'lime'
                          : 'amber'
                    }`}
                  >
                    {tkt.status.replace('_', ' ')}
                  </span>
                </div>
                <p style={{ margin: '6px 0', fontSize: 12.5, color: 'var(--os-text-soft)' }}>
                  {tkt.message}
                </p>
                {tkt.adminReply && (
                  <div
                    style={{
                      padding: 8,
                      borderRadius: 8,
                      background: '#edf6f5',
                      color: '#004842',
                      fontSize: 12,
                    }}
                  >
                    <strong>Platform Reply:</strong> {tkt.adminReply}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
