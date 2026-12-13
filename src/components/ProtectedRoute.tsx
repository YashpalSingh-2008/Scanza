import type { ReactNode } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, LogOut, ShieldAlert } from 'lucide-react';
import {
  canAccessRoute,
  getDefaultHomeRoute,
  isSessionValid,
  validateTenantSlugAccess,
  type ProtectedAppRoute,
} from '../services/permissions';
import { useScanzaStore } from '../store/scanzaStore';

interface ProtectedRouteProps {
  route: ProtectedAppRoute;
  requireTenantSlugMatch?: boolean;
  children: ReactNode;
}

export function ProtectedRoute({
  route,
  requireTenantSlugMatch = false,
  children,
}: ProtectedRouteProps) {
  const { state, activeRestaurant, isExplicitLogout, authLoading, signOutDemo } = useScanzaStore();
  const location = useLocation();
  const params = useParams<{ restaurantSlug?: string }>();
  const session = state.authSession;

  if (authLoading && !(session.signedIn && session.isDemoSession)) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--color-background)',
          color: 'var(--color-text-secondary)',
          fontFamily: 'var(--font-sans)',
          fontSize: 14,
          fontWeight: 600,
        }}
      >
        Verifying workspace session...
      </div>
    );
  }

  if (!session.signedIn) {
    // Explicit logout must land directly on /login without ?redirect= race
    if (isExplicitLogout) {
      return <Navigate to="/login" replace />;
    }
    const redirect = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }

  if (!isSessionValid(session)) {
    signOutDemo();
    const redirect = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?reason=expired&redirect=${redirect}`} replace />;
  }

  // Verified Supabase owner who hasn't created a restaurant yet goes to Onboarding
  if (
    !session.isDemoSession &&
    session.role === 'Owner' &&
    !session.restaurantId &&
    route !== '/onboarding' &&
    route !== '/account'
  ) {
    return <Navigate to="/onboarding" replace />;
  }

  const sessionSlug =
    session.restaurantSlug ||
    state.restaurants.find((r) => r.id === session.restaurantId)?.slug ||
    activeRestaurant.slug;

  if (
    !canAccessRoute(session, route) ||
    (route === '/platform-admin' && !session.isDemoSession && !session.emailVerified)
  ) {
    const homeRoute = getDefaultHomeRoute(session.role, sessionSlug);
    return (
      <div
        style={{
          minHeight: '100vh',
          background: 'var(--color-background)',
          color: 'var(--color-text-primary)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          fontFamily: 'var(--font-sans)',
        }}
      >
        <div
          style={{
            maxWidth: 480,
            width: '100%',
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: 18,
            padding: 28,
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: 'var(--color-danger-soft)',
              border: '1px solid var(--color-danger-border)',
              color: 'var(--color-danger)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 16,
            }}
          >
            <ShieldAlert size={22} />
          </div>

          <h1 style={{ margin: '0 0 8px', fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>
            Access Restricted
          </h1>
          <p style={{ margin: '0 0 18px', fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.55 }}>
            Your signed-in role (<strong>{session.role}</strong>) does not have permission to open{' '}
            <code>{location.pathname}</code>.
          </p>

          <div
            style={{
              padding: 12,
              borderRadius: 10,
              background: 'var(--color-background-secondary)',
              border: '1px solid var(--color-border)',
              fontSize: 12.5,
              color: 'var(--color-text-secondary)',
              marginBottom: 20,
            }}
          >
            Strict role &amp; tenant isolation is enforced across routes and state selectors.
            Production deployments must also enforce authorization server-side.
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link
              to={homeRoute}
              className="scz-btn scz-btn--md scz-btn--primary"
              style={{ flex: 1, minWidth: 160 }}
            >
              <ArrowLeft size={15} />
              Go to My Workspace
            </Link>

            <button
              type="button"
              onClick={signOutDemo}
              className="scz-btn scz-btn--md"
            >
              <LogOut size={15} />
              Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Enforce strict multi-tenant restaurant boundary on /res/:restaurantSlug/... routes
  if (requireTenantSlugMatch) {
    const check = validateTenantSlugAccess(session, params.restaurantSlug, state.restaurants);
    if (!check.ok) {
      const homeRoute = getDefaultHomeRoute(session.role, sessionSlug);
      return (
        <div
          style={{
            minHeight: '100vh',
            background: 'var(--color-background)',
            color: 'var(--color-text-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            fontFamily: 'var(--font-sans)',
          }}
        >
          <div
            style={{
              maxWidth: 490,
              width: '100%',
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: 18,
              padding: 28,
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                background: 'var(--color-danger-soft)',
                border: '1px solid var(--color-danger-border)',
                color: 'var(--color-danger)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 16,
              }}
            >
              <ShieldAlert size={22} />
            </div>

            <h1 style={{ margin: '0 0 8px', fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>
              {check.reason === 'not-found' ? 'Restaurant Workspace Not Found' : 'Tenant Isolation Enforced'}
            </h1>
            <p style={{ margin: '0 0 18px', fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.55 }}>
              {check.reason === 'not-found' ? (
                <>
                  No restaurant matches <code>{params.restaurantSlug}</code>.
                </>
              ) : (
                <>
                  You are signed into <strong>{session.restaurantName}</strong> ({session.role}) and cannot
                  access another restaurant&apos;s workspace (
                  <strong>{check.targetRestaurant?.name || params.restaurantSlug}</strong>).
                </>
              )}
            </p>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Link
                to={homeRoute}
                className="scz-btn scz-btn--md scz-btn--primary"
                style={{ flex: 1, minWidth: 180 }}
              >
                <ArrowLeft size={15} />
                Return to {session.role === 'Platform Admin' ? 'Platform Admin' : session.restaurantName}
              </Link>
              <button
                type="button"
                onClick={signOutDemo}
                className="scz-btn scz-btn--md"
              >
                <LogOut size={15} />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      );
    }
  }

  return <>{children}</>;
}
