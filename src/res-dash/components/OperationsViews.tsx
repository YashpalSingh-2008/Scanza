import type { FC } from 'react';
import {
  CheckCircle2,
  ChefHat,
  Clock,
  ExternalLink,
  Plus,
  Power,
  QrCode,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { buildRestaurantRoute } from '../../services/permissions';
import { buildTableQrPath } from '../../services/qrService';
import {
  formatINR,
  getServiceRequestStatusLabel,
  getTableStatusLabel,
} from '../../utils/scanzaFormatters';
import type {
  DiningTable,
  OrderStatus,
  ReservationRecord,
  RestaurantProfile,
  ScanzaOrder,
  ServiceRequestRecord,
  StaffInvitation,
  StaffMember,
  TableZone,
} from '../../types/scanza';
import { OrderStatusBadge } from './DashboardCharts';

export const OrdersView: FC<{
  restaurantSlug: string;
  orders: ScanzaOrder[];
  search: string;
  setSearch: (v: string) => void;
  statusFilter: 'all' | OrderStatus;
  setStatusFilter: (v: 'all' | OrderStatus) => void;
  onSelectOrder: (id: string) => void;
  onOpenNewOrder: () => void;
  onUpdateStatus: (id: string, status: OrderStatus) => void;
  canCreateOrders?: boolean;
  subscriptionGateNode?: React.ReactNode;
}> = ({
  restaurantSlug,
  orders,
  search,
  setSearch,
  statusFilter,
  setStatusFilter,
  onSelectOrder,
  onOpenNewOrder,
  onUpdateStatus,
  canCreateOrders = true,
  subscriptionGateNode,
}) => {
  const filtered = orders.filter((o) => {
    const matchesStatus = statusFilter === 'all' || o.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchesQuery =
      !q ||
      o.orderNumber.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      o.tableNumber.toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">Orders</h1>
          <p className="os-page-sub">
            Unified order feed shared across QR Customer Menu, POS, and Kitchen Display
          </p>
        </div>
        <div className="os-head-actions">
          <Link to={buildRestaurantRoute(restaurantSlug, 'kds')} className="os-btn" style={{ textDecoration: 'none' }}>
            <ChefHat size={15} />
            Open Full KDS
          </Link>
          <button
            type="button"
            className="os-btn os-btn-primary"
            disabled={!canCreateOrders}
            title={canCreateOrders ? 'Create new order' : 'Active subscription required'}
            onClick={onOpenNewOrder}
          >
            <Plus size={15} />
            {canCreateOrders ? 'Create Order' : 'Plan Required'}
          </button>
        </div>
      </div>
      {subscriptionGateNode && <div style={{ marginBottom: 14 }}>{subscriptionGateNode}</div>}

      <div className="os-card">
        <div className="os-filter-bar" style={{ marginBottom: 14 }}>
          <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
            <Search
              size={14}
              style={{
                position: 'absolute',
                left: 11,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--os-muted)',
              }}
            />
            <input
              className="os-input"
              style={{ paddingLeft: 32 }}
              placeholder="Search order #, table, or guest name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="os-seg">
            {(['all', 'new', 'accepted', 'preparing', 'ready', 'served', 'completed'] as const).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  className={`os-seg-btn ${statusFilter === st ? 'active' : ''}`}
                  onClick={() => setStatusFilter(st)}
                >
                  {st === 'all' ? 'All' : st[0].toUpperCase() + st.slice(1)}
                </button>
              )
            )}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="os-empty-state">No orders match the current search or filter.</div>
        ) : (
        <div className="os-table-wrap">
          <table className="os-table">
            <thead>
              <tr>
                <th>Order #</th>
                <th>Guest & Type</th>
                <th>Table</th>
                <th>Dishes</th>
                <th>Total</th>
                <th>Payment</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((o) => (
                <tr key={o.id}>
                  <td>
                    <button
                      type="button"
                      className="os-btn os-btn-sm"
                      onClick={() => onSelectOrder(o.id)}
                    >
                      {o.orderNumber}
                    </button>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{o.customerName}</div>
                    <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>
                      {o.orderType} · {o.createdAt}
                    </div>
                  </td>
                  <td>
                    <span className="os-badge neutral">{o.tableNumber}</span>
                  </td>
                  <td>
                    {o.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}
                  </td>
                  <td>
                    <strong>{formatINR(o.total)}</strong>
                  </td>
                  <td>
                    <span className={`os-badge ${o.paymentStatus === 'Paid' ? 'green' : 'amber'}`}>
                      {o.paymentStatus} · {o.paymentMethod}
                    </span>
                  </td>
                  <td><OrderStatusBadge status={o.status} /></td>
                  <td>
                    {o.status === 'new' && (
                      <button
                        type="button"
                        className="os-btn os-btn-sm os-btn-primary"
                        onClick={() => onUpdateStatus(o.id, 'accepted')}
                      >
                        Accept
                      </button>
                    )}
                    {o.status === 'accepted' && (
                      <button
                        type="button"
                        className="os-btn os-btn-sm os-btn-primary"
                        onClick={() => onUpdateStatus(o.id, 'preparing')}
                      >
                        Start Cook
                      </button>
                    )}
                    {o.status === 'preparing' && (
                      <button
                        type="button"
                        className="os-btn os-btn-sm os-btn-primary"
                        onClick={() => onUpdateStatus(o.id, 'ready')}
                      >
                        Mark Ready
                      </button>
                    )}
                    {o.status === 'ready' && (
                      <button
                        type="button"
                        className="os-btn os-btn-sm"
                        onClick={() => onUpdateStatus(o.id, 'served')}
                      >
                        Serve
                      </button>
                    )}
                    {o.status === 'served' && (
                      <button
                        type="button"
                        className="os-btn os-btn-sm"
                        onClick={() => onUpdateStatus(o.id, 'completed')}
                      >
                        Complete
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
};

export const KitchenDisplayView: FC<{
  restaurantSlug: string;
  orders: ScanzaOrder[];
  onUpdateStatus: (id: string, status: OrderStatus) => void;
  onToggleLineDone: (orderId: string, lineId: string) => void;
  onTickTimer: () => void;
}> = ({ restaurantSlug, orders, onUpdateStatus, onToggleLineDone, onTickTimer }) => {
  const kdsNew = orders.filter((o) => o.status === 'new' || o.status === 'accepted');
  const kdsPrep = orders.filter((o) => o.status === 'preparing');
  const kdsReady = orders.filter((o) => o.status === 'ready');

  const renderTicket = (o: ScanzaOrder, actionLabel: string, nextStatus: OrderStatus) => (
    <div key={o.id} className={`os-kds-ticket ${o.elapsedMins >= 16 ? 'delayed' : ''}`}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <strong>{o.orderNumber}</strong>
          <span className="os-badge neutral">{o.tableNumber}</span>
          {o.priority === 'rush' && <span className="os-badge red">Rush</span>}
        </div>
        <span className={`os-badge ${o.elapsedMins >= 16 ? 'red' : 'amber'}`}>
          <Clock size={11} /> {o.elapsedMins}m
        </span>
      </div>

      <div style={{ marginBottom: 10 }}>
        {o.items.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`os-kds-item-row ${item.kitchenDone ? 'done' : ''}`}
            onClick={() => onToggleLineDone(o.id, item.id)}
          >
            <CheckCircle2
              size={14}
              style={{
                marginTop: 2,
                color: item.kitchenDone ? 'var(--os-green)' : 'var(--os-muted)',
                flexShrink: 0,
              }}
            />
            <div>
              <div style={{ fontWeight: 600 }}>
                {item.qty}× {item.name}
              </div>
              {item.customizations.length > 0 && (
                <div style={{ fontSize: 11, color: 'var(--os-text-soft)' }}>
                  {item.customizations.join(' · ')}
                </div>
              )}
            </div>
          </button>
        ))}
      </div>

      {o.notes && (
        <div
          style={{
            fontSize: 12,
            background: '#fef9c3',
            color: '#854d0e',
            borderRadius: 8,
            padding: '6px 8px',
            marginBottom: 10,
          }}
        >
          Note: {o.notes}
        </div>
      )}

      <button
        type="button"
        className="os-btn os-btn-primary"
        style={{ width: '100%' }}
        onClick={() => onUpdateStatus(o.id, nextStatus)}
      >
        {actionLabel}
      </button>
    </div>
  );

  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">Kitchen Display System</h1>
          <p className="os-page-sub">
            Live kitchen ticket board synced with Customer QR Tracker and standalone /restaurant/kds
          </p>
        </div>
        <div className="os-head-actions">
          <button type="button" className="os-btn" onClick={onTickTimer}>
            <Clock size={15} />
            +1m Timer
          </button>
          <Link to={buildRestaurantRoute(restaurantSlug, 'kds')} className="os-btn os-btn-primary" style={{ textDecoration: 'none' }}>
            Fullscreen KDS View
            <ExternalLink size={14} />
          </Link>
        </div>
      </div>

      <div className="os-kds-shell">
        <div className="os-kds-columns">
          <div className="os-kds-col">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
              <span>Incoming Queue</span>
              <span className="os-badge neutral">{kdsNew.length}</span>
            </div>
            {kdsNew.length > 0 ? (
              kdsNew.map((o) => renderTicket(o, 'Start Preparing', 'preparing'))
            ) : (
              <p style={{ color: 'var(--os-muted)', fontSize: 13 }}>Queue clear.</p>
            )}
          </div>

          <div className="os-kds-col">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
              <span>Preparing on Pass</span>
              <span className="os-badge amber">{kdsPrep.length}</span>
            </div>
            {kdsPrep.length > 0 ? (
              kdsPrep.map((o) => renderTicket(o, 'Mark Order Ready', 'ready'))
            ) : (
              <p style={{ color: 'var(--os-muted)', fontSize: 13 }}>No active tickets.</p>
            )}
          </div>

          <div className="os-kds-col">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
              <span>Ready to Serve</span>
              <span className="os-badge lime">{kdsReady.length}</span>
            </div>
            {kdsReady.length > 0 ? (
              kdsReady.map((o) => renderTicket(o, 'Handed to Waiter (Served)', 'served'))
            ) : (
              <p style={{ color: 'var(--os-muted)', fontSize: 13 }}>No completed tickets at pass.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const TablesView: FC<{
  activeRestaurant: RestaurantProfile;
  tables: DiningTable[];
  staff: StaffMember[];
  zoneFilter: 'All' | TableZone;
  setZoneFilter: (z: 'All' | TableZone) => void;
  onSelectTable: (id: string) => void;
  onOpenAddTable: () => void;
  onToggleTableActive?: (tableId: string, nextActive: boolean) => void;
  onDeleteTable?: (tableId: string) => void;
}> = ({
  activeRestaurant,
  tables,
  staff,
  zoneFilter,
  setZoneFilter,
  onSelectTable,
  onOpenAddTable,
  onToggleTableActive,
  onDeleteTable,
}) => {
  const filtered = tables.filter((t) => zoneFilter === 'All' || t.zone === zoneFilter);

  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">Tables & Floor Plan</h1>
          <p className="os-page-sub">Real-time dining table status, active check totals, and waiter coverage</p>
        </div>
        <div className="os-head-actions">
          <div className="os-seg">
            {(['All', 'Main Dining', 'Outdoor', 'Private Dining', 'Bar'] as const).map((z) => (
              <button
                key={z}
                type="button"
                className={`os-seg-btn ${zoneFilter === z ? 'active' : ''}`}
                onClick={() => setZoneFilter(z)}
              >
                {z}
              </button>
            ))}
          </div>
          <button type="button" className="os-btn os-btn-primary" onClick={onOpenAddTable}>
            <Plus size={15} />
            Add Table
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="os-card">
          <div className="os-empty-state">
            No dining tables configured in this view yet. Add a table to generate its QR menu link.
          </div>
        </div>
      ) : (
      <div className="os-floor-grid">
        {filtered.map((t) => {
          const waiter = staff.find((s) => s.id === t.assignedWaiterId);
          return (
            <div
              key={t.id}
              className="os-card"
              style={{ cursor: 'pointer' }}
              onClick={() => onSelectTable(t.id)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 16 }}>{t.number}</strong>
                <span
                  className={`os-badge ${
                    t.status === 'available'
                      ? 'green'
                      : t.status === 'bill-requested'
                      ? 'amber'
                      : 'lime'
                  }`}
                >
                  {getTableStatusLabel(t.status)}
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--os-text-soft)', marginTop: 6 }}>
                {t.zone} · {t.seats} seats
              </div>
              <div style={{ fontSize: 12, color: 'var(--os-text-soft)', marginTop: 4 }}>
                Waiter: {waiter?.name || 'Unassigned'}
              </div>
              <div
                style={{
                  marginTop: 12,
                  paddingTop: 10,
                  borderTop: '1px solid var(--os-border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <strong>{t.currentAmount > 0 ? formatINR(t.currentAmount) : 'Idle'}</strong>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }} onClick={(e) => e.stopPropagation()}>
                  {onToggleTableActive && (
                    <button
                      type="button"
                      className={`os-btn os-btn-sm ${t.isActive === false ? '' : 'os-btn-primary'}`}
                      title={t.isActive === false ? 'Activate table' : 'Deactivate table'}
                      onClick={() => onToggleTableActive(t.id, t.isActive === false)}
                    >
                      <Power size={12} />
                      {t.isActive === false ? 'Inactive' : 'Active'}
                    </button>
                  )}
                  {onDeleteTable && (
                    <button
                      type="button"
                      className="os-btn os-btn-sm os-btn-danger"
                      title="Delete table"
                      onClick={() => onDeleteTable(t.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                  <Link
                    to={buildTableQrPath(activeRestaurant.slug, t.number, t.qrToken)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="os-btn os-btn-sm"
                    style={{ textDecoration: 'none' }}
                  >
                    <QrCode size={12} />
                    Menu
                  </Link>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      )}
    </div>
  );
};

export const ReservationsView: FC<{
  reservations: ReservationRecord[];
  onOpenAddReservation: () => void;
  onUpdateStatus: (id: string, status: ReservationRecord['status']) => void;
}> = ({ reservations, onOpenAddReservation, onUpdateStatus }) => (
  <div>
    <div className="os-page-head">
      <div>
        <h1 className="os-page-title">Reservations</h1>
        <p className="os-page-sub">Upcoming guest bookings, table assignments, and check-ins</p>
      </div>
      <button type="button" className="os-btn os-btn-primary" onClick={onOpenAddReservation}>
        <Plus size={15} />
        Add Reservation
      </button>
    </div>

    <div className="os-card">
      {reservations.length === 0 ? (
        <div className="os-empty-state">No reservations booked yet.</div>
      ) : (
      <div className="os-table-wrap">
        <table className="os-table">
          <thead>
            <tr>
              <th>Guest</th>
              <th>Party</th>
              <th>Slot</th>
              <th>Zone & Table</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {reservations.map((r) => (
              <tr key={r.id}>
                <td>
                  <strong>{r.guestName}</strong>
                  <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>{r.phone}</div>
                </td>
                <td>{r.partySize} guests</td>
                <td>
                  {r.dateLabel} · {r.timeSlot}
                </td>
                <td>
                  {r.zone} · {r.tableNumber}
                </td>
                <td>
                  <span
                    className={`os-badge ${
                      r.status === 'Confirmed'
                        ? 'blue'
                        : r.status === 'Seated'
                        ? 'lime'
                        : r.status === 'Completed'
                        ? 'green'
                        : 'red'
                    }`}
                  >
                    {r.status}
                  </span>
                </td>
                <td>
                  {r.status === 'Confirmed' && (
                    <button
                      type="button"
                      className="os-btn os-btn-sm os-btn-primary"
                      onClick={() => onUpdateStatus(r.id, 'Seated')}
                    >
                      Check In
                    </button>
                  )}
                  {r.status === 'Seated' && (
                    <button
                      type="button"
                      className="os-btn os-btn-sm"
                      onClick={() => onUpdateStatus(r.id, 'Completed')}
                    >
                      Complete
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

export const WaitersView: FC<{
  restaurantSlug: string;
  staff: StaffMember[];
  tables: DiningTable[];
  serviceRequests: ServiceRequestRecord[];
  onAcknowledgeRequest: (id: string) => void;
}> = ({ restaurantSlug, staff, tables, serviceRequests, onAcknowledgeRequest }) => {
  const waiters = staff.filter((s) => s.role === 'Waiter');

  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">Waiter Management</h1>
          <p className="os-page-sub">Floor sections, active table assignments, and guest call response times</p>
        </div>
        <div className="os-head-actions">
          <Link to={buildRestaurantRoute(restaurantSlug, 'waiter')} className="os-btn os-btn-primary" style={{ textDecoration: 'none' }}>
            Open Waiter Display
            <ExternalLink size={14} />
          </Link>
        </div>
      </div>

      <div className="os-grid-3" style={{ marginBottom: 16 }}>
        {waiters.map((w) => {
          const assignedTables = tables.filter((t) => t.assignedWaiterId === w.id);
          return (
            <div key={w.id} className="os-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>{w.name}</strong>
                <span className={`os-badge ${w.status === 'On Duty' ? 'green' : 'amber'}`}>
                  {w.status}
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--os-text-soft)', marginTop: 6 }}>
                Zone: {w.zone} · Shift {w.shift}
              </div>
              <div style={{ fontSize: 12, color: 'var(--os-text-soft)', marginTop: 4 }}>
                Tables ({assignedTables.length}):{' '}
                {assignedTables.map((t) => t.number).join(', ') || 'None'}
              </div>
              <div style={{ marginTop: 10, fontSize: 12 }}>
                Avg Response: <strong>{w.avgResponseMins ?? 2.4}m</strong> · Score{' '}
                <strong>{w.performanceScore}%</strong>
              </div>
            </div>
          );
        })}
      </div>

      <div className="os-card">
        <h2 className="os-card-title" style={{ marginBottom: 12 }}>
          Guest Call Bell Feed
        </h2>
        {serviceRequests.length === 0 ? (
          <p style={{ color: 'var(--os-muted)', fontSize: 13 }}>No active waiter bell calls.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {serviceRequests.map((req) => (
              <div
                key={req.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 12px',
                  border: '1px solid var(--os-border)',
                  borderRadius: 10,
                }}
              >
                <div>
                  <strong>{req.tableNumber}</strong> — {req.label}{' '}
                  <span style={{ color: 'var(--os-muted)', fontSize: 12 }}>({req.createdAt})</span>
                </div>
                {req.status !== 'completed' ? (
                  <button
                    type="button"
                    className="os-btn os-btn-sm os-btn-primary"
                    onClick={() => onAcknowledgeRequest(req.id)}
                  >
                    Mark Handled
                  </button>
                ) : (
                  <span className="os-badge green">{getServiceRequestStatusLabel(req.status)}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const StaffView: FC<{
  restaurantSlug: string;
  staff: StaffMember[];
  invitations?: StaffInvitation[];
  onOpenAddStaff: () => void;
  onToggleShift: (id: string) => void;
  onRemoveStaff?: (id: string) => void;
  onRevokeInvitation?: (id: string) => void;
}> = ({
  restaurantSlug,
  staff,
  invitations = [],
  onOpenAddStaff,
  onToggleShift,
  onRemoveStaff,
  onRevokeInvitation,
}) => (
  <div>
    <div className="os-page-head">
      <div>
        <h1 className="os-page-title">Staff Directory & Shifts</h1>
        <p className="os-page-sub">Manage team rosters, roles, invitations, and duty status</p>
      </div>
      <div className="os-head-actions">
        <Link to={buildRestaurantRoute(restaurantSlug, 'staff')} className="os-btn" style={{ textDecoration: 'none' }}>
          Full Staff Operations
          <ExternalLink size={14} />
        </Link>
        <button type="button" className="os-btn os-btn-primary" onClick={onOpenAddStaff}>
          <UserPlus size={15} />
          Invite Team Member
        </button>
      </div>
    </div>

    <div className="os-card" style={{ marginBottom: 16 }}>
      {staff.length === 0 ? (
        <div className="os-empty-state">No staff members added to this restaurant yet.</div>
      ) : (
      <div className="os-table-wrap">
        <table className="os-table">
          <thead>
            <tr>
              <th>Employee</th>
              <th>Role</th>
              <th>Zone</th>
              <th>Shift</th>
              <th>Attendance</th>
              <th>Duty Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {staff.map((m) => (
              <tr key={m.id}>
                <td>
                  <strong>{m.name}</strong>
                  <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>
                    {m.employeeId} · {m.phone || m.email}
                  </div>
                </td>
                <td>{m.role}</td>
                <td>{m.zone}</td>
                <td>{m.shift}</td>
                <td>{m.attendancePct}%</td>
                <td>
                  <span
                    className={`os-badge ${
                      m.status === 'On Duty'
                        ? 'green'
                        : m.status === 'Break'
                        ? 'amber'
                        : 'neutral'
                    }`}
                  >
                    {m.status}
                  </span>
                </td>
                <td>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="os-btn os-btn-sm"
                      onClick={() => onToggleShift(m.id)}
                    >
                      Cycle Shift
                    </button>
                    {onRemoveStaff && m.role !== 'Owner' && (
                      <button
                        type="button"
                        className="os-btn os-btn-sm os-btn-danger"
                        onClick={() => onRemoveStaff(m.id)}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </div>

    {invitations.length > 0 && (
      <div className="os-card">
        <h2 className="os-card-title" style={{ marginBottom: 10 }}>
          Staff Invitations ({invitations.length})
        </h2>
        <div className="os-table-wrap">
          <table className="os-table">
            <thead>
              <tr>
                <th>Invitee</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {invitations.map((inv) => (
                <tr key={inv.id}>
                  <td><strong>{inv.name}</strong></td>
                  <td>{inv.email}</td>
                  <td>{inv.role}</td>
                  <td>
                    <span
                      className={`os-badge ${
                        inv.status === 'Accepted'
                          ? 'green'
                          : inv.status === 'Revoked'
                            ? 'red'
                            : 'amber'
                      }`}
                    >
                      {inv.status}
                    </span>
                  </td>
                  <td>
                    {inv.status === 'Pending' && onRevokeInvitation && (
                      <button
                        type="button"
                        className="os-btn os-btn-sm"
                        onClick={() => onRevokeInvitation(inv.id)}
                      >
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    )}
  </div>
);
