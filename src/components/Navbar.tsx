import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUpRight, LogIn, Menu, X } from 'lucide-react';
import { ScanzaLogo } from './ScanzaLogo';
import { getDefaultHomeRoute, isSessionValid } from '../services/permissions';
import { useScanzaStore } from '../store/scanzaStore';
import './Navbar.css';

const LINKS = [
  { label: 'Platform', to: '/platform' },
  { label: 'Solutions', to: '/solutions' },
  { label: 'How it works', to: '/how-it-works' },
  { label: 'Pricing', to: '/pricing' },
  { label: 'FAQ', to: '/faq' },
];

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();
  const navRef = useRef<HTMLElement>(null);
  const { state, activeRestaurant } = useScanzaStore();

  const isSignedIn = isSessionValid(state.authSession);
  const sessionSlug =
    state.authSession.restaurantSlug ||
    state.restaurants.find((r) => r.id === state.authSession.restaurantId)?.slug ||
    activeRestaurant.slug;

  const workspaceRoute = isSignedIn
    ? getDefaultHomeRoute(state.authSession.role, sessionSlug)
    : '/signup';

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 24);
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Close mobile menu on Escape or outside click
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  return (
    <nav
      ref={navRef}
      className={`nav ${scrolled ? 'scrolled' : ''} ${open ? 'menu-open' : ''}`}
      aria-label="Primary navigation"
    >
      <div className="nav-in">
        <Link to="/" className="logo" onClick={() => setOpen(false)}>
          <ScanzaLogo size="sm" />
        </Link>

        <div id="primary-nav-links" className={`nav-links ${open ? 'open' : ''}`}>
          {LINKS.map(({ label, to }) => (
            <Link
              key={label}
              to={to}
              aria-current={to === location.pathname ? 'page' : undefined}
              onClick={() => setOpen(false)}
            >
              {label}
            </Link>
          ))}
          <Link to="/login" className="nav-login nav-login-mobile" onClick={() => setOpen(false)}>
            <LogIn size={15} />
            <span>{isSignedIn ? 'Switch Role' : 'Login'}</span>
          </Link>
        </div>

        <div className="nav-actions">
          <Link to="/login" className="nav-login-btn" onClick={() => setOpen(false)}>
            {isSignedIn ? 'Switch Role' : 'Login'}
          </Link>

          <Link to={workspaceRoute} className="nav-demo" onClick={() => setOpen(false)}>
            <span>{isSignedIn ? 'Open Workspace' : 'Get Started'}</span>
            <ArrowUpRight size={15} className="arrow-icon" />
          </Link>

          <button
            type="button"
            className="nav-toggle"
            aria-label="Toggle navigation"
            aria-expanded={open}
            aria-controls="primary-nav-links"
            onClick={() => setOpen((prev) => !prev)}
          >
            {open ? <X size={19} /> : <Menu size={19} />}
          </button>
        </div>
      </div>
    </nav>
  );
}
