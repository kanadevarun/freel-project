import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowDown, BookOpen, Calculator, HelpCircle, LayoutGrid, Sparkles } from 'lucide-react';
import KnowledgeBreadcrumb from '../../shared/KnowledgeBreadcrumb';
import KnowledgeCTA from '../../shared/KnowledgeCTA';
import TiIcon from '../../shared/TiIcon';
import SectionHeader from '../../shared/SectionHeader';
import { findItemByPath, sectionAnchor, sectionById } from '../../catalog';
import { HERO_CONTENT } from './heroContent';
import './calculator.css';
import '../../references/shared/explainers.css';

const DEFAULT_HERO_IMAGE = '/images/Massive_container_ship_crossing_the_202606052222.webp';

/**
 * Page frame shared by every calculator, styled to match the guide pages:
 * a two-column hero with a worked example, the calculator as a split
 * inputs/results panel, then how it works, FAQs and the other calculators.
 *
 * Children: <CalcInputs> followed by <Results> (from CalcUI).
 */
export default function CalculatorLayout({
  path, subtitle, children, explainer, explainerTitle = 'The maths behind the numbers', explainerSubtitle, faqs = [], note, cta,
}) {
  const item = findItemByPath(path);
  const section = sectionById('calculators');
  const hero = HERO_CONTENT[path] || { lead: item?.title, accent: '', facts: [], chips: [], tool: {} };
  const others = section.items.filter((i) => i.path !== path);

  return (
    <div className="calc-page">
      {/* ── Hero ── */}
      <section className="calc-hero">
        <div className="calc-hero-bg" aria-hidden="true">
          <img src={hero.image || DEFAULT_HERO_IMAGE} alt="" className="calc-hero-img" />
          <div className="calc-hero-overlay" />
          <div className="calc-hero-dots" />
        </div>
        <div className="calc-hero-grid">
          <motion.div className="calc-hero-left" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <KnowledgeBreadcrumb items={[{ label: section.title, to: sectionAnchor('calculators') }, { label: item?.title }]} />
            <span className="calc-hero-badge">
              <Sparkles size={14} aria-hidden="true" /> Free calculator
            </span>
            <h1 className="calc-hero-title">
              {hero.lead} {hero.accent && <span className="calc-grad">{hero.accent}</span>}
            </h1>
            <p className="calc-hero-sub">{subtitle || item?.desc}</p>
            <div className="calc-hero-actions">
              <a href="#calculator" className="calc-btn-primary">
                Start calculating <ArrowDown size={18} aria-hidden="true" />
              </a>
              {explainer && (
                <a href="#how-it-works" className="calc-btn-glass">
                  <BookOpen size={18} aria-hidden="true" /> How it works
                </a>
              )}
            </div>
            {hero.facts.length > 0 && (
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

          {hero.example && (
            <motion.div className="calc-hero-right" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, delay: 0.1 }} aria-hidden="true">
              <div className="calc-preview">
                <div className="calc-preview-head">
                  <span className="calc-preview-icon"><TiIcon name={item?.icon} size={22} /></span>
                  <div>
                    <span className="calc-preview-kicker">Worked example</span>
                    <strong>{hero.example.title}</strong>
                  </div>
                </div>
                <ul className="calc-preview-rows">
                  {hero.example.rows.map(([label, value]) => (
                    <li key={label}><span>{label}</span><strong>{value}</strong></li>
                  ))}
                </ul>
                <div className="calc-preview-result">
                  <span>{hero.example.result[0]}</span>
                  <strong>{hero.example.result[1]}</strong>
                </div>
              </div>
              {hero.chips.map((chip, i) => (
                <div key={chip.title} className={`calc-chip calc-chip--${i + 1}`}>
                  <strong>{chip.title}</strong>
                  <span>{chip.text}</span>
                </div>
              ))}
            </motion.div>
          )}
        </div>
      </section>

      {/* ── Calculator ── */}
      <section id="calculator" className="calc-section calc-section--tool">
        <div className="calc-container">
          <SectionHeader icon={Calculator} pill="Calculator" title={hero.tool?.title || item?.title} subtitle={hero.tool?.subtitle} />
          <div className="calc-tool">{children}</div>
          {note && <p className="calc-note" role="note">{note}</p>}
        </div>
      </section>

      {/* ── How it works ── */}
      {explainer && (
        <section id="how-it-works" className="calc-section ref-dark">
          <div className="calc-container">
            <SectionHeader icon={BookOpen} pill="How it works" title={explainerTitle} subtitle={explainerSubtitle} />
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

      {/* ── More calculators ── */}
      <section className="calc-section calc-section--more">
        <div className="calc-container">
          <SectionHeader icon={LayoutGrid} pill="More tools" title="More free calculators" />
          <div className="calc-more-grid">
            {others.map((o) => (
              <Link key={o.id} to={o.path} className="calc-more-card">
                <span className="calc-more-icon" aria-hidden="true"><TiIcon name={o.icon} size={22} /></span>
                <strong>{o.title}</strong>
                <span>{o.desc}</span>
                <span className="calc-more-go" aria-hidden="true">Open →</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <KnowledgeCTA {...cta} />
    </div>
  );
}

CalculatorLayout.propTypes = {
  path: PropTypes.string.isRequired,
  subtitle: PropTypes.node,
  children: PropTypes.node.isRequired,
  explainer: PropTypes.node,
  explainerTitle: PropTypes.string,
  explainerSubtitle: PropTypes.string,
  faqs: PropTypes.arrayOf(PropTypes.shape({ q: PropTypes.string.isRequired, a: PropTypes.node.isRequired })),
  note: PropTypes.node,
  cta: PropTypes.object,
};
