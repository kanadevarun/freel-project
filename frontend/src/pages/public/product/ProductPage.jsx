import { useState } from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Check, CheckCircle2, HelpCircle, LayoutGrid, Minus, Sparkles, Target, UserRound, Workflow, X, Zap } from 'lucide-react';
import KnowledgeCTA from '../trade-intelligence/shared/KnowledgeCTA';
import ProductIcon from './ProductIcon';
import AppShot from './AppShot';
import { CARRIER_CAPABILITIES, moduleById, moduleByPath } from './modules';
import { PAGE_CONTENT, USE_CASES, WORKS_WITH } from './content';
import './product.css';

const fadeUp = { initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, amount: 0.2 } };

function CarrierTable() {
  const { columns, rows } = CARRIER_CAPABILITIES;
  return (
    <div className="prd-table-wrap">
      <table className="prd-table">
        <thead>
          <tr>
            <th scope="col">Carrier</th>
            {columns.map((c) => <th key={c} scope="col">{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.carrier}>
              <th scope="row">
                {r.carrier}
                {r.note && <small>{r.note}</small>}
              </th>
              {r.cells.map((on, i) => (
                <td key={columns[i]}>
                  {on
                    ? <span className="prd-yes"><Check size={16} aria-hidden="true" /><span className="sr-only">Yes</span></span>
                    : <span className="prd-no"><Minus size={16} aria-hidden="true" /><span className="sr-only">Not yet</span></span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="prd-table-note">Other carriers work by hand: create the booking and update its milestones yourself.</p>
    </div>
  );
}

function WorksWith() {
  return (
    <div className="prd-works" aria-label="Works with">
      <span className="prd-works-label">Works with</span>
      <ul>
        {WORKS_WITH.map((w) => <li key={w}>{w}</li>)}
      </ul>
    </div>
  );
}

function Shift({ rows }) {
  return (
    <section className="prd-section prd-shift-section">
      <div className="prd-container">
        <header className="prd-head">
          <span className="prd-pill"><Sparkles size={15} aria-hidden="true" /> The difference</span>
          <h2>Your day, before and after</h2>
        </header>
        <div className="prd-shift">
          <div className="prd-shift-col prd-shift-col--before">
            <h3><X size={18} aria-hidden="true" /> Without LogisticsHQ</h3>
            <ul>{rows.map((r) => <li key={r.from}>{r.from}</li>)}</ul>
          </div>
          <div className="prd-shift-col prd-shift-col--after">
            <h3><CheckCircle2 size={18} aria-hidden="true" /> With LogisticsHQ</h3>
            <ul>{rows.map((r) => <li key={r.to}>{r.to}</li>)}</ul>
          </div>
        </div>
      </div>
    </section>
  );
}
Shift.propTypes = { rows: PropTypes.arrayOf(PropTypes.shape({ from: PropTypes.string, to: PropTypes.string })).isRequired };

function Spotlight({ item, index }) {
  return (
    <motion.article className={`prd-spot${index % 2 ? ' prd-spot--flip' : ''}`} {...fadeUp} transition={{ duration: 0.5 }}>
      <div className="prd-spot-media">
        <div className="prd-spot-glow" aria-hidden="true" />
        {item.shot
          ? <AppShot src={item.image} alt={item.alt} />
          : <img className="prd-spot-photo" src={item.image} alt={item.alt} loading="lazy" width="1600" height="900" />}
      </div>
      <div className="prd-spot-text">
        <span className="prd-spot-kicker">{String(index + 1).padStart(2, '0')} · {item.kicker}</span>
        <h3>{item.title}</h3>
        <p>{item.text}</p>
        <ul>
          {item.bullets.map((b) => <li key={b}><Check size={16} aria-hidden="true" /> {b}</li>)}
        </ul>
      </div>
    </motion.article>
  );
}
Spotlight.propTypes = {
  index: PropTypes.number.isRequired,
  item: PropTypes.shape({
    kicker: PropTypes.string, title: PropTypes.string, text: PropTypes.string, bullets: PropTypes.arrayOf(PropTypes.string),
    image: PropTypes.string, alt: PropTypes.string, shot: PropTypes.bool,
  }).isRequired,
};

function Scene({ scene }) {
  return (
    <section className="prd-scene" style={{ '--scene': `url(${scene.image})` }}>
      <div className="prd-container">
        <motion.div className="prd-scene-card" {...fadeUp} transition={{ duration: 0.5 }}>
          <span className="prd-pill prd-pill--light">{scene.kicker}</span>
          <h2>{scene.title}</h2>
          <p>{scene.text}</p>
          <Link to="/demo" className="prd-btn prd-btn--primary">Book a demo <ArrowRight size={18} aria-hidden="true" /></Link>
        </motion.div>
      </div>
    </section>
  );
}
Scene.propTypes = { scene: PropTypes.shape({ image: PropTypes.string, kicker: PropTypes.string, title: PropTypes.string, text: PropTypes.string }).isRequired };

/** Real-world use cases: tabs pick a scenario; the panel shows the moment, the steps and the outcome. */
function UseCases({ cases }) {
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
          <h2 id="prd-uc-title">Real moments, handled</h2>
          <p>Situations every forwarding team knows, and what happens in LogisticsHQ.</p>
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
  cases: PropTypes.arrayOf(PropTypes.shape({
    who: PropTypes.string, title: PropTypes.string, moment: PropTypes.string,
    steps: PropTypes.arrayOf(PropTypes.string), outcome: PropTypes.string,
  })).isRequired,
};

/**
 * Page frame for every product page (Services modules and Solutions teams):
 * hero with a real screenshot, what you can do, how it works, FAQ, related pages.
 */
export default function ProductPage({ path }) {
  const page = moduleByPath(path);
  if (!page) return null;
  const section = path.startsWith('/solutions') ? { label: 'Solutions', to: '/solutions' } : { label: 'Platform', to: '/services' };
  const related = (page.related || []).map(moduleById).filter(Boolean);
  const content = PAGE_CONTENT[page.id] || {};

  return (
    <div className={`prd-page prd-c-${page.color}`}>
      {/* ── Hero ── */}
      <section className="prd-hero">
        <div className="prd-hero-dots" aria-hidden="true" />
        <div className="prd-hero-grid">
          <motion.div className="prd-hero-left" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <nav className="prd-crumbs" aria-label="Breadcrumb">
              <Link to={section.to}>{section.label}</Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page">{page.menuTitle}</span>
            </nav>
            <span className="prd-badge">
              <ProductIcon name={page.icon} size={15} /> {page.badge}
            </span>
            <h1 className="prd-title">
              {page.lead} <span className="prd-grad">{page.accent}</span>
            </h1>
            <p className="prd-sub">{page.subtitle}</p>
            <div className="prd-actions">
              <Link to="/demo" className="prd-btn prd-btn--primary">Book a demo <ArrowRight size={18} aria-hidden="true" /></Link>
              <a href="#what-you-get" className="prd-btn prd-btn--ghost">See what it does</a>
            </div>
            <dl className="prd-facts">
              {page.facts.map((f) => (
                <div key={f.label}>
                  <dt>{f.label}</dt>
                  <dd>{f.value}</dd>
                </div>
              ))}
            </dl>
          </motion.div>
          <motion.div className="prd-hero-right" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, delay: 0.1 }}>
            <div className="prd-glow" aria-hidden="true" />
            <AppShot src={page.image} alt={page.imageAlt} tilt />
          </motion.div>
        </div>
        <WorksWith />
      </section>

      {content.shift && <Shift rows={content.shift} />}

      {/* ── What you can do ── */}
      <section id="what-you-get" className="prd-section prd-section--tint">
        <div className="prd-container">
          <header className="prd-head">
            <span className="prd-pill"><Zap size={15} aria-hidden="true" /> What you can do</span>
            <h2>{content.featuresTitle || page.menuTitle}</h2>
            {content.featuresSub && <p>{content.featuresSub}</p>}
          </header>
          <div className="prd-features">
            {page.features.map((f, i) => (
              <motion.article key={f.title} className="prd-feature" {...fadeUp} transition={{ duration: 0.4, delay: (i % 3) * 0.06 }}>
                <span className="prd-feature-icon"><ProductIcon name={f.icon} size={22} /></span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </motion.article>
            ))}
          </div>
        </div>
      </section>

      {content.scene && <Scene scene={content.scene} />}

      {/* ── Spotlights ── */}
      {content.spotlights && (
        <section className="prd-section">
          <div className="prd-container">
            <header className="prd-head">
              <span className="prd-pill"><LayoutGrid size={15} aria-hidden="true" /> A closer look</span>
              <h2>See how it works in practice</h2>
            </header>
            <div className="prd-spots">
              {content.spotlights.map((item, i) => <Spotlight key={item.title} item={item} index={i} />)}
            </div>
          </div>
        </section>
      )}

      {USE_CASES[page.id] && <UseCases cases={USE_CASES[page.id]} />}

      {/* ── Carrier table (carrier connections only) ── */}
      {page.id === 'carrier-connections' && (
        <section className="prd-section prd-section--tint">
          <div className="prd-container">
            <header className="prd-head">
              <span className="prd-pill"><LayoutGrid size={15} aria-hidden="true" /> Connected today</span>
              <h2>What each carrier connection does</h2>
            </header>
            <CarrierTable />
          </div>
        </section>
      )}

      {/* ── How it works ── */}
      {page.steps.length > 0 && (
        <section className="prd-section prd-dark">
          <div className="prd-container">
            <header className="prd-head prd-head--light">
              <span className="prd-pill prd-pill--light"><Workflow size={15} aria-hidden="true" /> How it works</span>
              <h2>From start to finish</h2>
            </header>
            <ol className="prd-steps" style={{ '--steps': page.steps.length }}>
              {page.steps.map((s, i) => (
                <motion.li key={s.title} className="prd-step" {...fadeUp} transition={{ duration: 0.4, delay: i * 0.08 }}>
                  <span className="prd-step-num">{String(i + 1).padStart(2, '0')}</span>
                  <strong>{s.title}</strong>
                  <span>{s.text}</span>
                </motion.li>
              ))}
            </ol>
          </div>
        </section>
      )}

      {/* ── FAQ ── */}
      {page.faqs.length > 0 && (
        <section className="prd-section prd-section--tint">
          <div className="prd-container prd-container--narrow">
            <header className="prd-head">
              <span className="prd-pill"><HelpCircle size={15} aria-hidden="true" /> FAQ</span>
              <h2>Common questions</h2>
            </header>
            <div className="prd-faqs">
              {page.faqs.map((f) => (
                <details key={f.q} className="prd-faq">
                  <summary>{f.q}</summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── Related ── */}
      {related.length > 0 && (
        <section className="prd-section">
          <div className="prd-container">
            <header className="prd-head">
              <span className="prd-pill"><LayoutGrid size={15} aria-hidden="true" /> Works together with</span>
              <h2>Related parts of LogisticsHQ</h2>
            </header>
            <div className="prd-related">
              {related.map((r) => (
                <Link key={r.id} to={r.path} className={`prd-related-card prd-c-${r.color}`}>
                  <span className="prd-feature-icon"><ProductIcon name={r.icon} size={22} /></span>
                  <strong>{r.menuTitle}</strong>
                  <span>{r.metaDescription}</span>
                  <em>Learn more <ArrowRight size={15} aria-hidden="true" /></em>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <KnowledgeCTA
        title="See it with your own lanes"
        text="We are onboarding our first freight forwarders. Book a demo and we will walk you through LogisticsHQ with your carriers and your kind of shipments."
        primary={{ label: 'Book a demo', to: '/demo' }}
        secondary={{ label: 'Talk to us', to: '/contact' }}
      />
    </div>
  );
}

ProductPage.propTypes = { path: PropTypes.string.isRequired };
