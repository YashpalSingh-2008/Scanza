import { Link } from 'react-router-dom';
import { Clock } from 'lucide-react';
import { ScanzaLogo } from './ScanzaLogo';
import { buildRestaurantRoute } from '../services/permissions';
import { buildTableQrPath } from '../services/qrService';
import { useScanzaStore } from '../store/scanzaStore';
import './Footer.css';

export default function Footer() {
  const { activeRestaurant } = useScanzaStore();
  const slug = activeRestaurant.slug;
  const demoQrPreview = buildTableQrPath(slug, activeRestaurant.defaultTableNumber || 'T-05');

  const columns: { title: string; links: { label: string; to: string }[] }[] = [
    {
      title: 'Platform',
      links: [
        { label: 'Platform overview', to: '/platform' },
        { label: 'Solutions', to: '/solutions' },
        { label: 'How it works', to: '/how-it-works' },
        { label: 'Pricing & Plans', to: '/pricing' },
        { label: 'FAQ', to: '/faq' },
      ],
    },
    {
      title: 'Workspaces',
      links: [
        { label: 'Customer QR Preview', to: demoQrPreview },
        { label: 'Restaurant Dashboard', to: buildRestaurantRoute(slug, 'res-dash') },
        { label: 'Waiter Display', to: buildRestaurantRoute(slug, 'waiter') },
        { label: 'Staff Operations', to: buildRestaurantRoute(slug, 'staff') },
        { label: 'Kitchen Display (KDS)', to: buildRestaurantRoute(slug, 'kds') },
      ],
    },
    {
      title: 'Account & Governance',
      links: [
        { label: 'Sign in', to: '/login' },
        { label: 'Create account', to: '/signup' },
        { label: 'Platform Admin', to: '/platform-admin' },
      ],
    },
  ];

  return (
    <footer className="footer">
      <div className="foot-in">
        <div className="foot-brand">
          <Link to="/" className="logo">
            <ScanzaLogo variant="dark" size="md" />
          </Link>
          <p>
            A unified restaurant operating system connecting dining guests, kitchen display,
            waiters, staff shifts, and management.
          </p>
        </div>

        {columns.map((col) => (
          <div key={col.title} className="foot-col">
            <h4>{col.title}</h4>
            {col.links.map((l) => (
              <Link key={l.label} to={l.to}>
                {l.label}
              </Link>
            ))}
          </div>
        ))}

        <div className="foot-col">
          <h4>Contact</h4>
          <a href="mailto:hello@scanza.in">hello@scanza.in</a>
          <span className="mut">
            <Clock size={13} /> Mon to Sat, 10am to 7pm IST
          </span>
        </div>

        <div className="copy">© {new Date().getFullYear()} SCANZA. All rights reserved.</div>
      </div>
    </footer>
  );
}
