import { useMemo, useState } from 'react';
import CalculatorLayout from '../shared/CalculatorLayout';
import { CalcInputs, Segmented, NumberField, Checkbox, Results, Stat, PanelTitle } from '../shared/CalcUI';
import { CONTAINERS, containerVolume, cartonsPerContainer, toMetres, toKg, num, fmt } from '../shared/calc';
import { LayoutGrid, RotateCw, Scale, Boxes, Wind, ArrowUp } from 'lucide-react';
import { ConceptGrid, StatStrip, StepFlow } from '../../references/shared/Explainers';

const PATH = '/tools/container-load';

export default function ContainerLoadPage() {
  const [lengthUnit, setLengthUnit] = useState('cm');
  const [weightUnit, setWeightUnit] = useState('kg');
  const [carton, setCarton] = useState({ length: '', width: '', height: '', weight: '' });
  const [quantity, setQuantity] = useState('');
  const [upright, setUpright] = useState(true);
  const [selected, setSelected] = useState('40HC');

  const set = (key) => (value) => setCarton((c) => ({ ...c, [key]: value }));

  const results = useMemo(() => {
    const dims = {
      length: toMetres(carton.length, lengthUnit),
      width: toMetres(carton.width, lengthUnit),
      height: toMetres(carton.height, lengthUnit),
      weightKg: toKg(carton.weight, weightUnit),
    };
    const cartonCbm = dims.length * dims.width * dims.height;
    return CONTAINERS.map((container) => {
      const fit = cartonsPerContainer(container, dims, { upright });
      const qty = Math.floor(num(quantity));
      return {
        container,
        fit,
        utilisation: fit.count ? (fit.count * cartonCbm) / containerVolume(container) : 0,
        loadKg: fit.count * dims.weightKg,
        containersNeeded: qty && fit.count ? Math.ceil(qty / fit.count) : null,
      };
    });
  }, [carton, lengthUnit, weightUnit, upright, quantity]);

  const current = results.find((r) => r.container.id === selected);
  const hasDims = num(carton.length) && num(carton.width) && num(carton.height);
  const tooBig = hasDims && results.every((r) => r.fit.byVolume === 0);

  return (
    <CalculatorLayout
      path={PATH}
      subtitle="See how many cartons of one size fit in a 20ft, 40ft or 40ft High Cube container, and how many containers your order needs."
      note="Container dimensions and payloads are typical figures for standard dry containers. They vary by manufacturer, and road weight limits at origin or destination can be lower than the container's payload."
      explainerTitle="How the planner fills a container"
      explainerSubtitle="Three steps run every time you change a number."
      explainer={
        <>
          <StepFlow steps={[
            { icon: LayoutGrid, title: 'Stack in a grid', text: 'Cartons are placed in straight rows along the length, width and height of the container.' },
            { icon: RotateCw, title: 'Try every turn', text: 'All six ways of turning the carton are tried, and the arrangement that fits the most wins.' },
            { icon: Scale, title: 'Check the payload', text: 'The total weight is checked against the container’s typical payload, so heavy cargo “weighs out” before it fills up.' },
          ]} />
          <StatStrip items={[
            { value: '6', label: 'Orientations tried' },
            { value: '2', label: 'With “keep upright” ticked' },
            { value: '85–90%', label: 'Realistic share of the result' },
            { value: '3', label: 'Container sizes compared' },
          ]} />
          <ConceptGrid columns={3} items={[
            { icon: ArrowUp, title: 'This way up', text: <>Ticking <em>keep cartons upright</em> only lets a carton turn on its base, for goods marked “this way up”.</> },
            { icon: Boxes, title: 'Mixed loads do better', text: 'Real loaders mix orientations to fill gaps, so a skilled stuffing can beat the simple grid.' },
            { icon: Wind, title: 'Leave room', text: 'Dunnage, lashing and airflow take space. Plan to use about 85–90% of the result.' },
          ]} />
        </>
      }
      faqs={[
        { q: 'What are the inside dimensions of a container?', a: <p>Typical figures: 20ft standard 5.90 × 2.35 × 2.39 m (about 33 CBM); 40ft standard 12.03 × 2.35 × 2.39 m (about 68 CBM); 40ft High Cube 12.03 × 2.35 × 2.70 m (about 76 CBM). Door openings are slightly smaller than the inside.</p> },
        { q: 'Why is my count limited by weight?', a: 'Dense goods such as tiles, metal parts or liquids reach the container payload before they fill the space. A 20ft container often carries heavy cargo more economically than a 40ft for this reason.' },
        { q: 'Can I mix carton sizes?', a: 'This planner handles one carton size. For mixed cartons, add up the volume with the CBM Calculator and compare it with a container’s practical capacity.' },
      ]}
      cta={{ title: 'Ready to book the container?', text: 'Send an FCL RFQ and compare live container rates from verified carriers.' }}
    >
      <CalcInputs>
        <PanelTitle>Your carton</PanelTitle>
        <div className="calc-grid">
          <Segmented label="Dimensions in" value={lengthUnit} onChange={setLengthUnit} options={[{ value: 'cm', label: 'cm' }, { value: 'mm', label: 'mm' }, { value: 'in', label: 'inches' }]} />
          <Segmented label="Weight in" value={weightUnit} onChange={setWeightUnit} options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} />
        </div>
        <div className="calc-grid">
          <NumberField label="Length" value={carton.length} onChange={set('length')} suffix={lengthUnit} />
          <NumberField label="Width" value={carton.width} onChange={set('width')} suffix={lengthUnit} />
          <NumberField label="Height" value={carton.height} onChange={set('height')} suffix={lengthUnit} />
          <NumberField label="Weight per carton" value={carton.weight} onChange={set('weight')} suffix={weightUnit} hint="Optional" />
          <NumberField label="Cartons to ship" value={quantity} onChange={setQuantity} suffix="pcs" step="1" hint="Optional" />
        </div>
        <Checkbox label="Keep cartons upright (this way up)" checked={upright} onChange={setUpright} />
      </CalcInputs>

      <Results isEmpty={!hasDims} empty="Enter the carton's length, width and height to see how many fit.">
        {tooBig ? (
          <p className="calc-callout calc-callout--warn">This carton is larger than the inside of a standard container in every orientation{upright ? ' that keeps it upright' : ''}. It may need an open-top or flat-rack container.</p>
        ) : (
          <>
            <Segmented
              label="Container"
              value={selected}
              onChange={setSelected}
              options={CONTAINERS.map((c) => ({ value: c.id, label: c.name }))}
            />
            <div className="calc-stats">
              <Stat highlight label="Cartons per container" value={fmt(current.fit.count, 0)} detail={current.fit.limitedBy === 'weight' ? 'Limited by payload' : current.fit.limitedBy === 'space' ? 'Limited by space' : null} />
              <Stat label="Space used" value={fmt(current.utilisation * 100, 0)} unit="%" detail={`of ${fmt(containerVolume(current.container), 1)} CBM`} />
              {current.loadKg > 0
                ? <Stat label="Cargo weight" value={fmt(current.loadKg, 0)} unit="kg" detail={`Payload ${fmt(current.container.payloadKg, 0)} kg`} />
                : <Stat label="Cargo weight" value="—" detail="Add a carton weight to check the payload" />}
              {current.containersNeeded && <Stat label="Containers needed" value={fmt(current.containersNeeded, 0)} detail={`for ${fmt(num(quantity), 0)} cartons`} />}
            </div>
            <div className="calc-container-bar" aria-hidden="true">
              <div className="calc-container-fill" style={{ width: `${Math.min(100, current.utilisation * 100)}%` }} />
            </div>
            {current.fit.layout && (
              <p className="calc-callout">
                Best arrangement: {current.fit.layout.along} along × {current.fit.layout.across} across × {current.fit.layout.high} high
                {current.fit.limitedBy === 'weight' && `, but the payload limit stops at ${fmt(current.fit.count, 0)} cartons`}.
              </p>
            )}
            <table className="calc-breakdown">
              <caption>All containers</caption>
              <tbody>
                {results.map((r) => (
                  <tr key={r.container.id}>
                    <th scope="row">{r.container.name}</th>
                    <td>
                      {fmt(r.fit.count, 0)} cartons · {fmt(r.utilisation * 100, 0)}% space
                      {r.containersNeeded ? ` · ${r.containersNeeded} needed` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </Results>
    </CalculatorLayout>
  );
}
