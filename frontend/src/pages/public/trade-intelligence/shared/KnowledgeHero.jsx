import PropTypes from 'prop-types';
import { motion } from 'framer-motion';
import KnowledgeBreadcrumb from './KnowledgeBreadcrumb';
import './knowledge.css';
import './KnowledgeHero.css';

/**
 * Standard hero for Trade Intelligence pages: breadcrumb, eyebrow, title, subtitle,
 * optional actions (buttons) and an optional row of stats.
 */
export default function KnowledgeHero({ eyebrow, title, subtitle, icon, breadcrumb, actions, stats = [], visual = null }) {
  return (
    <section className="kn-hero">
      <div className="kn-hero-bg" aria-hidden="true">
        <div className="kn-hero-grid" />
        <div className="kn-hero-orb kn-hero-orb--teal" />
        <div className="kn-hero-orb kn-hero-orb--indigo" />
      </div>
      <div className={`kn-hero-inner${visual ? ' kn-hero-inner--visual' : ''}`}>
        {breadcrumb && <KnowledgeBreadcrumb items={breadcrumb} />}
        <motion.div
          className="kn-hero-copy"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
        >
          {eyebrow && (
            <div className="kn-hero-eyebrow">
              {icon && <span aria-hidden="true">{icon}</span>}
              {eyebrow}
            </div>
          )}
          <h1 className="kn-hero-title">{title}</h1>
          {subtitle && <p className="kn-hero-subtitle">{subtitle}</p>}
          {actions && <div className="kn-hero-actions">{actions}</div>}
        </motion.div>
        {stats.length > 0 && (
          <motion.dl
            className="kn-hero-stats"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5, delay: 0.15 }}
          >
            {stats.map((stat) => (
              <div key={stat.label} className="kn-hero-stat">
                <dt>{stat.label}</dt>
                <dd>{stat.value}</dd>
              </div>
            ))}
          </motion.dl>
        )}
        {visual && (
          <motion.div className="kn-hero-visual" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.55, delay: 0.1 }}>
            {visual}
          </motion.div>
        )}
      </div>
    </section>
  );
}

KnowledgeHero.propTypes = {
  eyebrow: PropTypes.node,
  title: PropTypes.node.isRequired,
  subtitle: PropTypes.node,
  icon: PropTypes.node,
  visual: PropTypes.node,
  breadcrumb: PropTypes.array,
  actions: PropTypes.node,
  stats: PropTypes.arrayOf(PropTypes.shape({ label: PropTypes.string.isRequired, value: PropTypes.node.isRequired })),
};
