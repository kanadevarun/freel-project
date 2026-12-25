import { useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import ReferenceLayout from '../shared/ReferenceLayout';
import { RefFilters } from '../shared/RefControls';
import { NumberField, Segmented } from '../../calculators/shared/CalcUI';
import { countBy } from '../shared/search';
import { CONTAINER_FAMILIES, CONTAINER_SPECS, USABLE_SHARE, formatLength, formatVolume, formatWeight, suggestContainers } from './data';
import ContainerDrawing from './ContainerDrawing';
import './containers.css';
import { Boxes, CheckCircle2, PackageCheck, Truck } from 'lucide-react';
import { CodeAnatomy, ConceptGrid, StatStrip } from '../shared/Explainers';

const PATH = '/reference/container-sizes';
const COLOURS = { dry: '#14b8a6', reefer: '#3b82f6', 'open-top': '#f59e0b', 'flat-rack': '#8b5cf6' };

const HERO = {
  lead: 'Container',
  accent: 'Sizes',
  image: '/images/trade-intelligence/container-teal.webp',
  imageAlt: 'A 20-foot shipping container lifted by a crane hook',
  imageFit: 'contain',
  caption: "20' dry container · 33 CBM",
  cta: 'See all sizes',
  facts: [
    { value: `${CONTAINER_SPECS.length} types`, label: 'Dry to flat rack' },
    { value: 'm + ft', label: 'Metric or imperial' },
    { value: '1 TEU', label: "= one 20' box" },
  ],
  chips: [
    { title: "40' High Cube", text: '76.4 CBM · 30 cm taller' },
    { title: 'Reefer', text: 'Typically −30 °C to +30 °C' },
  ],
  section: { title: 'Every common container, side by side', subtitle: 'Inside dimensions, door opening, volume and weight limits. Switch units or filter by type.' },
};

function FitFinder() {
  const [cbm, setCbm] = useState('');
  const [kg, setKg] = useState('');
  const options = suggestContainers(cbm, kg);
  const best = options.find((o) => o.count === 1);
  const fallback = !best && options.length ? options[options.length - 1] : null; // largest box, several of them
  const pick = best || fallback;
  return (
    <section className="cs-fit" aria-labelledby="cs-fit-title">
      <div className="cs-fit-copy">
        <span className="cs-fit-kicker">Quick check</span>
        <h3 id="cs-fit-title">Which container fits my cargo?</h3>
        <p>Enter your shipment&apos;s total volume and weight. We assume about {Math.round(USABLE_SHARE * 100)}% of a box can really be filled once cartons and gaps are counted.</p>
        <div className="cs-fit-inputs">
          <NumberField label="Total volume" value={cbm} onChange={setCbm} suffix="CBM" placeholder="e.g. 24" />
          <NumberField label="Total weight" value={kg} onChange={setKg} suffix="kg" placeholder="e.g. 9000" />
        </div>
      </div>
      <div className="cs-fit-result" aria-live="polite">
        {!pick ? (
          <p className="cs-fit-empty">Your best container shows here.</p>
        ) : (
          <>
            <span className="cs-fit-label">{best ? 'Best fit' : 'Too big for one box'}</span>
            <p className="cs-fit-pick">{pick.count > 1 ? `${pick.count} × ` : ''}{pick.spec.name}</p>
            <div className="cs-fit-bars">
              <Meter label="Space used" pct={pick.volumePct} />
              <Meter label="Weight used" pct={pick.weightPct} />
            </div>
            <ul className="cs-fit-list">
              {options.map((o) => (
                <li key={o.spec.id} className={o === pick ? 'is-pick' : ''}>
                  <span>{o.spec.name}</span>
                  <span>{o.count === 1 ? <><CheckCircle2 size={15} aria-hidden="true" /> Fits</> : `${o.count} boxes`}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}

function Meter({ label, pct }) {
  return (
    <div className="cs-meter">
      <div className="cs-meter-top"><span>{label}</span><strong>{pct}%</strong></div>
      <div className="cs-meter-track"><div style={{ width: `${Math.min(100, pct)}%` }} /></div>
    </div>
  );
}

Meter.propTypes = { label: PropTypes.string.isRequired, pct: PropTypes.number.isRequired };

function ContainerCard({ c, units }) {
  const colour = COLOURS[c.family];
  return (
    <article className="ref-card cs-card">
      <div className="ref-card-head">
        <div>
          <span className="ref-card-kicker">{CONTAINER_FAMILIES.find((f) => f.id === c.family)?.label} · {c.teu} TEU</span>
          <h3 className="ref-card-title">{c.name}</h3>
        </div>
        <span className="ref-code ref-code--muted" title="ISO 6346 size and type code">{c.iso}</span>
      </div>
      <ContainerDrawing c={c} colour={colour} units={units} />
      <dl className="ref-specs cs-specs">
        <div className="ref-span">
          <dt>Inside (L × W × H)</dt>
          <dd>{formatLength(c.internal.l, units)} × {formatLength(c.internal.w, units)} × {formatLength(c.internal.h, units)}</dd>
        </div>
        <div>
          <dt>Door opening</dt>
          <dd>{c.door ? `${formatLength(c.door.w, units)} × ${formatLength(c.door.h, units)}` : 'No doors'}</dd>
        </div>
        <div>
          <dt>Capacity</dt>
          <dd>{formatVolume(c.capacityCbm, units)}</dd>
        </div>
        <div>
          <dt>Max payload</dt>
          <dd>{formatWeight(c.payloadKg, units)}</dd>
        </div>
        <div>
          <dt>Tare (empty)</dt>
          <dd>{formatWeight(c.tareKg, units)}</dd>
        </div>
      </dl>
      <p className="ref-card-foot"><strong>Best for:</strong> {c.bestFor}</p>
    </article>
  );
}

ContainerCard.propTypes = {
  c: PropTypes.shape({ id: PropTypes.string.isRequired }).isRequired,
  units: PropTypes.oneOf(['metric', 'imperial']).isRequired,
};

export default function ContainerSizesPage() {
  const [family, setFamily] = useState('all');
  const [units, setUnits] = useState('metric');
  const counts = useMemo(() => countBy(CONTAINER_SPECS, 'family'), []);
  const shown = family === 'all' ? CONTAINER_SPECS : CONTAINER_SPECS.filter((c) => c.family === family);
  const filters = [{ id: 'all', label: 'All', count: CONTAINER_SPECS.length }, ...CONTAINER_FAMILIES.map((f) => ({ id: f.id, label: f.label, count: counts[f.id] || 0 }))];

  return (
    <ReferenceLayout
      path={PATH}
      hero={HERO}
      subtitle="Inside dimensions, door openings, volume and weight limits for dry, high cube, reefer, open top and flat rack containers."
      note="Figures are typical for each container type. Actual dimensions, tare and payload vary by manufacturer and carrier, and road weight limits at origin or destination can be lower than the container's payload. Check with your carrier before booking."
      explainerSubtitle="Four ideas that make every container spec easy to read."
      explainerTitle="Container codes, decoded"
      explainer={
        <>
          <CodeAnatomy
            title="Reading an ISO 6346 size and type code"
            parts={[
              { chars: '4', label: 'Length', sub: '2 = 20 ft · 4 = 40 ft · L = 45 ft', tone: 'teal' },
              { chars: '5', label: 'Height', sub: "2 = 8′6″ · 5 = 9′6″ high cube", tone: 'blue' },
              { chars: 'G1', label: 'Type', sub: 'G general · R reefer · U open top · P flat rack', tone: 'violet' },
            ]}
            result="45G1 is a 40-foot high cube dry container"
          />
          <StatStrip
            items={[
              { value: '1 TEU', label: "One 20' container" },
              { value: '2 TEU', label: "One 40' container (1 FEU)" },
              { value: '≈ 85%', label: 'Of capacity you can really load' },
              { value: '+30 cm', label: 'Extra height in a high cube' },
            ]}
          />
          <ConceptGrid
            columns={3}
            items={[
              { icon: Boxes, title: 'TEU and FEU', text: 'Ships and ports count capacity in twenty-foot equivalent units. A 20-foot box is 1 TEU; a 40-foot box is 2 TEU, also called an FEU.' },
              { icon: PackageCheck, title: 'Capacity is not what fits', text: <>Cartons and gaps mean you load about 28 CBM in a 20-foot, 58 in a 40-foot and 68 in a high cube. The <a href="/tools/container-load">Container Load Planner</a> works it out for your carton.</> },
              { icon: Truck, title: 'The road limit comes first', text: 'Max payload is what the box is rated for, but truck weight limits often bite first. Dense cargo is usually split across more boxes.' },
            ]}
          />
        </>
      }
      faqs={[
        { q: 'What is the difference between a 40-foot standard and a 40-foot high cube?', a: 'The same length and width, but a high cube is about 30 cm (one foot) taller inside: 2.70 m instead of 2.39 m. That adds roughly 9 CBM, which suits light, bulky cargo.' },
        { q: 'Which container should I choose for my cargo?', a: 'Heavy, dense goods usually go in a 20-foot box because they reach the weight limit before filling it. Light, bulky goods go in a 40-foot or 40-foot high cube. Use reefers for anything that needs a set temperature, open tops for tall cargo loaded by crane, and flat racks for anything too wide or tall for a closed box.' },
        { q: 'How many pallets fit in a container?', a: 'In one layer, a 20-foot container takes about 10 standard (120 × 100 cm) pallets or 11 Euro pallets (120 × 80 cm). A 40-foot takes about 20–21 standard or 23–24 Euro pallets. Stacking depends on pallet height and weight.' },
        { q: 'Why does my carrier quote a different tare or payload?', a: 'Every container has its own tare and maximum gross weight printed on its doors. The figures here are typical for the type; the box you receive may differ by a few hundred kilograms.' },
      ]}
    >
      <FitFinder />
      <div className="ref-toolbar">
        <div className="ref-toolbar-row">
          <RefFilters label="Container type" options={filters} value={family} onChange={setFamily} />
          <Segmented label="Units" value={units} onChange={setUnits} options={[{ value: 'metric', label: 'Metric' }, { value: 'imperial', label: 'Imperial' }]} />
        </div>
      </div>
      <div className="ref-cards cs-cards">
        {shown.map((c) => <ContainerCard key={c.id} c={c} units={units} />)}
      </div>

      <div className="ref-block">
        <h3 className="ref-block-title">Quick comparison</h3>
        <p className="ref-block-sub">The same figures in one table, for the {family === 'all' ? 'full list' : 'selected type'}.</p>
        <div className="ref-table-wrap">
          <table className="ref-table">
            <thead>
              <tr>
                <th scope="col">Container</th>
                <th scope="col">Inside L × W × H</th>
                <th scope="col">Capacity</th>
                <th scope="col">Max payload</th>
                <th scope="col" className="ref-hide-sm">Tare</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id}>
                  <td><span className="ref-name">{c.name}</span><span className="ref-sub">{c.iso}</span></td>
                  <td>{formatLength(c.internal.l, units)} × {formatLength(c.internal.w, units)} × {formatLength(c.internal.h, units)}</td>
                  <td>{formatVolume(c.capacityCbm, units)}</td>
                  <td>{formatWeight(c.payloadKg, units)}</td>
                  <td className="ref-hide-sm">{formatWeight(c.tareKg, units)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </ReferenceLayout>
  );
}
