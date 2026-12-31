/**
 * mockEmailData.js — sample emails for demo mode only (made-up names and prices).
 * Thread 101 is linked to the demo's air RFQ 190 (BOM → DXB, 400 kg), so its step
 * panel shows the demo rate card prices; 102 is a new request; 103 is an airline update.
 */

const ago = (min) => new Date(Date.now() - min * 60 * 1000).toISOString();
const DESK = { name: 'Logistics Operations Desk', email: 'logistics.ops@freel-freight.com' };
const html = (text) => text.split('\n\n').map((p) => `<p>${p.replace(/\n/g, '<br/>')}</p>`).join('');

export const DEV_FIXTURE_ACCOUNT = {
  id: 9991,
  org_id: 1001,
  user_id: 2001,
  provider: 'OUTLOOK',
  email_address: DESK.email,
  display_name: DESK.name,
  access_level: 'SHARED_TEAM',
  allowed_roles: ['OPERATIONS', 'PRICING'],
  status: 'CONNECTED',
  is_primary: true,
  last_synced_at: ago(2),
};

export const DEV_FIXTURE_FOLDERS = [
  { id: 1, account_id: 9991, display_name: 'Inbox', folder_type: 'INBOX', unread_item_count: 2, total_item_count: 14 },
  { id: 2, account_id: 9991, display_name: 'Sent Items', folder_type: 'SENT', unread_item_count: 0, total_item_count: 8 },
  { id: 3, account_id: 9991, display_name: 'Drafts', folder_type: 'DRAFTS', unread_item_count: 0, total_item_count: 1 },
  { id: 4, account_id: 9991, display_name: 'Archive', folder_type: 'ARCHIVE', unread_item_count: 0, total_item_count: 45 },
  { id: 5, account_id: 9991, display_name: 'Trash', folder_type: 'TRASH', unread_item_count: 0, total_item_count: 3 },
];

export const DEV_FIXTURE_THREADS = [
  {
    id: 101,
    account_id: 9991,
    provider_thread_id: 'thread-air-bom-dxb',
    subject: 'Air freight quote: 2 pallets Mumbai to Dubai, 400 kg',
    snippet: 'Hi team, please quote air freight for 2 pallets of auto parts from Mumbai (BOM) to Dubai (DXB)...',
    first_message_at: ago(95),
    last_message_at: ago(25),
    message_count: 3,
    unread_count: 1,
    has_attachments: true,
    is_archived: false,
    is_starred: true,
    sender_name: 'Priya Shah',
    sender_email: 'priya.shah@apex-global.example.com',
    customer_id: 101,
    customer_name: 'Apex Global Logistics Corp',
  },
  {
    id: 102,
    account_id: 9991,
    provider_thread_id: 'thread-air-del-fra',
    subject: 'Rate request: pharma samples Delhi to Frankfurt',
    snippet: 'Hello, we need a price for 3 cartons, 180 kg, temperature controlled, Delhi to Frankfurt next week...',
    first_message_at: ago(140),
    last_message_at: ago(140),
    message_count: 1,
    unread_count: 1,
    has_attachments: false,
    is_archived: false,
    is_starred: false,
    sender_name: 'Rahul Verma',
    sender_email: 'rahul.verma@nova-pharma.example.com',
  },
  {
    id: 103,
    account_id: 9991,
    provider_thread_id: 'thread-awb-update',
    subject: 'Flight departed: AWB 176-12345675, EK 501 BOM to DXB',
    snippet: 'Your shipment AWB 176-12345675 departed Mumbai on EK 501 and is due in Dubai at 05:40...',
    first_message_at: ago(400),
    last_message_at: ago(400),
    message_count: 1,
    unread_count: 0,
    has_attachments: false,
    is_archived: false,
    is_starred: false,
    sender_name: 'Airline Cargo Updates',
    sender_email: 'cargo-updates@airline.example.com',
  },
];

const request101 = `Hi team,

Please quote air freight for 2 pallets of auto parts from Mumbai (BOM) to Dubai (DXB).

Gross weight 310 kg, volume 2.4 CBM. Cargo is ready on Monday. Packing list attached.

Thanks,
Priya Shah
Apex Global Logistics Corp`;

const ack101 = `Hi Priya,

Thanks, we are checking space with the airlines. Could you confirm the pallet size?

Regards,
Logistics Operations Desk`;

const dims101 = `Hi,

Each pallet is 120 x 100 x 100 cm. Packing list attached. Please send your best offers today.

Priya`;

const request102 = `Hello,

We need a price for 3 cartons of pharma samples, 180 kg in total, 1.5 CBM, from Delhi (DEL) to Frankfurt (FRA). They must stay at 2–8 °C.

Ready next Tuesday.

Regards,
Rahul Verma
Nova Pharma`;

const update103 = `Your shipment AWB 176-12345675 departed Mumbai (BOM) on EK 501 at 02:10 and is due in Dubai (DXB) at 05:40 local time.

This is an automated message.`;

export const DEV_FIXTURE_THREAD_DETAIL = {
  thread: DEV_FIXTURE_THREADS[0],
  messages: [
    {
      id: 3001,
      account_id: 9991,
      thread_id: 101,
      provider_message_id: 'msg-01',
      sender_name: 'Priya Shah',
      sender_email: 'priya.shah@apex-global.example.com',
      recipients: [DESK],
      subject: DEV_FIXTURE_THREADS[0].subject,
      body_snippet: DEV_FIXTURE_THREADS[0].snippet,
      body_text: request101,
      body_html: html(request101),
      has_attachments: false,
      is_read: true,
      is_draft: false,
      received_at: ago(95),
    },
    {
      id: 3002,
      account_id: 9991,
      thread_id: 101,
      provider_message_id: 'msg-02',
      sender_name: DESK.name,
      sender_email: DESK.email,
      recipients: [{ name: 'Priya Shah', email: 'priya.shah@apex-global.example.com' }],
      subject: `Re: ${DEV_FIXTURE_THREADS[0].subject}`,
      body_snippet: 'Thanks, we are checking space with the airlines...',
      body_text: ack101,
      body_html: html(ack101),
      has_attachments: false,
      is_read: true,
      is_draft: false,
      received_at: ago(60),
    },
    {
      id: 3003,
      account_id: 9991,
      thread_id: 101,
      provider_message_id: 'msg-03',
      sender_name: 'Priya Shah',
      sender_email: 'priya.shah@apex-global.example.com',
      recipients: [DESK],
      subject: `Re: ${DEV_FIXTURE_THREADS[0].subject}`,
      body_snippet: 'Each pallet is 120 x 100 x 100 cm. Packing list attached...',
      body_text: dims101,
      body_html: html(dims101),
      has_attachments: true,
      is_read: false,
      is_draft: false,
      received_at: ago(25),
      attachments: [
        {
          id: 7001, message_id: 3003, file_name: 'Packing_List_Apex_BOM_DXB.pdf', content_type: 'application/pdf', size_bytes: 84210,
          // Demo only: the page draws this sample packing list itself, as there is no server file.
          sample_doc: {
            doc_type: 'PACKING_LIST', document_number: 'PL-APEX-0412',
            letterhead: { name: 'APEX GLOBAL LOGISTICS CORP', address: 'Andheri East, Mumbai, India', tax_id: '' }, shipment_number: 'Not booked yet',
            booking_reference: 'Not booked yet', invoice_reference: 'APX-INV-2611',
            shipper_name: 'Apex Global Logistics Corp', shipper_address: 'Andheri East, Mumbai, India',
            consignee_name: 'Gulf Auto Spares LLC', consignee_address: 'Al Quoz, Dubai, UAE',
            items: [{ description: 'Auto spare parts (brake pads, filters)', packages: '2 pallets', net_weight: '290 kg', gross_weight: '310 kg', dimensions: '120 x 100 x 100 cm' }],
            total_packages: '2 pallets', total_net_weight: '290 kg', total_gross_weight: '310 kg',
          },
        },
      ],
    },
  ],
  lead_associations: [],
  customer_associations: [{ id: 1, thread_id: 101, customer_id: 101, customer_name: 'Apex Global Logistics Corp', association_type: 'AUTO_MATCH' }],
  rfq_associations: [{ id: 1, thread_id: 101, rfq_id: 190, association_type: 'AUTO_MATCH' }],
};

export const DEV_FIXTURE_THREAD_DETAIL_102 = {
  thread: DEV_FIXTURE_THREADS[1],
  messages: [
    {
      id: 3101,
      account_id: 9991,
      thread_id: 102,
      provider_message_id: 'msg-11',
      sender_name: 'Rahul Verma',
      sender_email: 'rahul.verma@nova-pharma.example.com',
      recipients: [DESK],
      subject: DEV_FIXTURE_THREADS[1].subject,
      body_snippet: DEV_FIXTURE_THREADS[1].snippet,
      body_text: request102,
      body_html: html(request102),
      has_attachments: false,
      is_read: false,
      is_draft: false,
      received_at: ago(140),
    },
  ],
  lead_associations: [],
  customer_associations: [],
  rfq_associations: [],
};

export const DEV_FIXTURE_THREAD_DETAIL_103 = {
  thread: DEV_FIXTURE_THREADS[2],
  messages: [
    {
      id: 3201,
      account_id: 9991,
      thread_id: 103,
      provider_message_id: 'msg-21',
      sender_name: 'Airline Cargo Updates',
      sender_email: 'cargo-updates@airline.example.com',
      recipients: [DESK],
      subject: DEV_FIXTURE_THREADS[2].subject,
      body_snippet: DEV_FIXTURE_THREADS[2].snippet,
      body_text: update103,
      body_html: html(update103),
      has_attachments: false,
      is_read: true,
      is_draft: false,
      received_at: ago(400),
    },
  ],
  lead_associations: [],
  customer_associations: [],
  rfq_associations: [],
};

export const DEV_FIXTURE_THREAD_DETAILS_MAP = {
  101: DEV_FIXTURE_THREAD_DETAIL,
  102: DEV_FIXTURE_THREAD_DETAIL_102,
  103: DEV_FIXTURE_THREAD_DETAIL_103,
};

// What the demo pretends LogisticsHQ read from each sample email.
const insight = (id, threadId, intent, entities, extra = {}) => ({
  id, thread_id: threadId, is_logistics_related: true, processing_status: 'PROCESSED', intent,
  confidence: 0.94, review_status: 'PENDING_REVIEW', extracted_entities: JSON.stringify(entities),
  missing_fields: '[]', ambiguous_fields: '[]', source_evidence: '[]', ...extra,
});

export const DEV_FIXTURE_INSIGHTS = {
  101: [insight(991, 101, 'RFQ_REQUEST', { origin: 'Mumbai (BOM)', destination: 'Dubai (DXB)', weight_kg: 310, pieces: 2, cargo_description: 'Auto parts on 2 pallets', ready_date: 'Monday' })],
  102: [insight(992, 102, 'RFQ_REQUEST', { origin: 'Delhi (DEL)', destination: 'Frankfurt (FRA)', weight_kg: 180, pieces: 3, cargo_description: 'Pharma samples, 2–8 °C', ready_date: 'Next Tuesday' }, {
    source_evidence: JSON.stringify(['3 cartons of pharma samples, 180 kg in total, 1.5 CBM, from Delhi (DEL) to Frankfurt (FRA)']),
  })],
  103: [{ id: 993, thread_id: 103, is_logistics_related: true, processing_status: 'PROCESSED', intent: 'SHIPMENT_UPDATE', confidence: 0.97, extracted_entities: '{}' }],
};
