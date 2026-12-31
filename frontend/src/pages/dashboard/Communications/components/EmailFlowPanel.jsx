import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Sparkles, User, FileText, Plane, Send, Loader2, ExternalLink, Link2, Plus, AlertTriangle, MessageSquareReply, Package, ArrowRight } from 'lucide-react';
import api from '../../../../services/api';
import { createLead } from '../../../../services/leadsService';
import { MARGIN, money, hours, parseEntities, companyFromEmail, tagOffers, quoteReplyText, quoteDetails, askMissingText, airlineUpdate } from '../emailFlow';
import { parseShipmentText } from '../../RFQ/utils/parseShipmentText';

const INTENT_TITLES = {
  SHIPMENT_UPDATE: 'Shipment update',
  RFQ_QUOTATION_RECEIVED: 'Carrier rates received',
  QUOTATION_ACCEPTED: 'Customer accepted the quote',
  QUOTATION_REJECTED: 'Customer declined the quote',
  PRICE_NEGOTIATION: 'Customer wants a better price',
  MORE_INFO_REQUESTED: 'Customer asked a question',
};

function Step({ done, icon: Icon, title, children, testId }) {
  return (
    <li className={`flow-step ${done ? 'is-done' : ''}`} data-testid={testId}>
      <span className="flow-step-mark" aria-hidden="true">{done ? <Check size={14} /> : <Icon size={14} />}</span>
      <div className="flow-step-body">
        <p className="flow-step-title">{title}{done && <span className="sr-only"> (done)</span>}</p>
        {children}
      </div>
    </li>
  );
}

function Chip({ href, label, onRemove }) {
  return (
    <span className="flow-chip">
      {/* An in-app link keeps the history, so the Back button returns to this email. */}
      <Link to={href}>{label} <ExternalLink size={11} aria-hidden="true" /></Link>
      {onRemove && <button type="button" className="flow-chip-x" onClick={onRemove} aria-label={`Unlink ${label}`}>×</button>}
    </span>
  );
}

// Airline status emails get their own steps: what happened, which shipment, what to do next.
function AirlineUpdatePanel({ update }) {
  const [found, setFound] = useState({ awb: null, shipment: undefined, error: '' });
  useEffect(() => {
    let live = true;
    api.get('/api/v1/shipments', { params: { search: update.awb, limit: 1, workspace: 'true' } })
      .then((r) => { if (live) setFound({ awb: update.awb, shipment: (r?.shipments || r?.data?.shipments || [])[0] || null, error: '' }); })
      .catch((e) => { if (live) setFound({ awb: update.awb, shipment: null, error: e?.message || 'Could not look up the shipment.' }); });
    return () => { live = false; };
  }, [update.awb]);
  const shipment = found.awb === update.awb ? found.shipment : undefined;
  const warn = update.event === 'Offloaded';

  return (
    <aside className="flow-panel" aria-label="LogisticsHQ steps for this email" data-testid="email-flow-panel">
      <header className="flow-panel-head">
        <span className="flow-brand"><Sparkles size={15} aria-hidden="true" /> LogisticsHQ</span>
        <span className={`flow-status ${warn ? 'flow-status-not-freight' : 'flow-status-update'}`}>{warn ? 'Needs action' : 'Airline update'}</span>
      </header>
      <ol className="flow-steps">
        <Step done icon={Plane} title={update.event} testId="flow-step-airline">
          <dl className="flow-facts">
            <dt>AWB</dt><dd>{update.awb}</dd>
            {update.flights.length > 0 && <><dt>{update.flights.length > 1 ? 'Flights' : 'Flight'}</dt><dd>{update.flights.join(warn ? ' → ' : ', ')}</dd></>}
            {update.route && <><dt>Route</dt><dd>{update.route}</dd></>}
          </dl>
        </Step>
        <Step done={!!shipment} icon={Package} title="Shipment" testId="flow-step-shipment">
          {shipment === undefined && <p className="flow-muted"><Loader2 size={13} className="spin" aria-hidden="true" /> Looking for AWB {update.awb}…</p>}
          {shipment && (
            <>
              <div className="flow-chips"><Chip href={`/dashboard/shipments/${shipment.id}`} label={shipment.shipment_number || `Shipment #${shipment.id}`} /></div>
              {shipment.customer_name && <p className="flow-muted">For {shipment.customer_name}</p>}
            </>
          )}
          {shipment === null && (
            <>
              <p className="flow-muted">{found.error || `No shipment has AWB ${update.awb} yet.`}</p>
              <Link className="flow-link" to="/dashboard/bookings">Open bookings <ArrowRight size={12} aria-hidden="true" /></Link>
            </>
          )}
        </Step>
        <Step done={false} icon={warn ? AlertTriangle : Send} title="Next step" testId="flow-step-next">
          <p className={warn ? 'flow-missing-title' : 'flow-muted'}>{update.next}</p>
        </Step>
      </ol>
    </aside>
  );
}

export default function EmailFlowPanel({
  thread, messages, mailboxEmail, insight, isTriaging, onTriage, onOpenRfqReview,
  leads = [], customers = [], rfqs = [], onLink, onAssociateLead, onRemove, onReply, onDraftQuotation,
}) {
  const [loaded, setLoaded] = useState({ rfqId: null, data: null, error: '' });
  const [creatingLead, setCreatingLead] = useState(false);
  const [leadError, setLeadError] = useState('');
  const rfqId = rfqs[0]?.rfq_id;

  useEffect(() => {
    if (!rfqId) return undefined;
    let live = true;
    api.get(`/api/v1/rfqs/${rfqId}/air-offers`)
      .then((d) => { if (live) setLoaded({ rfqId, data: d, error: '' }); })
      .catch((e) => { if (live) setLoaded({ rfqId, data: null, error: e?.message || 'Could not load airline prices.' }); });
    return () => { live = false; };
  }, [rfqId]);
  const offers = loaded.rfqId === rfqId ? loaded.data : null;
  const offerError = loaded.rfqId === rfqId ? loaded.error : '';

  const own = (m) => mailboxEmail && m.sender_email?.toLowerCase() === mailboxEmail.toLowerCase();
  const customerMsg = [...messages].reverse().find((m) => !own(m)) || messages[messages.length - 1];
  const lastIsOurs = messages.length > 0 && own(messages[messages.length - 1]);
  const e = parseEntities(insight);
  // The customer's own words fill what the email reader did not store (sizes, terms, dangerous goods).
  const customerText = messages.filter((m) => !own(m))
    .map((m) => m.body_text || (m.body_html || '').replace(/<[^>]+>/g, ' ') || m.body_snippet || '').join('\n');
  const { details: q, missing } = quoteDetails(e, parseShipmentText(`${thread.subject || ''}\n${customerText}`).data);
  const route = [e.origin || q.origin, e.destination || q.destination].filter(Boolean).join(' → ') || e.corridor || '';
  const notFreight = insight && insight.is_logistics_related === false;
  const isRequest = !!insight && !notFreight && (!insight.intent || insight.intent === 'RFQ_REQUEST');
  const otherTitle = INTENT_TITLES[insight?.intent] || 'Freight email';
  const hasCustomer = leads.length > 0 || customers.length > 0;
  const tagged = tagOffers(offers?.offers || []).slice(0, 3);
  const status = notFreight ? 'Not freight' : lastIsOurs && rfqId ? 'Quoted' : rfqId ? 'Pricing' : isRequest ? 'New request' : insight ? 'Update' : 'To review';

  const handleCreateLead = async () => {
    setCreatingLead(true);
    setLeadError('');
    try {
      const email = customerMsg?.sender_email || thread.sender_email || '';
      const company = e.shipper || e.company || companyFromEmail(email) || customerMsg?.sender_name || email;
      const res = await createLead({
        company_name: company,
        contact_name: customerMsg?.sender_name || undefined,
        email: email || undefined,
        source: 'EMAIL',
        notes: `From email: ${thread.subject || ''}`.trim(),
      });
      const id = res?.id ?? res?.data?.id;
      if (!id) throw new Error('The lead was not created.');
      await onAssociateLead(thread.id, id, company);
    } catch (err) {
      setLeadError(err?.message || 'Could not create the lead.');
    } finally {
      setCreatingLead(false);
    }
  };

  // An airline's status email is about a shipment, not a new quote.
  const update = !isRequest ? airlineUpdate(thread.subject, customerText) : null;
  if (update) return <AirlineUpdatePanel key={thread.id} update={update} />;

  const draftQuote = () => onReply(customerMsg, {
    prefilledBody: quoteReplyText({
      name: customerMsg?.sender_name?.split(' ')[0],
      route: route || 'your shipment',
      weightKg: offers?.chargeable_weight_kg,
      offers: tagged,
    }),
  });

  return (
    <aside className="flow-panel" aria-label="LogisticsHQ steps for this email" data-testid="email-flow-panel">
      <header className="flow-panel-head">
        <span className="flow-brand"><Sparkles size={15} aria-hidden="true" /> LogisticsHQ</span>
        <span className={`flow-status flow-status-${status.toLowerCase().replace(/\s/g, '-')}`}>{status}</span>
      </header>

      <ol className="flow-steps">
        <Step done={!!isRequest} icon={Sparkles} title={isRequest ? 'Quote request found' : notFreight ? 'Not a freight email' : insight ? otherTitle : 'Check this email'} testId="flow-step-request">
          {isRequest && (
            <>
              <dl className="flow-facts">
                {route && <><dt>Route</dt><dd>{route}</dd></>}
                {q.weight_kg && <><dt>Weight</dt><dd>{Number(q.weight_kg).toLocaleString()} kg</dd></>}
                {q.volume_cbm && <><dt>Volume</dt><dd>{q.volume_cbm} CBM{q.dimensions && !e.volume_cbm ? <span className="flow-fact-note"> from {q.dimensions}</span> : null}</dd></>}
                {q.pieces && <><dt>Pieces</dt><dd>{q.pieces}</dd></>}
                {q.commodity && <><dt>Cargo</dt><dd>{q.commodity}</dd></>}
                {q.ready_date && <><dt>Ready</dt><dd>{q.ready_date}</dd></>}
                {q.incoterms && <><dt>Incoterms</dt><dd>{q.incoterms}</dd></>}
                {typeof q.dangerous_goods === 'boolean' && <><dt>DG</dt><dd>{q.dangerous_goods ? 'Dangerous goods' : 'Not dangerous goods'}</dd></>}
              </dl>
              {missing.length > 0 ? (
                <div className="flow-missing" role="note" data-testid="flow-missing">
                  <p className="flow-missing-title"><AlertTriangle size={14} aria-hidden="true" /> Missing for a quote ({missing.length})</p>
                  <ul className="flow-missing-list">
                    {missing.map((m) => <li key={m.key}>{m.label}</li>)}
                  </ul>
                  {customerMsg && (
                    <button type="button" className="flow-btn flow-btn-warn" data-testid="flow-ask-missing"
                      onClick={() => onReply(customerMsg, { prefilledBody: askMissingText({ name: customerMsg?.sender_name?.split(' ')[0], route, missing }) })}>
                      <MessageSquareReply size={13} aria-hidden="true" /> Ask customer for these
                    </button>
                  )}
                </div>
              ) : (
                <p className="flow-complete" data-testid="flow-complete"><Check size={13} aria-hidden="true" /> Everything needed for a quote is here</p>
              )}
            </>
          )}
          {!insight && (
            <button type="button" className="flow-btn flow-btn-primary" onClick={onTriage} disabled={isTriaging}>
              {isTriaging ? <><Loader2 size={13} className="spin" aria-hidden="true" /> Reading…</> : 'Read this email for a quote request'}
            </button>
          )}
          {isRequest && onOpenRfqReview && !rfqId && <button type="button" className="flow-link" onClick={onOpenRfqReview}>See what was read</button>}
        </Step>

        <Step done={hasCustomer} icon={User} title="Customer" testId="flow-step-customer">
          {hasCustomer ? (
            <div className="flow-chips">
              {leads.map((l) => <Chip key={`l${l.lead_id}`} href={`/dashboard/leads?selectedLeadId=${l.lead_id}`} label={l.lead_name || `Lead #${l.lead_id}`} onRemove={onRemove && (() => onRemove(thread.id, 'LEAD', l.lead_id))} />)}
              {customers.map((c) => <Chip key={`c${c.customer_id}`} href={`/dashboard/customers/${c.customer_id}`} label={c.customer_name || `Customer #${c.customer_id}`} onRemove={onRemove && (() => onRemove(thread.id, 'CUSTOMER', c.customer_id))} />)}
            </div>
          ) : (
            <div className="flow-actions">
              <button type="button" className="flow-btn flow-btn-primary" onClick={handleCreateLead} disabled={creatingLead} data-testid="flow-create-lead">
                {creatingLead ? <Loader2 size={13} className="spin" aria-hidden="true" /> : <Plus size={13} aria-hidden="true" />} Create lead
              </button>
              <button type="button" className="flow-btn" onClick={() => onLink('LEAD')} data-testid="crm-link-record-btn"><Link2 size={13} aria-hidden="true" /> Link existing</button>
            </div>
          )}
          {leadError && <p className="flow-error" role="alert">{leadError}</p>}
        </Step>

        <Step done={!!rfqId} icon={FileText} title="RFQ" testId="flow-step-rfq">
          {rfqId ? (
            <Chip href={`/dashboard/rfqs/${rfqId}?tab=quotes`} label={`RFQ #${rfqId}`} onRemove={onRemove && (() => onRemove(thread.id, 'RFQ', rfqId))} />
          ) : (
            <div className="flow-actions">
              {isRequest && onOpenRfqReview && <button type="button" className="flow-btn flow-btn-primary" onClick={onOpenRfqReview}>Create RFQ</button>}
              <button type="button" className="flow-btn" onClick={() => onLink('RFQ')} data-testid="crm-convert-rfq-btn">Link existing RFQ</button>
            </div>
          )}
        </Step>

        <Step done={tagged.length > 0} icon={Plane} title="Airline prices" testId="flow-step-prices">
          {!rfqId && <p className="flow-muted">Shown once the email has an RFQ.</p>}
          {rfqId && !offers && !offerError && <p className="flow-muted"><Loader2 size={13} className="spin" aria-hidden="true" /> Getting prices…</p>}
          {offerError && <p className="flow-muted">{offerError}</p>}
          {offers && tagged.length === 0 && <p className="flow-muted">No airline prices for this route yet. Add a rate card in Rate Management.</p>}
          {tagged.length > 0 && (
            <ul className="flow-offers">
              {tagged.map((o) => (
                <li key={`${o.airline}-${o.total}`} className={`flow-offer${o.tag === 'Cheapest' ? ' is-best' : ''}`}>
                  <span className="flow-airline-logo" aria-hidden="true">{(o.airline_code || o.airline).slice(0, 2).toUpperCase()}</span>
                  <span className="flow-offer-head">
                    <strong className="flow-offer-name">{o.airline}</strong>
                    {o.tag && <em className={`flow-tag flow-tag-${o.tag.toLowerCase()}`}>{o.tag}</em>}
                  </span>
                  <span className="flow-offer-route">{o.via ? `via ${o.via}` : 'Direct'}{hours(o) < Infinity ? ` · ${Math.round(hours(o))} h` : ''}</span>
                  <strong className="flow-offer-sell" aria-label={`Your price ${money(o.total * MARGIN, o.currency)}`}>{money(o.total * MARGIN, o.currency)}</strong>
                  <span className="flow-offer-buy" title="Airline price, plus your margin">Airline {money(o.total, o.currency)} · +{Math.round((MARGIN - 1) * 100)}%</span>
                </li>
              ))}
            </ul>
          )}
          {offers?.simulated && <p className="flow-muted">Includes simulated test offers.</p>}
        </Step>

        <Step done={lastIsOurs && !!rfqId} icon={Send} title={lastIsOurs && rfqId ? 'Quote sent' : 'Quote reply'} testId="flow-step-reply">
          {tagged.length > 0 && !lastIsOurs && (
            <button type="button" className="flow-btn flow-btn-primary" onClick={draftQuote} data-testid="flow-draft-quote">Draft quote reply</button>
          )}
          {tagged.length === 0 && !lastIsOurs && !rfqId && <p className="flow-muted">Draft it once prices are in.</p>}
          {rfqId && !lastIsOurs && onDraftQuotation && (
            <button type="button" className="flow-btn" onClick={onDraftQuotation} data-testid="draft-quotation-email-btn">Draft from saved quotation</button>
          )}
          {lastIsOurs && <p className="flow-muted">Waiting for the customer to reply.</p>}
        </Step>
      </ol>
    </aside>
  );
}
