import './ScanzaLogo.css';

export interface ScanzaLogoProps {
  variant?: 'light' | 'dark' | 'teal';
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  subtitle?: string;
  className?: string;
}

const SIZE_MAP = {
  sm: 28,
  md: 34,
  lg: 40,
} as const;

/**
 * Canonical SCANZA brand logo & wordmark used uniformly across
 * Public pages, Auth/Onboarding, Platform Admin, Dashboard, KDS, Waiter, Staff & Customer QR Menu.
 */
export function ScanzaLogo({
  variant = 'light',
  size = 'md',
  showWordmark = true,
  subtitle,
  className = '',
}: ScanzaLogoProps) {
  const px = SIZE_MAP[size];
  const isOnDark = variant === 'dark' || variant === 'teal';

  return (
    <span className={`scz-brand scz-brand--${variant} scz-brand--${size} ${className}`.trim()}>
      <svg
        width={px}
        height={px}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="scz-brand__mark"
        aria-hidden="true"
      >
        <rect
          width="64"
          height="64"
          rx="16"
          fill={isOnDark ? '#EC6745' : '#234E4B'}
        />
        <rect
          x="13"
          y="13"
          width="16"
          height="16"
          rx="4.5"
          stroke={isOnDark ? '#163331' : '#E9DFDA'}
          strokeWidth="3.5"
        />
        <rect
          x="18.5"
          y="18.5"
          width="5"
          height="5"
          rx="1.5"
          fill={isOnDark ? '#FAF7F5' : '#EC6745'}
        />
        <rect
          x="35"
          y="13"
          width="16"
          height="16"
          rx="4.5"
          stroke={isOnDark ? '#FAF7F5' : '#EC6745'}
          strokeWidth="3.5"
        />
        <rect
          x="40.5"
          y="18.5"
          width="5"
          height="5"
          rx="1.5"
          fill={isOnDark ? '#163331' : '#E9DFDA'}
        />
        <rect
          x="13"
          y="35"
          width="16"
          height="16"
          rx="4.5"
          stroke={isOnDark ? '#FAF7F5' : '#EC6745'}
          strokeWidth="3.5"
        />
        <rect
          x="18.5"
          y="40.5"
          width="5"
          height="5"
          rx="1.5"
          fill={isOnDark ? '#163331' : '#E9DFDA'}
        />
        <path
          d="M36 37C36 35.3431 37.3431 34 39 34H49C50.6569 34 52 35.3431 52 37V39H39.5V41.5H48.5C50.433 41.5 52 43.067 52 45V48C52 49.6569 50.6569 51 49 51H38.5C36.8431 51 35.5 49.6569 35.5 48V46H48.5V43.5H39.5C37.567 43.5 36 41.933 36 40V37Z"
          fill={isOnDark ? '#163331' : '#E9DFDA'}
        />
      </svg>

      {showWordmark && (
        <span className="scz-brand__text">
          <span className="scz-brand__wordmark">SCANZA</span>
          {subtitle && <span className="scz-brand__subtitle">{subtitle}</span>}
        </span>
      )}
    </span>
  );
}
