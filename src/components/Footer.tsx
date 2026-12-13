import { Link } from 'react-router-dom';
import { Clock } from 'lucide-react';
import { ScanzaLogo } from './ScanzaLogo';
import { buildRestaurantRoute } from '../services/permissions';
import { buildTableQrPath } from '../services/qrService';
import { useScanzaStore } from '../store/scanzaStore';
import './Footer.css';

export default function Footer() {
  const { state, activeRestaurant } = useScanzaStore();
  const isMemberSignedIn =
    state.authSession.signedIn &&
    state.authSession.role !== 'Platform Admin' &&
    Boolean(activeRestaurant.slug);
  const slug = activeRestaurant.slug;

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
    isMemberSignedIn
      ? {
          title: 'Workspace',
          links: [
            {
              label: 'Customer QR Preview',
              to: buildTableQrPath(slug, activeRestaurant.defaultTableNumber || 'T-05'),
            },
            { label: 'Restaurant Dashboard', to: buildRestaurantRoute(slug, 'res-dash') },
            { label: 'Waiter Display', to: buildRestaurantRoute(slug, 'waiter') },
            { label: 'Staff Operations', to: buildRestaurantRoute(slug, 'staff') },
            { label: 'Kitchen Display (KDS)', to: buildRestaurantRoute(slug, 'kds') },
          ],
        }
      : {
          title: 'Product',
          links: [
            { label: 'QR Menu Scanner', to: '/menu' },
            { label: 'Explore Solutions', to: '/solutions' },
            { label: 'How It Works', to: '/how-it-works' },
            { label: 'Compare Plans', to: '/pricing' },
          ],
        },
    {
      title: 'Account',
      links: [
        { label: 'Sign in', to: '/login' },
        { label: 'Create account', to: '/signup' },
        { label: 'Reset password', to: '/forgot-password' },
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
