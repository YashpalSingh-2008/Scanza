import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Info, MailCheck } from 'lucide-react';
import { ScanzaLogo } from '../components/ScanzaLogo';
import { scanzaAuthService } from '../services/authService';
import { useScanzaStore } from '../store/scanzaStore';
import './AuthPages.css';

export default function VerifyEmailPage() {
  const navigate = useNavigate();
  const { state, updateAuthSession } = useScanzaStore();
  const session = state.authSession;
  const [resent, setResent] = useState(false);

  useEffect(() => {
    document.title = 'Verify Email · SCANZA';
  }, []);

  const handleConfirmDevVerification = () => {
    if (session.email) {
      scanzaAuthService.markDevEmailVerified(session.email);
      updateAuthSession({ emailVerified: true });
    }
    navigate('/onboarding');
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
              background: 'var(--scz-coral-tint)',
              border: '1px solid var(--scz-coral-border)',
              color: 'var(--scz-teal)',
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
            {session.signedIn
              ? `We prepared verification for ${session.email}. Confirm below to continue into Restaurant Onboarding.`
              : 'Sign up or sign in first to verify your workspace email address.'}
          </p>

          {resent && (
            <div className="auth-notice is-info" role="status">
              <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                Verification ping logged in local development mode. Live email delivery requires a
                backend mailer integration.
              </span>
            </div>
          )}

          {session.signedIn ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button type="button" className="auth-btn" onClick={handleConfirmDevVerification}>
                <CheckCircle2 size={16} />
                Confirm Email &amp; Start Onboarding
                <ArrowRight size={16} />
              </button>

              <button
                type="button"
                className="auth-btn auth-btn-secondary"
                onClick={() => setResent(true)}
              >
                Resend verification link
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
