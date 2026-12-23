import { useState } from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Clock, Plus, Users } from 'lucide-react';
import './guide-kit.css';

const reveal = {
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-60px' },
  transition: { duration: 0.5, ease: 'easeOut' },
};

/* ── Hero ─────────────────────────────────────────────────────────── */
export function GuideHero({ eyebrow, title, lead, image, primary, secondary, stats, card }) {
  return (
    <section className="gk-hero">
      <div className="gk-hero-bg" style={{ backgroundImage: `url('${image}')` }} aria-hidden="true" />
      <div className="gk-hero-fade" aria-hidden="true" />
      <div className="gk-container gk-hero-grid">
        <motion.div initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: 'easeOut' }}>
          <span className="gk-eyebrow">{eyebrow}</span>
          <h1 className="gk-title">{title}</h1>
          <p className="gk-lead">{lead}</p>
          <div className="gk-actions">
            <a href={primary.href} className="gk-btn gk-btn--primary">{primary.label} <ArrowRight size={18} /></a>
            {secondary && <Link to={secondary.to} className="gk-btn gk-btn--ghost">{secondary.icon}{secondary.label}</Link>}
          </div>
          <div className="gk-stats">
            {stats.map(({ icon: Icon, value, label }) => (
              <div key={label} className="gk-stat">
                <span className="gk-stat-icon"><Icon size={18} aria-hidden="true" /></span>
                <strong>{value}</strong>
                <span>{label}</span>
              </div>
            ))}
          </div>
        </motion.div>
        <motion.div className="gk-hero-card-wrap" initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.8, delay: 0.15, ease: 'easeOut' }}>
          {card}
        </motion.div>
      </div>
    </section>
  );
}

GuideHero.propTypes = {
  eyebrow: PropTypes.node.isRequired,
  title: PropTypes.node.isRequired,
  lead: PropTypes.string.isRequired,
  image: PropTypes.string.isRequired,
  primary: PropTypes.shape({ label: PropTypes.string, href: PropTypes.string }).isRequired,
  secondary: PropTypes.shape({ label: PropTypes.string, to: PropTypes.string, icon: PropTypes.node }),
  stats: PropTypes.arrayOf(PropTypes.shape({ icon: PropTypes.elementType, value: PropTypes.string, label: PropTypes.string })).isRequired,
  card: PropTypes.node.isRequired,
};

/* ── Section wrapper and heading ──────────────────────────────────── */
export function GuideSection({ id, tone = 'light', eyebrow, icon: Icon, title, subtitle, children }) {
  return (
    <section id={id} className={`gk-section gk-section--${tone}`}>
      <div className="gk-container">
        <motion.header className="gk-head" {...reveal}>
          <span className="gk-pill">{Icon && <Icon size={14} aria-hidden="true" />}{eyebrow}</span>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </motion.header>
        {children}
      </div>
    </section>
  );
}

GuideSection.propTypes = {
  id: PropTypes.string,
  tone: PropTypes.oneOf(['light', 'tint', 'dark']),
  eyebrow: PropTypes.string.isRequired,
  icon: PropTypes.elementType,
  title: PropTypes.node.isRequired,
  subtitle: PropTypes.node,
  children: PropTypes.node,
};

export function Reveal({ children, className, delay = 0 }) {
  return <motion.div className={className} {...reveal} transition={{ ...reveal.transition, delay }}>{children}</motion.div>;
}

Reveal.propTypes = { children: PropTypes.node, className: PropTypes.string, delay: PropTypes.number };

/* ── Journey stepper ──────────────────────────────────────────────── */
export function JourneyStepper({ stages }) {
  const [active, setActive] = useState(0);
  const stage = stages[active];
  const Icon = stage.icon;
  const go = (i) => setActive(Math.max(0, Math.min(stages.length - 1, i)));

  return (
    <div className="gk-journey">
      <div className="gk-track" role="tablist" aria-label="Stages">
        <div className="gk-track-line" aria-hidden="true">
          <span style={{ width: `${(active / (stages.length - 1)) * 100}%` }} />
        </div>
        {stages.map((s, i) => {
          const StepIcon = s.icon;
          return (
            <button
              key={s.title}
              type="button"
              role="tab"
              aria-selected={i === active}
              className={`gk-node${i === active ? ' is-active' : ''}${i < active ? ' is-done' : ''}`}
              onClick={() => setActive(i)}
            >
              <span className="gk-node-dot"><StepIcon size={20} aria-hidden="true" /><em>{i + 1}</em></span>
              <span className="gk-node-label">{s.short}</span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={stage.title}
          className="gk-stage"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.28 }}
        >
          <div className="gk-stage-media" style={{ backgroundImage: `url('${stage.image}')` }}>
            <span className="gk-stage-chip"><Users size={14} aria-hidden="true" /> {stage.who}</span>
          </div>
          <div className="gk-stage-body">
            <span className="gk-stage-kicker"><Icon size={16} aria-hidden="true" /> Stage {active + 1} of {stages.length}</span>
            <h3>{stage.title}</h3>
            <p>{stage.body}</p>
            {stage.tip && <div className="gk-stage-tip"><strong>Pro tip</strong> {stage.tip}</div>}
            <div className="gk-stage-nav">
              <button type="button" onClick={() => go(active - 1)} disabled={active === 0}><ArrowLeft size={16} /> Previous</button>
              <button type="button" className="is-next" onClick={() => go(active + 1)} disabled={active === stages.length - 1}>Next stage <ArrowRight size={16} /></button>
            </div>
          </div>
          <aside className="gk-stage-side">
            <div className="gk-side-block">
              <h4>Documents</h4>
              <ul className="gk-checks">
                {stage.docs.map((d) => <li key={d}><CheckCircle2 size={16} aria-hidden="true" />{d}</li>)}
              </ul>
            </div>
            <div className="gk-side-block gk-side-time">
              <h4><Clock size={15} aria-hidden="true" /> Typical time</h4>
              <strong>{stage.time}</strong>
              {stage.timeNote && <span>{stage.timeNote}</span>}
            </div>
            <div className="gk-side-block gk-side-risk">
              <h4><AlertTriangle size={15} aria-hidden="true" /> Watch out for</h4>
              <ul>{stage.risks.map((r) => <li key={r}>{r}</li>)}</ul>
            </div>
          </aside>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

JourneyStepper.propTypes = {
  stages: PropTypes.arrayOf(PropTypes.shape({
    icon: PropTypes.elementType.isRequired,
    short: PropTypes.string.isRequired,
    title: PropTypes.string.isRequired,
    image: PropTypes.string.isRequired,
    who: PropTypes.string.isRequired,
    body: PropTypes.string.isRequired,
    tip: PropTypes.string,
    docs: PropTypes.arrayOf(PropTypes.string).isRequired,
    time: PropTypes.string.isRequired,
    timeNote: PropTypes.string,
    risks: PropTypes.arrayOf(PropTypes.string).isRequired,
  })).isRequired,
};

/* ── Segmented toggle ─────────────────────────────────────────────── */
export function Toggle({ options, value, onChange, label }) {
  return (
    <div className="gk-toggle" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? 'is-on' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.icon}{o.label}
        </button>
      ))}
    </div>
  );
}

Toggle.propTypes = {
  options: PropTypes.arrayOf(PropTypes.shape({ value: PropTypes.string, label: PropTypes.string, icon: PropTypes.node })).isRequired,
  value: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
  label: PropTypes.string.isRequired,
};

/* ── Icon cards (mistakes, players, holds) ────────────────────────── */
export function IconCards({ items, columns = 3 }) {
  return (
    <div className={`gk-cards gk-cards--${columns}`}>
      {items.map(({ icon: Icon, title, text, fix, tone = 'teal', tag }, i) => (
        <Reveal key={title} className={`gk-card tone-${tone}`} delay={(i % columns) * 0.06}>
          <div className="gk-card-top">
            <span className="gk-card-icon"><Icon size={22} aria-hidden="true" /></span>
            {tag && <span className="gk-card-tag">{tag}</span>}
          </div>
          <h3>{title}</h3>
          <p>{text}</p>
          {fix && <div className="gk-card-fix"><CheckCircle2 size={16} aria-hidden="true" /><span>{fix}</span></div>}
        </Reveal>
      ))}
    </div>
  );
}

IconCards.propTypes = {
  items: PropTypes.arrayOf(PropTypes.shape({
    icon: PropTypes.elementType.isRequired, title: PropTypes.string.isRequired, text: PropTypes.node.isRequired,
    fix: PropTypes.node, tone: PropTypes.string, tag: PropTypes.string,
  })).isRequired,
  columns: PropTypes.oneOf([2, 3]),
};

/* ── FAQ ──────────────────────────────────────────────────────────── */
export function FaqList({ items }) {
  return (
    <div className="gk-faq">
      {items.map(({ q, a }) => (
        <details key={q} className="gk-faq-item">
          <summary>{q}<span className="gk-faq-toggle"><Plus size={18} aria-hidden="true" /></span></summary>
          <p>{a}</p>
        </details>
      ))}
    </div>
  );
}

FaqList.propTypes = { items: PropTypes.arrayOf(PropTypes.shape({ q: PropTypes.string, a: PropTypes.node })).isRequired };

/* ── Closing: related tools and call to action ────────────────────── */
export function GuideFinale({ links, title, text, image }) {
  return (
    <section className="gk-section gk-section--tint gk-finale">
      <div className="gk-container">
        <header className="gk-head">
          <span className="gk-pill">Keep going</span>
          <h2>Tools and guides that go with this one</h2>
        </header>
        <div className="gk-links">
          {links.map(({ icon: Icon, title: t, text: d, to, tag }) => (
            <Link key={to} to={to} className="gk-link">
              <span className="gk-link-icon"><Icon size={22} aria-hidden="true" /></span>
              <span className="gk-link-tag">{tag}</span>
              <strong>{t}</strong>
              <span className="gk-link-text">{d}</span>
              <span className="gk-link-go">Open <ArrowRight size={15} /></span>
            </Link>
          ))}
        </div>
        <div className="gk-cta" style={{ backgroundImage: `linear-gradient(100deg, rgba(11,18,34,0.94) 0%, rgba(11,18,34,0.78) 45%, rgba(11,18,34,0.2) 100%), url('${image}')` }}>
          <div>
            <h2>{title}</h2>
            <p>{text}</p>
          </div>
          <div className="gk-cta-actions">
            <Link to="/demo" className="gk-btn gk-btn--primary">Request a demo <ArrowRight size={18} /></Link>
            <Link to="/trade-intelligence" className="gk-btn gk-btn--glass">Browse all guides</Link>
          </div>
        </div>
      </div>
    </section>
  );
}

GuideFinale.propTypes = {
  links: PropTypes.arrayOf(PropTypes.shape({
    icon: PropTypes.elementType.isRequired, title: PropTypes.string.isRequired, text: PropTypes.string.isRequired,
    to: PropTypes.string.isRequired, tag: PropTypes.string.isRequired,
  })).isRequired,
  title: PropTypes.string.isRequired,
  text: PropTypes.string.isRequired,
  image: PropTypes.string.isRequired,
};
