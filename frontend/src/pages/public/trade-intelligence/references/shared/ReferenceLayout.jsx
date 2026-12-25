import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowDown, BookOpen, HelpCircle, Library, LayoutGrid, Search } from 'lucide-react';
import KnowledgeBreadcrumb from '../../shared/KnowledgeBreadcrumb';
import KnowledgeCTA from '../../shared/KnowledgeCTA';
import TiIcon from '../../shared/TiIcon';
import SectionHeader from '../../shared/SectionHeader';
import { findItemByPath, isLive, sectionAnchor, sectionById } from '../../catalog';
import '../../calculators/shared/calculator.css';
import './reference.css';
import './explainers.css';

/**
 * Page frame shared by the reference pages, styled like the guides and calculators:
 * a two-column hero with a topic photo, the searchable reference itself,
 * then how to read it, FAQs and the other references.
 *
 * hero: { lead, accent, image, imageAlt, caption, facts[], chips[], section: { title, subtitle } }
 */
export default function ReferenceLayout({ path, hero, subtitle, children, explainer, explainerTitle = 'How to read it', explainerSubtitle, faqs = [], note, cta }) {
  const item = findItemByPath(path);
  const section = sectionById('references');
  const others = section.items.filter((i) => i.path !== path);

  return (
    <div className="calc-page ref-page">
      {/* ── Hero ── */}
      <section className="calc-hero">
        <div className="calc-hero-bg" aria-hidden="true">
          <img src={hero.image} alt="" className="calc-hero-img ref-hero-bgimg" />
          <div className="calc-hero-overlay" />
          <div className="calc-hero-dots" />
        </div>
        <div className="calc-hero-grid">
          <motion.div className="calc-hero-left" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <KnowledgeBreadcrumb items={[{ label: section.title, to: sectionAnchor('references') }, { label: item?.title }]} />
            <span className="calc-hero-badge">
              <Library size={14} aria-hidden="true" /> Free reference
            </span>
            <h1 className="calc-hero-title">
              {hero.lead} {hero.accent && <span className="calc-grad">{hero.accent}</span>}
            </h1>
            <p className="calc-hero-sub">{subtitle || item?.desc}</p>
            <div className="calc-hero-actions">
              <a href="#reference" className="calc-btn-primary">
                {hero.cta || 'Browse the list'} <ArrowDown size={18} aria-hidden="true" />
              </a>
              {explainer && (
                <a href="#how-to-read" className="calc-btn-glass">
                  <BookOpen size={18} aria-hidden="true" /> {explainerTitle}
                </a>
              )}
            </div>
            {hero.facts?.length > 0 && (
              <dl className="calc-hero-facts">
                {hero.facts.map((f) => (
                  <div key={f.label} className="calc-hero-fact">
                    <dt>{f.label}</dt>
                    <dd>{f.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </motion.div>

          <motion.div className="calc-hero-right" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, delay: 0.1 }}>
            <figure className={`ref-photo${hero.imageFit === 'contain' ? ' ref-photo--contain' : ''}`}>
              <img src={hero.image} alt={hero.imageAlt || ''} loading="eager" />
              {hero.caption && <figcaption>{hero.caption}</figcaption>}
            </figure>
            {(hero.chips || []).map((chip, i) => (
              <div key={chip.title} className={`calc-chip calc-chip--${i + 1}`} aria-hidden="true">
                <strong>{chip.title}</strong>
                <span>{chip.text}</span>
              </div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* ── Reference ── */}
      <section id="reference" className="calc-section calc-section--tool">
        <div className="calc-container">
          <SectionHeader icon={Search} pill="Reference" title={hero.section?.title || item?.title} subtitle={hero.section?.subtitle} />
          {children}
          {note && <p className="calc-note" role="note">{note}</p>}
        </div>
      </section>

      {/* ── How to read it ── */}
      {explainer && (
        <section id="how-to-read" className="calc-section ref-dark">
          <div className="calc-container">
            <SectionHeader icon={BookOpen} pill="Explained" title={explainerTitle} subtitle={explainerSubtitle} />
            <div className="ref-explained">{explainer}</div>
          </div>
        </section>
      )}

      {/* ── FAQ ── */}
      {faqs.length > 0 && (
        <section className="calc-section calc-section--faq">
          <div className="calc-container calc-container--narrow">
            <SectionHeader icon={HelpCircle} pill="FAQ" title="Common questions" />
            <div className="calc-faqs">
              {faqs.map((faq) => (
                <details key={faq.q} className="calc-faq">
                  <summary>{faq.q}</summary>
                  <div className="calc-faq-answer">{faq.a}</div>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── More references ── */}
      <section className="calc-section calc-section--more">
        <div className="calc-container">
          <SectionHeader icon={LayoutGrid} pill="More references" title="Keep exploring" />
          <div className="calc-more-grid">
            {others.map((o) => (
              <Link key={o.id} to={o.path} className="calc-more-card">
                <span className="calc-more-icon" aria-hidden="true"><TiIcon name={o.icon} size={22} /></span>
                <strong>{o.title}</strong>
                <span>{o.desc}</span>
                <span className="calc-more-go" aria-hidden="true">{isLive(o) ? 'Open →' : 'Coming soon'}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <KnowledgeCTA {...cta} />
    </div>
  );
}

ReferenceLayout.propTypes = {
  path: PropTypes.string.isRequired,
  hero: PropTypes.shape({
    lead: PropTypes.string.isRequired,
    accent: PropTypes.string,
    image: PropTypes.string.isRequired,
    imageAlt: PropTypes.string,
    imageFit: PropTypes.oneOf(['cover', 'contain']),
    caption: PropTypes.string,
    cta: PropTypes.string,
    facts: PropTypes.arrayOf(PropTypes.shape({ value: PropTypes.node, label: PropTypes.string })),
    chips: PropTypes.arrayOf(PropTypes.shape({ title: PropTypes.string, text: PropTypes.string })),
    section: PropTypes.shape({ title: PropTypes.node, subtitle: PropTypes.node }),
  }).isRequired,
  subtitle: PropTypes.node,
  children: PropTypes.node.isRequired,
  explainer: PropTypes.node,
  explainerTitle: PropTypes.string,
  explainerSubtitle: PropTypes.node,
  faqs: PropTypes.arrayOf(PropTypes.shape({ q: PropTypes.string.isRequired, a: PropTypes.node.isRequired })),
  note: PropTypes.node,
  cta: PropTypes.object,
};
