import { useCallback, useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import toast from 'react-hot-toast';
import { Plane, RefreshCw, Loader2, AlertTriangle } from 'lucide-react';
import api from '../../../services/api';
import { rfqService } from '../../../services/rfqService';
import './AirOffersPanel.css';

// Same default as the ocean rate table: 20% on top of the airline's price; the user can change it.
const DEFAULT_MARGIN = 1.2;

const money = (n, cur = 'USD') => new Intl.NumberFormat(undefined, { style: 'currency', currency: cur, maximumFractionDigits: 2 }).format(n);
const when = (iso) => new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const hours = (o) => (o.departs && o.arrives ? (new Date(o.arrives) - new Date(o.departs)) / 3600000 : 0);
const transit = (o) => { const h = hours(o); return h < 24 ? `${Math.round(h)} h` : `${Math.floor(h / 24)} d ${Math.round(h % 24)} h`; };
const isCard = (o) => o.source === 'RATE_CARD';
const breakLabel = (b) => (b === 'N' ? 'under 45 kg rate' : `${b}+ kg rate`);

export default function AirOffersPanel({ rfq, onAdded }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [sell, setSell] = useState('');
  const [sending, setSending] = useState(false);

  const fetchOffers = useCallback(() => api.get(`/api/v1/rfqs/${rfq.id}/air-offers`)
    .then((res) => {
      const d = res?.data ?? res;
      setData(d);
      setError('');
      if (d?.offers?.length) {
        setSelected(0);
        setSell((d.offers[0].total * DEFAULT_MARGIN).toFixed(2));
      }
    })
    .catch((e) => {
      setData(null);
      setError(e?.message || 'Could not load airline offers.');
    })
    .finally(() => setLoading(false)), [rfq.id]);

  const load = () => { setLoading(true); fetchOffers(); };

  useEffect(() => { fetchOffers(); }, [fetchOffers]);

  const pick = (i) => {
    setSelected(i);
    setSell((data.offers[i].total * DEFAULT_MARGIN).toFixed(2));
  };

  const offer = selected !== null ? data?.offers?.[selected] : null;
  const sellNum = parseFloat(sell);
  const sellOk = offer && sellNum > offer.total;

  const addQuote = async () => {
    if (!sellOk) return;
    setSending(true);
    try {
      const kgText = `${Number(data.chargeable_weight_kg).toLocaleString()} kg`;
      const route = isCard(offer)
        ? `From your rate card: ${money(offer.rate_per_kg, offer.currency)}/kg (${breakLabel(offer.weight_break)}) on ${kgText}, plus ${money(offer.surcharges || 0, offer.currency)} fuel and security`
        : `${offer.flights.join(' + ')} ${offer.via ? `via ${offer.via}` : 'direct'} · ${money(offer.rate_per_kg, offer.currency)}/kg on ${kgText}`;
      await rfqService.createQuote(rfq.id, {
        carrier_name: offer.airline,
        currency: offer.currency,
        buy_price: offer.total,
        sell_price: sellNum,
        transit_time_days: isCard(offer) ? undefined : Math.max(1, Math.ceil(hours(offer) / 24)),
        etd: offer.departs || undefined,
        eta: offer.arrives || undefined,
        valid_until: offer.valid_until,
        notes: data.simulated && !isCard(offer) ? `${route}. Simulated offer (development only).` : route,
      });
      toast.success(`${offer.airline} added as a carrier quote`);
      onAdded?.();
    } catch (e) {
      toast.error(e?.message || 'Could not add the quote.');
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="aop" aria-labelledby="aop-title">
      <div className="aop-head">
        <div>
          <h4 id="aop-title"><Plane size={16} aria-hidden="true" /> Airline offers</h4>
          {data && <p>{rfq.origin} → {rfq.destination} · {Number(data.chargeable_weight_kg).toLocaleString()} kg chargeable · cheapest first</p>}
        </div>
        <button type="button" className="aop-btn" onClick={load} disabled={loading}>
          <RefreshCw size={14} aria-hidden="true" /> Refresh
        </button>
      </div>

      {data?.simulated && (
        <p className="aop-sim" role="note">
          <AlertTriangle size={15} aria-hidden="true" /> Offers tagged Simulated are for testing (development only): their flights and prices are made up. Offers tagged Your rate card come from your own air rate cards.
        </p>
      )}

      {loading && <p className="aop-muted"><Loader2 size={15} className="aop-spin" aria-hidden="true" /> Getting airline offers…</p>}
      {!loading && error && <p className="aop-error" role="alert">{error}</p>}

      {!loading && data?.offers?.length > 0 && (
        <>
          <ul className="aop-list" role="radiogroup" aria-label="Airline offers">
            {data.offers.map((o, i) => (
              <li key={isCard(o) ? `card-${o.rate_card_id}` : `${o.airline_code}-${o.flights.join('-')}`}>
                <label className={`aop-offer${selected === i ? ' is-selected' : ''}`}>
                  <input type="radio" name="air-offer" checked={selected === i} onChange={() => pick(i)} />
                  <span className="aop-airline">
                    <strong>{o.airline}</strong>
                    {isCard(o)
                      ? <span>{breakLabel(o.weight_break)} · valid until {new Date(o.valid_until).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })}</span>
                      : <span>{o.flights.join(' + ')} · {o.via ? `via ${o.via}` : 'Direct'}</span>}
                  </span>
                  <span className="aop-times">
                    {isCard(o) ? (
                      <>
                        <span className="aop-source aop-source-card">Your rate card</span>
                        <span className="aop-muted">Book the flight with the airline</span>
                      </>
                    ) : (
                      <>
                        <span>{when(o.departs)}</span>
                        <span className="aop-muted">{transit(o)} in transit{data.simulated ? ' · Simulated' : ''}</span>
                      </>
                    )}
                  </span>
                  <span className="aop-price">
                    <strong>{money(o.total, o.currency)}</strong>
                    <span className="aop-muted">{money(o.rate_per_kg, o.currency)}/kg{isCard(o) && o.surcharges ? ' + surcharges' : ''}</span>
                  </span>
                  {i === 0 && <span className="aop-tag">Cheapest</span>}
                </label>
              </li>
            ))}
          </ul>

          {offer && (
            <div className="aop-approve">
              <label>
                Your price to the customer ({offer.currency})
                <input type="number" min="0" step="0.01" value={sell} onChange={(e) => setSell(e.target.value)} aria-describedby="aop-margin" />
              </label>
              <p id="aop-margin" className={sellOk ? 'aop-muted' : 'aop-field-error'}>
                {sellOk
                  ? `Airline price ${money(offer.total, offer.currency)} · margin ${money(sellNum - offer.total, offer.currency)} (${(((sellNum - offer.total) / sellNum) * 100).toFixed(1)}%)`
                  : `Must be more than the airline price, ${money(offer.total, offer.currency)}.`}
              </p>
              <button type="button" className="aop-btn aop-btn-primary" onClick={addQuote} disabled={!sellOk || sending}>
                {sending && <Loader2 size={14} className="aop-spin" aria-hidden="true" />} Add as carrier quote
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

AirOffersPanel.propTypes = {
  rfq: PropTypes.shape({ id: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired, origin: PropTypes.string, destination: PropTypes.string }).isRequired,
  onAdded: PropTypes.func,
};
