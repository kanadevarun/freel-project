/**
 * Customs Clearance guide content: general practice for Indian importers and
 * exporters. Procedures, rates and timelines change; confirm with your
 * customs broker and the current CBIC notifications.
 */
const IMG = '/images/guides';

export const EXPORT_STAGES = [
  {
    key: 'register', short: 'Register', title: 'Get your registrations in place',
    image: `${IMG}/sea-booking.webp`, who: 'Exporter',
    body: 'Before the first shipment you need an Import Export Code (IEC) from DGFT, a GSTIN, and your bank’s AD code registered at each port you export from. To export without paying IGST, file a Letter of Undertaking (LUT) on the GST portal each financial year.',
    tip: 'Register the AD code at every port or ICD you might use, not only the usual one. A shipping bill cannot be filed at a port where it is missing.',
    docs: ['IEC', 'GSTIN', 'AD code registration', 'LUT (for zero-rated exports)'],
    time: 'Once', timeNote: 'LUT renewed every financial year',
    risks: ['AD code not registered at the port', 'Expired LUT', 'IEC details not updated'],
  },
  {
    key: 'shipping-bill', short: 'Shipping bill', title: 'File the shipping bill on ICEGATE',
    image: `${IMG}/sea-customs.webp`, who: 'Customs broker',
    body: 'Your customs broker files the shipping bill electronically on ICEGATE, using your invoice and packing list. It declares the goods, their HS code, value, destination and any export incentives you claim.',
    tip: 'Check the broker’s checklist before filing. A wrong HS code or value is far easier to fix before the shipping bill is generated.',
    docs: ['Commercial invoice', 'Packing list', 'Shipping bill checklist'],
    time: 'Same day', timeNote: 'once documents are final',
    risks: ['Wrong HS code or incentive claim', 'Invoice and packing list disagree', 'FOB value entered wrongly'],
  },
  {
    key: 'arrival', short: 'At the port', title: 'Goods reach the port, CFS or ICD',
    image: `${IMG}/sea-haulage.webp`, who: 'Transporter · Custodian',
    body: 'The cargo or sealed container is delivered to the custodian at the port, container freight station or inland container depot. The custodian records its arrival, and customs can now act on the shipping bill.',
    docs: ['Shipping bill copy', 'E-way bill', 'Container and seal numbers'],
    time: '1–2 days',
    risks: ['Missing the gate cut-off', 'Seal number mismatch'],
  },
  {
    key: 'rms', short: 'RMS check', title: 'Risk check and examination',
    image: `${IMG}/customs-exam.webp`, who: 'Customs (RMS) · Officer',
    body: 'The Risk Management System decides whether the shipment is facilitated straight through or marked for an officer to check the documents or open and examine the goods. Most compliant shipments are facilitated.',
    tip: 'Factory-stuffed containers with self-sealing and a good compliance record are examined far less often.',
    docs: ['Examination order, if selected', 'Samples, if drawn'],
    time: 'Hours–2 days', timeNote: 'longer if examined',
    risks: ['Goods not matching the declaration', 'Undeclared or restricted items'],
  },
  {
    key: 'leo', short: 'LEO', title: 'Let Export Order',
    image: `${IMG}/customs-terminal.webp`, who: 'Customs',
    body: 'Once customs is satisfied it grants the Let Export Order (LEO). Only then can the goods be loaded. The LEO date also fixes the exchange rate and incentive rates that apply.',
    docs: ['Let Export Order'],
    time: 'Same day', timeNote: 'after clearance',
    risks: ['Loading before LEO is not allowed'],
  },
  {
    key: 'egm', short: 'Sail & claim', title: 'Loading, EGM and export benefits',
    image: `${IMG}/sea-loading.webp`, who: 'Carrier · Customs · Exporter',
    body: 'After loading, the carrier files the Export General Manifest (EGM). Customs matches the EGM to your shipping bill, which releases IGST refunds and benefits such as duty drawback and RoDTEP to your account.',
    tip: 'Most delayed refunds come from a mismatch between the shipping bill and the GST return. Keep invoice numbers and values identical in both.',
    docs: ['Bill of lading / airway bill', 'EGM', 'Export promotion copy'],
    time: '1–4 weeks', timeNote: 'for refunds to arrive',
    risks: ['EGM not filed or not matched', 'GSTR-1 and shipping bill mismatch'],
  },
];

export const IMPORT_STAGES = [
  {
    key: 'igm', short: 'Pre-arrival', title: 'Manifest and advance bill of entry',
    image: `${IMG}/sea-booking.webp`, who: 'Carrier · Customs broker',
    body: 'The carrier files the Import General Manifest (IGM) listing everything on board. Your customs broker files the bill of entry on ICEGATE, ideally before the vessel or flight arrives, declaring HS code, value and the duty benefits you claim.',
    tip: 'File the bill of entry before arrival. Late filing attracts charges, and clearance only starts once it is filed.',
    docs: ['Bill of lading / airway bill', 'Commercial invoice', 'Packing list', 'Certificate of origin, for FTA rates'],
    time: 'Before arrival',
    risks: ['Late bill of entry filing', 'Consignee details differ from the IGM', 'Missing origin certificate for FTA duty'],
  },
  {
    key: 'assessment', short: 'Assessment', title: 'Risk check and faceless assessment',
    image: `${IMG}/sea-customs.webp`, who: 'Customs (RMS) · Assessing officer',
    body: 'The Risk Management System either facilitates the bill of entry or sends it for assessment. Under faceless assessment, an officer anywhere in India checks classification, value and exemptions, and may raise a query.',
    tip: 'Answer queries quickly and in full on ICEGATE. Each round of questions adds days.',
    docs: ['Product literature', 'Purchase order and contract', 'Valuation documents, if asked'],
    time: 'Hours–3 days', timeNote: 'longer with queries',
    risks: ['HS code dispute', 'Value doubted against similar imports', 'Exemption claimed without support'],
  },
  {
    key: 'duty', short: 'Pay duty', title: 'Pay the duty online',
    image: `${IMG}/customs-terminal.webp`, who: 'Importer',
    body: 'Once assessed, the duty — BCD, SWS, IGST and any cess — is paid electronically through ICEGATE. GST-registered importers can usually claim the IGST back as input tax credit.',
    docs: ['Duty challan / e-payment receipt'],
    time: 'Same day',
    risks: ['Late payment interest', 'Wrong IGST rate'],
  },
  {
    key: 'exam', short: 'Examination', title: 'Examination and agency checks',
    image: `${IMG}/customs-exam.webp`, who: 'Officer · Custodian · PGAs',
    body: 'If selected, officers examine the goods at the port or CFS. Regulated products also need clearance from partner agencies such as FSSAI for food, Plant Quarantine, CDSCO for drugs and devices, WPC for wireless items, or BIS for notified products.',
    tip: 'Line up agency approvals and BIS registrations before you ship. Samples sent for lab tests can take a week or more.',
    docs: ['Examination report', 'Agency NOCs (FSSAI, PQ, CDSCO…)', 'BIS licence, if notified'],
    time: '1–10 days', timeNote: 'if lab tests are needed',
    risks: ['Goods differ from the declaration', 'Missing agency approvals', 'Samples failing tests'],
  },
  {
    key: 'ooc', short: 'Out of charge', title: 'Out of charge and delivery',
    image: `${IMG}/sea-delivery.webp`, who: 'Customs · Carrier · Custodian',
    body: 'Customs grants Out of Charge (OOC) and the goods are legally cleared. You then pay port or CFS charges, collect the delivery order from the shipping line and take the cargo out of the gate.',
    docs: ['Out of Charge order', 'Delivery order', 'Gate pass'],
    time: '1–2 days',
    risks: ['Demurrage while waiting', 'Unpaid carrier charges holding the delivery order'],
  },
];

export const PARTIES = [
  { title: 'Importer / exporter', text: 'Owns the goods and is legally responsible for what is declared, even when a broker files it.', tone: 'teal' },
  { title: 'Customs broker', text: 'Licensed under the Customs Brokers Licensing Regulations to file documents and deal with customs on your behalf.', tone: 'blue' },
  { title: 'Customs officers', text: 'Assess, examine and clear the goods. RMS decides which shipments they look at.', tone: 'violet' },
  { title: 'Carrier', text: 'The shipping line or airline files the manifest and releases cargo against the delivery order.', tone: 'amber' },
  { title: 'Custodian', text: 'The port, CFS or ICD operator holds the cargo until customs clears it and charges for storage.', tone: 'rose' },
  { title: 'Partner agencies', text: 'FSSAI, Plant Quarantine, CDSCO, WPC, BIS and others clear regulated products.', tone: 'teal' },
];

export const CHECKLIST = {
  export: [
    { id: 'iec', label: 'IEC and GSTIN', note: 'Linked and up to date' },
    { id: 'ad', label: 'AD code registered at the port', note: 'Each port or ICD you use' },
    { id: 'lut', label: 'LUT filed for this year', note: 'Or plan to pay IGST and claim a refund' },
    { id: 'inv', label: 'Commercial invoice', note: 'HS code, Incoterm and currency shown' },
    { id: 'pl', label: 'Packing list', note: 'Matches the invoice, carton by carton' },
    { id: 'coo', label: 'Certificate of origin', note: 'If the buyer claims FTA duty rates' },
    { id: 'vgm', label: 'VGM declaration', note: 'For sea containers' },
  ],
  import: [
    { id: 'iec', label: 'IEC and GSTIN', note: 'Must match the consignee on the B/L' },
    { id: 'bl', label: 'Bill of lading or airway bill', note: 'Consignee and notify party correct' },
    { id: 'inv', label: 'Commercial invoice', note: 'With Incoterm, currency and full description' },
    { id: 'pl', label: 'Packing list', note: 'Matches the invoice' },
    { id: 'coo', label: 'Certificate of origin', note: 'To claim lower FTA duty' },
    { id: 'ins', label: 'Insurance certificate', note: 'Or customs adds 1.125% of FOB' },
    { id: 'pga', label: 'Licences and agency approvals', note: 'BIS, FSSAI, WPC, CDSCO if applicable' },
  ],
};

export const HOLDS = [
  { title: 'Wrong HS code', text: 'The wrong classification changes the duty, the restrictions and the paperwork. Customs will reassess and may add a penalty.', fix: 'Agree the 8-digit code with your broker before shipping, and keep product specs ready.', tone: 'rose' },
  { title: 'Undervaluation', text: 'Values well below similar imports trigger a valuation query, delays and possible loading of the value.', fix: 'Declare the real transaction value and keep the contract and payment proof.', tone: 'amber' },
  { title: 'Missing approvals', text: 'Food, cosmetics, electronics, wireless and medical goods often need agency clearance or BIS registration.', fix: 'Check the requirements for your HS code and get approvals before the goods leave.', tone: 'violet' },
  { title: 'Documents that disagree', text: 'Different quantities, weights or names across invoice, packing list and B/L stop clearance.', fix: 'Cross-check every document against the invoice before filing.', tone: 'blue' },
  { title: 'Late filing', text: 'Bills of entry filed after arrival start the clock late and attract charges, while demurrage runs.', fix: 'File the bill of entry before the vessel or flight arrives.', tone: 'teal' },
  { title: 'Registration gaps', text: 'An AD code not registered at the port, a lapsed LUT or an IEC mismatch block the filing itself.', fix: 'Review registrations at the start of each financial year.', tone: 'rose' },
];

export const CUSTOMS_FAQS = [
  { q: 'Do I need a customs broker?', a: 'In practice, yes. Most importers and exporters use a licensed customs broker to file on ICEGATE and handle queries and examination. You stay legally responsible for what is declared.' },
  { q: 'What is the difference between a shipping bill and a bill of entry?', a: 'A shipping bill is the customs declaration for exports. A bill of entry is the declaration for imports. Both are filed electronically on ICEGATE.' },
  { q: 'How long does customs clearance take in India?', a: 'A facilitated shipment with correct documents can clear within a day. Examination, queries or partner-agency tests can stretch it to a week or more.' },
  { q: 'Can I claim back the IGST paid on imports?', a: 'Usually, yes. GST-registered importers can claim the IGST paid at customs as input tax credit. Basic Customs Duty and the Social Welfare Surcharge are a real cost.' },
  { q: 'What is AEO status?', a: 'Authorised Economic Operator is a customs accreditation for businesses with a strong compliance record. It brings faster clearance, fewer examinations and, at higher tiers, deferred duty payment.' },
  { q: 'What happens if customs finds a mistake?', a: 'Customs can reassess the duty, ask for amendments, and in serious cases seize goods or impose penalties. Correct errors as early as possible, ideally before assessment.' },
];
