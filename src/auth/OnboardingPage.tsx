import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  Info,
  MapPin,
  Sparkles,
} from 'lucide-react';
import { ScanzaLogo } from '../components/ScanzaLogo';
import { scanzaAuthService } from '../services/authService';
import { buildRestaurantRoute } from '../services/permissions';
import { computePlanPriceInr } from '../services/plansService';
import { restaurantService } from '../services/restaurantService';
import { useScanzaStore } from '../store/scanzaStore';
import type { BillingCycle, SubscriptionPlanId } from '../types/scanza';
import './AuthPages.css';

function toSlugPreview(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'your-restaurant'
  );
}

export default function OnboardingPage() {
  const navigate = useNavigate();
  const {
    state,
    activeRestaurant,
    pendingInvitations,
    acceptPendingInvitation,
    rejectPendingInvitation,
    updateRestaurant,
    updateAuthSession,
    activateSubscription,
    getSubscriptionForRestaurant,
    hydrateSupabaseUser,
  } = useScanzaStore();

  const isLiveSupabaseSession = state.authSession.signedIn && !state.authSession.isDemoSession;
  const [inviteBusy, setInviteBusy] = useState<string | null>(null);
  const existingSub = activeRestaurant.id ? getSubscriptionForRestaurant(activeRestaurant.id) : undefined;
  const [step, setStep] = useState<1 | 2>(1);

  const [restaurantName, setRestaurantName] = useState(
    activeRestaurant.onboardingCompleted ? activeRestaurant.name : ''
  );
  const [location, setLocation] = useState(
    activeRestaurant.location === 'Location Pending' ? '' : activeRestaurant.location
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [billingCycle, setBillingCycle] = useState<BillingCycle>(
    existingSub?.billingCycle || 'monthly'
  );
  const [selectedPlanId, setSelectedPlanId] = useState<SubscriptionPlanId>(
    existingSub?.planId || 'growth'
  );

  useEffect(() => {
    document.title = 'Restaurant Onboarding · SCANZA';
  }, []);

  // Prevent duplicate workspace creation on refresh if live user already onboarded
  useEffect(() => {
    if (isLiveSupabaseSession && state.authSession.restaurantId && activeRestaurant.onboardingCompleted) {
      navigate(buildRestaurantRoute(activeRestaurant.slug, 'res-dash'), { replace: true });
    }
  }, [
    isLiveSupabaseSession,
    state.authSession.restaurantId,
    activeRestaurant.onboardingCompleted,
    activeRestaurant.slug,
    navigate,
  ]);

  const nextSlug = useMemo(() => {
    if (!restaurantName.trim()) return activeRestaurant.slug || 'your-restaurant';
    const candidate = toSlugPreview(restaurantName);
    const conflict = state.restaurants.some(
      (r) => r.id !== activeRestaurant.id && r.slug === candidate
    );
    return conflict ? `${candidate}-new` : candidate;
  }, [restaurantName, activeRestaurant.id, activeRestaurant.slug, state.restaurants]);

  const handleSaveDetailsAndContinue = () => {
    if (!restaurantName.trim() || restaurantName.trim().length < 2) {
      setErrorMsg('Please enter your restaurant name (minimum 2 characters).');
      return;
    }
    if (!location.trim() || location.trim().length < 2) {
      setErrorMsg('Please enter your restaurant city or location.');
      return;
    }
    setErrorMsg(null);

    if (!isLiveSupabaseSession && activeRestaurant.id) {
      const monogram =
        restaurantName
          .trim()
          .split(' ')
          .filter(Boolean)
          .slice(0, 2)
          .map((p) => p[0].toUpperCase())
          .join('') || 'SC';

      updateRestaurant(activeRestaurant.id, {
        name: restaurantName.trim(),
        slug: nextSlug,
        monogram,
        location: location.trim(),
        address: location.trim(),
        onboardingCompleted: true,
      });

      updateAuthSession({
        restaurantName: restaurantName.trim(),
        restaurantSlug: nextSlug,
      });
    }

    setStep(2);
  };

  const handleStartTrial = async () => {
    if (submitting) return;

    if (!isLiveSupabaseSession) {
      activateSubscription(activeRestaurant.id, selectedPlanId, billingCycle, true);
      navigate(buildRestaurantRoute(nextSlug, 'res-dash'));
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    const res = await restaurantService.createRestaurantOnboarding({
      name: restaurantName,
      location,
      planSlug: selectedPlanId,
      billingCycle,
    });

    if (!res.ok) {
      setSubmitting(false);
      setErrorMsg(res.error);
      return;
    }

    const user = await scanzaAuthService.getCurrentUser();
    if (user) {
      await hydrateSupabaseUser(user, true);
    }

    setSubmitting(false);
    navigate(buildRestaurantRoute(res.data.restaurant.slug, 'res-dash'), { replace: true });
  };

  const activePlans = useMemo(
    () =>
      [...state.subscriptionPlans]
        .filter((p) => p.active && !p.archivedAt && p.isPublic !== false)
        .sort((a, b) => a.displayOrder - b.displayOrder || a.monthlyPriceInr - b.monthlyPriceInr),
    [state.subscriptionPlans]
  );

  const selectedPlanCfg = useMemo(
    () => activePlans.find((p) => p.id === selectedPlanId) || activePlans[0],
    [activePlans, selectedPlanId]
  );

  return (
    <div className="auth-page">
      <header className="auth-header">
        <Link to="/" className="auth-brand">
          <ScanzaLogo size="md" subtitle="Workspace Setup" />
        </Link>
        {activeRestaurant.slug && (
          <Link
            to={buildRestaurantRoute(activeRestaurant.slug, 'res-dash')}
            className="auth-back-link"
          >
            Go to Dashboard
          </Link>
        )}
      </header>

      <main className={`auth-shell ${step === 2 ? 'wide' : 'centered'}`}>
        <section className="auth-card">
          <div className="auth-steps" aria-label="Onboarding stages">
            <div className={`auth-step-pill ${step === 1 ? 'active' : 'done'}`}>
              1. Restaurant Details
            </div>
            <div className={`auth-step-pill ${step === 2 ? 'active' : ''}`}>
              2. Select Plan &amp; Launch Trial
            </div>
          </div>

          {errorMsg && (
            <div className="auth-notice is-error" role="alert">
              <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{errorMsg}</span>
            </div>
          )}

          {isLiveSupabaseSession && pendingInvitations.length > 0 && (
            <div className="auth-notice is-info" style={{ flexDirection: 'column', gap: 10 }}>
              <div style={{ fontWeight: 700 }}>
                Pending Restaurant Team Invitations ({pendingInvitations.length})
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
                    <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                      Invited by {inv.invitedByName || 'Management'} · Zone: {inv.zone}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="auth-btn auth-btn-teal"
                      style={{ width: 'auto', height: 34, padding: '0 14px', fontSize: 12.5 }}
                      disabled={inviteBusy === inv.id}
                      onClick={async () => {
                        setInviteBusy(inv.id);
                        setErrorMsg(null);
                        const res = await acceptPendingInvitation(inv.id);
                        setInviteBusy(null);
                        if (!res.ok) {
                          setErrorMsg(res.error || 'Could not accept invitation.');
                          return;
                        }
                        navigate(buildRestaurantRoute(inv.restaurantSlug, 'res-dash'), { replace: true });
                      }}
                    >
                      {inviteBusy === inv.id ? 'Joining...' : 'Accept Invite'}
                    </button>
                    <button
                      type="button"
                      className="auth-btn auth-btn-secondary"
                      style={{ width: 'auto', height: 34, padding: '0 12px', fontSize: 12.5 }}
                      disabled={inviteBusy === inv.id}
                      onClick={async () => {
                        setInviteBusy(inv.id);
                        await rejectPendingInvitation(inv.id);
                        setInviteBusy(null);
                      }}
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {step === 1 ? (
            <>
              <h1 className="auth-card-title">Tell us about your restaurant</h1>
              <p className="auth-card-sub">
                Enter your restaurant name and city to provision your tenant workspace, owner
                membership, and dedicated dashboard URL.
              </p>

              <div className="auth-field">
                <label htmlFor="onb-rest-name">Restaurant Name</label>
                <div className="auth-control">
                  <Building2 size={16} className="auth-control-icon" />
                  <input
                    id="onb-rest-name"
                    type="text"
                    className="auth-input with-icon"
                    placeholder="e.g., Saffron Courtyard Bistro"
                    value={restaurantName}
                    onChange={(e) => setRestaurantName(e.target.value)}
                  />
                </div>
              </div>

              <div className="auth-field">
                <label htmlFor="onb-rest-loc">Restaurant Location</label>
                <div className="auth-control">
                  <MapPin size={16} className="auth-control-icon" />
                  <input
                    id="onb-rest-loc"
                    type="text"
                    className="auth-input with-icon"
                    placeholder="e.g., Koregaon Park, Pune"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                  />
                </div>
              </div>

              <div className="onb-slug-preview">
                Your dedicated workspace URL preview:{' '}
                <strong>/res/{nextSlug}/res-dash</strong>
              </div>

              <button
                type="button"
                className="auth-btn"
                onClick={handleSaveDetailsAndContinue}
              >
                Continue to Plan Selection
                <ArrowRight size={16} />
              </button>
            </>
          ) : (
            <>
              <h1 className="auth-card-title">Select your SCANZA plan</h1>
              <p className="auth-card-sub">
                Provision your{' '}
                {selectedPlanCfg?.trialEnabled && (selectedPlanCfg?.trialDays ?? 0) > 0
                  ? `${selectedPlanCfg.trialDays}-day free trial`
                  : `${selectedPlanCfg?.name || 'SCANZA'} workspace`}{' '}
                in PostgreSQL to unlock table setup, menu builder, QR codes, and live customer
                ordering for <strong>{restaurantName.trim() || activeRestaurant.name}</strong>.
              </p>

              <div className="auth-notice is-info">
                <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  {selectedPlanCfg?.trialEnabled && (selectedPlanCfg?.trialDays ?? 0) > 0
                    ? `Your ${selectedPlanCfg.name} workspace starts with a verified ${selectedPlanCfg.trialDays}-day trial. You can activate paid Razorpay billing, add-ons, or switch plans anytime in Account & Subscription.`
                    : `This plan requires activating Razorpay payment inside Account & Subscription after workspace creation.`}
                </span>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <div className="onb-billing-toggle" role="group" aria-label="Billing cycle">
                  <button
                    type="button"
                    className={`onb-billing-btn ${billingCycle === 'monthly' ? 'active' : ''}`}
                    onClick={() => setBillingCycle('monthly')}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    className={`onb-billing-btn ${billingCycle === 'annual' ? 'active' : ''}`}
                    onClick={() => setBillingCycle('annual')}
                  >
                    Annual (Save 20%)
                  </button>
                </div>
              </div>

              <div className="onb-plans-grid">
                {activePlans.map((plan) => {
                  const selected = selectedPlanId === plan.id;
                  const price = computePlanPriceInr(plan.id, billingCycle, state.subscriptionPlans);
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      className={`onb-plan-card ${selected ? 'selected' : ''}`}
                      onClick={() => setSelectedPlanId(plan.id)}
                      data-testid={`onb-plan-${plan.id}`}
                    >
                      {plan.highlighted && <span className="onb-plan-badge">Most Popular</span>}
                      <div>
                        <strong style={{ fontSize: 16, display: 'block', color: 'var(--scz-text)' }}>
                          {plan.name}
                        </strong>
                        <span style={{ fontSize: 12, color: 'var(--scz-text-secondary)' }}>
                          {plan.tagline}
                        </span>
                      </div>
                      <div className="onb-plan-price">
                        ₹{price.toLocaleString('en-IN')}
                        <small>/{billingCycle === 'annual' ? 'yr' : 'mo'}</small>
                      </div>
                      <ul className="onb-plan-features">
                        {plan.features.map((feat) => (
                          <li key={feat}>
                            <Check size={14} color="var(--color-teal, #234E4B)" style={{ flexShrink: 0, marginTop: 2 }} />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  className="auth-btn auth-btn-secondary"
                  style={{ width: 'auto', padding: '0 18px' }}
                  disabled={submitting}
                  onClick={() => setStep(1)}
                >
                  <ArrowLeft size={15} /> Back
                </button>

                <button
                  type="button"
                  className="auth-btn auth-btn-teal"
                  style={{ flex: 1, minWidth: 240 }}
                  disabled={submitting}
                  onClick={() => void handleStartTrial()}
                  data-testid="start-trial-btn"
                >
                  <Sparkles size={16} />
                  {submitting
                    ? 'Creating Workspace...'
                    : selectedPlanCfg?.trialEnabled && (selectedPlanCfg?.trialDays ?? 0) > 0
                      ? `Create Workspace & Start ${selectedPlanCfg.trialDays}-Day Trial`
                      : `Create Workspace (${selectedPlanCfg?.name || 'Plan'})`}
                </button>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
