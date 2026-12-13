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
            background: 'var(--color-coral-tint, #F6E4DE)',
            border: '1px solid var(--color-coral-border, rgba(236, 103, 69, 0.52))',
            color: 'var(--color-coral-deep, #9E3419)',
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
            <span>{backendError}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              onClick={() => void refreshWorkspace()}
              style={{
                height: 30,
                padding: '0 10px',
                borderRadius: 8,
                border: '1px solid var(--color-coral-border)',
                background: 'var(--color-surface, #FAF7F5)',
                color: 'var(--color-coral-deep, #9E3419)',
                fontWeight: 600,
                fontSize: 12,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <RefreshCw size={12} /> Retry Sync
            </button>
            <button
              type="button"
              onClick={clearBackendError}
              aria-label="Dismiss error"
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                border: 'none',
                background: 'transparent',
                color: 'var(--color-coral-deep, #9E3419)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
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
            background: 'var(--color-surface, #FAF7F5)',
            border: '1px solid var(--color-border-strong)',
            color: 'var(--color-teal, #234E4B)',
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
