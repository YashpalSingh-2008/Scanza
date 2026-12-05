import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CreditCard,
  Info,
  MapPin,
  Sparkles,
} from 'lucide-react';
import { ScanzaLogo } from '../components/ScanzaLogo';
import { scanzaAuthService } from '../services/authService';
import { buildRestaurantRoute } from '../services/permissions';
import { computePlanPriceInr } from '../services/plansService';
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
    updateRestaurant,
    updateAuthSession,
    activateSubscription,
    getSubscriptionForRestaurant,
  } = useScanzaStore();

  const existingSub = getSubscriptionForRestaurant(activeRestaurant.id);
  const [step, setStep] = useState<1 | 2>(1);

  // Stage 1: Clean, minimal Restaurant Name + Restaurant Location ONLY
  const [restaurantName, setRestaurantName] = useState(
    activeRestaurant.onboardingCompleted ? activeRestaurant.name : ''
  );
  const [location, setLocation] = useState(
    activeRestaurant.location === 'Location Pending' ? '' : activeRestaurant.location
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Stage 2: Plan Selection & Subscription Activation
  const [billingCycle, setBillingCycle] = useState<BillingCycle>(
    existingSub?.billingCycle || 'monthly'
  );
  const [selectedPlanId, setSelectedPlanId] = useState<SubscriptionPlanId>(
    existingSub?.planId || 'growth'
  );

  useEffect(() => {
    document.title = 'Restaurant Onboarding · SCANZA';
  }, []);

  const nextSlug = useMemo(() => {
    if (!restaurantName.trim()) return activeRestaurant.slug;
    const candidate = toSlugPreview(restaurantName);
    const conflict = state.restaurants.some(
      (r) => r.id !== activeRestaurant.id && r.slug === candidate
    );
    return conflict ? `${candidate}-${activeRestaurant.id.slice(-3)}` : candidate;
  }, [restaurantName, activeRestaurant.id, activeRestaurant.slug, state.restaurants]);

  const handleSaveDetailsAndContinue = () => {
    if (!restaurantName.trim()) {
      setErrorMsg('Please enter your restaurant name.');
      return;
    }
    if (!location.trim()) {
      setErrorMsg('Please enter your restaurant city or location.');
      return;
    }
    setErrorMsg(null);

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
    if (state.authSession.email) {
      scanzaAuthService.updateDevAccountRestaurant(state.authSession.email, {
        restaurantName: restaurantName.trim(),
        restaurantSlug: nextSlug,
      });
    }

    setStep(2);
  };

  const handleActivatePlan = (startTrial: boolean) => {
    activateSubscription(activeRestaurant.id, selectedPlanId, billingCycle, startTrial);
    navigate(buildRestaurantRoute(nextSlug, 'res-dash'));
  };

  const activePlans = state.subscriptionPlans.filter((p) => p.active);

  return (
    <div className="auth-page">
      <header className="auth-header">
        <Link to="/" className="auth-brand">
          <ScanzaLogo size="md" subtitle="Workspace Setup" />
        </Link>
        <Link
          to={buildRestaurantRoute(activeRestaurant.slug, 'res-dash')}
          className="auth-back-link"
        >
          Go to Dashboard
        </Link>
      </header>

      <main className={`auth-shell ${step === 2 ? 'wide' : 'centered'}`}>
        <section className="auth-card">
          <div className="auth-steps" aria-label="Onboarding stages">
            <div className={`auth-step-pill ${step === 1 ? 'active' : 'done'}`}>
              1. Restaurant Details
            </div>
            <div className={`auth-step-pill ${step === 2 ? 'active' : ''}`}>
              2. Select &amp; Activate Plan
            </div>
          </div>

          {step === 1 ? (
            <>
              <h1 className="auth-card-title">Tell us about your restaurant</h1>
              <p className="auth-card-sub">
                Just two fields to spin up your isolated restaurant URL and dashboard. You can
                configure tables, menu categories, and QR standees inside your workspace next.
              </p>

              {errorMsg && (
                <div className="auth-notice is-error" role="alert">
                  <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{errorMsg}</span>
                </div>
              )}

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
                Your dedicated workspace URL will be:{' '}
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
                Activate a {state.platformSettings.defaultTrialDays}-day free trial or subscribe
                immediately to unlock table creation, menu builder, QR codes, and live customer
                ordering for <strong>{restaurantName.trim() || activeRestaurant.name}</strong>.
              </p>

              <div className="auth-notice is-info">
                <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  Local dev/demo billing mode: trial &amp; plan activation update local state
                  immediately without charging a live payment card.
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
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
                            <Check size={14} color="#006159" style={{ flexShrink: 0, marginTop: 2 }} />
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
                  onClick={() => setStep(1)}
                >
                  <ArrowLeft size={15} /> Back
                </button>

                <button
                  type="button"
                  className="auth-btn auth-btn-teal"
                  style={{ flex: 1, minWidth: 200 }}
                  onClick={() => handleActivatePlan(true)}
                  data-testid="start-trial-btn"
                >
                  <Sparkles size={16} />
                  Start {state.platformSettings.defaultTrialDays}-Day Free Trial
                </button>

                <button
                  type="button"
                  className="auth-btn"
                  style={{ flex: 1, minWidth: 220 }}
                  onClick={() => handleActivatePlan(false)}
                  data-testid="activate-paid-plan-btn"
                >
                  <CreditCard size={16} />
                  Activate Plan (Demo Checkout)
                </button>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
