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
  const [devCode, setDevCode] = useState<string | null>(null);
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
    setSubmitted(true);
    setNotice(null);
    if (!email.trim() || !EMAIL_PATTERN.test(email.trim())) {
      setNotice({ kind: 'error', text: 'Enter a valid email address.' });
      return;
    }

    setLoading(true);
    const res = await scanzaAuthService.requestPasswordReset(email);
    setLoading(false);

    if (res.ok && res.data) {
      setDevCode(res.data.devCode);
      setNotice({
        kind: 'info',
        text:
          res.info ||
          'Reset instructions prepared. Use the local development code below to test Reset Password.',
      });
    }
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
            Enter your account email to request a password reset code.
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
              {loading ? 'Sending request...' : 'Request password reset'}
              <ArrowRight size={16} />
            </button>
          </form>

          {devCode && (
            <div
              style={{
                marginTop: 16,
                padding: 14,
                borderRadius: 12,
                background: '#f9fff0',
                border: '1px solid #a5df4b',
                fontSize: 13,
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: 4 }}>
                Local Dev Reset Code: <code>{devCode}</code>
              </div>
              <p style={{ margin: '0 0 10px', color: '#74796f', fontSize: 12 }}>
                In production, this code is emailed by the backend. Click below to test resetting
                your password now.
              </p>
              <Link
                to={`/reset-password?email=${encodeURIComponent(email.trim())}&code=${devCode}`}
                className="auth-link"
              >
                Continue to Reset Password →
              </Link>
            </div>
          )}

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
