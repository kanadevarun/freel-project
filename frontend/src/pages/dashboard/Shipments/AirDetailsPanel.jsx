import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Plane, Pencil, Plus, Trash2, Loader2 } from 'lucide-react';
import { shipmentService } from '../../../services/shipmentService';
import { normalizeAwb } from '../../../utils/air';
import './AirDetailsPanel.css';

// datetime-local works in local time; the API speaks UTC ISO.
const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const fromLocalInput = (v) => (v ? new Date(v).toISOString() : undefined);
const fmt = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');

const emptyLeg = (from = '', to = '') => ({ flight_number: '', origin_airport: from, destination_airport: to, etd: '', eta: '' });

export default function AirDetailsPanel({ shipmentId, origin, destination, onSaved }) {
  const [details, setDetails] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    shipmentService.getAirDetails(shipmentId)
      .then((d) => { if (live) setDetails(d?.data ?? d); })
      .catch((e) => { if (live) setError(e?.message || 'Could not load air details.'); });
    return () => { live = false; };
  }, [shipmentId]);

  const startEdit = () => {
    setError('');
    const legs = details?.legs?.length ? details.legs : [emptyLeg(origin, destination)];
    setForm({
      mawb: details?.mawb || '',
      hawb: details?.hawb || '',
      legs: legs.map((l) => ({ ...l, etd: toLocalInput(l.etd), eta: toLocalInput(l.eta) })),
    });
  };

  const setLeg = (i, key, value) => setForm((f) => {
    const legs = f.legs.map((l, j) => (j === i ? { ...l, [key]: value } : l));
    // The next flight leaves from where this one lands, unless the user already chose otherwise.
    const next = legs[i + 1];
    if (key === 'destination_airport' && next && (next.origin_airport === '' || next.origin_airport === f.legs[i].destination_airport)) {
      legs[i + 1] = { ...next, origin_airport: value };
    }
    return { ...f, legs };
  });
  const addLeg = () => setForm((f) => {
    const last = f.legs[f.legs.length - 1];
    // A connection: the new flight leaves from where the last one now lands, and lands at the destination.
    const legs = [...f.legs.slice(0, -1), { ...last, destination_airport: '' }, emptyLeg('', last?.destination_airport || destination)];
    return { ...f, legs };
  });
  const removeLeg = (i) => setForm((f) => ({ ...f, legs: f.legs.filter((_, j) => j !== i) }));

  const mawbTyped = form?.mawb.trim();
  const mawbBad = mawbTyped && !normalizeAwb(mawbTyped);

  const save = async (e) => {
    e.preventDefault();
    if (mawbBad) return;
    setSaving(true);
    setError('');
    try {
      const res = await shipmentService.updateAirDetails(shipmentId, {
        mawb: form.mawb,
        hawb: form.hawb,
        legs: form.legs.map((l) => ({ ...l, etd: fromLocalInput(l.etd), eta: fromLocalInput(l.eta) })),
      });
      setDetails(res?.data ?? res);
      setForm(null);
      onSaved?.();
    } catch (err) {
      setError(err?.message || 'Could not save air details.');
    } finally {
      setSaving(false);
    }
  };

  const legs = details?.legs || [];
  const route = legs.length ? [legs[0].origin_airport, ...legs.map((l) => l.destination_airport)] : [];

  return (
    <section className="sd-panel adp" aria-labelledby="adp-title">
      <div className="adp-head">
        <div>
          <h3 id="adp-title" className="sd-panel-title"><Plane size={16} aria-hidden="true" /> Air waybills &amp; flights</h3>
          <p className="sd-panel-desc">Tracking uses the master air waybill (MAWB). Add each flight when the cargo connects.</p>
        </div>
        {!form && details && (
          <button type="button" className="adp-btn" onClick={startEdit}><Pencil size={14} aria-hidden="true" /> Edit</button>
        )}
      </div>

      {error && <p className="adp-error" role="alert">{error}</p>}

      {!form && details && (
        <div className="adp-view">
          <dl className="adp-awbs">
            <div><dt>MAWB</dt><dd>{details.mawb || <span className="adp-missing">Not added — tracking needs it</span>}</dd></div>
            <div><dt>HAWB</dt><dd>{details.hawb || <span className="adp-missing">Not added</span>}</dd></div>
          </dl>
          {route.length > 0 ? (
            <>
              <p className="adp-route" aria-label={`Route ${route.join(' to ')}`}>{route.join(' → ')}</p>
              <ol className="adp-legs">
                {legs.map((l, i) => (
                  <li key={`${l.flight_number}-${i}`}>
                    <strong>{l.flight_number}</strong>
                    <span>{l.origin_airport} → {l.destination_airport}</span>
                    <span className="adp-times">{l.etd || l.eta ? `${fmt(l.etd)} – ${fmt(l.eta)}` : 'Times not set'}</span>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <p className="adp-missing">No flight added yet.</p>
          )}
        </div>
      )}

      {form && (
        <form className="adp-form" onSubmit={save} noValidate>
          <div className="adp-row">
            <label>
              Master air waybill (MAWB)
              <input value={form.mawb} onChange={(e) => setForm({ ...form, mawb: e.target.value })} placeholder="157-12345675" aria-invalid={!!mawbBad} aria-describedby="adp-mawb-help" />
              <small id="adp-mawb-help" className={mawbBad ? 'adp-field-error' : ''}>
                {mawbBad ? '11 digits: 3-digit airline prefix and 8 digits whose last digit checks out.' : 'From the airline, e.g. 157-12345675.'}
              </small>
            </label>
            <label>
              House air waybill (HAWB)
              <input value={form.hawb} onChange={(e) => setForm({ ...form, hawb: e.target.value })} placeholder="Your own number, e.g. FGL/DEL-0042" />
              <small>Your own number for this customer's cargo.</small>
            </label>
          </div>

          <fieldset className="adp-legs-edit">
            <legend>Flights, in order</legend>
            {form.legs.map((l, i) => (
              <div className="adp-leg-row" key={i}>
                <span className="adp-leg-no" aria-hidden="true">{i + 1}</span>
                <label>Flight<input value={l.flight_number} onChange={(e) => setLeg(i, 'flight_number', e.target.value.toUpperCase())} placeholder="QR 557" /></label>
                <label>From<input value={l.origin_airport} maxLength={3} onChange={(e) => setLeg(i, 'origin_airport', e.target.value.toUpperCase())} placeholder="DEL" /></label>
                <label>To<input value={l.destination_airport} maxLength={3} onChange={(e) => setLeg(i, 'destination_airport', e.target.value.toUpperCase())} placeholder="DOH" /></label>
                <label>Departs<input type="datetime-local" value={l.etd} onChange={(e) => setLeg(i, 'etd', e.target.value)} /></label>
                <label>Arrives<input type="datetime-local" value={l.eta} onChange={(e) => setLeg(i, 'eta', e.target.value)} /></label>
                <button type="button" className="adp-icon-btn" onClick={() => removeLeg(i)} aria-label={`Remove flight ${i + 1}`}><Trash2 size={15} /></button>
              </div>
            ))}
            <button type="button" className="adp-btn adp-btn-ghost" onClick={addLeg} disabled={form.legs.length >= 6}><Plus size={14} aria-hidden="true" /> Add connecting flight</button>
          </fieldset>

          <div className="adp-actions">
            <button type="button" className="adp-btn adp-btn-ghost" onClick={() => { setForm(null); setError(''); }}>Cancel</button>
            <button type="submit" className="adp-btn adp-btn-primary" disabled={saving || !!mawbBad}>
              {saving ? <Loader2 size={14} className="adp-spin" aria-hidden="true" /> : null} Save
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

AirDetailsPanel.propTypes = {
  shipmentId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  origin: PropTypes.string,
  destination: PropTypes.string,
  onSaved: PropTypes.func,
};
