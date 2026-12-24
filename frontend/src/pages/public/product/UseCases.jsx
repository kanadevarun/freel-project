import { useState } from 'react';
import PropTypes from 'prop-types';
import { motion } from 'framer-motion';
import { CheckCircle2, Target, UserRound } from 'lucide-react';
import './product.css';

/** Real-world use cases: tabs pick a scenario; the panel shows the moment, the steps and the outcome. */
export default function UseCases({ cases, title = 'Real moments, handled', subtitle = 'Situations every forwarding team knows, and what happens in LogisticsHQ.' }) {
  const [active, setActive] = useState(0);
  const c = cases[active];
  const onKey = (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = (active + (e.key === 'ArrowRight' ? 1 : cases.length - 1)) % cases.length;
    setActive(next);
    document.getElementById(`prd-uc-tab-${next}`)?.focus();
  };
  return (
    <section className="prd-section prd-uc-section" aria-labelledby="prd-uc-title">
      <div className="prd-container">
        <header className="prd-head">
          <span className="prd-pill"><Target size={15} aria-hidden="true" /> Use cases</span>
          <h2 id="prd-uc-title">{title}</h2>
          <p>{subtitle}</p>
        </header>
        <div className="prd-uc">
          <div className="prd-uc-tabs" role="tablist" aria-label="Use cases" onKeyDown={onKey}>
            {cases.map((u, i) => (
              <button key={u.title} id={`prd-uc-tab-${i}`} type="button" role="tab" aria-selected={i === active}
                aria-controls="prd-uc-panel" tabIndex={i === active ? 0 : -1}
                className={`prd-uc-tab ${i === active ? 'is-active' : ''}`} onClick={() => setActive(i)}>
                <span className="prd-uc-who"><UserRound size={14} aria-hidden="true" /> {u.who}</span>
                <strong>{u.title}</strong>
              </button>
            ))}
          </div>
          <motion.div key={active} id="prd-uc-panel" role="tabpanel" aria-labelledby={`prd-uc-tab-${active}`} className="prd-uc-panel"
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
            <p className="prd-uc-label">The moment</p>
            <p className="prd-uc-moment">{c.moment}</p>
            <p className="prd-uc-label">In LogisticsHQ</p>
            <ol className="prd-uc-steps">
              {c.steps.map((st, i) => (
                <li key={st}><span aria-hidden="true">{i + 1}</span>{st}</li>
              ))}
            </ol>
            <p className="prd-uc-outcome"><CheckCircle2 size={20} aria-hidden="true" /> {c.outcome}</p>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
UseCases.propTypes = {
  title: PropTypes.string,
  subtitle: PropTypes.string,
  cases: PropTypes.arrayOf(PropTypes.shape({
    who: PropTypes.string, title: PropTypes.string, moment: PropTypes.string,
    steps: PropTypes.arrayOf(PropTypes.string), outcome: PropTypes.string,
  })).isRequired,
};
