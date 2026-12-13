import { Fragment, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useScanzaStore } from "../store/scanzaStore";
import type { SubscriptionFeatureDef, SubscriptionPlanConfig } from "../types/scanza";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  Database,
  Globe,
  HelpCircle,
  Layers,
  Minus,
  QrCode,
  ShieldCheck,
  Sparkles,
  Store,
  Users,
  Zap,
} from "lucide-react";
import "./Pricing.css";

type BillingCycle = "monthly" | "yearly";

const FAQS = [
  {
    q: "How does the free trial work?",
    a: "Eligible plans include a risk-free trial with no credit card required upfront. Configure your digital menu, print table QR codes, and run live orders before activating paid billing.",
  },
  {
    q: "Does SCANZA charge any commission on QR orders?",
    a: "Never. SCANZA charges 0% commission on your QR orders across every plan. You pay a predictable monthly or annual SaaS subscription and keep 100% of your table revenue.",
  },
  {
    q: "How much do I save with Yearly billing?",
    a: "Selecting annual billing automatically applies your annual rate savings (typically equivalent to 2 full months free compared to monthly billing).",
  },
  {
    q: "Can I upgrade, downgrade, or purchase add-ons later?",
    a: "Yes. Upgrade anytime with server-computed proration, schedule a downgrade at the end of your current cycle, or add extra staff seats, outlets, order blocks, or storage via optional add-ons.",
  },
  {
    q: "Are prices inclusive of GST?",
    a: "All listed subscription and add-on prices are in Indian Rupees (INR) and are exclusive of applicable GST. There are no hidden setup or cancellation fees.",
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

function formatLimitLabel(val: number | null | undefined, suffix: string): string {
  if (val === null || val === undefined) return `Unlimited ${suffix}`;
  return `Up to ${val.toLocaleString("en-IN")} ${suffix}`;
}

function getAddonIcon(slug: string, type: string) {
  if (slug.includes("outlet")) return Store;
  if (slug.includes("staff")) return Users;
  if (slug.includes("storage")) return Database;
  if (slug.includes("domain")) return Globe;
  if (slug.includes("report")) return BarChart3;
  if (type === "service") return Sparkles;
  return QrCode;
}

export default function Pricing() {
  const [billing, setBilling] = useState<BillingCycle>("monthly");
  const { state, subscriptionFeatures, planFeaturesMatrix, addonsCatalog } = useScanzaStore();

  // Strictly show active, non-archived, public plans ordered by displayOrder
  const visiblePlans = useMemo(
    () =>
      [...state.subscriptionPlans]
        .filter((p) => p.active && !p.archivedAt && p.isPublic !== false)
        .sort((a, b) => a.displayOrder - b.displayOrder || a.monthlyPriceInr - b.monthlyPriceInr),
    [state.subscriptionPlans]
  );

  const visibleAddons = useMemo(
    () =>
      [...addonsCatalog]
        .filter((a) => a.isActive && a.isPublic)
        .sort((a, b) => a.displayOrder - b.displayOrder),
    [addonsCatalog]
  );

  const featureGroups = useMemo(() => {
    const byCategory = new Map<string, SubscriptionFeatureDef[]>();
    for (const f of [...subscriptionFeatures].sort((a, b) => a.sortOrder - b.sortOrder)) {
      const list = byCategory.get(f.category) || [];
      list.push(f);
      byCategory.set(f.category, list);
    }
    return Array.from(byCategory.entries());
  }, [subscriptionFeatures]);

  const isPlanFeatureEnabled = (plan: SubscriptionPlanConfig, featureKey: string) => {
    if (plan.enabledFeatures?.includes(featureKey as SubscriptionFeatureDef["key"])) {
      return true;
    }
    if (plan.dbId && planFeaturesMatrix.length > 0) {
      return planFeaturesMatrix.some(
        (pf) => pf.planId === plan.dbId && pf.featureKey === featureKey && pf.enabled
      );
    }
    return false;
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
              <b>Live Entitlement Sync</b>
              <small>Transparent limits &amp; zero surprises</small>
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
            Choose a plan sized for your dining tables, kitchen workflow, and team seats—and add
            capacity or upgrade seamlessly as your restaurant grows.
          </motion.p>

          {/* Trust Pills */}
          <motion.div variants={rise} className="pr-trust-bar">
            <span>
              <CheckCircle2 size={15} /> Free trial on eligible plans
            </span>
            <span>
              <CheckCircle2 size={15} /> No credit card required upfront
            </span>
            <span>
              <CheckCircle2 size={15} /> 0% QR order commission
            </span>
            <span>
              <CheckCircle2 size={15} /> Upgrade, downgrade, or add capacity anytime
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
                <em className="pr-save-pill">Annual Savings</em>
              </button>
            </div>
            <p className="pr-toggle-sub">
              {billing === "yearly"
                ? "Annual billing active: lock in discounted yearly pricing across plans."
                : "Switch to Yearly billing for annual discounts over 12 months."}
            </p>
          </motion.div>
        </motion.div>
      </header>

      <main>
        {/* ---------- DYNAMIC PRICING CARDS ---------- */}
        <section className="pr-cards-sec" aria-label="Subscription Plans">
          <div className="pr-grid">
            {visiblePlans.map((plan, idx) => {
              const isYearly = billing === "yearly";
              const isCustom = plan.isCustomPricing;
              const displayedPrice = isYearly
                ? `₹${plan.annualPriceInr.toLocaleString("en-IN")}`
                : `₹${plan.monthlyPriceInr.toLocaleString("en-IN")}`;
              const periodLabel = isYearly ? "/year" : "/month";
              const yearlyEq = Math.round(plan.annualPriceInr / 12);
              const annualSavings = Math.max(0, plan.monthlyPriceInr * 12 - plan.annualPriceInr);
              const featureLabels =
                plan.features.length > 0
                  ? plan.features
                  : subscriptionFeatures
                      .filter((f) => isPlanFeatureEnabled(plan, f.key))
                      .slice(0, 8)
                      .map((f) => f.name);

              return (
                <motion.article
                  key={plan.id}
                  data-testid={`pricing-plan-card-${plan.id}`}
                  className={`pr-card ${plan.highlighted ? "popular" : ""}`}
                  initial={{ opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-40px" }}
                  transition={{
                    duration: 0.55,
                    delay: idx * 0.08,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                >
                  {plan.highlighted && (
                    <div className="pr-pop-ribbon">
                      <Sparkles size={13} />
                      <span>MOST POPULAR</span>
                    </div>
                  )}

                  <div className="pr-card-head">
                    <div className="pr-plan-title-row">
                      <h2>{plan.name}</h2>
                      {(plan.maxOutlets === null || (plan.maxOutlets ?? 1) > 1) && (
                        <span className="pr-ent-tag">
                          {plan.maxOutlets === null ? "Multi-Outlet" : `${plan.maxOutlets} Outlets`}
                        </span>
                      )}
                    </div>
                    <p className="pr-target">{plan.tagline}</p>
                  </div>

                  {/* Animated Price Block */}
                  <div className="pr-price-box">
                    {isCustom && <small className="pr-prefix">Custom / Starting from</small>}

                    <AnimatePresence mode="wait">
                      <motion.div
                        key={`${plan.id}-${billing}-${displayedPrice}`}
                        className="pr-price-line"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.22 }}
                      >
                        <strong className="pr-amount">{displayedPrice}</strong>
                        <span className="pr-period">{periodLabel}</span>
                      </motion.div>
                    </AnimatePresence>

                    <div className="pr-price-meta">
                      {isYearly ? (
                        <>
                          <span className="pr-eq">
                            ₹{yearlyEq.toLocaleString("en-IN")}/mo billed yearly
                          </span>
                          {annualSavings > 0 && (
                            <span className="pr-savings-tag">
                              Save ₹{annualSavings.toLocaleString("en-IN")}/yr
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="pr-eq">
                          Or ₹{plan.annualPriceInr.toLocaleString("en-IN")}/yr
                          {annualSavings > 0
                            ? ` (save ₹${annualSavings.toLocaleString("en-IN")})`
                            : ""}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Key Capacity Limits Box */}
                  <div className="pr-limits-box">
                    <div className="pr-limit-item">
                      <QrCode size={14} />
                      <span>{formatLimitLabel(plan.maxTables, "tables")}</span>
                    </div>
                    <div className="pr-limit-item">
                      <Layers size={14} />
                      <span>{formatLimitLabel(plan.maxMonthlyOrders, "orders/mo")}</span>
                    </div>
                    <div className="pr-limit-item">
                      <Users size={14} />
                      <span>{formatLimitLabel(plan.maxStaff, "staff accounts")}</span>
                    </div>
                  </div>

                  {/* CTA Slot */}
                  <div className="pr-cta-slot">
                    {isCustom ? (
                      <a
                        className="pr-card-btn ent-btn"
                        href={`mailto:hello@scanza.in?subject=SCANZA%20${encodeURIComponent(plan.name)}%20Inquiry`}
                      >
                        <span>Contact Sales</span>
                        <ArrowRight size={15} />
                      </a>
                    ) : (
                      <Link
                        className={`pr-card-btn ${plan.highlighted ? "pop-btn" : ""}`}
                        to={`/signup?plan=${encodeURIComponent(plan.id)}&cycle=${isYearly ? "annual" : "monthly"}`}
                      >
                        <span>
                          {plan.trialEnabled && plan.trialDays > 0
                            ? `Start ${plan.trialDays}-day free trial`
                            : `Get started with ${plan.name}`}
                        </span>
                        <ArrowRight size={15} />
                      </Link>
                    )}
                    <small className="pr-trial-micro">
                      {isCustom
                        ? "Custom onboarding & volume agreement"
                        : plan.trialEnabled && plan.trialDays > 0
                          ? `${plan.trialDays}-day free trial • No card required`
                          : "Direct subscription activation via Razorpay"}
                    </small>
                  </div>

                  {/* Feature List */}
                  <div className="pr-feat-wrap">
                    <p className="pr-inherit">Included in {plan.name}:</p>
                    <ul className="pr-feat-list">
                      {featureLabels.map((f) => (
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
                <strong>All prices in INR (₹)</strong> and exclusive of applicable GST. Live rates
                synced directly from your workspace catalog.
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
              <h2>Switch to annual billing and maximize margin.</h2>
              <p>
                Lock in predictable annual pricing across your dining floor while preserving full
                upgrade and add-on flexibility anytime during the year.
              </p>
            </div>
            <div className="pr-yb-table-wrap">
              <table className="pr-yb-table">
                <thead>
                  <tr>
                    <th>Plan</th>
                    <th>Monthly Billing</th>
                    <th>Annual Billing</th>
                    <th>Annual Savings</th>
                  </tr>
                </thead>
                <tbody>
                  {visiblePlans.map((plan) => {
                    const saveInr = Math.max(0, plan.monthlyPriceInr * 12 - plan.annualPriceInr);
                    return (
                      <tr key={plan.id} className={plan.highlighted ? "YB-pop" : undefined}>
                        <td>
                          <b>{plan.name}</b>{" "}
                          {plan.highlighted && <em>Most Popular</em>}
                        </td>
                        <td>₹{plan.monthlyPriceInr.toLocaleString("en-IN")}/month</td>
                        <td>₹{plan.annualPriceInr.toLocaleString("en-IN")}/year</td>
                        <td>
                          <span className="pr-save-badge">
                            {saveInr > 0 ? `Save ₹${saveInr.toLocaleString("en-IN")}` : "Standard"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* ---------- CONFIGURABLE ADD-ONS SECTION ---------- */}
        {visibleAddons.length > 0 && (
          <section className="pr-sec" id="addons">
            <div className="pr-head">
              <span className="pr-tag">Optional Add-ons</span>
              <h2>Scale your plan with flexible add-ons.</h2>
              <p>
                Need extra staff seats, additional outlets, higher monthly order capacity, or
                expanded storage? Add only what your dining floor needs.
              </p>
            </div>

            <div className="pr-addons-grid">
              {visibleAddons.map((item, i) => {
                const Icon = getAddonIcon(item.slug, item.addonType);
                const addonPrice =
                  billing === "yearly" ? item.annualPriceInr : item.monthlyPriceInr;
                const addonUnit = !item.isRecurring
                  ? "one-time"
                  : billing === "yearly"
                    ? "/year"
                    : "/month";

                return (
                  <motion.div
                    key={item.id}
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
                        <b>₹{addonPrice.toLocaleString("en-IN")}</b>
                        <small>{addonUnit}</small>
                      </div>
                    </div>
                    <h3>{item.name}</h3>
                    <p>{item.description}</p>
                  </motion.div>
                );
              })}
            </div>
          </section>
        )}

        {/* ---------- DATABASE-DRIVEN FEATURE COMPARISON TABLE ---------- */}
        <section className="pr-sec" id="compare">
          <div className="pr-head">
            <span className="pr-tag">Compare Plans</span>
            <h2>Find the right fit for your dining floor.</h2>
            <p>
              Side-by-side comparison of capacity quotas, display modules, procurement, CRM, and
              platform entitlements synced live from SCANZA&apos;s plan matrix.
            </p>
          </div>

          <div className="pr-table-card">
            <div className="pr-table-scroll">
              <table className="pr-comp-table">
                <thead>
                  <tr>
                    <th className="pr-th-feat">Platform Capabilities</th>
                    {visiblePlans.map((plan) => (
                      <th key={plan.id} className={plan.highlighted ? "pop-col" : undefined}>
                        {plan.highlighted && <span className="pop-col-badge">Most Popular</span>}
                        <span>{plan.name}</span>
                        <small>
                          {billing === "yearly"
                            ? `₹${plan.annualPriceInr.toLocaleString("en-IN")}/yr`
                            : `₹${plan.monthlyPriceInr.toLocaleString("en-IN")}/mo`}
                        </small>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="pr-cat-row">
                    <td colSpan={visiblePlans.length + 1}>Usage &amp; Resource Quotas</td>
                  </tr>
                  <tr>
                    <td className="pr-td-feat">Included Dining Tables</td>
                    {visiblePlans.map((p) => (
                      <td key={p.id} className={p.highlighted ? "pop-col" : undefined}>
                        {renderCell(p.maxTables === null ? "Unlimited" : `Up to ${p.maxTables}`)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="pr-td-feat">Monthly Order Quota</td>
                    {visiblePlans.map((p) => (
                      <td key={p.id} className={p.highlighted ? "pop-col" : undefined}>
                        {renderCell(
                          p.maxMonthlyOrders === null
                            ? "Unlimited"
                            : `Up to ${p.maxMonthlyOrders.toLocaleString("en-IN")}`
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="pr-td-feat">Team &amp; Staff Accounts</td>
                    {visiblePlans.map((p) => (
                      <td key={p.id} className={p.highlighted ? "pop-col" : undefined}>
                        {renderCell(p.maxStaff === null ? "Unlimited" : `Up to ${p.maxStaff}`)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="pr-td-feat">Restaurant Outlets</td>
                    {visiblePlans.map((p) => (
                      <td key={p.id} className={p.highlighted ? "pop-col" : undefined}>
                        {renderCell(p.maxOutlets === null ? "Unlimited" : String(p.maxOutlets))}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="pr-td-feat">Media Storage</td>
                    {visiblePlans.map((p) => (
                      <td key={p.id} className={p.highlighted ? "pop-col" : undefined}>
                        {renderCell(
                          p.maxStorageMb === null
                            ? "Unlimited"
                            : p.maxStorageMb >= 1024
                              ? `${Math.round(p.maxStorageMb / 1024)} GB`
                              : `${p.maxStorageMb} MB`
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="pr-td-feat">QR Order Commission</td>
                    {visiblePlans.map((p) => (
                      <td key={p.id} className={p.highlighted ? "pop-col" : undefined}>
                        {renderCell("0% Commission")}
                      </td>
                    ))}
                  </tr>

                  {featureGroups.map(([category, defs]) => (
                    <Fragment key={category}>
                      <tr className="pr-cat-row">
                        <td colSpan={visiblePlans.length + 1}>{category}</td>
                      </tr>
                      {defs.map((feat) => (
                        <tr key={feat.key}>
                          <td className="pr-td-feat">{feat.name}</td>
                          {visiblePlans.map((p) => (
                            <td key={p.id} className={p.highlighted ? "pop-col" : undefined}>
                              {renderCell(isPlanFeatureEnabled(p, feat.key))}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pr-table-foot">
              <span>
                <HelpCircle size={14} /> Note: All limits and feature entitlements above are read
                live from your SCANZA subscription catalog and enforced automatically across workspaces.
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
              Want full details on roles, multi-tenant security, or KDS workflows?{" "}
              <Link
                to="/faq"
                style={{ color: "var(--color-primary)", fontWeight: 700, textDecoration: "underline" }}
              >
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
          <span className="pr-cta-pill">Free Trial Available • 0% Order Commission</span>
          <h2>Start modernizing your restaurant today—risk free.</h2>
          <p>
            Try SCANZA on your tables without a credit card, or talk to our team to walk through a
            live demo for your dining floor.
          </p>
          <div className="pr-cta-row">
            <Link className="pr-btn light" to="/signup">
              Start free trial <ArrowRight size={16} />
            </Link>
            <Link className="pr-btn line" to="/login">
              Sign in to workspace
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
