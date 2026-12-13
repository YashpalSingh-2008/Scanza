import { useState } from 'react';
import type { FC } from 'react';
import { ExternalLink, RefreshCw, RotateCcw, Shield, User } from 'lucide-react';
import { Link } from 'react-router-dom';
import { IS_LOCAL_DEV_PRESETS_ENABLED } from '../../lib/supabase';
import { buildRestaurantRoute } from '../../services/permissions';
import { buildTableQrPath } from '../../services/qrService';
import { storageService } from '../../services/storageService';
import type {
  ActivityLogRecord,
  CurrencyCode,
  IntegrationRecord,
  NotificationPreferences,
  RestaurantProfile,
} from '../../types/scanza';

export const IntegrationsView: FC<{
  integrations: IntegrationRecord[];
  onToggleIntegration: (id: string) => void;
}> = ({ integrations, onToggleIntegration }) => (
  <div>
    <div className="os-page-head">
      <div>
        <h1 className="os-page-title">Integrations</h1>
        <p className="os-page-sub">
          Connect payment gateways, delivery aggregators, and accounting ledgers
        </p>
      </div>
    </div>

    {integrations.length === 0 ? (
      <div className="os-card">
        <div className="os-empty-state">
          No integrations configured for this outlet yet. Backend webhook configuration is
          required to connect third-party providers.
        </div>
      </div>
    ) : (
      <div className="os-grid-3">
        {integrations.map((intg) => (
          <div key={intg.id} className="os-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <strong>{intg.name}</strong>
                <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>{intg.category}</div>
              </div>
              <button
                type="button"
                className={`os-switch ${intg.connected ? 'on' : ''}`}
                aria-label={`Toggle ${intg.name}`}
                onClick={() => onToggleIntegration(intg.id)}
              />
            </div>
            <p style={{ fontSize: 13, color: 'var(--os-text-soft)', margin: '10px 0' }}>
              {intg.description}
            </p>
            <div style={{ fontSize: 11, color: 'var(--os-muted)' }}>
              Status: {intg.connected ? 'Connected' : 'Disconnected'} · Sync:{' '}
              {intg.lastSync}
            </div>
          </div>
        ))}
      </div>
    )}
  </div>
);

export const ActivityLogsView: FC<{
  logs: ActivityLogRecord[];
}> = ({ logs }) => (
  <div>
    <div className="os-page-head">
      <div>
        <h1 className="os-page-title">Activity Logs</h1>
        <p className="os-page-sub">
          Audit trail of Customer QR orders, Kitchen Display updates, Waiter tasks, and staff edits
        </p>
      </div>
    </div>

    <div className="os-card">
      {logs.length === 0 ? (
        <div className="os-empty-state">No operational activity recorded for this outlet yet.</div>
      ) : (
        <div className="os-table-wrap">
          <table className="os-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Actor</th>
                <th>Module</th>
                <th>Action</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id}>
                  <td>{log.timestamp}</td>
                  <td>
                    <strong>{log.user}</strong>
                  </td>
                  <td>
                    <span className="os-badge neutral">{log.module}</span>
                  </td>
                  <td>{log.action}</td>
                  <td>{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  </div>
);

export const SettingsView: FC<{
  activeRestaurant: RestaurantProfile;
  defaultTableQrToken?: string;
  isLiveSession?: boolean;
  onUpdateRestaurant: (id: string, patch: Partial<RestaurantProfile>) => void;
  onResetWorkspace: () => void;
}> = ({
  activeRestaurant,
  defaultTableQrToken,
  isLiveSession = false,
  onUpdateRestaurant,
  onResetWorkspace,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [uploadingField, setUploadingField] = useState<'logo' | 'cover' | null>(null);
  const prefs: NotificationPreferences = activeRestaurant.notificationPreferences || {
    newOrders: true,
    readyOrders: true,
    serviceCalls: true,
    billRequests: true,
    lowStock: true,
  };

  const togglePref = (key: keyof NotificationPreferences) => {
    onUpdateRestaurant(activeRestaurant.id, {
      notificationPreferences: {
        ...prefs,
        [key]: !prefs[key],
      },
    });
  };

  return (
    <div>
      <div className="os-page-head">
        <div>
          <h1 className="os-page-title">Restaurant Settings</h1>
          <p className="os-page-sub">
            Manage restaurant profile, operating hours, currency, tax, table rules, and alert
            preferences
          </p>
        </div>
        <div className="os-head-actions">
          <Link
            to={buildRestaurantRoute(activeRestaurant.slug, 'account')}
            className="os-btn"
            style={{ textDecoration: 'none' }}
          >
            <User size={14} />
            Account &amp; Password
          </Link>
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
            Open Customer Menu
            <ExternalLink size={14} />
          </Link>
          {IS_LOCAL_DEV_PRESETS_ENABLED && !isLiveSession && (
            confirmReset ? (
              <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                <button
                  type="button"
                  className="os-btn os-btn-danger"
                  onClick={() => {
                    setConfirmReset(false);
                    onResetWorkspace();
                  }}
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  className="os-btn"
                  onClick={() => setConfirmReset(false)}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="os-btn os-btn-danger"
                onClick={() => setConfirmReset(true)}
              >
                <RotateCcw size={14} />
                Reset Demo Seed
              </button>
            )
          )}
        </div>
      </div>

      <div className="os-grid-2" style={{ marginBottom: 16 }}>
        <div className="os-card">
          <h2 className="os-card-title" style={{ marginBottom: 12 }}>
            Restaurant Profile &amp; Contact
          </h2>
          <div className="os-form-grid">
            <div className="os-field">
              <label>Outlet Name</label>
              <input
                className="os-input"
                value={activeRestaurant.name}
                onChange={(e) => onUpdateRestaurant(activeRestaurant.id, { name: e.target.value })}
              />
            </div>
            <div className="os-field">
              <label>Cuisine Type</label>
              <input
                className="os-input"
                value={activeRestaurant.cuisine}
                onChange={(e) =>
                  onUpdateRestaurant(activeRestaurant.id, { cuisine: e.target.value })
                }
              />
            </div>
            <div className="os-field">
              <label>Manager / Owner Name</label>
              <input
                className="os-input"
                value={activeRestaurant.managerName}
                onChange={(e) =>
                  onUpdateRestaurant(activeRestaurant.id, { managerName: e.target.value })
                }
              />
            </div>
            <div className="os-field">
              <label>Contact Phone</label>
              <input
                className="os-input"
                value={activeRestaurant.phone}
                onChange={(e) => onUpdateRestaurant(activeRestaurant.id, { phone: e.target.value })}
              />
            </div>
            <div className="os-field">
              <label>Contact Email</label>
              <input
                className="os-input"
                value={activeRestaurant.email}
                onChange={(e) => onUpdateRestaurant(activeRestaurant.id, { email: e.target.value })}
              />
            </div>
            <div className="os-field">
              <label>GSTIN / Tax ID</label>
              <input
                className="os-input"
                value={activeRestaurant.gstin}
                onChange={(e) => onUpdateRestaurant(activeRestaurant.id, { gstin: e.target.value })}
              />
            </div>
            <div className="os-field" style={{ gridColumn: '1 / -1' }}>
              <label>Street Address</label>
              <input
                className="os-input"
                value={activeRestaurant.address}
                onChange={(e) =>
                  onUpdateRestaurant(activeRestaurant.id, { address: e.target.value })
                }
              />
            </div>
            <div className="os-field">
              <label>Restaurant Logo (Storage)</label>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <label className="os-btn os-btn-sm" style={{ cursor: 'pointer' }}>
                  {uploadingField === 'logo' ? 'Uploading...' : 'Upload Logo'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/svg+xml"
                    style={{ display: 'none' }}
                    disabled={uploadingField !== null}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setUploadingField('logo');
                      setMediaNotice(null);
                      const res = await storageService.uploadRestaurantMedia({
                        restaurantId: activeRestaurant.id,
                        folder: 'logo',
                        file,
                      });
                      setUploadingField(null);
                      if (!res.ok) {
                        setMediaNotice(res.error);
                      } else {
                        onUpdateRestaurant(activeRestaurant.id, { logoUrl: res.data.publicUrl });
                        setMediaNotice('Logo uploaded to Supabase Storage and saved.');
                      }
                    }}
                  />
                </label>
                {activeRestaurant.logoUrl && (
                  <span style={{ fontSize: 11.5, color: 'var(--os-muted)' }}>Logo set</span>
                )}
              </div>
            </div>
            <div className="os-field">
              <label>Cover Banner (Storage)</label>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <label className="os-btn os-btn-sm" style={{ cursor: 'pointer' }}>
                  {uploadingField === 'cover' ? 'Uploading...' : 'Upload Cover'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/svg+xml"
                    style={{ display: 'none' }}
                    disabled={uploadingField !== null}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setUploadingField('cover');
                      setMediaNotice(null);
                      const res = await storageService.uploadRestaurantMedia({
                        restaurantId: activeRestaurant.id,
                        folder: 'cover',
                        file,
                      });
                      setUploadingField(null);
                      if (!res.ok) {
                        setMediaNotice(res.error);
                      } else {
                        onUpdateRestaurant(activeRestaurant.id, { coverImage: res.data.publicUrl });
                        setMediaNotice('Cover photo uploaded to Supabase Storage and saved.');
                      }
                    }}
                  />
                </label>
              </div>
            </div>
            {mediaNotice && (
              <div style={{ gridColumn: '1 / -1', fontSize: 12, color: 'var(--os-teal)' }}>
                {mediaNotice}
              </div>
            )}
          </div>
        </div>

        <div className="os-card">
          <h2 className="os-card-title" style={{ marginBottom: 12 }}>
            Operating Hours, Currency &amp; Tax
          </h2>
          <div className="os-form-grid" style={{ marginBottom: 14 }}>
            <div className="os-field" style={{ gridColumn: '1 / -1' }}>
              <label>Operating Hours</label>
              <input
                className="os-input"
                value={activeRestaurant.openingHours}
                onChange={(e) =>
                  onUpdateRestaurant(activeRestaurant.id, { openingHours: e.target.value })
                }
              />
            </div>
            <div className="os-field">
              <label>Currency</label>
              <select
                className="os-select"
                value={activeRestaurant.currency || 'INR'}
                onChange={(e) =>
                  onUpdateRestaurant(activeRestaurant.id, {
                    currency: e.target.value as CurrencyCode,
                  })
                }
              >
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
              </select>
            </div>
            <div className="os-field">
              <label>Default Table Code</label>
              <input
                className="os-input"
                value={activeRestaurant.defaultTableNumber}
                onChange={(e) =>
                  onUpdateRestaurant(activeRestaurant.id, { defaultTableNumber: e.target.value })
                }
              />
            </div>
            <div className="os-field">
              <label>GST / Tax Rate (%)</label>
              <input
                type="number"
                className="os-input"
                value={activeRestaurant.gstRate}
                onChange={(e) =>
                  onUpdateRestaurant(activeRestaurant.id, { gstRate: Number(e.target.value) || 0 })
                }
              />
            </div>
            <div className="os-field">
              <label>Service Charge (%)</label>
              <input
                type="number"
                className="os-input"
                value={activeRestaurant.serviceChargeRate}
                onChange={(e) =>
                  onUpdateRestaurant(activeRestaurant.id, {
                    serviceChargeRate: Number(e.target.value) || 0,
                  })
                }
              />
            </div>
            <div className="os-field">
              <label>Target Prep Time (mins)</label>
              <input
                type="number"
                className="os-input"
                value={activeRestaurant.avgPrepTargetMins}
                onChange={(e) =>
                  onUpdateRestaurant(activeRestaurant.id, {
                    avgPrepTargetMins: Number(e.target.value) || 12,
                  })
                }
              />
            </div>
          </div>
        </div>
      </div>

      <div className="os-grid-2">
        <div className="os-card">
          <h2 className="os-card-title" style={{ marginBottom: 12 }}>
            Order &amp; Table Preferences
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <strong style={{ fontSize: 13 }}>Auto-Accept Incoming QR Orders</strong>
                <div style={{ fontSize: 12, color: 'var(--os-text-soft)' }}>
                  Automatically mark new QR orders as accepted when sent to KDS.
                </div>
              </div>
              <button
                type="button"
                className={`os-switch ${activeRestaurant.autoAcceptOrders ? 'on' : ''}`}
                aria-label="Toggle auto accept QR orders"
                onClick={() =>
                  onUpdateRestaurant(activeRestaurant.id, {
                    autoAcceptOrders: !activeRestaurant.autoAcceptOrders,
                  })
                }
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <strong style={{ fontSize: 13 }}>Allow Guest Service Requests</strong>
                <div style={{ fontSize: 12, color: 'var(--os-text-soft)' }}>
                  Show Call Waiter, Water, Cutlery, and Bill request buttons on QR menus.
                </div>
              </div>
              <button
                type="button"
                className={`os-switch ${
                  activeRestaurant.allowTableServiceCalls !== false ? 'on' : ''
                }`}
                aria-label="Toggle table service requests"
                onClick={() =>
                  onUpdateRestaurant(activeRestaurant.id, {
                    allowTableServiceCalls: activeRestaurant.allowTableServiceCalls === false,
                  })
                }
              />
            </div>
          </div>
        </div>

        <div className="os-card">
          <h2 className="os-card-title" style={{ marginBottom: 12 }}>
            Notification Preferences
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {(
              [
                { key: 'newOrders', label: 'New QR & POS Order Alerts' },
                { key: 'readyOrders', label: 'Kitchen Order Ready Alerts' },
                { key: 'serviceCalls', label: 'Guest Table Service Pings' },
                { key: 'billRequests', label: 'Bill Settlement Requests' },
                { key: 'lowStock', label: 'Inventory Low-Stock Alerts' },
              ] as { key: keyof NotificationPreferences; label: string }[]
            ).map((item) => (
              <div
                key={item.key}
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              >
                <span style={{ fontSize: 13, fontWeight: 500 }}>{item.label}</span>
                <button
                  type="button"
                  className={`os-switch ${prefs[item.key] ? 'on' : ''}`}
                  aria-label={`Toggle ${item.label}`}
                  onClick={() => togglePref(item.key)}
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div
        className="os-card"
        style={{
          marginTop: 16,
          display: 'flex',
          alignItems: 'flex-start',
          gap: 10,
          background: 'var(--os-bg)',
        }}
      >
        <Shield size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div style={{ fontSize: 12.5, color: 'var(--os-text-soft)', lineHeight: 1.5 }}>
          <div style={{ fontWeight: 700, color: 'var(--os-text)', marginBottom: 2 }}>
            <RefreshCw size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
            {isLiveSession ? 'PostgreSQL & Realtime Sync Active' : 'Local QA Sandbox Sync'}
          </div>
          {isLiveSession
            ? 'All settings, menu edits, orders, waiter tasks, and staff shifts persist to Supabase PostgreSQL and sync live across devices via Realtime with server-side RLS.'
            : 'Local Dev QA preset mode: state synchronizes across tabs in the same browser via localStorage and BroadcastChannel.'}
        </div>
      </div>
    </div>
  );
};
