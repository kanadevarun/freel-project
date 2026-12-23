import ReferenceLayout from '../shared/ReferenceLayout';
import { RefCount, RefEmpty, RefFilters, RefSearch } from '../shared/RefControls';
import { useDirectory } from '../shared/useDirectory';
import { PORTS } from './data';
import { Search, TrainFront, Users } from 'lucide-react';
import { CodeAnatomy, ConceptGrid } from '../shared/Explainers';

const PATH = '/reference/ports';
const COUNTRIES = new Set(PORTS.map((p) => p.country)).size;
const searchFields = (p) => [p.locode, p.name, p.country, p.type];

const HERO = {
  lead: 'Port',
  accent: 'Directory',
  image: '/images/trade-intelligence/port-aerial.webp',
  imageAlt: 'Aerial view of a container terminal at sunset with ship-to-shore cranes',
  caption: 'Container terminal at dusk',
  cta: 'Find a port',
  facts: [
    { value: `${PORTS.length}`, label: 'Ports and ICDs' },
    { value: `${COUNTRIES}`, label: 'Countries' },
    { value: 'UN/LOCODE', label: '5-character codes' },
  ],
  chips: [
    { title: 'INNSA', text: 'Nhava Sheva, Mumbai' },
    { title: 'CN + SHA', text: 'Country + place = Shanghai' },
  ],
  section: { title: 'Find a port', subtitle: 'Search by UN/LOCODE, port or country, or filter by region. Indian seaports and inland depots come first.' },
};

export default function PortDirectoryPage() {
  const { query, setQuery, region, setRegion, filters, shown } = useDirectory(PORTS, searchFields);

  return (
    <ReferenceLayout
      path={PATH}
      hero={HERO}
      subtitle="UN/LOCODEs for India's container ports and inland depots and the world's main container gateways, from Nhava Sheva and Mundra to Jebel Ali, Singapore and Rotterdam."
      explainerTitle="How UN/LOCODEs work"
      note="A curated list of major gateways, not the full UNECE code list. Check the current UN/LOCODE, and the customs location code where your country uses one, before filing documents."
      explainerSubtitle="Five characters tell any shipping system exactly which port you mean."
      explainer={
        <>
          <CodeAnatomy
            title="Anatomy of a port code"
            parts={[
              { chars: 'IN', label: 'Country', sub: 'ISO 3166 two-letter code', tone: 'teal' },
              { chars: 'NSA', label: 'Place', sub: 'Nhava Sheva, set by UNECE', tone: 'blue' },
              { chars: '1', label: 'Indian customs suffix', sub: 'ICEGATE only: 1 = sea port, 6 = ICD', tone: 'amber' },
            ]}
            result="INNSA is the UN/LOCODE · INNSA1 goes on an Indian shipping bill"
          />
          <ConceptGrid
            columns={3}
            items={[
              { icon: Users, title: 'One code, every system', text: 'UNECE maintains the list. Lines, forwarders and customs use the same codes on bookings, bills of lading, manifests and rate sheets.' },
              { icon: TrainFront, title: 'Inland depots count too', text: 'Inland container depots have codes. Cargo cleared at ICD Tughlakabad (INTKD) moves to the seaport by rail under customs bond.' },
              { icon: Search, title: 'Finding any code', text: 'UNECE publishes the full list of over 100,000 locations. We list the main container gateways so you can find them fast.' },
            ]}
          />
        </>
      }
      faqs={[
        { q: 'What is the difference between port of loading and port of discharge?', a: 'The port of loading (POL) is where the container goes on the ship; the port of discharge (POD) is where it comes off. Both appear on the bill of lading by name, often with the UN/LOCODE. The place of receipt and place of delivery can be inland, such as an ICD.' },
        { q: 'Why does Nhava Sheva have a different code from Mumbai Port?', a: 'They are separate ports. Most of Mumbai’s container traffic goes through Jawaharlal Nehru Port Authority at Nhava Sheva (INNSA), across the harbour from the older Mumbai Port (INBOM).' },
        { q: 'Is a UN/LOCODE the same as a port code on my shipping bill?', a: 'In India, almost. ICEGATE uses the UN/LOCODE plus a sixth character for the kind of customs station, such as INNSA1 for the sea port or INTKD6 for ICD Tughlakabad.' },
        { q: 'Where can I find a port not listed here?', a: 'UNECE publishes the full UN/LOCODE list, which covers over 100,000 locations. Your shipping line or forwarder can also confirm any code.' },
      ]}
    >
      <div className="ref-toolbar">
        <RefSearch label="Search ports" value={query} onChange={setQuery} placeholder="Search a code, port or country, e.g. INNSA, Jebel Ali, Rotterdam" />
        <RefFilters label="Region" options={filters} value={region} onChange={setRegion} />
      </div>
      <RefCount shown={shown.length} total={PORTS.length} noun="ports" />
      {shown.length > 0 ? (
        <div className="ref-table-wrap">
          <table className="ref-table">
            <thead>
              <tr>
                <th scope="col">UN/LOCODE</th>
                <th scope="col">Port</th>
                <th scope="col" className="ref-hide-sm">Country</th>
                <th scope="col" className="ref-hide-sm">Type</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.locode}>
                  <td><span className="ref-code">{p.locode.slice(0, 2)}<span className="ref-code-place">{p.locode.slice(2)}</span></span></td>
                  <td><span className="ref-name">{p.name}</span><span className="ref-sub ref-show-sm">{p.country}</span></td>
                  <td className="ref-hide-sm"><span className={`ref-tag${p.region === 'india' ? ' ref-tag--india' : ''}`}>{p.country}</span></td>
                  <td className="ref-hide-sm">{p.type}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <RefEmpty>No port matches &ldquo;{query}&rdquo;. Try the port name or the five-character code.</RefEmpty>
      )}
    </ReferenceLayout>
  );
}
