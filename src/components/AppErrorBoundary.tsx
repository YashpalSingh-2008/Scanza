import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';

interface AppErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
  title?: string;
  compact?: boolean;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (import.meta.env.DEV) {
      console.error('[SCANZA ErrorBoundary]', error, info.componentStack);
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  private handleGoHome = () => {
    if (typeof window !== 'undefined') {
      window.location.assign('/');
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.props.fallback !== undefined) {
      return this.props.fallback;
    }

    if (this.props.compact) {
      return (
        <div
          role="alert"
          style={{
            padding: 16,
            borderRadius: 14,
            background: 'var(--color-surface, #FAF7F5)',
            border: '1px solid var(--color-border, #CBBDB6)',
            color: 'var(--color-text-primary, #234E4B)',
            fontFamily: 'var(--scz-font, sans-serif)',
            fontSize: 13,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <span>{this.props.title || 'Preview unavailable in this browser environment.'}</span>
          <button
            type="button"
            onClick={this.handleReset}
            style={{
              height: 32,
              padding: '0 12px',
              borderRadius: 8,
              border: '1px solid var(--color-border-strong)',
              background: 'var(--color-surface-muted, #F3ECE8)',
              color: 'var(--color-teal, #234E4B)',
              fontWeight: 600,
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            Retry
          </button>
        </div>
      );
    }

    return (
      <div
        role="alert"
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          background: 'var(--color-background, #E9DFDA)',
          color: 'var(--color-text-primary, #234E4B)',
          fontFamily: 'var(--scz-font, sans-serif)',
        }}
      >
        <div
          style={{
            maxWidth: 480,
            width: '100%',
            background: 'var(--color-surface, #FAF7F5)',
            border: '1px solid var(--color-border, #CBBDB6)',
            borderRadius: 18,
            padding: 28,
            boxShadow: '0 18px 40px rgba(22, 51, 49, 0.14)',
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: 'var(--color-coral-tint, #F6E4DE)',
              border: '1px solid var(--color-coral-border, rgba(236, 103, 69, 0.52))',
              color: 'var(--color-coral-deep, #9E3419)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 16,
            }}
          >
            <AlertTriangle size={22} />
          </div>
          <h1 style={{ margin: '0 0 8px', fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>
            {this.props.title || 'Unable to display this view'}
          </h1>
          <p
            style={{
              margin: '0 0 18px',
              fontSize: 14,
              lineHeight: 1.55,
              color: 'var(--color-text-secondary, #355D5A)',
            }}
          >
            SCANZA encountered an unexpected error while rendering this page. Your saved data is safe.
          </p>
          {import.meta.env.DEV && this.state.errorMessage && (
            <pre
              style={{
                margin: '0 0 18px',
                padding: 12,
                borderRadius: 10,
                background: 'var(--color-surface-muted, #F3ECE8)',
                border: '1px solid var(--color-border, #CBBDB6)',
                fontSize: 12,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                color: 'var(--color-coral-deep, #9E3419)',
              }}
            >
              {this.state.errorMessage}
            </pre>
          )}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={this.handleReload}
              style={{
                flex: 1,
                minWidth: 150,
                height: 42,
                borderRadius: 10,
                background: 'var(--color-coral, #EC6745)',
                border: '1px solid var(--color-coral-border, rgba(236, 103, 69, 0.52))',
                color: 'var(--color-coral-ink, #FAF7F5)',
                fontWeight: 700,
                fontSize: 13.5,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              <RotateCcw size={15} />
              Reload Page
            </button>
            <button
              type="button"
              onClick={this.handleGoHome}
              style={{
                height: 42,
                padding: '0 16px',
                borderRadius: 10,
                background: 'var(--color-surface, #FAF7F5)',
                border: '1px solid var(--color-border-strong, rgba(35, 78, 75, 0.3))',
                color: 'var(--color-teal, #234E4B)',
                fontWeight: 600,
                fontSize: 13.5,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              <Home size={15} />
              Homepage
            </button>
          </div>
        </div>
      </div>
    );
  }
}
