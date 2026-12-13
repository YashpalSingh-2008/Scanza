import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Info, Lock } from 'lucide-react';
import { ScanzaLogo } from '../components/ScanzaLogo';
import { scanzaAuthService } from '../services/authService';
import './AuthPages.css';

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const uid = useId();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [hasRecoverySession, setHasRecoverySession] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'error' | 'success' | 'info'; text: string } | null>(
    null
  );

  useEffect(() => {
    document.title = 'Set New Password · SCANZA';

    let mounted = true;
    void scanzaAuthService.getCurrentSession().then((session) => {
      if (!mounted) return;
      setHasRecoverySession(Boolean(session));
      setCheckingSession(false);
    });

    const unsub = scanzaAuthService.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') {
        setHasRecoverySession(Boolean(session));
        setCheckingSession(false);
      }
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setNotice(null);

    if (newPassword.length < 8) {
      setNotice({ kind: 'error', text: 'New password must be at least 8 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setNotice({ kind: 'error', text: 'Passwords do not match.' });
      return;
    }

    setLoading(true);
    const res = await scanzaAuthService.updatePassword(newPassword);
    setLoading(false);

    if (!res.ok) {
      setNotice({ kind: 'error', text: res.error || 'Could not update password.' });
      return;
    }

    setNotice({ kind: 'success', text: 'Password updated! Redirecting to Sign In...' });
    await scanzaAuthService.signOut();
    window.setTimeout(() => navigate('/login'), 600);
  };

  return (
    <div className="auth-page">
      <header className="auth-header">
        <Link to="/" className="auth-brand">
          <ScanzaLogo size="md" subtitle="Password Reset" />
        </Link>
        <Link to="/login" className="auth-back-link">
          <ArrowLeft size={14} /> Back to sign in
        </Link>
      </header>

      <main className="auth-shell centered">
        <section className="auth-card">
          <h1 className="auth-card-title">Set a new password</h1>
          <p className="auth-card-sub">
            Choose a strong password (minimum 8 characters) for your SCANZA account.
          </p>

          {!checkingSession && !hasRecoverySession && (
            <div className="auth-notice is-error" role="alert">
              <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                No valid Supabase recovery session detected. Please request a fresh recovery link
                from <Link to="/forgot-password">Forgot Password</Link> and open the link sent to
                your email.
              </span>
            </div>
          )}

          {notice && (
            <div className={`auth-notice is-${notice.kind}`} role="status">
              <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{notice.text}</span>
            </div>
          )}

          <form noValidate onSubmit={handleSubmit}>
            <div className="auth-field">
              <label htmlFor={`${uid}-new`}>New password</label>
              <div className="auth-control">
                <Lock size={16} className="auth-control-icon" />
                <input
                  id={`${uid}-new`}
                  type={showPass ? 'text' : 'password'}
                  className="auth-input with-icon with-right"
                  placeholder="Minimum 8 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="auth-eye-btn"
                  onClick={() => setShowPass((p) => !p)}
                  aria-label="Toggle password visibility"
                >
                  {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div className="auth-field">
              <label htmlFor={`${uid}-confirm`}>Confirm new password</label>
              <div className="auth-control">
                <Lock size={16} className="auth-control-icon" />
                <input
                  id={`${uid}-confirm`}
                  type={showPass ? 'text' : 'password'}
                  className="auth-input with-icon"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
            </div>

            <button
              type="submit"
              className="auth-btn"
              disabled={loading || checkingSession || !hasRecoverySession}
            >
              {loading ? 'Updating password...' : 'Update password'}
              <ArrowRight size={16} />
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
