import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { Loader2, Search, X } from 'lucide-react';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  pill?: boolean;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

export function Button({
  variant = 'outline',
  size = 'md',
  pill = false,
  loading = false,
  leftIcon,
  rightIcon,
  children,
  className = '',
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  const variantCls = variant === 'outline' ? '' : `scz-btn--${variant}`;
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`scz-btn scz-btn--${size} ${variantCls} ${pill ? 'scz-btn--pill' : ''} ${className}`.trim()}
      {...rest}
    >
      {loading ? <Loader2 size={14} className="scz-spin" /> : leftIcon}
      {children}
      {!loading && rightIcon}
    </button>
  );
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  size?: 'sm' | 'md' | 'lg';
  label: string;
}

export function IconButton({
  size = 'md',
  label,
  children,
  className = '',
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`scz-icon-btn scz-icon-btn--${size} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface FieldProps {
  label?: ReactNode;
  htmlFor?: string;
  hint?: string;
  error?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Field({ label, htmlFor, hint, error, action, children, className = '' }: FieldProps) {
  return (
    <div className={`scz-field ${error ? 'scz-field--error' : ''} ${className}`.trim()}>
      {(label || action) && (
        <label className="scz-label" htmlFor={htmlFor}>
          <span>{label}</span>
          {action}
        </label>
      )}
      {children}
      {error ? (
        <span className="scz-field-error" role="alert">
          {error}
        </span>
      ) : (
        hint && <span className="scz-field-hint">{hint}</span>
      )}
    </div>
  );
}

export function Input({ className = '', ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`scz-input ${className}`.trim()} {...rest} />;
}

export function Textarea({ className = '', ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`scz-textarea ${className}`.trim()} {...rest} />;
}

export function Select({ className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`scz-select ${className}`.trim()} {...rest}>
      {children}
    </select>
  );
}

export interface SearchFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
}

export function SearchField({
  value,
  onChange,
  onClear,
  placeholder = 'Search...',
  className = '',
  ...rest
}: SearchFieldProps) {
  return (
    <div className={`scz-search-wrap ${className}`.trim()}>
      <Search size={15} className="scz-search-icon" aria-hidden="true" />
      <input
        type="search"
        className="scz-input scz-search-input"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        {...rest}
      />
      {value && (
        <button
          type="button"
          className="scz-search-clear"
          aria-label="Clear search"
          onClick={() => {
            onChange('');
            onClear?.();
          }}
        >
          <X size={13} />
        </button>
      )}
    </div>
  );
}

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: ReactNode;
}

export function Checkbox({ label, className = '', ...rest }: CheckboxProps) {
  return (
    <label className={`scz-choice ${className}`.trim()}>
      <input type="checkbox" {...rest} />
      <span>{label}</span>
    </label>
  );
}

export interface RadioProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: ReactNode;
}

export function Radio({ label, className = '', ...rest }: RadioProps) {
  return (
    <label className={`scz-choice ${className}`.trim()}>
      <input type="radio" {...rest} />
      <span>{label}</span>
    </label>
  );
}

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
  className?: string;
}

export function Switch({ checked, onChange, label, disabled = false, className = '' }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`scz-switch ${checked ? 'on' : ''} ${className}`.trim()}
      onClick={() => onChange(!checked)}
    />
  );
}
