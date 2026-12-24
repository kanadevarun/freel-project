import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Compass, Handshake, LockKeyhole } from 'lucide-react';
import { TEAMS } from '../product/modules';
import { PAGE_CONTENT } from '../product/content';
import { PageLoader, ScrollProgress, TiltCard, MagneticBtn, Timeline, StickyStackCards, Reveal, SectionHeader, StickyShowcase } from './LandingComponents';
import CinematicHero from './CinematicHero';
import GlobalScale from './GlobalScale';
import HowFreightMoves from './HowFreightMoves';
import CommandCenter from './CommandCenter';
import './PlatformPreview.css';
import './Landing.css';

const PREVIEW_SHOTS = {
  rfqs: { src: '/images/product/rfqs.webp', alt: 'RFQs grouped by stage (sample data)' },
  quotes: { src: '/images/product/quotations.webp', alt: 'Quotations with prices and margins (sample data)' },
  bookings: { src: '/images/product/bookings.webp', alt: 'Carrier bookings with their status (sample data)' },
  shipments: { src: '/images/product/shipment-detail.webp', alt: 'A shipment with its route and milestones (sample data)' },
  invoices: { src: '/images/product/invoices.webp', alt: 'Invoices with balances and due dates (sample data)' },
};

export default function Landing() {
  const [activeTab, setActiveTab] = useState('rfqs');

  return (
    <>
      <PageLoader />
      <ScrollProgress />

      {/* ═══ CINEMATIC HERO ═══ */}
      <CinematicHero />

      {/* ═══ GLOBAL SCALE — Cinematic Introduction ═══ */}
      <GlobalScale />

      {/* ═══ HOW FREIGHT MOVES — Cinematic Storytelling ═══ */}
      <HowFreightMoves />

      {/* ═══ COMMAND CENTER — Visibility & Control ═══ */}
      <CommandCenter />

      {/* ═══ WHAT'S INSIDE — real product facts ═══ */}
      <Reveal>
        <section className="counters-section">
          <div className="container-lg">
            <div className="counters-grid facts-grid">
              {[
                ['Gmail & Outlook', 'Shared team inbox'],
                ['MSC · Maersk · ONE · Hapag-Lloyd', 'Carrier connections'],
                ['Approved', 'Before any quote goes out'],
                ['Role by role', 'Access for every desk'],
              ].map(([v, l]) => (
                <div key={l}>
                  <div className="counter-num fact-val">{v}</div>
                  <div className="counter-label">{l}</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </Reveal>

      {/* ═══ SERVICES — 3D Tilt Cards ═══ */}
      <section className="section-padding bg-white border-t border-slate-100">
        <div className="container-lg">
          <Reveal>
            <SectionHeader label="Every Mode" title="Run Air, Sea and Road Jobs in One Place"
              subtitle="LogisticsHQ is software for freight forwarders. Every kind of job gets the same quotes, bookings, tracking and billing." />
          </Reveal>
          <div className="services-grid">
            {[
              { img: '/images/product/scenes/air-cargo.webp', badge: 'Air Freight', title: 'Air jobs', desc: 'Quote, manage and bill air freight jobs alongside the rest of your work, with milestones you update as the cargo moves.', s1: 'Quotes', s1l: 'and bookings', s2: 'Milestones', s2l: 'by hand', to: '/services/air-freight' },
              { img: '/images/sea-freight/Figure_overlooking_container_ship_202606071550.jpeg', badge: 'Sea Freight', title: 'Ocean FCL & LCL', desc: 'Book with MSC and Maersk, search MSC and ONE sailings, and track with MSC, Maersk, ONE and Hapag-Lloyd.', s1: 'Bookings', s1l: 'to the carrier', s2: 'Tracking', s2l: 'from the carrier', to: '/services/sea-freight' },
              { img: '/images/road-freight/Figure_watching_semi_trucks_travel_202606071631.jpeg', badge: 'Road Transport', title: 'Road legs', desc: 'Truck legs and domestic moves on the same shipment as the main job, with documents and costs kept together.', s1: 'One', s1l: 'shipment record', s2: 'Costs', s2l: 'and invoices', to: '/services/road-transport' },
            ].map((s, i) => (
              <Reveal key={i} delay={`reveal-delay-${i + 1}`}>
                <TiltCard>
                  <Link to={s.to} className="service-card" style={{ display: 'block', textDecoration: 'none' }}>
                    <div className="service-card-image">
                      <img src={s.img} alt={s.title} />
                      <div className="service-badge">{s.badge}</div>
                    </div>
                    <div className="service-card-content">
                      <h3 className="text-xl font-bold text-brand-navy mb-3">{s.title}</h3>
                      <p className="text-slate-600 text-sm leading-relaxed mb-6">{s.desc}</p>
                      <div className="service-stats">
                        <div><span className="font-bold text-brand-navy">{s.s1}</span> <span className="text-slate-500">{s.s1l}</span></div>
                        <div className="w-px bg-slate-200"></div>
                        <div><span className="font-bold text-brand-navy">{s.s2}</span> <span className="text-slate-500">{s.s2l}</span></div>
                      </div>
                    </div>
                  </Link>
                </TiltCard>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ HOW IT WORKS — Timeline ═══ */}
      <section className="section-padding timeline-section">
        <div className="container-lg">
          <Reveal>
            <SectionHeader label="How It Works" title="From First Email to Final Payment"
              subtitle="Four steps your team already does every day, now in one place." />
          </Reveal>
          <Timeline />
        </div>
      </section>

      {/* ═══ MULTI-MODAL DOMINANCE (3D Stacking Cards) ═══ */}
      <section className="section-padding bg-slate-50" style={{ paddingBottom: 0 }}>
        <div className="container-lg">
          <Reveal>
            <SectionHeader label="Every Mode" title="One Workspace, Every Kind of Job"
              subtitle="Road, ocean and air jobs share the same quotes, bookings, documents and invoices." />
          </Reveal>
        </div>

        <div style={{ width: '100%', padding: '0 20px', maxWidth: '1600px', margin: '0 auto' }}>
          <StickyStackCards cards={[
            {
              title: "Road Transport",
              desc: "Keep truck legs, FTL and part loads on the same shipment as the main job, with documents, costs and invoices in one record.",
              src: "/images/hero_logistics_hub_1779795325054.png"
            },
            {
              title: "Ocean Freight",
              desc: "FCL and LCL jobs with bookings sent to MSC and Maersk, sailing schedules from MSC and ONE, and tracking from four carriers.",
              src: "/images/hero_cargo_ship_1779795287924.png"
            },
            {
              title: "Air Freight",
              desc: "Quote and manage air jobs next to your ocean work, with milestones, documents and billing in the same place.",
              src: "/images/hero_cargo_plane_1779795307360.png"
            }
          ]} />
        </div>
      </section>

      {/* ═══ PLATFORM PREVIEW ═══ */}
      <section className="platform-preview-section">
        {/* Glows */}
        <div className="pp-glow pp-glow-left"></div>
        <div className="pp-glow pp-glow-right"></div>

        <div className="container-md relative z-10">
          {/* Header */}
          <Reveal>
            <div className="pp-header">
              <div className="pp-badge">Platform Preview</div>
              <h2 className="pp-title">Run Your Forwarding Business<br/>From One Workspace</h2>
              <p className="pp-subtitle">
                RFQs, quotes, carrier bookings, shipments and invoices, each handing over to the next. These are the real screens, shown with sample data.
              </p>
            </div>
          </Reveal>

          <Reveal delay="reveal-delay-2">
            <div className="pp-dashboard-area">
              
              {/* Status Indicator */}
              <div className="pp-status-indicator">
                <span className="status-dot-green"></span> The real app <span className="text-slate-300 mx-2">|</span> Sample data
              </div>

              {/* Tabs */}
              <div className="pp-tabs">
                {[
                  { id: 'rfqs', label: '📋 RFQs' },
                  { id: 'quotes', label: '💬 Quotes' },
                  { id: 'bookings', label: '⚓ Bookings' },
                  { id: 'shipments', label: '📍 Shipments' },
                  { id: 'invoices', label: '🧾 Invoices' },
                ].map(t => (
                  <button key={t.id} className={`pp-tab ${activeTab === t.id ? 'active' : ''}`}
                    onClick={() => setActiveTab(t.id)}>{t.label}</button>
                ))}
              </div>

              {/* Showcase Container */}
              <div className="pp-showcase-container">
                <div className="platform-browser">
                  <div className="platform-bar">
                    <span className="platform-dot" style={{ background: '#FF5F56' }} />
                    <span className="platform-dot" style={{ background: '#FFBD2E' }} />
                    <span className="platform-dot" style={{ background: '#27C93F' }} />
                    <span className="text-xs text-slate-400 ml-4">🔒 app.logisticshq.in</span>
                  </div>
                  <div className="platform-content">
                    <div key={activeTab} className="tab-content-animate">
                      <img
                        src={PREVIEW_SHOTS[activeTab].src}
                        alt={PREVIEW_SHOTS[activeTab].alt}
                        className="preview-shot"
                        loading="lazy"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ═══ 50/50 STICKY SHOWCASE — Why LogisticsHQ ═══ */}
      <section className="bg-white" style={{ padding: '120px 0' }}>
        <div className="container-lg">
          <Reveal>
            <SectionHeader label="Why LogisticsHQ" labelColor="teal" title="Built for the Way Logistics Actually Works"
              subtitle="Built with freight forwarders, around the work they already do: enquiries, quotes, bookings, shipments and invoices." />
          </Reveal>

          <StickyShowcase features={[
            {
              id: 'inbox',
              title: 'Enquiries Never Get Lost',
              desc: 'Connect your Gmail or Outlook mailbox. Customer emails are linked to the right lead, and rate requests become RFQs with the route, cargo and dates picked out for you to check.',
              stats: [{ v: 'Shared', l: 'Team inbox' }, { v: 'Checked', l: 'By you' }],
              image: '/images/product/email.webp'
            },
            {
              id: 'quotes',
              title: 'Quotes With the Margin in View',
              desc: 'Build quotes from charges and templates, see cost, sell and margin, and send nothing until it is approved. Customers can accept online.',
              stats: [{ v: 'Approved', l: 'Before sending' }, { v: 'Online', l: 'Acceptance' }],
              image: '/images/product/quotations.webp'
            },
            {
              id: 'shipments',
              title: 'Shipments You Can See',
              desc: 'Bookings go to MSC and Maersk, tracking comes from MSC, Maersk, ONE and Hapag-Lloyd, and delays are flagged before the customer asks.',
              stats: [{ v: 'Milestones', l: 'Booked to delivered' }, { v: 'Problems', l: 'Flagged early' }],
              image: '/images/product/shipment-detail.webp'
            },
            {
              id: 'billing',
              title: 'Invoices From the Shipment',
              desc: 'Invoice straight from the shipment\'s charges, record part and full payments, and see what is overdue for every customer.',
              stats: [{ v: 'Part', l: 'Or full payments' }, { v: 'Overdue', l: 'At a glance' }],
              image: '/images/product/invoices.webp'
            }
          ]} />
        </div>
      </section>

      {/* ═══ BY TEAM ═══ */}
      <section className="section-padding desk-section">
        <div className="container-lg">
          <Reveal>
            <SectionHeader label="Built for every desk" title="One System, Five Desks"
              subtitle="Sales, pricing, operations, finance and management each get the screens they need, all working on the same records." />
          </Reveal>
          <div className="desk-grid">
            {TEAMS.map((t, i) => (
              <Reveal key={t.id} delay={`reveal-delay-${(i % 3) + 1}`}>
                <Link to={t.path} className="desk-card" style={{ '--desk-img': `url(/images/product/scenes/${t.id}.webp)` }}>
                  <span className="desk-tag">{t.menuTitle}</span>
                  <strong>{PAGE_CONTENT[t.id]?.featuresTitle || t.menuTitle}</strong>
                  <span className="desk-text">{PAGE_CONTENT[t.id]?.featuresSub}</span>
                  <em>See how <ArrowRight size={16} aria-hidden="true" /></em>
                </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ FIRST FORWARDERS ═══ */}
      <section className="section-padding early-section">
        <div className="container-lg">
          <Reveal>
            <SectionHeader label="Early Access" title="Be One of Our First Forwarders"
              subtitle="LogisticsHQ is new. We are onboarding our first freight forwarders now, and working closely with each one." />
          </Reveal>
          <div className="early-grid">
            {[
              { Icon: Handshake, n: '01', title: 'Set up with you', text: 'We set up your company with you: your team, your roles, your mailbox and your carrier accounts.' },
              { Icon: Compass, n: '02', title: 'Shape what comes next', text: 'Tell us what your desk needs. Early customers decide which carriers and features we add next.' },
              { Icon: LockKeyhole, n: '03', title: 'Your data stays yours', text: 'Each company\'s records are kept apart, and every request is checked against the person\'s role.' },
            ].map(({ Icon, n, title, text }, i) => (
              <Reveal key={title} delay={`reveal-delay-${i + 1}`}>
                <div className="early-card">
                  <span className="early-num" aria-hidden="true">{n}</span>
                  <span className="early-badge"><Icon size={24} aria-hidden="true" /></span>
                  <strong>{title}</strong>
                  <p>{text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ DARK CTA ═══ */}
      <section className="section-padding dark-cta">
        <div className="container-sm text-center relative z-10">
          <Reveal>
            <h2 className="text-3xl md:text-4xl font-black mb-4">Ready to see it with your own lanes?</h2>
            <p className="max-w-lg mx-auto mb-8">Book a demo and we will walk you through LogisticsHQ with your carriers and your kind of shipments.</p>
            <div className="flex flex-col sm:flex-row justify-center items-center gap-4">
              <MagneticBtn><Link to="/demo" className="btn-primary">Book a Demo →</Link></MagneticBtn>
              <MagneticBtn><Link to="/contact" className="btn-secondary" style={{ borderColor: '#94A3B8', color: '#94A3B8' }}>Talk to Sales</Link></MagneticBtn>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
