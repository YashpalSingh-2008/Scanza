import { Suspense, lazy, useEffect } from 'react';
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
} from 'react-router-dom';
import { ScanzaStoreProvider, useScanzaStore } from './store/scanzaStore';
import { buildRestaurantRoute, isSessionValid, type RestaurantWorkspaceLeaf } from './services/permissions';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { SupabaseConfigError } from './components/SupabaseConfigError';
import NotFound from './components/NotFound';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import { ProtectedRoute } from './components/ProtectedRoute';

// Public Marketing Pages (lazy-loaded route chunks; keeps Three.js 3D scenes isolated)
const Homepage = lazy(() => import('./Homepage'));
const Platform = lazy(() => import('./components/Platform'));
const Solution = lazy(() => import('./components/Solution'));
const HowItWorks = lazy(() => import('./components/Howitworks'));
const Pricing = lazy(() => import('./components/Pricing'));
const FaqPage = lazy(() => import('./components/FaqPage'));

// Authentication & Onboarding
const LoginPage = lazy(() => import('./auth/LoginPage'));
const SignupPage = lazy(() => import('./auth/SignupPage'));
const ForgotPasswordPage = lazy(() => import('./auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./auth/ResetPasswordPage'));
const VerifyEmailPage = lazy(() => import('./auth/VerifyEmailPage'));
const OnboardingPage = lazy(() => import('./auth/OnboardingPage'));
const AccountPage = lazy(() => import('./auth/AccountPage'));

// Platform Admin & Tenant Operational Interfaces
const PlatformAdminDashboard = lazy(() => import('./platform-admin/PlatformAdminDashboard'));
const CustomerMenuPage = lazy(() => import('./Menu/Menu'));
const RestaurantDashboard = lazy(() => import('./res-dash/RestaurantDashboard'));
const PaymentResultPage = lazy(() => import('./res-dash/PaymentResultPage'));
const KDS = lazy(() => import('./res-dash/kds'));
const WaiterDisplay = lazy(() => import('./waiter/WaiterDisplay'));
const StaffDisplay = lazy(() => import('./staff/StaffDisplay'));

function RouteLoadingFallback() {
  return (
    <div
      style={{
        minHeight: '60vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        background: 'var(--color-background)',
        color: 'var(--color-text-secondary)',
        fontFamily: 'var(--font-sans)',
        fontSize: 14,
        fontWeight: 600,
        padding: 24,
      }}
    >
      <div
        style={{
          width: 28,
          height: 28,
          borderRadius: '50%',
          border: '2.5px solid var(--color-border)',
          borderTopColor: 'var(--color-primary)',
        }}
        className="scz-spin"
      />
      <span>Loading SCANZA workspace...</span>
    </div>
  );
}

function ScrollManager() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const targetId = hash.substring(1);

      const timer = setTimeout(() => {
        const element = document.getElementById(targetId);

        if (element) {
          element.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
        }
      }, 100);

      return () => clearTimeout(timer);
    }

    window.scrollTo({
      top: 0,
      left: 0,
      behavior: 'instant' as ScrollBehavior,
    });
  }, [pathname, hash]);

  return null;
}

function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Navbar />
      <main>{children}</main>
      <Footer />
    </>
  );
}

function LegacyWorkspaceRedirect({ leaf }: { leaf: RestaurantWorkspaceLeaf }) {
  const location = useLocation();
  const { state, activeRestaurant, authLoading } = useScanzaStore();
  if (authLoading) {
    return <RouteLoadingFallback />;
  }
  const session = state.authSession;
  if (!isSessionValid(session)) {
    return <Navigate to="/login" replace />;
  }
  if (session.role === 'Platform Admin') {
    return <Navigate to="/platform-admin" replace />;
  }
  if (!session.isDemoSession && !session.restaurantId) {
    return <Navigate to="/onboarding" replace />;
  }
  const slug =
    session.restaurantSlug ||
    state.restaurants.find((r) => r.id === session.restaurantId)?.slug ||
    activeRestaurant.slug;
  return <Navigate to={`${buildRestaurantRoute(slug, leaf)}${location.search}`} replace />;
}

function App() {
  return (
    <AppErrorBoundary>
      <ScanzaStoreProvider>
        <SupabaseConfigError />
        <BrowserRouter>
          <ScrollManager />

          <AppErrorBoundary>
            <Suspense fallback={<RouteLoadingFallback />}>
              <Routes>
          {/* Public Marketing Website */}
          <Route
            path="/"
            element={
              <MainLayout>
                <Homepage />
              </MainLayout>
            }
          />
          <Route
            path="/platform"
            element={
              <MainLayout>
                <Platform />
              </MainLayout>
            }
          />
          <Route
            path="/solutions"
            element={
              <MainLayout>
                <Solution />
              </MainLayout>
            }
          />
          <Route path="/solution" element={<Navigate to="/solutions" replace />} />
          <Route
            path="/how-it-works"
            element={
              <MainLayout>
                <HowItWorks />
              </MainLayout>
            }
          />
          <Route path="/howitworks" element={<Navigate to="/how-it-works" replace />} />
          <Route
            path="/pricing"
            element={
              <MainLayout>
                <Pricing />
              </MainLayout>
            }
          />
          <Route
            path="/faq"
            element={
              <MainLayout>
                <FaqPage />
              </MainLayout>
            }
          />

          {/* Authentication & Onboarding */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/register" element={<Navigate to="/signup" replace />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route
            path="/onboarding"
            element={
              <ProtectedRoute route="/onboarding">
                <OnboardingPage />
              </ProtectedRoute>
            }
          />

          {/* Platform Admin SaaS Control Plane */}
          <Route
            path="/platform-admin"
            element={
              <ProtectedRoute route="/platform-admin">
                <PlatformAdminDashboard />
              </ProtectedRoute>
            }
          />

          {/* Clean Restaurant-Specific Operational & Customer Routes */}
          <Route
            path="/res/:restaurantSlug/res-dash"
            element={
              <ProtectedRoute route="/restaurant" requireTenantSlugMatch>
                <RestaurantDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/res/:restaurantSlug/waiter"
            element={
              <ProtectedRoute route="/waiter" requireTenantSlugMatch>
                <WaiterDisplay />
              </ProtectedRoute>
            }
          />
          <Route
            path="/res/:restaurantSlug/staff"
            element={
              <ProtectedRoute route="/staff" requireTenantSlugMatch>
                <StaffDisplay />
              </ProtectedRoute>
            }
          />
          <Route
            path="/res/:restaurantSlug/kds"
            element={
              <ProtectedRoute route="/restaurant/kds" requireTenantSlugMatch>
                <KDS />
              </ProtectedRoute>
            }
          />
          <Route
            path="/res/:restaurantSlug/account"
            element={
              <ProtectedRoute route="/account" requireTenantSlugMatch>
                <AccountPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/res/:restaurantSlug/payment-result"
            element={
              <ProtectedRoute route="/restaurant" requireTenantSlugMatch>
                <PaymentResultPage />
              </ProtectedRoute>
            }
          />

          {/* Customer QR Menu Routes (QR + table + active subscription validated inside CustomerMenuPage) */}
          <Route path="/res/:restaurantSlug/menu/:tableNumber" element={<CustomerMenuPage />} />
          <Route path="/res/:restaurantSlug/menu" element={<CustomerMenuPage />} />
          <Route path="/menu" element={<CustomerMenuPage />} />
          <Route path="/menu/:slug" element={<CustomerMenuPage />} />
          <Route path="/r/:slug/t/:table" element={<CustomerMenuPage />} />

          {/* Tenant-aware legacy redirects for backwards compatibility */}
          <Route path="/account" element={<LegacyWorkspaceRedirect leaf="account" />} />
          <Route path="/billing/result" element={<LegacyWorkspaceRedirect leaf="payment-result" />} />
          <Route path="/restaurant" element={<LegacyWorkspaceRedirect leaf="res-dash" />} />
          <Route path="/dashboard" element={<LegacyWorkspaceRedirect leaf="res-dash" />} />
          <Route path="/restaurant/kds" element={<LegacyWorkspaceRedirect leaf="kds" />} />
          <Route path="/waiter" element={<LegacyWorkspaceRedirect leaf="waiter" />} />
          <Route path="/staff" element={<LegacyWorkspaceRedirect leaf="staff" />} />

              {/* 404 Catch-All */}
              <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </AppErrorBoundary>
        </BrowserRouter>
      </ScanzaStoreProvider>
    </AppErrorBoundary>
  );
}

export default App;
