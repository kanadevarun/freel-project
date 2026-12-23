import ReferenceLayout from '../shared/ReferenceLayout';
import { RefCount, RefEmpty, RefFilters, RefSearch } from '../shared/RefControls';
import { useDirectory } from '../shared/useDirectory';
import { AIRPORTS } from './data';
import { Building2, FileText, Globe } from 'lucide-react';
import { CompareCards, ConceptGrid } from '../shared/Explainers';

const PATH = '/reference/airports';
const COUNTRIES = new Set(AIRPORTS.map((a) => a.country)).size;
const searchFields = (a) => [a.iata, a.icao, a.name, a.city, a.country];

const HERO = {
  lead: 'Airport',
  accent: 'Directory',
  image: '/images/trade-intelligence/air-cargo-night.webp',
  imageAlt: 'A cargo aircraft being loaded at night on a wet apron',
  caption: 'Night loading at a cargo apron',
  cta: 'Find an airport',
  facts: [
    { value: `${AIRPORTS.length}`, label: 'Cargo gateways' },
    { value: `${COUNTRIES}`, label: 'Countries' },
    { value: 'IATA + ICAO', label: 'Both codes' },
  ],
  chips: [
    { title: 'BOM · VABB', text: 'Mumbai, India' },
    { title: 'IATA code', text: 'The 3 letters on your AWB' },
  ],
  section: { title: 'Find a cargo airport', subtitle: 'Search by code, city, airport or country, or filter by region.' },
};

export default function AirportDirectoryPage() {
  const { query, setQuery, region, setRegion, filters, shown } = useDirectory(AIRPORTS, searchFields);

  return (
    <ReferenceLayout
      path={PATH}
      hero={HERO}
      subtitle="IATA and ICAO codes for the world's main air cargo airports, from Mumbai and Delhi to Hong Kong, Dubai, Frankfurt and Memphis."
      explainerTitle="IATA and ICAO codes"
      note="A curated list of major air cargo gateways, not every airport. Codes rarely change, but airport names do; confirm with your airline or forwarder before booking."
      explainerSubtitle="Every airport has two codes. Here is which one you need, and where."
      explainer={
        <>
          <CompareCards
            items={[
              { kicker: 'IATA code', code: 'BOM', title: 'For trade and bookings', tone: 'teal', rows: [['Set by', 'IATA'], ['Length', '3 letters'], ['Used on', 'AWBs, bookings, rates'], ['Delhi', 'DEL']] },
              { kicker: 'ICAO code', code: 'VABB', title: 'For flight operations', tone: 'blue', rows: [['Set by', 'ICAO (UN agency)'], ['Length', '4 letters'], ['Used on', 'Flight plans, ATC'], ['Delhi', 'VIDP']] },
            ]}
          />
          <ConceptGrid
            columns={3}
            items={[
              { icon: FileText, title: 'On an air waybill', text: 'Origin and destination use IATA airport codes. The 11-digit AWB number starts with a 3-digit airline prefix, which names the carrier, not the airport.' },
              { icon: Globe, title: 'ICAO shows the region', text: 'The first ICAO letter is the region: V or O for South Asia and the Middle East, E or L for Europe, K for the continental United States.' },
              { icon: Building2, title: 'City codes', text: 'Some cities have a code covering several airports, like LON for London or NYC for New York. Cargo bookings name the exact airport.' },
            ]}
          />
        </>
      }
      faqs={[
        { q: 'Why does Mumbai use BOM?', a: 'IATA codes were often set before cities were renamed. BOM comes from Bombay, and Chennai is still MAA from Madras. Codes rarely change, because changing them would disrupt bookings and systems worldwide.' },
        { q: 'Which code goes on my shipping documents?', a: 'Use the IATA code for air waybills, bookings and invoices. ICAO codes are for flight operations and rarely appear on trade documents.' },
        { q: 'What makes an airport a cargo hub?', a: 'Freighter flights, bonded terminals, cold storage and fast customs. Some of the biggest cargo hubs, like Memphis (FedEx), Louisville (UPS), Leipzig (DHL) and Anchorage (transpacific refuelling), carry far more cargo than passengers.' },
        { q: 'Where can I find a code not on this list?', a: "IATA publishes the full code list, and your airline or forwarder can confirm any airport. We focus on the main cargo gateways to keep this list quick to use." },
      ]}
    >
      <div className="ref-toolbar">
        <RefSearch label="Search airports" value={query} onChange={setQuery} placeholder="Search a code, city or airport, e.g. BOM, Dubai, Frankfurt" />
        <RefFilters label="Region" options={filters} value={region} onChange={setRegion} />
      </div>
      <RefCount shown={shown.length} total={AIRPORTS.length} noun="airports" />
      {shown.length > 0 ? (
        <div className="ref-table-wrap">
          <table className="ref-table">
            <thead>
              <tr>
                <th scope="col">IATA</th>
                <th scope="col">ICAO</th>
                <th scope="col">Airport</th>
                <th scope="col" className="ref-hide-sm">Country</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((a) => (
                <tr key={a.iata}>
                  <td><span className="ref-code">{a.iata}</span></td>
                  <td><span className="ref-code ref-code--alt">{a.icao}</span></td>
                  <td><span className="ref-name">{a.city}</span><span className="ref-sub">{a.name}</span></td>
                  <td className="ref-hide-sm"><span className={`ref-tag${a.region === 'india' ? ' ref-tag--india' : ''}`}>{a.country}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <RefEmpty>No airport matches &ldquo;{query}&rdquo;. Try a city name or the 3-letter code.</RefEmpty>
      )}
    </ReferenceLayout>
  );
}
