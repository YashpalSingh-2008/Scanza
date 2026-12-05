import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import { buildTableQrPath } from "../services/qrService";
import { useScanzaStore } from "../store/scanzaStore";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  Globe,
  HelpCircle,
  Layers,
  Minus,
  QrCode,
  ShieldCheck,
  Sparkles,
  Store,
  Users,
  Wrench,
  Zap,
} from "lucide-react";
import "./Pricing.css";

type BillingCycle = "monthly" | "yearly";

interface PlanSpec {
  id: string;
  name: string;
  badge?: string;
  popular?: boolean;
  target: string;
  monthlyPrice: string;
  yearlyPrice: string;
  yearlyMonthlyEq?: string;
  yearlySavings?: string;
  pricePrefix?: string;
  ctaLabel: string;
  ctaSubject: string;
  limits: {
    tables: string;
    orders: string;
    staff: string;
  };
  inheritanceLabel?: string;
  features: string[];
}

const PLANS: PlanSpec[] = [
  {
    id: "starter",
    name: "Starter",
    target: "Small restaurants, cafés and businesses starting with QR ordering.",
    monthlyPrice: "₹799",
    yearlyPrice: "₹7,990",
    yearlyMonthlyEq: "₹666/mo billed yearly",
    yearlySavings: "Save ₹1,598/year",
    ctaLabel: "Start 14-day free trial",
    ctaSubject: "Start%20SCANZA%20Starter%2014-Day%20Free%20Trial",
    limits: {
      tables: "Up to 10 tables",
      orders: "1,000 QR orders/mo",
      staff: "1 owner/admin account",
    },
    features: [
      "Digital restaurant menu",
      "QR code for every table",
      "QR-based ordering",
      "Mobile-friendly menu (no app needed)",
      "Menu, categories & items management",
      "Item availability controls",
      "Order management dashboard",
      "Real-time order updates",
      "Basic order status management",
      "Table management & basic dashboard",
      "Order history & basic menu customization",
      "Standard customer support",
    ],
  },
  {
    id: "growth",
    name: "Growth",
    badge: "MOST POPULAR",
    popular: true,
    target: "Growing restaurants and cafés that need a complete QR ordering workflow.",
    monthlyPrice: "₹1,499",
    yearlyPrice: "₹14,990",
    yearlyMonthlyEq: "₹1,249/mo billed yearly",
    yearlySavings: "Save ₹2,998/year",
    ctaLabel: "Start 14-day free trial",
    ctaSubject: "Start%20SCANZA%20Growth%2014-Day%20Free%20Trial",
    limits: {
      tables: "Up to 30 tables",
      orders: "3,000 QR orders/mo",
      staff: "Up to 5 staff accounts",
    },
    inheritanceLabel: "Everything included in Starter, plus:",
    features: [
      "Dedicated kitchen dashboard (KDS)",
      "Kitchen order management",
      "Real-time order status tracking",
      "Advanced table management",
      "Order history and management",
      "Basic analytics & sales insights",
      "Menu modifiers and add-ons",
      "Item customization options",
      "Improved menu customization",
      "Staff access management",
      "Faster customer support",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    target: "Established restaurants requiring advanced operational management and analytics.",
    monthlyPrice: "₹2,499",
    yearlyPrice: "₹24,990",
    yearlyMonthlyEq: "₹2,083/mo billed yearly",
    yearlySavings: "Save ₹4,998/year",
    ctaLabel: "Start 14-day free trial",
    ctaSubject: "Start%20SCANZA%20Pro%2014-Day%20Free%20Trial",
    limits: {
      tables: "Up to 75 tables",
      orders: "10,000 QR orders/mo",
      staff: "Up to 15 staff accounts",
    },
    inheritanceLabel: "Everything included in Growth, plus:",
    features: [
      "Advanced analytics dashboard",
      "Advanced sales reports",
      "Revenue and order insights",
      "Exportable reports",
      "Advanced table controls",
      "Advanced menu management",
      "Custom restaurant branding",
      "Staff roles and permissions",
      "Advanced operational insights",
      "Additional business performance reporting",
      "Priority support",
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    pricePrefix: "Starting at",
    target: "Restaurant chains, franchises and multi-outlet businesses.",
    monthlyPrice: "₹4,999",
    yearlyPrice: "Custom",
    yearlyMonthlyEq: "Tailored annual contract",
    yearlySavings: "Custom volume savings",
    ctaLabel: "Contact Sales",
    ctaSubject: "SCANZA%20Enterprise%20Custom%20Pricing%20Inquiry",
    limits: {
      tables: "Higher or custom table limits",
      orders: "Higher or custom order limits",
      staff: "Advanced staff & custom roles",
    },
    inheritanceLabel: "Everything included in Pro, plus:",
    features: [
      "Multiple restaurant outlets",
      "Centralized restaurant management",
      "Multi-outlet dashboard & menu control",
      "Individual outlet management",
      "Branch-level analytics & central reporting",
      "Custom user permissions",
      "Custom integrations & workflows",
      "Dedicated onboarding & personalized setup",
      "Priority assistance",
      "Custom pricing based on requirements",
    ],
  },
];

const ADDONS = [
  {
    title: "Additional restaurant outlet",
    price: "₹699–₹1,499",
    unit: "/month",
    desc: "Connect an extra branch or location to your existing dashboard.",
    icon: Store,
  },
  {
    title: "Additional staff accounts",
    price: "₹199–₹299",
    unit: "/month",
    desc: "Add more waiters, captains, or kitchen staff logins as your team grows.",
    icon: Users,
  },
  {
    title: "Custom domain",
    price: "₹299",
    unit: "/month",
    desc: "Serve your digital QR menu on your own branded restaurant domain.",
    icon: Globe,
  },
  {
    title: "Premium onboarding / setup",
    price: "₹999",
    unit: "one-time",
    desc: "Full menu digitization, table mapping, and live team training by our specialists.",
    icon: Sparkles,
  },
  {
    title: "Advanced reporting",
    price: "₹499",
    unit: "/month",
    desc: "Deeper financial exports, shift comparisons, and item performance breakdowns.",
    icon: BarChart3,
  },
  {
    title: "Printed QR table cards",
    price: "Custom",
    unit: "one-time by qty",
    desc: "Durable, table-ready acrylic or matte stands printed with your unique table QRs.",
    icon: QrCode,
  },
  {
    title: "Custom integrations",
    price: "Custom",
    unit: "pricing",
    desc: "Connect SCANZA with existing accounting, ERP, or specialized hospitality tools.",
    icon: Layers,
  },
  {
    title: "Personalized implementation",
    price: "Custom",
    unit: "pricing",
    desc: "Tailored operational workflows and on-site rollout for large dining floors.",
    icon: Wrench,
  },
];

interface ComparisonCategory {
  category: string;
  rows: {
    feature: string;
    starter: string | boolean;
    growth: string | boolean;
    pro: string | boolean;
    enterprise: string | boolean;
  }[];
}

const COMPARISON: ComparisonCategory[] = [
  {
    category: "Usage & Capacity",
    rows: [
      {
        feature: "Included Tables",
        starter: "Up to 10",
        growth: "Up to 30",
        pro: "Up to 75",
        enterprise: "Custom / Unlimited",
      },
      {
        feature: "Monthly QR Orders",
        starter: "Up to 1,000",
        growth: "Up to 3,000",
        pro: "Up to 10,000",
        enterprise: "Custom Volume",
      },
      {
        feature: "Staff / Admin Accounts",
        starter: "1 Owner/Admin",
        growth: "Up to 5 Staff",
        pro: "Up to 15 Staff",
        enterprise: "Custom / Unlimited",
      },
      {
        feature: "Commission on QR Orders",
        starter: "0% Commission",
        growth: "0% Commission",
        pro: "0% Commission",
        enterprise: "0% Commission",
      },
    ],
  },
  {
    category: "QR Menu & Ordering",
    rows: [
      {
        feature: "Table-specific QR codes & mobile menu",
        starter: true,
        growth: true,
        pro: true,
        enterprise: true,
      },
      {
        feature: "Categories, items & live availability toggle",
        starter: true,
        growth: true,
        pro: true,
        enterprise: true,
      },
      {
        feature: "Menu modifiers, add-ons & item customization",
        starter: false,
        growth: true,
        pro: true,
        enterprise: true,
      },
      {
        feature: "Custom restaurant branding",
        starter: false,
        growth: false,
        pro: true,
        enterprise: true,
      },
      {
        feature: "Centralized multi-outlet menu control",
        starter: false,
        growth: false,
        pro: false,
        enterprise: true,
      },
    ],
  },
  {
    category: "Kitchen, Floor & Staff Operations",
    rows: [
      {
        feature: "Real-time order dashboard & order history",
        starter: true,
        growth: true,
        pro: true,
        enterprise: true,
      },
      {
        feature: "Dedicated Kitchen Display System (KDS)",
        starter: false,
        growth: true,
        pro: true,
        enterprise: true,
      },
      {
        feature: "Table management controls",
        starter: "Basic",
        growth: "Advanced",
        pro: "Advanced Controls",
        enterprise: "Multi-Floor / Custom",
      },
      {
        feature: "Staff roles and granular permissions",
        starter: false,
        growth: "Basic Access",
        pro: "Roles & Permissions",
        enterprise: "Custom Permissions",
      },
    ],
  },
  {
    category: "Analytics, Multi-Branch & Support",
    rows: [
      {
        feature: "Sales & order insights",
        starter: "Basic Dashboard",
        growth: "Basic Analytics",
        pro: "Advanced Reports",
        enterprise: "Branch & HQ Analytics",
      },
      {
        feature: "Exportable performance reports",
        starter: false,
        growth: false,
        pro: true,
        enterprise: true,
      },
      {
        feature: "Multi-outlet centralized dashboard",
        starter: false,
        growth: false,
        pro: false,
        enterprise: true,
      },
      {
        feature: "Customer support & onboarding",
        starter: "Standard",
        growth: "Faster Support",
        pro: "Priority Support",
        enterprise: "Dedicated Onboarding",
      },
    ],
  },
];

const FAQS = [
  {
    q: "How does the 14-day free trial work?",
    a: "You can test SCANZA for 14 days with zero upfront commitment and no credit card required. Set up your digital menu, generate table QR codes, and run live orders before deciding on a subscription.",
  },
  {
    q: "Does SCANZA charge any commission on QR orders?",
    a: "Never. SCANZA charges 0% commission on your QR orders across every plan. You pay a predictable monthly or yearly SaaS subscription and keep 100% of your order revenue.",
  },
  {
    q: "How much do I save with Yearly billing?",
    a: "When you choose Yearly billing, you pay for 10 months and get 12 full months of service—giving you 2 months completely free (saving ₹1,598 on Starter, ₹2,998 on Growth, and ₹4,998 on Pro).",
  },
  {
    q: "Can I upgrade or downgrade my plan later?",
    a: "Yes. You can start on Starter or Growth and upgrade as your table count, order volume, or branches expand. You can also add extra staff accounts or outlets anytime via optional add-ons.",
  },
  {
    q: "Are prices inclusive of GST?",
    a: "All listed subscription and add-on prices are in Indian Rupees (INR) and are exclusive of applicable GST. There are no hidden setup or cancellation charges.",
  },
];

const rise = {
  hidden: { opacity: 0, y: 20 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
  },
};

function renderCell(val: string | boolean) {
  if (val === true) {
    return (
      <span className="pr-cell-yes" aria-label="Included">
        <Check size={16} />
      </span>
    );
  }
  if (val === false) {
    return (
      <span className="pr-cell-no" aria-label="Not included">
        <Minus size={15} />
      </span>
    );
  }
  return <span className="pr-cell-txt">{val}</span>;
}

export default function Pricing() {
  const [billing, setBilling] = useState<BillingCycle>("monthly");
  const { state } = useScanzaStore();
  const livePlans = state.subscriptionPlans;
  const starterCfg = livePlans.find((p) => p.id === "starter");
  const growthCfg = livePlans.find((p) => p.id === "growth");
  const entCfg = livePlans.find((p) => p.id === "enterprise");

  const resolvePlanPricing = (plan: PlanSpec) => {
    const cfg =
      plan.id === "starter"
        ? starterCfg
        : plan.id === "growth"
          ? growthCfg
          : plan.id === "enterprise"
            ? entCfg
            : null;
    if (!cfg) {
      return {
        monthly: plan.monthlyPrice,
        yearly: plan.yearlyPrice,
      };
    }
    return {
      monthly: `₹${cfg.monthlyPriceInr.toLocaleString("en-IN")}`,
      yearly: `₹${cfg.annualPriceInr.toLocaleString("en-IN")}`,
    };
  };

  return (
    <div className="pr">
      {/* ---------- HERO SECTION WITH FLOATING PILLARS ---------- */}
      <header className="pr-hero">
        <div className="pr-float-wrap" aria-hidden="true">
          <motion.div
            className="pr-float-card f-left"
            animate={{ y: [0, -8, 0] }}
            transition={{ repeat: Infinity, duration: 5.5, ease: "easeInOut" }}
          >
            <span className="pr-fl-ico">
              <Zap size={15} />
            </span>
            <div>
              <b>0% Order Commission</b>
              <small>Keep 100% of every table bill</small>
            </div>
          </motion.div>

          <motion.div
            className="pr-float-card f-right"
            animate={{ y: [0, -10, 0] }}
            transition={{ repeat: Infinity, duration: 6.2, delay: 0.6, ease: "easeInOut" }}
          >
            <span className="pr-fl-ico">
              <Clock size={15} />
            </span>
            <div>
              <b>14-Day Free Trial</b>
              <small>No credit card required</small>
            </div>
          </motion.div>
        </div>

        <motion.div
          className="pr-hero-copy"
          initial="hidden"
          animate="show"
          transition={{ staggerChildren: 0.1 }}
        >
          <motion.span variants={rise} className="pr-badge">
            <i />
            Simple, Transparent Restaurant SaaS Pricing
          </motion.span>
          <motion.h1 variants={rise}>
            Predictable pricing. <span>0% commission on every order.</span>
          </motion.h1>
          <motion.p variants={rise}>
            Start with a 14-day free trial—no credit card required. Choose a plan built for your
            tables, kitchen workflow, and team size, and upgrade anytime as you grow.
          </motion.p>

          {/* Trust Pills */}
          <motion.div variants={rise} className="pr-trust-bar">
            <span>
              <CheckCircle2 size={15} /> 14-day free trial
            </span>
            <span>
              <CheckCircle2 size={15} /> No credit card required
            </span>
            <span>
              <CheckCircle2 size={15} /> 0% QR order commission
            </span>
            <span>
              <CheckCircle2 size={15} /> Upgrade or downgrade anytime
            </span>
          </motion.div>

          {/* Monthly / Yearly Toggle */}
          <motion.div variants={rise} className="pr-toggle-wrap">
            <div className="pr-toggle" role="group" aria-label="Billing frequency">
              <button
                type="button"
                className={billing === "monthly" ? "on" : ""}
                onClick={() => setBilling("monthly")}
              >
                Monthly
              </button>
              <button
                type="button"
                className={billing === "yearly" ? "on" : ""}
                onClick={() => setBilling("yearly")}
              >
                Yearly
                <em className="pr-save-pill">Save 2 Months</em>
              </button>
            </div>
            <p className="pr-toggle-sub">
              {billing === "yearly"
                ? "Yearly billing active: Pay for 10 months and get 12 full months of service."
                : "Switch to Yearly billing to get 2 months free (pay for 10, get 12 months)."}
            </p>
          </motion.div>
        </motion.div>
      </header>

      <main>
        {/* ---------- 4 PRICING CARDS ---------- */}
        <section className="pr-cards-sec" aria-label="Subscription Plans">
          <div className="pr-grid">
            {PLANS.map((plan, idx) => {
              const isYearly = billing === "yearly";
              const isEnterprise = plan.id === "enterprise";
              const prices = resolvePlanPricing(plan);
              const displayedPrice = isYearly ? prices.yearly : prices.monthly;
              const periodLabel = isYearly ? "/year" : "/month";

              return (
                <motion.article
                  key={plan.id}
                  className={`pr-card ${plan.popular ? "popular" : ""}`}
                  initial={{ opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-40px" }}
                  transition={{
                    duration: 0.55,
                    delay: idx * 0.08,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                >
                  {plan.popular && (
                    <div className="pr-pop-ribbon">
                      <Sparkles size={13} />
                      <span>{plan.badge}</span>
                    </div>
                  )}

                  <div className="pr-card-head">
                    <div className="pr-plan-title-row">
                      <h2>{plan.name}</h2>
                      {plan.id === "enterprise" && (
                        <span className="pr-ent-tag">Multi-Outlet</span>
                      )}
                    </div>
                    <p className="pr-target">{plan.target}</p>
                  </div>

                  {/* Animated Price Block */}
                  <div className="pr-price-box">
                    {plan.pricePrefix && (!isYearly || !isEnterprise) && (
                      <small className="pr-prefix">{plan.pricePrefix}</small>
                    )}
                    {isEnterprise && isYearly && (
                      <small className="pr-prefix">Tailored for chains & groups</small>
                    )}

                    <AnimatePresence mode="wait">
                      <motion.div
                        key={`${plan.id}-${billing}`}
                        className="pr-price-line"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.22 }}
                      >
                        <strong className="pr-amount">{displayedPrice}</strong>
                        {periodLabel && <span className="pr-period">{periodLabel}</span>}
                      </motion.div>
                    </AnimatePresence>

                    <div className="pr-price-meta">
                      {isYearly ? (
                        <>
                          <span className="pr-eq">{plan.yearlyMonthlyEq}</span>
                          {plan.yearlySavings && (
                            <span className="pr-savings-tag">{plan.yearlySavings}</span>
                          )}
                        </>
                      ) : (
                        <span className="pr-eq">
                          {isEnterprise
                            ? "Custom multi-branch billing available"
                            : `Or ${plan.yearlyPrice}/yr (save 2 months)`}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Key Capacity Limits Box */}
                  <div className="pr-limits-box">
                    <div className="pr-limit-item">
                      <QrCode size={14} />
                      <span>{plan.limits.tables}</span>
                    </div>
                    <div className="pr-limit-item">
                      <Layers size={14} />
                      <span>{plan.limits.orders}</span>
                    </div>
                    <div className="pr-limit-item">
                      <Users size={14} />
                      <span>{plan.limits.staff}</span>
                    </div>
                  </div>

                  {/* Aligned CTA Button */}
                  <div className="pr-cta-slot">
                    {isEnterprise ? (
                      <a
                        className="pr-card-btn ent-btn"
                        href={`mailto:hello@scanza.in?subject=${plan.ctaSubject}%20(${billing.toUpperCase()})`}
                      >
                        <span>{plan.ctaLabel}</span>
                        <ArrowRight size={15} />
                      </a>
                    ) : (
                      <Link
                        className={`pr-card-btn ${plan.popular ? "pop-btn" : ""}`}
                        to="/signup"
                      >
                        <span>{plan.ctaLabel}</span>
                        <ArrowRight size={15} />
                      </Link>
                    )}
                    <small className="pr-trial-micro">
                      {isEnterprise
                        ? "Personalized demo & custom onboarding"
                        : "14-day free trial • No credit card required"}
                    </small>
                  </div>

                  {/* Feature List */}
                  <div className="pr-feat-wrap">
                    {plan.inheritanceLabel ? (
                      <p className="pr-inherit">{plan.inheritanceLabel}</p>
                    ) : (
                      <p className="pr-inherit">What's included in Starter:</p>
                    )}
                    <ul className="pr-feat-list">
                      {plan.features.map((f) => (
                        <li key={f}>
                          <Check size={15} className="pr-chk" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </motion.article>
              );
            })}
          </div>

          {/* Transparency & GST Note */}
          <div className="pr-footnote-bar">
            <div className="pr-fn-item">
              <ShieldCheck size={16} />
              <span>
                <strong>All prices in INR (₹)</strong> and exclusive of applicable GST. No hidden
                charges.
              </span>
            </div>
            <div className="pr-fn-item">
              <Sparkles size={16} />
              <span>
                <strong>0% Commission Guarantee:</strong> We never take a cut of your food or
                beverage orders.
              </span>
            </div>
          </div>
        </section>

        {/* ---------- YEARLY SAVINGS BREAKDOWN BANNER ---------- */}
        <section className="pr-sec" id="yearly-savings">
          <div className="pr-yearly-banner">
            <div className="pr-yb-copy">
              <span className="pr-tag">Annual Advantage</span>
              <h2>Pay for 10 months. Get 12 months of SCANZA.</h2>
              <p>
                Lock in your restaurant operating system for the year and save 2 full months
                compared to monthly billing—while keeping your 14-day free trial to test everything
                first.
              </p>
            </div>
            <div className="pr-yb-table-wrap">
              <table className="pr-yb-table">
                <thead>
                  <tr>
                    <th>Plan</th>
                    <th>Monthly Billing</th>
                    <th>Yearly Billing</th>
                    <th>Yearly Savings</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <b>Starter</b>
                    </td>
                    <td>₹799/month</td>
                    <td>₹7,990/year</td>
                    <td>
                      <span className="pr-save-badge">Save ₹1,598</span>
                    </td>
                  </tr>
                  <tr className=" YB-pop">
                    <td>
                      <b>Growth</b> <em>Most Popular</em>
                    </td>
                    <td>₹1,499/month</td>
                    <td>₹14,990/year</td>
                    <td>
                      <span className="pr-save-badge">Save ₹2,998</span>
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <b>Pro</b>
                    </td>
                    <td>₹2,499/month</td>
                    <td>₹24,990/year</td>
                    <td>
                      <span className="pr-save-badge">Save ₹4,998</span>
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <b>Enterprise</b>
                    </td>
                    <td>₹4,999+/month</td>
                    <td>Custom</td>
                    <td>
                      <span className="pr-save-badge">Custom</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* ---------- OPTIONAL ADD-ONS SECTION ---------- */}
        <section className="pr-sec" id="addons">
          <div className="pr-head">
            <span className="pr-tag">Optional Add-ons</span>
            <h2>Scale your plan with flexible add-ons.</h2>
            <p>
              Need an extra branch, more staff logins, printed acrylic table QR cards, or hands-on
              setup? Add only what your restaurant requires without overpaying.
            </p>
          </div>

          <div className="pr-addons-grid">
            {ADDONS.map((item, i) => {
              const Icon = item.icon;
              return (
                <motion.div
                  key={item.title}
                  className="pr-addon-card"
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-40px" }}
                  transition={{ duration: 0.45, delay: (i % 4) * 0.06 }}
                >
                  <div className="pr-addon-top">
                    <span className="pr-addon-ico">
                      <Icon size={17} />
                    </span>
                    <div className="pr-addon-price">
                      <b>{item.price}</b>
                      <small>{item.unit}</small>
                    </div>
                  </div>
                  <h3>{item.title}</h3>
                  <p>{item.desc}</p>
                </motion.div>
              );
            })}
          </div>
        </section>

        {/* ---------- CLEAN FEATURE COMPARISON TABLE ---------- */}
        <section className="pr-sec" id="compare">
          <div className="pr-head">
            <span className="pr-tag">Compare Plans</span>
            <h2>Find the right fit for your dining floor.</h2>
            <p>
              A clear side-by-side look at table limits, order volumes, kitchen displays, and
              management tools across every tier.
            </p>
          </div>

          <div className="pr-table-card">
            <div className="pr-table-scroll">
              <table className="pr-comp-table">
                <thead>
                  <tr>
                    <th className="pr-th-feat">Platform Capabilities</th>
                    <th>
                      <span>Starter</span>
                      <small>
                        {billing === "yearly"
                          ? `₹${(starterCfg?.annualPriceInr ?? 14390).toLocaleString("en-IN")}/yr`
                          : `₹${(starterCfg?.monthlyPriceInr ?? 1499).toLocaleString("en-IN")}/mo`}
                      </small>
                    </th>
                    <th className="pop-col">
                      <span className="pop-col-badge">Most Popular</span>
                      <span>Growth</span>
                      <small>
                        {billing === "yearly"
                          ? `₹${(growthCfg?.annualPriceInr ?? 33590).toLocaleString("en-IN")}/yr`
                          : `₹${(growthCfg?.monthlyPriceInr ?? 3499).toLocaleString("en-IN")}/mo`}
                      </small>
                    </th>
                    <th>
                      <span>Pro</span>
                      <small>{billing === "yearly" ? "₹24,990/yr" : "₹2,499/mo"}</small>
                    </th>
                    <th>
                      <span>Enterprise</span>
                      <small>
                        {billing === "yearly"
                          ? `₹${(entCfg?.annualPriceInr ?? 67190).toLocaleString("en-IN")}/yr`
                          : `₹${(entCfg?.monthlyPriceInr ?? 6999).toLocaleString("en-IN")}/mo`}
                      </small>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {COMPARISON.map((group) => (
                    <Fragment key={group.category}>
                      <tr className="pr-cat-row">
                        <td colSpan={5}>{group.category}</td>
                      </tr>
                      {group.rows.map((r) => (
                        <tr key={r.feature}>
                          <td className="pr-td-feat">{r.feature}</td>
                          <td>{renderCell(r.starter)}</td>
                          <td className="pop-col">{renderCell(r.growth)}</td>
                          <td>{renderCell(r.pro)}</td>
                          <td>{renderCell(r.enterprise)}</td>
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pr-table-foot">
              <span>
                <HelpCircle size={14} /> Note: Pricing tiers and feature limits represent SCANZA's
                proposed plan structure. Modules roll out seamlessly as enabled in your workspace.
              </span>
            </div>
          </div>
        </section>

        {/* ---------- FAQ SECTION ---------- */}
        <section className="pr-sec" id="faq">
          <div className="pr-head">
            <span className="pr-tag">Pricing Questions</span>
            <h2>Everything you need to know before starting.</h2>
            <p style={{ marginTop: 10 }}>
              Want full details on roles, multi-tenant security, or KDS workflows?{' '}
              <Link to="/faq" style={{ color: '#006159', fontWeight: 700, textDecoration: 'underline' }}>
                Browse all FAQs →
              </Link>
            </p>
          </div>
          <div className="pr-faq-grid">
            {FAQS.map((item) => (
              <div key={item.q} className="pr-faq-card">
                <h3>{item.q}</h3>
                <p>{item.a}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* ---------- BOTTOM CTA ---------- */}
      <section className="pr-ctaw">
        <div className="pr-cta">
          <div className="pr-ring" />
          <span className="pr-cta-pill">14-Day Free Trial • 0% Order Commission</span>
          <h2>Start modernizing your restaurant today—risk free.</h2>
          <p>
            Try SCANZA on your tables for 14 days without a credit card, or talk to our team to walk
            through a live demo for your restaurant.
          </p>
          <div className="pr-cta-row">
            <Link className="pr-btn light" to="/signup">
              Start 14-day free trial <ArrowRight size={16} />
            </Link>
            <Link className="pr-btn line" to={buildTableQrPath("the-punjab-house", "T-05")}>
              Try live QR menu
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}