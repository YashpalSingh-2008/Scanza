import { useEffect } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  useLocation,
} from "react-router-dom";

// Pages
import Homepage from "./Homepage";
import Platform from "./components/Platform";
import Solution from "./components/Solution";
import HowItWorks from "./components/Howitworks";
import Pricing from "./components/Pricing";
import Login from "./components/Login";
import CustomerMenuPage from "./Menu/Menu";
import NotFound from "./components/NotFound";

// Components
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import RestaurantDashboard from "./res-dash/RestaurantDashboard";
import KDS from "./res-dash/kds";

/* =========================================
   SCROLL MANAGER
========================================= */

function ScrollManager() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const targetId = hash.substring(1);

      const timer = setTimeout(() => {
        const element = document.getElementById(targetId);

        if (element) {
          element.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }
      }, 100);

      return () => clearTimeout(timer);
    }

    window.scrollTo({
      top: 0,
      left: 0,
      behavior: "instant" as ScrollBehavior,
    });
  }, [pathname, hash]);

  return null;
}

/* =========================================
   WEBSITE LAYOUT
========================================= */

function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Navbar />
      <main>{children}</main>
      <Footer />
    </>
  );
}

/* =========================================
   APP
========================================= */

function App() {
  return (
    <BrowserRouter>
      <ScrollManager />

      <Routes>
        {/* Main Website Pages */}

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
          path="/solution"
          element={
            <MainLayout>
              <Solution />
            </MainLayout>
          }
        />

        <Route
          path="/howitworks"
          element={
            <MainLayout>
              <HowItWorks />
            </MainLayout>
          }
        />

        <Route
          path="/pricing"
          element={
            <MainLayout>
              <Pricing />
            </MainLayout>
          }
        />

        {/* Standalone Pages */}

        <Route path="/login" element={<Login />} />

        <Route path="/menu" element={<CustomerMenuPage />} />
        <Route path="/restaurant" element={<RestaurantDashboard />} />
        <Route path="/restaurant/kds" element={<KDS />} />

        {/* 404 Catch-All */}

        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;