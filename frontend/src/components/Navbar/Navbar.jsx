import { useState, useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import LogisticsHQLogo from '../Brand/LogisticsHQLogo';
import TradeIntelMenu from './TradeIntelMenu';
import ProductMegaMenu from './ProductMegaMenu';
import { CARRIER_CONNECTIONS, MODULES, TEAMS, TOOL_PAGES } from '../../pages/public/product/modules';
import {
  TI_HUB_PATH, liveItems,
} from '../../pages/public/trade-intelligence/catalog';
import '../../pages/public/trade-intelligence/shared/knowledge.css';
import './Navbar.css';

// Mobile drawer lists (the desktop mega menus are in ProductMegaMenu).
const servicesDropdown = [
  { icon: '🧭', title: 'The platform', path: '/services' },
  ...MODULES.map((m) => ({ icon: '•', title: m.menuTitle, path: m.path })),
  { icon: '✈️', title: 'Air freight jobs', path: '/services/air-freight' },
  { icon: '🚢', title: 'Sea freight jobs', path: '/services/sea-freight' },
  { icon: '🚛', title: 'Road transport jobs', path: '/services/road-transport' },
  { icon: '📜', title: 'Customs work', path: '/services/customs' },
];

const solutionsDropdown = [
  { icon: '🧭', title: 'All solutions', path: '/solutions' },
  ...[...TEAMS, CARRIER_CONNECTIONS, ...TOOL_PAGES].map((m) => ({ icon: '•', title: m.menuTitle, path: m.path })),
  { icon: '•', title: 'RFQ management', path: '/solutions/rfq' },
  { icon: '•', title: 'Shipment tracking', path: '/solutions/tracking' },
];

const blogsDropdown = [
  { icon: '⚙️', title: 'Engineering Blog', desc: 'Technical deep-dives, architecture & APIs', path: '/blog/engineering' },
  { icon: '🎨', title: 'Design Blog', desc: 'UX patterns, UI systems & product design', path: '/blog/design' },
  { icon: '📊', title: 'Industry Insights', desc: 'Logistics trends, trade data & market analysis', path: '/blog/industry' },
];

function DropdownMenu({ items }) {
  return (
    <div className="dropdown-menu">
      <div className="flex flex-col">
        {items.map((item, i) => (
          <Link key={i} to={item.path} className="dropdown-item">
            <div className="text-xl">{item.icon}</div>
            <div>
              <div className="font-bold text-sm text-brand-navy">{item.title}</div>
              <div className="text-xs text-slate-500 mt-0.5">{item.desc}</div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

export default function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileDropdown, setMobileDropdown] = useState(null);
  const [scrolled, setScrolled] = useState(false);
  const [megaMenuOpen, setMegaMenuOpen] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const [solutionsOpen, setSolutionsOpen] = useState(false);
  const location = useLocation();
  const closeTimer = useRef(null);
  const openTradeMenu = () => { clearTimeout(closeTimer.current); setMegaMenuOpen(true); };
  const closeTradeMenuSoon = () => {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setMegaMenuOpen(false), 140);
  };
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  const isLandingPage = location.pathname === '/' || location.pathname.includes('/services/air-freight') || location.pathname.includes('/services/sea-freight') || location.pathname.includes('/services/road-transport') || location.pathname.includes('/solutions/tracking');

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 50);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const toggleMobileDropdown = (name) => {
    setMobileDropdown(mobileDropdown === name ? null : name);
  };

  const navClass = (scrolled || mobileOpen || !isLandingPage) ? 'navbar-scrolled' : '';

  return (
    <nav className={`navbar ${navClass}`} id="main-navbar">
      <div className="navbar-container">
        {/* Logo */}
        <LogisticsHQLogo variant="header" linkTo="/" className="navbar-logo" />

        {/* Desktop Links */}
        <div className="navbar-links">
          {/* Services Dropdown */}
          <div 
            className="mega-dropdown-wrapper nav-dropdown-wrapper"
            onMouseEnter={() => setServicesOpen(true)}
            onMouseLeave={() => setServicesOpen(false)}
          >
            <Link to="/services" className="nav-link">
              Services <span className="text-xs">▼</span>
            </Link>
            
            <div 
              className={`mega-menu-panel ${servicesOpen ? 'open' : ''}`}
              onClick={() => setServicesOpen(false)}
            >
              <ProductMegaMenu kind="services" />
            </div>
          </div>

          {/* Solutions Dropdown */}
          <div 
            className="mega-dropdown-wrapper nav-dropdown-wrapper"
            onMouseEnter={() => setSolutionsOpen(true)}
            onMouseLeave={() => setSolutionsOpen(false)}
          >
            <Link to="/solutions" className="nav-link">
              Solutions <span className="text-xs">▼</span>
            </Link>
            
            <div 
              className={`mega-menu-panel ${solutionsOpen ? 'open' : ''}`}
              onClick={() => setSolutionsOpen(false)}
            >
              <ProductMegaMenu kind="solutions" />
            </div>
          </div>

          {/* Trade Intelligence mega menu (built from trade-intelligence/catalog.js) */}
          <div
            className="mega-dropdown-wrapper nav-dropdown-wrapper"
            onMouseEnter={openTradeMenu}
            onMouseLeave={closeTradeMenuSoon}
            onFocus={openTradeMenu}
            onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setMegaMenuOpen(false); }}
            onKeyDown={(e) => { if (e.key === 'Escape') setMegaMenuOpen(false); }}
          >
            <Link to={TI_HUB_PATH} className="nav-link" aria-expanded={megaMenuOpen}>
              Trade Intelligence <span className={`text-xs nav-caret${megaMenuOpen ? ' is-open' : ''}`}>▼</span>
            </Link>
            <TradeIntelMenu open={megaMenuOpen} onNavigate={() => setMegaMenuOpen(false)} />
          </div>

          <Link to="/about" className="nav-link">About Us</Link>

          {/* Blogs Dropdown */}
          <div className="nav-dropdown-wrapper">
            <Link to="/blog" className="nav-link">
              Blogs <span className="text-xs">▼</span>
            </Link>
            <DropdownMenu items={blogsDropdown} />
          </div>

          <Link to="/contact" className="nav-link">Contact</Link>
        </div>

        {/* CTA Buttons */}
        <div className="navbar-actions">
          <Link to="/demo" className="btn-start">Request Demo →</Link>
          <Link to="/login" className="btn-login">Log In</Link>
          {/* Mobile Hamburger */}
          <button
            className="mobile-toggle"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle navigation menu"
            id="mobile-menu-toggle"
          >
            <span className={`hamburger-line ${mobileOpen ? 'rotate-45 translate-y-[7px]' : ''}`}></span>
            <span className={`hamburger-line ${mobileOpen ? 'opacity-0' : ''}`}></span>
            <span className={`hamburger-line ${mobileOpen ? '-rotate-45 -translate-y-[7px]' : ''}`}></span>
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="mobile-drawer" id="mobile-drawer">
          <div className="mobile-nav-section">
            <button onClick={() => toggleMobileDropdown('services')} className="mobile-nav-trigger">
              Services <span className="text-xs">{mobileDropdown === 'services' ? '▲' : '▼'}</span>
            </button>
            {mobileDropdown === 'services' && (
              <div className="mobile-dropdown-content">
                {servicesDropdown.map((item, i) => (
                  <Link key={i} to={item.path} className="mobile-dropdown-item" onClick={() => setMobileOpen(false)}>
                    <span>{item.icon}</span> {item.title}
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="mobile-nav-section">
            <button onClick={() => toggleMobileDropdown('solutions')} className="mobile-nav-trigger">
              Solutions <span className="text-xs">{mobileDropdown === 'solutions' ? '▲' : '▼'}</span>
            </button>
            {mobileDropdown === 'solutions' && (
              <div className="mobile-dropdown-content">
                {solutionsDropdown.map((item, i) => (
                  <Link key={i} to={item.path} className="mobile-dropdown-item" onClick={() => setMobileOpen(false)}>
                    <span>{item.icon}</span> {item.title}
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="mobile-nav-section">
            <button onClick={() => toggleMobileDropdown('trade-intel')} className="mobile-nav-trigger">
              Trade Intelligence <span className="text-xs">{mobileDropdown === 'trade-intel' ? '▲' : '▼'}</span>
            </button>
            {mobileDropdown === 'trade-intel' && (
              <div className="mobile-dropdown-content">
                <Link to={TI_HUB_PATH} className="mobile-dropdown-item" onClick={() => setMobileOpen(false)}>
                  <span>🧠</span> All guides &amp; tools
                </Link>
                {liveItems().map((item) => (
                  <Link key={item.id} to={item.path} className="mobile-dropdown-item" onClick={() => setMobileOpen(false)}>
                    <span>{item.icon}</span> {item.title}
                  </Link>
                ))}
              </div>
            )}
          </div>

          <Link to="/about" className="mobile-nav-link" onClick={() => setMobileOpen(false)}>About Us</Link>

          <div className="mobile-nav-section">
            <button onClick={() => toggleMobileDropdown('blogs')} className="mobile-nav-trigger">
              Blogs <span className="text-xs">{mobileDropdown === 'blogs' ? '▲' : '▼'}</span>
            </button>
            {mobileDropdown === 'blogs' && (
              <div className="mobile-dropdown-content">
                {blogsDropdown.map((item, i) => (
                  <Link key={i} to={item.path} className="mobile-dropdown-item" onClick={() => setMobileOpen(false)}>
                    <span>{item.icon}</span> {item.title}
                  </Link>
                ))}
              </div>
            )}
          </div>

          <Link to="/contact" className="mobile-nav-link" onClick={() => setMobileOpen(false)}>Contact</Link>

          <div className="mobile-nav-cta">
            <Link to="/demo" className="btn-start-mobile" onClick={() => setMobileOpen(false)}>Request Demo →</Link>
            <Link to="/login" className="btn-login-mobile" onClick={() => setMobileOpen(false)}>Log In</Link>
          </div>
        </div>
      )}
    </nav>
  );
}
