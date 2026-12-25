import { useState } from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, BellRing, BookOpen, CheckCircle2, Feather, PenLine } from 'lucide-react';
import { joinWaitlist } from '../../../services/waitlistService';
import { TI_SECTIONS, isLive } from '../trade-intelligence/catalog';
import TiIcon from '../trade-intelligence/shared/TiIcon';
import { BLOG_CATEGORIES, categoryById } from './blogContent';
import { CONTACT } from '../../../constants/contact';
import './Blog.css';

function useFade(delay = 0) {
  const reduce = useReducedMotion();
  if (reduce) return {};
  return { initial: { opacity: 0, y: 16 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-40px' }, transition: { duration: 0.4, delay } };
}

/** Sign-up for the first articles; stored through the waitlist (demo-requests, tagged WAITLIST). */
function Subscribe({ pageTitle, pagePath }) {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const onSubmit = async (e) => {
    e.preventDefault();
    setStatus('sending');
    setError('');
    try {
      await joinWaitlist({ email, pageTitle, pagePath });
      setStatus('done');
    } catch (err) {
      setStatus('error');
      setError(err?.message && err.code === 'INVALID_EMAIL' ? err.message : `That did not go through. Please try again, or write to ${CONTACT.email}.`);
    }
  };
  return (
    <section className="bl-sub" aria-labelledby="bl-sub-title">
      <div className="bl-container bl-sub-inner">
        <span className="bl-sub-icon" aria-hidden="true"><BellRing size={26} /></span>
        <h2 id="bl-sub-title">Hear when the first articles are out</h2>
        <p>One email when we publish. No newsletter you did not ask for.</p>
        {status === 'done' ? (
          <p className="bl-sub-done" role="status"><CheckCircle2 size={20} aria-hidden="true" /> Thanks. We will email you when the first article is live.</p>
        ) : (
          <form className="bl-sub-form" onSubmit={onSubmit} noValidate>
            <label htmlFor="bl-sub-email" className="bl-sr-only">Work email</label>
            <input id="bl-sub-email" type="email" autoComplete="email" placeholder="you@company.com" value={email}
              onChange={(e) => setEmail(e.target.value)} aria-invalid={status === 'error'} aria-describedby={status === 'error' ? 'bl-sub-error' : undefined} required />
            <button type="submit" disabled={status === 'sending'}>{status === 'sending' ? 'Sending…' : 'Notify me'}</button>
          </form>
        )}
        {status === 'error' && <p id="bl-sub-error" className="bl-sub-error" role="alert">{error}</p>}
      </div>
    </section>
  );
}
Subscribe.propTypes = { pageTitle: PropTypes.string.isRequired, pagePath: PropTypes.string.isRequired };

/** The free guides that already exist, so readers have something to read today. */
function ReadNow() {
  const guides = (TI_SECTIONS.find((s) => s.id === 'guides')?.items || []).filter(isLive);
  const fade = useFade();
  return (
    <section className="bl-section bl-section--tint" aria-labelledby="bl-read-title">
      <div className="bl-container">
        <header className="bl-head">
          <span className="bl-pill"><BookOpen size={15} aria-hidden="true" /> Read now</span>
          <h2 id="bl-read-title">Free guides you can read today</h2>
          <p>While the blog gets going, our Trade Intelligence guides explain freight step by step.</p>
        </header>
        <motion.ul className="bl-guides" {...fade}>
          {guides.map((g) => (
            <li key={g.id}>
              <Link to={g.path} className="bl-guide">
                <span className="bl-guide-icon"><TiIcon name={g.icon} size={22} /></span>
                <span className="bl-guide-body"><strong>{g.title}</strong><span>{g.desc}</span></span>
                <ArrowRight size={18} aria-hidden="true" className="bl-guide-arrow" />
              </Link>
            </li>
          ))}
        </motion.ul>
      </div>
    </section>
  );
}

function Hero({ eyebrow, title, accent, intro, image, imageAlt }) {
  const lead = accent && title.endsWith(accent) ? title.slice(0, -accent.length) : title;
  return (
    <section className="bl-hero" style={{ '--bl-hero': `url(${image})` }}>
      <div className="bl-hero-shade" aria-hidden="true" />
      <div className="bl-container bl-hero-inner">
        <nav className="bl-crumbs" aria-label="Breadcrumb">
          <Link to="/">Home</Link><span aria-hidden="true">/</span>
          {eyebrow === 'Blog' ? <span aria-current="page">Blog</span> : (<><Link to="/blog">Blog</Link><span aria-hidden="true">/</span><span aria-current="page">{eyebrow}</span></>)}
        </nav>
        <span className="bl-hero-badge"><Feather size={14} aria-hidden="true" /> First articles coming soon</span>
        <h1>{lead}{accent && lead !== title && <span className="bl-grad">{accent}</span>}</h1>
        <p>{intro}</p>
        <div className="bl-hero-actions">
          <a href="#bl-sub-title" className="bl-btn bl-btn--primary">Notify me <ArrowRight size={18} aria-hidden="true" /></a>
          <Link to="/trade-intelligence" className="bl-btn bl-btn--ghost">Read the free guides</Link>
        </div>
      </div>
      <span className="bl-sr-only">{imageAlt}</span>
    </section>
  );
}
Hero.propTypes = { eyebrow: PropTypes.string, title: PropTypes.string, accent: PropTypes.string, intro: PropTypes.string, image: PropTypes.string, imageAlt: PropTypes.string };

function OtherCategories({ exclude }) {
  const cats = BLOG_CATEGORIES.filter((c) => c.id !== exclude);
  return (
    <div className="bl-cats">
      {cats.map((c) => (
        <Link key={c.id} to={c.path} className={`bl-cat bl-c-${c.color}`}>
          <img src={c.image} alt="" loading="lazy" />
          <span className="bl-cat-shade" aria-hidden="true" />
          <span className="bl-cat-body">
            <span className="bl-cat-label">{c.label}</span>
            <strong>{c.title}</strong>
            <span>{c.topics.length} planned topics <ArrowRight size={15} aria-hidden="true" /></span>
          </span>
        </Link>
      ))}
    </div>
  );
}
OtherCategories.propTypes = { exclude: PropTypes.string };

/** /blog (no category) or /blog/<category>. */
export default function BlogPage({ category }) {
  const cat = category ? categoryById(category) : null;
  const fade = useFade();

  if (!cat) {
    return (
      <div className="bl-page bl-c-teal">
        <Hero eyebrow="Blog" title="The LogisticsHQ Blog" accent="Blog"
          intro="Writing for freight forwarders: how the industry works, how we build LogisticsHQ, and what we learn from the teams who use it."
          image="/images/trade-intelligence/container-terminal.webp" imageAlt="A container terminal" />
        <section className="bl-section" aria-labelledby="bl-cats-title">
          <div className="bl-container">
            <header className="bl-head">
              <span className="bl-pill"><PenLine size={15} aria-hidden="true" /> Three kinds of writing</span>
              <h2 id="bl-cats-title">Pick what you want to read</h2>
              <p>Each section lists what we plan to write first. Articles appear here as they are published.</p>
            </header>
            <OtherCategories exclude={null} />
          </div>
        </section>
        <ReadNow />
        <Subscribe pageTitle="Blog" pagePath="/blog" />
      </div>
    );
  }

  return (
    <div className={`bl-page bl-c-${cat.color}`}>
      <Hero eyebrow={cat.label} title={cat.title} accent={cat.accent} intro={cat.intro} image={cat.image} imageAlt={cat.imageAlt} />
      <section className="bl-section" aria-labelledby="bl-topics-title">
        <div className="bl-container">
          <header className="bl-head">
            <span className="bl-pill"><PenLine size={15} aria-hidden="true" /> On our list</span>
            <h2 id="bl-topics-title">What we plan to write first</h2>
            <p>Not published yet. Sign up below and we will tell you when they are.</p>
          </header>
          <motion.ol className="bl-topics" {...fade}>
            {cat.topics.map((t, i) => (
              <li key={t.title} className="bl-topic">
                <span className="bl-topic-num" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                <span className="bl-topic-tag">{t.tag}</span>
                <h3>{t.title}</h3>
                <p>{t.text}</p>
                <span className="bl-topic-status">Planned</span>
              </li>
            ))}
          </motion.ol>
        </div>
      </section>
      <Subscribe pageTitle={`Blog: ${cat.title}`} pagePath={cat.path} />
      <ReadNow />
      <section className="bl-section" aria-labelledby="bl-more-title">
        <div className="bl-container">
          <header className="bl-head"><h2 id="bl-more-title">More from the blog</h2></header>
          <OtherCategories exclude={cat.id} />
        </div>
      </section>
    </div>
  );
}
BlogPage.propTypes = { category: PropTypes.oneOf(['industry', 'engineering', 'design']) };
