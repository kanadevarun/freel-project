import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight, BarChart3, Check, ClipboardList, LayoutGrid, Navigation, Plane, Scroll, Shield, Ship, Truck, Users, Workflow,
} from 'lucide-react';
import KnowledgeCTA from '../trade-intelligence/shared/KnowledgeCTA';
import ProductIcon from './ProductIcon';
import AppShot from './AppShot';
import { CARRIER_CONNECTIONS, MODULES, TEAMS } from './modules';
import './product.css';

const FLOW = ['Enquiry', 'RFQ', 'Quote', 'Approval', 'Booking', 'Shipment', 'Invoice', 'Payment'];

const MODES = [
  { icon: Plane, title: 'Air freight', text: 'Quote, track and bill air jobs alongside the rest.', to: '/services/air-freight' },
  { icon: Ship, title: 'Sea freight', text: 'FCL and LCL, with MSC, Maersk, ONE and Hapag-Lloyd connected.', to: '/services/sea-freight' },
  { icon: Truck, title: 'Road transport', text: 'Truck legs and domestic moves on the same shipment.', to: '/services/road-transport' },
  { icon: Scroll, title: 'Customs', text: 'Documents and checks for customs work, kept with the job.', to: '/services/customs' },
];

const TOOLS = [
  { icon: ClipboardList, title: 'RFQ management', text: 'Every rate request from enquiry to won.', to: '/solutions/rfq' },
  { icon: BarChart3, title: 'Rate comparison', text: 'Put carrier and vendor rates side by side.', to: '/solutions/rate-comparison' },
  { icon: Navigation, title: 'Shipment tracking', text: 'Milestones and carrier tracking in one view.', to: '/solutions/tracking' },
  { icon: Shield, title: 'Compliance', text: 'HSN codes and document checks.', to: '/solutions/compliance' },
];

const fadeUp = { initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, amount: 0.2 } };

function HubCard({ page, i }) {
  return (
    <motion.div {...fadeUp} transition={{ duration: 0.4, delay: (i % 3) * 0.06 }}>
      <Link to={page.path} className={`prd-hub-card prd-c-${page.color}`}>
        <span className="prd-feature-icon"><ProductIcon name={page.icon} size={24} /></span>
        <strong>{page.menuTitle}</strong>
        <span>{page.subtitle}</span>
        <ul>
          {page.features.slice(0, 3).map((f) => (
            <li key={f.title}><Check size={15} aria-hidden="true" /> {f.title}</li>
          ))}
        </ul>
        <em>Explore {page.menuTitle.toLowerCase()} <ArrowRight size={15} aria-hidden="true" /></em>
      </Link>
    </motion.div>
  );
}

HubCard.propTypes = { page: PropTypes.object.isRequired, i: PropTypes.number.isRequired };

function LinkTiles({ items }) {
  return (
    <div className="prd-mode-grid">
      {items.map(({ icon: Icon, title, text, to }) => (
        <Link key={to} to={to} className="prd-mode">
          <Icon size={24} aria-hidden="true" />
          <strong>{title}</strong>
          <span>{text}</span>
        </Link>
      ))}
    </div>
  );
}

LinkTiles.propTypes = { items: PropTypes.array.isRequired };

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
      </section>

      {isServices && (
        <section className="prd-section prd-dark">
          <div className="prd-container">
            <header className="prd-head prd-head--light">
              <span className="prd-pill prd-pill--light"><Workflow size={15} aria-hidden="true" /> One flow</span>
              <h2>From the first email to the final payment</h2>
              <p>Each step hands over to the next, so the quote becomes the booking, the booking becomes the shipment, and the shipment becomes the invoice.</p>
            </header>
            <ol className="prd-flow">
              {FLOW.map((f) => <li key={f}>{f}</li>)}
            </ol>
          </div>
        </section>
      )}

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
