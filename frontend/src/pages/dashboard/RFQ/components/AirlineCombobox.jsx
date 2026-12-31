import { useCallback, useId, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import { AIRLINES, AIRLINE_CODES } from '../../../../utils/air';
import useFloatingList from './useFloatingList';

// Type an airline or pick one from the list under the field; picking also gives its IATA code.
// Any other name can still be typed, for airlines not on the list.
export default function AirlineCombobox({ value, onChange, onPick, required, testId }) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  const listStyle = useFloatingList(inputRef, open, close, 256);
  const q = value.trim().toLowerCase();
  const matches = AIRLINES.filter((a) => !q || a.toLowerCase().includes(q) || AIRLINE_CODES[a].toLowerCase() === q);
  const pick = (a) => { onPick(a, AIRLINE_CODES[a]); setOpen(false); };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((i) => Math.min(i + 1, matches.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter' && open && matches[active]) { e.preventDefault(); pick(matches[active]); }
    else if (e.key === 'Escape') setOpen(false);
  };

  return (
    <div className="relative">
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={open && matches.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        required={required}
        autoComplete="off"
        placeholder="Type or pick an airline"
        value={value}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(0); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        className="w-full pl-3 pr-9 py-2 border border-slate-300 rounded-lg text-xs focus:outline-none focus:border-indigo-500"
        data-testid={testId}
      />
      <ChevronDown size={15} aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
      {open && matches.length > 0 && listStyle && (
        <ul id={listId} role="listbox" style={listStyle} className="overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg" data-testid="airline-options">
          {matches.map((a, i) => (
            <li
              key={a}
              role="option"
              aria-selected={a === value}
              // keep focus in the field; pick on click so the release lands on the list, not the backdrop
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(a)}
              onMouseEnter={() => setActive(i)}
              className={`flex items-center gap-2.5 px-3 py-2 text-xs cursor-pointer ${i === active ? 'bg-indigo-50' : ''}`}
            >
              <span className="inline-flex h-6 w-8 shrink-0 items-center justify-center rounded bg-slate-100 font-mono text-[11px] font-bold text-slate-600">{AIRLINE_CODES[a]}</span>
              <span className="flex-1 font-medium text-slate-800">{a}</span>
              {a === value && <Check size={14} className="text-indigo-600" aria-hidden="true" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
