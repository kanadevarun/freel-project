import { useMemo, useState } from 'react';
import CalculatorLayout from '../shared/CalculatorLayout';
import { CalcInputs, Segmented, NumberField, SelectField, Results, Stat, Breakdown, PanelTitle } from '../shared/CalcUI';
import { chargeableWeight, revenueTons, freightCost, num, fmt, fmtMoney } from '../shared/calc';
import { Plane, Ship, Container, Scale } from 'lucide-react';
import { ConceptGrid, FormulaFlow } from '../../references/shared/Explainers';

const PATH = '/tools/freight-cost';

const MODES = {
  air: { label: 'Air', unit: 'kg', rateLabel: 'Rate per chargeable kg', hasMinimum: true, charges: ['Fuel surcharge|unit', 'Security surcharge|unit', 'Air waybill fee|flat', 'Origin handling|flat', 'Destination handling|flat', 'Customs clearance|flat'] },
  lcl: { label: 'Sea LCL', unit: 'W/M', rateLabel: 'Rate per revenue ton (W/M)', hasMinimum: true, charges: ['CFS charges|unit', 'Origin handling|flat', 'Destination handling|flat', 'Documentation|flat', 'Customs clearance|flat'] },
  fcl: { label: 'Sea FCL', unit: 'container', rateLabel: 'Ocean freight per container', hasMinimum: false, charges: ['Bunker surcharge (BAF)|unit', 'Origin THC|unit', 'Destination THC|unit', 'Bill of lading fee|flat', 'Customs clearance|flat'] },
  road: { label: 'Road FTL', unit: 'truck', rateLabel: 'Rate per truck', hasMinimum: false, charges: ['Tolls|unit', 'Loading / unloading|flat', 'Detention|flat'] },
};

let chargeId = 1;
const defaultCharges = (mode) => MODES[mode].charges.map((c) => {
  const [label, basis] = c.split('|');
  return { id: chargeId++, label, basis, amount: '' };
});

export default function FreightCostPage() {
  const [mode, setMode] = useState('air');
  const [currency, setCurrency] = useState('USD');
  const [weight, setWeight] = useState('');
  const [volume, setVolume] = useState('');
  const [units, setUnits] = useState('1');
  const [baseRate, setBaseRate] = useState('');
  const [minimum, setMinimum] = useState('');
  const [fx, setFx] = useState('');
  const [charges, setCharges] = useState(() => defaultCharges('air'));

  const cfg = MODES[mode];

  const changeMode = (next) => {
    setMode(next);
    setCharges(defaultCharges(next));
    setBaseRate('');
    setMinimum('');
  };

  const quantity = useMemo(() => {
    if (mode === 'air') return chargeableWeight({ cbm: num(volume), actualKg: num(weight), divisor: 6000, roundStep: 0.5 }).chargeableKg;
    if (mode === 'lcl') return revenueTons(num(volume), num(weight)).wm;
    return Math.floor(num(units));
  }, [mode, weight, volume, units]);

  const result = freightCost({ quantity, baseRate, minimumCharge: cfg.hasMinimum ? minimum : 0, charges });
  const money = (v) => fmtMoney(v, currency);
  const updateCharge = (id, key, value) => setCharges((list) => list.map((c) => (c.id === id ? { ...c, [key]: value } : c)));
  const hasResult = quantity > 0 && num(baseRate) > 0;
  const inr = currency !== 'INR' && num(fx) > 0 ? result.total * num(fx) : null;

  return (
    <CalculatorLayout
      path={PATH}
      subtitle="Build up the full cost of a shipment from a carrier's rate and the surcharges and local charges that come with it."
      note="This estimator works from the rates you enter. It doesn't hold market rates, which change weekly by lane and carrier. For live rates, send an RFQ through LogisticsHQ."
      explainerTitle="What makes up a freight quote"
      explainerSubtitle="A base rate times the chargeable quantity, plus surcharges that scale with it, plus fixed charges at each end."
      explainer={
        <>
          <FormulaFlow
            title="Worked example: 250 kg chargeable by air"
            terms={[
              { value: '$1,000', label: 'Base freight', sub: '$4.00 × 250 kg', tone: 'teal' },
              { value: '$200', label: 'Surcharges', sub: 'Fuel + security, $0.80/kg', tone: 'blue' },
              { value: '$150', label: 'Flat charges', sub: 'AWB, handling, docs', tone: 'violet' },
            ]}
            ops={['+', '+']}
            result={{ value: '$1,350', label: 'Total', sub: '$5.40 per kg all-in' }}
            caption="If the base freight comes out below the carrier’s minimum charge, the minimum is used instead."
          />
          <ConceptGrid columns={2} items={[
            { icon: Plane, title: 'Air: chargeable weight', text: 'The greater of actual and volumetric weight (1 CBM = 166.67 kg), rounded up to 0.5 kg.' },
            { icon: Ship, title: 'Sea LCL: revenue tons', text: 'The greater of CBM and tonnes, minimum 1.' },
            { icon: Container, title: 'Sea FCL and road', text: 'Quantity is the number of containers or trucks.' },
            { icon: Scale, title: 'Compare like for like', text: 'Compare the all-in cost per kg or per container. A low base rate can carry high surcharges.' },
          ]} />
        </>
      }
      faqs={[
        { q: 'What surcharges should I expect?', a: 'Air quotes usually add fuel and security surcharges per kg. Ocean quotes add bunker (BAF) and terminal handling (THC) at both ends, plus documentation fees. Ask each carrier for an all-in figure and enter every line here to compare.' },
        { q: 'Why do two quotes for the same lane differ so much?', a: 'Different routings, transit times, free days at destination and which charges are included. Compare totals, not base rates.' },
        { q: 'Does this include duties and taxes?', a: 'No. Import duty and GST are separate; use the Duty Calculator to estimate them.' },
      ]}
      cta={{ title: 'Stop collecting quotes by email.', text: 'Send one RFQ to verified carriers and compare all-in quotes side by side in LogisticsHQ.' }}
    >
      <CalcInputs>
        <PanelTitle>Shipment</PanelTitle>
        <Segmented label="Mode" value={mode} onChange={changeMode} options={Object.entries(MODES).map(([value, m]) => ({ value, label: m.label }))} />
        <div className="calc-grid">
          {(mode === 'air' || mode === 'lcl') && (
            <>
              <NumberField label="Gross weight" value={weight} onChange={setWeight} suffix="kg" />
              <NumberField label="Volume" value={volume} onChange={setVolume} suffix="CBM" />
            </>
          )}
          {(mode === 'fcl' || mode === 'road') && (
            <NumberField label={mode === 'fcl' ? 'Containers' : 'Trucks'} value={units} onChange={setUnits} step="1" suffix="no." />
          )}
          <SelectField label="Rate currency" value={currency} onChange={setCurrency} options={['USD', 'INR', 'EUR', 'GBP', 'AED', 'SGD', 'CNY'].map((c) => ({ value: c, label: c }))} />
        </div>

        <PanelTitle>Rates and charges</PanelTitle>
        <div className="calc-grid">
          <NumberField label={cfg.rateLabel} value={baseRate} onChange={setBaseRate} suffix={currency} />
          {cfg.hasMinimum && <NumberField label="Minimum charge" value={minimum} onChange={setMinimum} suffix={currency} hint="Optional" />}
        </div>
        <div className="calc-lines">
          {charges.map((c, i) => (
            <div key={c.id} className="calc-line calc-charge-line" role="group" aria-label={`Charge ${i + 1}`}>
              <label className="calc-field">
                <span className="calc-label">Charge</span>
                <input className="calc-input" value={c.label} onChange={(e) => updateCharge(c.id, 'label', e.target.value)} />
              </label>
              <label className="calc-field">
                <span className="calc-label">Amount</span>
                <input className="calc-input" type="number" inputMode="decimal" min="0" step="any" value={c.amount} onChange={(e) => updateCharge(c.id, 'amount', e.target.value)} />
              </label>
              <label className="calc-field">
                <span className="calc-label">Applies</span>
                <select className="calc-input" value={c.basis} onChange={(e) => updateCharge(c.id, 'basis', e.target.value)}>
                  <option value="unit">Per {cfg.unit}</option>
                  <option value="flat">Per shipment</option>
                </select>
              </label>
              <button type="button" className="calc-remove" onClick={() => setCharges((list) => list.filter((x) => x.id !== c.id))} aria-label={`Remove ${c.label || 'charge'}`}>
                Remove
              </button>
            </div>
          ))}
          <button type="button" className="calc-add" onClick={() => setCharges((list) => [...list, { id: chargeId++, label: '', basis: 'flat', amount: '' }])}>
            + Add a charge
          </button>
        </div>
        {currency !== 'INR' && (
          <div className="calc-grid">
            <NumberField label={`Exchange rate (1 ${currency} in ₹)`} value={fx} onChange={setFx} suffix="₹" hint="Optional, to see the total in rupees" />
          </div>
        )}
      </CalcInputs>

      <Results isEmpty={!hasResult} empty={`Enter the shipment and a ${cfg.rateLabel.toLowerCase()} to see the total.`}>
        <div className="calc-stats">
          <Stat highlight label="Estimated total" value={money(result.total)} detail={inr ? `≈ ${fmtMoney(inr, 'INR')}` : null} />
          <Stat label="Chargeable quantity" value={fmt(quantity, 2)} unit={cfg.unit} />
          <Stat label={`Cost per ${cfg.unit}`} value={money(quantity ? result.total / quantity : 0)} />
        </div>
        <Breakdown
          rows={[
            [result.minimumApplied ? 'Base freight (minimum charge)' : `Base freight (${fmt(quantity, 2)} × ${money(num(baseRate))})`, money(result.base)],
            ...result.lines.map((l) => [`${l.label}${l.basis === 'unit' ? ` (per ${cfg.unit})` : ''}`, money(l.total)]),
          ]}
          total={['Total', money(result.total)]}
        />
      </Results>
    </CalculatorLayout>
  );
}
