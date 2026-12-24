import { Brain } from 'lucide-react';
import TiIcon from '../shared/TiIcon';
import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import KnowledgeHero from '../shared/KnowledgeHero';
import KnowledgeCTA from '../shared/KnowledgeCTA';
import { TI_SECTIONS, isLive, popularItems } from '../catalog';
import '../shared/knowledge.css';
import './Page.css';

function sectionStat(section) {
  const total = section.items.length;
  const live = section.items.filter(isLive).length;
  if (live === 0) return 'Soon';
  if (live === total) return `All ${total} live`;
  return `${live} of ${total} live`;
}

function HubCard({ item, index }) {
  const live = isLive(item);
  return (
    <motion.li
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.04, 0.2) }}
    >
      <Link to={item.path} className={`tih-card ${live ? 'tih-card--live' : 'tih-card--soon'}`}>
        <span className="tih-card-icon" aria-hidden="true"><TiIcon name={item.icon} size={22} /></span>
        <span className="tih-card-body">
          <span className="tih-card-title">
            {item.title}
            {!live && <span className="kn-soon-pill">Soon</span>}
          </span>
          <span className="tih-card-desc">{item.desc}</span>
        </span>
        {live && <span className="tih-card-arrow" aria-hidden="true">→</span>}
      </Link>
    </motion.li>
  );
}

/** Hero picture: the world trade map with a few real reference values floating over it. */
function HubVisual() {
  return (
    <div className="tih-visual">
      <img src="/images/trade-intelligence/world-trade-map.webp" alt="World map of trade routes" />
      <div className="tih-visual-chip tih-visual-chip--a"><strong>INNSA1</strong><span>Nhava Sheva port code</span></div>
      <div className="tih-visual-chip tih-visual-chip--b"><strong>40ft HC</strong><span>about 76 m³ inside</span></div>
      <div className="tih-visual-chip tih-visual-chip--c"><strong>FOB</strong><span>risk passes on board</span></div>
    </div>
  );
}

export default function TradeIntelligenceHubPage() {
  const { hash } = useLocation();

  useEffect(() => {
    if (!hash) {
      window.scrollTo(0, 0);
      return;
    }
    const target = document.getElementById(hash.slice(1));
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [hash]);

  const popular = popularItems();

  return (
    <div className="tih-page">
      <KnowledgeHero
        eyebrow="Trade Intelligence"
        icon={<Brain size={14} aria-hidden="true" />}
        visual={<HubVisual />}
        title="Learn global freight, one shipment at a time"
        subtitle="Free visual guides, calculators and reference data for importers, exporters and freight forwarders."
        actions={
          <>
            {popular[0] && (
              <Link to={popular[0].path} className="kn-btn kn-btn--primary">
                Start with {popular[0].title} →
              </Link>
            )}
            <a href="#guides" className="kn-btn kn-btn--secondary">Browse everything</a>
          </>
        }
        stats={TI_SECTIONS.map((section) => ({ label: section.title, value: sectionStat(section) }))}
      />

      <nav className="tih-jump" aria-label="Trade Intelligence sections">
        <div className="tih-jump-inner">
          {TI_SECTIONS.map((section) => (
            <a key={section.id} href={`#${section.id}`} className="tih-jump-link">
              <span aria-hidden="true"><TiIcon name={section.icon} size={15} /></span> {section.title}
            </a>
          ))}
        </div>
      </nav>

      {popular.length > 0 && (
        <section className="tih-section tih-popular" aria-labelledby="tih-popular-title">
          <div className="tih-section-inner">
            <h2 id="tih-popular-title" className="tih-section-title">Most popular</h2>
            <ul className="tih-popular-grid">
              {popular.map((item) => (
                <li key={item.id}>
                  <Link to={item.path} className="tih-popular-card">
                    <span className="tih-popular-icon" aria-hidden="true"><TiIcon name={item.icon} size={26} /></span>
                    <span className="tih-popular-kicker">{item.section.singular}</span>
                    <span className="tih-popular-title">{item.title}</span>
                    <span className="tih-popular-desc">{item.desc}</span>
                    <span className="tih-popular-cta">{item.section.id === 'guides' ? 'Read the guide →' : 'Open →'}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {TI_SECTIONS.map((section) => (
        <section key={section.id} id={section.id} className="tih-section" aria-labelledby={`tih-${section.id}-title`}>
          <div className="tih-section-inner">
            <header className="tih-section-head">
              <span className="tih-section-icon" aria-hidden="true"><TiIcon name={section.icon} size={26} /></span>
              <div>
                <h2 id={`tih-${section.id}-title`} className="tih-section-title">{section.title}</h2>
                <p className="tih-section-blurb">{section.blurb}</p>
              </div>
            </header>
            <ul className="tih-grid">
              {section.items.map((item, i) => (
                <HubCard key={item.id} item={item} index={i} />
              ))}
            </ul>
          </div>
        </section>
      ))}

      <KnowledgeCTA />
    </div>
  );
}
