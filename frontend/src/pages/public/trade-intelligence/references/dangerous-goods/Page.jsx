import { useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import ReferenceLayout from '../shared/ReferenceLayout';
import { RefCount, RefEmpty, RefFilters, RefSearch } from '../shared/RefControls';
import { matchesQuery } from '../shared/search';
import { COMMON_ITEMS, HAZARD_CLASSES, SHIPPING_STEPS, mainClass } from './data';
import { CalendarCheck, ClipboardList, FileSearch, FileSignature, FileText, Layers, Package, PackageOpen, Scale, Tag } from 'lucide-react';
import { CodeAnatomy, ConceptGrid, StepFlow } from '../shared/Explainers';
import './dangerous.css';

const PATH = '/reference/dangerous-goods';
const STEP_ICONS = [FileSearch, Scale, Package, Tag, FileSignature, CalendarCheck];
const CLASS_BY_ID = Object.fromEntries(HAZARD_CLASSES.map((hc) => [hc.cls, hc]));

const HERO = {
  lead: 'Dangerous',
  accent: 'Goods',
  image: '/images/trade-intelligence/cargo-screening.webp',
  imageAlt: 'Cartons passing through an X-ray screening machine in a cargo terminal',
  caption: 'Cargo screening before loading',
  cta: 'See the nine classes',
  facts: [
    { value: '9 classes', label: 'UN hazard system' },
    { value: `${COMMON_ITEMS.length} items`, label: 'UN number lookup' },
    { value: 'Air + sea', label: 'IATA DGR · IMDG' },
  ],
  chips: [
    { title: 'Class 9', text: 'Lithium batteries' },
    { title: 'SDS section 14', text: 'Has your UN number' },
  ],
  section: { title: 'The nine hazard classes', subtitle: 'What each class covers, its divisions, everyday examples and how it ships. Search for a product or filter by class.' },
};

function HazardDiamond({ cls, label }) {
  return (
    <span className={`ref-diamond${label.chip ? ' ref-diamond--chip' : ''}`} style={{ '--bg': label.bg, '--fg': label.fg }} role="img" aria-label={`Class ${cls} hazard label`}>
      <span>{cls}</span>
    </span>
  );
}

HazardDiamond.propTypes = { cls: PropTypes.string.isRequired, label: PropTypes.shape({ bg: PropTypes.string, fg: PropTypes.string, chip: PropTypes.bool }).isRequired };

function ClassCard({ hc }) {
  return (
    <article className="ref-card" id={`class-${hc.cls}`}>
      <div className="ref-card-head">
        <div>
          <span className="ref-card-kicker">Class {hc.cls}</span>
          <h3 className="ref-card-title">{hc.name}</h3>
        </div>
        <HazardDiamond cls={hc.cls} label={hc.label} />
      </div>
      <p className="ref-card-text">{hc.summary}</p>
      <ul className="ref-divisions">
        {hc.divisions.map(([code, text]) => (
          <li key={code}><b>{code}</b><span>{text}</span></li>
        ))}
      </ul>
      <ul className="ref-chiplist" aria-label="Examples">
        {hc.examples.map((e) => <li key={e}>{e}</li>)}
      </ul>
      <p className="ref-card-foot"><strong>Shipping:</strong> {hc.notes}</p>
    </article>
  );
}

ClassCard.propTypes = { hc: PropTypes.object.isRequired };

export default function DangerousGoodsPage() {
  const [query, setQuery] = useState('');
  const [cls, setCls] = useState('all');

  const classes = useMemo(
    () => HAZARD_CLASSES.filter((hc) => (cls === 'all' || hc.cls === cls) && matchesQuery(query, [hc.name, hc.summary, hc.notes, ...hc.examples, ...hc.divisions.flat()])),
    [query, cls],
  );
  const items = useMemo(
    () => COMMON_ITEMS.filter((it) => (cls === 'all' || mainClass(it.cls) === cls) && matchesQuery(query, [it.item, it.un, it.un.replace('UN', ''), it.cls])),
    [query, cls],
  );
  const filters = [{ id: 'all', label: 'All classes' }, ...HAZARD_CLASSES.map((hc) => ({ id: hc.cls, label: `${hc.cls} · ${hc.name.split(' ')[0]}` }))];

  return (
    <ReferenceLayout
      path={PATH}
      hero={HERO}
      subtitle="The nine UN hazard classes explained simply, with UN numbers for everyday products and the steps to ship them by air or sea."
      explainerTitle="How dangerous goods are identified"
      note="A planning summary, not a substitute for the regulations. Always classify goods from the product's Safety Data Sheet and follow the current IATA Dangerous Goods Regulations or IMDG Code, or ask a certified dangerous goods specialist."
      explainerSubtitle="Every dangerous goods shipment is described the same way, on the package, the declaration and the booking."
      explainer={
        <>
          <CodeAnatomy
            title="How a dangerous goods entry reads"
            parts={[
              { chars: 'UN1266', label: 'UN number', sub: 'Identifies the substance worldwide', tone: 'amber' },
              { chars: '3', label: 'Class', sub: 'Flammable liquid', tone: 'rose' },
              { chars: 'II', label: 'Packing group', sub: 'I high · II medium · III low danger', tone: 'violet' },
            ]}
            result="UN1266, Perfumery products, 3, PG II"
          />
          <ConceptGrid
            items={[
              { icon: FileText, title: 'Proper shipping name', text: 'The official name that goes with the UN number, such as “Perfumery products”. A brand or trade name is not enough.' },
              { icon: Layers, title: 'Subsidiary hazards', text: 'Some goods carry a second hazard and a second label. Hydrogen peroxide, for example, is Class 5.1 with a Class 8 corrosive label.' },
              { icon: ClipboardList, title: 'The Safety Data Sheet', text: 'Section 14 of the SDS gives the UN number, shipping name, class and packing group. Start every classification there.' },
              { icon: PackageOpen, title: 'Limited and Excepted Quantities', text: 'Small inner packs of many goods ship with simpler packaging and marking. Each mode sets its own limits, so check before relying on them.' },
            ]}
          />
        </>
      }
      faqs={[
        { q: 'Are lithium batteries dangerous goods?', a: 'Yes, Class 9. Batteries shipped on their own (UN3480 or UN3090) face the strictest rules, especially by air. Batteries inside or packed with a device (UN3481 or UN3091) are easier to ship but still need the right marks and paperwork.' },
        { q: 'Where do I find the UN number for my product?', a: "In section 14 (Transport information) of the product's Safety Data Sheet. If the SDS says the product is not regulated for transport, it is not dangerous goods for shipping." },
        { q: 'Can I send perfume or paint by courier?', a: 'Often yes, but as dangerous goods: both are Class 3 flammable liquids. Many couriers only accept them on a dangerous goods account and in Limited Quantity packs. Check with the courier first.' },
        { q: 'Do dangerous goods cost more to ship?', a: 'Usually. Carriers add a DG surcharge, some aircraft and vessels limit how much they carry, and documentation and packaging add cost. Plan for extra lead time too.' },
      ]}
    >
      <div className="ref-toolbar">
        <RefSearch label="Search dangerous goods" value={query} onChange={setQuery} placeholder="Search a product or UN number, e.g. perfume, battery, UN1845" />
        <RefFilters label="Hazard class" options={filters} value={cls} onChange={setCls} />
      </div>
      <div className="dg-lookup">
        <div className="dg-lookup-head">
          <h3 className="ref-block-title">UN numbers for common goods</h3>
          <p className="ref-block-sub">The usual entry for everyday products. Confirm yours from section 14 of the Safety Data Sheet.</p>
        </div>
        {items.length > 0 ? (
          <ul className="dg-un-grid">
            {items.map((it) => {
              const hc = CLASS_BY_ID[mainClass(it.cls)];
              return (
                <li key={it.un} className="dg-un">
                  <HazardDiamond cls={hc.cls} label={hc.label} />
                  <div>
                    <span className="dg-un-code">{it.un}</span>
                    <p className="dg-un-item">{it.item}</p>
                    <span className="dg-un-class">Class {it.cls} · {hc.name}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <RefEmpty>No common item matches. The full list of about 3,500 UN numbers is in the regulations.</RefEmpty>
        )}
      </div>

      <div className="ref-block dg-classes">
        <h3 className="ref-block-title">The nine hazard classes</h3>
        <p className="ref-block-sub">What each class covers, everyday examples, and how it ships.</p>
        <RefCount shown={classes.length} total={HAZARD_CLASSES.length} noun="classes" />
        {classes.length > 0 ? (
          <div className="ref-cards">
            {classes.map((hc) => <ClassCard key={hc.cls} hc={hc} />)}
          </div>
        ) : (
          <RefEmpty>No class matches &ldquo;{query}&rdquo;. Try a broader word.</RefEmpty>
        )}
      </div>

      <div className="ref-block">
        <h3 className="ref-block-title">Shipping dangerous goods in six steps</h3>
        <p className="ref-block-sub">What a shipper does before the cargo is handed over.</p>
        <StepFlow steps={SHIPPING_STEPS.map((s, i) => ({ ...s, icon: STEP_ICONS[i] }))} />
      </div>
    </ReferenceLayout>
  );
}
