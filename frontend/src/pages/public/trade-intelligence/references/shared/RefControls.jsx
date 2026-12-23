import PropTypes from 'prop-types';
import { Search, X } from 'lucide-react';

/** Search box used at the top of each reference list. */
export function RefSearch({ value, onChange, placeholder, label }) {
  return (
    <label className="ref-search">
      <Search size={20} aria-hidden="true" />
      <span className="ref-sr">{label}</span>
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete="off" />
      {value && (
        <button type="button" className="ref-search-clear" onClick={() => onChange('')} aria-label="Clear search">
          <X size={18} aria-hidden="true" />
        </button>
      )}
    </label>
  );
}

RefSearch.propTypes = { value: PropTypes.string.isRequired, onChange: PropTypes.func.isRequired, placeholder: PropTypes.string, label: PropTypes.string.isRequired };

/** Row of filter pills. options: [{ id, label, count? }] */
export function RefFilters({ options, value, onChange, label }) {
  return (
    <div className="ref-filters" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" className={`ref-filter${value === o.id ? ' is-active' : ''}`} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
          {o.label}
          {o.count != null && <span className="ref-filter-count">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

RefFilters.propTypes = {
  options: PropTypes.arrayOf(PropTypes.shape({ id: PropTypes.string.isRequired, label: PropTypes.string.isRequired, count: PropTypes.number })).isRequired,
  value: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
  label: PropTypes.string.isRequired,
};

/** "Showing 12 of 90" line plus the empty state. */
export function RefCount({ shown, total, noun }) {
  return (
    <p className="ref-count" aria-live="polite">
      Showing <strong>{shown}</strong> of {total} {noun}
    </p>
  );
}

RefCount.propTypes = { shown: PropTypes.number.isRequired, total: PropTypes.number.isRequired, noun: PropTypes.string.isRequired };

export function RefEmpty({ children }) {
  return <div className="ref-empty">{children}</div>;
}

RefEmpty.propTypes = { children: PropTypes.node.isRequired };
