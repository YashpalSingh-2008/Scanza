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
        background: 'var(--color-surface, #FAF7F5)',
        border: '1px solid var(--color-coral-border, rgba(236, 103, 69, 0.52))',
        borderRadius: 14,
        padding: 16,
        boxShadow: '0 14px 32px rgba(35, 78, 75, 0.14)',
        fontFamily: 'var(--scz-font, sans-serif)',
        color: 'var(--color-text-primary, #234E4B)',
      }}
    >
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <AlertTriangle size={18} color="var(--color-coral-deep, #9E3419)" style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong style={{ display: 'block', fontSize: 13.5, marginBottom: 4 }}>
            Supabase Configuration Required
          </strong>
          <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: 'var(--color-text-secondary, #355D5A)' }}>
            {supabaseConfigState.error}
          </p>
        </div>
      </div>
    </div>
  );
}
