import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Home,
  Compass,
  MoveUpRight,
} from "lucide-react";
import "./NotFound.css";

export default function NotFound() {
  const navigate = useNavigate();

  return (
    <main className="sc-404">
      {/* Background */}
      <div className="sc-404-grid" />
      <div className="sc-404-noise" />

      {/* Glow */}
      <div className="sc-404-glow sc-404-glow-one" />
      <div className="sc-404-glow sc-404-glow-two" />

      {/* Top Navigation */}
      <header className="sc-404-header">
        <Link to="/" className="sc-404-brand">
          <div className="sc-404-logo">
            <span />
            <span />
            <span />
            <span />
          </div>

          <span>
            SCANZA<span className="sc-404-brand-dot">.</span>
          </span>
        </Link>

        <div className="sc-404-status">
          <span className="sc-404-status-dot" />
          SYSTEM OPERATIONAL
        </div>
      </header>

      {/* Main Content */}
      <section className="sc-404-content">
        {/* Left Content */}
        <div className="sc-404-text">
          <div className="sc-404-label">
            <Compass size={14} />
            LOST IN THE DIGITAL SPACE
          </div>

          <h1>
            This page
            <br />
            <span>doesn't exist.</span>
          </h1>

          <p className="sc-404-description">
            Looks like you've taken a wrong turn. The page you're looking
            for may have moved, been removed, or never existed in the
            first place.
          </p>

          <div className="sc-404-actions">
            <Link to="/" className="sc-404-home-button">
              <Home size={17} />
              <span>Back to homepage</span>
              <div className="sc-404-button-arrow">
                <ArrowRight size={17} />
              </div>
            </Link>

            <button
              className="sc-404-back-button"
              onClick={() => navigate(-1)}
            >
              <ArrowLeft size={16} />
              Go back
            </button>
          </div>

          <div className="sc-404-bottom-note">
            <span className="sc-404-bottom-line" />

            <span>
              SOMETIMES THE BEST ROUTE
              <br />
              IS A NEW BEGINNING.
            </span>
          </div>
        </div>

        {/* Right Visual */}
        <div className="sc-404-visual">
          {/* Rings */}
          <div className="sc-404-ring sc-404-ring-outer" />
          <div className="sc-404-ring sc-404-ring-middle" />
          <div className="sc-404-ring sc-404-ring-inner" />

          {/* Orbit */}
          <div className="sc-404-orbit">
            <div className="sc-404-orbit-dot" />
          </div>

          {/* Main 404 */}
          <div className="sc-404-number">
            <span>4</span>
            <div className="sc-404-zero">
              <div className="sc-404-zero-inner">
                <div className="sc-404-zero-core" />
              </div>
            </div>
            <span>4</span>
          </div>

          {/* Floating Labels */}
          <div className="sc-404-floating-label sc-404-label-top">
            <span className="sc-404-mini-dot" />
            PAGE NOT FOUND
          </div>

          <div className="sc-404-floating-label sc-404-label-bottom">
            <span>ERROR CODE</span>
            <strong>404</strong>
            <MoveUpRight size={14} />
          </div>

          {/* Crosshair */}
          <div className="sc-404-crosshair sc-404-crosshair-one" />
          <div className="sc-404-crosshair sc-404-crosshair-two" />

          {/* Corner Decorations */}
          <div className="sc-404-corner sc-404-corner-tl" />
          <div className="sc-404-corner sc-404-corner-tr" />
          <div className="sc-404-corner sc-404-corner-bl" />
          <div className="sc-404-corner sc-404-corner-br" />
        </div>
      </section>

      {/* Footer */}
      <footer className="sc-404-footer">
        <span>© 2026 SCANZA. ALL RIGHTS RESERVED.</span>

        <div className="sc-404-footer-center">
          <span>BUILT FOR RESTAURANTS.</span>
          <span className="sc-404-footer-dot">●</span>
          <span>MADE FOR PEOPLE.</span>
        </div>

        <Link to="/" className="sc-404-footer-link">
          Return to SCANZA
          <ArrowRight size={13} />
        </Link>
      </footer>
    </main>
  );
}