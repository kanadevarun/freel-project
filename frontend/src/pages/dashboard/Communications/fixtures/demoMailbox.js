// Demo mode only: a small mailbox with folders, stars and labels, kept in the visitor's browser.
// Names, companies and prices are made up.
import {
  DEV_FIXTURE_THREADS, DEV_FIXTURE_THREAD_DETAILS_MAP, DEV_FIXTURE_INSIGHTS,
} from './mockEmailData';

const ago = (min) => new Date(Date.now() - min * 60 * 1000).toISOString();
const DESK = { name: 'Logistics Operations Desk', email: 'logistics.ops@freel-freight.com' };
const html = (text) => text.split('\n\n').map((p) => `<p>${p.replace(/\n/g, '<br/>')}</p>`).join('');

const BASE_LABELS_LIST = [
  { id: 'quotes', name: 'Quotes', color: '#7c3aed' },
  { id: 'bookings', name: 'Bookings', color: '#0891b2' },
  { id: 'customs', name: 'Customs', color: '#ca8a04' },
  { id: 'finance', name: 'Finance', color: '#16a34a' },
  { id: 'urgent', name: 'Urgent', color: '#dc2626' },
];

// Labels the visitor made, kept in their browser with the rest of the demo mailbox.
const LABELS_KEY = 'lhq_demo_labels_v1';
const LABEL_COLORS = ['#2563eb', '#db2777', '#0d9488', '#ea580c', '#4f46e5', '#65a30d'];
export function demoLabels() {
  let mine = [];
  try { mine = JSON.parse(localStorage.getItem(LABELS_KEY) || '[]'); } catch { mine = []; }
  return [...BASE_LABELS_LIST, ...mine];
}
export const DEMO_LABELS = BASE_LABELS_LIST;

// Returns the label (an existing one when the name is already taken), or null for a blank name.
export function createDemoLabel(rawName) {
  const name = String(rawName || '').trim().slice(0, 30);
  if (!name) return null;
  const all = demoLabels();
  const same = all.find((l) => l.name.toLowerCase() === name.toLowerCase());
  if (same) return same;
  const label = { id: `my-${Date.now().toString(36)}`, name, color: LABEL_COLORS[(all.length - BASE_LABELS_LIST.length) % LABEL_COLORS.length] };
  const mine = all.slice(BASE_LABELS_LIST.length);
  try { localStorage.setItem(LABELS_KEY, JSON.stringify([...mine, label])); } catch { /* private mode: lasts this visit only */ }
  return label;
}

// [id, folder, minutes ago, sender name, sender email, subject, body, labels, extra]
const ROWS = [
  [201, 'INBOX', 35, 'Ankit Mehra', 'ankit@sunrise-textiles.example.com', 'Quote needed: 12 cartons garments BLR to LHR',
    'Hi,\n\nPlease share your air freight rate for 12 cartons of cotton garments, 240 kg, 1.8 CBM, Bengaluru (BLR) to London (LHR). Terms FCA. Ready on Thursday. General cargo, non-DG.\n\nRegards,\nAnkit Mehra\nSunrise Textiles', ['quotes'], { unread: 1 }],
  [202, 'INBOX', 52, 'Emirates SkyCargo Bookings', 'bookings@skycargo.example.com', 'Booking confirmed: AWB 176-12345690 BOM-DXB EK 501',
    'Dear customer,\n\nYour booking is confirmed.\nAWB 176-12345690, flight EK 501 on 2 January, Mumbai (BOM) to Dubai (DXB).\n2 pieces, 310 kg, chargeable 400 kg.\nCargo acceptance cut-off: 4 hours before departure.\n\nEmirates SkyCargo', ['bookings'], {}],
  [203, 'INBOX', 75, 'Meera Iyer', 'meera@coastline-pharma.example.com', 'Urgent: temperature-controlled shipment MAA to SIN tomorrow',
    'Hello,\n\nWe need to move 5 boxes of vaccines (2-8 °C), 95 kg, 0.6 CBM, from Chennai (MAA) to Singapore (SIN) tomorrow. Please confirm space and price today.\n\nMeera Iyer\nCoastline Pharma', ['quotes', 'urgent'], { unread: 1, starred: true }],
  [204, 'INBOX', 110, 'Customs Desk, Dubai', 'clearance@dxb-customs-agent.example.com', 'Customs hold: HAWB LHQ-2611 needs commercial invoice',
    'Dear team,\n\nShipment HAWB LHQ-2611 is on hold at Dubai customs. Please send the signed commercial invoice and the certificate of origin so we can file the declaration.\n\nCustoms Desk', ['customs', 'urgent'], { unread: 1 }],
  [205, 'INBOX', 160, 'Rohit Bansal', 'rohit@bansal-engineering.example.com', 'Rate for machine parts DEL to ORD',
    'Hi,\n\nCan you quote 1 crate of machine parts, 420 kg, crate size 150 x 110 x 90 cm, from Delhi (DEL) to Chicago (ORD)? EXW our factory in Noida.\n\nThanks,\nRohit', ['quotes'], {}],
  [206, 'INBOX', 220, 'Qatar Airways Cargo', 'notify@qrcargo.example.com', 'Flight arrived: AWB 157-55500021 QR 557 at DOH',
    'Status update for AWB 157-55500021.\n\nQR 557 arrived at Doha (DOH). Connection to QR 003 to London (LHR) is planned for tonight.\n\nQatar Airways Cargo', ['bookings'], {}],
  [207, 'INBOX', 300, 'Accounts, Apex Global', 'accounts@apex-global.example.com', 'Payment advice: invoice INV-2026-0451',
    'Dear team,\n\nWe have paid USD 1,296.00 against invoice INV-2026-0451 today. Payment reference APX-PAY-7781.\n\nAccounts\nApex Global Logistics Corp', ['finance'], {}],
  [208, 'INBOX', 410, 'Sana Qureshi', 'sana@orchid-exports.example.com', 'Lithium batteries to Frankfurt: can you handle DG?',
    'Hello,\n\nWe have 4 cartons of lithium-ion batteries (UN3480), 60 kg, for Frankfurt (FRA). Do you handle dangerous goods by air? Please share the documents you need.\n\nSana Qureshi\nOrchid Exports', ['quotes'], {}],
  [209, 'INBOX', 520, 'Lufthansa Cargo', 'ops@lh-cargo.example.com', 'Offload notice: AWB 020-12345686 moved to next flight',
    'Dear partner,\n\nAWB 020-12345686 was offloaded from LH 761 due to space. It is rebooked on LH 763, departing tomorrow 02:10.\n\nLufthansa Cargo', ['bookings', 'urgent'], {}],
  [210, 'INBOX', 700, 'Vikram Rao', 'vikram@rao-foods.example.com', 'Spices to Toronto: 800 kg, need best price',
    'Hi,\n\nPlease quote 800 kg of packed spices, 32 cartons, about 4 CBM, from Mumbai (BOM) to Toronto (YYZ). CPT Toronto. Ready next week.\n\nVikram Rao\nRao Foods', ['quotes'], {}],
  [211, 'INBOX', 900, 'LinkedIn', 'notifications@linkedin.example.com', 'You appeared in 12 searches this week',
    'You appeared in 12 searches this week. See who is looking at your profile.', [], {}],
  [212, 'INBOX', 1100, 'Neha Kapoor', 'neha@kapoor-handicrafts.example.com', 'Re: sample shipment to New York',
    'Thanks for the quote. We would like to go ahead with the Air India option. Please book it and send the AWB.\n\nNeha', ['bookings'], {}],
  [213, 'INBOX', 1400, 'Airport Warehouse BOM', 'warehouse@bom-gha.example.com', 'Cargo received at warehouse: 2 pallets for EK 501',
    'Cargo for AWB 176-12345690 received at the Mumbai cargo terminal. 2 pallets, 312 kg on our scale. X-ray screening done.', ['bookings'], {}],
  [214, 'INBOX', 1700, 'Tax Office Reminder', 'alerts@gst-reminders.example.com', 'Reminder: monthly return due on 11 January',
    'This is a reminder that your monthly return is due on 11 January.', ['finance'], {}],
  [215, 'INBOX', 2100, 'Farhan Ali', 'farhan@ali-leather.example.com', 'Leather goods HYD to MXP, 6 cartons',
    'Hello,\n\nWe need a rate for 6 cartons of leather bags, 150 kg, Hyderabad (HYD) to Milan (MXP). Please include pickup from our unit.\n\nFarhan Ali', ['quotes'], {}],
  // Sent
  [221, 'SENT', 40, 'Logistics Operations Desk', DESK.email, 'Re: Air freight quote: 2 pallets Mumbai to Dubai',
    'Hi Priya,\n\nThanks, we are checking space with the airlines. Could you confirm the pallet size?\n\nRegards,\nLogistics Operations Desk', [], { to: 'Priya Shah <priya.shah@apex-global.example.com>' }],
  [222, 'SENT', 260, 'Logistics Operations Desk', DESK.email, 'Quotation QT-2026-0012: Mumbai to Dubai',
    'Dear Priya,\n\nPlease find our quotation QT-2026-0012 for 2 pallets, Mumbai to Dubai. Emirates SkyCargo, direct, USD 1,296.00 all in. Valid for 7 days.\n\nBest regards,\nLogistics Operations Desk', ['quotes'], { to: 'Priya Shah <priya.shah@apex-global.example.com>' }],
  [223, 'SENT', 800, 'Logistics Operations Desk', DESK.email, 'Pre-alert: AWB 157-55500021 DEL-LHR',
    'Dear team,\n\nPre-alert for AWB 157-55500021, 3 pieces, 180 kg, QR 557 / QR 003 to London. Documents attached.\n\nLogistics Operations Desk', ['bookings'], { to: 'Import Desk <imports@uk-agent.example.com>' }],
  [224, 'SENT', 1500, 'Logistics Operations Desk', DESK.email, 'Invoice INV-2026-0451',
    'Dear Accounts team,\n\nPlease find invoice INV-2026-0451 for USD 1,296.00, due in 30 days.\n\nLogistics Operations Desk', ['finance'], { to: 'Accounts, Apex Global <accounts@apex-global.example.com>' }],
  // Archive
  [231, 'ARCHIVE', 4300, 'Gulf Auto Spares', 'ops@gulf-auto.example.com', 'Delivered: 2 pallets received in Dubai',
    'Received both pallets in good condition. Thank you.', ['bookings'], {}],
  [232, 'ARCHIVE', 6000, 'Air India Cargo', 'cargo@airindia.example.com', 'Rate update for January: BOM-JFK',
    'Our January general cargo rates for Mumbai to New York are attached.', [], {}],
  [233, 'ARCHIVE', 8600, 'Kiran Shah', 'kiran@shah-exports.example.com', 'Thanks for the quick delivery',
    'Thanks for handling our December shipment so quickly.', [], {}],
  // Trash
  [241, 'TRASH', 3000, 'Promo Deals', 'offers@promo-deals.example.com', '50% off office chairs this week',
    'Big savings on office chairs this week only.', [], {}],
  [242, 'TRASH', 5200, 'Webinar Team', 'events@webinars.example.com', 'Join our webinar on growth marketing',
    'Register now for our webinar on growth marketing.', [], {}],
];

const EXTRA = ROWS.map(([id, folder, min, name, email, subject, body, labels, x]) => ({
  thread: {
    id, account_id: 9991, provider_thread_id: `demo-${id}`, subject, snippet: body.replace(/\s+/g, ' ').slice(0, 110),
    first_message_at: ago(min), last_message_at: ago(min), message_count: 1, unread_count: x.unread || 0,
    has_attachments: false, is_archived: folder === 'ARCHIVE', is_starred: !!x.starred,
    sender_name: name, sender_email: email, folder, labels,
  },
  message: {
    id: id * 10, account_id: 9991, thread_id: id, provider_message_id: `demo-msg-${id}`, sender_name: name, sender_email: email,
    recipients: x.to ? [{ name: x.to.split(' <')[0], email: x.to.match(/<(.+)>/)[1] }] : [DESK], subject,
    body_snippet: body.slice(0, 110), body_text: body, body_html: html(body), has_attachments: false,
    is_read: !x.unread, is_draft: false, received_at: ago(min), sent_at: ago(min), attachments: [],
  },
}));

// The original three sample emails stay in the inbox; their labels are added here.
const BASE_LABELS = { 101: ['quotes'], 102: ['quotes'], 103: ['bookings'] };
const ALL = [
  ...DEV_FIXTURE_THREADS.map((t) => ({ ...t, folder: 'INBOX', labels: BASE_LABELS[t.id] || [] })),
  ...EXTRA.map((e) => e.thread),
];
for (const e of EXTRA) {
  DEV_FIXTURE_THREAD_DETAILS_MAP[e.thread.id] = { thread: e.thread, messages: [e.message], lead_associations: [], customer_associations: [], rfq_associations: [] };
}

// What the demo pretends it read from the quote requests above.
const read = (threadId, entities) => [{
  id: 9000 + threadId, thread_id: threadId, is_logistics_related: true, processing_status: 'PROCESSED', intent: 'RFQ_REQUEST',
  confidence: 0.9, review_status: 'PENDING_REVIEW', extracted_entities: JSON.stringify({ transport_mode: 'AIR', ...entities }),
  missing_fields: '[]', ambiguous_fields: '[]', source_evidence: '[]',
}];
Object.assign(DEV_FIXTURE_INSIGHTS, {
  201: read(201, { origin: 'Bengaluru (BLR)', destination: 'London (LHR)', weight_kg: 240, volume_cbm: 1.8, pieces: 12, commodity: 'Cotton garments', incoterms: 'FCA', ready_date: 'Thursday', dangerous_goods: false }),
  203: read(203, { origin: 'Chennai (MAA)', destination: 'Singapore (SIN)', weight_kg: 95, volume_cbm: 0.6, pieces: 5, commodity: 'Vaccines, 2-8 °C', ready_date: 'Tomorrow' }),
  205: read(205, { origin: 'Delhi (DEL)', destination: 'Chicago (ORD)', weight_kg: 420, pieces: 1, commodity: 'Machine parts', incoterms: 'EXW' }),
  208: read(208, { destination: 'Frankfurt (FRA)', weight_kg: 60, pieces: 4, commodity: 'Lithium-ion batteries (UN3480)', dangerous_goods: true }),
  210: read(210, { origin: 'Mumbai (BOM)', destination: 'Toronto (YYZ)', weight_kg: 800, volume_cbm: 4, pieces: 32, commodity: 'Packed spices', incoterms: 'CPT', ready_date: 'Next week' }),
  215: read(215, { origin: 'Hyderabad (HYD)', destination: 'Milan (MXP)', weight_kg: 150, pieces: 6, commodity: 'Leather bags' }),
  211: [{ id: 9211, thread_id: 211, is_logistics_related: false, processing_status: 'PROCESSED', intent: 'OTHER', confidence: 0.98, extracted_entities: '{}' }],
  214: [{ id: 9214, thread_id: 214, is_logistics_related: false, processing_status: 'PROCESSED', intent: 'OTHER', confidence: 0.95, extracted_entities: '{}' }],
});

// Folder moves, stars, labels and read state the visitor changed, kept between visits.
const KEY = 'lhq_demo_mailbox_v1';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode: changes last this visit */ } };

function withChanges(t) {
  const c = load()[t.id] || {};
  return { ...t, ...c, is_archived: (c.folder || t.folder) === 'ARCHIVE' };
}

export function demoThreads(folderType = 'INBOX') {
  const all = ALL.map(withChanges);
  const list = folderType === 'STARRED' ? all.filter((t) => t.is_starred && t.folder !== 'TRASH')
    : folderType.startsWith('LABEL:') ? all.filter((t) => t.folder !== 'TRASH' && t.labels.includes(folderType.slice(6)))
      : all.filter((t) => t.folder === folderType);
  return list.sort((a, b) => new Date(b.last_message_at) - new Date(a.last_message_at));
}

export function demoFolderCounts() {
  const all = ALL.map(withChanges);
  const count = (f) => all.filter(f).length;
  return {
    INBOX: { total: count((t) => t.folder === 'INBOX'), unread: count((t) => t.folder === 'INBOX' && t.unread_count > 0) },
    SENT: { total: count((t) => t.folder === 'SENT'), unread: 0 },
    ARCHIVE: { total: count((t) => t.folder === 'ARCHIVE'), unread: 0 },
    TRASH: { total: count((t) => t.folder === 'TRASH'), unread: 0 },
    STARRED: { total: count((t) => t.is_starred && t.folder !== 'TRASH'), unread: 0 },
    labels: Object.fromEntries(demoLabels().map((l) => [l.id, count((t) => t.folder !== 'TRASH' && t.labels.includes(l.id))])),
  };
}

export function updateDemoThread(id, change) {
  const s = load();
  s[id] = { ...(s[id] || {}), ...change };
  save(s);
}

// The demo's folder list, with live counts, and the thread as the visitor changed it.
export function demoFolders() {
  const c = demoFolderCounts();
  return [
    { id: 1, account_id: 9991, display_name: 'Inbox', folder_type: 'INBOX', unread_item_count: c.INBOX.unread, total_item_count: c.INBOX.total },
    { id: 6, account_id: 9991, display_name: 'Starred', folder_type: 'STARRED', unread_item_count: 0, total_item_count: c.STARRED.total },
    { id: 2, account_id: 9991, display_name: 'Sent', folder_type: 'SENT', unread_item_count: 0, total_item_count: c.SENT.total },
    { id: 4, account_id: 9991, display_name: 'Archive', folder_type: 'ARCHIVE', unread_item_count: 0, total_item_count: c.ARCHIVE.total },
    { id: 5, account_id: 9991, display_name: 'Trash', folder_type: 'TRASH', unread_item_count: 0, total_item_count: c.TRASH.total },
    ...demoLabels().map((l) => ({ id: `label:${l.id}`, account_id: 9991, display_name: l.name, folder_type: `LABEL:${l.id}`, color: l.color, is_label: true, total_item_count: c.labels[l.id] })),
  ];
}

export function demoThread(id) {
  const t = ALL.find((x) => x.id === Number(id));
  return t ? withChanges(t) : null;
}
