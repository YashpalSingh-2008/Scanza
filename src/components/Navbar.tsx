import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUpRight, Menu, X } from 'lucide-react';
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
    const handleScroll = () => setScrolled(window.scrollY > 32);
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <nav
      className={`nav ${scrolled ? 'scrolled' : ''} ${open ? 'menu-open' : ''}`}
      aria-label="Primary navigation"
    >
      <div className="nav-in">
        <Link to="/" className="logo" onClick={() => setOpen(false)}>
          <ScanzaLogo size="sm" />
        </Link>

        <div className={`nav-links ${open ? 'open' : ''}`}>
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

          <Link to="/login" className="nav-login" onClick={() => setOpen(false)}>
            {isSignedIn ? 'Switch Role' : 'Login'}
          </Link>
        </div>

        <Link to={workspaceRoute} className="nav-demo" onClick={() => setOpen(false)}>
          {isSignedIn ? 'Open Workspace' : 'Get Started'}
          <ArrowUpRight size={15} />
        </Link>

        <button
          type="button"
          className="nav-toggle"
          aria-label="Toggle navigation"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
        >
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>
    </nav>
  );
}
