import { useEffect, useId, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Info,
  Lock,
  Mail,
  Phone,
  User,
} from 'lucide-react';
import { ScanzaLogo } from '../components/ScanzaLogo';
import { scanzaAuthService } from '../services/authService';
import { getDefaultHomeRoute } from '../services/permissions';
import { useScanzaStore } from '../store/scanzaStore';
import './AuthPages.css';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function SignupPage() {
  const navigate = useNavigate();
  const uid = useId();
  const { state, hydrateSupabaseUser } = useScanzaStore();

  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'error' | 'success' | 'info'; text: string } | null>(
    null
  );

  useEffect(() => {
    document.title = 'Create Account · SCANZA';
  }, []);

  const errors = useMemo(() => {
    const e: Record<string, string> = {};
    if (!ownerName.trim()) e.ownerName = 'Enter the owner full name.';
    if (!email.trim()) e.email = 'Enter a work email address.';
    else if (!EMAIL_PATTERN.test(email.trim())) e.email = 'Enter a valid email address.';
    if (!phone.trim() || phone.trim().length < 7) e.phone = 'Enter a valid phone number.';
    if (!password) e.password = 'Create a password.';
    else if (password.length < 8) e.password = 'Password must be at least 8 characters.';
    if (confirmPassword !== password) e.confirmPassword = 'Passwords do not match.';
    if (!termsAccepted) e.terms = 'Accept the terms to create your account.';
    return e;
  }, [ownerName, email, phone, password, confirmPassword, termsAccepted]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;

    if (!state.platformSettings.allowNewSignups) {
      setNotice({
        kind: 'error',
        text: 'New restaurant registrations are temporarily paused by the platform administrator.',
      });
      return;
    }

    setSubmitted(true);
    setNotice(null);

    if (Object.keys(errors).length > 0) {
      setNotice({ kind: 'error', text: 'Complete all required account details first.' });
      return;
    }

    setLoading(true);

    const res = await scanzaAuthService.signUpWithEmail({
      ownerName,
      email,
      phone,
      password,
    });

    if (!res.ok) {
      setLoading(false);
      setNotice({ kind: 'error', text: res.error || 'Could not create account.' });
      return;
    }

    if (res.data.session && !res.data.requiresEmailVerification) {
      const synced = await hydrateSupabaseUser(res.data.user, true);
      setLoading(false);
      setNotice({
        kind: 'success',
        text: 'Account created! Redirecting to your workspace...',
      });
      if (synced?.role === 'Platform Admin') {
        navigate('/platform-admin', { replace: true });
      } else if (synced?.restaurantId) {
        navigate(getDefaultHomeRoute(synced.role, synced.restaurantSlug), { replace: true });
      } else {
        navigate('/onboarding');
      }
      return;
    }

    setLoading(false);
    setNotice({
      kind: 'success',
      text: 'Verification email dispatched via Supabase Auth. Check your inbox to confirm your account.',
    });
    navigate(`/verify-email?email=${encodeURIComponent(email.trim().toLowerCase())}`);
  };

  return (
    <div className="auth-page">
      <header className="auth-header">
        <Link to="/" className="auth-brand">
          <ScanzaLogo size="md" subtitle="Restaurant Registration" />
        </Link>
        <Link to="/login" className="auth-back-link">
          <ArrowLeft size={14} /> Already have an account?
        </Link>
      </header>

      <main className="auth-shell centered">
        <section className="auth-card">
          <div className="auth-steps" aria-label="Onboarding flow preview">
            <div className="auth-step-pill active">1. Account</div>
            <div className="auth-step-pill">2. Verify</div>
            <div className="auth-step-pill">3. Restaurant &amp; Plan</div>
          </div>

          <h1 className="auth-card-title">Create your SCANZA account</h1>
          <p className="auth-card-sub">
            Start with your owner credentials. Next you will verify your email, name your
            restaurant, and select a subscription plan.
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
            <div className={`auth-field ${submitted && errors.ownerName ? 'has-error' : ''}`}>
              <label htmlFor={`${uid}-owner`}>Owner full name</label>
              <div className="auth-control">
                <User size={16} className="auth-control-icon" />
                <input
                  id={`${uid}-owner`}
                  type="text"
                  className="auth-input with-icon"
                  placeholder="e.g., Kabir Sharma"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                />
              </div>
              {submitted && errors.ownerName && <p className="auth-error">{errors.ownerName}</p>}
            </div>

            <div className="auth-grid-2">
              <div className={`auth-field ${submitted && errors.email ? 'has-error' : ''}`}>
                <label htmlFor={`${uid}-email`}>Work email</label>
                <div className="auth-control">
                  <Mail size={16} className="auth-control-icon" />
                  <input
                    id={`${uid}-email`}
                    type="email"
                    className="auth-input with-icon"
                    placeholder="owner@restaurant.in"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                {submitted && errors.email && <p className="auth-error">{errors.email}</p>}
              </div>

              <div className={`auth-field ${submitted && errors.phone ? 'has-error' : ''}`}>
                <label htmlFor={`${uid}-phone`}>Phone number</label>
                <div className="auth-control">
                  <Phone size={16} className="auth-control-icon" />
                  <input
                    id={`${uid}-phone`}
                    type="tel"
                    className="auth-input with-icon"
                    placeholder="+91 98140 00000"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                {submitted && errors.phone && <p className="auth-error">{errors.phone}</p>}
              </div>
            </div>

            <div className="auth-grid-2">
              <div className={`auth-field ${submitted && errors.password ? 'has-error' : ''}`}>
                <label htmlFor={`${uid}-password`}>Password</label>
                <div className="auth-control">
                  <Lock size={16} className="auth-control-icon" />
                  <input
                    id={`${uid}-password`}
                    type={showPassword ? 'text' : 'password'}
                    className="auth-input with-icon with-right"
                    placeholder="Min 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="auth-eye-btn"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((p) => !p)}
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                {submitted && errors.password && <p className="auth-error">{errors.password}</p>}
              </div>

              <div
                className={`auth-field ${submitted && errors.confirmPassword ? 'has-error' : ''}`}
              >
                <label htmlFor={`${uid}-confirm`}>Confirm password</label>
                <div className="auth-control">
                  <Lock size={16} className="auth-control-icon" />
                  <input
                    id={`${uid}-confirm`}
                    type={showPassword ? 'text' : 'password'}
                    className="auth-input with-icon"
                    placeholder="Repeat password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>
                {submitted && errors.confirmPassword && (
                  <p className="auth-error">{errors.confirmPassword}</p>
                )}
              </div>
            </div>

            <div className="auth-field">
              <label className="auth-check">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                />
                I agree to SCANZA&apos;s workspace terms and multi-tenant data isolation policy.
              </label>
              {submitted && errors.terms && <p className="auth-error">{errors.terms}</p>}
            </div>

            <button type="submit" className="auth-btn" disabled={loading}>
              {loading ? 'Creating account...' : 'Create Account & Continue'}
              <ArrowRight size={16} />
            </button>
          </form>

          <p className="auth-footer-link">
            Already registered? <Link to="/login">Sign in</Link>
          </p>
        </section>
      </main>
    </div>
  );
}
