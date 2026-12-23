import PropTypes from 'prop-types';
import { motion } from 'framer-motion';

const TONES = ['teal', 'blue', 'violet', 'amber', 'rose'];
const tone = (t, i) => t || TONES[i % TONES.length];
const reveal = (i = 0) => ({
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-60px' },
  transition: { duration: 0.45, delay: i * 0.06 },
});

/**
 * A code broken into labelled, coloured segments, e.g. IN | NSA or 61 | 09 | 10 | 00.
 * parts: [{ chars, label, sub, tone }]
 */
export function CodeAnatomy({ title, parts, result, caption }) {
  return (
    <motion.figure className="ref-anatomy" {...reveal()}>
      {title && <figcaption className="ref-anatomy-title">{title}</figcaption>}
      <div className="ref-anatomy-row">
        {parts.map((p, i) => (
          <div key={`${p.chars}-${i}`} className={`ref-anatomy-part tone-${tone(p.tone, i)}`}>
            <div className="ref-anatomy-chars">
              {[...p.chars].map((c, j) => <span key={j}>{c}</span>)}
            </div>
            <div className="ref-anatomy-brace" aria-hidden="true" />
            <strong>{p.label}</strong>
            {p.sub && <span>{p.sub}</span>}
          </div>
        ))}
      </div>
      {result && (
        <div className="ref-anatomy-result">
          <span>=</span> {result}
        </div>
      )}
      {caption && <p className="ref-anatomy-caption">{caption}</p>}
    </motion.figure>
  );
}

CodeAnatomy.propTypes = {
  title: PropTypes.node,
  parts: PropTypes.arrayOf(PropTypes.shape({ chars: PropTypes.string.isRequired, label: PropTypes.string.isRequired, sub: PropTypes.string, tone: PropTypes.string })).isRequired,
  result: PropTypes.node,
  caption: PropTypes.node,
};

/** Grid of icon cards. items: [{ icon, title, text, tone }] */
export function ConceptGrid({ items, columns = 2 }) {
  return (
    <div className={`ref-concepts ref-concepts--${columns}`}>
      {items.map(({ icon: Icon, title, text, tone: t }, i) => (
        <motion.article key={title} className={`ref-concept tone-${tone(t, i)}`} {...reveal(i)}>
          <span className="ref-concept-icon"><Icon size={26} aria-hidden="true" /></span>
          <div>
            <h3>{title}</h3>
            <p>{text}</p>
          </div>
        </motion.article>
      ))}
    </div>
  );
}

ConceptGrid.propTypes = {
  items: PropTypes.arrayOf(PropTypes.shape({ icon: PropTypes.elementType.isRequired, title: PropTypes.string.isRequired, text: PropTypes.node.isRequired, tone: PropTypes.string })).isRequired,
  columns: PropTypes.oneOf([2, 3]),
};

/** Side-by-side cards with a big code, e.g. IATA vs ICAO. items: [{ kicker, code, title, rows: [[k, v]], tone }] */
export function CompareCards({ items, vs = 'vs' }) {
  return (
    <div className="ref-compare">
      {items.map((it, i) => (
        <motion.article key={it.title} className={`ref-compare-card tone-${tone(it.tone, i)}`} {...reveal(i)}>
          <span className="ref-compare-kicker">{it.kicker}</span>
          <div className="ref-compare-code">{it.code}</div>
          <h3>{it.title}</h3>
          <dl>
            {it.rows.map(([k, v]) => (
              <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>
          {i === 0 && items.length === 2 && <span className="ref-compare-vs" aria-hidden="true">{vs}</span>}
        </motion.article>
      ))}
    </div>
  );
}

CompareCards.propTypes = {
  items: PropTypes.arrayOf(PropTypes.shape({ kicker: PropTypes.string, code: PropTypes.string.isRequired, title: PropTypes.string.isRequired, rows: PropTypes.arrayOf(PropTypes.array).isRequired, tone: PropTypes.string })).isRequired,
  vs: PropTypes.string,
};

/** Numbered process with icons and connectors. steps: [{ icon, title, text }] */
export function StepFlow({ steps }) {
  return (
    <ol className="ref-flow">
      {steps.map(({ icon: Icon, title, text }, i) => (
        <motion.li key={title} className={`ref-flow-step tone-${tone(null, i)}`} {...reveal(i)}>
          <span className="ref-flow-num" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
          <span className="ref-flow-icon"><Icon size={28} aria-hidden="true" /></span>
          <h3><span className="ref-sr">Step {i + 1}: </span>{title}</h3>
          <p>{text}</p>
        </motion.li>
      ))}
    </ol>
  );
}

StepFlow.propTypes = {
  steps: PropTypes.arrayOf(PropTypes.shape({ icon: PropTypes.elementType.isRequired, title: PropTypes.string.isRequired, text: PropTypes.node.isRequired })).isRequired,
};

/** Highlight strip: big numbers with labels. items: [{ value, label }] */
export function StatStrip({ items }) {
  return (
    <motion.dl className="ref-statstrip" {...reveal()}>
      {items.map((s) => (
        <div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>
      ))}
    </motion.dl>
  );
}

StatStrip.propTypes = { items: PropTypes.arrayOf(PropTypes.shape({ value: PropTypes.node, label: PropTypes.string })).isRequired };

/**
 * A worked formula as coloured tiles joined by operators, e.g.
 * [0.6 m Length] × [0.4 m Width] = [0.24 m² Area].
 * terms: [{ value, label, sub, tone }]; ops: operator before each term after the first.
 */
export function FormulaFlow({ title, terms, ops, result, caption }) {
  return (
    <motion.figure className="ref-formula" {...reveal()}>
      {title && <figcaption className="ref-anatomy-title">{title}</figcaption>}
      <div className="ref-formula-row">
        {terms.map((t, i) => (
          <div key={`${t.label}-${i}`} className="ref-formula-cell">
            {i > 0 && <span className="ref-formula-op" aria-hidden="true">{ops[i - 1]}</span>}
            <div className={`ref-formula-term tone-${tone(t.tone, i)}`}>
              <strong>{t.value}</strong>
              <span>{t.label}</span>
              {t.sub && <em>{t.sub}</em>}
            </div>
          </div>
        ))}
        {result && (
          <div className="ref-formula-cell">
            <span className="ref-formula-op" aria-hidden="true">=</span>
            <div className="ref-formula-term ref-formula-result">
              <strong>{result.value}</strong>
              <span>{result.label}</span>
              {result.sub && <em>{result.sub}</em>}
            </div>
          </div>
        )}
      </div>
      {caption && <p className="ref-anatomy-caption">{caption}</p>}
    </motion.figure>
  );
}

FormulaFlow.propTypes = {
  title: PropTypes.node,
  terms: PropTypes.arrayOf(PropTypes.shape({ value: PropTypes.node.isRequired, label: PropTypes.string.isRequired, sub: PropTypes.string, tone: PropTypes.string })).isRequired,
  ops: PropTypes.arrayOf(PropTypes.string).isRequired,
  result: PropTypes.shape({ value: PropTypes.node.isRequired, label: PropTypes.string.isRequired, sub: PropTypes.string }),
  caption: PropTypes.node,
};
