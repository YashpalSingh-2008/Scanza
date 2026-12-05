import { useEffect } from 'react';
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
} from 'react-router-dom';
import { ScanzaStoreProvider, useScanzaStore } from './store/scanzaStore';
import { buildRestaurantRoute, isSessionValid, type RestaurantWorkspaceLeaf } from './services/permissions';

// Public Marketing Pages
import Homepage from './Homepage';
import Platform from './components/Platform';
import Solution from './components/Solution';
import HowItWorks from './components/Howitworks';
import Pricing from './components/Pricing';
import FaqPage from './components/FaqPage';
import NotFound from './components/NotFound';
import Navbar from './components/Navbar';
import Footer from './components/Footer';

// Authentication & Onboarding
import LoginPage from './auth/LoginPage';
import SignupPage from './auth/SignupPage';
import ForgotPasswordPage from './auth/ForgotPasswordPage';
import ResetPasswordPage from './auth/ResetPasswordPage';
import VerifyEmailPage from './auth/VerifyEmailPage';
import OnboardingPage from './auth/OnboardingPage';
import AccountPage from './auth/AccountPage';
import { ProtectedRoute } from './components/ProtectedRoute';

// Platform Admin & Tenant Operational Interfaces
import PlatformAdminDashboard from './platform-admin/PlatformAdminDashboard';
import CustomerMenuPage from './Menu/Menu';
import RestaurantDashboard from './res-dash/RestaurantDashboard';
import KDS from './res-dash/kds';
import WaiterDisplay from './waiter/WaiterDisplay';
import StaffDisplay from './staff/StaffDisplay';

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
  const { state, activeRestaurant } = useScanzaStore();
  const session = state.authSession;
  if (!isSessionValid(session)) {
    return <Navigate to="/login" replace />;
  }
  if (session.role === 'Platform Admin') {
    return <Navigate to="/platform-admin" replace />;
  }
  const slug =
    session.restaurantSlug ||
    state.restaurants.find((r) => r.id === session.restaurantId)?.slug ||
    activeRestaurant.slug;
  return <Navigate to={buildRestaurantRoute(slug, leaf)} replace />;
}

function App() {
  return (
    <ScanzaStoreProvider>
      <BrowserRouter>
        <ScrollManager />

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

          {/* Customer QR Menu Routes (QR + table + active subscription validated inside CustomerMenuPage) */}
          <Route path="/res/:restaurantSlug/menu/:tableNumber" element={<CustomerMenuPage />} />
          <Route path="/res/:restaurantSlug/menu" element={<CustomerMenuPage />} />
          <Route path="/menu" element={<CustomerMenuPage />} />
          <Route path="/menu/:slug" element={<CustomerMenuPage />} />
          <Route path="/r/:slug/t/:table" element={<CustomerMenuPage />} />

          {/* Tenant-aware legacy redirects for backwards compatibility */}
          <Route path="/account" element={<LegacyWorkspaceRedirect leaf="account" />} />
          <Route path="/restaurant" element={<LegacyWorkspaceRedirect leaf="res-dash" />} />
          <Route path="/dashboard" element={<LegacyWorkspaceRedirect leaf="res-dash" />} />
          <Route path="/restaurant/kds" element={<LegacyWorkspaceRedirect leaf="kds" />} />
          <Route path="/waiter" element={<LegacyWorkspaceRedirect leaf="waiter" />} />
          <Route path="/staff" element={<LegacyWorkspaceRedirect leaf="staff" />} />

          {/* 404 Catch-All */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </ScanzaStoreProvider>
  );
}

export default App;
