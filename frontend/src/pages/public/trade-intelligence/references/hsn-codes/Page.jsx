import { useMemo, useState } from 'react';
import { Globe2, Hash, Receipt, Scale } from 'lucide-react';
import ReferenceLayout from '../shared/ReferenceLayout';
import { RefCount, RefEmpty, RefSearch } from '../shared/RefControls';
import { CodeAnatomy, ConceptGrid, StatStrip } from '../shared/Explainers';
import { matchesQuery } from '../shared/search';
import { COMMON_PRODUCTS, HS_CHAPTERS, HS_SECTIONS } from './data';
import './hsn.css';

const PATH = '/reference/hsn-codes';
const IN_USE = HS_CHAPTERS.filter((c) => !c.reserved).length;

const HERO = {
  lead: 'HSN /',
  accent: 'HS Codes',
  image: '/images/trade-intelligence/fulfilment-warehouse.webp',
  imageAlt: 'Workers scanning and sorting boxed goods in a fulfilment warehouse',
  caption: 'Every product has a code',
  cta: 'Browse the chapters',
  facts: [
    { value: '21', label: 'Sections' },
    { value: `${IN_USE}`, label: 'Chapters in use' },
    { value: '6 digits', label: 'Same worldwide' },
  ],
  chips: [
    { title: '6109', text: 'T-shirts, knitted' },
    { title: 'GST invoices', text: '4 or 6 digits of HSN' },
  ],
  section: { title: 'Find your chapter and heading', subtitle: 'Search a product, chapter or code, or browse all 21 sections of the Harmonized System.' },
};

function codeMatch(query, code) {
  const q = query.replace(/[\s.]/g, '');
  return /^\d{2,}$/.test(q) && (code.startsWith(q) || q.startsWith(code));
}

export default function HsnCodesPage() {
  const [query, setQuery] = useState('');
  const [openSection, setOpenSection] = useState(null);

  const products = useMemo(
    () => (query ? COMMON_PRODUCTS.filter((p) => codeMatch(query, p.heading) || matchesQuery(query, [p.product, p.heading])) : COMMON_PRODUCTS),
    [query],
  );
  const chapters = useMemo(
    () => HS_CHAPTERS.filter((c) => !query || codeMatch(query, c.code) || matchesQuery(query, [c.title, c.code])),
    [query],
  );
  const sections = HS_SECTIONS.map((s) => ({ ...s, chapters: chapters.filter((c) => c.section === s.num) })).filter((s) => s.chapters.length > 0);

  return (
    <ReferenceLayout
      path={PATH}
      hero={HERO}
      subtitle="All 21 sections and 97 chapters of the Harmonized System, with the 4-digit headings for everyday products and how India's 8-digit HSN codes are built."
      explainerTitle="How an HSN code is built"
      explainerSubtitle="Each pair of digits narrows the product down, from a broad chapter to an exact tariff line."
      note="Chapter titles are simplified. For the legal text, the 8-digit tariff lines and duty rates, check the Customs Tariff of India published by CBIC. Classification follows the HS General Interpretative Rules; when in doubt, ask a customs broker or apply for an advance ruling."
      explainer={
        <>
          <CodeAnatomy
            title="Anatomy of an 8-digit Indian HSN code"
            parts={[
              { chars: '61', label: 'Chapter', sub: 'Apparel, knitted or crocheted', tone: 'teal' },
              { chars: '09', label: 'Heading', sub: 'T-shirts, singlets and vests', tone: 'blue' },
              { chars: '10', label: 'Subheading', sub: 'Of cotton', tone: 'violet' },
              { chars: '00', label: 'Tariff item', sub: 'India’s national digits', tone: 'amber' },
            ]}
            result="6109 10 00 · cotton T-shirts, knitted"
            caption="The first six digits are the international HS code, shared by more than 200 countries and economies. The last two are set by India."
          />
          <StatStrip
            items={[
              { value: '21', label: 'Sections' },
              { value: '97', label: 'Chapters (77 is reserved)' },
              { value: '≈1,200', label: 'Four-digit headings' },
              { value: '≈5,600', label: 'Six-digit subheadings' },
            ]}
          />
          <ConceptGrid
            items={[
              { icon: Hash, title: 'HS, HSN and ITC-HS', text: 'HS is the World Customs Organization’s system. In India, HSN usually means the same codes, extended to eight digits in the Customs Tariff and the ITC-HS used by DGFT for import and export policy.' },
              { icon: Receipt, title: 'HSN on GST invoices', text: 'Businesses with turnover up to ₹5 crore show at least 4 digits on B2B invoices; above ₹5 crore, 6 digits. Shipping bills and bills of entry use the full 8 digits.' },
              { icon: Globe2, title: 'Same six digits abroad', text: 'Your buyer’s customs uses the same first six digits. After that each country adds its own, so the full code on their side may differ from yours.' },
              { icon: Scale, title: 'Getting it right', text: <>The code sets your duty rate, licences and export incentives. Estimate duty with the <a href="/tools/duty-calculator">Duty Calculator</a> once you know your code.</> },
            ]}
          />
        </>
      }
      faqs={[
        { q: 'What is the difference between HS and HSN codes?', a: 'HS is the international Harmonized System of six-digit codes. HSN (Harmonized System of Nomenclature) is the name India commonly uses for the same codes, extended to eight digits for customs and trade policy.' },
        { q: 'How many HSN digits do I need on a GST invoice?', a: 'At least 4 digits if your annual turnover is up to ₹5 crore, and 6 digits above that, on B2B invoices. Exports and imports use the full 8-digit code on the shipping bill or bill of entry.' },
        { q: 'Where do I find the duty rate for my code?', a: 'In the Customs Tariff of India (CBIC), or through your customs broker. Our Duty Calculator then works out BCD, the Social Welfare Surcharge and IGST from those rates.' },
        { q: 'What is Chapter 98?', a: 'India uses Chapter 98 for special classifications such as project imports, laboratory chemicals and passenger baggage. It is not part of the international HS chapters listed here.' },
        { q: 'How often do HS codes change?', a: 'The World Customs Organization revises the HS about every five years, as in 2017 and 2022. Codes for fast-changing products like electronics and new materials move most, so recheck your codes after each revision.' },
      ]}
    >
      <div className="ref-toolbar">
        <RefSearch label="Search HS codes" value={query} onChange={setQuery} placeholder="Search a product, chapter or code, e.g. tea, cotton, 8517" />
      </div>

      <div className="hsn-block">
        <div className="hsn-block-head">
          <h3 className="ref-block-title">Popular products</h3>
          <p className="ref-block-sub">Four-digit headings for goods Indian businesses trade most.</p>
        </div>
        {products.length > 0 ? (
          <div className="hsn-products">
            {products.map((p) => (
              <article key={p.heading} className="hsn-product">
                <span className="hsn-product-code">{p.heading}</span>
                <span className="hsn-product-name">{p.product}</span>
                <span className="hsn-product-ch">Chapter {p.chapter}</span>
              </article>
            ))}
          </div>
        ) : (
          <RefEmpty>No popular product matches &ldquo;{query}&rdquo;. Check the chapters below.</RefEmpty>
        )}
      </div>

      <div className="hsn-block">
        <div className="hsn-block-head">
          <h3 className="ref-block-title">All sections and chapters</h3>
          <RefCount shown={chapters.length} total={HS_CHAPTERS.length} noun="chapters" />
        </div>
        {sections.length > 0 ? (
          <div className="hsn-sections">
            {sections.map((s) => {
              const expanded = Boolean(query) || openSection === s.num || s.chapters.length <= 4;
              const list = expanded ? s.chapters : s.chapters.slice(0, 4);
              return (
                <article key={s.num} className="hsn-section">
                  <header className="hsn-section-head">
                    <span className="hsn-section-icon" aria-hidden="true">{s.icon}</span>
                    <div>
                      <span className="hsn-section-kicker">Section {s.num} · Ch. {s.from === s.to ? s.from : `${s.from}–${s.to}`}</span>
                      <h4>{s.title}</h4>
                    </div>
                  </header>
                  <ul className="hsn-chapters">
                    {list.map((c) => (
                      <li key={c.code} className={c.reserved ? 'is-reserved' : ''}>
                        <span className="hsn-ch-code">{c.code}</span>
                        <span>{c.title}</span>
                      </li>
                    ))}
                  </ul>
                  {!expanded && (
                    <button type="button" className="hsn-more" onClick={() => setOpenSection(s.num)}>
                      Show all {s.chapters.length} chapters
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <RefEmpty>No chapter matches &ldquo;{query}&rdquo;. Try a broader word, such as the material the product is made of.</RefEmpty>
        )}
      </div>
    </ReferenceLayout>
  );
}
