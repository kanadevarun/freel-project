import { useState } from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Anchor, ArrowRight, CalendarCheck, CheckCircle2, ChevronDown, FileText, Inbox, Lock, Mail, MessageSquare,
  Phone, Plane, Receipt, Ship, ShieldCheck, Sparkles, Users, Zap,
} from 'lucide-react';
import api from '../../../services/api';
import { CONTACT } from '../../../constants/contact';
import './RequestDemoPage.css';

// What a forwarder can ask to see. Labels are stored in the request, so keep them stable.
const MODULES = [
  { label: 'Shared inbox & sales CRM', icon: Inbox },
  { label: 'RFQs & quotes with margin', icon: Zap },
  { label: 'Carrier bookings & schedules', icon: Anchor },
  { label: 'Shipment & container tracking', icon: Ship },
  { label: 'Documents on every shipment', icon: FileText },
  { label: 'Invoices & payments', icon: Receipt },
  { label: 'Team roles & approvals', icon: Users },
  { label: 'Air jobs & road legs', icon: Plane },
];

const ROLES = ['Owner / director', 'Sales', 'Pricing desk', 'Operations', 'Finance', 'Something else'];
const VOLUMES = ['Under 50', '50 to 250', '250 to 1,000', 'Over 1,000'];

const AGENDA = [
  { title: 'An enquiry becomes an RFQ', text: 'A customer email turns into an RFQ with route, cargo and dates filled in.', img: '/images/product/rfqs.webp' },
  { title: 'A quote with your margin', text: 'Buy and sell on every charge, approval before it goes out.', img: '/images/product/quotations.webp' },
  { title: 'Booked with the carrier', text: 'Bookings to MSC and Maersk, and sailing search, from the job.', img: '/images/product/bookings.webp' },
  { title: 'Tracked to delivery', text: 'Milestones from MSC, Maersk, ONE and Hapag-Lloyd; late jobs flagged.', img: '/images/product/shipment-detail.webp' },
  { title: 'Invoiced and paid', text: 'Invoices from the shipment, part payments and overdue balances.', img: '/images/product/invoices.webp' },
];

const PROMISES = [
  { icon: ShieldCheck, title: 'Your data kept apart', text: 'Every company in LogisticsHQ sees only its own customers, rates and shipments.' },
  { icon: Users, title: 'Set up with you', text: 'We help connect your carriers and inbox, and bring in your customers.' },
  { icon: Lock, title: 'Your customers stay yours', text: 'We build software for forwarders. We never sell freight or contact your shippers.' },
];

const FAQS = [
  { q: 'Who is the demo for?', a: 'Freight forwarders and their sales, pricing, operations and finance teams. Bring whoever does the work today.' },
  { q: 'Which carriers are connected?', a: 'MSC, Maersk, ONE and Hapag-Lloyd. Bookings work with MSC and Maersk; tracking works with all four.' },
  { q: 'Can we use our own data?', a: 'Yes. Tell us your main lanes in the notes and we will show LogisticsHQ with shipments like yours.' },
  { q: 'Is LogisticsHQ ready to use?', a: 'We are onboarding our first forwarders now. Early teams are set up with us directly.' },
];

const EMPTY = { fullName: '', email: '', companyName: '', phone: '', role: ROLES[0], volume: VOLUMES[1], message: '' };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function useFade(delay = 0) {
  const reduce = useReducedMotion();
  return reduce ? {} : { initial: { opacity: 0, y: 18 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-40px' }, transition: { duration: 0.45, delay } };
}

function Field({ id, label, optional, children }) {
  return (
    <div className="rd-field">
      <label htmlFor={id}>{label}{optional && <span className="rd-opt"> (optional)</span>}</label>
      {children}
    </div>
  );
}
Field.propTypes = { id: PropTypes.string.isRequired, label: PropTypes.string.isRequired, optional: PropTypes.bool, children: PropTypes.node };

function Success({ lead }) {
  return (
    <div className="rd-success" role="status">
      <span className="rd-success-icon"><CheckCircle2 size={34} aria-hidden="true" /></span>
      <h2>Request received</h2>
      <p>Thanks, {lead.full_name.split(' ')[0]}. Someone from the LogisticsHQ team will read it and reply to <strong>{lead.email}</strong> to set up a time.</p>
      <ol className="rd-next">
        <li><span>1</span><div><strong>We read it</strong>A real person reads every request.</div></li>
        <li><span>2</span><div><strong>We reply by email</strong>Usually within one business day, with times to talk.</div></li>
        <li><span>3</span><div><strong>We show you around</strong>{lead.services ? `Starting with ${lead.services.split(', ').slice(0, 2).join(' and ')}.` : 'With your kind of shipments.'}</div></li>
      </ol>
      <div className="rd-success-links">
        <Link to="/services" className="rd-btn rd-btn--ghost-dark">Explore the product <ArrowRight size={16} aria-hidden="true" /></Link>
        <Link to="/trade-intelligence" className="rd-btn rd-btn--ghost-dark">Free trade tools</Link>
      </div>
    </div>
  );
}
Success.propTypes = { lead: PropTypes.shape({ full_name: PropTypes.string, email: PropTypes.string, services: PropTypes.string }).isRequired };

export default function RequestDemoPage() {
  const [form, setForm] = useState(EMPTY);
  const [modules, setModules] = useState([MODULES[1].label, MODULES[2].label, MODULES[3].label]);
  const [loading, setLoading] = useState(false);
  const [lead, setLead] = useState(null);
  const [error, setError] = useState('');
  const [openFaq, setOpenFaq] = useState(0);
  const fade = useFade();

  const onChange = (e) => {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
    if (error) setError('');
  };
  const toggle = (label) => setModules((m) => (m.includes(label) ? m.filter((x) => x !== label) : [...m, label]));

  const onSubmit = async (e) => {
    e.preventDefault();
    if (!form.fullName.trim() || !form.email.trim() || !form.companyName.trim()) {
      setError('Please fill in your name, work email and company.');
      return;
    }
    if (!EMAIL_RE.test(form.email.trim())) {
      setError('Please enter a valid work email.');
      return;
    }
    setLoading(true);
    setError('');
    const payload = {
      full_name: form.fullName.trim(),
      email: form.email.trim(),
      company_name: form.companyName.trim(),
      phone: form.phone.trim() || undefined,
      company_size: form.role,
      shipment_volume: `${form.volume} shipments / month`,
      message: [form.message.trim() ? `Notes: ${form.message.trim()}` : null, `Role: ${form.role}`].filter(Boolean).join(' | '),
      services: modules.join(', '),
      source: 'WEBSITE_FF_DEMO_PAGE',
    };
    try {
      try {
        await api.post('/api/v1/sportal/demo-requests', payload);
      } catch {
        await api.post('/api/v1/demo-requests', payload);
      }
      setLead(payload);
      document.getElementById('rd-form-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch {
      setError(`Your request could not be sent. Please try again, or email us at ${CONTACT.email}.`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rd-page">
      {/* Hero: pitch on the left, form on the right, both in the first screen */}
      <section className="rd-hero">
        <div className="rd-hero-bg" aria-hidden="true" />
        <div className="rd-wrap rd-hero-grid">
          <motion.div className="rd-pitch" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <span className="rd-badge"><Sparkles size={14} aria-hidden="true" /> Early access for freight forwarders</span>
            <h1>See LogisticsHQ run <span className="rd-grad">your forwarding desk</span></h1>
            <p className="rd-lede">A walkthrough with your own lanes: from the customer&apos;s email to the quote, the carrier booking, the tracking and the invoice.</p>
            <ul className="rd-checks">
              <li><CheckCircle2 size={20} aria-hidden="true" /> Shown by the people who build it</li>
              <li><CheckCircle2 size={20} aria-hidden="true" /> Your carriers: MSC, Maersk, ONE, Hapag-Lloyd</li>
              <li><CheckCircle2 size={20} aria-hidden="true" /> Reply within one business day</li>
            </ul>
            <div className="rd-hero-shot">
              <img src="/images/product/quotations.webp" alt="The LogisticsHQ quotations screen" />
              <span className="rd-chip rd-chip--a"><Zap size={14} aria-hidden="true" /> Margin on every charge</span>
              <span className="rd-chip rd-chip--b"><Anchor size={14} aria-hidden="true" /> Booked with the carrier</span>
            </div>
          </motion.div>

          <motion.div id="rd-form-card" className="rd-card" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, delay: 0.1 }}>
            {lead ? <Success lead={lead} /> : (
              <form onSubmit={onSubmit} noValidate aria-describedby={error ? 'rd-error' : undefined}>
                <div className="rd-card-head">
                  <span className="rd-card-icon"><CalendarCheck size={22} aria-hidden="true" /></span>
                  <div>
                    <h2>Book your demo</h2>
                    <p>Takes a minute. No payment details.</p>
                  </div>
                </div>

                <div className="rd-row">
                  <Field id="fullName" label="Full name">
                    <input id="fullName" name="fullName" autoComplete="name" placeholder="Your name" value={form.fullName} onChange={onChange} required />
                  </Field>
                  <Field id="email" label="Work email">
                    <input id="email" name="email" type="email" autoComplete="email" placeholder="you@company.com" value={form.email} onChange={onChange} required />
                  </Field>
                </div>
                <div className="rd-row">
                  <Field id="companyName" label="Company">
                    <input id="companyName" name="companyName" autoComplete="organization" placeholder="Your forwarding company" value={form.companyName} onChange={onChange} required />
                  </Field>
                  <Field id="phone" label="Phone" optional>
                    <input id="phone" name="phone" type="tel" autoComplete="tel" placeholder="+91" value={form.phone} onChange={onChange} />
                  </Field>
                </div>
                <div className="rd-row">
                  <Field id="role" label="Your role">
                    <select id="role" name="role" value={form.role} onChange={onChange}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select>
                  </Field>
                  <Field id="volume" label="Shipments a month">
                    <select id="volume" name="volume" value={form.volume} onChange={onChange}>{VOLUMES.map((v) => <option key={v}>{v}</option>)}</select>
                  </Field>
                </div>

                <fieldset className="rd-mods">
                  <legend>What do you want to see?</legend>
                  <div className="rd-mod-grid">
                    {MODULES.map(({ label, icon: Icon }) => {
                      const on = modules.includes(label);
                      return (
                        <button key={label} type="button" className={`rd-mod${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => toggle(label)}>
                          <Icon size={17} aria-hidden="true" /> <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <Field id="message" label="Your main lanes or questions" optional>
                  <textarea id="message" name="message" rows={3} placeholder="e.g. Nhava Sheva to Rotterdam FCL, mostly MSC; we quote from email today" value={form.message} onChange={onChange} />
                </Field>

                {error && <p id="rd-error" className="rd-error" role="alert">{error}</p>}

                <button type="submit" className="rd-submit" disabled={loading}>
                  {loading ? 'Sending…' : <>Book my demo <ArrowRight size={18} aria-hidden="true" /></>}
                </button>
                <p className="rd-fine"><Lock size={13} aria-hidden="true" /> Used only to arrange your demo.</p>
              </form>
            )}
          </motion.div>
        </div>
      </section>

      {/* Agenda: what the walkthrough covers, with real screens */}
      <section className="rd-section">
        <div className="rd-wrap">
          <header className="rd-head">
            <span className="rd-pill">In the demo</span>
            <h2>One job, start to finish</h2>
            <p>We follow a shipment like yours through LogisticsHQ, the way your team would.</p>
          </header>
          <motion.ol className="rd-agenda" {...fade}>
            {AGENDA.map((a, i) => (
              <li key={a.title} className="rd-step">
                <div className="rd-step-shot"><img src={a.img} alt="" loading="lazy" /></div>
                <div className="rd-step-body">
                  <span className="rd-step-n">{String(i + 1).padStart(2, '0')}</span>
                  <h3>{a.title}</h3>
                  <p>{a.text}</p>
                </div>
              </li>
            ))}
          </motion.ol>
        </div>
      </section>

      {/* Promises */}
      <section className="rd-band">
        <div className="rd-wrap rd-promises">
          {PROMISES.map(({ icon: Icon, title, text }) => (
            <motion.div key={title} className="rd-promise" {...fade}>
              <span><Icon size={22} aria-hidden="true" /></span>
              <h3>{title}</h3>
              <p>{text}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* FAQ + direct contact */}
      <section className="rd-section">
        <div className="rd-wrap rd-faq-grid">
          <div>
            <header className="rd-head rd-head--left">
              <span className="rd-pill">Questions</span>
              <h2>Before you book</h2>
            </header>
            <div className="rd-faqs">
              {FAQS.map((f, i) => {
                const open = openFaq === i;
                return (
                  <div key={f.q} className={`rd-faq${open ? ' is-open' : ''}`}>
                    <button type="button" aria-expanded={open} aria-controls={`rd-faq-${i}`} onClick={() => setOpenFaq(open ? -1 : i)}>
                      {f.q} <ChevronDown size={18} aria-hidden="true" />
                    </button>
                    <div id={`rd-faq-${i}`} hidden={!open}><p>{f.a}</p></div>
                  </div>
                );
              })}
            </div>
          </div>
          <aside className="rd-direct">
            <h3>Prefer to talk first?</h3>
            <p>Write or call us directly.</p>
            <a href={`mailto:${CONTACT.email}`}><Mail size={18} aria-hidden="true" /> {CONTACT.email}</a>
            <a href={CONTACT.phoneHref}><Phone size={18} aria-hidden="true" /> {CONTACT.phone}</a>
            <Link to="/contact"><MessageSquare size={18} aria-hidden="true" /> Contact page</Link>
          </aside>
        </div>
      </section>
    </div>
  );
}
