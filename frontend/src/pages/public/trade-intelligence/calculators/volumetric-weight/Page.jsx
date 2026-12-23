import { useMemo, useState } from 'react';
import CalculatorLayout from '../shared/CalculatorLayout';
import CartonLines from '../shared/CartonLines';
import { newCartonLine } from '../shared/cartonLine';
import { CalcInputs, Segmented, NumberField, Results, Stat, PanelTitle } from '../shared/CalcUI';
import { cartonTotals, chargeableWeight, revenueTons, VOLUMETRIC_DIVISORS, fmt, num } from '../shared/calc';
import { Plane, Truck, Ship, Package } from 'lucide-react';
import { CompareCards, ConceptGrid, FormulaFlow } from '../../references/shared/Explainers';

const PATH = '/tools/volumetric-weight';

const MODES = [
  ...VOLUMETRIC_DIVISORS.map((d) => ({ value: d.id, label: d.label })),
  { value: 'sea', label: 'Sea LCL (W/M)' },
  { value: 'custom', label: 'Custom divisor' },
];

export default function VolumetricWeightPage() {
  const [mode, setMode] = useState('air');
  const [customDivisor, setCustomDivisor] = useState('5000');
  const [lengthUnit, setLengthUnit] = useState('cm');
  const [weightUnit, setWeightUnit] = useState('kg');
  const [lines, setLines] = useState(() => [newCartonLine()]);

  const totals = useMemo(() => cartonTotals(lines, { lengthUnit, weightUnit }), [lines, lengthUnit, weightUnit]);
  const preset = VOLUMETRIC_DIVISORS.find((d) => d.id === mode);
  const divisor = preset ? preset.divisor : num(customDivisor);
  const air = chargeableWeight({ cbm: totals.cbm, actualKg: totals.weightKg, divisor, roundStep: preset?.roundStep ?? 0 });
  const sea = revenueTons(totals.cbm, totals.weightKg);
  const hasResult = totals.cbm > 0 || totals.weightKg > 0;

  return (
    <CalculatorLayout
      path={PATH}
      subtitle="Find the chargeable weight of a shipment: the greater of its actual weight and its volumetric (dimensional) weight."
      explainerSubtitle="Carriers bill light, bulky cargo by the space it takes. They charge whichever is higher: actual or volumetric weight."
      explainer={
        <>
          <FormulaFlow
            title="Worked example: one 60 × 40 × 50 cm carton by air"
            terms={[
              { value: '120,000', label: 'cm³', sub: '60 × 40 × 50', tone: 'teal' },
              { value: '6,000', label: 'Air divisor', sub: 'IATA standard', tone: 'blue' },
            ]}
            ops={['÷']}
            result={{ value: '20 kg', label: 'Volumetric weight' }}
          />
          <CompareCards
            vs="vs"
            items={[
              { kicker: 'On the scale', code: '12 kg', title: 'Actual gross weight', tone: 'teal', rows: [['Measured', 'Weighed with packing'], ['Billed?', 'No, it is lower']] },
              { kicker: 'Space it takes', code: '20 kg', title: 'Volumetric weight', tone: 'violet', rows: [['Measured', 'L × W × H ÷ 6,000'], ['Billed?', 'Yes: 20 kg is charged']] },
            ]}
          />
          <ConceptGrid columns={2} items={[
            { icon: Plane, title: 'Air cargo: divisor 6,000', text: '1 CBM counts as 166.67 kg. Chargeable weight is rounded up to the next 0.5 kg.' },
            { icon: Package, title: 'Express and courier: usually 5,000', text: '1 CBM counts as 200 kg. Some services use other divisors, so check your contract.' },
            { icon: Ship, title: 'Sea LCL: revenue tons', text: 'The greater of the volume in CBM and the weight in tonnes, with a minimum of 1.' },
            { icon: Truck, title: 'Road: varies by carrier', text: 'Use your carrier’s figure as a custom divisor in the calculator.' },
          ]} />
        </>
      }
      faqs={[
        { q: 'Why is my chargeable weight higher than the scale weight?', a: 'Because the cargo is bulky for its weight. Reducing carton size, removing empty space or palletising more tightly lowers the volumetric weight.' },
        { q: 'Do I enter the weight of one carton or all of them?', a: 'One carton. The calculator multiplies by the number of cartons on each line.' },
        { q: 'Is the chargeable weight what I will be billed?', a: 'It is the weight your rate per kg is applied to. Minimum charges, fuel and security surcharges and local fees are added on top. The Freight Cost Estimator can build that up.' },
      ]}
      cta={{ title: 'Know your chargeable weight? Get live air rates.', text: 'Send an RFQ and compare air freight quotes from verified carriers in one place.' }}
    >
      <CalcInputs>
        <PanelTitle>Mode and units</PanelTitle>
        <Segmented label="Shipping by" value={mode} onChange={setMode} options={MODES} />
        <div className="calc-grid">
          {mode === 'custom' && (
            <NumberField label="Divisor" hint="cm³ per kg, from your carrier" value={customDivisor} onChange={setCustomDivisor} suffix="cm³/kg" />
          )}
          <Segmented label="Dimensions in" value={lengthUnit} onChange={setLengthUnit} options={[{ value: 'cm', label: 'cm' }, { value: 'in', label: 'inches' }, { value: 'm', label: 'm' }]} />
          <Segmented label="Weight in" value={weightUnit} onChange={setWeightUnit} options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} />
        </div>

        <PanelTitle>Your cartons</PanelTitle>
        <CartonLines lines={lines} onChange={setLines} lengthUnit={lengthUnit} weightUnit={weightUnit} />
      </CalcInputs>

      <Results isEmpty={!hasResult} empty="Enter carton dimensions, quantity and weight to see the chargeable weight.">
        {mode === 'sea' ? (
          <>
            <div className="calc-stats">
              <Stat highlight label="Chargeable" value={fmt(sea.wm, 3)} unit="RT (W/M)" detail={sea.basis === 'volume' ? 'Charged by volume' : 'Charged by weight'} />
              <Stat label="Volume" value={fmt(totals.cbm, 3)} unit="CBM" />
              <Stat label="Weight" value={fmt(totals.weightKg / 1000, 3)} unit="tonnes" />
            </div>
            {totals.cbm < 1 && totals.weightKg < 1000 && <p className="calc-callout">Most LCL services charge a minimum of 1 revenue ton, so small shipments are billed as 1 RT.</p>}
          </>
        ) : divisor > 0 ? (
          <>
            <div className="calc-stats">
              <Stat highlight label="Chargeable weight" value={fmt(air.chargeableKg, 1)} unit="kg" detail={air.basis === 'volume' ? 'Charged by volume' : air.basis === 'weight' ? 'Charged by actual weight' : null} />
              <Stat label="Volumetric weight" value={fmt(air.volumetricKg, 2)} unit="kg" detail={`Divisor ${fmt(divisor, 0)}`} />
              <Stat label="Actual weight" value={fmt(air.actualKg, 2)} unit="kg" />
              <Stat label="Volume" value={fmt(totals.cbm, 3)} unit="CBM" />
            </div>
            {air.basis === 'volume' && air.actualKg > 0 && (
              <p className="calc-callout calc-callout--warn">
                Your cargo is billed {fmt(air.volumetricKg / air.actualKg, 1)}× its actual weight. Smaller or fuller cartons would lower the cost.
              </p>
            )}
          </>
        ) : (
          <p className="calc-empty">Enter your carrier's divisor to calculate volumetric weight.</p>
        )}
      </Results>
    </CalculatorLayout>
  );
}
