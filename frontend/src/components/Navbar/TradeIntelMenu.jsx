import { Link } from 'react-router-dom';
import PropTypes from 'prop-types';
import {
  Anchor, ArrowRight, ArrowUpRight, BookOpen, Box, Calculator, Clock, Container, Earth, FileText, Globe,
  Hash, Landmark, Library, Package, Plane, PlaneTakeoff, Receipt, Ruler, Scale, ShieldCheck,
  Ship, Sparkles, Star, TriangleAlert,
} from 'lucide-react';
import { TI_HUB_PATH, isLive, sectionById } from '../../pages/public/trade-intelligence/catalog';
import './TradeIntelMenu.css';

const ITEM_ICONS = {
  incoterms: Globe, 'air-freight': Plane, 'import-export': Package, documentation: FileText,
  'sea-freight': Ship, customs: ShieldCheck,
  cbm: Box, volumetric: Scale, 'container-load': Container, 'freight-cost': Receipt,
  'transit-time': Clock, duty: Landmark,
  'container-sizes': Ruler, ports: Anchor, airports: PlaneTakeoff, hsn: Hash,
  'dangerous-goods': TriangleAlert, 'trade-profiles': Earth,
};

// Insights stays out of the menu until its pages ship.
const COLUMNS = [
  { id: 'guides', icon: BookOpen, tone: 'teal' },
  { id: 'calculators', icon: Calculator, tone: 'blue' },
  { id: 'references', icon: Library, tone: 'purple' },
];

const liveFirst = (items) => [...items].sort((a, b) => Number(isLive(b)) - Number(isLive(a)));

function MenuItem({ item, tone, index }) {
  const Icon = ITEM_ICONS[item.id] || BookOpen;
  const live = isLive(item);
  return (
    <Link to={item.path} className={`mm-item ti-item tone-${tone}${live ? '' : ' is-soon'}`} style={{ '--i': index }}>
      <span className="ti-icon"><Icon size={16} aria-hidden="true" /></span>
      <span className="ti-item-title">{item.shortTitle || item.title}</span>
      {item.popular && live && <Star className="ti-star" size={12} aria-label="Popular" />}
      {item.badge && live && <span className="ti-new">{item.badge}</span>}
      {!live && <span className="ti-soon">Soon</span>}
      {live && <ArrowUpRight className="ti-go" size={15} aria-hidden="true" />}
    </Link>
  );
}

MenuItem.propTypes = { item: PropTypes.object.isRequired, tone: PropTypes.string.isRequired, index: PropTypes.number.isRequired };

export default function TradeIntelMenu({ open, onNavigate }) {
  const columns = COLUMNS.map((c) => ({ ...c, section: sectionById(c.id) }));

  return (
    <div className={`mega-menu-panel ti-menu${open ? ' open' : ''}`} onClick={onNavigate} aria-hidden={!open}>
      <span className="ti-glow" aria-hidden="true" />
      <div className="mm-layout">
        <div className="mm-hero-card trade">
          <span className="ti-orbit" aria-hidden="true" />
          <div className="mm-hero-img-bg" style={{ backgroundImage: "url('/images/trade-intelligence/world-trade-map.webp')" }} />
          <div className="mm-hero-content">
            <span className="ti-eyebrow"><Sparkles size={12} aria-hidden="true" /> Free for every shipper</span>
            <h3>Trade Intelligence</h3>
            <p>Guides, calculators and reference data for Indian exporters and importers.</p>
            <Link to={TI_HUB_PATH} className="mm-hero-btn">Explore the hub <ArrowRight size={16} /></Link>
          </div>
          <div className="mm-hero-stats">
            {columns.map(({ id, section }) => (
              <div key={id} className="mm-stat">
                <strong>{section.items.filter(isLive).length}</strong>
                <span>{section.title}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="mm-columns">
          {columns.map(({ id, icon: Icon, tone, section }) => (
            <div key={id} className="mm-col">
              <div className={`ti-col-head tone-${tone}`}>
                <span className="ti-col-chip"><Icon size={15} aria-hidden="true" /></span>
                {section.title}
                <span className="ti-col-count">{section.items.filter(isLive).length}</span>
              </div>
              {liveFirst(section.items).map((item, i) => <MenuItem key={item.id} item={item} tone={tone} index={i} />)}
            </div>
          ))}
        </div>
      </div>

      <div className="mm-bottom-strip ti-strip">
        <div className="mm-bottom-content">
          <h4><span className="ti-dot" aria-hidden="true" /> All tools are free, <span className="ti-grad-text">no sign-up needed.</span></h4>
        </div>
        <Link to={TI_HUB_PATH} className="mm-bottom-btn">See everything <ArrowRight size={14} /></Link>
      </div>
    </div>
  );
}

TradeIntelMenu.propTypes = { open: PropTypes.bool.isRequired, onNavigate: PropTypes.func.isRequired };
