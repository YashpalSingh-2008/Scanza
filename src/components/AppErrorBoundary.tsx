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
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            color: 'var(--color-text-primary)',
            fontFamily: 'var(--font-sans)',
            fontSize: 13,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <span>{this.props.title || 'Preview unavailable in this browser environment.'}</span>
          <button type="button" onClick={this.handleReset} className="scz-btn scz-btn--sm">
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
          background: 'var(--color-background)',
          color: 'var(--color-text-primary)',
          fontFamily: 'var(--font-sans)',
        }}
      >
        <div
          style={{
            maxWidth: 480,
            width: '100%',
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: 18,
            padding: 28,
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: 'var(--color-danger-soft)',
              border: '1px solid var(--color-danger-border)',
              color: 'var(--color-danger)',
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
              color: 'var(--color-text-secondary)',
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
                background: 'var(--color-background-secondary)',
                border: '1px solid var(--color-border)',
                fontSize: 12,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                color: 'var(--color-danger)',
              }}
            >
              {this.state.errorMessage}
            </pre>
          )}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={this.handleReload}
              className="scz-btn scz-btn--md scz-btn--primary"
              style={{ flex: 1, minWidth: 150 }}
            >
              <RotateCcw size={15} />
              Reload Page
            </button>
            <button
              type="button"
              onClick={this.handleGoHome}
              className="scz-btn scz-btn--md"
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
