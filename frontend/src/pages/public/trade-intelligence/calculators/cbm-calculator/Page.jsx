import { useMemo, useState } from 'react';
import CalculatorLayout from '../shared/CalculatorLayout';
import CartonLines from '../shared/CartonLines';
import { newCartonLine } from '../shared/cartonLine';
import { CalcInputs, Segmented, Results, Stat, Breakdown, PanelTitle } from '../shared/CalcUI';
import { cartonTotals, suggestContainer, fmt } from '../shared/calc';

const PATH = '/tools/cbm-calculator';

export default function CbmCalculatorPage() {
  const [lengthUnit, setLengthUnit] = useState('cm');
  const [weightUnit, setWeightUnit] = useState('kg');
  const [lines, setLines] = useState(() => [newCartonLine()]);

  const totals = useMemo(() => cartonTotals(lines, { lengthUnit, weightUnit }), [lines, lengthUnit, weightUnit]);
  const container = suggestContainer(totals.cbm, totals.weightKg);
  const hasResult = totals.cbm > 0;

  return (
    <CalculatorLayout
      path={PATH}
      subtitle="Work out the volume of your shipment in cubic metres (CBM) and cubic feet, carton by carton, and see which container it needs."
      explainer={
        <>
          <p>CBM is length × width × height, in metres, for one carton, multiplied by the number of cartons.</p>
          <code className="calc-formula">CBM = (L × W × H in metres) × number of cartons</code>
          <p>Enter dimensions in centimetres, millimetres, inches or feet and the calculator converts them. One cubic metre is about 35.31 cubic feet.</p>
          <p>Measure the outside of the packed carton, including any bulge, and round up to the next centimetre. Carriers measure the same way.</p>
        </>
      }
      faqs={[
        { q: 'Why does CBM matter?', a: 'Sea LCL freight is charged per CBM (or per 1,000 kg, whichever is greater), and CBM decides whether your cargo fits a 20ft or 40ft container. Air and courier use it to work out volumetric weight.' },
        { q: 'How much cargo fits in a container?', a: <p>A 20ft container holds about 33 CBM inside, but around 25–28 CBM is a realistic load once you allow for carton sizes and packing. A 40ft holds about 55–58 CBM and a 40ft High Cube about 65–68 CBM. Use the Container Load Planner for a carton-by-carton count.</p> },
        { q: 'When is LCL better than a full container?', a: 'It depends on the lane and current rates, but small shipments of a few CBM usually go LCL. As volume grows, compare the LCL total against a 20ft rate: past roughly half a container, FCL is often cheaper and faster.' },
        { q: 'Should I include pallets?', a: 'Yes. If cartons ship on pallets, enter the dimensions of the loaded pallet (including the pallet itself) as one line.' },
      ]}
      cta={{ title: 'Know your CBM? Get a real rate.', text: 'Send your shipment details as an RFQ and compare live LCL and FCL quotes from verified carriers.' }}
    >
      <CalcInputs>
        <PanelTitle>Your cartons</PanelTitle>
        <div className="calc-grid">
          <Segmented label="Dimensions in" value={lengthUnit} onChange={setLengthUnit} options={[{ value: 'cm', label: 'cm' }, { value: 'mm', label: 'mm' }, { value: 'in', label: 'inches' }, { value: 'ft', label: 'feet' }, { value: 'm', label: 'm' }]} />
          <Segmented label="Weight in" value={weightUnit} onChange={setWeightUnit} options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} />
        </div>
        <CartonLines lines={lines} onChange={setLines} lengthUnit={lengthUnit} weightUnit={weightUnit} />
      </CalcInputs>

      <Results isEmpty={!hasResult} empty="Enter carton dimensions and quantity to see the volume.">
        <div className="calc-stats">
          <Stat highlight label="Total volume" value={fmt(totals.cbm, 3)} unit="CBM" />
          <Stat label="Cubic feet" value={fmt(totals.cft, 2)} unit="CFT" />
          <Stat label="Cartons" value={fmt(totals.cartons, 0)} />
          <Stat label="Gross weight" value={fmt(totals.weightKg, 1)} unit="kg" detail={totals.weightKg ? `${fmt(totals.weightKg / 1000, 3)} tonnes` : 'Add weights to include'} />
        </div>
        {lines.length > 1 && (
          <Breakdown
            caption="By carton size"
            rows={totals.perLine.map((l, i) => [`Line ${i + 1} · ${l.qty} × ${fmt(l.unitCbm, 4)} CBM`, `${fmt(l.cbm, 3)} CBM`])}
          />
        )}
        <p className="calc-callout">
          {container
            ? <>This fits in one <strong>{container.name}</strong> container (practical load about {container.loadableCbm} CBM, payload up to {fmt(container.payloadKg, 0)} kg).{totals.cbm < 15 && ' At this volume, LCL is usually worth comparing too.'}</>
            : totals.cbm > 68
              ? <>This is more than one 40ft High Cube can practically hold, so you'll need more than one container. Try the Container Load Planner for an exact count.</>
              : <>The volume fits one container, but the weight is above a standard container's typical payload, so you'll need to split it across containers.</>}
        </p>
      </Results>
    </CalculatorLayout>
  );
}
