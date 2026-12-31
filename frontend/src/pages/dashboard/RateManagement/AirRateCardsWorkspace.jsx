import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import { Download, FileUp, Plane, Plus, Trash2, X, Loader2, Info } from 'lucide-react';
import api from '../../../services/api';
import { parseRateSheet, TEMPLATE_CSV } from './airRateSheet';
import './AirRateCardsWorkspace.css';

const BREAKS = [['rate_normal', 'Under 45'], ['rate_45', '45+'], ['rate_100', '100+'], ['rate_300', '300+'], ['rate_500', '500+'], ['rate_1000', '1000+']];
const STATUSES = [['valid', 'Valid today'], ['expired', 'Expired'], ['', 'All']];

const rate = (v) => (v == null ? '—' : Number(v).toFixed(2));
// Card dates are calendar days (sent as midnight UTC): show and compare them as such.
const day = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const todayISO = () => new Date().toLocaleDateString('en-CA');
const isExpired = (iso) => String(iso).slice(0, 10) < todayISO();

const EMPTY_FORM = {
  airline_code: '', airline_name: '', origin_airport: '', destination_airport: '', currency: 'USD', min_charge: '',
  rate_normal: '', rate_45: '', rate_100: '', rate_300: '', rate_500: '', rate_1000: '', fuel_per_kg: '', security_per_kg: '',
  valid_from: '', valid_to: '', notes: '',
};

// Air buy rates by weight break, as airlines and their sales agents (GSAs) send them.
// Valid cards price air RFQs automatically under "Airline offers".
export default function AirRateCardsWorkspace() {
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ origin: '', destination: '', status: 'valid' });
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [problems, setProblems] = useState(null);
  const fileRef = useRef(null);

  // Loads without a spinner, so changing a filter updates the list in place.
  const fetchCards = useCallback(() => {
    const q = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
    api.get(`/api/v1/air-rate-cards${q ? `?${q}` : ''}`)
      .then((res) => { setCards(Array.isArray(res) ? res : res?.data || []); setError(''); })
      .catch((e) => setError(e?.message || 'Could not load rate cards.'))
      .finally(() => setLoading(false));
  }, [filters]);

  useEffect(() => { fetchCards(); }, [fetchCards]);
  const load = () => { setLoading(true); fetchCards(); };

  const setFilter = (k) => (e) => setFilters((f) => ({ ...f, [k]: k === 'status' ? e : e.target.value.toUpperCase().slice(0, 3) }));

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([TEMPLATE_CSV], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'air-rate-sheet-template.csv' });
    a.click();
    URL.revokeObjectURL(url);
  };

  const importFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProblems(null);
    const { cards: rows, missing } = parseRateSheet(await file.text());
    if (missing.length) {
      setProblems({ file: file.name, list: [{ row: 'Header', error: `missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}. Download the template to see the expected columns.` }] });
      return;
    }
    if (!rows.length) {
      toast.error('That file has no rate rows.');
      return;
    }
    try {
      const res = await api.post('/api/v1/air-rate-cards/import', { source: file.name, cards: rows });
      toast.success(`Imported ${res?.imported ?? rows.length} rate card${rows.length === 1 ? '' : 's'} from ${file.name}`);
      load();
    } catch (err) {
      const list = err?.details?.problems;
      if (list?.length) setProblems({ file: file.name, list });
      else toast.error(err?.message || 'Could not import the rate sheet.');
    }
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    const body = { ...form };
    ['min_charge', 'rate_normal', 'fuel_per_kg', 'security_per_kg'].forEach((k) => { body[k] = Number(body[k]) || 0; });
    BREAKS.slice(1).forEach(([k]) => { body[k] = body[k] === '' ? null : Number(body[k]); });
    if (!body.notes) delete body.notes;
    try {
      await api.post('/api/v1/air-rate-cards', body);
      toast.success('Rate card saved');
      setFormOpen(false);
      setForm(EMPTY_FORM);
      load();
    } catch (err) {
      toast.error(err?.message || 'Could not save the rate card.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (card) => {
    if (!window.confirm(`Delete the ${card.airline_name} rate card for ${card.origin_airport} → ${card.destination_airport}?`)) return;
    try {
      await api.delete(`/api/v1/air-rate-cards/${card.id}`);
      toast.success('Rate card deleted');
      load();
    } catch (err) {
      toast.error(err?.message || 'Could not delete the rate card.');
    }
  };

  const field = (k, label, props = {}) => (
    <label className="arc-field">
      <span>{label}</span>
      <input value={form[k]} onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))} {...props} />
    </label>
  );

  return (
    <section className="arc" aria-labelledby="arc-title">
      <div className="arc-intro">
        <span className="arc-intro-icon"><Plane size={20} aria-hidden="true" /></span>
        <div>
          <h2 id="arc-title">Air rate cards</h2>
          <p>Your airline buy rates by weight, from the rate sheets airlines and their sales agents (GSAs) send you. A valid card prices matching air RFQs automatically under <strong>Airline offers</strong>.</p>
        </div>
        <div className="arc-actions">
          <button type="button" className="arc-btn" onClick={downloadTemplate}><Download size={15} aria-hidden="true" /> Template</button>
          <button type="button" className="arc-btn" onClick={() => fileRef.current?.click()}><FileUp size={15} aria-hidden="true" /> Import rate sheet</button>
          <input ref={fileRef} type="file" accept=".csv,.txt,text/csv" hidden onChange={importFile} aria-label="Rate sheet CSV file" />
          <button type="button" className="arc-btn arc-btn-primary" onClick={() => setFormOpen(true)}><Plus size={15} aria-hidden="true" /> Add a rate card</button>
        </div>
      </div>

      <p className="arc-hint"><Info size={14} aria-hidden="true" /> Excel sheet? Save it as CSV (File → Save As → CSV), then import. Rates are per chargeable kg; the minimum charge is per shipment.</p>

      {problems && (
        <div className="arc-problems" role="alert">
          <div className="arc-problems-head">
            <strong>{problems.file}: nothing was imported. Fix these rows and import again.</strong>
            <button type="button" className="arc-icon-btn" onClick={() => setProblems(null)} aria-label="Close"><X size={16} /></button>
          </div>
          <ul>{problems.list.slice(0, 20).map((p) => <li key={`${p.row}-${p.error}`}>Row {p.row}: {p.error}</li>)}</ul>
          {problems.list.length > 20 && <p>…and {problems.list.length - 20} more.</p>}
        </div>
      )}

      <div className="arc-filters">
        <label className="arc-field arc-field-sm"><span>From</span><input value={filters.origin} onChange={setFilter('origin')} placeholder="BOM" /></label>
        <label className="arc-field arc-field-sm"><span>To</span><input value={filters.destination} onChange={setFilter('destination')} placeholder="DXB" /></label>
        <div className="arc-seg" role="group" aria-label="Show rate cards">
          {STATUSES.map(([v, label]) => (
            <button key={label} type="button" aria-pressed={filters.status === v} className={filters.status === v ? 'is-active' : ''} onClick={() => setFilter('status')(v)}>{label}</button>
          ))}
        </div>
      </div>

      <div className="arc-table-wrap">
        {loading ? (
          <p className="arc-muted"><Loader2 size={15} className="arc-spin" aria-hidden="true" /> Loading rate cards…</p>
        ) : error ? (
          <p className="arc-error" role="alert">{error}</p>
        ) : cards.length === 0 ? (
          <div className="arc-empty">
            <Plane size={28} aria-hidden="true" />
            <strong>No rate cards {filters.status === 'valid' ? 'valid today' : 'here'} yet</strong>
            <span>Import this week&apos;s rate sheet, or add one airline&apos;s rates by hand.</span>
          </div>
        ) : (
          <table className="arc-table">
            <thead>
              <tr>
                <th scope="col">Route</th>
                <th scope="col">Airline</th>
                <th scope="col" className="num">Min</th>
                {BREAKS.map(([k, label]) => <th key={k} scope="col" className="num">{label}</th>)}
                <th scope="col" className="num">Fuel + security /kg</th>
                <th scope="col">Valid</th>
                <th scope="col"><span className="sr-only">Delete</span></th>
              </tr>
            </thead>
            <tbody>
              {cards.map((c) => (
                <tr key={c.id} className={isExpired(c.valid_to) ? 'is-expired' : ''}>
                  <td><strong>{c.origin_airport} → {c.destination_airport}</strong></td>
                  <td>
                    <span className="arc-airline"><span className="arc-code">{c.airline_code}</span>{c.airline_name}</span>
                    {c.source && <span className="arc-sub">{c.source}</span>}
                  </td>
                  <td className="num">{rate(c.min_charge)}</td>
                  {BREAKS.map(([k]) => <td key={k} className="num">{rate(c[k])}</td>)}
                  <td className="num">{rate(Number(c.fuel_per_kg) + Number(c.security_per_kg))}</td>
                  <td>
                    <span className="arc-valid">{day(c.valid_from)} – {day(c.valid_to)}</span>
                    <span className="arc-sub">{c.currency}{isExpired(c.valid_to) ? ' · expired' : ''}</span>
                  </td>
                  <td><button type="button" className="arc-icon-btn" onClick={() => remove(c)} aria-label={`Delete ${c.airline_name} ${c.origin_airport} to ${c.destination_airport}`}><Trash2 size={15} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {formOpen && createPortal(
        <div className="arc-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && setFormOpen(false)}>
          <form className="arc-modal" onSubmit={save} aria-labelledby="arc-form-title">
            <div className="arc-modal-head">
              <h3 id="arc-form-title">Add an air rate card</h3>
              <button type="button" className="arc-icon-btn" onClick={() => setFormOpen(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <div className="arc-grid">
              {field('airline_code', 'Airline code', { required: true, maxLength: 3, placeholder: 'EK' })}
              {field('airline_name', 'Airline', { required: true, placeholder: 'Emirates SkyCargo' })}
              {field('origin_airport', 'From airport', { required: true, maxLength: 3, placeholder: 'BOM' })}
              {field('destination_airport', 'To airport', { required: true, maxLength: 3, placeholder: 'DXB' })}
              {field('currency', 'Currency', { required: true, maxLength: 3 })}
              {field('min_charge', 'Minimum charge', { type: 'number', min: 0, step: '0.01', placeholder: '75' })}
            </div>
            <fieldset className="arc-breaks">
              <legend>Rate per kg by weight</legend>
              {BREAKS.map(([k, label]) => field(k, k === 'rate_normal' ? `${label} kg (required)` : `${label} kg`, { type: 'number', min: 0, step: '0.01', required: k === 'rate_normal' }))}
            </fieldset>
            <div className="arc-grid">
              {field('fuel_per_kg', 'Fuel surcharge /kg', { type: 'number', min: 0, step: '0.01', placeholder: '0.85' })}
              {field('security_per_kg', 'Security surcharge /kg', { type: 'number', min: 0, step: '0.01', placeholder: '0.15' })}
              {field('valid_from', 'Valid from', { type: 'date', required: true })}
              {field('valid_to', 'Valid to', { type: 'date', required: true })}
            </div>
            {field('notes', 'Notes (optional)', { maxLength: 500 })}
            <div className="arc-modal-foot">
              <button type="button" className="arc-btn" onClick={() => setFormOpen(false)}>Cancel</button>
              <button type="submit" className="arc-btn arc-btn-primary" disabled={saving}>{saving && <Loader2 size={14} className="arc-spin" aria-hidden="true" />} Save rate card</button>
            </div>
          </form>
        </div>,
        document.body,
      )}
    </section>
  );
}
