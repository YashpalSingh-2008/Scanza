import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Compass, Home } from 'lucide-react';
import { ScanzaLogo } from './ScanzaLogo';
import { buildRestaurantRoute } from '../services/permissions';
import { buildTableQrPath } from '../services/qrService';
import './NotFound.css';

export default function NotFound() {
  const navigate = useNavigate();

  return (
    <main className="sc-404">
      <header className="sc-404-header">
        <Link to="/" className="sc-404-brand">
          <ScanzaLogo size="sm" />
        </Link>

        <div className="sc-404-status">
          <span className="sc-404-status-dot" />
          SYSTEM OPERATIONAL
        </div>
      </header>

      <section className="sc-404-content">
        <div className="sc-404-text">
          <div className="sc-404-label">
            <Compass size={14} />
            404 · PAGE NOT FOUND
          </div>

          <h1>
            This page
            <br />
            <span>doesn&apos;t exist.</span>
          </h1>

          <p className="sc-404-description">
            The route you entered may have moved or doesn&apos;t exist. Return to the SCANZA
            homepage or jump directly into a valid workspace.
          </p>

          <div className="sc-404-actions">
            <Link to="/" className="sc-404-home-button">
              <Home size={16} />
              <span>Back to homepage</span>
              <ArrowRight size={16} />
            </Link>

            <button
              type="button"
              className="sc-404-back-button"
              onClick={() => navigate(-1)}
            >
              <ArrowLeft size={16} />
              Go back
            </button>
          </div>
        </div>

        <div className="sc-404-card">
          <div className="sc-404-code">404</div>
          <p className="sc-404-card-sub">Quick destinations</p>
          <div className="sc-404-links">
            <Link to={buildTableQrPath('the-punjab-house', 'T-05')}>
              <span>Customer QR Menu</span>
              <ArrowRight size={14} />
            </Link>
            <Link to={buildRestaurantRoute('the-punjab-house', 'res-dash')}>
              <span>Restaurant Dashboard</span>
              <ArrowRight size={14} />
            </Link>
            <Link to={buildRestaurantRoute('the-punjab-house', 'kds')}>
              <span>Kitchen Display System</span>
              <ArrowRight size={14} />
            </Link>
            <Link to="/faq">
              <span>Frequently Asked Questions</span>
              <ArrowRight size={14} />
            </Link>
            <Link to="/login">
              <span>Sign In / Registration</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </section>

      <footer className="sc-404-footer">
        <span>© {new Date().getFullYear()} SCANZA. All rights reserved.</span>
        <Link to="/" className="sc-404-footer-link">
          Return to SCANZA <ArrowRight size={13} />
        </Link>
      </footer>
    </main>
  );
}
