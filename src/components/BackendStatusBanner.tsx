import { AlertTriangle, RefreshCw, Wifi, X } from 'lucide-react';
import { useScanzaStore } from '../store/scanzaStore';

export function BackendStatusBanner() {
  const { state, backendError, clearBackendError, refreshWorkspace, realtimeStatus, dataLoading } =
    useScanzaStore();

  const isLive = state.authSession.signedIn && !state.authSession.isDemoSession;
  if (!isLive && !backendError) return null;

  return (
    <>
      {backendError && (
        <div
          role="alert"
          style={{
            marginBottom: 14,
            padding: '10px 14px',
            borderRadius: 12,
            background: 'var(--color-danger-soft)',
            border: '1px solid var(--color-danger-border)',
            color: 'var(--color-danger)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
            fontSize: 13,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 220 }}>
            <AlertTriangle size={16} style={{ flexShrink: 0 }} />
            <span style={{ color: 'var(--color-text-primary)' }}>{backendError}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              onClick={() => void refreshWorkspace()}
              className="scz-btn scz-btn--sm"
            >
              <RefreshCw size={12} /> Retry Sync
            </button>
            <button
              type="button"
              onClick={clearBackendError}
              aria-label="Dismiss error"
              className="scz-icon-btn scz-icon-btn--sm"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {isLive && (realtimeStatus === 'reconnecting' || realtimeStatus === 'error' || dataLoading) && (
        <div
          role="status"
          style={{
            marginBottom: 12,
            padding: '8px 12px',
            borderRadius: 10,
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border-strong)',
            color: 'var(--color-secondary)',
            fontSize: 12.5,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <Wifi size={14} />
          <span>
            {dataLoading
              ? 'Syncing live restaurant data from PostgreSQL...'
              : 'Realtime channel reconnecting — authoritative database refresh scheduled.'}
          </span>
        </div>
      )}
    </>
  );
}
