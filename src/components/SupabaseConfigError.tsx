import { AlertTriangle } from 'lucide-react';
import { supabaseConfigState } from '../lib/supabase';

export function SupabaseConfigError() {
  if (supabaseConfigState.isConfigured) return null;

  return (
    <div
      role="alert"
      style={{
        position: 'fixed',
        bottom: 16,
        right: 16,
        zIndex: 9999,
        maxWidth: 440,
        background: 'var(--color-surface-elevated)',
        border: '1px solid var(--color-danger-border)',
        borderRadius: 14,
        padding: 16,
        boxShadow: 'var(--shadow-lg)',
        fontFamily: 'var(--font-sans)',
        color: 'var(--color-text-primary)',
      }}
    >
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <AlertTriangle size={18} color="var(--color-danger)" style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong style={{ display: 'block', fontSize: 13.5, marginBottom: 4 }}>
            Supabase Configuration Required
          </strong>
          <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: 'var(--color-text-secondary)' }}>
            {supabaseConfigState.error}
          </p>
        </div>
      </div>
    </div>
  );
}
