import { useState } from 'react';
import type { FC } from 'react';
import {
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { buildTableQrPath } from '../../services/qrService';
import { storageService } from '../../services/storageService';
import {
  buildQrMatrix,
  buildQrSvgMarkup,
  downloadQrPng,
  downloadSvgFile,
  formatINR,
} from '../../utils/scanzaFormatters';
import type {
  CustomerRecord,
  DiningTable,
  MenuCategory,
  MenuItem,
  RestaurantProfile,
  ReviewRecord,
} from '../../types/scanza';

export const MenuManagementView: FC<{
  activeRestaurant: RestaurantProfile;
  defaultTableQrToken?: string;
  categories: MenuCategory[];
  menuItems: MenuItem[];
  onToggleAvailability: (id: string) => void;
  onDuplicateItem: (id: string) => void;
  onDeleteItem: (id: string) => void;
  onUpdateMenuItem: (id: string, patch: Partial<MenuItem>) => void;
  onUpdateCategory: (id: string, patch: Partial<MenuCategory>) => void;
  onDeleteCategory: (id: string) => void;
  onOpenAddCategory: () => void;
  onOpenAddMenuItem: () => void;
}> = ({
  activeRestaurant,
  defaultTableQrToken,
  categories,
  menuItems,
  onToggleAvailability,
  onDuplicateItem,
  onDeleteItem,
  onUpdateMenuItem,
  onUpdateCategory,
  onDeleteCategory,
  onOpenAddCategory,
  onOpenAddMenuItem,
}) => {
  const [catFilter, setCatFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [editPrice, setEditPrice] = useState('');
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPrep, setEditPrep] = useState('15');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editDietary, setEditDietary] = useState<'veg' | 'non-veg' | 'egg'>('veg');
  const [editSchedEnabled, setEditSchedEnabled] = useState(false);
  const [editSchedStart, setEditSchedStart] = useState('11:00');
  const [editSchedEnd, setEditSchedEnd] = useState('23:00');
  const [editImageUrl, setEditImageUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [showCategoriesPanel, setShowCategoriesPanel] = useState(false);

  const openEditor = (item: MenuItem) => {
    setEditingItem(item);
    setEditName(item.name);
    setEditPrice(String(item.price));
    setEditDesc(item.description);
    setEditPrep(String(item.prepTimeMins));
    setEditCategoryId(item.categoryId);
    setEditDietary(item.dietary);
    setEditImageUrl(item.image || '');
    setPhotoError(null);
    setEditSchedEnabled(Boolean(item.availabilitySchedule?.enabled));
    setEditSchedStart(item.availabilitySchedule?.startTime || '11:00');
    setEditSchedEnd(item.availabilitySchedule?.endTime || '23:00');
  };

  const filtered = menuItems.filter((item) => {
    const matchCat = catFilter === 'all' || item.categoryId === catFilter;
    const q = query.trim().toLowerCase();
    const matchQuery =
      !q ||
      item.name.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q);
    return matchCat && matchQuery;
  });

  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">Menu Management</h1>
          <p className="os-page-sub">
            Changes made here update the live QR Customer Menu for {activeRestaurant.name} immediately
          </p>
        </div>
        <div className="os-head-actions">
          <Link
            to={buildTableQrPath(
              activeRestaurant.slug,
              activeRestaurant.defaultTableNumber,
              defaultTableQrToken
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="os-btn"
            style={{ textDecoration: 'none' }}
          >
            <ExternalLink size={15} />
            Preview QR Menu
          </Link>
          <button type="button" className="os-btn" onClick={() => setShowCategoriesPanel((p) => !p)}>
            {showCategoriesPanel ? 'Hide Categories' : `Manage Categories (${categories.length})`}
          </button>
          <button type="button" className="os-btn" onClick={onOpenAddCategory}>
            <Plus size={15} />
            Category
          </button>
          <button type="button" className="os-btn os-btn-primary" onClick={onOpenAddMenuItem}>
            <Plus size={15} />
            Add Dish
          </button>
        </div>
      </div>

      {showCategoriesPanel && (
        <div className="os-card" style={{ marginBottom: 14 }}>
          <h2 className="os-card-title" style={{ marginBottom: 10 }}>
            Menu Categories ({categories.length})
          </h2>
          {categories.length === 0 ? (
            <div className="os-empty-state">No categories created yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    flexWrap: 'wrap',
                    padding: '10px 12px',
                    border: '1px solid var(--os-border)',
                    borderRadius: 10,
                  }}
                >
                  <div>
                    <strong>{cat.name}</strong>
                    <div style={{ fontSize: 12, color: 'var(--os-muted)' }}>{cat.description}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="os-btn os-btn-sm"
                      onClick={() => onUpdateCategory(cat.id, { visible: !cat.visible })}
                    >
                      {cat.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                      {cat.visible ? 'Visible' : 'Hidden'}
                    </button>
                    <button
                      type="button"
                      className="os-btn os-btn-sm os-btn-danger"
                      onClick={() => onDeleteCategory(cat.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {editingItem && (
        <div className="os-card" style={{ marginBottom: 14, borderColor: 'var(--os-teal, #234E4B)' }}>
          <h2 className="os-card-title" style={{ marginBottom: 10 }}>
            Edit Dish: {editingItem.name}
          </h2>
          <div className="os-form-grid">
            <div className="os-field">
              <label>Dish Name</label>
              <input className="os-input" value={editName} onChange={(e) => setEditName(e.target.value)} />
            </div>
            <div className="os-field">
              <label>Price (INR)</label>
              <input
                type="number"
                className="os-input"
                value={editPrice}
                onChange={(e) => setEditPrice(e.target.value)}
              />
            </div>
            <div className="os-field">
              <label>Prep Time (Mins)</label>
              <input
                type="number"
                className="os-input"
                value={editPrep}
                onChange={(e) => setEditPrep(e.target.value)}
              />
            </div>
            <div className="os-field">
              <label>Category</label>
              <select
                className="os-select"
                value={editCategoryId}
                onChange={(e) => setEditCategoryId(e.target.value)}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="os-field">
              <label>Dietary Type</label>
              <select
                className="os-select"
                value={editDietary}
                onChange={(e) =>
                  setEditDietary(e.target.value as 'veg' | 'non-veg' | 'egg')
                }
              >
                <option value="veg">Veg</option>
                <option value="non-veg">Non-Veg</option>
                <option value="egg">Egg</option>
              </select>
            </div>
            <div className="os-field">
              <label>Description</label>
              <input className="os-input" value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
            </div>
            <div className="os-field" style={{ gridColumn: '1 / -1' }}>
              <label>Dish Photo (URL or Upload to Supabase Storage)</label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  className="os-input"
                  style={{ flex: 1, minWidth: 200 }}
                  value={editImageUrl}
                  onChange={(e) => setEditImageUrl(e.target.value)}
                  placeholder="https://..."
                />
                <label className="os-btn os-btn-sm" style={{ cursor: 'pointer' }}>
                  {uploadingPhoto ? 'Uploading...' : 'Upload Photo'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/svg+xml"
                    style={{ display: 'none' }}
                    disabled={uploadingPhoto}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setUploadingPhoto(true);
                      setPhotoError(null);
                      const res = await storageService.uploadRestaurantMedia({
                        restaurantId: activeRestaurant.id,
                        folder: 'menu',
                        file,
                      });
                      setUploadingPhoto(false);
                      if (!res.ok) {
                        setPhotoError(res.error);
                      } else {
                        setEditImageUrl(res.data.publicUrl);
                      }
                    }}
                  />
                </label>
              </div>
              {photoError && (
                <div style={{ fontSize: 12, color: 'var(--os-red)', marginTop: 4 }}>{photoError}</div>
              )}
            </div>
            <div className="os-field">
              <label>Availability Schedule</label>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
                  <input
                    type="checkbox"
                    checked={editSchedEnabled}
                    onChange={(e) => setEditSchedEnabled(e.target.checked)}
                  />
                  Timed Window
                </label>
                {editSchedEnabled && (
                  <>
                    <input
                      type="time"
                      className="os-input"
                      style={{ width: 'auto' }}
                      value={editSchedStart}
                      onChange={(e) => setEditSchedStart(e.target.value)}
                    />
                    <span>to</span>
                    <input
                      type="time"
                      className="os-input"
                      style={{ width: 'auto' }}
                      value={editSchedEnd}
                      onChange={(e) => setEditSchedEnd(e.target.value)}
                    />
                  </>
                )}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button
              type="button"
              className="os-btn os-btn-primary"
              onClick={() => {
                onUpdateMenuItem(editingItem.id, {
                  name: editName.trim() || editingItem.name,
                  price: Math.max(1, Number(editPrice) || editingItem.price),
                  prepTimeMins: Math.max(1, Number(editPrep) || editingItem.prepTimeMins),
                  description: editDesc.trim(),
                  categoryId: editCategoryId || editingItem.categoryId,
                  dietary: editDietary,
                  image: editImageUrl.trim() || editingItem.image,
                  availabilitySchedule: {
                    enabled: editSchedEnabled,
                    days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
                    startTime: editSchedStart,
                    endTime: editSchedEnd,
                  },
                });
                setEditingItem(null);
              }}
            >
              Save Changes
            </button>
            <button type="button" className="os-btn" onClick={() => setEditingItem(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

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
              placeholder="Search dishes..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="os-seg">
            <button
              type="button"
              className={`os-seg-btn ${catFilter === 'all' ? 'active' : ''}`}
              onClick={() => setCatFilter('all')}
            >
              All ({menuItems.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`os-seg-btn ${catFilter === cat.id ? 'active' : ''}`}
                onClick={() => setCatFilter(cat.id)}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="os-empty-state">
            No dishes found. Add your first category and dish to publish on your QR menu.
          </div>
        ) : (
        <div className="os-table-wrap">
          <table className="os-table">
            <thead>
              <tr>
                <th>Dish</th>
                <th>Category</th>
                <th>Price</th>
                <th>Prep</th>
                <th>Available on QR</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => {
                const catName =
                  categories.find((c) => c.id === item.categoryId)?.name ?? 'General';
                return (
                  <tr key={item.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span
                          className={`os-veg-dot ${
                            item.dietary === 'non-veg' ? 'non-veg' : ''
                          }`}
                        />
                        <div>
                          <div style={{ fontWeight: 600 }}>{item.name}</div>
                          <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>
                            {item.bestseller ? 'Bestseller · ' : ''}
                            {item.ordersThisWeek} orders/wk
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>{catName}</td>
                    <td>
                      <strong>{formatINR(item.price)}</strong>
                    </td>
                    <td>{item.prepTimeMins}m</td>
                    <td>
                      <button
                        type="button"
                        className={`os-switch ${item.available ? 'on' : ''}`}
                        aria-label={`Toggle availability for ${item.name}`}
                        onClick={() => onToggleAvailability(item.id)}
                      />
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="os-btn os-btn-sm"
                          onClick={() => openEditor(item)}
                          title="Edit dish"
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          className="os-btn os-btn-sm"
                          onClick={() => onDuplicateItem(item.id)}
                          title="Duplicate item"
                        >
                          <Copy size={13} />
                        </button>
                        <button
                          type="button"
                          className="os-btn os-btn-sm os-btn-danger"
                          onClick={() => onDeleteItem(item.id)}
                          title="Delete item"
                        >
                          <Trash2 size={13} />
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
};

export const QrManagementView: FC<{
  activeRestaurant: RestaurantProfile;
  tables: DiningTable[];
  onToggleTableQr: (tableId: string) => void;
  onRegenerateTableQr: (tableId: string) => void;
  onToggleAllQrs: () => void;
  onNotify: (msg: string) => void;
}> = ({ activeRestaurant, tables, onToggleTableQr, onRegenerateTableQr, onToggleAllQrs, onNotify }) => {
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://scanza.app';

  const getRelativeUrl = (tableNumber: string, qrToken?: string) =>
    buildTableQrPath(activeRestaurant.slug, tableNumber, qrToken);

  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">QR Management</h1>
          <p className="os-page-sub">
            Generate printable table QR codes and open validated table-specific menus directly
          </p>
        </div>
        <div className="os-head-actions">
          <button type="button" className="os-btn" onClick={() => window.print()}>
            <Printer size={15} />
            Print Cards
          </button>
          <button type="button" className="os-btn" onClick={onToggleAllQrs}>
            <QrCode size={15} />
            Toggle All QRs
          </button>
        </div>
      </div>

      {tables.length === 0 ? (
        <div className="os-card">
          <div className="os-empty-state">
            No tables created yet. Add dining tables under Tables &amp; Floor Plan to generate QR
            codes.
          </div>
        </div>
      ) : (
      <div className="os-grid-3">
        {tables.map((t) => {
          const relUrl = getRelativeUrl(t.number, t.qrToken);
          const fullUrl = `${origin}${relUrl}`;
          const matrix = buildQrMatrix(fullUrl);
          const svgMarkup = buildQrSvgMarkup(fullUrl, activeRestaurant.name, t.number);

          return (
            <div key={t.id} className="os-card">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 10,
                }}
              >
                <div>
                  <strong>{t.number}</strong>
                  <div style={{ fontSize: 12, color: 'var(--os-text-soft)' }}>
                    {t.zone} · {t.seats} seats {t.isActive === false ? '· Table Inactive' : ''}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={t.isActive === false}
                  className={`os-switch ${t.qrActive && t.isActive !== false ? 'on' : ''}`}
                  aria-label={`Toggle QR for ${t.number}`}
                  onClick={() => onToggleTableQr(t.id)}
                />
              </div>

              <div className="os-qr-preview">
                <svg width="112" height="112" viewBox={`0 0 ${matrix.length} ${matrix.length}`}>
                  <rect width="100%" height="100%" fill="#FAF7F5" />
                  {matrix.map((row, r) =>
                    row.map((filled, c) =>
                      filled ? (
                        <rect key={`${r}-${c}`} x={c} y={r} width="1" height="1" fill="#234E4B" />
                      ) : null
                    )
                  )}
                </svg>
              </div>

              <div
                style={{
                  fontSize: 11,
                  color: 'var(--os-muted)',
                  marginTop: 8,
                  wordBreak: 'break-all',
                }}
              >
                {relUrl}
              </div>

              <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
                <Link
                  to={relUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="os-btn os-btn-sm os-btn-primary"
                  style={{ textDecoration: 'none', flex: 1 }}
                >
                  <ExternalLink size={12} />
                  Open Menu
                </Link>
                <button
                  type="button"
                  className="os-btn os-btn-sm"
                  disabled={t.isActive === false}
                  onClick={() => {
                    onRegenerateTableQr(t.id);
                    onNotify(`Regenerated QR status for ${t.number}`);
                  }}
                  title="Regenerate QR"
                >
                  <RefreshCw size={12} />
                </button>
                <button
                  type="button"
                  className="os-btn os-btn-sm"
                  onClick={() => {
                    navigator.clipboard?.writeText(fullUrl);
                    onNotify(`Copied QR link for ${t.number}`);
                  }}
                >
                  <Copy size={12} />
                </button>
                <button
                  type="button"
                  className="os-btn os-btn-sm"
                  onClick={() => {
                    downloadSvgFile(`${activeRestaurant.slug}-${t.number}.svg`, svgMarkup);
                    onNotify(`Downloaded SVG for ${t.number}`);
                  }}
                  title="Download SVG"
                >
                  <Download size={12} /> SVG
                </button>
                <button
                  type="button"
                  className="os-btn os-btn-sm"
                  onClick={() => {
                    downloadQrPng(`${activeRestaurant.slug}-${t.number}.png`, svgMarkup);
                    onNotify(`Downloaded PNG for ${t.number}`);
                  }}
                  title="Download PNG"
                >
                  PNG
                </button>
              </div>
            </div>
          );
        })}
      </div>
      )}
    </div>
  );
};

export const CustomersView: FC<{
  customers: CustomerRecord[];
  onOpenAddCustomer: () => void;
  onAwardPoints: (id: string, pts: number) => void;
}> = ({ customers, onOpenAddCustomer, onAwardPoints }) => (
  <div>
    <div className="os-page-head">
      <div>
        <h1 className="os-page-title">Customers CRM</h1>
        <p className="os-page-sub">Guest lifetime spend, visit cadence, and loyalty balances</p>
      </div>
      <button type="button" className="os-btn os-btn-primary" onClick={onOpenAddCustomer}>
        <Plus size={15} />
        Add Customer
      </button>
    </div>

    <div className="os-card">
      {customers.length === 0 ? (
        <div className="os-empty-state">No customers recorded for this restaurant yet.</div>
      ) : (
      <div className="os-table-wrap">
        <table className="os-table">
          <thead>
            <tr>
              <th>Guest</th>
              <th>Tier</th>
              <th>Orders</th>
              <th>Total Spent</th>
              <th>Loyalty Points</th>
              <th>Last Visit</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {customers.map((c) => (
              <tr key={c.id}>
                <td>
                  <strong>{c.name}</strong>
                  <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>
                    {c.phone} · {c.email}
                  </div>
                </td>
                <td>
                  <span className="os-badge lime">{c.tier}</span>
                </td>
                <td>{c.totalOrders}</td>
                <td>
                  <strong>{formatINR(c.totalSpent)}</strong>
                </td>
                <td>{c.loyaltyPoints} pts</td>
                <td>{c.lastVisit}</td>
                <td>
                  <button
                    type="button"
                    className="os-btn os-btn-sm"
                    onClick={() => onAwardPoints(c.id, 100)}
                  >
                    +100 pts
                  </button>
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

export const ReviewsView: FC<{
  reviews: ReviewRecord[];
  onReply: (id: string, reply: string) => void;
  onToggleResolved: (id: string) => void;
  onToggleFlagged: (id: string) => void;
}> = ({ reviews, onReply, onToggleResolved, onToggleFlagged }) => {
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">Reviews & Feedback</h1>
          <p className="os-page-sub">Post-meal QR guest ratings and manager responses</p>
        </div>
      </div>

      {reviews.length === 0 ? (
        <div className="os-card">
          <div className="os-empty-state">No guest reviews received yet.</div>
        </div>
      ) : (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {reviews.map((rev) => (
          <div key={rev.id} className="os-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <strong>{rev.customerName}</strong> ·{' '}
                <span style={{ color: 'var(--os-muted)', fontSize: 12 }}>
                  {rev.orderNumber} · {rev.date}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="os-badge lime">
                  <Star size={11} /> {rev.overall.toFixed(1)}
                </span>
                <span className={`os-badge ${rev.resolved ? 'green' : 'amber'}`}>
                  {rev.resolved ? 'Resolved' : 'Open'}
                </span>
              </div>
            </div>

            <p style={{ margin: '10px 0', color: 'var(--os-text)' }}>{rev.comment}</p>

            {rev.reply && (
              <div
                style={{
                  background: 'var(--os-bg)',
                  border: '1px solid var(--os-border)',
                  borderRadius: 10,
                  padding: '8px 12px',
                  fontSize: 13,
                  marginBottom: 10,
                }}
              >
                <strong>Manager Reply:</strong> {rev.reply}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                className="os-input"
                style={{ flex: 1, minWidth: 220 }}
                placeholder="Write a manager reply..."
                value={drafts[rev.id] ?? ''}
                onChange={(e) => setDrafts((p) => ({ ...p, [rev.id]: e.target.value }))}
              />
              <button
                type="button"
                className="os-btn os-btn-primary"
                onClick={() => {
                  const text = (drafts[rev.id] ?? '').trim();
                  if (!text) return;
                  onReply(rev.id, text);
                  setDrafts((p) => ({ ...p, [rev.id]: '' }));
                }}
              >
                Send Reply
              </button>
              <button type="button" className="os-btn" onClick={() => onToggleResolved(rev.id)}>
                {rev.resolved ? 'Reopen' : 'Mark Resolved'}
              </button>
              <button type="button" className="os-btn" onClick={() => onToggleFlagged(rev.id)}>
                {rev.flagged ? 'Unflag' : 'Flag'}
              </button>
            </div>
          </div>
        ))}
      </div>
      )}
    </div>
  );
};
