import { useEffect, useId, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  ChefHat,
  Eye,
  EyeOff,
  Info,
  LayoutDashboard,
  Lock,
  Mail,
  Shield,
  ShieldCheck,
  Users,
  Utensils,
} from 'lucide-react';
import { ScanzaLogo } from '../components/ScanzaLogo';
import { IS_LOCAL_DEV_PRESETS_ENABLED } from '../lib/supabase';
import { DEV_PLATFORM_ADMIN_FIXTURE, scanzaAuthService } from '../services/authService';
import { getDefaultHomeRoute } from '../services/permissions';
import { useScanzaStore } from '../store/scanzaStore';
import type { StaffRole } from '../types/scanza';
import './AuthPages.css';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const uid = useId();
  const { hydrateSupabaseUser, signInDemo } = useScanzaStore();

  const redirectTarget = searchParams.get('redirect');
  const expiredReason = searchParams.get('reason') === 'expired';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error' | 'success'; text: string } | null>(
    expiredReason
      ? {
          kind: 'info',
          text: 'Your previous session expired. Please sign in again to continue.',
        }
      : null
  );

  useEffect(() => {
    document.title = 'Sign In · SCANZA';
  }, []);

  const errors = useMemo(() => {
    const e: { email?: string; password?: string } = {};
    if (!email.trim()) e.email = 'Enter your work email address.';
    else if (!EMAIL_PATTERN.test(email.trim()))
      e.email = 'Enter a valid email address.';
    if (!password) e.password = 'Enter your password.';
    else if (password.length < 8)
      e.password = 'Password must be at least 8 characters.';
    return e;
  }, [email, password]);

  const showError = (field: 'email' | 'password') =>
    touched[field] || submitted ? errors[field] : undefined;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setSubmitted(true);

    if (Object.keys(errors).length > 0) {
      setNotice({ kind: 'error', text: 'Please fix the highlighted fields.' });
      return;
    }

    setLoading(true);
    setNotice(null);

    const res = await scanzaAuthService.loginWithPassword({
      email,
      password,
      rememberMe,
    });

    if (!res.ok) {
      setLoading(false);
      setNotice({ kind: 'error', text: res.error || 'Unable to sign in.' });
      return;
    }

    const syncedSession = await hydrateSupabaseUser(res.data.user, rememberMe);
    setLoading(false);

    if (!syncedSession) {
      setNotice({
        kind: 'error',
        text: 'Signed in, but could not load workspace memberships. Ensure Supabase migrations are applied.',
      });
      return;
    }

    setNotice({
      kind: 'success',
      text: `Signed in as ${syncedSession.name} (${syncedSession.role}).`,
    });

    if (syncedSession.role === 'Platform Admin') {
      navigate('/platform-admin', { replace: true });
      return;
    }

    if (!syncedSession.restaurantId) {
      navigate(syncedSession.emailVerified ? '/onboarding' : '/verify-email');
      return;
    }

    const destination =
      redirectTarget ||
      getDefaultHomeRoute(syncedSession.role, syncedSession.restaurantSlug || '');
    navigate(destination);
  };

  const handleDevRolePreset = (role: StaffRole, name: string, emailAddr: string) => {
    if (role === 'Platform Admin') {
      signInDemo({
        ...DEV_PLATFORM_ADMIN_FIXTURE,
        rememberMe: true,
      });
      navigate('/platform-admin');
      return;
    }

    signInDemo({
      name,
      email: emailAddr,
      role,
      restaurantId: 'rest_punjab_house',
      restaurantSlug: 'the-punjab-house',
      restaurantName: 'The Punjab House',
      rememberMe: true,
    });
    const destination = getDefaultHomeRoute(role, 'the-punjab-house');
    navigate(destination);
  };

  return (
    <div className="auth-page">
      <header className="auth-header">
        <Link to="/" className="auth-brand">
          <ScanzaLogo size="md" subtitle="Restaurant Operating System" />
        </Link>
        <Link to="/" className="auth-back-link">
          <ArrowLeft size={14} /> Back to website
        </Link>
      </header>

      <main className="auth-shell">
        <section className="auth-story">
          <span className="auth-eyebrow">
            <i /> Tenant-Isolated Workspace Access
          </span>
          <h1>
            One platform.
            <br />
            <span>Every shift aligned.</span>
          </h1>
          <p className="auth-lead">
            Sign in with your Supabase workspace credentials to access your restaurant&apos;s
            dashboard, KDS tickets, Waiter Display, or Staff roster.
          </p>

          {IS_LOCAL_DEV_PRESETS_ENABLED && (
            <div className="auth-role-box">
              <div className="auth-role-head">
                <strong>Local Dev QA Presets (Offline Sandbox)</strong>
                <span>Dev &amp; QA Testing Only</span>
              </div>
              <div className="auth-role-grid">
                <button
                  type="button"
                  className="auth-role-btn"
                  onClick={() =>
                    handleDevRolePreset('Owner', 'Vikramjit Gill', 'owner@thepunjabhouse.in')
                  }
                >
                  <ShieldCheck size={18} />
                  <div>
                    <strong>Owner</strong>
                    <small>Tenant OS, billing &amp; staff</small>
                  </div>
                </button>

                <button
                  type="button"
                  className="auth-role-btn"
                  onClick={() =>
                    handleDevRolePreset('Manager', 'Harpreet Gill', 'harpreet@scanza.demo')
                  }
                >
                  <Users size={18} />
                  <div>
                    <strong>Manager</strong>
                    <small>Staff, shifts &amp; floor ops</small>
                  </div>
                </button>

                <button
                  type="button"
                  className="auth-role-btn"
                  onClick={() =>
                    handleDevRolePreset('Waiter', 'Arjun Verma', 'arjun@scanza.demo')
                  }
                >
                  <Utensils size={18} />
                  <div>
                    <strong>Waiter</strong>
                    <small>Tables, calls &amp; delivery</small>
                  </div>
                </button>

                <button
                  type="button"
                  className="auth-role-btn"
                  onClick={() =>
                    handleDevRolePreset('Kitchen Staff', 'Manoj Tiwari', 'manoj@scanza.demo')
                  }
                >
                  <ChefHat size={18} />
                  <div>
                    <strong>Kitchen Staff</strong>
                    <small>KDS tickets &amp; prep pass</small>
                  </div>
                </button>

                <button
                  type="button"
                  className="auth-role-btn admin-fixture"
                  data-testid="dev-platform-admin-btn"
                  onClick={() =>
                    handleDevRolePreset(
                      'Platform Admin',
                      DEV_PLATFORM_ADMIN_FIXTURE.name,
                      DEV_PLATFORM_ADMIN_FIXTURE.email
                    )
                  }
                >
                  <Shield size={18} color="var(--color-coral, #EC6745)" />
                  <div>
                    <strong>Platform Admin (Local QA Sandbox)</strong>
                    <small>
                      Offline QA preview · Production admin requires public.platform_admins DB row
                    </small>
                  </div>
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="auth-card" aria-labelledby={`${uid}-title`}>
          <h2 id={`${uid}-title`} className="auth-card-title">
            Sign in to SCANZA
          </h2>
          <p className="auth-card-sub">
            Access your restaurant&apos;s dedicated control plane, KDS, or floor workspace.
          </p>

          {notice && (
            <div
              className={`auth-notice is-${notice.kind}`}
              role={notice.kind === 'error' ? 'alert' : 'status'}
            >
              <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{notice.text}</span>
            </div>
          )}

          <form noValidate onSubmit={handleSubmit}>
            <div className={`auth-field ${showError('email') ? 'has-error' : ''}`}>
              <label htmlFor={`${uid}-email`}>Work email</label>
              <div className="auth-control">
                <Mail size={16} className="auth-control-icon" />
                <input
                  id={`${uid}-email`}
                  type="email"
                  autoComplete="email"
                  className="auth-input with-icon"
                  placeholder="you@restaurant.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                />
              </div>
              {showError('email') && <p className="auth-error">{showError('email')}</p>}
            </div>

            <div className={`auth-field ${showError('password') ? 'has-error' : ''}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <label htmlFor={`${uid}-password`} style={{ marginBottom: 0 }}>
                  Password
                </label>
                <Link
                  to="/forgot-password"
                  style={{ color: 'var(--scz-teal)', fontWeight: 600, textDecoration: 'none', fontSize: 12 }}
                >
                  Forgot password?
                </Link>
              </div>
              <div className="auth-control">
                <Lock size={16} className="auth-control-icon" />
                <input
                  id={`${uid}-password`}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="auth-input with-icon with-right"
                  placeholder="Minimum 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onBlur={() => setTouched((t) => ({ ...t, password: true }))}
                />
                <button
                  type="button"
                  className="auth-eye-btn"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((p) => !p)}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {showError('password') && <p className="auth-error">{showError('password')}</p>}
            </div>

            <div className="auth-row-between">
              <label className="auth-check">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                Keep me signed in (7 days)
              </label>
            </div>

            <button type="submit" className="auth-btn" disabled={loading}>
              {loading ? 'Signing in...' : 'Sign In'}
              <ArrowRight size={16} />
            </button>
          </form>

          {IS_LOCAL_DEV_PRESETS_ENABLED && (
            <>
              <div className="auth-divider">or test offline QA sandbox</div>

              <button
                type="button"
                className="auth-btn auth-btn-teal"
                onClick={() =>
                  handleDevRolePreset('Owner', 'Vikramjit Gill', 'owner@thepunjabhouse.in')
                }
              >
                <LayoutDashboard size={16} />
                Quick Enter as The Punjab House Owner
              </button>
            </>
          )}

          <p className="auth-footer-link">
            New restaurant? <Link to="/signup">Create a SCANZA workspace</Link>
          </p>
        </section>
      </main>
    </div>
  );
}
