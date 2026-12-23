import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, BadgeCheck, BookOpen, Building2, Calculator, Check, ClipboardCheck,
  ClipboardList, Clock, FileCheck2, FileSearch, FileText, Fingerprint, Globe, Hash, Landmark,
  MapPin, PackageOpen, Search, ShieldCheck, Ship, Truck, UserCheck, Users, Wallet, Warehouse,
  ArrowDownToLine, ArrowUpFromLine, Microscope, Scale, FileWarning, CalendarX, Gavel,
} from 'lucide-react';
import {
  FaqList, GuideFinale, GuideHero, GuideSection, IconCards, JourneyStepper, Reveal, Toggle,
} from '../shared/GuideKit';
import { indiaImportDuty, fmtMoney } from '../../calculators/shared/calc';
import { CHECKLIST, CUSTOMS_FAQS, EXPORT_STAGES, HOLDS, IMPORT_STAGES, PARTIES } from './data';
import '../shared/guide-kit.css';
import './customs.css';

const STAGE_ICONS = {
  register: Fingerprint, 'shipping-bill': FileText, arrival: Truck, rms: Search, leo: BadgeCheck, egm: Ship,
  igm: ClipboardList, assessment: FileSearch, duty: Wallet, exam: Microscope, ooc: Warehouse,
};
const PARTY_ICONS = [Building2, UserCheck, Landmark, Ship, Warehouse, ShieldCheck];
const HOLD_ICONS = [Hash, Scale, FileWarning, FileText, CalendarX, Gavel];
const MODES = [
  { value: 'import', label: 'Importing', icon: <ArrowDownToLine size={16} /> },
  { value: 'export', label: 'Exporting', icon: <ArrowUpFromLine size={16} /> },
];

function HeroCard() {
  const steps = [
    { label: 'Bill of entry filed', meta: '09:12', state: 'done' },
    { label: 'Assessed (faceless)', meta: '13:40', state: 'done' },
    { label: 'Duty paid online', meta: '14:05', state: 'done' },
    { label: 'Examination', meta: 'Not selected', state: 'skip' },
    { label: 'Out of charge', meta: 'In progress', state: 'now' },
  ];
  return (
    <div className="gk-xcard">
      <div className="gk-xcard-kicker">Bill of entry tracker <em>Example</em></div>
      <div className="cc-be-head">
        <div><span>BE No.</span><strong>4821·07</strong></div>
        <div><span>Port</span><strong>INNSA1</strong></div>
        <div><span>HS code</span><strong>8517 13 00</strong></div>
      </div>
      <ol className="cc-be-steps">
        {steps.map((s) => (
          <li key={s.label} className={`is-${s.state}`}>
            <i>{s.state === 'done' ? <Check size={12} strokeWidth={3} /> : null}</i>
            <span>{s.label}</span>
            <em>{s.meta}</em>
          </li>
        ))}
      </ol>
      <div className="gk-xstatus"><span className="gk-pulse" /> Facilitated by RMS · cargo ready for gate-out</div>
    </div>
  );
}

function DutyBreakdown() {
  const [cif, setCif] = useState(500000);
  const [bcd, setBcd] = useState(10);
  const [igst, setIgst] = useState(18);
  const r = indiaImportDuty({ fob: cif, freight: 0, insurance: 0, bcdPct: bcd, igstPct: igst });
  const parts = [
    { key: 'av', label: 'Assessable value', value: r.assessable, tone: 'slate' },
    { key: 'bcd', label: 'BCD', value: r.bcd, tone: 'teal' },
    { key: 'sws', label: 'SWS', value: r.sws, tone: 'blue' },
    { key: 'igst', label: 'IGST', value: r.igst, tone: 'violet' },
  ];
  const landed = r.assessable + r.total;
  return (
    <Reveal className="cc-duty">
      <div className="cc-duty-inputs">
        <h3>Try it with your numbers</h3>
        <p>Enter the CIF value in rupees and the rates for your HS code.</p>
        <label className="cc-field">
          <span>CIF value</span>
          <div className="cc-number"><em>₹</em><input type="number" min="0" value={cif} onChange={(e) => setCif(Number(e.target.value) || 0)} aria-label="CIF value in rupees" /></div>
        </label>
        <label className="cc-field">
          <span>Basic Customs Duty <strong>{bcd}%</strong></span>
          <input type="range" min="0" max="40" step="2.5" value={bcd} onChange={(e) => setBcd(Number(e.target.value))} />
        </label>
        <div className="cc-field">
          <span>IGST rate</span>
          <div className="cc-chips" role="group" aria-label="IGST rate">
            {[0, 5, 18, 40].map((v) => (
              <button key={v} type="button" className={igst === v ? 'is-on' : ''} onClick={() => setIgst(v)}>{v}%</button>
            ))}
          </div>
        </div>
        <Link to="/tools/duty-calculator" className="cc-inline-link"><Calculator size={16} /> Full Duty Calculator with AIDC, cess and FOB <ArrowRight size={14} /></Link>
      </div>
      <div className="cc-duty-result">
        <span className="cc-duty-kicker">Total duty</span>
        <strong className="cc-duty-total">{fmtMoney(r.total)}</strong>
        <span className="cc-duty-sub">{r.effectivePct.toFixed(1)}% of the assessable value · landed {fmtMoney(landed)}</span>
        <div className="cc-stack" aria-hidden="true">
          {parts.map((p) => (
            <span key={p.key} className={`cc-stack-seg tone-${p.tone}`} style={{ flexGrow: Math.max(p.value, 0.0001) }} />
          ))}
        </div>
        <dl className="cc-duty-rows">
          {parts.map((p) => (
            <div key={p.key} className={`tone-${p.tone}`}>
              <dt><i />{p.label}</dt>
              <dd>{fmtMoney(p.value)}</dd>
            </div>
          ))}
        </dl>
        <p className="cc-duty-note">SWS is 10% of BCD. IGST is charged on the value plus BCD and SWS.</p>
      </div>
    </Reveal>
  );
}

function RmsFork() {
  return (
    <Reveal className="cc-fork">
      <div className="cc-fork-root">
        <span><Search size={22} /></span>
        <strong>Risk Management System</strong>
        <em>Scores every bill of entry and shipping bill</em>
      </div>
      <div className="cc-fork-branches">
        <div className="cc-fork-branch tone-teal">
          <span className="cc-fork-tag">Most shipments</span>
          <h3><BadgeCheck size={22} /> Facilitated</h3>
          <p>Accepted as declared. No officer check and no examination. Pay duty and move straight to clearance.</p>
          <span className="cc-fork-time"><Clock size={15} /> Often same day</span>
        </div>
        <div className="cc-fork-branch tone-amber">
          <span className="cc-fork-tag">Selected</span>
          <h3><FileSearch size={22} /> Assessment and/or examination</h3>
          <p>An officer reviews classification and value, opens the goods, or both. Partner agencies may draw samples.</p>
          <span className="cc-fork-time"><Clock size={15} /> 1–10 days</span>
        </div>
      </div>
      <div className="cc-aeo">
        <ShieldCheck size={26} />
        <div>
          <strong>Clear faster with AEO status</strong>
          <span>Authorised Economic Operators get more facilitation, fewer examinations and, at higher tiers, deferred duty payment.</span>
        </div>
      </div>
    </Reveal>
  );
}

function Checklist() {
  const [mode, setMode] = useState('import');
  const [done, setDone] = useState({});
  const items = CHECKLIST[mode];
  const count = items.filter((i) => done[`${mode}-${i.id}`]).length;
  const pct = Math.round((count / items.length) * 100);
  const toggle = (id) => setDone((d) => ({ ...d, [`${mode}-${id}`]: !d[`${mode}-${id}`] }));
  return (
    <Reveal className="cc-check">
      <div className="cc-check-top">
        <Toggle label="Checklist for" value={mode} onChange={setMode} options={MODES} />
        <div className="cc-check-progress">
          <div className="cc-ring" style={{ '--p': pct }}><span>{count}/{items.length}</span></div>
          <div>
            <strong>{pct === 100 ? 'Ready to file' : `${items.length - count} to go`}</strong>
            <span>Tick what you already have</span>
          </div>
        </div>
      </div>
      <ul className="cc-check-list">
        {items.map((i) => {
          const on = !!done[`${mode}-${i.id}`];
          return (
            <li key={i.id}>
              <button type="button" className={on ? 'is-on' : ''} onClick={() => toggle(i.id)} aria-pressed={on}>
                <span className="cc-box">{on && <Check size={16} strokeWidth={3} />}</span>
                <span className="cc-check-text"><strong>{i.label}</strong><em>{i.note}</em></span>
              </button>
            </li>
          );
        })}
      </ul>
    </Reveal>
  );
}

export default function CustomsClearancePage() {
  const [mode, setMode] = useState('import');
  const stages = (mode === 'import' ? IMPORT_STAGES : EXPORT_STAGES).map((s) => ({ ...s, icon: STAGE_ICONS[s.key] }));
  const holds = HOLDS.map((h, i) => ({ ...h, icon: HOLD_ICONS[i] }));

  return (
    <div className="gk-page cc-page">
      <GuideHero
        eyebrow={<>🛃 Customs Clearance Guide</>}
        title={<>Clear Indian Customs <span className="gk-grad">Faster,</span><br /><span className="gk-grad">With Fewer Holds</span></>}
        lead="What happens between the port gate and your warehouse: the filings, the risk checks, the duty and the documents that decide whether your shipment clears in hours or in weeks."
        image="/images/guides/customs-hero.webp"
        primary={{ label: 'See the process', href: '#process' }}
        secondary={{ label: 'Estimate my duty', to: '/tools/duty-calculator', icon: <Calculator size={18} /> }}
        stats={[
          { icon: Globe, value: 'ICEGATE', label: 'fully online filing' },
          { icon: Hash, value: '8-digit', label: 'HS code in India' },
          { icon: Landmark, value: '3 layers', label: 'BCD · SWS · IGST' },
          { icon: Search, value: 'RMS', label: 'decides who is checked' },
        ]}
        card={<HeroCard />}
      />

      <GuideSection id="process" eyebrow="Step by step" icon={MapPin} title="How customs clearance works" subtitle="Pick a direction, then click any stage to see who does what, the documents and what can go wrong.">
        <div className="cc-mode"><Toggle label="Direction" value={mode} onChange={setMode} options={MODES} /></div>
        <JourneyStepper key={mode} stages={stages} />
      </GuideSection>

      <GuideSection id="duty" tone="tint" eyebrow="Import duty" icon={Wallet} title={<>How your <span className="gk-grad">duty bill</span> is built</>} subtitle="Indian import duty is charged in layers, each on the value before it.">
        <DutyBreakdown />
      </GuideSection>

      <GuideSection tone="dark" eyebrow="Who is checked" icon={Search} title="The fork in the road" subtitle="Every declaration goes through the Risk Management System. Where it sends yours decides how long clearance takes.">
        <RmsFork />
      </GuideSection>

      <GuideSection eyebrow="The people involved" icon={Users} title="Who does what at customs">
        <div className="cc-parties">
          {PARTIES.map((p, i) => {
            const Icon = PARTY_ICONS[i];
            return (
              <Reveal key={p.title} className={`cc-party tone-${p.tone}`} delay={i * 0.05}>
                <span className="cc-party-icon"><Icon size={24} /></span>
                <h3>{p.title}</h3>
                <p>{p.text}</p>
              </Reveal>
            );
          })}
        </div>
      </GuideSection>

      <GuideSection id="checklist" tone="tint" eyebrow="Before you file" icon={ClipboardCheck} title={<>Your <span className="gk-grad">document checklist</span></>} subtitle="Most holds start with a missing or mismatched document. Tick off what you have.">
        <Checklist />
      </GuideSection>

      <GuideSection eyebrow="Learn from others" icon={AlertTriangle} title="Why shipments get held" subtitle="Six causes behind most customs delays, and how to avoid each.">
        <IconCards items={holds} />
      </GuideSection>

      <GuideSection tone="tint" eyebrow="FAQ" icon={BookOpen} title="Customs questions, answered">
        <FaqList items={CUSTOMS_FAQS} />
        <p className="gk-note">Procedures, duty rates and agency requirements change through CBIC and DGFT notifications. Treat this guide as an overview and confirm details with your customs broker.</p>
      </GuideSection>

      <GuideFinale
        image="/images/guides/customs-terminal.webp"
        title="Clear every shipment with confidence"
        text="Track filings, duty and documents across all your shipments in one place with LogisticsHQ."
        links={[
          { icon: Hash, tag: 'Reference', title: 'HSN Code Finder', text: 'Chapters, headings and how an 8-digit code is built.', to: '/reference/hsn-codes' },
          { icon: Calculator, tag: 'Calculator', title: 'Duty Calculator', text: 'BCD, AIDC, SWS, IGST and cess on your CIF value.', to: '/tools/duty-calculator' },
          { icon: FileCheck2, tag: 'Guide', title: 'Documentation', text: 'Every trade document, what it is and who issues it.', to: '/knowledge/documentation' },
          { icon: Globe, tag: 'Reference', title: 'Country Trade Profiles', text: 'Customs essentials for India’s main partners.', to: '/reference/trade-profiles' },
          { icon: PackageOpen, tag: 'Reference', title: 'Dangerous Goods', text: 'The nine hazard classes and how to declare them.', to: '/reference/dangerous-goods' },
          { icon: Ship, tag: 'Guide', title: 'Sea Freight', text: 'Booking, FCL or LCL, quotes and free days.', to: '/knowledge/sea-freight' },
        ]}
      />
    </div>
  );
}
