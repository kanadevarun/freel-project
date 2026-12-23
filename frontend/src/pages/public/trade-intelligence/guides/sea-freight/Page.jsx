import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, Boxes, Box, Calculator, Clock, Container, FileCheck2, FileText, Globe,
  Anchor, MapPin, Package, PackageCheck, Ruler, Scale, Ship, ShieldAlert, Timer, Truck, Warehouse,
  ClipboardCheck, Receipt, Layers, CalendarClock, Users, BookOpen,
} from 'lucide-react';
import {
  FaqList, GuideFinale, GuideHero, GuideSection, IconCards, JourneyStepper, Reveal, Toggle,
} from '../shared/GuideKit';
import { CONTAINERS, revenueTons, suggestContainer, fmt } from '../../calculators/shared/calc';
import {
  BL_TYPES, CONTAINER_TYPES, FCL_LCL, QUOTE_GROUPS, SEA_FAQS, SEA_MISTAKES, SEA_STAGES,
} from './data';
import '../shared/guide-kit.css';
import './sea.css';

const STAGE_ICONS = {
  booking: CalendarClock, stuffing: Package, haulage: Truck, 'export-customs': ClipboardCheck,
  loading: Container, voyage: Ship, arrival: Anchor, delivery: Warehouse,
};
const MISTAKE_ICONS = [Scale, Timer, Boxes, FileText, ShieldAlert, Clock];
const LCL_LIMIT = 13;
const GREY_LIMIT = 16;

function HeroCard() {
  return (
    <div className="gk-xcard">
      <div className="gk-xcard-kicker">Real shipment example <em>Example</em></div>
      <div className="gk-route">
        <div className="gk-route-end"><strong>🇮🇳 Nhava Sheva</strong><span>INNSA · Mumbai</span></div>
        <div className="gk-route-line"><Ship size={22} /></div>
        <div className="gk-route-end"><strong>Rotterdam 🇳🇱</strong><span>NLRTM · Netherlands</span></div>
      </div>
      <div className="gk-xgrid">
        <div className="gk-xcell"><Package size={20} /><div><span>Cargo</span><strong>Cotton apparel</strong></div></div>
        <div className="gk-xcell"><Container size={20} /><div><span>Load</span><strong>1 × 40′ HC (FCL)</strong></div></div>
        <div className="gk-xcell"><FileCheck2 size={20} /><div><span>Incoterm</span><strong>FOB Nhava Sheva</strong></div></div>
        <div className="gk-xcell"><Clock size={20} /><div><span>Port to port</span><strong>22–28 days</strong></div></div>
      </div>
      <div className="sf-mini-journey" aria-hidden="true">
        {['Factory', 'Port', 'At sea', 'Rotterdam', 'Buyer'].map((s, i) => (
          <span key={s} className={i < 2 ? 'is-done' : i === 2 ? 'is-now' : ''}><i />{s}</span>
        ))}
      </div>
      <div className="gk-xstatus"><span className="gk-pulse" /> On the water · transhipping at Colombo</div>
    </div>
  );
}

function FclLclChooser() {
  const [cbm, setCbm] = useState(9);
  const [kg, setKg] = useState(2500);
  const rt = revenueTons(cbm, kg).wm;
  const box = suggestContainer(cbm, kg);
  const largest = CONTAINERS[CONTAINERS.length - 1];
  const boxesNeeded = Math.max(Math.ceil(cbm / largest.loadableCbm), Math.ceil(kg / largest.payloadKg));

  const verdict = useMemo(() => {
    if (cbm < LCL_LIMIT && kg < 13000) {
      return { mode: 'LCL', tone: 'teal', title: 'LCL is likely cheaper', text: `You would pay for about ${fmt(rt, 1)} revenue tons, sharing a container with other shippers.` };
    }
    if (cbm < GREY_LIMIT && kg < 18000) {
      return { mode: 'Compare', tone: 'amber', title: 'Grey zone: compare both quotes', text: `At ${fmt(cbm, 1)} CBM a 20′ container often costs about the same as LCL, and is faster and safer. Ask for both.` };
    }
    if (box) {
      return { mode: 'FCL', tone: 'blue', title: `Book a ${box.name} (FCL)`, text: `About ${Math.round((cbm / box.loadableCbm) * 100)}% of its practical volume and ${Math.round((kg / box.payloadKg) * 100)}% of its payload.` };
    }
    return { mode: 'FCL', tone: 'violet', title: `You need about ${boxesNeeded} containers`, text: 'Split the load across containers, or check whether heavy cargo needs 20′ boxes to stay within weight limits.' };
  }, [cbm, kg, rt, box, boxesNeeded]);

  return (
    <Reveal className="sf-chooser">
      <div className="sf-chooser-inputs">
        <h3>Which suits your cargo?</h3>
        <p>Move the slider to your shipment size.</p>
        <label className="sf-field">
          <span>Volume <strong>{fmt(cbm, 1)} CBM</strong></span>
          <input type="range" min="1" max="80" step="0.5" value={cbm} onChange={(e) => setCbm(Number(e.target.value))} aria-label="Volume in cubic metres" />
          <span className="sf-scale"><em>1</em><em>LCL</em><em>|13</em><em>FCL</em><em>80</em></span>
        </label>
        <label className="sf-field">
          <span>Gross weight</span>
          <div className="sf-number"><input type="number" min="0" step="100" value={kg} onChange={(e) => setKg(Math.max(0, Number(e.target.value)))} aria-label="Gross weight in kilograms" /><em>kg</em></div>
        </label>
        <Link to="/tools/cbm-calculator" className="sf-inline-link"><Calculator size={16} /> Don’t know your CBM? Use the CBM calculator</Link>
      </div>
      <div className={`sf-verdict tone-${verdict.tone}`}>
        <span className="sf-verdict-mode">{verdict.mode}</span>
        <h4>{verdict.title}</h4>
        <p>{verdict.text}</p>
        <div className="sf-fills">
          {CONTAINERS.map((c) => {
            const pct = Math.min(100, (cbm / c.loadableCbm) * 100);
            const over = cbm > c.loadableCbm || kg > c.payloadKg;
            return (
              <div key={c.id} className={`sf-fill${over ? ' is-over' : ''}${box?.id === c.id ? ' is-pick' : ''}`}>
                <div className="sf-fill-top"><strong>{c.name}</strong><span>{over ? 'Won’t fit' : `${Math.round(pct)}% full`}</span></div>
                <div className="sf-fill-bar"><span style={{ width: `${pct}%` }} /></div>
              </div>
            );
          })}
        </div>
        <span className="sf-verdict-note">Rule of thumb only: rates vary by lane and season.</span>
      </div>
    </Reveal>
  );
}

function QuoteAnatomy() {
  const [mode, setMode] = useState('fcl');
  return (
    <>
      <div className="gk-toggle-row">
        <Toggle label="Shipment type" value={mode} onChange={setMode} options={[{ value: 'fcl', label: 'FCL quote', icon: <Container size={16} /> }, { value: 'lcl', label: 'LCL quote', icon: <Boxes size={16} /> }]} />
      </div>
      <div className="sf-quote">
        {QUOTE_GROUPS.map((g, gi) => (
          <Reveal key={g.title} className={`sf-quote-col tone-${g.tone}`} delay={gi * 0.08}>
            <header><span>{String(gi + 1).padStart(2, '0')}</span><div><h3>{g.title}</h3><em>{g.place}</em></div></header>
            <ul>
              {g.items.map((it) => {
                const off = it.mode !== 'both' && it.mode !== mode;
                return (
                  <li key={it.name} className={off ? 'is-off' : it.mode !== 'both' ? 'is-only' : ''}>
                    <strong>{it.name}{it.mode !== 'both' && !off && <b>{mode.toUpperCase()} only</b>}</strong>
                    <span>{it.note}</span>
                  </li>
                );
              })}
            </ul>
          </Reveal>
        ))}
      </div>
    </>
  );
}

function FreeDaysTimeline() {
  return (
    <Reveal className="sf-dd">
      <div className="sf-dd-head">
        <h3>Detention &amp; demurrage, on one timeline</h3>
        <p>Two clocks start once the ship arrives. Each has its own free days; after that, charges run per container per day.</p>
      </div>
      <div className="sf-dd-track">
        <div className="sf-dd-seg sf-dd-seg--dem">
          <span className="sf-dd-label">Demurrage clock</span>
          <strong>Full box waiting at the terminal</strong>
          <em>Free days, then a daily charge</em>
        </div>
        <div className="sf-dd-seg sf-dd-seg--det">
          <span className="sf-dd-label">Detention clock</span>
          <strong>Box at your warehouse, until the empty is back</strong>
          <em>Free days, then a daily charge</em>
        </div>
        <div className="sf-dd-points">
          <span><Ship size={16} /> Discharged</span>
          <span><Truck size={16} /> Gate out</span>
          <span><PackageCheck size={16} /> Empty returned</span>
        </div>
      </div>
      <div className="sf-dd-tips">
        <div><strong>File early</strong>Submit import documents before arrival so clearance starts on day one.</div>
        <div><strong>Negotiate</strong>Ask for extra free days in the quote if you know unloading is slow.</div>
        <div><strong>Return fast</strong>Unload and send the empty back the same day whenever you can.</div>
      </div>
    </Reveal>
  );
}

export default function SeaFreightPage() {
  const stages = SEA_STAGES.map((s) => ({ ...s, icon: STAGE_ICONS[s.key] }));
  const mistakes = SEA_MISTAKES.map((m, i) => ({ ...m, icon: MISTAKE_ICONS[i] }));

  return (
    <div className="gk-page sf-page">
      <GuideHero
        eyebrow={<>🚢 Sea Freight Guide</>}
        title={<>Ship Containers <br />Across Oceans <span className="gk-grad">Without</span><br /><span className="gk-grad">Costly Surprises</span></>}
        lead="How containers really move from an Indian factory to a buyer overseas: booking, FCL or LCL, every charge on the quote, the documents and the free days that decide your final cost."
        image="/images/guides/sea-hero.webp"
        primary={{ label: 'Start learning', href: '#journey' }}
        secondary={{ label: 'Plan a container load', to: '/tools/container-load', icon: <Container size={18} /> }}
        stats={[
          { icon: Globe, value: '≈80%', label: 'of world trade by volume' },
          { icon: Box, value: '20′ · 40′', label: 'standard containers' },
          { icon: Clock, value: '4–40 days', label: 'from Nhava Sheva' },
          { icon: Layers, value: 'FCL · LCL', label: 'two ways to ship' },
        ]}
        card={<HeroCard />}
      />

      <GuideSection id="journey" eyebrow="Port to port, door to door" icon={MapPin} title="How Sea Freight Actually Works" subtitle="Eight stages from booking to the empty container’s return. Click any stage to see who does what, the documents and what can go wrong.">
        <JourneyStepper stages={stages} />
      </GuideSection>

      <GuideSection id="fcl-lcl" tone="tint" eyebrow="Choosing a service" icon={Boxes} title={<>FCL or LCL: <span className="gk-grad">rent the box or share it?</span></>} subtitle="Full container load (FCL) gives you a whole container. Less than container load (LCL) puts your cartons in a shared box with other shippers.">
        <div className="sf-compare">
          <Reveal className="sf-compare-card sf-compare-card--fcl">
            <div className="sf-compare-head"><Container size={26} /><div><span>FCL</span><h3>Full container load</h3></div></div>
            <ul>{FCL_LCL.map((r) => <li key={r.label}><em>{r.label}</em>{r.fcl}</li>)}</ul>
          </Reveal>
          <div className="sf-vs" aria-hidden="true">vs</div>
          <Reveal className="sf-compare-card sf-compare-card--lcl" delay={0.08}>
            <div className="sf-compare-head"><Boxes size={26} /><div><span>LCL</span><h3>Less than container load</h3></div></div>
            <ul>{FCL_LCL.map((r) => <li key={r.label}><em>{r.label}</em>{r.lcl}</li>)}</ul>
          </Reveal>
        </div>
        <FclLclChooser />
      </GuideSection>

      <GuideSection eyebrow="The boxes" icon={Container} title="Containers you will book most" subtitle="Internal sizes, door openings and payloads differ by carrier. Our reference has the full specifications.">
        <div className="sf-boxes">
          {CONTAINER_TYPES.map((c, i) => (
            <Reveal key={c.code} className={`sf-box tone-${c.tone || 'teal'}`} delay={(i % 3) * 0.06}>
              <div className={`sf-box-art${c.tall ? ' is-tall' : ''}${c.open ? ' is-open' : ''}${c.flat ? ' is-flat' : ''}`} style={{ '--w': `${c.w}%` }}><span /></div>
              <strong>{c.code} <em>{c.name}</em></strong>
              <span>{c.spec}</span>
              <small>{c.use}</small>
            </Reveal>
          ))}
        </div>
        <div className="sf-center"><Link to="/reference/container-sizes" className="gk-btn gk-btn--ghost"><Ruler size={18} /> Full container specifications <ArrowRight size={18} /></Link></div>
      </GuideSection>

      <GuideSection id="costs" tone="tint" eyebrow="Pricing" icon={Receipt} title={<>What’s inside a <span className="gk-grad">sea freight quote</span></>} subtitle="A low ocean rate can hide high local charges. Read a quote in three parts, and switch between FCL and LCL to see what changes.">
        <QuoteAnatomy />
        <FreeDaysTimeline />
      </GuideSection>

      <GuideSection tone="dark" eyebrow="The key document" icon={FileText} title="Three ways to release your cargo" subtitle="The bill of lading is the receipt for your goods, the contract of carriage and, in its original form, the title to the cargo.">
        <div className="sf-bl">
          {BL_TYPES.map((b, i) => (
            <Reveal key={b.title} className={`sf-bl-card tone-${b.tone}`} delay={i * 0.08}>
              <span className="sf-bl-tag">{b.tag}</span>
              <h3>{b.title}</h3>
              <p>{b.text}</p>
              <div className="sf-bl-best"><Users size={16} /> Best for: {b.best}</div>
            </Reveal>
          ))}
        </div>
        <Reveal className="sf-mbl">
          <div><strong>Master B/L</strong><span>Issued by the shipping line to the forwarder</span></div>
          <ArrowRight size={22} aria-hidden="true" />
          <div><strong>House B/L</strong><span>Issued by the forwarder (NVOCC) to you</span></div>
          <p>Check which one you hold: the release process and who you deal with at destination depend on it.</p>
        </Reveal>
        <div className="sf-docs">
          {['Commercial invoice', 'Packing list', 'Shipping bill', 'VGM declaration', 'Certificate of origin', 'Insurance certificate'].map((d) => (
            <span key={d}><FileCheck2 size={16} /> {d}</span>
          ))}
          <Link to="/knowledge/documentation">All trade documents <ArrowRight size={15} /></Link>
        </div>
      </GuideSection>

      <GuideSection eyebrow="Learn from others" icon={AlertTriangle} title="Costly mistakes to avoid" subtitle="Most sea freight losses come from a handful of avoidable slips.">
        <IconCards items={mistakes} />
      </GuideSection>

      <GuideSection tone="tint" eyebrow="FAQ" icon={BookOpen} title="Sea freight questions, answered">
        <FaqList items={SEA_FAQS} />
        <p className="gk-note">Cut-offs, free days and surcharges differ by carrier, port and contract. Treat the figures here as typical and confirm them in your quote.</p>
      </GuideSection>

      <GuideFinale
        image="/images/guides/sea-cta.webp"
        title="Ready to ship smarter by sea?"
        text="Plan loads, compare costs and track every container in one place with LogisticsHQ."
        links={[
          { icon: Container, tag: 'Calculator', title: 'Container Load Planner', text: 'How many cartons fit in a 20′, 40′ or high cube.', to: '/tools/container-load' },
          { icon: Clock, tag: 'Calculator', title: 'Transit Time Estimator', text: 'Door-to-door timeline with typical sea lane days.', to: '/tools/transit-time' },
          { icon: Receipt, tag: 'Calculator', title: 'Freight Cost Estimator', text: 'Build a full shipment cost from rates and surcharges.', to: '/tools/freight-cost' },
          { icon: Anchor, tag: 'Reference', title: 'Port Directory', text: 'UN/LOCODEs for Indian ports, ICDs and world gateways.', to: '/reference/ports' },
          { icon: FileCheck2, tag: 'Guide', title: 'Incoterms 2020', text: 'FOB, CIF and who pays for each leg of the journey.', to: '/knowledge/incoterms' },
          { icon: ClipboardCheck, tag: 'Guide', title: 'Customs Clearance', text: 'Shipping bills, bills of entry, duty and inspections.', to: '/knowledge/customs' },
        ]}
      />
    </div>
  );
}
