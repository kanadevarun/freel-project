import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Check, HelpCircle, LayoutGrid, Minus, Workflow, Zap } from 'lucide-react';
import KnowledgeCTA from '../trade-intelligence/shared/KnowledgeCTA';
import ProductIcon from './ProductIcon';
import AppShot from './AppShot';
import { CARRIER_CAPABILITIES, moduleById, moduleByPath } from './modules';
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

/**
 * Page frame for every product page (Services modules and Solutions teams):
 * hero with a real screenshot, what you can do, how it works, FAQ, related pages.
 */
export default function ProductPage({ path }) {
  const page = moduleByPath(path);
  if (!page) return null;
  const section = path.startsWith('/solutions') ? { label: 'Solutions', to: '/solutions' } : { label: 'Platform', to: '/services' };
  const related = (page.related || []).map(moduleById).filter(Boolean);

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
      </section>

      {/* ── What you can do ── */}
      <section id="what-you-get" className="prd-section">
        <div className="prd-container">
          <header className="prd-head">
            <span className="prd-pill"><Zap size={15} aria-hidden="true" /> What you can do</span>
            <h2>Everything your team needs, nothing it doesn&apos;t</h2>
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

      {/* ── Second screen ── */}
      {page.secondImage && (
        <section className="prd-section">
          <div className="prd-container prd-container--narrow">
            <AppShot src={page.secondImage} alt={page.secondImageAlt} />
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
