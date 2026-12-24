import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trophy, CircleCheck, CircleHelp, ClipboardList, Inbox, IndianRupee, ListChecks, Mail, Package, Phone, Radar, Scale, Sheet, Workflow } from 'lucide-react';
import PropTypes from 'prop-types';
import './RFQLanding.css';

/** Maps the page's old emoji keys to SVG icons (no emoji as icons). */
const ICONS = {
  '☑️': ListChecks,
  '⚖️': Scale,
  '✅': CircleCheck,
  '💰': IndianRupee,
  '📊': Sheet,
  '📋': ClipboardList,
  '📞': Phone,
  '📡': Radar,
  '📥': Inbox,
  '📦': Package,
  '📧': Mail,
  '🤦': CircleHelp,
  '🤖': Workflow,
};
function Ico({ e, size = 20 }) {
  const C = ICONS[e];
  return C ? <C size={size} aria-hidden="true" /> : null;
}
Ico.propTypes = { e: PropTypes.string, size: PropTypes.number };


/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   SCROLL REVEAL
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
function useReveal(threshold = 0.1) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([e]) => { if (e.isIntersecting) { el.classList.add('r3-visible'); obs.unobserve(el); } },
      { threshold }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [threshold]);
  return ref;
}

function R({ children, d = '', className = '' }) {
  const ref = useReveal();
  return <div ref={ref} className={`r3-reveal ${d} ${className}`}>{children}</div>;
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   ANIMATED COUNTER
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
function Counter({ to, decimals = 0, prefix = '', suffix = '' }) {
  const [v, setV] = useState(0);
  const ref = useRef(null);
  useEffect(() => {
    let go = false;
    const obs = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !go) {
        go = true;
        const t0 = performance.now();
        const dur = 2000;
        const tick = (now) => {
          const p = Math.min((now - t0) / dur, 1);
          const ease = 1 - Math.pow(1 - p, 4);
          setV(ease * to);
          if (p < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }
    }, { threshold: 0.4 });
    if (ref.current) obs.observe(ref.current);
    return () => obs.disconnect();
  }, [to]);
  return <span ref={ref}>{prefix}{v.toFixed(decimals)}{suffix}</span>;
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   LIVE AUCTION PANEL
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
const SEED_BIDS = [
  { id: 1, name: 'Transporter A', rate: 48500 },
  { id: 2, name: 'Transporter B', rate: 47900 },
  { id: 3, name: 'Transporter C', rate: 46200 },
];

function LivePanel() {
  // A static sample: the buy rates a forwarder has collected for one RFQ, cheapest first.
  const bids = [...SEED_BIDS].sort((x, y) => x.rate - y.rate);

  const best = bids[0]?.rate || 46200;
  const worst = bids[bids.length - 1]?.rate || 48500;
  const savings = (((worst - best) / worst) * 100).toFixed(1);

  return (
    <div className="r3-hero-panel">
      {/* macOS chrome */}
      <div className="r3-panel-chrome">
        <div className="r3-chrome-dots">
          <span style={{ background: '#ef4444' }} />
          <span style={{ background: '#f59e0b' }} />
          <span style={{ background: '#22c55e' }} />
        </div>
        <div className="r3-chrome-url">logisticshq.in / rfq / #9921 / rates</div>
        <div className="r3-panel-live-tag">
          <span className="r3-panel-live-dot" />
          Sample
        </div>
      </div>

      <div className="r3-panel-body">
        {/* Route */}
        <div className="r3-panel-route">
          <div>
            <div className="r3-panel-route-from">Mumbai → Chennai</div>
            <div className="r3-panel-route-meta">
              <span className="r3-panel-route-tag">FTL</span>
              <span className="r3-panel-route-tag">22 Tons</span>
              <span className="r3-panel-route-tag">Dry Cargo</span>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--r3-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '4px' }}>Quote due</div>
            <div style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--r3-blue-d)' }}>
              Today
            </div>
          </div>
        </div>

        {/* Bids */}
        <div className="r3-panel-bids-label">
          <span>Buy rates · {bids.length} transporters</span>
          <span className="r3-panel-timer">Quote due today</span>
        </div>
        <div className="r3-bid-list">
          {bids.map((b, i) => (
            <div
              key={b.id}
              className={`r3-bid-row ${i === 0 ? 'r3-bid-winner' : ''}`}
            >
              <div>
                <div className="r3-bid-vendor">{b.name}</div>
                <div className="r3-bid-time">{i === 0 ? 'Cheapest' : `+₹${(b.rate - bids[0].rate).toLocaleString('en-IN')}`}</div>
              </div>
              <div className="r3-bid-right">
                <div className="r3-bid-price">₹{b.rate.toLocaleString('en-IN')}</div>
                {i === 0 && <span className="r3-bid-badge r3-bid-best">Use this</span>}
              </div>
            </div>
          ))}
        </div>

        {/* Savings */}
        <div className="r3-panel-savings">
          <div>
            <div className="r3-panel-savings-label">Spread between buy rates</div>
            <div style={{ fontSize: '0.65rem', color: 'var(--r3-muted)', marginTop: '2px' }}>Sample data</div>
          </div>
          <div className="r3-panel-savings-val">↓ {savings}%</div>
        </div>
      </div>

      {/* Floating badges */}
      <div className="r3-float-badge" style={{ bottom: -18, left: -24 }}>
        <div className="r3-float-badge-icon" style={{ background: 'rgba(13,148,136,0.1)' }}><Ico e="💰" /></div>
        <div>
          <div className="r3-float-badge-val">Margin shown</div>
          <div className="r3-float-badge-sub">Buy vs sell, per charge</div>
        </div>
      </div>
      <div className="r3-float-badge" style={{ top: 60, right: -28 }}>
        <div className="r3-float-badge-icon" style={{ background: 'rgba(14,165,233,0.1)' }}><Ico e="✅" /></div>
        <div>
          <div className="r3-float-badge-val">Approved</div>
          <div className="r3-float-badge-sub">Before it is sent</div>
        </div>
      </div>
    </div>
  );
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   VENDOR RACE (WOW SECTION)
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
const RACE_INIT = [
  { name: 'Transporter D', rate: 52000 },
  { name: 'Transporter B', rate: 49500 },
  { name: 'Transporter C', rate: 48000 },
  { name: 'Transporter A', rate: 46200 },
];

function VendorRace() {
  // A static sample of buy rates for one lane, cheapest first.
  const maxR = 52000;
  const pairs = [...RACE_INIT].sort((a, b) => a.rate - b.rate);

  return (
    <div className="r3-race">
      {pairs.map((v, i) => {
        const pct = Math.round((1 - (v.rate - 43000) / (maxR - 43000)) * 80 + 12);
        return (
          <div key={v.name} className={`r3-race-row ${i === 0 ? 'r3-race-winner' : ''}`}>
            <div className="r3-race-bar" style={{ width: `${pct}%` }} />
            <span className="r3-race-name">{v.name}</span>
            <span className="r3-race-price">₹{v.rate.toLocaleString('en-IN')}</span>
            {i === 0 && <span className="r3-race-win-badge">Cheapest</span>}
          </div>
        );
      })}
    </div>
  );
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   HOW IT WORKS STEPS (WITH IMAGES)
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
const STEPS = [
  { img: '/images/product/scenes/sales-crm.webp', n: 'Step 01', title: 'Capture the RFQ', desc: 'From an email or typed in, with a checklist of what is missing.' },
  { img: '/images/product/scenes/quotes.webp', n: 'Step 02', title: 'Price it', desc: 'Add buy and sell rates per charge and see your margin.' },
  { img: '/images/product/scenes/for-pricing.webp', n: 'Step 03', title: 'Approve & send', desc: 'A manager approves before the quote goes out.' },
  { img: '/images/product/scenes/carrier-bookings.webp', n: 'Step 04', title: 'Book it', desc: 'An accepted quote becomes a booking.' },
];

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   AUTOMATION STEPS
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
const AUTO_STEPS = [
  { icon: '📧', title: 'Email arrives', sub: 'A customer\'s enquiry lands in your Gmail or Outlook inbox.' },
  { icon: '📋', title: 'RFQ created', sub: 'Turn the email into an RFQ without retyping it.' },
  { icon: '☑️', title: 'Gaps flagged', sub: 'A checklist shows what is still missing: cargo, dates, Incoterm.' },
  { icon: '💰', title: 'Quote priced', sub: 'Charges with buy and sell rates, and the margin on each.' },
  { icon: '✅', title: 'Approved & sent', sub: 'A manager approves; the customer\'s answer is recorded.' },
];



/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   MAIN PAGE
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
export default function RFQLanding() {
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setActiveStep(s => (s + 1) % STEPS.length), 2800);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="r3">

      {/* ═══════════════════════════════════════
          § 1 — HERO
          ═══════════════════════════════════════ */}
      <section className="r3-hero" id="rfq-hero">
        <div className="r3-wrap">
          <div className="r3-hero-grid">

            {/* Left */}
            <R>
              <div className="r3-eyebrow">
                <span className="r3-eyebrow-dot" />
                RFQ Management
              </div>
              <h1 className="r3-hero-h1">
                Every RFQ,<br />
                <span className="r3-grad">Answered.</span>
              </h1>
              <p className="r3-hero-sub">
                <span><strong>Capture every enquiry.</strong> From email or typed in.</span>
                <span><strong>Price, approve and send.</strong> Then book what is won.</span>
              </p>
              <div className="r3-ctas">
                <Link to="/demo" className="r3-btn r3-btn-primary">
                  Book a demo →
                </Link>
                <a href="#rfq-wow" className="r3-btn r3-btn-ghost">
                  See how pricing works ↓
                </a>
              </div>
            </R>

            {/* Right — Live Auction Panel */}
            <R d="r3-d2">
              <div style={{ position: 'relative', paddingTop: '20px', paddingBottom: '24px', paddingRight: '36px' }}>
                <LivePanel />
              </div>
            </R>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════
          § 2 — OLD WAY VS NEW WAY
          ═══════════════════════════════════════ */}
      <section className="r3-compare" id="rfq-compare">
        <div className="r3-wrap">
          <R>
            <span className="r3-section-kicker">Why LogisticsHQ</span>
            <h2 className="r3-compare-headline">
              Why Juggle Enquiries In Inboxes<br />And Spreadsheets?
            </h2>
            <p className="r3-compare-sub">Keep every RFQ, rate and quote in one place.</p>
          </R>

          <div className="r3-compare-grid">
            {/* Old Way (Stylized) */}
            <R d="r3-d1" className="r3-compare-side r3-compare-old r3-styled-old">
              <div className="r3-styled-old-header">
                <span className="r3-compare-tag old" style={{ marginBottom: 0 }}>The Old Way</span>
                <div className="r3-styled-old-time">
                  <span>Average Time</span>
                  <strong>Slow & scattered</strong>
                </div>
              </div>
              
              <div className="r3-styled-old-body">
                <p className="r3-styled-old-desc">Enquiries scattered across inboxes, rates in spreadsheets, and quotes nobody checked.</p>
                
                <div className="r3-styled-old-list">
                  {[
                    { icon: '📧', val: '✉', label: 'Enquiries lost in inboxes', color: 'r3-c-amber' },
                    { icon: '📞', val: '☎', label: 'Calls to chase rates', color: 'r3-c-red' },
                    { icon: '📊', val: '▦', label: 'Rates in spreadsheets', color: 'r3-c-gray' },
                    { icon: '🤦', val: '?', label: 'Quotes sent unchecked', color: 'r3-c-red' },
                  ].map((item, i) => (
                    <div key={i} className="r3-styled-old-item">
                      <div className={`r3-styled-old-icon ${item.color}`}><Ico e={item.icon} /></div>
                      <div className="r3-styled-old-text">
                        <strong>{item.val}</strong> {item.label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              
              <div className="r3-styled-old-footer">
                <div className="r3-styled-old-error">
                  <span className="r3-error-dot"></span> High risk of manual error
                </div>
              </div>
            </R>

            {/* VS divider */}
            <div className="r3-compare-vs">VS</div>

            {/* New Way */}
            <R d="r3-d2" className="r3-compare-side r3-compare-new">
              <span className="r3-compare-tag new">LogisticsHQ RFQ</span>
              <div className="r3-new-flow">
                {[
                  { icon: '📋', text: 'One RFQ', sub: 'Enter shipment details once' },
                  { icon: '💰', text: 'Price', sub: 'Buy and sell rates per charge' },
                  { icon: '✅', text: 'Approve', sub: 'Checked before it goes out' },
                  { icon: '📦', text: 'Book', sub: 'Won quotes become bookings' },
                ].map((item, i) => (
                  <div key={i} className="r3-new-flow-item">
                    <div className="r3-new-flow-icon"><Ico e={item.icon} /></div>
                    <div>
                      <div className="r3-new-flow-text">{item.text}</div>
                      <div className="r3-new-flow-sub">{item.sub}</div>
                    </div>
                    <div className="r3-new-flow-check">✓</div>
                  </div>
                ))}
              </div>

              <div style={{
                marginTop: '28px', padding: '16px 20px',
                background: 'rgba(20,184,166,0.12)', border: '1px solid rgba(20,184,166,0.25)',
                borderRadius: 'var(--r3-radius)', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              }}>
                <div>
                  <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'rgba(20,184,166,0.8)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '4px' }}>Time saved per shipment</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: 900, color: '#5eead4', letterSpacing: '-0.04em' }}>Inbox → quote → booking</div>
                </div>
                <Trophy size={32} aria-hidden="true" />
              </div>
            </R>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════
          § 3 — HOW IT WORKS (WITH IMAGES)
          ═══════════════════════════════════════ */}
      <section className="r3-steps" id="rfq-steps">
        <div className="r3-wrap">
          <R className="r3-steps-header">
            <span className="r3-section-kicker">How It Works</span>
            <h2 className="r3-section-title">One RFQ. Four Simple Steps.</h2>
            <p className="r3-section-sub">From the customer's email to a booking, in one record.</p>
          </R>
          <div className="r3-steps-track">
            {STEPS.map((s, i) => (
              <R key={i} d={`r3-d${i + 1}`}>
                <div
                  className={`r3-step ${i === activeStep ? 'r3-step-active' : ''}`}
                  onClick={() => setActiveStep(i)}
                >
                  <div className="r3-step-image-card">
                    <img src={s.img} alt={s.title} />
                  </div>
                  <div className="r3-step-number">{s.n}</div>
                  <div className="r3-step-title">{s.title}</div>
                  <div className="r3-step-desc">{s.desc}</div>
                </div>
              </R>
            ))}
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════
          § 4 — LIVE SAVINGS DEMO (WOW)
          ═══════════════════════════════════════ */}
      <section className="r3-wow" id="rfq-wow">
        <div className="r3-wow-glow" />
        <div className="r3-wrap" style={{ position: 'relative', zIndex: 1 }}>
          <R>
            <span className="r3-section-kicker" style={{ color: 'rgba(14,165,233,0.8)', justifyContent: 'center', display: 'flex' }}>Buy Rates</span>
            <h2 className="r3-wow-headline">Compare Your Buy Rates<br />Before You Quote.</h2>
            <p className="r3-wow-sub">Enter the rates your transporters and carriers give you, see which is cheapest, and set your sell price with the margin in view.</p>
          </R>

          {/* Cinematic Freight Banner */}
          <R d="r3-d1">
            <div className="r3-wow-banner">
              <img src="/images/road-freight/Figure_watching_semi_trucks_travel_202606071631.jpeg" alt="Freight Trucks Highway" />
              <div className="r3-wow-banner-overlay" />
            </div>
          </R>

          {/* Price cascade */}
          <R d="r3-d2">
            <div className="r3-cascade">
              {[
                { price: '₹52,000', label: 'Rate 1', old: true },
                { arrow: '→' },
                { price: '₹49,500', label: 'Rate 2', old: true },
                { arrow: '→' },
                { price: '₹48,000', label: 'Rate 3', old: true },
                { arrow: '→' },
                { price: '₹46,200', label: 'Cheapest ✓', winner: true },
              ].map((item, i) => item.arrow ? (
                <span key={i} className="r3-cascade-arrow">{item.arrow}</span>
              ) : (
                <div key={i} className="r3-cascade-item">
                  <div className={`r3-cascade-price ${item.old ? 'r3-old' : ''} ${item.winner ? 'r3-winner' : ''}`}>
                    {item.price}
                  </div>
                  <div className={`r3-cascade-label ${item.winner ? 'r3-winner-label' : ''}`}>{item.label}</div>
                </div>
              ))}
            </div>
          </R>

          {/* Live race */}
          <R d="r3-d3">
            <VendorRace />
          </R>

          {/* Savings callout */}
          <R d="r3-d4">
            <div className="r3-savings-callout">
              <div>
                <div className="r3-savings-meta-title">Spread on this sample RFQ</div>
                <div className="r3-savings-meta-sub">Cheapest vs highest buy rate · sample data</div>
              </div>
              <div className="r3-savings-main">
                <Counter to={11.2} decimals={1} suffix="%" />
              </div>
            </div>
          </R>
        </div>
      </section>

      {/* ═══════════════════════════════════════
          § 5 — PRODUCT EXPERIENCE
          ═══════════════════════════════════════ */}
      <section className="r3-product" id="rfq-product">
        <div className="r3-wrap">
          <R className="r3-product-header">
            <span className="r3-section-kicker">The Platform</span>
            <h2 className="r3-section-title">Everything In One Place.</h2>
            <div className="r3-product-pills">
              {['RFQs', 'Quotes', 'Margins', 'Approvals', 'Bookings', 'Reports'].map((p, i) => (
                <span key={i} className="r3-product-pill">{p}</span>
              ))}
            </div>
          </R>

          <R d="r3-d1">
            <div className="r3-dashboard-mock-wrapper">
              {/* Floating Real-world Images */}
              <div className="r3-dash-float r3-float-1">
                <img src="/images/product/scenes/shipments.webp" alt="Live Shipment" />
                <div className="r3-float-tag">Live Tracking</div>
              </div>
              <div className="r3-dash-float r3-float-2">
                <img src="/images/product/scenes/port-team.webp" alt="Carrier Confirmed" />
                <div className="r3-float-tag">Carrier Ready</div>
              </div>
              <div className="r3-dash-float r3-float-3">
                <img src="/images/product/scenes/warehouse.webp" alt="Delivery Completed" />
                <div className="r3-float-tag">Delivered</div>
              </div>

              <div className="r3-dashboard-mock">
                {/* Top bar */}
                <div className="r3-dash-topbar">
                  <div className="r3-dash-topbar-dots">
                    <span style={{ background: '#ef4444' }} />
                    <span style={{ background: '#f59e0b' }} />
                    <span style={{ background: '#22c55e' }} />
                  </div>
                  <div className="r3-dash-topbar-title">LogisticsHQ — RFQ Management</div>
                  <div className="r3-dash-topbar-badge">3 Live RFQs</div>
                </div>

                {/* Body */}
                <div className="r3-dash-body">
                  {/* Sidebar */}
                  <div className="r3-dash-sidebar">
                    {[
                      { icon: '📋', label: 'My RFQs', badge: '3', active: true },
                      { icon: '📥', label: 'Quotes', badge: '12', active: false },
                      { icon: '⚖️', label: 'Compare', badge: null, active: false },
                      { icon: '✅', label: 'Awarded', badge: null, active: false },
                      { icon: '📡', label: 'Tracking', badge: null, active: false },
                      { icon: '📊', label: 'Reports', badge: null, active: false },
                    ].map((item, i) => (
                      <div key={i} className={`r3-dash-nav-item ${item.active ? 'active' : ''}`}>
                        <span className="r3-dash-nav-icon"><Ico e={item.icon} /></span>
                        {item.label}
                        {item.badge && <span className="r3-dash-nav-badge">{item.badge}</span>}
                      </div>
                    ))}
                  </div>

                  {/* Main */}
                  <div className="r3-dash-main">
                    <div className="r3-dash-main-title">
                      <span>Active RFQs</span>
                      <span style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--r3-blue-d)', cursor: 'pointer' }}>+ New RFQ</span>
                    </div>
                    <div className="r3-dash-stats-row">
                      {[
                        { val: '3', label: 'Open RFQs' },
                        { val: '2', label: 'Waiting For Approval' },
                        { val: '1', label: 'Won This Week' },
                      ].map((s, i) => (
                        <div key={i} className="r3-dash-stat">
                          <div className="r3-dash-stat-val">{s.val}</div>
                          <div className="r3-dash-stat-label">{s.label}</div>
                        </div>
                      ))}
                    </div>
                    <div className="r3-dash-rfq-list">
                      {[
                        { id: '#RFQ-9924', route: 'Mumbai → Pune', meta: 'FTL · 18T', status: 'r3-status-live', label: 'Pricing' },
                        { id: '#RFQ-9923', route: 'Delhi → Surat', meta: 'LTL · 4T', status: 'r3-status-pending', label: 'Waiting for approval' },
                        { id: '#RFQ-9921', route: 'Mumbai → Chennai', meta: 'FTL · 22T', status: 'r3-status-done', label: 'Won ✓' },
                      ].map((r, i) => (
                        <div key={i} className="r3-dash-rfq-row">
                          <div className="r3-dash-rfq-id">{r.id}</div>
                          <div>
                            <div className="r3-dash-rfq-route">{r.route}</div>
                            <div className="r3-dash-rfq-meta">{r.meta}</div>
                          </div>
                          <div className={`r3-dash-rfq-status ${r.status}`}>{r.label}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Right panel */}
                  <div className="r3-dash-panel">
                    <div className="r3-dash-panel-title">Buy rates · #RFQ-9921 · sample</div>
                    <div className="r3-dash-bid-preview">
                      {[
                        { v: 'Transporter A', p: '₹46,200', best: true },
                        { v: 'Transporter C', p: '₹47,800', best: false },
                        { v: 'Transporter B', p: '₹49,500', best: false },
                      ].map((b, i) => (
                        <div key={i} className={`r3-dash-bid-preview-row ${b.best ? 'best' : ''}`}>
                          <span className="r3-dash-bid-v">{b.v}</span>
                          <span className="r3-dash-bid-p">{b.p}</span>
                        </div>
                      ))}
                    </div>
                    <div className="r3-dash-margin">
                      <div className="r3-dash-margin-title">Your Margin</div>
                      <div className="r3-dash-margin-bar">
                        <div className="r3-dash-margin-fill" style={{ width: '28%' }} />
                      </div>
                      <div className="r3-dash-margin-label">
                        <span>Buy rate</span>
                        <span style={{ color: 'var(--r3-teal)', fontWeight: 700 }}>+18.4%</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </R>
        </div>
      </section>

      {/* ═══════════════════════════════════════
          § 6 — KEY BENEFITS (STATS WITH LOGISTICS BG)
          ═══════════════════════════════════════ */}
      <section 
        className="r3-stats" 
        id="rfq-stats"
        style={{ backgroundImage: 'url(/images/product/scenes/hub-services.webp)' }}
      >
        <div className="r3-stats-overlay" />
        <div className="r3-wrap" style={{ position: 'relative', zIndex: 1 }}>
          <R>
            <div className="r3-stats-grid">
              {[
                { word: 'Email', label: 'RFQs From Your Inbox', color: 'r3-c-navy' },
                { word: 'Per charge', label: 'Buy, Sell & Margin', color: 'r3-c-blue' },
                { word: 'Approved', label: 'Before Quotes Go Out', color: 'r3-c-teal' },
                { word: 'Booked', label: 'When The Customer Says Yes', color: 'r3-c-indigo' },
              ].map((s, i) => (
                <div key={i} className="r3-stat-cell">
                  <div className={`r3-stat-number r3-stat-word ${s.color}`}>
                    {s.word}
                  </div>
                  <div className="r3-stat-label">{s.label}</div>
                </div>
              ))}
            </div>
          </R>
        </div>
      </section>

      {/* ═══════════════════════════════════════
          § 7 — AUTOMATION
          ═══════════════════════════════════════ */}
      <section className="r3-auto" id="rfq-auto">
        <div className="r3-wrap">
          <div className="r3-auto-grid">
            
            {/* Left — Real logistics image */}
            <R d="r3-d1">
              <div className="r3-auto-image-side">
                <img src="/images/product/scenes/for-operations.webp" alt="Logistics Command Center" />
                <div className="r3-auto-image-badge">
                  <span className="r3-auto-badge-icon"><Ico e="🤖" /></span>
                  <span className="r3-auto-badge-text">From Inbox<br/>To Quote</span>
                </div>
              </div>
            </R>

            {/* Right — Flow & Copy */}
            <R d="r3-d2">
              <span className="r3-section-kicker">Automation</span>
              <h2 className="r3-auto-headline">
                Your Team Should Quote,<br />Not Retype.
              </h2>
              <p className="r3-auto-sub">
                A customer's email becomes an RFQ, the RFQ becomes a priced quote, and a won quote becomes a booking. Nobody copies details from one tool to another.
              </p>
              
              <div className="r3-auto-flow" style={{ marginTop: '32px' }}>
                {AUTO_STEPS.slice(0, 3).map((s, i) => (
                  <div key={i} className="r3-auto-step">
                    {i < 2 && <div className="r3-auto-step-line" />}
                    <div className="r3-auto-icon"><Ico e={s.icon} /></div>
                    <div>
                      <div className="r3-auto-text-title">{s.title}</div>
                      <div className="r3-auto-text-sub">{s.sub}</div>
                    </div>
                    <div className="r3-auto-auto-badge">Auto</div>
                  </div>
                ))}
              </div>
            </R>
          </div>
        </div>
      </section>



      {/* ═══════════════════════════════════════
          § 9 — FINAL CTA (CINEMATIC)
          ═══════════════════════════════════════ */}
      <section 
        className="r3-cta" 
        id="rfq-cta"
        style={{ backgroundImage: 'url(/images/product/scenes/carrier-connections.webp)' }}
      >
        <div className="r3-cta-overlay" />
        <div className="r3-wrap-sm">
          <R>
            <h2 className="r3-cta-headline">
              Answer Every RFQ.<br />
              <span className="r3-cta-accent">Win More Of Them.</span>
            </h2>
            <p className="r3-cta-sub">
              See how LogisticsHQ turns customer enquiries into priced, approved quotes and bookings. We are onboarding our first forwarders now.
            </p>
            <div className="r3-cta-buttons">
              <Link to="/demo" className="r3-btn-cta-primary">
                Book a demo →
              </Link>
              <Link to="/services/quotes" className="r3-btn-cta-ghost">
                RFQs &amp; Quotes
              </Link>
            </div>
            <div className="r3-cta-trust">
              {['Email to RFQ', 'Margin on every charge', 'Approval before sending'].map((t, i) => (
                <span key={i} className="r3-cta-trust-item">{t}</span>
              ))}
            </div>
          </R>
        </div>
      </section>

    </div>
  );
}
