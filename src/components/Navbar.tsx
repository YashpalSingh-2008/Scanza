import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowUpRight, Menu, X } from "lucide-react";
import "./Navbar.css";

/*
  Navbar links.
  - A path ("/platform") opens a page.
  - A path with a hash ("/#ecosystem") opens a page and scrolls to a section
    (App.tsx > ScrollManager does the scrolling).
  To add a page to the navbar, add one entry here and one <Route> in App.tsx.
*/
const LINKS = [
  { label: "Platform", to: "/platform" },
  { label: "Solutions", to: "/solution" },
  { label: "How it works", to: "/howitworks" },
  { label: "Pricing", to: "/pricing" },
];

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 40);
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Close the mobile menu whenever the route or hash changes.
  useEffect(() => {
    setOpen(false);
  }, [location]);

  return (
    <nav className={`nav ${scrolled ? "scrolled" : ""} ${open ? "menu-open" : ""}`}>
      <div className="nav-in">
        <Link to="/" className="logo">
          <span className="logo-mark" />
          <span className="logo-text">SCANZA</span>
        </Link>

        <div className={`nav-links ${open ? "open" : ""}`}>
          {LINKS.map(({ label, to }) => (
            <Link
              key={label}
              to={to}
              aria-current={to === location.pathname ? "page" : undefined}
              onClick={() => setOpen(false)}
            >
              {label}
            </Link>
          ))}

          <Link to="/login" className="nav-login" onClick={() => setOpen(false)}>
            Login
          </Link>
        </div>

        <Link to="/#cta" className="nav-demo">
          Book a demo
          <ArrowUpRight size={15} />
        </Link>

        <button
          className="nav-toggle"
          aria-label="Toggle navigation"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>
    </nav>
  );
}