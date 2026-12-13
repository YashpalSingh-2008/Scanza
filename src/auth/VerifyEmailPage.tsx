import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Info, MailCheck, RefreshCw } from 'lucide-react';
import { ScanzaLogo } from '../components/ScanzaLogo';
import { scanzaAuthService } from '../services/authService';
import { getDefaultHomeRoute } from '../services/permissions';
import { useScanzaStore } from '../store/scanzaStore';
import './AuthPages.css';

export default function VerifyEmailPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { state, hydrateSupabaseUser } = useScanzaStore();
  const session = state.authSession;
  const email = (searchParams.get('email') || session.email || '').trim();

  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error' | 'success'; text: string } | null>(
    null
  );

  useEffect(() => {
    document.title = 'Verify Email · SCANZA';
  }, []);

  // Automatically continue into onboarding or workspace if user returns from Supabase email confirmation callback
  useEffect(() => {
    if (session.signedIn && session.emailVerified) {
      if (session.role === 'Platform Admin') {
        navigate('/platform-admin', { replace: true });
        return;
      }
      navigate(
        session.restaurantId
          ? getDefaultHomeRoute(session.role, session.restaurantSlug)
          : '/onboarding',
        { replace: true }
      );
    }
  }, [session.signedIn, session.emailVerified, session.restaurantId, session.role, session.restaurantSlug, navigate]);

  const handleResendVerification = async () => {
    if (!email || loading) return;
    setLoading(true);
    setNotice(null);
    const res = await scanzaAuthService.resendVerificationEmail(email);
    setLoading(false);
    if (!res.ok) {
      setNotice({ kind: 'error', text: res.error });
      return;
    }
    setNotice({
      kind: 'success',
      text:
        res.info ||
        'Verification email requested. Open the confirmation link from Supabase in your inbox.',
    });
  };

  const handleCheckVerificationStatus = async () => {
    if (checking) return;
    setChecking(true);
    setNotice(null);
    const user = await scanzaAuthService.getCurrentUser();
    setChecking(false);

    if (user && user.email_confirmed_at) {
      const synced = await hydrateSupabaseUser(user, true);
      if (synced?.role === 'Platform Admin') {
        navigate('/platform-admin', { replace: true });
        return;
      }
      if (synced?.restaurantId) {
        navigate(getDefaultHomeRoute(synced.role, synced.restaurantSlug), { replace: true });
        return;
      }
      navigate('/onboarding', { replace: true });
      return;
    }

    setNotice({
      kind: 'info',
      text: 'Your email is not confirmed yet. Click the verification link sent by Supabase to your inbox, or resend it below.',
    });
  };

  return (
    <div className="auth-page">
      <header className="auth-header">
        <Link to="/" className="auth-brand">
          <ScanzaLogo size="md" subtitle="Email Verification" />
        </Link>
        <Link to="/login" className="auth-back-link">
          Sign in
        </Link>
      </header>

      <main className="auth-shell centered">
        <section className="auth-card">
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 14,
              background: 'var(--color-primary-soft)',
              border: '1px solid var(--color-primary-border)',
              color: 'var(--color-primary)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 14,
            }}
          >
            <MailCheck size={22} />
          </div>

          <h1 className="auth-card-title">Verify your email address</h1>
          <p className="auth-card-sub">
            {email
              ? `Supabase Auth sent a confirmation email to ${email}. Click the verification link inside that email to activate your workspace and continue into Restaurant Onboarding.`
              : 'Sign up first or open your confirmation link from Supabase Auth to verify your email address.'}
          </p>

          {notice && (
            <div className={`auth-notice is-${notice.kind}`} role="status">
              <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{notice.text}</span>
            </div>
          )}

          {email ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                type="button"
                className="auth-btn"
                disabled={checking}
                onClick={() => void handleCheckVerificationStatus()}
              >
                <CheckCircle2 size={16} />
                {checking ? 'Checking status...' : 'I Confirmed My Email — Continue'}
                <ArrowRight size={16} />
              </button>

              <button
                type="button"
                className="auth-btn auth-btn-secondary"
                disabled={loading}
                onClick={() => void handleResendVerification()}
              >
                <RefreshCw size={15} />
                {loading ? 'Sending verification email...' : 'Resend verification email'}
              </button>
            </div>
          ) : (
            <Link to="/signup" className="auth-btn" style={{ textDecoration: 'none' }}>
              Create an account
              <ArrowRight size={16} />
            </Link>
          )}
        </section>
      </main>
    </div>
  );
}
