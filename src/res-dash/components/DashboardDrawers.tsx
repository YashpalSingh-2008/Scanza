import { useState } from 'react';
import type { FC } from 'react';
import { Bell, Command, ExternalLink, Search, X } from 'lucide-react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { buildTableQrPath } from '../../services/qrService';
import { formatINR, getTableStatusLabel } from '../../utils/scanzaFormatters';
import type {
  CampaignRecord,
  DiningTable,
  InventoryCategory,
  MenuCategory,
  MenuItem,
  NavSectionId,
  NotificationItem,
  OrderStatus,
  OrderType,
  RestaurantProfile,
  ScanzaOrder,
  StaffMember,
  StaffRole,
  TableStatus,
  TableZone,
} from '../../types/scanza';
import { OrderStatusBadge } from './DashboardCharts';

export type ModalKind =
  | null
  | 'add-order'
  | 'add-menu-item'
  | 'add-category'
  | 'add-table'
  | 'add-staff'
  | 'add-reservation'
  | 'add-customer'
  | 'add-inventory'
  | 'add-supplier'
  | 'add-campaign'
  | 'add-restaurant'
  | 'help';

export const OrderDetailDrawer: FC<{
  order: ScanzaOrder;
  onClose: () => void;
  onUpdateStatus: (orderId: string, status: OrderStatus) => void;
  onSettleBill: (orderId: string) => void;
}> = ({ order, onClose, onUpdateStatus, onSettleBill }) => (
  <motion.div
    className="os-backdrop drawer"
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    onClick={onClose}
  >
    <motion.div
      className="os-drawer"
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ duration: 0.2 }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="os-modal-head">
        <div>
          <h3 style={{ margin: 0, fontSize: 16 }}>
            {order.orderNumber} · {order.tableNumber}
          </h3>
          <div style={{ fontSize: 12, color: 'var(--os-muted)', marginTop: 2 }}>
            {order.customerName} · {order.orderType} · {order.createdAt}
          </div>
        </div>
        <button type="button" className="os-icon-btn" onClick={onClose} aria-label="Close drawer">
          <X size={16} />
        </button>
      </div>

      <div className="os-modal-body">
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
          <OrderStatusBadge status={order.status} />
          <span className={`os-badge ${order.paymentStatus === 'Paid' ? 'green' : 'amber'}`}>
            {order.paymentStatus} · {order.paymentMethod}
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
          {order.items.map((item) => (
            <div
              key={item.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '9px 10px',
                border: '1px solid var(--os-border)',
                borderRadius: 9,
              }}
            >
              <div>
                <div style={{ fontWeight: 600 }}>
                  {item.qty}× {item.name}
                </div>
                {item.customizations.length > 0 && (
                  <div style={{ fontSize: 11, color: 'var(--os-text-soft)' }}>
                    {item.customizations.join(', ')}
                  </div>
                )}
              </div>
              <strong>{formatINR(item.unitPrice * item.qty)}</strong>
            </div>
          ))}
        </div>

        {order.notes && (
          <div
            style={{
              padding: '8px 10px',
              background: 'var(--color-warning-soft)',
              border: '1px solid var(--color-warning-border)',
              color: 'var(--color-warning)',
              borderRadius: 8,
              fontSize: 12,
              marginBottom: 14,
            }}
          >
            Guest Note: {order.notes}
          </div>
        )}

        <div
          style={{
            borderTop: '1px solid var(--os-border)',
            paddingTop: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            fontSize: 13,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Subtotal</span>
            <span>{formatINR(order.subtotal)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>GST ({order.taxPercentage}%)</span>
            <span>{formatINR(order.tax)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Service Charge</span>
            <span>{formatINR(order.serviceCharge)}</span>
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 15,
              fontWeight: 700,
              marginTop: 4,
            }}
          >
            <span>Total</span>
            <span>{formatINR(order.total)}</span>
          </div>
        </div>
      </div>

      <div className="os-modal-foot" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(['accepted', 'preparing', 'ready', 'served', 'completed'] as OrderStatus[]).map((st) => (
            <button
              key={st}
              type="button"
              className={`os-btn os-btn-sm ${order.status === st ? 'os-btn-primary' : ''}`}
              onClick={() => onUpdateStatus(order.id, st)}
            >
              {st[0].toUpperCase() + st.slice(1)}
            </button>
          ))}
        </div>
        {order.paymentStatus !== 'Paid' && (
          <button
            type="button"
            className="os-btn os-btn-sm os-btn-primary"
            onClick={() => onSettleBill(order.id)}
          >
            Mark Paid
          </button>
        )}
      </div>
    </motion.div>
  </motion.div>
);

export const TableDetailDrawer: FC<{
  table: DiningTable;
  activeRestaurant: RestaurantProfile;
  staff: StaffMember[];
  onClose: () => void;
  onUpdateTable: (tableId: string, patch: Partial<DiningTable>) => void;
}> = ({ table, activeRestaurant, staff, onClose, onUpdateTable }) => {
  const waiters = staff.filter((s) => s.role === 'Waiter');
  const menuPath = buildTableQrPath(activeRestaurant.slug, table.number, table.qrToken);

  return (
    <motion.div
      className="os-backdrop drawer"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="os-drawer"
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ duration: 0.2 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="os-modal-head">
          <div>
            <h3 style={{ margin: 0, fontSize: 16 }}>
              Table {table.number} · {table.zone}
            </h3>
            <div style={{ fontSize: 12, color: 'var(--os-muted)' }}>
              {table.seats} seats · {getTableStatusLabel(table.status)}
            </div>
          </div>
          <button type="button" className="os-icon-btn" onClick={onClose} aria-label="Close drawer">
            <X size={16} />
          </button>
        </div>

        <div className="os-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="os-field">
            <label>Table Status</label>
            <select
              className="os-select"
              value={table.status}
              onChange={(e) =>
                onUpdateTable(table.id, { status: e.target.value as TableStatus })
              }
            >
              {(
                [
                  'available',
                  'occupied',
                  'ordering',
                  'preparing',
                  'serving',
                  'bill-requested',
                  'cleaning',
                  'reserved',
                ] as TableStatus[]
              ).map((st) => (
                <option key={st} value={st}>
                  {getTableStatusLabel(st)}
                </option>
              ))}
            </select>
          </div>

          <div className="os-field">
            <label>Assigned Waiter</label>
            <select
              className="os-select"
              value={table.assignedWaiterId}
              onChange={(e) =>
                onUpdateTable(table.id, { assignedWaiterId: e.target.value })
              }
            >
              <option value="">Unassigned</option>
              {waiters.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.zone})
                </option>
              ))}
            </select>
          </div>

          <Link
            to={menuPath}
            target="_blank"
            rel="noopener noreferrer"
            className="os-btn os-btn-primary"
            style={{ textDecoration: 'none' }}
          >
            <ExternalLink size={14} />
            Open QR Menu for {table.number}
          </Link>
        </div>
      </motion.div>
    </motion.div>
  );
};

export const NotificationsDrawer: FC<{
  notifications: NotificationItem[];
  onClose: () => void;
  onMarkAllRead: () => void;
  onSelectNotification: (n: NotificationItem) => void;
}> = ({ notifications, onClose, onMarkAllRead, onSelectNotification }) => (
  <motion.div
    className="os-backdrop drawer"
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    onClick={onClose}
  >
    <motion.div
      className="os-drawer"
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ duration: 0.2 }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="os-modal-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Bell size={16} />
          <h3 style={{ margin: 0, fontSize: 16 }}>Notifications</h3>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="os-btn os-btn-sm" onClick={onMarkAllRead}>
            Mark all read
          </button>
          <button type="button" className="os-icon-btn" onClick={onClose} aria-label="Close drawer">
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="os-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {notifications.length === 0 ? (
          <div className="os-empty-state">No notifications yet.</div>
        ) : (
          notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => onSelectNotification(n)}
              style={{
                textAlign: 'left',
                padding: 12,
                borderRadius: 10,
                border: '1px solid var(--os-border)',
                background: n.read ? 'var(--os-surface)' : 'var(--color-primary-soft)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <strong style={{ fontSize: 13 }}>{n.title}</strong>
                <span style={{ fontSize: 11, color: 'var(--os-muted)' }}>{n.timestamp}</span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--os-text-soft)' }}>{n.message}</div>
            </button>
          ))
        )}
      </div>
    </motion.div>
  </motion.div>
);

export const CommandPaletteModal: FC<{
  navItems: { id: NavSectionId; label: string; group: string }[];
  orders: ScanzaOrder[];
  onClose: () => void;
  onNavigate: (id: NavSectionId) => void;
  onOpenModal: (kind: ModalKind) => void;
  onSelectOrder: (id: string) => void;
}> = ({ navItems, orders, onClose, onNavigate, onOpenModal, onSelectOrder }) => {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  const matchedNav = navItems
    .filter((item) => !q || item.label.toLowerCase().includes(q) || item.group.toLowerCase().includes(q))
    .slice(0, 6);
  const matchedOrders = q
    ? orders
        .filter(
          (o) =>
            o.orderNumber.toLowerCase().includes(q) ||
            o.tableNumber.toLowerCase().includes(q) ||
            o.customerName.toLowerCase().includes(q)
        )
        .slice(0, 4)
    : [];

  return (
    <motion.div
      className="os-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="os-modal"
        initial={{ scale: 0.96, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.96, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="os-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1 }}>
            <Search size={15} />
            <input
              autoFocus
              className="os-input"
              style={{ border: 'none', boxShadow: 'none' }}
              placeholder="Jump to module, order #, or quick action..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <span className="os-kbd">ESC</span>
        </div>

        <div className="os-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--os-muted)', padding: '2px 8px' }}>
            QUICK ACTIONS
          </div>
          {[
            { label: 'Create New Order', run: () => onOpenModal('add-order') },
            { label: 'Add Menu Dish', run: () => onOpenModal('add-menu-item') },
            { label: 'Add Dining Table', run: () => onOpenModal('add-table') },
          ].map((act) => (
            <button
              key={act.label}
              type="button"
              className="os-cmd-item"
              onClick={() => {
                onClose();
                act.run();
              }}
            >
              <Command size={14} />
              <span>{act.label}</span>
            </button>
          ))}

          {matchedOrders.length > 0 && (
            <>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--os-muted)', padding: '6px 8px 2px' }}>
                MATCHING ORDERS
              </div>
              {matchedOrders.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className="os-cmd-item"
                  onClick={() => {
                    onClose();
                    onSelectOrder(o.id);
                  }}
                >
                  <strong>{o.orderNumber}</strong> · {o.tableNumber} · {o.customerName}
                </button>
              ))}
            </>
          )}

          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--os-muted)', padding: '6px 8px 2px' }}>
            SECTIONS
          </div>
          {matchedNav.map((item) => (
            <button
              key={item.id}
              type="button"
              className="os-cmd-item"
              onClick={() => {
                onNavigate(item.id);
                onClose();
              }}
            >
              <span>{item.label}</span>
              <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--os-muted)' }}>
                {item.group}
              </span>
            </button>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
};

export const EntityFormModal: FC<{
  activeModal: Exclude<ModalKind, null>;
  activeRestaurant: RestaurantProfile;
  categories: MenuCategory[];
  menuItems: MenuItem[];
  onClose: () => void;
  onSubmitOrder: (payload: {
    customerName: string;
    tableNumber: string;
    orderType: OrderType;
    menuItemId: string;
    qty: number;
    priority: 'normal' | 'rush';
  }) => void;
  onSubmitMenuItem: (payload: {
    name: string;
    categoryId: string;
    price: number;
    dietary: 'veg' | 'non-veg';
    description: string;
  }) => void;
  onSubmitCategory: (name: string, description: string) => void;
  onSubmitTable: (number: string, zone: TableZone, seats: number) => void;
  onSubmitStaff: (name: string, role: StaffRole, phone: string, zone: TableZone) => void;
  onSubmitReservation: (guestName: string, phone: string, partySize: number, timeSlot: string) => void;
  onSubmitCustomer: (name: string, phone: string, email: string) => void;
  onSubmitInventory: (
    name: string,
    category: InventoryCategory,
    quantity: number,
    unit: string,
    minStock: number,
    unitCost: number
  ) => void;
  onSubmitSupplier: (company: string, name: string, phone: string, email: string) => void;
  onSubmitCampaign: (
    name: string,
    code: string,
    type: CampaignRecord['type'],
    valueLabel: string
  ) => void;
  onSubmitRestaurant: (name: string, location: string, cuisine: string, managerName: string) => void;
}> = ({
  activeModal,
  categories,
  menuItems,
  onClose,
  onSubmitOrder,
  onSubmitMenuItem,
  onSubmitCategory,
  onSubmitTable,
  onSubmitStaff,
  onSubmitReservation,
  onSubmitCustomer,
  onSubmitInventory,
  onSubmitSupplier,
  onSubmitCampaign,
  onSubmitRestaurant,
}) => {
  const [orderForm, setOrderForm] = useState({
    customerName: 'Walk-in Guest',
    tableNumber: 'T-05',
    orderType: 'Dine-In' as OrderType,
    menuItemId: menuItems[0]?.id || '',
    qty: 1,
    priority: 'normal' as 'normal' | 'rush',
  });
  const [menuForm, setMenuForm] = useState({
    name: '',
    categoryId: categories[0]?.id || '',
    price: 340,
    dietary: 'veg' as 'veg' | 'non-veg',
    description: 'Freshly prepared signature dish.',
  });
  const [catForm, setCatForm] = useState({ name: '', description: '' });
  const [tableForm, setTableForm] = useState({
    number: 'T-17',
    zone: 'Main Dining' as TableZone,
    seats: 4,
  });
  const [staffForm, setStaffForm] = useState({
    name: '',
    role: 'Waiter' as StaffRole,
    phone: '+91 98100 00000',
    zone: 'Main Dining' as TableZone,
  });
  const [resForm, setResForm] = useState({
    guestName: '',
    phone: '+91 98200 00000',
    partySize: 4,
    timeSlot: '08:30 PM',
  });
  const [custForm, setCustForm] = useState({ name: '', phone: '', email: '' });
  const [invForm, setInvForm] = useState({
    name: '',
    category: 'Vegetables' as InventoryCategory,
    quantity: 10,
    unit: 'kg',
    minStock: 4,
    unitCost: 120,
  });
  const [supForm, setSupForm] = useState({ company: '', name: '', phone: '', email: '' });
  const [cmpForm, setCmpForm] = useState({
    name: '',
    code: '',
    type: 'Percentage' as CampaignRecord['type'],
    valueLabel: '15% Off',
  });
  const [restForm, setRestForm] = useState({
    name: '',
    location: '',
    cuisine: 'Modern Indian',
    managerName: '',
  });
  const [formError, setFormError] = useState<string | null>(null);

  const handleSave = () => {
    setFormError(null);
    if (activeModal === 'add-order') {
      if (!orderForm.menuItemId) {
        setFormError('Add at least one menu dish before creating an order.');
        return;
      }
      onSubmitOrder(orderForm);
    } else if (activeModal === 'add-menu-item') {
      if (!menuForm.name.trim()) {
        setFormError('Enter a dish name.');
        return;
      }
      if (!Number.isFinite(menuForm.price) || menuForm.price <= 0) {
        setFormError('Dish price must be greater than ₹0.');
        return;
      }
      onSubmitMenuItem(menuForm);
    } else if (activeModal === 'add-category') {
      if (!catForm.name.trim()) {
        setFormError('Enter a category name.');
        return;
      }
      onSubmitCategory(catForm.name.trim(), catForm.description.trim() || 'House specials');
    } else if (activeModal === 'add-table') {
      if (!tableForm.number.trim()) {
        setFormError('Enter a table code (e.g. T-01).');
        return;
      }
      if (!Number.isFinite(tableForm.seats) || tableForm.seats < 1) {
        setFormError('Table seats must be at least 1.');
        return;
      }
      onSubmitTable(tableForm.number.trim(), tableForm.zone, tableForm.seats);
    } else if (activeModal === 'add-staff') {
      if (!staffForm.name.trim()) {
        setFormError('Enter the staff member name.');
        return;
      }
      onSubmitStaff(staffForm.name.trim(), staffForm.role, staffForm.phone, staffForm.zone);
    } else if (activeModal === 'add-reservation') {
      if (!resForm.guestName.trim()) {
        setFormError('Enter the guest name.');
        return;
      }
      onSubmitReservation(
        resForm.guestName.trim(),
        resForm.phone,
        resForm.partySize,
        resForm.timeSlot
      );
    } else if (activeModal === 'add-customer') {
      if (!custForm.name.trim()) {
        setFormError('Enter the customer name.');
        return;
      }
      onSubmitCustomer(custForm.name.trim(), custForm.phone, custForm.email);
    } else if (activeModal === 'add-inventory') {
      if (!invForm.name.trim()) {
        setFormError('Enter an ingredient or SKU name.');
        return;
      }
      onSubmitInventory(
        invForm.name.trim(),
        invForm.category,
        invForm.quantity,
        invForm.unit,
        invForm.minStock,
        invForm.unitCost
      );
    } else if (activeModal === 'add-supplier') {
      if (!supForm.company.trim()) {
        setFormError('Enter the supplier company name.');
        return;
      }
      onSubmitSupplier(supForm.company.trim(), supForm.name.trim(), supForm.phone, supForm.email);
    } else if (activeModal === 'add-campaign') {
      if (!cmpForm.name.trim()) {
        setFormError('Enter a campaign name.');
        return;
      }
      onSubmitCampaign(cmpForm.name.trim(), cmpForm.code.trim(), cmpForm.type, cmpForm.valueLabel);
    } else if (activeModal === 'add-restaurant') {
      if (!restForm.name.trim()) {
        setFormError('Enter an outlet name.');
        return;
      }
      onSubmitRestaurant(
        restForm.name.trim(),
        restForm.location.trim() || 'India',
        restForm.cuisine,
        restForm.managerName.trim() || 'Outlet Manager'
      );
    }
    onClose();
  };

  return (
    <motion.div
      className="os-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="os-modal"
        initial={{ scale: 0.96, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.96, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="os-modal-head">
          <h3 style={{ margin: 0, fontSize: 16 }}>
            {activeModal === 'add-order' && 'Create Manual Order'}
            {activeModal === 'add-menu-item' && 'Add Menu Dish'}
            {activeModal === 'add-category' && 'Create Menu Category'}
            {activeModal === 'add-table' && 'Add Dining Table'}
            {activeModal === 'add-staff' && 'Add Team Member'}
            {activeModal === 'add-reservation' && 'New Reservation'}
            {activeModal === 'add-customer' && 'Add Customer Profile'}
            {activeModal === 'add-inventory' && 'Add Inventory Stock'}
            {activeModal === 'add-supplier' && 'Add Supplier Partner'}
            {activeModal === 'add-campaign' && 'Create Promotional Campaign'}
            {activeModal === 'add-restaurant' && 'Add Restaurant Outlet'}
            {activeModal === 'help' && 'SCANZA Keyboard Shortcuts'}
          </h3>
          <button type="button" className="os-icon-btn" onClick={onClose} aria-label="Close modal">
            <X size={16} />
          </button>
        </div>

        <div className="os-modal-body">
          {formError && (
            <div
              style={{
                padding: '9px 12px',
                borderRadius: 9,
                background: 'var(--color-danger-soft)',
                border: '1px solid var(--color-danger-border)',
                color: 'var(--color-danger)',
                fontSize: 12.5,
                fontWeight: 600,
                marginBottom: 12,
              }}
              role="alert"
            >
              {formError}
            </div>
          )}
          {activeModal === 'help' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Open Command Palette</span>
                <span className="os-kbd">Ctrl / Cmd + K</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Close active drawer or dialog</span>
                <span className="os-kbd">ESC</span>
              </div>
            </div>
          )}

          {activeModal === 'add-order' && (
            <div className="os-form-grid">
              <div className="os-field">
                <label>Guest Name</label>
                <input
                  className="os-input"
                  value={orderForm.customerName}
                  onChange={(e) => setOrderForm((p) => ({ ...p, customerName: e.target.value }))}
                />
              </div>
              <div className="os-field">
                <label>Table</label>
                <input
                  className="os-input"
                  value={orderForm.tableNumber}
                  onChange={(e) => setOrderForm((p) => ({ ...p, tableNumber: e.target.value }))}
                />
              </div>
              <div className="os-field" style={{ gridColumn: '1 / -1' }}>
                <label>Menu Dish</label>
                <select
                  className="os-select"
                  value={orderForm.menuItemId}
                  onChange={(e) => setOrderForm((p) => ({ ...p, menuItemId: e.target.value }))}
                >
                  {menuItems.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({formatINR(m.price)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="os-field">
                <label>Quantity</label>
                <input
                  type="number"
                  min={1}
                  className="os-input"
                  value={orderForm.qty}
                  onChange={(e) =>
                    setOrderForm((p) => ({ ...p, qty: Math.max(1, Number(e.target.value) || 1) }))
                  }
                />
              </div>
              <div className="os-field">
                <label>Order Type</label>
                <select
                  className="os-select"
                  value={orderForm.orderType}
                  onChange={(e) =>
                    setOrderForm((p) => ({ ...p, orderType: e.target.value as OrderType }))
                  }
                >
                  <option value="Dine-In">Dine-In</option>
                  <option value="QR Order">QR Order</option>
                  <option value="Takeaway">Takeaway</option>
                </select>
              </div>
            </div>
          )}

          {activeModal === 'add-menu-item' && (
            <div className="os-form-grid">
              <div className="os-field">
                <label>Dish Name</label>
                <input
                  className="os-input"
                  placeholder="e.g. Paneer Malai Tikka"
                  value={menuForm.name}
                  onChange={(e) => setMenuForm((p) => ({ ...p, name: e.target.value }))}
                />
              </div>
              <div className="os-field">
                <label>Price (₹)</label>
                <input
                  type="number"
                  className="os-input"
                  value={menuForm.price}
                  onChange={(e) => setMenuForm((p) => ({ ...p, price: Number(e.target.value) || 0 }))}
                />
              </div>
              <div className="os-field">
                <label>Category</label>
                <select
                  className="os-select"
                  value={menuForm.categoryId}
                  onChange={(e) => setMenuForm((p) => ({ ...p, categoryId: e.target.value }))}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="os-field">
                <label>Dietary</label>
                <select
                  className="os-select"
                  value={menuForm.dietary}
                  onChange={(e) =>
                    setMenuForm((p) => ({ ...p, dietary: e.target.value as 'veg' | 'non-veg' }))
                  }
                >
                  <option value="veg">Veg</option>
                  <option value="non-veg">Non-Veg</option>
                </select>
              </div>
            </div>
          )}

          {activeModal === 'add-category' && (
            <div className="os-form-grid">
              <div className="os-field" style={{ gridColumn: '1 / -1' }}>
                <label>Category Name</label>
                <input
                  className="os-input"
                  placeholder="e.g. Chef Specials"
                  value={catForm.name}
                  onChange={(e) => setCatForm((p) => ({ ...p, name: e.target.value }))}
                />
              </div>
              <div className="os-field" style={{ gridColumn: '1 / -1' }}>
                <label>Description</label>
                <input
                  className="os-input"
                  value={catForm.description}
                  onChange={(e) => setCatForm((p) => ({ ...p, description: e.target.value }))}
                />
              </div>
            </div>
          )}

          {activeModal === 'add-table' && (
            <div className="os-form-grid">
              <div className="os-field">
                <label>Table Code</label>
                <input
                  className="os-input"
                  value={tableForm.number}
                  onChange={(e) => setTableForm((p) => ({ ...p, number: e.target.value }))}
                />
              </div>
              <div className="os-field">
                <label>Seats</label>
                <input
                  type="number"
                  className="os-input"
                  value={tableForm.seats}
                  onChange={(e) =>
                    setTableForm((p) => ({ ...p, seats: Number(e.target.value) || 2 }))
                  }
                />
              </div>
              <div className="os-field" style={{ gridColumn: '1 / -1' }}>
                <label>Zone</label>
                <select
                  className="os-select"
                  value={tableForm.zone}
                  onChange={(e) =>
                    setTableForm((p) => ({ ...p, zone: e.target.value as TableZone }))
                  }
                >
                  <option value="Main Dining">Main Dining</option>
                  <option value="Outdoor">Outdoor</option>
                  <option value="Private Dining">Private Dining</option>
                  <option value="Bar">Bar</option>
                </select>
              </div>
            </div>
          )}

          {activeModal === 'add-staff' && (
            <div className="os-form-grid">
              <div className="os-field">
                <label>Full Name</label>
                <input
                  className="os-input"
                  placeholder="e.g. Kabir Sharma"
                  value={staffForm.name}
                  onChange={(e) => setStaffForm((p) => ({ ...p, name: e.target.value }))}
                />
              </div>
              <div className="os-field">
                <label>Role</label>
                <select
                  className="os-select"
                  value={staffForm.role}
                  onChange={(e) =>
                    setStaffForm((p) => ({ ...p, role: e.target.value as StaffRole }))
                  }
                >
                  <option value="Waiter">Waiter</option>
                  <option value="Chef">Chef</option>
                  <option value="Kitchen Staff">Kitchen Staff</option>
                  <option value="Manager">Manager</option>
                  <option value="Cashier">Cashier</option>
                  <option value="Receptionist">Receptionist</option>
                </select>
              </div>
              <div className="os-field">
                <label>Phone</label>
                <input
                  className="os-input"
                  value={staffForm.phone}
                  onChange={(e) => setStaffForm((p) => ({ ...p, phone: e.target.value }))}
                />
              </div>
              <div className="os-field">
                <label>Assigned Zone</label>
                <select
                  className="os-select"
                  value={staffForm.zone}
                  onChange={(e) =>
                    setStaffForm((p) => ({ ...p, zone: e.target.value as TableZone }))
                  }
                >
                  <option value="Main Dining">Main Dining</option>
                  <option value="Outdoor">Outdoor</option>
                  <option value="Private Dining">Private Dining</option>
                  <option value="Bar">Bar</option>
                </select>
              </div>
            </div>
          )}

          {activeModal === 'add-reservation' && (
            <div className="os-form-grid">
              <div className="os-field">
                <label>Guest Name</label>
                <input
                  className="os-input"
                  value={resForm.guestName}
                  onChange={(e) => setResForm((p) => ({ ...p, guestName: e.target.value }))}
                />
              </div>
              <div className="os-field">
                <label>Party Size</label>
                <input
                  type="number"
                  className="os-input"
                  value={resForm.partySize}
                  onChange={(e) =>
                    setResForm((p) => ({ ...p, partySize: Number(e.target.value) || 2 }))
                  }
                />
              </div>
              <div className="os-field">
                <label>Time Slot</label>
                <input
                  className="os-input"
                  value={resForm.timeSlot}
                  onChange={(e) => setResForm((p) => ({ ...p, timeSlot: e.target.value }))}
                />
              </div>
              <div className="os-field">
                <label>Phone</label>
                <input
                  className="os-input"
                  value={resForm.phone}
                  onChange={(e) => setResForm((p) => ({ ...p, phone: e.target.value }))}
                />
              </div>
            </div>
          )}

          {activeModal === 'add-customer' && (
            <div className="os-form-grid">
              <div className="os-field">
                <label>Guest Name</label>
                <input
                  className="os-input"
                  value={custForm.name}
                  onChange={(e) => setCustForm((p) => ({ ...p, name: e.target.value }))}
                />
              </div>
              <div className="os-field">
                <label>Phone</label>
                <input
                  className="os-input"
                  value={custForm.phone}
                  onChange={(e) => setCustForm((p) => ({ ...p, phone: e.target.value }))}
                />
              </div>
              <div className="os-field" style={{ gridColumn: '1 / -1' }}>
                <label>Email</label>
                <input
                  className="os-input"
                  value={custForm.email}
                  onChange={(e) => setCustForm((p) => ({ ...p, email: e.target.value }))}
                />
              </div>
            </div>
          )}

          {activeModal === 'add-inventory' && (
            <div className="os-form-grid">
              <div className="os-field">
                <label>Ingredient Name</label>
                <input
                  className="os-input"
                  placeholder="e.g. Fresh Malai Paneer"
                  value={invForm.name}
                  onChange={(e) => setInvForm((p) => ({ ...p, name: e.target.value }))}
                />
              </div>
              <div className="os-field">
                <label>Category</label>
                <select
                  className="os-select"
                  value={invForm.category}
                  onChange={(e) =>
                    setInvForm((p) => ({ ...p, category: e.target.value as InventoryCategory }))
                  }
                >
                  <option value="Vegetables">Vegetables</option>
                  <option value="Dairy">Dairy</option>
                  <option value="Meat">Meat</option>
                  <option value="Grains">Grains</option>
                  <option value="Spices">Spices</option>
                  <option value="Beverages">Beverages</option>
                  <option value="Packaging">Packaging</option>
                </select>
              </div>
              <div className="os-field">
                <label>Quantity</label>
                <input
                  type="number"
                  className="os-input"
                  value={invForm.quantity}
                  onChange={(e) =>
                    setInvForm((p) => ({ ...p, quantity: Number(e.target.value) || 0 }))
                  }
                />
              </div>
              <div className="os-field">
                <label>Unit</label>
                <input
                  className="os-input"
                  value={invForm.unit}
                  onChange={(e) => setInvForm((p) => ({ ...p, unit: e.target.value }))}
                />
              </div>
              <div className="os-field">
                <label>Minimum Par</label>
                <input
                  type="number"
                  className="os-input"
                  value={invForm.minStock}
                  onChange={(e) =>
                    setInvForm((p) => ({ ...p, minStock: Number(e.target.value) || 0 }))
                  }
                />
              </div>
              <div className="os-field">
                <label>Unit Cost (₹)</label>
                <input
                  type="number"
                  className="os-input"
                  value={invForm.unitCost}
                  onChange={(e) =>
                    setInvForm((p) => ({ ...p, unitCost: Number(e.target.value) || 0 }))
                  }
                />
              </div>
            </div>
          )}

          {activeModal === 'add-supplier' && (
            <div className="os-form-grid">
              <div className="os-field">
                <label>Company Name</label>
                <input
                  className="os-input"
                  value={supForm.company}
                  onChange={(e) => setSupForm((p) => ({ ...p, company: e.target.value }))}
                />
              </div>
              <div className="os-field">
                <label>Contact Name</label>
                <input
                  className="os-input"
                  value={supForm.name}
                  onChange={(e) => setSupForm((p) => ({ ...p, name: e.target.value }))}
                />
              </div>
              <div className="os-field">
                <label>Phone</label>
                <input
                  className="os-input"
                  value={supForm.phone}
                  onChange={(e) => setSupForm((p) => ({ ...p, phone: e.target.value }))}
                />
              </div>
              <div className="os-field">
                <label>Email</label>
                <input
                  className="os-input"
                  type="email"
                  value={supForm.email}
                  onChange={(e) => setSupForm((p) => ({ ...p, email: e.target.value }))}
                />
              </div>
            </div>
          )}

          {activeModal === 'add-campaign' && (
            <div className="os-form-grid">
              <div className="os-field">
                <label>Campaign Name</label>
                <input
                  className="os-input"
                  value={cmpForm.name}
                  onChange={(e) => setCmpForm((p) => ({ ...p, name: e.target.value }))}
                />
              </div>
              <div className="os-field">
                <label>Promo Code</label>
                <input
                  className="os-input"
                  value={cmpForm.code}
                  onChange={(e) => setCmpForm((p) => ({ ...p, code: e.target.value }))}
                />
              </div>
              <div className="os-field">
                <label>Offer Type</label>
                <select
                  className="os-select"
                  value={cmpForm.type}
                  onChange={(e) =>
                    setCmpForm((p) => ({ ...p, type: e.target.value as CampaignRecord['type'] }))
                  }
                >
                  <option value="Percentage">Percentage</option>
                  <option value="Fixed Amount">Fixed Amount</option>
                  <option value="Happy Hour">Happy Hour</option>
                  <option value="Category Offer">Category Offer</option>
                </select>
              </div>
              <div className="os-field">
                <label>Discount Summary</label>
                <input
                  className="os-input"
                  value={cmpForm.valueLabel}
                  onChange={(e) => setCmpForm((p) => ({ ...p, valueLabel: e.target.value }))}
                />
              </div>
            </div>
          )}

          {activeModal === 'add-restaurant' && (
            <div className="os-form-grid">
              <div className="os-field">
                <label>Outlet Name</label>
                <input
                  className="os-input"
                  value={restForm.name}
                  onChange={(e) => setRestForm((p) => ({ ...p, name: e.target.value }))}
                />
              </div>
              <div className="os-field">
                <label>Location</label>
                <input
                  className="os-input"
                  value={restForm.location}
                  onChange={(e) => setRestForm((p) => ({ ...p, location: e.target.value }))}
                />
              </div>
              <div className="os-field">
                <label>Cuisine</label>
                <input
                  className="os-input"
                  value={restForm.cuisine}
                  onChange={(e) => setRestForm((p) => ({ ...p, cuisine: e.target.value }))}
                />
              </div>
              <div className="os-field">
                <label>Manager Name</label>
                <input
                  className="os-input"
                  value={restForm.managerName}
                  onChange={(e) => setRestForm((p) => ({ ...p, managerName: e.target.value }))}
                />
              </div>
            </div>
          )}
        </div>

        <div className="os-modal-foot">
          <button type="button" className="os-btn" onClick={onClose}>
            Cancel
          </button>
          {activeModal !== 'help' && (
            <button type="button" className="os-btn os-btn-primary" onClick={handleSave}>
              Save
            </button>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};
