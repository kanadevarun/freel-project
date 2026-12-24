import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Briefcase, ClipboardList, Navigation, Shield, Sparkles, Truck, Users, Wrench,
} from 'lucide-react';
import ProductIcon from '../../pages/public/product/ProductIcon';
import { CARRIER_CONNECTIONS, moduleById } from '../../pages/public/product/modules';

const ICON_TONE = { violet: 'purple', indigo: 'purple', teal: 'green', blue: '', emerald: 'green', amber: 'orange' };

const MENUS = {
  services: {
    hero: {
      tone: 'services',
      image: '/images/hero_cargo_plane_1779795307360.png',
      title: 'The platform',
      text: 'Software for freight forwarders: enquiries, quotes, bookings, shipments and invoices in one workspace.',
      button: { label: 'Explore the platform', to: '/services' },
      tags: [['Quote', '& approve'], ['Book', 'with carriers'], ['Bill', '& get paid']],
    },
    columns: [
      { title: 'Win work', icon: Sparkles, color: '#7c3aed', ids: ['sales-crm', 'quotes'] },
      { title: 'Move cargo', icon: Truck, color: '#0d9488', ids: ['carrier-bookings', 'shipments'] },
      { title: 'Get paid & stay in control', icon: Shield, color: '#059669', ids: ['billing', 'team-control'] },
    ],
    strip: {
      tone: '',
      title: 'Every mode, one workspace',
      links: [['Air', '/services/air-freight'], ['Sea', '/services/sea-freight'], ['Road', '/services/road-transport'], ['Customs', '/services/customs']],
      button: { label: 'Book a demo', to: '/demo' },
    },
  },
  solutions: {
    hero: {
      tone: 'solutions',
      image: '/images/hero_logistics_hub_1779795325054.png',
      title: 'Solutions',
      text: 'Built for every desk in a forwarding company, working on the same records.',
      button: { label: 'Explore solutions', to: '/solutions' },
      tags: [['Sales', '& pricing'], ['Ops', '& tracking'], ['Finance', '& owners']],
    },
    columns: [
      { title: 'Commercial', icon: Briefcase, color: '#7c3aed', ids: ['for-sales', 'for-pricing', 'rate-comparison'] },
      { title: 'Operations & finance', icon: Users, color: '#2563eb', ids: ['for-operations', 'for-finance', 'for-owners'] },
      {
        title: 'Tools & connections', icon: Wrench, color: '#0d9488',
        links: [
          { page: CARRIER_CONNECTIONS },
          { title: 'RFQ management', desc: 'Every rate request, enquiry to won', to: '/solutions/rfq', Icon: ClipboardList },
          { title: 'Shipment tracking', desc: 'Milestones and carrier tracking', to: '/solutions/tracking', Icon: Navigation },
          { page: moduleById('compliance') },
        ],
      },
    ],
    strip: {
      tone: 'purple',
      title: 'New to LogisticsHQ?',
      text: 'We are onboarding our first forwarders and will set it up with you.',
      button: { label: 'Request demo', to: '/demo' },
    },
  },
};

function PageItem({ page }) {
  return (
    <Link to={page.path} className="mm-item">
      <div className={`mm-item-icon-box ${ICON_TONE[page.color] || ''}`}><ProductIcon name={page.icon} size={20} /></div>
      <div className="mm-item-content">
        <div className="mm-item-title">{page.menuTitle}</div>
        <div className="mm-item-desc">{page.menuDesc}</div>
      </div>
    </Link>
  );
}

PageItem.propTypes = { page: PropTypes.object.isRequired };

/** Services and Solutions mega menus, built from the product page data (pages/public/product/modules.js). */
export default function ProductMegaMenu({ kind }) {
  const { hero, columns, strip } = MENUS[kind];
  return (
    <>
      <div className="mm-layout">
        <div className={`mm-hero-card ${hero.tone}`}>
          <div className="mm-hero-img-bg" style={{ backgroundImage: `url('${hero.image}')` }} />
          <div className="mm-hero-content">
            <h3>{hero.title}</h3>
            <p>{hero.text}</p>
            <Link to={hero.button.to} className="mm-hero-btn">{hero.button.label} <ArrowRight size={16} /></Link>
          </div>
          <div className="mm-hero-stats">
            {hero.tags.map(([a, b]) => (
              <div key={a} className="mm-stat"><strong>{a}</strong><span>{b}</span></div>
            ))}
          </div>
        </div>

        <div className="mm-columns">
          {columns.map(({ title, icon: Icon, color, ids, links }) => (
            <div key={title} className="mm-col">
              <div className="mm-col-header"><Icon size={16} className="mm-col-icon" style={{ color }} /> {title}</div>
              {(ids || []).map((id) => <PageItem key={id} page={moduleById(id)} />)}
              {(links || []).map((l) => (l.page
                ? <PageItem key={l.page.id} page={l.page} />
                : (
                  <Link key={l.to} to={l.to} className="mm-item">
                    <div className="mm-item-icon-box"><l.Icon size={20} /></div>
                    <div className="mm-item-content">
                      <div className="mm-item-title">{l.title}</div>
                      <div className="mm-item-desc">{l.desc}</div>
                    </div>
                  </Link>
                )))}
            </div>
          ))}
        </div>
      </div>

      <div className={`mm-bottom-strip ${strip.tone}`}>
        <div className="mm-bottom-content">
          <h4>{strip.title}</h4>
          {strip.links ? (
            <p className="mm-mode-links">
              {strip.links.map(([label, to]) => <Link key={to} to={to}>{label}</Link>)}
            </p>
          ) : <p>{strip.text}</p>}
        </div>
        <Link to={strip.button.to} className="mm-bottom-btn">
          {strip.button.label} <ArrowRight size={16} style={{ display: 'inline', verticalAlign: 'middle', marginLeft: '4px' }} />
        </Link>
      </div>
    </>
  );
}

ProductMegaMenu.propTypes = { kind: PropTypes.oneOf(['services', 'solutions']).isRequired };
