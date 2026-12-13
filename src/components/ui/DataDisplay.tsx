import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Inbox } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from './Primitives';

export type BadgeTone =
  | 'neutral'
  | 'primary'
  | 'secondary'
  | 'highlight'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info';

export function Badge({
  tone = 'neutral',
  dot = false,
  children,
  className = '',
}: {
  tone?: BadgeTone;
  dot?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={`scz-badge scz-badge--${tone} ${className}`.trim()}>
      {dot && <span className="scz-status-dot" aria-hidden="true" />}
      {children}
    </span>
  );
}

export function Card({
  elevated = false,
  interactive = false,
  children,
  className = '',
}: {
  elevated?: boolean;
  interactive?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`scz-card ${elevated ? 'scz-card--elevated' : ''} ${
        interactive ? 'scz-card--interactive' : ''
      } ${className}`.trim()}
    >
      {children}
    </div>
  );
}

export interface TabOption<T extends string> {
  id: T;
  label: string;
  icon?: ReactNode;
  count?: number;
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel = 'Tabs',
  className = '',
}: {
  items: TabOption<T>[];
  value: T;
  onChange: (val: T) => void;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div className={`scz-tabs ${className}`.trim()} role="tablist" aria-label={ariaLabel}>
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={`scz-tab ${active ? 'active' : ''}`}
            onClick={() => onChange(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span
                style={{
                  fontSize: 10.5,
                  padding: '1px 6px',
                  borderRadius: 999,
                  background: active ? 'var(--color-primary-soft)' : 'var(--color-surface)',
                  color: active ? 'var(--color-primary)' : 'var(--color-text-muted)',
                }}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="scz-empty">
      <div className="scz-empty-icon">{icon || <Inbox size={20} />}</div>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}

export function Skeleton({
  width = '100%',
  height = 16,
  radius,
  className = '',
}: {
  width?: string | number;
  height?: string | number;
  radius?: number;
  className?: string;
}) {
  return (
    <div
      className={`scz-skeleton ${className}`.trim()}
      style={{ width, height, borderRadius: radius }}
      aria-hidden="true"
    />
  );
}

export function Breadcrumbs({
  items,
}: {
  items: { label: string; to?: string }[];
}) {
  return (
    <nav className="scz-breadcrumbs" aria-label="Breadcrumb">
      {items.map((item, idx) => (
        <span key={item.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {idx > 0 && <ChevronRight size={12} aria-hidden="true" />}
          {item.to && idx < items.length - 1 ? (
            <Link to={item.to}>{item.label}</Link>
          ) : (
            <span style={{ color: idx === items.length - 1 ? 'var(--color-text-primary)' : undefined, fontWeight: idx === items.length - 1 ? 600 : undefined }}>
              {item.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  );
}

export function Pagination({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
}) {
  if (totalPages <= 1) return null;
  const pages = Array.from({ length: totalPages }, (_, i) => i + 1);
  return (
    <div className="scz-pagination">
      <span style={{ fontSize: 12.5, color: 'var(--color-text-muted)' }}>
        Page {page} of {totalPages}
      </span>
      <div className="scz-pagination-pages">
        <Button
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          leftIcon={<ChevronLeft size={13} />}
        >
          Prev
        </Button>
        {pages.map((p) => (
          <Button
            key={p}
            size="sm"
            variant={p === page ? 'primary' : 'ghost'}
            onClick={() => onPageChange(p)}
          >
            {p}
          </Button>
        ))}
        <Button
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          rightIcon={<ChevronRight size={13} />}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
