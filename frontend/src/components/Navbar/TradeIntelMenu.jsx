import { Link } from 'react-router-dom';
import PropTypes from 'prop-types';
import {
  Anchor, ArrowRight, ArrowUpRight, BookOpen, Box, Calculator, Clock, Container, Earth,
  FileText, Globe, Hash, Landmark, Library, Package, Plane, PlaneTakeoff, Receipt,
  Ruler, Scale, ShieldCheck, Ship, Sparkles, Star, TriangleAlert,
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

// Insights is left out of the menu until its pages ship.
const MENU_SECTIONS = [
  { id: 'guides', icon: BookOpen, tone: 'teal' },
  { id: 'calculators', icon: Calculator, tone: 'blue' },
  { id: 'references', icon: Library, tone: 'violet' },
];

const liveFirst = (items) => [...items].sort((a, b) => Number(isLive(b)) - Number(isLive(a)));

function ColumnHead({ section, icon: Icon }) {
  const live = section.items.filter(isLive).length;
  return (
    <div className="tim-col-head">
      <span className="tim-col-icon"><Icon size={18} aria-hidden="true" /></span>
      <span className="tim-col-title">{section.title}</span>
      <span className="tim-col-count">{live} live</span>
    </div>
  );
}

ColumnHead.propTypes = { section: PropTypes.object.isRequired, icon: PropTypes.elementType.isRequired };

function ListItem({ item }) {
  const Icon = ITEM_ICONS[item.id] || BookOpen;
  const live = isLive(item);
  return (
    <Link to={item.path} className={`tim-item${live ? '' : ' is-soon'}`}>
      <span className="tim-item-icon"><Icon size={18} aria-hidden="true" /></span>
      <span className="tim-item-text">
        <span className="tim-item-title">
          {item.title}
          {item.popular && live && <Star className="tim-star" size={13} aria-label="Popular" />}
          {!live && <span className="tim-tag tim-tag--soon">Soon</span>}
        </span>
        <span className="tim-item-desc">{item.desc}</span>
      </span>
      {live && <ArrowUpRight className="tim-item-arrow" size={16} aria-hidden="true" />}
    </Link>
  );
}

ListItem.propTypes = { item: PropTypes.object.isRequired };

export default function TradeIntelMenu({ open, onNavigate }) {
  const sections = MENU_SECTIONS.map((s) => ({ ...s, section: sectionById(s.id) }));
  const [guides, calculators, references] = sections;

  return (
    <div className={`tim${open ? ' is-open' : ''}`} onClick={onNavigate} aria-hidden={!open}>
      <div className="tim-body">
        <aside className="tim-feature">
          <span className="tim-eyebrow"><Sparkles size={14} aria-hidden="true" /> Free for every shipper</span>
          <h3>Trade Intelligence</h3>
          <p>Guides, calculators and reference data for Indian exporters and importers.</p>
          <div className="tim-stats">
            {sections.map(({ id, section }) => (
              <div key={id} className="tim-stat">
                <strong>{section.items.filter(isLive).length}</strong>
                <span>{section.title}</span>
              </div>
            ))}
          </div>
          <Link to={TI_HUB_PATH} className="tim-feature-btn">
            Explore the hub <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </aside>

        <div className={`tim-col tone-${guides.tone}`}>
          <ColumnHead section={guides.section} icon={guides.icon} />
          <div className="tim-list">
            {liveFirst(guides.section.items).map((item) => <ListItem key={item.id} item={item} />)}
          </div>
        </div>

        <div className={`tim-col tone-${calculators.tone}`}>
          <ColumnHead section={calculators.section} icon={calculators.icon} />
          <div className="tim-list">
            {liveFirst(calculators.section.items).map((item) => <ListItem key={item.id} item={item} />)}
          </div>
        </div>

        <div className={`tim-col tone-${references.tone}`}>
          <ColumnHead section={references.section} icon={references.icon} />
          <div className="tim-ref-grid">
            {liveFirst(references.section.items).map((item) => {
              const Icon = ITEM_ICONS[item.id] || Library;
              const live = isLive(item);
              return (
                <Link key={item.id} to={item.path} className={`tim-ref${live ? '' : ' is-soon'}`}>
                  <span className="tim-ref-icon"><Icon size={18} aria-hidden="true" /></span>
                  <span className="tim-ref-title">{item.shortTitle || item.title}</span>
                  <span className="tim-ref-tag">{live ? item.tag : 'Coming soon'}</span>
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      <div className="tim-foot">
        <span className="tim-foot-text">
          <span className="tim-foot-dot" aria-hidden="true" />
          All tools are free to use, no sign-up needed.
        </span>
        <Link to={TI_HUB_PATH} className="tim-foot-link">
          See everything in Trade Intelligence <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

TradeIntelMenu.propTypes = { open: PropTypes.bool.isRequired, onNavigate: PropTypes.func.isRequired };
