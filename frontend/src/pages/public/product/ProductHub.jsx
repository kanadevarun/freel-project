import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight, BarChart3, Check, ClipboardList, Handshake, KeyRound, LayoutGrid, Navigation, Plane, Scroll, Shield, ShieldCheck, Ship, Stamp,
  Truck, Users, Workflow,
} from 'lucide-react';
import KnowledgeCTA from '../trade-intelligence/shared/KnowledgeCTA';
import ProductIcon from './ProductIcon';
import AppShot from './AppShot';
import { CARRIER_CONNECTIONS, MODULES, TEAMS } from './modules';
import { PAGE_CONTENT, WORKS_WITH } from './content';
import './product.css';

const SHOT = (n) => `/images/product/${n}.webp`;
const PHOTO = (n) => `/images/product/scenes/${n}.webp`;

/** The journey one job takes through LogisticsHQ; each step shows the screen that handles it. */
const FLOW = [
  { step: 'Enquiry', title: 'A customer emails for a rate', text: 'It lands in the shared inbox, linked to the customer, with the route, cargo and dates picked out.', image: SHOT('email'), to: '/services/sales-crm' },
  { step: 'RFQ', title: 'The email becomes an RFQ', text: 'One click creates the RFQ. A readiness check shows which details are still missing.', image: SHOT('rfqs'), to: '/services/quotes' },
  { step: 'Quote', title: 'Pricing builds the quote', text: 'Charge by charge, with buy, sell and margin on every line, or from a lane template.', image: SHOT('quotations'), to: '/services/quotes' },
  { step: 'Approval', title: 'A manager signs it off', text: 'The quote waits for approval, or goes back with changes. Nobody approves their own work.', image: SHOT('roles'), to: '/services/team-control' },
  { step: 'Booking', title: 'The carrier gets the booking', text: 'The accepted quote becomes a booking, sent to MSC or Maersk and followed to confirmation.', image: SHOT('bookings'), to: '/services/carrier-bookings' },
  { step: 'Shipment', title: 'The shipment is tracked', text: 'Milestones update from the carrier, and late or held shipments are flagged for your team.', image: SHOT('shipment-detail'), to: '/services/shipments' },
  { step: 'Invoice', title: 'Finance invoices the job', text: 'The invoice starts from the shipment\'s own charges, so nothing is retyped.', image: SHOT('invoices'), to: '/services/billing' },
  { step: 'Payment', title: 'The money comes in', text: 'Part and full payments are recorded, balances update, and reports stay current.', image: SHOT('reports'), to: '/services/billing' },
];

const PRINCIPLES = [
  { icon: ShieldCheck, title: 'Your data stays yours', text: 'Every company\'s records are kept apart and checked on every request.' },
  { icon: KeyRound, title: 'Your carriers, your accounts', text: 'Connect with your own carrier credentials, stored encrypted.' },
  { icon: Stamp, title: 'Nothing goes out unchecked', text: 'Quotes and messages can wait for a manager\'s approval.' },
  { icon: Handshake, title: 'Set up with you', text: 'We onboard each early customer ourselves, with your lanes and your mailbox.' },
];

const MODES = [
  { icon: Plane, title: 'Air freight', text: 'Quote, track and bill air jobs alongside the rest.', to: '/services/air-freight', image: '/images/trade-intelligence/air-cargo-loading.webp' },
  { icon: Ship, title: 'Sea freight', text: 'FCL and LCL, with MSC, Maersk, ONE and Hapag-Lloyd connected.', to: '/services/sea-freight', image: '/images/guides/sea-hero.webp' },
  { icon: Truck, title: 'Road transport', text: 'Truck legs and domestic moves on the same shipment.', to: '/services/road-transport', image: PHOTO('warehouse') },
  { icon: Scroll, title: 'Customs', text: 'Documents and checks for customs work, kept with the job.', to: '/services/customs', image: '/images/guides/customs-hero.webp' },
];

const TOOLS = [
  { icon: ClipboardList, title: 'RFQ management', text: 'Every rate request from enquiry to won.', to: '/solutions/rfq', image: PHOTO('quotes') },
  { icon: BarChart3, title: 'Rate comparison', text: 'Put carrier and vendor rates side by side.', to: '/solutions/rate-comparison', image: PHOTO('rate-comparison') },
  { icon: Navigation, title: 'Shipment tracking', text: 'Milestones and carrier tracking in one view.', to: '/solutions/tracking', image: PHOTO('shipments') },
  { icon: Shield, title: 'Compliance', text: 'Documents on the job, approvals and a record of every change.', to: '/solutions/compliance', image: PHOTO('compliance') },
];

const fadeUp = { initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, amount: 0.2 } };

function HubCard({ page, i }) {
  return (
    <motion.div {...fadeUp} transition={{ duration: 0.4, delay: (i % 3) * 0.06 }}>
      <Link to={page.path} className={`prd-hub-card prd-c-${page.color}`}>
        <span className="prd-hub-card-photo" style={{ backgroundImage: `url(${PHOTO(page.id)})` }} aria-hidden="true">
          <span className="prd-feature-icon"><ProductIcon name={page.icon} size={24} /></span>
        </span>
        <strong>{PAGE_CONTENT[page.id]?.featuresTitle || page.menuTitle}</strong>
        <small className="prd-hub-card-tag">{page.menuTitle}</small>
        <span>{page.subtitle}</span>
        <ul>
          {page.features.slice(0, 3).map((f) => (
            <li key={f.title}><Check size={15} aria-hidden="true" /> {f.title}</li>
          ))}
        </ul>
        <em>Explore {page.menuTitle} <ArrowRight size={15} aria-hidden="true" /></em>
      </Link>
    </motion.div>
  );
}

HubCard.propTypes = { page: PropTypes.object.isRequired, i: PropTypes.number.isRequired };

function LinkTiles({ items }) {
  return (
    <div className="prd-mode-grid">
      {items.map(({ icon: Icon, title, text, to, image }) => (
        <Link key={to} to={to} className="prd-mode" style={{ '--mode-img': `url(${image})` }}>
          <Icon size={24} aria-hidden="true" />
          <strong>{title}</strong>
          <span>{text}</span>
        </Link>
      ))}
    </div>
  );
}

LinkTiles.propTypes = { items: PropTypes.array.isRequired };

/** Click (or wait) through one job's journey; each step shows the screen that handles it. */
function Journey() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return undefined;
    const t = setInterval(() => setActive((a) => (a + 1) % FLOW.length), 4500);
    return () => clearInterval(t);
  }, [paused]);
  const cur = FLOW[active];
  return (
    <div className="prd-journey" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <ol className="prd-journey-steps" role="tablist" aria-label="One job through LogisticsHQ">
        {FLOW.map((f, i) => (
          <li key={f.step}>
            <button
              type="button" role="tab" aria-selected={i === active}
              className={`prd-journey-step${i === active ? ' is-active' : ''}${i < active ? ' is-done' : ''}`}
              onClick={() => { setActive(i); setPaused(true); }}
            >
              <span className="prd-journey-num">{String(i + 1).padStart(2, '0')}</span>
              {f.step}
            </button>
          </li>
        ))}
      </ol>
      <div className="prd-journey-stage" role="tabpanel">
        <motion.div key={cur.step} className="prd-journey-text" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.35 }}>
          <span className="prd-spot-kicker">Step {active + 1} of {FLOW.length} · {cur.step}</span>
          <h3>{cur.title}</h3>
          <p>{cur.text}</p>
          <Link to={cur.to} className="prd-journey-link">See how <ArrowRight size={16} aria-hidden="true" /></Link>
          <div className="prd-journey-bar" aria-hidden="true"><span style={{ width: `${((active + 1) / FLOW.length) * 100}%` }} /></div>
        </motion.div>
        <motion.div key={`${cur.step}-img`} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
          <AppShot src={cur.image} alt={`${cur.title}, in LogisticsHQ (sample data)`} />
        </motion.div>
      </div>
    </div>
  );
}

function Principles() {
  return (
    <section className="prd-section prd-section--tint">
      <div className="prd-container">
        <header className="prd-head">
          <span className="prd-pill"><ShieldCheck size={15} aria-hidden="true" /> Our promise</span>
          <h2>Built the way a forwarder works</h2>
        </header>
        <div className="prd-principles">
          {PRINCIPLES.map(({ icon: Icon, title, text }, i) => (
            <motion.div key={title} className="prd-principle" {...fadeUp} transition={{ duration: 0.4, delay: i * 0.07 }}>
              <span className="prd-feature-icon"><Icon size={22} aria-hidden="true" /></span>
              <strong>{title}</strong>
              <span>{text}</span>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** /services (the platform's modules) and /solutions (who it is for). */
export default function ProductHub({ kind }) {
  const isServices = kind === 'services';
  const cards = isServices ? MODULES : [...TEAMS, CARRIER_CONNECTIONS];

  return (
    <div className="prd-hub">
      <section className="prd-hero prd-hub-hero">
        <div className="prd-hero-dots" aria-hidden="true" />
        <motion.div className="prd-container" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          <span className="prd-badge">
            {isServices ? <LayoutGrid size={15} aria-hidden="true" /> : <Users size={15} aria-hidden="true" />}
            {isServices ? 'The LogisticsHQ platform' : 'Solutions'}
          </span>
          <h1 className="prd-title">
            {isServices ? <>Run your forwarding business <span className="prd-grad">in one place</span></> : <>Built for every desk in a <span className="prd-grad">forwarding company</span></>}
          </h1>
          <p className="prd-sub">
            {isServices
              ? 'LogisticsHQ is software for freight forwarders. Enquiries, quotes, carrier bookings, shipments and invoices live in one workspace, so nothing falls between email, spreadsheets and carrier websites.'
              : 'Sales, pricing, operations, finance and management each get the screens they need, working on the same records, with access set role by role.'}
          </p>
          <div className="prd-actions">
            <Link to="/demo" className="prd-btn prd-btn--primary">Book a demo <ArrowRight size={18} aria-hidden="true" /></Link>
            <a href="#explore" className="prd-btn prd-btn--ghost">{isServices ? 'Explore the platform' : 'Find your team'}</a>
          </div>
        </motion.div>
        <motion.div className="prd-hub-shot" initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.15 }}>
          <div className="prd-glow" aria-hidden="true" />
          <AppShot
            src={isServices ? '/images/product/rfqs.webp' : '/images/product/quotations.webp'}
            alt={isServices ? 'RFQs grouped by stage in LogisticsHQ (sample data)' : 'Quotations with prices and margins in LogisticsHQ (sample data)'}
          />
        </motion.div>
        <div className="prd-works" aria-label="Works with">
          <span className="prd-works-label">Works with</span>
          <ul>{WORKS_WITH.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
      </section>

      <section className="prd-section prd-dark">
        <div className="prd-container">
          <header className="prd-head prd-head--light">
            <span className="prd-pill prd-pill--light"><Workflow size={15} aria-hidden="true" /> One flow</span>
            <h2>Follow one job from the first email to the final payment</h2>
            <p>Each step hands over to the next, so nobody retypes the quote, the booking or the invoice. Click a step to see its screen.</p>
          </header>
          <Journey />
        </div>
      </section>

      <section id="explore" className="prd-section">
        <div className="prd-container">
          <header className="prd-head">
            <span className="prd-pill"><LayoutGrid size={15} aria-hidden="true" /> {isServices ? 'The modules' : 'By team'}</span>
            <h2>{isServices ? 'Everything a forwarder runs on' : 'Pick your desk'}</h2>
          </header>
          <div className="prd-hub-grid">
            {cards.map((m, i) => <HubCard key={m.id} page={m} i={i} />)}
          </div>
        </div>
      </section>

      <section className="prd-section prd-dark">
        <div className="prd-container">
          <header className="prd-head prd-head--light">
            <span className="prd-pill prd-pill--light"><LayoutGrid size={15} aria-hidden="true" /> {isServices ? 'Every mode' : 'Tools'}</span>
            <h2>{isServices ? 'Air, sea, road and customs jobs' : 'Focused tools'}</h2>
            <p>
              {isServices
                ? 'Run every kind of job in the same workspace. Carrier connections are for ocean today; other modes work by hand.'
                : 'Jump straight to one part of the workflow.'}
            </p>
          </header>
          <LinkTiles items={isServices ? MODES : TOOLS} />
        </div>
      </section>

      <Principles />

      <section className="prd-scene" style={{ '--scene': `url(${PHOTO(isServices ? 'hub-services' : 'hub-solutions')})` }}>
        <div className="prd-container">
          <motion.div className="prd-scene-card" {...fadeUp} transition={{ duration: 0.5 }}>
            <span className="prd-pill prd-pill--light">{isServices ? 'Ocean, air, road and customs' : 'Every desk, one system'}</span>
            <h2>{isServices ? 'Less chasing. More shipping.' : 'Your whole team, on the same page'}</h2>
            <p>
              {isServices
                ? 'When the enquiry, the quote, the booking and the invoice share one record, your team spends its day moving freight instead of looking for it.'
                : 'Sales sees what pricing quoted, operations sees what sales promised, and finance sees what operations delivered.'}
            </p>
            <Link to="/demo" className="prd-btn prd-btn--primary">Book a demo <ArrowRight size={18} aria-hidden="true" /></Link>
          </motion.div>
        </div>
      </section>

      <KnowledgeCTA
        title="Be one of our first forwarders"
        text="LogisticsHQ is new. Book a demo and we will set it up with you, with your carriers, your mailbox and your kind of shipments."
        primary={{ label: 'Book a demo', to: '/demo' }}
        secondary={{ label: 'Talk to us', to: '/contact' }}
      />
    </div>
  );
}

ProductHub.propTypes = { kind: PropTypes.oneOf(['services', 'solutions']).isRequired };
