import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Info, Mail } from 'lucide-react';
import { ScanzaLogo } from '../components/ScanzaLogo';
import { scanzaAuthService } from '../services/authService';
import './AuthPages.css';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function ForgotPasswordPage() {
  const uid = useId();
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'error' | 'info' | 'success'; text: string } | null>(
    null
  );

  useEffect(() => {
    document.title = 'Forgot Password · SCANZA';
  }, []);

  const emailError =
    submitted && (!email.trim() || !EMAIL_PATTERN.test(email.trim()))
      ? 'Enter a valid work email address.'
      : undefined;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setSubmitted(true);
    setNotice(null);
    if (!email.trim() || !EMAIL_PATTERN.test(email.trim())) {
      setNotice({ kind: 'error', text: 'Enter a valid email address.' });
      return;
    }

    setLoading(true);
    const res = await scanzaAuthService.requestPasswordReset(email);
    setLoading(false);

    if (!res.ok) {
      setNotice({ kind: 'error', text: res.error });
      return;
    }

    setNotice({
      kind: 'success',
      text:
        res.info ||
        'Password recovery link dispatched via Supabase Auth. Check your inbox to set a new password.',
    });
  };

  return (
    <div className="auth-page">
      <header className="auth-header">
        <Link to="/" className="auth-brand">
          <ScanzaLogo size="md" subtitle="Account Recovery" />
        </Link>
        <Link to="/login" className="auth-back-link">
          <ArrowLeft size={14} /> Back to sign in
        </Link>
      </header>

      <main className="auth-shell centered">
        <section className="auth-card">
          <h1 className="auth-card-title">Reset your password</h1>
          <p className="auth-card-sub">
            Enter your registered email address and Supabase Auth will send a secure password recovery link.
          </p>

          {notice && (
            <div className={`auth-notice is-${notice.kind}`} role="status">
              <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{notice.text}</span>
            </div>
          )}

          <form noValidate onSubmit={handleSubmit}>
            <div className={`auth-field ${emailError ? 'has-error' : ''}`}>
              <label htmlFor={`${uid}-email`}>Work email</label>
              <div className="auth-control">
                <Mail size={16} className="auth-control-icon" />
                <input
                  id={`${uid}-email`}
                  type="email"
                  className="auth-input with-icon"
                  placeholder="you@restaurant.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              {emailError && <p className="auth-error">{emailError}</p>}
            </div>

            <button type="submit" className="auth-btn" disabled={loading}>
              {loading ? 'Sending recovery link...' : 'Send password reset email'}
              <ArrowRight size={16} />
            </button>
          </form>

          <p className="auth-footer-note">
            Remembered your password?{' '}
            <Link to="/login" className="auth-link">
              Return to sign in
            </Link>
          </p>
        </section>
      </main>
    </div>
  );
}
