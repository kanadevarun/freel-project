import PropTypes from 'prop-types';

import { newCartonLine } from './cartonLine';

/** Editable list of carton lines: dimensions, quantity and weight per carton. */
export default function CartonLines({ lines, onChange, lengthUnit, weightUnit, showWeight = true }) {
  const update = (id, key, value) => onChange(lines.map((l) => (l.id === id ? { ...l, [key]: value } : l)));
  const remove = (id) => onChange(lines.filter((l) => l.id !== id));
  const columns = showWeight ? 'repeat(5, minmax(0, 1fr)) auto' : 'repeat(4, minmax(0, 1fr)) auto';

  const field = (line, key, label, suffix) => (
    <label className="calc-field">
      <span className="calc-label">{label}</span>
      <span className="calc-input-wrap">
        <input
          className="calc-input"
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={line[key]}
          onChange={(e) => update(line.id, key, e.target.value)}
        />
        {suffix && <span className="calc-suffix">{suffix}</span>}
      </span>
    </label>
  );

  return (
    <div className="calc-lines">
      {lines.map((line, index) => (
        <div key={line.id} className="calc-line calc-carton-line" style={{ gridTemplateColumns: columns }} aria-label={`Carton line ${index + 1}`} role="group">
          {field(line, 'length', 'Length', lengthUnit)}
          {field(line, 'width', 'Width', lengthUnit)}
          {field(line, 'height', 'Height', lengthUnit)}
          {field(line, 'qty', 'Cartons', 'pcs')}
          {showWeight && field(line, 'weight', 'Weight each', weightUnit)}
          <button type="button" className="calc-remove" onClick={() => remove(line.id)} disabled={lines.length === 1} aria-label={`Remove carton line ${index + 1}`}>
            Remove
          </button>
        </div>
      ))}
      <button type="button" className="calc-add" onClick={() => onChange([...lines, newCartonLine()])}>
        + Add another carton size
      </button>
    </div>
  );
}

CartonLines.propTypes = {
  lines: PropTypes.arrayOf(PropTypes.object).isRequired,
  onChange: PropTypes.func.isRequired,
  lengthUnit: PropTypes.string.isRequired,
  weightUnit: PropTypes.string,
  showWeight: PropTypes.bool,
};
