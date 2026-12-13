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
          background: 'var(--color-background, #E9DFDA)',
          color: 'var(--color-teal, #234E4B)',
          fontFamily: 'var(--scz-font)',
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
          background: 'var(--color-background, #E9DFDA)',
          color: 'var(--color-text-primary, #234E4B)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          fontFamily: 'var(--scz-font)',
        }}
      >
        <div
          style={{
            maxWidth: 480,
            width: '100%',
            background: 'var(--color-surface, #FAF7F5)',
            border: '1px solid var(--color-border, #CBBDB6)',
            borderRadius: 18,
            padding: 28,
            boxShadow: 'var(--scz-shadow-md)',
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: 'var(--color-coral-tint, #F6E4DE)',
              border: '1px solid var(--color-coral-border)',
              color: 'var(--color-coral-deep, #9E3419)',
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
          <p style={{ margin: '0 0 18px', fontSize: 14, color: 'var(--scz-text-secondary)', lineHeight: 1.55 }}>
            Your signed-in role (<strong>{session.role}</strong>) does not have permission to open{' '}
            <code>{location.pathname}</code>.
          </p>

          <div
            style={{
              padding: 12,
              borderRadius: 10,
              background: 'var(--color-surface-muted, #F3ECE8)',
              border: '1px solid var(--scz-teal-border)',
              fontSize: 12.5,
              color: 'var(--scz-teal)',
              marginBottom: 20,
            }}
          >
            Strict role &amp; tenant isolation is enforced across routes and state selectors.
            Production deployments must also enforce authorization server-side.
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link
              to={homeRoute}
              style={{
                flex: 1,
                minWidth: 160,
                height: 42,
                borderRadius: 10,
                background: 'var(--color-coral, #EC6745)',
                border: '1px solid var(--color-coral-border)',
                color: 'var(--color-coral-ink, #FAF7F5)',
                fontWeight: 700,
                fontSize: 13.5,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              <ArrowLeft size={15} />
              Go to My Workspace
            </Link>

            <button
              type="button"
              onClick={signOutDemo}
              style={{
                height: 42,
                padding: '0 16px',
                borderRadius: 10,
                background: 'var(--color-surface, #FAF7F5)',
                border: '1px solid var(--color-border-strong)',
                color: 'var(--color-teal, #234E4B)',
                fontWeight: 600,
                fontSize: 13.5,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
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
            background: 'var(--color-background, #E9DFDA)',
            color: 'var(--color-text-primary, #234E4B)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            fontFamily: 'var(--scz-font)',
          }}
        >
          <div
            style={{
              maxWidth: 490,
              width: '100%',
              background: 'var(--color-surface, #FAF7F5)',
              border: '1px solid var(--color-border, #CBBDB6)',
              borderRadius: 18,
              padding: 28,
              boxShadow: 'var(--scz-shadow-md)',
            }}
          >
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                background: 'var(--color-coral-tint, #F6E4DE)',
                border: '1px solid var(--color-coral-border)',
                color: 'var(--color-coral-deep, #9E3419)',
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
            <p style={{ margin: '0 0 18px', fontSize: 14, color: 'var(--scz-text-secondary)', lineHeight: 1.55 }}>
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
                style={{
                  flex: 1,
                  minWidth: 180,
                  height: 42,
                  borderRadius: 10,
                  background: 'var(--color-teal, #234E4B)',
                  color: 'var(--color-teal-ink, #FAF7F5)',
                  fontWeight: 700,
                  fontSize: 13.5,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <ArrowLeft size={15} />
                Return to {session.role === 'Platform Admin' ? 'Platform Admin' : session.restaurantName}
              </Link>
              <button
                type="button"
                onClick={signOutDemo}
                style={{
                  height: 42,
                  padding: '0 16px',
                  borderRadius: 10,
                  background: 'var(--color-surface, #FAF7F5)',
                  border: '1px solid var(--color-border-strong)',
                  color: 'var(--color-text-primary, #234E4B)',
                  fontWeight: 600,
                  fontSize: 13.5,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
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
