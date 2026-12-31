import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import useFloatingList from './useFloatingList';

// A styled dropdown for a short, fixed list of choices, matching AirlineCombobox.
// The browser's own <select> list renders dark and system-styled, so it is not used here.
export default function ChoiceSelect({ value, onChange, options, className = '', ariaLabel, testId }) {
  const listId = useId();
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const btnRef = useRef(null);
  const current = options.find((o) => o.value === value);
  const close = useCallback(() => setOpen(false), []);
  const listStyle = useFloatingList(btnRef, open, close);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const show = () => { setActive(Math.max(0, options.findIndex((o) => o.value === value))); setOpen(true); };
  const pick = (o) => { onChange(o.value); setOpen(false); };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { show(); return; }
      setActive((i) => (e.key === 'ArrowDown' ? Math.min(i + 1, options.length - 1) : Math.max(i - 1, 0)));
    } else if ((e.key === 'Enter' || e.key === ' ') && open) { e.preventDefault(); pick(options[active]); }
    else if (e.key === 'Escape') setOpen(false);
  };

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        ref={btnRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-xs text-slate-800 focus:outline-none focus:border-indigo-500"
        data-testid={testId}
      >
        <span className="truncate">{current?.label ?? ''}</span>
        <ChevronDown size={15} aria-hidden="true" className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && listStyle && (
        <ul id={listId} role="listbox" style={listStyle} className="min-w-[12rem] overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {options.map((o, i) => (
            <li
              key={o.value}
              role="option"
              aria-selected={o.value === value}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(o)}
              onMouseEnter={() => setActive(i)}
              className={`flex items-center gap-2 px-3 py-2 text-xs cursor-pointer ${i === active ? 'bg-indigo-50' : ''} ${o.value === value ? 'font-semibold text-indigo-700' : 'text-slate-700'}`}
            >
              <span className="flex-1">{o.label}</span>
              {o.value === value && <Check size={14} aria-hidden="true" className="text-indigo-600" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
