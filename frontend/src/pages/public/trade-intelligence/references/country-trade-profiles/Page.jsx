import { useMemo } from 'react';
import PropTypes from 'prop-types';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Anchor, ArrowDownLeft, ArrowUpRight, CheckCircle2, Clock, FileCheck2, Handshake, Plane, ShieldCheck } from 'lucide-react';
import ReferenceLayout from '../shared/ReferenceLayout';
import { ConceptGrid, StatStrip } from '../shared/Explainers';
import { PORTS } from '../port-directory/data';
import { AIRPORTS } from '../airport-directory/data';
import { SEA_LANES } from '../../calculators/shared/seaLanes';
import { AGREEMENT_LABEL, COUNTRY_PROFILES } from './data';
import './profiles.css';

const PATH = '/reference/trade-profiles';
const portName = (code) => PORTS.find((p) => p.locode === code)?.name || code;
const airportCity = (code) => AIRPORTS.find((a) => a.iata === code)?.city || code;
const laneOf = (id) => SEA_LANES.find((l) => l.id === id);
const MAX_DAYS = Math.max(...SEA_LANES.map((l) => l.max));
const IN_FORCE = COUNTRY_PROFILES.filter((c) => c.agreement.status === 'in-force').length;

const HERO = {
  lead: 'Country Trade',
  accent: 'Profiles',
  image: '/images/trade-intelligence/world-trade-map.webp',
  imageAlt: 'World map at night with glowing trade routes between continents',
  caption: 'India’s main trade lanes',
  cta: 'Pick a country',
  facts: [
    { value: `${COUNTRY_PROFILES.length}`, label: 'Partner countries' },
    { value: `${IN_FORCE}`, label: 'With an FTA in force' },
    { value: 'Ports + rules', label: 'In one place' },
  ],
  chips: [
    { title: 'India–UAE CEPA', text: 'Duty cuts since 2022' },
    { title: 'Nhava Sheva → Rotterdam', text: '22–28 days by sea' },
  ],
  section: { title: 'Choose a trading partner', subtitle: 'Ports, airports, sea transit from Nhava Sheva, what trades each way and the customs rules to know.' },
};

function Tile({ icon: Icon, title, tone, children, wide, half }) {
  return (
    <section className={`ctp-tile tone-${tone}${wide ? ' ctp-tile--wide' : ''}${half ? ' ctp-tile--half' : ''}`}>
      <h4><span className="ctp-tile-icon"><Icon size={18} aria-hidden="true" /></span>{title}</h4>
      {children}
    </section>
  );
}

Tile.propTypes = { icon: PropTypes.elementType.isRequired, title: PropTypes.string.isRequired, tone: PropTypes.string.isRequired, children: PropTypes.node.isRequired, wide: PropTypes.bool, half: PropTypes.bool };

function Profile({ c }) {
  const lanes = c.lanes.map(laneOf).filter(Boolean);
  return (
    <motion.div key={c.id} className="ctp-profile" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
      <header className="ctp-banner">
        <span className="ctp-flag" aria-hidden="true">{c.flag}</span>
        <div className="ctp-banner-text">
          <span className="ctp-banner-kicker">{c.region} · {c.currency}</span>
          <h3>{c.name}</h3>
        </div>
        <div className={`ctp-agreement is-${c.agreement.status}`}>
          <Handshake size={20} aria-hidden="true" />
          <div>
            <strong>{c.agreement.name}</strong>
            <span>{c.agreement.detail}</span>
          </div>
        </div>
      </header>

      <div className="ctp-grid">
        <Tile icon={Clock} title="Sea transit from Nhava Sheva" tone="teal">
          {lanes.length > 0 ? (
            <ul className="ctp-lanes">
              {lanes.map((l) => (
                <li key={l.id}>
                  <div className="ctp-lane-top"><span>{l.label}</span><strong>{l.min}–{l.max} days</strong></div>
                  <div className="ctp-lane-bar"><span style={{ left: `${(l.min / MAX_DAYS) * 100}%`, width: `${((l.max - l.min) / MAX_DAYS) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ctp-muted">Depends on the route and transhipment. See the notes below, and check your carrier’s schedule.</p>
          )}
        </Tile>
        <Tile icon={Anchor} title="Main seaports" tone="blue">
          <ul className="ctp-codes">
            {c.seaports.map((code) => <li key={code}><b>{code}</b><span>{portName(code)}</span></li>)}
          </ul>
        </Tile>
        <Tile icon={Plane} title="Cargo airports" tone="violet">
          <ul className="ctp-codes">
            {c.airports.map((code) => <li key={code}><b>{code}</b><span>{airportCity(code)}</span></li>)}
          </ul>
        </Tile>
        <Tile icon={ArrowUpRight} title="What India sells them" tone="teal" half>
          <ul className="ctp-chips ctp-chips--out">{c.exports.map((x) => <li key={x}>{x}</li>)}</ul>
        </Tile>
        <Tile icon={ArrowDownLeft} title="What India buys from them" tone="amber" half>
          <ul className="ctp-chips ctp-chips--in">{c.imports.map((x) => <li key={x}>{x}</li>)}</ul>
        </Tile>
        <Tile icon={ShieldCheck} title="Customs essentials" tone="rose" wide>
          <ul className="ctp-checks">
            {c.customs.map((x) => <li key={x}><CheckCircle2 size={20} aria-hidden="true" /><span>{x}</span></li>)}
          </ul>
        </Tile>
      </div>
    </motion.div>
  );
}

Profile.propTypes = { c: PropTypes.object.isRequired };

export default function CountryTradeProfilesPage() {
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('country') || COUNTRY_PROFILES[0].id;
  const selected = useMemo(() => COUNTRY_PROFILES.find((c) => c.id === selectedId) || COUNTRY_PROFILES[0], [selectedId]);
  const pick = (id) => setParams({ country: id }, { replace: true, preventScrollReset: true });

  return (
    <ReferenceLayout
      path={PATH}
      hero={HERO}
      subtitle="Ports, airports, sea transit times, trade agreements and customs essentials for India's main trading partners, in one place."
      explainerTitle="Before you ship to a new market"
      explainerSubtitle="Four checks that decide your landed cost and how smoothly goods clear."
      note="Trade flows are broad categories to show what moves on each lane, not statistics. Agreements, duty rates and customs rules change: confirm them with DGFT, the destination customs authority or your forwarder before you quote."
      explainer={
        <>
          <StatStrip
            items={[
              { value: `${COUNTRY_PROFILES.length}`, label: 'Partner profiles' },
              { value: `${IN_FORCE}`, label: 'With an agreement in force' },
              { value: '4–40', label: 'Days by sea from Nhava Sheva' },
              { value: '5%', label: 'Typical GCC import duty' },
            ]}
          />
          <ConceptGrid
            items={[
              { icon: Handshake, title: 'Trade agreements', text: 'A free trade agreement can cut your buyer’s duty to nil, but only with a valid certificate of origin and if the goods meet the rules of origin.' },
              { icon: FileCheck2, title: 'Rules of origin', text: 'Goods must be made or changed enough in India to count as Indian. Simple repacking of imported goods usually does not qualify.' },
              { icon: ShieldCheck, title: 'Product rules', text: 'Many markets need registrations or certificates before goods arrive, such as FDA in the US, GACC in China or SABER in Saudi Arabia.' },
              { icon: Clock, title: 'Lead time', text: <>Add sea transit, port time and customs to your delivery promise. The <a href="/tools/transit-time">Transit Time Estimator</a> builds the full timeline.</> },
            ]}
          />
        </>
      }
      faqs={[
        { q: 'How do I claim a lower duty under a trade agreement?', a: 'Get a preferential certificate of origin for the specific agreement (issued through the DGFT origin platform or an authorised agency) and send it with the shipping documents. Your buyer claims the lower rate at their customs.' },
        { q: 'Why are the EU and UK marked “check current status”?', a: 'India has been negotiating and signing new agreements with European partners. Until an agreement is in force for your goods, normal duties apply, so confirm before quoting a duty-free price.' },
        { q: 'Are these trade figures official statistics?', a: 'No. They list the broad product groups that typically move on each lane. For official numbers, use the Ministry of Commerce’s export-import data bank.' },
        { q: 'Can you add another country?', a: 'Yes, we are adding more partners. Tell us which markets you ship to through the contact form.' },
      ]}
    >
      <div className="ctp-picker" role="tablist" aria-label="Country">
        {COUNTRY_PROFILES.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={c.id === selected.id}
            className={`ctp-pick${c.id === selected.id ? ' is-active' : ''}`}
            onClick={() => pick(c.id)}
          >
            <span className="ctp-pick-flag" aria-hidden="true">{c.flag}</span>
            <span className="ctp-pick-name">{c.name}</span>
            {c.agreement.status === 'in-force' && <span className="ctp-pick-fta">FTA</span>}
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        <Profile c={selected} key={selected.id} />
      </AnimatePresence>

      <div className="ref-block ctp-compare">
        <h3 className="ref-block-title">All partners at a glance</h3>
        <p className="ref-block-sub">Click a row to open that profile.</p>
        <div className="ref-table-wrap">
          <table className="ref-table">
            <thead>
              <tr>
                <th scope="col">Country</th>
                <th scope="col">Agreement</th>
                <th scope="col" className="ref-hide-sm">Main port</th>
                <th scope="col" className="ref-hide-sm">Sea transit</th>
              </tr>
            </thead>
            <tbody>
              {COUNTRY_PROFILES.map((c) => {
                const lane = laneOf(c.lanes[0]);
                return (
                  <tr key={c.id} className={`ctp-row${c.id === selected.id ? ' is-active' : ''}`} onClick={() => { pick(c.id); document.querySelector('.ctp-picker')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
                    <td><span className="ref-name">{c.flag} {c.name}</span></td>
                    <td><span className={`ctp-status is-${c.agreement.status}`}>{AGREEMENT_LABEL[c.agreement.status]}</span></td>
                    <td className="ref-hide-sm"><span className="ref-code">{c.seaports[0]}</span></td>
                    <td className="ref-hide-sm">
                      {lane ? (
                        <div className="ctp-cmp-lane">
                          <div className="ctp-lane-bar"><span style={{ left: `${(lane.min / MAX_DAYS) * 100}%`, width: `${((lane.max - lane.min) / MAX_DAYS) * 100}%` }} /></div>
                          <span>{lane.min}–{lane.max} days</span>
                        </div>
                      ) : <span className="ctp-cmp-none">Not listed</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </ReferenceLayout>
  );
}
