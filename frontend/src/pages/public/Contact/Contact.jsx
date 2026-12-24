import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight, BookOpen, CalendarCheck, CheckCircle2, Compass, LayoutGrid, Mail, MapPin, MessageSquare, Phone, Send, Users,
} from 'lucide-react';
import api from '../../../services/api';
import './Contact.css';

const TOPICS = [
  { id: 'demo', label: 'Book a demo', icon: CalendarCheck },
  { id: 'pricing', label: 'Plans & pricing', icon: LayoutGrid },
  { id: 'carriers', label: 'Carrier connections', icon: Compass },
  { id: 'other', label: 'Something else', icon: MessageSquare },
];

const TEAM_SIZES = ['Just me', '2–10 people', '11–50 people', '51–200 people', 'More than 200'];

const NEXT_STEPS = [
  { title: 'We read it', text: 'A real person on the LogisticsHQ team reads every message.' },
  { title: 'We reply by email', text: 'Usually within one business day, with answers or a time to talk.' },
  { title: 'We show you around', text: 'If it helps, a walkthrough with your own lanes and carriers.' },
];

const FAQS = [
  { q: 'Who is LogisticsHQ for?', a: 'Freight forwarders: the teams that quote, book, track and bill shipments for their customers. It is software you use; we do not move cargo ourselves.' },
  { q: 'Which carriers are connected?', a: 'MSC, Maersk, ONE and Hapag-Lloyd today, for the parts each one supports. Other carriers work by hand in the same screens.' },
  { q: 'Can we try it with our own data?', a: 'Yes. We are onboarding our first forwarders and set each one up with their own team, mailbox and carrier accounts.' },
  { q: 'Is our data kept separate?', a: 'Each company\'s records are kept apart, and every request is checked against the person\'s role.' },
];

const EMPTY = { name: '', email: '', phone: '', company: '', size: TEAM_SIZES[1], topic: 'demo', message: '' };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const fadeUp = { initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, amount: 0.2 } };

export default function Contact() {
  const [form, setForm] = useState(EMPTY);
  const [status, setStatus] = useState('idle'); // idle | sending | sent | error
  const [error, setError] = useState('');

  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!EMAIL_RE.test(form.email.trim())) {
      setError('Please enter a valid work email.');
      return;
    }
    setError('');
    setStatus('sending');
    const topic = TOPICS.find((t) => t.id === form.topic)?.label || 'Contact';
    try {
      await api.post('/api/v1/demo-requests', {
        full_name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        company_name: form.company.trim(),
        phone: form.phone.trim() || undefined,
        company_size: form.size,
        message: `${topic}: ${form.message.trim()}`,
        services: `CONTACT: ${topic}`,
        source: 'WEBSITE_CONTACT_PAGE',
      });
      setStatus('sent');
    } catch {
      setStatus('error');
      setError('Your message could not be sent. Please try again, or email us at hello@logisticshq.in.');
    }
  };

  const reset = () => { setForm(EMPTY); setStatus('idle'); setError(''); };

  return (
    <div className="ct-page">
      {/* ═══ HERO ═══ */}
      <section className="ct-hero">
        <motion.div className="ct-hero-inner" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          <span className="ct-badge"><Users size={15} aria-hidden="true" /> Talk to the team</span>
          <h1>Let&apos;s talk about <span>your forwarding desk</span></h1>
          <p>
            Questions about LogisticsHQ, a demo with your own lanes, or help connecting your carriers:
            send us a message and a real person will reply.
          </p>
          <div className="ct-hero-chips">
            <span><CheckCircle2 size={16} aria-hidden="true" /> Reply within one business day</span>
            <span><CheckCircle2 size={16} aria-hidden="true" /> No sales script</span>
            <span><CheckCircle2 size={16} aria-hidden="true" /> Set up with you</span>
          </div>
        </motion.div>
      </section>

      {/* ═══ FORM + DETAILS ═══ */}
      <section className="ct-main">
        <div className="ct-grid">
          <motion.aside className="ct-side" {...fadeUp} transition={{ duration: 0.5 }}>
            <h2>Reach us directly</h2>
            <div className="ct-cards">
              <a className="ct-card" href="mailto:hello@logisticshq.in">
                <span className="ct-card-icon"><Mail size={20} aria-hidden="true" /></span>
                <span>
                  <strong>Email</strong>
                  <em>hello@logisticshq.in</em>
                </span>
              </a>
              <a className="ct-card" href="tel:+912269938810">
                <span className="ct-card-icon"><Phone size={20} aria-hidden="true" /></span>
                <span>
                  <strong>Phone</strong>
                  <em>+91 22 6993 8810</em>
                </span>
              </a>
              <a className="ct-card" href="https://www.google.com/maps/search/?api=1&query=MIDC+Andheri+East+Mumbai+400093" target="_blank" rel="noopener noreferrer">
                <span className="ct-card-icon"><MapPin size={20} aria-hidden="true" /></span>
                <span>
                  <strong>Office</strong>
                  <em>MIDC Andheri East, Mumbai 400093, India</em>
                </span>
              </a>
            </div>

            <div className="ct-next">
              <h3>What happens next</h3>
              <ol>
                {NEXT_STEPS.map((s, i) => (
                  <li key={s.title}>
                    <span className="ct-next-num">{i + 1}</span>
                    <span>
                      <strong>{s.title}</strong>
                      <em>{s.text}</em>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </motion.aside>

          <motion.div className="ct-form-card" {...fadeUp} transition={{ duration: 0.5, delay: 0.1 }}>
            {status !== 'sent' ? (
              <form onSubmit={handleSubmit} noValidate={false}>
                <h2>Send us a message</h2>
                <p className="ct-form-sub">Tell us a little about your company and what you need.</p>

                <fieldset className="ct-topics">
                  <legend>What is it about?</legend>
                  <div>
                    {TOPICS.map(({ id, label, icon: Icon }) => (
                      <button
                        key={id} type="button" aria-pressed={form.topic === id}
                        className={`ct-topic${form.topic === id ? ' is-on' : ''}`}
                        onClick={() => setForm({ ...form, topic: id })}
                      >
                        <Icon size={17} aria-hidden="true" /> {label}
                      </button>
                    ))}
                  </div>
                </fieldset>

                <div className="ct-row">
                  <label>
                    <span>Full name</span>
                    <input name="name" value={form.name} onChange={set} required autoComplete="name" placeholder="Your name" />
                  </label>
                  <label>
                    <span>Work email</span>
                    <input name="email" type="email" value={form.email} onChange={set} required autoComplete="email" placeholder="you@company.com" />
                  </label>
                </div>
                <div className="ct-row">
                  <label>
                    <span>Company</span>
                    <input name="company" value={form.company} onChange={set} required autoComplete="organization" placeholder="Your forwarding company" />
                  </label>
                  <label>
                    <span>Phone <small>(optional)</small></span>
                    <input name="phone" type="tel" value={form.phone} onChange={set} autoComplete="tel" placeholder="+91" />
                  </label>
                </div>
                <label>
                  <span>Team size</span>
                  <select name="size" value={form.size} onChange={set}>
                    {TEAM_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
                <label>
                  <span>Message</span>
                  <textarea
                    name="message" value={form.message} onChange={set} required rows={4}
                    placeholder="Your main lanes, which carriers you use, and what you would like to see."
                  />
                </label>

                {error && <p className="ct-error" role="alert">{error}</p>}

                <button type="submit" className="ct-submit" disabled={status === 'sending'}>
                  {status === 'sending' ? 'Sending…' : <>Send message <Send size={17} aria-hidden="true" /></>}
                </button>
                <p className="ct-privacy">We use your details only to reply to you.</p>
              </form>
            ) : (
              <div className="ct-sent" role="status">
                <span className="ct-sent-icon"><CheckCircle2 size={34} aria-hidden="true" /></span>
                <h2>Thanks, {form.name.split(' ')[0] || 'there'}. We have your message.</h2>
                <p>We will reply to <strong>{form.email}</strong>, usually within one business day.</p>
                <div className="ct-sent-links">
                  <Link to="/services">Explore the platform <ArrowRight size={16} aria-hidden="true" /></Link>
                  <Link to="/trade-intelligence">Free trade tools <ArrowRight size={16} aria-hidden="true" /></Link>
                </div>
                <button type="button" className="ct-again" onClick={reset}>Send another message</button>
              </div>
            )}
          </motion.div>
        </div>
      </section>

      {/* ═══ FAQ ═══ */}
      <section className="ct-faq-section">
        <div className="ct-faq-inner">
          <header>
            <span className="ct-badge ct-badge--soft"><BookOpen size={15} aria-hidden="true" /> Before you write</span>
            <h2>Quick answers</h2>
          </header>
          <div className="ct-faqs">
            {FAQS.map((f) => (
              <details key={f.q} className="ct-faq">
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ EXPLORE ═══ */}
      <section className="ct-explore">
        <div className="ct-explore-inner">
          {[
            { to: '/services', title: 'The platform', text: 'Sales, quotes, bookings, shipments and billing in one place.', img: '/images/product/scenes/hub-services.webp' },
            { to: '/solutions', title: 'For your team', text: 'What LogisticsHQ does for sales, pricing, operations and finance.', img: '/images/product/scenes/team-control.webp' },
            { to: '/trade-intelligence', title: 'Free trade tools', text: 'Calculators, guides and reference data for every shipment.', img: '/images/trade-intelligence/world-trade-map.webp' },
          ].map((c) => (
            <Link key={c.to} to={c.to} className="ct-explore-card" style={{ '--ct-img': `url(${c.img})` }}>
              <strong>{c.title}</strong>
              <span>{c.text}</span>
              <em>Explore <ArrowRight size={16} aria-hidden="true" /></em>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
