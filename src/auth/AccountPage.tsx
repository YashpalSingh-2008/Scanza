import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Info, KeyRound, LogOut, Shield, User } from 'lucide-react';
import { ScanzaLogo } from '../components/ScanzaLogo';
import { scanzaAuthService } from '../services/authService';
import { getDefaultHomeRoute } from '../services/permissions';
import { profileService } from '../services/profileService';
import { useScanzaStore } from '../store/scanzaStore';
import './AuthPages.css';

export default function AccountPage() {
  const navigate = useNavigate();
  const {
    state,
    activeRestaurant,
    pendingInvitations,
    acceptPendingInvitation,
    rejectPendingInvitation,
    updateAuthSession,
    signOutDemo,
  } = useScanzaStore();
  const session = state.authSession;
  const sessionSlug =
    session.restaurantSlug ||
    state.restaurants.find((r) => r.id === session.restaurantId)?.slug ||
    activeRestaurant.slug;
  const workspaceHome = getDefaultHomeRoute(session.role, sessionSlug);

  const [name, setName] = useState(session.name);
  const [phone, setPhone] = useState(session.phone || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(
    null
  );

  useEffect(() => {
    document.title = 'Account & Session · SCANZA';
  }, []);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setNotice({ kind: 'error', text: 'Display name cannot be empty.' });
      return;
    }

    if (!session.isDemoSession && session.userId) {
      setSavingProfile(true);
      const res = await profileService.updateProfile(session.userId, {
        full_name: name.trim(),
        phone: phone.trim(),
      });
      setSavingProfile(false);
      if (!res.ok) {
        setNotice({ kind: 'error', text: res.error });
        return;
      }
    }

    updateAuthSession({ name: name.trim(), phone: phone.trim() });
    setNotice({ kind: 'success', text: 'Profile details updated.' });
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setNotice({ kind: 'error', text: 'New password must be at least 8 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setNotice({ kind: 'error', text: 'New passwords do not match.' });
      return;
    }

    if (session.isDemoSession) {
      setNotice({
        kind: 'error',
        text: 'Password updates require a real authenticated Supabase session.',
      });
      return;
    }

    setUpdatingPassword(true);
    const res = await scanzaAuthService.updatePassword(newPassword);
    setUpdatingPassword(false);
    if (!res.ok) {
      setNotice({ kind: 'error', text: res.error || 'Password change unavailable.' });
      return;
    }
    setNewPassword('');
    setConfirmPassword('');
    setNotice({ kind: 'success', text: 'Password updated via Supabase Auth.' });
  };

  return (
    <div className="auth-page">
      <header className="auth-header">
        <Link to={workspaceHome} className="auth-brand">
          <ScanzaLogo size="md" subtitle="Account & Security" />
        </Link>
        <Link to={workspaceHome} className="auth-back-link">
          <ArrowLeft size={14} /> Back to Workspace
        </Link>
      </header>

      <main className="auth-shell wide">
        <div className="auth-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
            <div>
              <h1 className="auth-card-title" style={{ marginBottom: 4 }}>
                Account &amp; Session Settings
              </h1>
              <p className="auth-card-sub" style={{ marginBottom: 0 }}>
                {activeRestaurant.name} · Role: <strong>{session.role}</strong>
              </p>
            </div>
            <button
              type="button"
              className="auth-btn auth-btn-secondary"
              style={{ width: 'auto', padding: '0 16px' }}
              onClick={() => {
                signOutDemo();
                navigate('/login', { replace: true });
              }}
            >
              <LogOut size={15} /> Sign Out
            </button>
          </div>

          {notice && (
            <div className={`auth-notice is-${notice.kind}`} role="status">
              <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{notice.text}</span>
            </div>
          )}

          {!session.isDemoSession && pendingInvitations.length > 0 && (
            <div className="auth-notice is-info" style={{ flexDirection: 'column', gap: 10 }}>
              <div style={{ fontWeight: 700 }}>
                Pending Workspace Invitations ({pendingInvitations.length})
              </div>
              {pendingInvitations.map((inv) => (
                <div
                  key={inv.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    flexWrap: 'wrap',
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'var(--color-surface)',
                    border: '1px solid var(--color-border)',
                  }}
                >
                  <div>
                    <strong>{inv.restaurantName}</strong> · Role: <strong>{inv.role}</strong>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="auth-btn auth-btn-teal"
                      style={{ width: 'auto', height: 32, padding: '0 12px', fontSize: 12.5 }}
                      onClick={async () => {
                        const res = await acceptPendingInvitation(inv.id);
                        if (!res.ok) {
                          setNotice({ kind: 'error', text: res.error || 'Could not accept invite.' });
                        } else {
                          navigate(getDefaultHomeRoute(inv.role, inv.restaurantSlug), { replace: true });
                        }
                      }}
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      className="auth-btn auth-btn-secondary"
                      style={{ width: 'auto', height: 32, padding: '0 10px', fontSize: 12.5 }}
                      onClick={() => void rejectPendingInvitation(inv.id)}
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="auth-grid-2" style={{ gap: 22 }}>
            <form onSubmit={handleSaveProfile}>
              <h2 style={{ fontSize: 16, margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: 7 }}>
                <User size={16} /> Profile Details
              </h2>
              <div className="auth-field">
                <label>Full Name</label>
                <input
                  className="auth-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="auth-field">
                <label>Email</label>
                <input className="auth-input" value={session.email} disabled />
              </div>
              <div className="auth-field">
                <label>Phone Number</label>
                <input
                  className="auth-input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98000 00000"
                />
              </div>
              <button type="submit" className="auth-btn" disabled={savingProfile}>
                <CheckCircle2 size={16} /> {savingProfile ? 'Saving...' : 'Save Profile'}
              </button>
            </form>

            <form onSubmit={handleChangePassword}>
              <h2 style={{ fontSize: 16, margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: 7 }}>
                <KeyRound size={16} /> Password Management
              </h2>
              <div className="auth-field">
                <label>New Password</label>
                <div className="auth-control">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className="auth-input with-right"
                    placeholder="Minimum 8 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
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
              </div>
              <div className="auth-field">
                <label>Confirm New Password</label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="auth-input"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
              <button
                type="submit"
                className="auth-btn auth-btn-secondary"
                disabled={updatingPassword}
              >
                {updatingPassword ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          </div>

          <div className="auth-security-note" style={{ marginTop: 22 }}>
            <Shield size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Active Session Metadata:</strong> Signed in as <b>{session.email}</b> (
              {session.role}) · Email verified: <b>{session.emailVerified ? 'Yes' : 'Pending'}</b>{' '}
              · Session expires:{' '}
              <b>
                {session.expiresAt ? new Date(session.expiresAt).toLocaleString() : 'Session-bound'}
              </b>
              .
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
