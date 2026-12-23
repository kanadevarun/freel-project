import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import LogisticsHQLogo from '../Brand/LogisticsHQLogo';
import {
  Plane, Ship, Truck, Scroll, ShieldCheck, BookOpen,
  Globe, ClipboardList, Navigation, BarChart3, Shield,
  Blocks, LayoutDashboard, ArrowRight, Box
} from 'lucide-react';
import {
  TI_HUB_PATH, TI_SECTIONS, isLive, liveItems, popularItems, sectionById,
} from '../../pages/public/trade-intelligence/catalog';
import '../../pages/public/trade-intelligence/shared/knowledge.css';
import './Navbar.css';

// Live Trade Intelligence pages shown under Services › Tools & Resources:
// tools and references first once they ship, then guides.
function featuredResources(limit = 3) {
  const order = ['calculators', 'references', 'guides', 'insights'];
  return liveItems()
    .sort((a, b) => order.indexOf(a.section.id) - order.indexOf(b.section.id))
    .slice(0, limit);
}

function SoonPill() {
  return <span className="kn-soon-pill ti-pill-soon">Soon</span>;
}

const servicesDropdown = [
  { icon: '✈️', title: 'Air Freight', desc: 'Global air cargo via IATA network', path: '/services/air-freight' },
  { icon: '🚢', title: 'Sea Freight', desc: 'FCL/LCL via major shipping lines', path: '/services/sea-freight' },
  { icon: '🚛', title: 'Road Transport', desc: 'FTL/LTL with GPS tracking across India', path: '/services/road-transport' },
  { icon: '📜', title: 'Customs Brokerage', desc: 'End-to-end customs clearance', path: '/services/customs' },
];

const solutionsDropdown = [
  { icon: '📋', title: 'RFQ Management', desc: 'Automate vendor bidding & rate collection', path: '/solutions/rfq' },
  { icon: '📈', title: 'Rate Comparison', desc: 'Compare 500+ vendor rates instantly', path: '/solutions/rate-comparison' },
  { icon: '📍', title: 'Shipment Tracking', desc: 'Real-time GPS, AIS & flight tracking', path: '/solutions/tracking' },
  { icon: '🛡️', title: 'Compliance & KYC', desc: 'HSN, MSDS, and document verification', path: '/solutions/compliance' },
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
              <div className="mm-layout">
                {/* Left Hero Card */}
                <div className="mm-hero-card services">
                  <div className="mm-hero-img-bg" style={{backgroundImage: "url('/images/hero_cargo_plane_1779795307360.png')"}}></div>
                  <div className="mm-hero-content">
                    <h3>Freight Services</h3>
                    <p>Move cargo globally across air, ocean, road and rail with one logistics operating system.</p>
                    <Link to="/services" className="mm-hero-btn">Explore Services <ArrowRight size={16} /></Link>
                  </div>
                  <div className="mm-hero-stats">
                    <div className="mm-stat"><strong>10M+</strong><span>Shipments</span></div>
                    <div className="mm-stat"><strong>150+</strong><span>Countries</span></div>
                    <div className="mm-stat"><strong>24/7</strong><span>Support</span></div>
                  </div>
                </div>

                {/* Right Columns Grid */}
                <div className="mm-columns">
                  
                  {/* Column 1 */}
                  <div className="mm-col">
                    <div className="mm-col-header"><Box size={16} className="mm-col-icon"/> Core Services</div>
                    
                    <Link to="/services/air-freight" className="mm-item">
                      <div className="mm-item-icon-box"><Plane size={20} /></div>
                      <div className="mm-item-content">
                        <div className="mm-item-title">Air Freight</div>
                        <div className="mm-item-desc">Global cargo via IATA network</div>
                      </div>
                    </Link>
                    <Link to="/services/sea-freight" className="mm-item">
                      <div className="mm-item-icon-box"><Ship size={20} /></div>
                      <div className="mm-item-content">
                        <div className="mm-item-title">Sea Freight</div>
                        <div className="mm-item-desc">FCL / LCL shipping</div>
                      </div>
                    </Link>
                    <Link to="/services/road-transport" className="mm-item">
                      <div className="mm-item-icon-box"><Truck size={20} /></div>
                      <div className="mm-item-content">
                        <div className="mm-item-title">Road Transport</div>
                        <div className="mm-item-desc">FTL / LTL transportation</div>
                      </div>
                    </Link>
                  </div>

                  {/* Column 2 */}
                  <div className="mm-col">
                    <div className="mm-col-header"><ShieldCheck size={16} className="mm-col-icon" style={{color:'#f59e0b'}}/> Customs &amp; Compliance</div>
                    
                    <Link to="/services/customs" className="mm-item">
                      <div className="mm-item-icon-box orange"><Scroll size={20} /></div>
                      <div className="mm-item-content">
                        <div className="mm-item-title">Customs Brokerage</div>
                        <div className="mm-item-desc">End-to-end customs clearance</div>
                      </div>
                    </Link>
                    <Link to="/solutions/compliance" className="mm-item">
                      <div className="mm-item-icon-box purple"><Shield size={20} /></div>
                      <div className="mm-item-content">
                        <div className="mm-item-title">Compliance</div>
                        <div className="mm-item-desc">HSN &amp; document checks</div>
                      </div>
                    </Link>
                  </div>

                  {/* Column 3 */}
                  <div className="mm-col">
                    <div className="mm-col-header"><BarChart3 size={16} className="mm-col-icon" style={{color:'#8b5cf6'}}/> Tools &amp; Resources</div>
                    
                    {featuredResources().map((item) => (
                      <Link key={item.id} to={item.path} className="mm-item">
                        <div className="mm-item-icon-box green"><span aria-hidden="true">{item.icon}</span></div>
                        <div className="mm-item-content">
                          <div className="mm-item-title">{item.title}</div>
                          <div className="mm-item-desc">{item.section.singular}</div>
                        </div>
                      </Link>
                    ))}
                    <Link to={TI_HUB_PATH} className="mm-item">
                      <div className="mm-item-icon-box"><BookOpen size={20} /></div>
                      <div className="mm-item-content">
                        <div className="mm-item-title">Trade Intelligence</div>
                        <div className="mm-item-desc">All guides, tools &amp; references</div>
                      </div>
                    </Link>
                  </div>

                </div>
              </div>
              
              {/* Bottom Strip */}
              <div className="mm-bottom-strip">
                <div className="mm-bottom-content">
                  <h4><Globe size={18} style={{color:'#2563eb'}}/> Reliable. Transparent. Efficient.</h4>
                  <p>Move your cargo safely and on time through a unified freight operating platform.</p>
                </div>
                <Link to="/solutions/rfq" className="mm-bottom-btn">Get A Quote <ArrowRight size={16} style={{display:'inline', verticalAlign:'middle', marginLeft:'4px'}}/></Link>
              </div>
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
              <div className="mm-layout">
                {/* Left Hero Card */}
                <div className="mm-hero-card solutions">
                  <div className="mm-hero-img-bg" style={{backgroundImage: "url('/images/hero_logistics_hub_1779795325054.png')"}}></div>
                  <div className="mm-hero-content">
                    <h3>Logistics Solutions</h3>
                    <p>Optimize procurement, visibility, compliance and analytics from a single platform.</p>
                    <Link to="/solutions" className="mm-hero-btn">Explore Solutions <ArrowRight size={16} /></Link>
                  </div>
                  <div className="mm-hero-stats">
                    <div className="mm-stat"><strong>500+</strong><span>Customers</span></div>
                    <div className="mm-stat"><strong>30%</strong><span>Cost Savings</span></div>
                    <div className="mm-stat"><strong>99.9%</strong><span>Uptime</span></div>
                  </div>
                </div>

                {/* Right Columns Grid */}
                <div className="mm-columns">
                  
                  {/* Column 1 */}
                  <div className="mm-col">
                    <div className="mm-col-header"><ClipboardList size={16} className="mm-col-icon" style={{color:'#10b981'}}/> Operations</div>
                    
                    <Link to="/solutions/rfq" className="mm-item">
                      <div className="mm-item-icon-box"><ClipboardList size={20} /></div>
                      <div className="mm-item-content">
                        <div className="mm-item-title">RFQ Management</div>
                        <div className="mm-item-desc">Automated vendor bidding</div>
                      </div>
                    </Link>
                    <Link to="/solutions/tracking" className="mm-item">
                      <div className="mm-item-icon-box orange"><Navigation size={20} /></div>
                      <div className="mm-item-content">
                        <div className="mm-item-title">Shipment Tracking</div>
                        <div className="mm-item-desc">Real-time visibility</div>
                      </div>
                    </Link>
                  </div>

                  {/* Column 2 */}
                  <div className="mm-col">
                    <div className="mm-col-header"><BarChart3 size={16} className="mm-col-icon" style={{color:'#3b82f6'}}/> Intelligence</div>
                    
                    <Link to="/solutions/rate-comparison" className="mm-item">
                      <div className="mm-item-icon-box green"><BarChart3 size={20} /></div>
                      <div className="mm-item-content">
                        <div className="mm-item-title">Rate Comparison</div>
                        <div className="mm-item-desc">Compare vendor rates</div>
                      </div>
                    </Link>
                    <Link to="/solutions/compliance" className="mm-item">
                      <div className="mm-item-icon-box purple"><Shield size={20} /></div>
                      <div className="mm-item-content">
                        <div className="mm-item-title">Compliance</div>
                        <div className="mm-item-desc">HSN & document check</div>
                      </div>
                    </Link>
                  </div>

                  {/* Column 3 */}
                  <div className="mm-col">
                    <div className="mm-col-header"><Blocks size={16} className="mm-col-icon" style={{color:'#8b5cf6'}}/> Platform</div>
                    
                    <Link to="/platform" className="mm-item">
                      <div className="mm-item-icon-box purple"><LayoutDashboard size={20} /></div>
                      <div className="mm-item-content">
                        <div className="mm-item-title">Platform Overview</div>
                        <div className="mm-item-desc">One workspace for every shipment</div>
                      </div>
                    </Link>
                    <Link to="/contact" className="mm-item">
                      <div className="mm-item-icon-box green"><Blocks size={20} /></div>
                      <div className="mm-item-content">
                        <div className="mm-item-title">Integrations <SoonPill /></div>
                        <div className="mm-item-desc">API, ERP &amp; EDI. Tell us what you need.</div>
                      </div>
                    </Link>
                  </div>

                </div>
              </div>
              
              {/* Bottom Strip */}
              <div className="mm-bottom-strip purple">
                <div className="mm-bottom-content">
                  <h4><Shield size={18} style={{color:'#7c3aed'}}/> Smarter Decisions. Better Outcomes.</h4>
                  <p>Use real-time intelligence to optimize freight procurement, tracking and compliance.</p>
                </div>
                <Link to="/demo" className="mm-bottom-btn">Request Demo <ArrowRight size={16} style={{display:'inline', verticalAlign:'middle', marginLeft:'4px'}}/></Link>
              </div>
            </div>
          </div>

          <Link to="/platform" className="nav-link">Platform</Link>

          {/* Trade Intelligence Mega Menu (built from trade-intelligence/catalog.js) */}
          <div 
            className="mega-dropdown-wrapper nav-dropdown-wrapper"
            onMouseEnter={() => setMegaMenuOpen(true)}
            onMouseLeave={() => setMegaMenuOpen(false)}
          >
            <Link to={TI_HUB_PATH} className="nav-link">
              Trade Intelligence <span className="text-xs">▼</span>
            </Link>
            
            <div 
              className={`trade-intelligence-menu ${megaMenuOpen ? 'open' : ''}`}
              onClick={() => setMegaMenuOpen(false)}
            >
              
              {/* Subtle Map Background Pattern */}
              <div className="ti-bg-layer" />

              <div className="ti-main-layout">
                {/* Hero Section */}
                <div className="ti-hero-section">
                  <div className="ti-hero-content">
                    <h3>Trade Intelligence</h3>
                    <p>Learn logistics through visual guides, interactive tools, calculators, and industry knowledge.</p>
                    <Link to={TI_HUB_PATH} className="ti-hero-btn">Explore Knowledge Hub &rarr;</Link>
                  </div>
                  <div className="ti-hero-stats">
                    {TI_SECTIONS.map((section) => {
                      const live = section.items.filter(isLive).length;
                      return (
                        <div key={section.id} className="ti-stat">
                          <strong>{live > 0 ? live : 'Soon'}</strong>
                          <span>{live > 0 ? `${section.title} live` : section.title}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Right Columns Grid */}
                <div className="ti-grid-columns">
                  
                  {/* Guides */}
                  <div className="ti-col">
                    <div className="ti-col-header">
                      <span className="ti-icon-large">{sectionById('guides').icon}</span> Guides
                    </div>
                    
                    {popularItems().length > 0 && (
                      <>
                        <div className="ti-popular-label">Most Popular</div>
                        <div className="ti-popular-group">
                          {popularItems().map((item) => (
                            <Link key={item.id} to={item.path} className="ti-popular-item">⭐ {item.title}</Link>
                          ))}
                        </div>
                      </>
                    )}
                    {sectionById('guides').items.filter((item) => !item.popular).map((item) => (
                      <Link key={item.id} to={item.path} className="ti-item">
                        <span className="ti-item-icon">{item.icon}</span>
                        <div className="ti-item-content">
                          <div className="ti-item-title">{item.title} {!isLive(item) && <SoonPill />}</div>
                          <div className="ti-item-desc">{item.desc}</div>
                        </div>
                      </Link>
                    ))}
                  </div>

                  {/* Calculators */}
                  <div className="ti-col">
                    <div className="ti-col-header">
                      <span className="ti-icon-large">{sectionById('calculators').icon}</span> Calculators
                    </div>
                    {sectionById('calculators').items.map((item) => (
                      <Link key={item.id} to={item.path} className="ti-item">
                        <span className="ti-item-icon">{item.icon}</span>
                        <div className="ti-item-content">
                          <div className="ti-item-title">
                            {item.title}{' '}
                            {isLive(item)
                              ? <span className="ti-pill-live"><span className="ti-pulse"></span>Live Tool</span>
                              : <SoonPill />}
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>

                  {/* References */}
                  <div className="ti-col">
                    <div className="ti-col-header">
                      <span className="ti-icon-large">{sectionById('references').icon}</span> References
                    </div>
                    <div className="ti-ref-grid">
                      {sectionById('references').items.map((item) => (
                        <Link key={item.id} to={item.path} className="ti-ref-card">
                          <div className="ti-ref-title">{item.shortTitle || item.title}</div>
                          <div className="ti-ref-desc">{isLive(item) ? item.tag : `${item.tag} · Soon`}</div>
                        </Link>
                      ))}
                    </div>
                  </div>

                  {/* Insights */}
                  <div className="ti-col">
                    <div className="ti-col-header">
                      <span className="ti-icon-large">{sectionById('insights').icon}</span> Insights
                    </div>
                    {sectionById('insights').items.map((item) => (
                      <Link key={item.id} to={item.path} className="ti-item">
                        <span className="ti-item-icon">{item.icon}</span>
                        <div className="ti-item-content">
                          <div className="ti-item-title">{item.title} {!isLive(item) && <SoonPill />}</div>
                        </div>
                      </Link>
                    ))}
                  </div>
                  
                </div>
              </div>
              
              {/* Bottom CTA */}
              <div className="ti-bottom-cta">
                <div className="ti-bottom-content">
                  <h3>Master Logistics Like A Pro</h3>
                  <p>Access visual guides, calculators, trade references, and logistics insights used by modern supply chain teams.</p>
                </div>
                <Link to={TI_HUB_PATH} className="ti-bottom-btn">Start Learning &rarr;</Link>
              </div>

            </div>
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
          <Link to="/platform" className="mobile-nav-link" onClick={() => setMobileOpen(false)}>Platform</Link>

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
