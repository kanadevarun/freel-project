import PropTypes from 'prop-types';
import KnowledgeHero from '../../shared/KnowledgeHero';
import KnowledgeSidebar from '../../shared/KnowledgeSidebar';
import KnowledgeCTA from '../../shared/KnowledgeCTA';
import { findItemByPath, sectionAnchor, sectionById } from '../../catalog';
import './calculator.css';

/**
 * Page frame shared by every calculator: hero from the catalog entry, the
 * calculator itself, an explainer, FAQs, related tools and a closing CTA.
 */
export default function CalculatorLayout({ path, subtitle, children, explainer, faqs = [], note, cta }) {
  const item = findItemByPath(path);
  const section = sectionById('calculators');

  return (
    <div className="calc-page">
      <KnowledgeHero
        eyebrow="Free calculator"
        icon={item?.icon}
        title={item?.title}
        subtitle={subtitle || item?.desc}
        breadcrumb={[{ label: section.title, to: sectionAnchor('calculators') }, { label: item?.title }]}
      />

      <div className="calc-body">
        <main className="calc-main">
          <section className="calc-card" aria-label={item?.title}>
            {children}
          </section>

          {note && <p className="calc-note" role="note">{note}</p>}

          {explainer && (
            <section className="calc-explainer">
              <h2>How it works</h2>
              {explainer}
            </section>
          )}

          {faqs.length > 0 && (
            <section className="calc-faqs">
              <h2>Common questions</h2>
              {faqs.map((faq) => (
                <details key={faq.q} className="calc-faq">
                  <summary>{faq.q}</summary>
                  <div className="calc-faq-answer">{faq.a}</div>
                </details>
              ))}
            </section>
          )}
        </main>

        <aside className="calc-aside">
          <KnowledgeSidebar currentPath={path} title="More calculators" />
        </aside>
      </div>

      <KnowledgeCTA {...cta} />
    </div>
  );
}

CalculatorLayout.propTypes = {
  path: PropTypes.string.isRequired,
  subtitle: PropTypes.node,
  children: PropTypes.node.isRequired,
  explainer: PropTypes.node,
  faqs: PropTypes.arrayOf(PropTypes.shape({ q: PropTypes.string.isRequired, a: PropTypes.node.isRequired })),
  note: PropTypes.node,
  cta: PropTypes.object,
};
