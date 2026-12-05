import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown, HelpCircle, Search } from 'lucide-react';
import { buildTableQrPath } from '../services/qrService';
import './FaqPage.css';

interface FaqItem {
  id: string;
  category:
    | 'General'
    | 'QR Ordering'
    | 'Kitchen & Floor'
    | 'Billing & Plans'
    | 'Security & Isolation';
  question: string;
  answer: string;
}

const FAQ_CATEGORIES: Array<'All' | FaqItem['category']> = [
  'All',
  'General',
  'QR Ordering',
  'Kitchen & Floor',
  'Billing & Plans',
  'Security & Isolation',
];

const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'faq-1',
    category: 'General',
    question: 'What does SCANZA replace inside a restaurant?',
    answer:
      'SCANZA unifies table QR menus, live Kitchen Display tickets (KDS), Waiter floor alerts, Staff shift rosters, customer verified reviews, inventory, and analytics under one operating system—eliminating disconnected tablets and manual ticket handoffs.',
  },
  {
    id: 'faq-2',
    category: 'General',
    question: 'How fast can a new restaurant go live on SCANZA?',
    answer:
      'Sign up, verify your email, enter your restaurant name and location, and activate your 14-day trial or paid plan. Once inside your workspace, add dining tables, menu dishes, and print table QR standees in under 15 minutes.',
  },
  {
    id: 'faq-3',
    category: 'QR Ordering',
    question: 'Do dining guests need to download a mobile app?',
    answer:
      'No. Guests scan the table QR standee using their phone camera and immediately land on /res/<restaurant-slug>/menu/<table-number> in their mobile browser with customisations, allergen notices, and live kitchen progress.',
  },
  {
    id: 'faq-4',
    category: 'QR Ordering',
    question: 'What happens if a table is marked inactive or its QR is disabled?',
    answer:
      'Inactive tables automatically deactivate their QR ordering tokens. Scanning a disabled table QR displays a clear dining room assistance notice instead of accepting unintended orders.',
  },
  {
    id: 'faq-5',
    category: 'Kitchen & Floor',
    question: 'How do Kitchen Display (KDS) and Waiter Display stay synchronized?',
    answer:
      'Orders placed from a table QR menu appear in the Restaurant Dashboard and KDS queue instantly. As chefs mark prep items complete and fire a ticket to Ready, the assigned waiter receives a pickup trigger until served and settled.',
  },
  {
    id: 'faq-6',
    category: 'Kitchen & Floor',
    question: 'Can customers leave reviews directly from the menu?',
    answer:
      'Yes, through verified order reviews. Customers can submit ratings and feedback only after an order has been marked Served or Completed, with one verified submission permitted per completed order.',
  },
  {
    id: 'faq-7',
    category: 'Billing & Plans',
    question: 'Why does table, menu, or QR creation require an active subscription?',
    answer:
      'To keep production dining floors clean and billable, SCANZA enforces plan eligibility before activating operational resources such as dining tables, menu categories, dishes, and live QR codes. Expired or cancelled plans preserve all restaurant data cleanly while pausing new creation.',
  },
  {
    id: 'faq-8',
    category: 'Billing & Plans',
    question: 'Can I switch between Monthly and Annual plans or upgrade later?',
    answer:
      'Yes. Open Billing & Subscription inside your Restaurant Dashboard to switch tiers, upgrade capacity, renew expired periods, or download plan invoices anytime.',
  },
  {
    id: 'faq-9',
    category: 'Security & Isolation',
    question: 'Can one restaurant owner view or edit another restaurant’s data?',
    answer:
      'Never. Every database slice (orders, menu, tables, staff, reviews, subscriptions, settings) is strictly partitioned by restaurantId, and route guards prevent cross-restaurant URL switching.',
  },
  {
    id: 'faq-10',
    category: 'Security & Isolation',
    question: 'How are Staff, Waiter, Kitchen, and Platform Admin roles separated?',
    answer:
      'Waiters are scoped to /res/:slug/waiter, Kitchen Staff to /res/:slug/kds, Owners/Managers to /res/:slug/res-dash and staff operations, and SaaS platform operators have a completely separate /platform-admin control plane.',
  },
];

export default function FaqPage() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | FaqItem['category']>('All');
  const [openId, setOpenId] = useState<string>('faq-1');

  useEffect(() => {
    document.title = 'FAQ · SCANZA';
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FAQ_ITEMS.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [query, category]);

  return (
    <div className="faq-page">
      <section className="faq-hero">
        <div className="faq-wrap">
          <span className="faq-eyebrow">
            <HelpCircle size={14} /> Knowledge Base &amp; Architecture Answers
          </span>
          <h1>Frequently asked questions</h1>
          <p className="faq-lead">
            Clear, accurate answers on SCANZA QR ordering, kitchen &amp; floor workflows,
            subscription plans, and multi-tenant isolation.
          </p>

          <div className="faq-search-box">
            <Search size={18} className="faq-search-icon" />
            <input
              type="search"
              placeholder="Search questions (e.g. QR ordering, KDS, subscription, reviews, roles)..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search FAQs"
            />
          </div>

          <div className="faq-cats" role="tablist" aria-label="FAQ categories">
            {FAQ_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={category === cat}
                className={`faq-cat-btn ${category === cat ? 'active' : ''}`}
                onClick={() => setCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="faq-list-sec">
        <div className="faq-wrap faq-list-wrap">
          {filtered.length === 0 ? (
            <div className="faq-empty">
              <h3>No matching questions found</h3>
              <p>Try clearing your search filter or switch to All categories.</p>
              <button
                type="button"
                className="faq-reset-btn"
                onClick={() => {
                  setQuery('');
                  setCategory('All');
                }}
              >
                Reset Search
              </button>
            </div>
          ) : (
            <div className="faq-accordion">
              {filtered.map((item) => {
                const isOpen = openId === item.id;
                return (
                  <article key={item.id} className={`faq-item ${isOpen ? 'open' : ''}`}>
                    <button
                      type="button"
                      className="faq-trigger"
                      aria-expanded={isOpen}
                      onClick={() => setOpenId(isOpen ? '' : item.id)}
                    >
                      <div className="faq-q-left">
                        <span className="faq-cat-tag">{item.category}</span>
                        <h3>{item.question}</h3>
                      </div>
                      <ChevronDown size={18} className="faq-chev" />
                    </button>
                    {isOpen && (
                      <div className="faq-answer">
                        <p>{item.answer}</p>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          <div className="faq-cta-band">
            <div>
              <h2>Ready to launch your restaurant on SCANZA?</h2>
              <p>
                Start a 14-day free trial in under two minutes or preview a live customer QR table
                menu right now.
              </p>
            </div>
            <div className="faq-cta-actions">
              <Link to="/signup" className="faq-btn-coral">
                Start Free Trial <ArrowRight size={15} />
              </Link>
              <Link
                to={buildTableQrPath('the-punjab-house', 'T-05')}
                className="faq-btn-teal"
              >
                Preview QR Menu
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
