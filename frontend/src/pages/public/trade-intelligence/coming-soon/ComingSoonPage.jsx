import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import KnowledgeBreadcrumb from '../shared/KnowledgeBreadcrumb';
import { findItemByPath, liveItems, liveCounts, sectionAnchor, TI_HUB_PATH } from '../catalog';
import { joinWaitlist, isValidEmail } from '../../../../services/waitlistService';
import { CheckCircle2 } from 'lucide-react';
import TiIcon from '../shared/TiIcon';
import './ComingSoonPage.css';

/**
 * ComingSoonPage — placeholder for pages that are not built yet.
 *
 * For Trade Intelligence pages, title, icon and section come from catalog.js
 * (matched on the URL). Props override them, which is how the Services and
 * Solutions placeholders pass their own titles.
 *
 * Props:
 *  title    – e.g. "Sea Freight Guide"
 *  icon     – emoji e.g. "🚢"
 *  category – e.g. "Guides" | "Calculators" | "Services"
 *  backTo   – link href for the "Back to" button
 */
export default function TradeIntelligenceComingSoon({ title, icon, category, backTo }) {
  const { pathname } = useLocation();
  const item = findItemByPath(pathname);
  const pageTitle = title || item?.title || 'Coming Soon';
  const pageIcon = icon || item?.icon || '🚀';
  const pageCategory = category || item?.section.title || 'Trade Intelligence';
  const isTradeIntel = Boolean(item) || !category;
  const sectionHome = { Services: '/services', Solutions: '/solutions', Integrations: '/solutions' }[pageCategory];
  const pageBackTo = backTo
    || (item ? sectionAnchor(item.section.id) : null)
    || (isTradeIntel ? TI_HUB_PATH : sectionHome || '/');

  const [email, setEmail] = useState('');
  const [status, setStatus] = useState('idle'); // idle | saving | done | error
  const [error, setError] = useState('');

  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  const handleNotify = async (e) => {
    e.preventDefault();
    if (!isValidEmail(email)) {
      setError('Please enter a valid email address.');
      setStatus('error');
      return;
    }
    setStatus('saving');
    setError('');
    try {
      await joinWaitlist({ email, pageTitle, pagePath: pathname });
      setStatus('done');
    } catch (err) {
      setError(err?.code === 'INVALID_EMAIL'
        ? err.message
        : "We couldn't save your email just now. Please try again in a moment.");
      setStatus('error');
    }
  };

  const counts = liveCounts();
  const liveGuide = liveItems().find((i) => i.popular) || liveItems()[0];

  const upcomingFeatures = [
    { emoji: '📘', label: 'Visual Guides',       desc: 'Interactive deep-dives' },
    { emoji: '🧮', label: 'Smart Calculators',   desc: 'CBM, duty, freight cost' },
    { emoji: '🗺️', label: 'Port & Airport Index',desc: 'UN/LOCODE and IATA codes' },
    { emoji: '📊', label: 'Trade Insights',       desc: 'Lane and market analysis' },
    { emoji: '🛡️', label: 'Compliance Hub',       desc: 'HS codes, dangerous goods' },
    { emoji: '🤝', label: 'Case Studies',         desc: 'How forwarders solve common problems' },
  ];

  return (
    <div className="cs-page">

      {/* ── Animated background ── */}
      <div className="cs-bg">
        <div className="cs-bg-grid"/>
        <div className="cs-bg-orb cs-bg-orb--blue"/>
        <div className="cs-bg-orb cs-bg-orb--teal"/>
        <div className="cs-bg-lines">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="cs-bg-line" style={{ '--i': i }}/>
          ))}
        </div>
      </div>

      <div className="cs-inner">

        {/* ── Breadcrumb ── */}
        <motion.div
          className="cs-breadcrumb"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y:  0  }}
          transition={{ duration: 0.5 }}
        >
          <KnowledgeBreadcrumb
            root={isTradeIntel ? undefined : { label: 'Home', to: '/' }}
            items={[
              { label: pageCategory, to: item ? sectionAnchor(item.section.id) : sectionHome },
              { label: pageTitle },
            ]}
          />
        </motion.div>

        {/* ── Hero ── */}
        <motion.div
          className="cs-hero"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y:  0  }}
          transition={{ duration: 0.6, delay: 0.1 }}
        >
          {/* Icon bubble */}
          <div className="cs-icon-ring">
            <div className="cs-icon-inner">
              <span className="cs-icon-emoji"><TiIcon name={pageIcon} size={40} /></span>
            </div>
          </div>

          <div className="cs-badge">
            <span className="cs-badge-dot"/>
            In Development
          </div>

          <h1 className="cs-title">{pageTitle}</h1>
          <p className="cs-subtitle">
            We're building this page now. Leave your email and we'll send one message
            when it goes live.
          </p>
        </motion.div>

        {/* ── Notify form ── */}
        <motion.div
          className="cs-notify"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y:  0  }}
          transition={{ duration: 0.6, delay: 0.2 }}
        >
          {status === 'done' ? (
            <div className="cs-notify-success" role="status">
              <CheckCircle2 size={20} aria-hidden="true" />
              <span>You're on the list. We'll email you when <strong>{pageTitle}</strong> goes live.</span>
            </div>
          ) : (
            <form className="cs-notify-form" onSubmit={handleNotify} noValidate>
              <label htmlFor="cs-notify-email" className="cs-sr-only">Email address</label>
              <input
                id="cs-notify-email"
                type="email"
                className="cs-notify-input"
                placeholder="your@email.com"
                value={email}
                onChange={e => { setEmail(e.target.value); if (status === 'error') setStatus('idle'); }}
                aria-invalid={status === 'error'}
                aria-describedby={status === 'error' ? 'cs-notify-error' : undefined}
                required
              />
              <button type="submit" className="cs-notify-btn" disabled={status === 'saving'}>
                {status === 'saving' ? 'Saving…' : 'Notify Me →'}
              </button>
            </form>
          )}
          {status === 'error' && <p id="cs-notify-error" className="cs-notify-error" role="alert">{error}</p>}
          <p className="cs-notify-hint">No spam. Only a one-time launch email.</p>
        </motion.div>

        {/* ── What's in the Trade Intelligence hub ── */}
        <motion.div
          className="cs-features"
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y:  0  }}
          transition={{ duration: 0.6, delay: 0.3 }}
        >
          <p className="cs-features-label">What's in the Trade Intelligence hub</p>
          <div className="cs-features-grid">
            {upcomingFeatures.map((f, i) => (
              <motion.div
                key={f.label}
                className="cs-feature-card"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y:  0  }}
                transition={{ duration: 0.4, delay: 0.35 + i * 0.06 }}
              >
                <span className="cs-fc-emoji"><TiIcon name={f.emoji} size={24} /></span>
                <div>
                  <div className="cs-fc-label">{f.label}</div>
                  <div className="cs-fc-desc">{f.desc}</div>
                </div>
              </motion.div>
            ))}
          </div>
        </motion.div>

        {/* ── Stats bar ── */}
        <motion.div
          className="cs-stats"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.5 }}
        >
          {[
            { value: String(counts.guides), label: 'Guides live' },
            { value: String(counts.calculators || 'Soon'), label: 'Calculators' },
            { value: String(counts.references || 'Soon'), label: 'References' },
            { value: String(counts.insights || 'Soon'), label: 'Insights' },
          ].map(s => (
            <div key={s.label} className="cs-stat">
              <div className="cs-stat-val">{s.value}</div>
              <div className="cs-stat-label">{s.label}</div>
            </div>
          ))}
        </motion.div>

        {/* ── Actions ── */}
        <motion.div
          className="cs-actions"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y:  0  }}
          transition={{ duration: 0.5, delay: 0.55 }}
        >
          <Link to={pageBackTo} className="cs-btn-secondary">
            ← Back to {sectionHome || isTradeIntel ? pageCategory : 'home'}
          </Link>
          {liveGuide && (
            <Link to={liveGuide.path} className="cs-btn-primary">
              ⭐ Read our live guide: {liveGuide.title} →
            </Link>
          )}
        </motion.div>

      </div>
    </div>
  );
}
