import { useMemo, useState } from 'react';
import CalculatorLayout from '../shared/CalculatorLayout';
import { Segmented, SelectField, Field, Results, Stat, PanelTitle } from '../shared/CalcUI';
import { transitTimeline, fmtDate } from '../shared/calc';

const PATH = '/tools/transit-time';

// Indicative port-to-port days from Nhava Sheva (INNSA) on regular services.
// Real times depend on the carrier, service rotation and transhipment.
const SEA_LANES = [
  { id: 'AEJEA', label: 'Jebel Ali, UAE', min: 4, max: 7 },
  { id: 'LKCMB', label: 'Colombo, Sri Lanka', min: 3, max: 6 },
  { id: 'SGSIN', label: 'Singapore', min: 8, max: 12 },
  { id: 'CNSHA', label: 'Shanghai, China', min: 16, max: 22 },
  { id: 'ZADUR', label: 'Durban, South Africa', min: 16, max: 22 },
  { id: 'NLRTM', label: 'Rotterdam, Netherlands', min: 22, max: 28 },
  { id: 'DEHAM', label: 'Hamburg, Germany', min: 24, max: 30 },
  { id: 'GBFXT', label: 'Felixstowe, UK', min: 22, max: 30 },
  { id: 'AUSYD', label: 'Sydney, Australia', min: 22, max: 30 },
  { id: 'USNYC', label: 'New York, USA', min: 28, max: 36 },
  { id: 'USLAX', label: 'Los Angeles, USA', min: 30, max: 40 },
];

const STAGES = {
  sea: [
    { key: 'origin', label: 'Pickup and origin handling', min: 1, max: 3 },
    { key: 'export', label: 'Export customs and port cut-off', min: 2, max: 4 },
    { key: 'main', label: 'Port to port', min: 22, max: 28 },
    { key: 'import', label: 'Import customs and port release', min: 2, max: 5 },
    { key: 'delivery', label: 'Delivery to door', min: 1, max: 3 },
  ],
  air: [
    { key: 'origin', label: 'Pickup and origin handling', min: 1, max: 2 },
    { key: 'export', label: 'Export customs and screening', min: 1, max: 1 },
    { key: 'main', label: 'Airport to airport', min: 1, max: 3 },
    { key: 'import', label: 'Import customs', min: 1, max: 2 },
    { key: 'delivery', label: 'Delivery to door', min: 1, max: 2 },
  ],
  road: [
    { key: 'origin', label: 'Loading', min: 0, max: 1 },
    { key: 'main', label: 'Line haul', min: 2, max: 5 },
    { key: 'delivery', label: 'Unloading and delivery', min: 0, max: 1 },
  ],
};

function pick(id) {
  const l = SEA_LANES.find((x) => x.id === id);
  return l ? { min: l.min, max: l.max } : {};
}

// Local date as YYYY-MM-DD (toISOString would give the UTC date, a day off near midnight in India).
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function TransitTimePage() {
  const [mode, setMode] = useState('sea');
  const [lane, setLane] = useState('NLRTM');
  const [start, setStart] = useState(today);
  const [stages, setStages] = useState(() => STAGES.sea.map((s) => (s.key === 'main' ? { ...s, ...pick('NLRTM') } : { ...s })));

  const changeMode = (next) => {
    setMode(next);
    setStages(STAGES[next].map((s) => (next === 'sea' && s.key === 'main' && lane !== 'custom' ? { ...s, ...pick(lane) } : { ...s })));
  };

  const changeLane = (id) => {
    setLane(id);
    if (id !== 'custom') setStages((list) => list.map((s) => (s.key === 'main' ? { ...s, ...pick(id) } : s)));
  };

  const updateStage = (key, field, value) => {
    setStages((list) => list.map((s) => (s.key === key ? { ...s, [field]: value } : s)));
    if (key === 'main' && mode === 'sea') setLane('custom');
  };

  const startDate = useMemo(() => {
    const [y, m, d] = (start || today()).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }, [start]);
  const plan = useMemo(() => transitTimeline(startDate, stages), [startDate, stages]);

  return (
    <CalculatorLayout
      path={PATH}
      subtitle="Plan a door-to-door timeline from cargo-ready date to delivery, with typical port-to-port days on major sea lanes from India."
      note="Lane times are indicative ranges for regular services from Nhava Sheva. Actual transit depends on the carrier, the service's port rotation, transhipment, weather and congestion. Check the carrier's schedule before you commit a delivery date."
      explainer={
        <>
          <p>Port-to-port time is only part of the journey. Each stage adds days: getting cargo to the port before the vessel cut-off, export clearance, the voyage, import clearance and the last mile.</p>
          <p>The planner adds the shortest and longest time for each stage to your cargo-ready date, giving an earliest and a latest delivery date. Edit any stage to match your own experience on the lane.</p>
          <p>Days are calendar days. Port and customs work may pause on weekends and public holidays, so add a buffer around them.</p>
        </>
      }
      faqs={[
        { q: 'Why is the range so wide?', a: 'Direct services are faster than ones that tranship at a hub such as Colombo or Singapore, and waiting for the next weekly sailing can add up to a week. The range covers common services; your carrier quote will be more precise.' },
        { q: 'What is a cut-off?', a: 'The latest time the carrier accepts your container at the port, or your documents, for a sailing. Missing it usually means waiting for the next vessel, often a week later.' },
        { q: 'How can I shorten transit time?', a: 'Choose a direct service, file export documents early, pre-lodge the import Bill of Entry before arrival, and have duty funds ready. For urgent cargo, compare air freight.' },
      ]}
      cta={{ title: 'See real sailings and quotes.', text: 'Send an RFQ and compare carriers on transit time and price in LogisticsHQ.' }}
    >
      <PanelTitle>Shipment</PanelTitle>
      <div className="calc-grid">
        <Segmented label="Mode" value={mode} onChange={changeMode} options={[{ value: 'sea', label: 'Sea' }, { value: 'air', label: 'Air' }, { value: 'road', label: 'Road' }]} />
        <Field label="Cargo ready on">
          <input className="calc-input" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        {mode === 'sea' && (
          <SelectField
            label="From Nhava Sheva to"
            value={lane}
            onChange={changeLane}
            options={[...SEA_LANES.map((l) => ({ value: l.id, label: `${l.label} (${l.min}–${l.max} days)` })), { value: 'custom', label: 'Other port: enter days below' }]}
          />
        )}
      </div>

      <PanelTitle>Stages (days)</PanelTitle>
      <div className="calc-lines">
        {stages.map((s) => (
          <div key={s.key} className="calc-line calc-stage-line" role="group" aria-label={s.label}>
            <span className="calc-label calc-stage-name">{s.label}</span>
            <label className="calc-field">
              <span className="calc-label">Min</span>
              <input className="calc-input" type="number" min="0" step="1" value={s.min} onChange={(e) => updateStage(s.key, 'min', e.target.value)} />
            </label>
            <label className="calc-field">
              <span className="calc-label">Max</span>
              <input className="calc-input" type="number" min="0" step="1" value={s.max} onChange={(e) => updateStage(s.key, 'max', e.target.value)} />
            </label>
          </div>
        ))}
      </div>

      <Results isEmpty={!start} empty="Pick a cargo-ready date to see the timeline.">
        <div className="calc-stats">
          <Stat highlight label="Door to door" value={plan.minTotal === plan.maxTotal ? plan.minTotal : `${plan.minTotal}–${plan.maxTotal}`} unit="days" />
          <Stat label="Earliest delivery" value={fmtDate(plan.earliest)} />
          <Stat label="Latest delivery" value={fmtDate(plan.latest)} />
        </div>
        <ol className="calc-timeline">
          {plan.timeline.map((s) => (
            <li key={s.key}>
              <span className="calc-timeline-dot" aria-hidden="true" />
              <span className="calc-timeline-label">
                {s.label}
                <span className="calc-timeline-days">{s.min === s.max ? `${s.min} days` : `${s.min}–${s.max} days`}</span>
              </span>
              <span className="calc-timeline-date">
                {fmtDate(s.earliest)}
                {s.max !== s.min || s.latest.getTime() !== s.earliest.getTime() ? <><br />to {fmtDate(s.latest)}</> : null}
              </span>
            </li>
          ))}
        </ol>
      </Results>
    </CalculatorLayout>
  );
}
