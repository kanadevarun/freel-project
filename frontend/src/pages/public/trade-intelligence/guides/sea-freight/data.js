/**
 * Sea Freight guide content. General practice for Indian shippers; exact
 * cut-offs, free days and charges vary by carrier, port and contract.
 */
const IMG = '/images/guides';

export const SEA_STAGES = [
  {
    key: 'booking', short: 'Booking', title: 'Book space on a vessel',
    image: `${IMG}/sea-booking.webp`, who: 'Shipper · Forwarder · Carrier',
    body: 'Your forwarder or the shipping line confirms space on a sailing, the container type and the cut-off dates. The booking confirmation is the reference every later step uses.',
    tip: 'Book 1–2 weeks ahead, and earlier in peak season (Diwali and Christmas stock, Chinese New Year). Ask for the documentation and gate cut-offs in writing.',
    docs: ['Booking request', 'Booking confirmation', 'Commercial invoice draft'],
    time: '1–7 days', timeNote: 'before the sailing you want',
    risks: ['Rolled bookings when vessels are full', 'Wrong container type booked', 'Missing the cut-off dates'],
  },
  {
    key: 'stuffing', short: 'Stuffing', title: 'Collect the empty box and stuff it',
    image: `${IMG}/sea-stuffing.webp`, who: 'Shipper · Transporter · CFS',
    body: 'For FCL, an empty container is collected from the carrier’s depot and loaded at your factory (factory stuffing) or at a container freight station (CFS). For LCL, you deliver cartons to the CFS, where they are consolidated with other shippers’ cargo.',
    tip: 'Photograph the empty box, the loaded cargo and the sealed doors. It settles most damage and shortage claims.',
    docs: ['Packing list', 'Seal number record', 'VGM (verified gross mass)'],
    time: '1–2 days', timeNote: 'including empty pickup',
    risks: ['Damaged or dirty empty container', 'Poor lashing and dunnage', 'Overweight boxes'],
  },
  {
    key: 'haulage', short: 'To the port', title: 'Haulage to the port or ICD',
    image: `${IMG}/sea-haulage.webp`, who: 'Transporter',
    body: 'The loaded container travels by truck or rail to the gateway port or an inland container depot (ICD) such as Tughlakabad or Dadri, from where it moves on by rail to the port.',
    docs: ['E-way bill', 'Lorry receipt / transport document', 'Container and seal numbers'],
    time: 'Hours to 3 days', timeNote: 'depends on distance and rail slots',
    risks: ['Missing the port gate cut-off', 'Road weight limits lower than container payload'],
  },
  {
    key: 'export-customs', short: 'Export customs', title: 'Export customs and gate-in',
    image: `${IMG}/sea-customs.webp`, who: 'Customs broker · Customs',
    body: 'Your customs broker files the shipping bill on ICEGATE. Customs’ risk system either clears it straight away or selects it for document checks or examination. Once cleared, customs gives the Let Export Order (LEO).',
    tip: 'Match the invoice, packing list and shipping bill exactly: description, quantity, weight and HS code.',
    docs: ['Shipping bill', 'Commercial invoice', 'Packing list', 'LUT or IGST details'],
    time: '1–2 days', timeNote: 'longer if examined',
    risks: ['HS code or value mismatches', 'Missing licences for restricted goods'],
  },
  {
    key: 'loading', short: 'Vessel loading', title: 'Loaded onto the ship',
    image: `${IMG}/sea-loading.webp`, who: 'Terminal · Carrier',
    body: 'The terminal stacks the container by vessel and destination, then ship-to-shore cranes load it according to the stowage plan. After sailing, the carrier issues the bill of lading.',
    docs: ['Bill of lading', 'Export general manifest (by carrier)'],
    time: 'On the sailing day', timeNote: 'boxes arrive 1–3 days earlier',
    risks: ['Container “rolled” to the next vessel', 'Hazardous cargo not declared'],
  },
  {
    key: 'voyage', short: 'At sea', title: 'The ocean voyage',
    image: `${IMG}/sea-voyage.webp`, who: 'Carrier',
    body: 'Services from India either sail direct or tranship at hubs such as Colombo, Singapore or Jebel Ali. Each transhipment adds days and a chance of missing a connection.',
    tip: 'Track the vessel and ask your forwarder about the transhipment port and connecting vessel, not just the ETA.',
    docs: ['Tracking updates', 'Arrival notice (sent before arrival)'],
    time: '4–40 days', timeNote: 'Gulf ≈ 1 week, Europe ≈ 3–4, US ≈ 4–6',
    risks: ['Missed transhipment connections', 'Port congestion and blank sailings'],
  },
  {
    key: 'arrival', short: 'Import clearance', title: 'Discharge and import clearance',
    image: `${IMG}/sea-discharge.webp`, who: 'Terminal · Customs broker · Customs',
    body: 'The container is discharged at the destination terminal. The buyer’s broker clears import customs and pays duties and taxes; the carrier releases the cargo against the original bill of lading or a telex release.',
    docs: ['Bill of lading or release', 'Import declaration', 'Certificate of origin (for duty preference)'],
    time: '1–5 days', timeNote: 'faster with documents filed before arrival',
    risks: ['Demurrage once terminal free days run out', 'Holds for missing documents'],
  },
  {
    key: 'delivery', short: 'Delivery', title: 'Delivery and empty return',
    image: `${IMG}/sea-delivery.webp`, who: 'Transporter · Consignee',
    body: 'The container is trucked to the buyer’s warehouse, unloaded, and the empty box is returned to the carrier’s depot. LCL cargo is unpacked at a destination CFS and collected from there.',
    docs: ['Delivery order', 'Proof of delivery', 'Empty return receipt'],
    time: '1–5 days', timeNote: 'including the empty return',
    risks: ['Detention once free days outside the port run out', 'Damage found only at unloading'],
  },
];

export const FCL_LCL = [
  { label: 'Best for', fcl: 'About 13–15 CBM and above, or one buyer’s whole order', lcl: 'Small shipments, from 1 CBM up to roughly 13 CBM' },
  { label: 'How you pay', fcl: 'A flat rate per container', lcl: 'Per revenue ton: 1 CBM or 1,000 kg, whichever is greater' },
  { label: 'Speed', fcl: 'Faster: no consolidation or unpacking', lcl: 'Adds 3–7 days at the origin and destination CFS' },
  { label: 'Handling', fcl: 'Sealed at origin, opened by the buyer', lcl: 'Handled with other cargo: pack it strongly' },
  { label: 'Extra charges', fcl: 'Container detention and demurrage', lcl: 'CFS handling and destuffing charges' },
];

export const CONTAINER_TYPES = [
  { code: "20'", name: 'Standard', spec: '≈33 m³ · ≈28 t payload', use: 'Heavy, dense cargo', w: 44 },
  { code: "40'", name: 'Standard', spec: '≈67 m³ · ≈26.7 t payload', use: 'General cargo', w: 88 },
  { code: "40' HC", name: 'High cube', spec: '≈76 m³ · 30 cm taller', use: 'Light, bulky cargo', w: 88, tall: true },
  { code: 'Reefer', name: 'Refrigerated', spec: '−30 °C to +30 °C', use: 'Food, pharma', w: 88, tone: 'blue' },
  { code: 'Open top', name: 'Roof-loaded', spec: 'Tarpaulin roof', use: 'Tall machinery', w: 88, tone: 'amber', open: true },
  { code: 'Flat rack', name: 'No sides', spec: 'Folding end walls', use: 'Over-width cargo', w: 88, tone: 'violet', flat: true },
];

/* Quote anatomy: which charges appear where. mode: both | fcl | lcl */
export const QUOTE_GROUPS = [
  {
    title: 'Origin', place: 'India', tone: 'teal',
    items: [
      { name: 'Pickup / haulage', mode: 'both', note: 'Factory to port, ICD or CFS' },
      { name: 'Export customs clearance', mode: 'both', note: 'Broker’s fee for the shipping bill' },
      { name: 'Origin THC', mode: 'both', note: 'Terminal handling at the load port' },
      { name: 'CFS charges', mode: 'lcl', note: 'Receiving and consolidating cartons' },
      { name: 'B/L fee', mode: 'both', note: 'Issuing the bill of lading' },
      { name: 'Seal fee', mode: 'fcl', note: 'High-security bolt seal' },
    ],
  },
  {
    title: 'Ocean', place: 'At sea', tone: 'blue',
    items: [
      { name: 'Base ocean freight', mode: 'both', note: 'Per container (FCL) or per revenue ton (LCL)' },
      { name: 'BAF / fuel surcharge', mode: 'both', note: 'Moves with fuel prices' },
      { name: 'LSS', mode: 'both', note: 'Low-sulphur fuel surcharge' },
      { name: 'PSS', mode: 'both', note: 'Peak season surcharge' },
      { name: 'GRI', mode: 'both', note: 'General rate increase announced by carriers' },
      { name: 'War-risk / emergency surcharges', mode: 'both', note: 'When routes are disrupted' },
    ],
  },
  {
    title: 'Destination', place: 'Buyer’s country', tone: 'violet',
    items: [
      { name: 'Destination THC', mode: 'both', note: 'Terminal handling at discharge' },
      { name: 'Delivery order fee', mode: 'both', note: 'Release of the cargo' },
      { name: 'Import customs and duty', mode: 'both', note: 'Broker fee plus duties and taxes' },
      { name: 'Destuffing / CFS', mode: 'lcl', note: 'Unpacking the shared container' },
      { name: 'Delivery haulage', mode: 'both', note: 'Port to warehouse' },
      { name: 'Detention & demurrage', mode: 'fcl', note: 'Only if free days are exceeded' },
    ],
  },
];

export const BL_TYPES = [
  {
    title: 'Original bill of lading', tag: 'Negotiable', tone: 'blue',
    text: 'Usually issued as a set of three originals. Whoever holds an original can take the cargo, so it is used with letters of credit and when the buyer has not paid yet.',
    best: 'Letters of credit, bank collections',
  },
  {
    title: 'Telex release', tag: 'Surrendered', tone: 'teal',
    text: 'The originals are surrendered at origin and the carrier releases the cargo electronically. No couriering of paper, so no waiting for documents at destination.',
    best: 'Trusted buyers, advance payment',
  },
  {
    title: 'Sea waybill', tag: 'Non-negotiable', tone: 'violet',
    text: 'A receipt and contract of carriage, but not a document of title. The named consignee collects the cargo by proving who they are.',
    best: 'Group companies, regular buyers',
  },
];

export const SEA_MISTAKES = [
  { title: 'Wrong or missing VGM', text: 'Under SOLAS, a packed container cannot be loaded without a verified gross mass. A missing or wrong VGM keeps the box off the ship.', fix: 'Weigh the packed container (or all contents plus tare) and submit the VGM before the documentation cut-off.', tone: 'rose' },
  { title: 'Ignoring free days', text: 'Containers left at the terminal or kept at the warehouse past the free days rack up demurrage and detention every day.', fix: 'Agree free days in the quote, file import documents before arrival, and plan unloading in advance.', tone: 'amber' },
  { title: 'Weak packing for LCL', text: 'LCL cartons are handled several times and stacked with strangers’ cargo. Light cartons get crushed.', fix: 'Use export-grade cartons, palletise, shrink-wrap and mark the handling instructions.', tone: 'blue' },
  { title: 'Mismatched documents', text: 'If the invoice, packing list, shipping bill and bill of lading disagree, customs or the buyer’s bank can hold the shipment.', fix: 'Draft the bill of lading from the final invoice and packing list, and check it before it is issued.', tone: 'violet' },
  { title: 'Undeclared dangerous goods', text: 'Batteries, perfumes, paints and many chemicals are dangerous goods at sea. Hiding them risks fines and serious accidents.', fix: 'Check the safety data sheet and declare the UN number and class at booking.', tone: 'rose' },
  { title: 'Missing the cut-offs', text: 'The documentation cut-off and port gate cut-off come days before sailing. Miss them and the box waits for the next vessel.', fix: 'Work back from the cut-offs, not the sailing date, when you plan production.', tone: 'teal' },
];

export const SEA_FAQS = [
  { q: 'When should I choose FCL over LCL?', a: 'As a rule of thumb, from about 13–15 CBM a 20-foot container often costs the same as or less than LCL, and it is faster and safer. Below that, LCL is usually cheaper. Compare both quotes for your lane, including destination charges.' },
  { q: 'What is a revenue ton (W/M)?', a: 'LCL is charged per revenue ton: 1 cubic metre or 1,000 kg, whichever is greater. 3 CBM weighing 1,200 kg is charged as 3 revenue tons; 2 CBM weighing 2,500 kg as 2.5.' },
  { q: 'What is the difference between demurrage and detention?', a: 'Demurrage is charged when a full container stays at the terminal beyond its free days. Detention is charged when you keep the carrier’s container outside the terminal beyond the free days, until the empty is returned. Some carriers combine them.' },
  { q: 'Which Incoterms suit sea freight?', a: 'FOB, CFR, CIF and FAS are written for sea and inland waterway transport. For containers handed over at an ICD or CFS, FCA, CPT or CIP usually fit better. See our Incoterms guide for who pays what.' },
  { q: 'What is VGM?', a: 'Verified gross mass: the weight of the packed container, including cargo, packing and the container’s tare. The shipper must give it to the carrier before loading.' },
  { q: 'How long does sea freight take from India?', a: 'Roughly a week to the Gulf, 3–4 weeks to North Europe and 4–6 weeks to the US, port to port. Add time for pickup, customs and delivery. Our Transit Time Estimator builds the full timeline.' },
];
