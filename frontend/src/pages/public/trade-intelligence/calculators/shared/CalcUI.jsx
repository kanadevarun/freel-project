import { useId } from 'react';
import PropTypes from 'prop-types';

/** Labelled form field. Pass a single input/select as children, or use NumberField. */
export function Field({ label, hint, children, wide = false }) {
  return (
    <div className={`calc-field ${wide ? 'calc-field--wide' : ''}`}>
      <label>
        <span className="calc-label">{label}</span>
        {children}
      </label>
      {hint && <span className="calc-hint">{hint}</span>}
    </div>
  );
}

Field.propTypes = { label: PropTypes.node.isRequired, hint: PropTypes.node, children: PropTypes.node.isRequired, wide: PropTypes.bool };

export function NumberField({ label, hint, value, onChange, suffix, step = 'any', min = 0, placeholder, wide }) {
  return (
    <Field label={label} hint={hint} wide={wide}>
      <span className="calc-input-wrap">
        <input
          className="calc-input"
          type="number"
          inputMode="decimal"
          min={min}
          step={step}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
        {suffix && <span className="calc-suffix">{suffix}</span>}
      </span>
    </Field>
  );
}

NumberField.propTypes = {
  label: PropTypes.node.isRequired,
  hint: PropTypes.node,
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  onChange: PropTypes.func.isRequired,
  suffix: PropTypes.node,
  step: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  min: PropTypes.number,
  placeholder: PropTypes.string,
  wide: PropTypes.bool,
};

export function SelectField({ label, hint, value, onChange, options, wide }) {
  return (
    <Field label={label} hint={hint} wide={wide}>
      <select className="calc-input" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </Field>
  );
}

SelectField.propTypes = {
  label: PropTypes.node.isRequired,
  hint: PropTypes.node,
  value: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
  options: PropTypes.arrayOf(PropTypes.shape({ value: PropTypes.string.isRequired, label: PropTypes.string.isRequired })).isRequired,
  wide: PropTypes.bool,
};

/** Segmented radio control for a small set of choices. */
export function Segmented({ label, value, onChange, options }) {
  const name = useId();
  return (
    <fieldset className="calc-segmented">
      <legend className="calc-label">{label}</legend>
      <div className="calc-segmented-options">
        {options.map((o) => (
          <label key={o.value} className={`calc-segment ${value === o.value ? 'is-active' : ''}`}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

Segmented.propTypes = {
  label: PropTypes.node.isRequired,
  value: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
  options: PropTypes.arrayOf(PropTypes.shape({ value: PropTypes.string.isRequired, label: PropTypes.node.isRequired })).isRequired,
};

export function Checkbox({ label, checked, onChange }) {
  return (
    <label className="calc-check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

Checkbox.propTypes = { label: PropTypes.node.isRequired, checked: PropTypes.bool.isRequired, onChange: PropTypes.func.isRequired };

/** Left-hand panel holding the calculator's inputs. */
export function CalcInputs({ children }) {
  return <div className="calc-inputs">{children}</div>;
}

CalcInputs.propTypes = { children: PropTypes.node.isRequired };

/** Right-hand results panel. Announces changes to screen readers. */
export function Results({ children, empty, isEmpty, title = 'Your result' }) {
  return (
    <div className={`calc-results ${isEmpty ? 'is-empty' : ''}`} aria-live="polite">
      <div className="calc-results-head">
        <span className="calc-results-dot" aria-hidden="true" />
        <h3>{title}</h3>
      </div>
      {isEmpty ? (
        <div className="calc-empty">
          <span className="calc-empty-icon" aria-hidden="true">🧮</span>
          <p>{empty}</p>
        </div>
      ) : (
        <div className="calc-results-body">{children}</div>
      )}
    </div>
  );
}

Results.propTypes = { children: PropTypes.node, empty: PropTypes.node, isEmpty: PropTypes.bool, title: PropTypes.string };

export function Stat({ label, value, unit, highlight = false, detail }) {
  return (
    <div className={`calc-stat ${highlight ? 'calc-stat--highlight' : ''}`}>
      <span className="calc-stat-label">{label}</span>
      <span className="calc-stat-value">
        {value}
        {unit && <small> {unit}</small>}
      </span>
      {detail && <span className="calc-stat-detail">{detail}</span>}
    </div>
  );
}

Stat.propTypes = { label: PropTypes.node.isRequired, value: PropTypes.node.isRequired, unit: PropTypes.node, highlight: PropTypes.bool, detail: PropTypes.node };

/** Two-column breakdown table: rows of [label, value], with an optional total row. */
export function Breakdown({ rows, total, caption }) {
  return (
    <table className="calc-breakdown">
      {caption && <caption>{caption}</caption>}
      <tbody>
        {rows.map(([label, value]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            <td>{value}</td>
          </tr>
        ))}
      </tbody>
      {total && (
        <tfoot>
          <tr>
            <th scope="row">{total[0]}</th>
            <td>{total[1]}</td>
          </tr>
        </tfoot>
      )}
    </table>
  );
}

Breakdown.propTypes = {
  rows: PropTypes.arrayOf(PropTypes.array).isRequired,
  total: PropTypes.array,
  caption: PropTypes.node,
};

/** Header row for a calculator panel. */
export function PanelTitle({ children, action }) {
  return (
    <div className="calc-panel-title">
      <h2>{children}</h2>
      {action}
    </div>
  );
}

PanelTitle.propTypes = { children: PropTypes.node.isRequired, action: PropTypes.node };
