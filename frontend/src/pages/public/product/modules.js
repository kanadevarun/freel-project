/**
 * modules.js — the product pages of the public site.
 *
 * Pure data (no React), so the menus, routes, page titles and the sitemap can
 * all read it. Everything here describes what LogisticsHQ actually does today;
 * nothing promises a feature, number or carrier the product doesn't have.
 *
 * Services = what the platform does (one page per module).
 * Solutions = who it is for and how it connects (carriers).
 */

export const MODULES = [
  {
    id: 'sales-crm',
    path: '/services/sales-crm',
    icon: 'Users',
    color: 'violet',
    menuTitle: 'Sales & CRM',
    menuDesc: 'Leads, customers and a shared inbox',
    metaTitle: 'Sales & CRM for Freight Forwarders',
    metaDescription:
      'Track leads and customers, work your shared Gmail or Outlook inbox, and turn customer emails into RFQs, all inside LogisticsHQ.',
    badge: 'Sales & CRM',
    lead: 'Win more freight with',
    accent: 'one sales workspace',
    subtitle:
      'Every lead, customer and email thread in one place. Connect your team inbox, see who needs a follow-up, and turn a customer\'s email into an RFQ without retyping it.',
    image: '/images/product/email.webp',
    imageAlt: 'The LogisticsHQ email workspace reading a freight quote request (sample data)',
    facts: [
      { label: 'Inbox', value: 'Gmail and Outlook' },
      { label: 'Leads', value: 'Add, import or from email' },
      { label: 'Emails to RFQs', value: 'Read for you, checked by you' },
    ],
    features: [
      { icon: 'Inbox', title: 'Shared team inbox', text: 'Connect your Gmail or Outlook mailbox and work customer emails together, with each thread linked to its lead or customer.' },
      { icon: 'Sparkles', title: 'Emails read for you', text: 'LogisticsHQ picks out the route, cargo, containers and dates from a quote request and flags what is missing. You review before anything is created.' },
      { icon: 'UserPlus', title: 'Leads that move', text: 'Add leads by hand, import a CSV, or capture them from email. Follow each one from new to qualified to RFQ.' },
      { icon: 'Building2', title: 'Customer records', text: 'Contacts, addresses, payment terms and the full history of RFQs, quotes, shipments and invoices for every customer.' },
      { icon: 'Send', title: 'Outreach campaigns', text: 'Group leads into campaigns and keep track of who you have contacted and who replied.' },
      { icon: 'ShieldCheck', title: 'Your data only', text: 'Each company sees only its own leads, customers and mail, and each person only the sections their role allows.' },
    ],
    steps: [
      { title: 'An email arrives', text: 'A customer asks for a rate in your shared inbox.' },
      { title: 'It is read and linked', text: 'The request is matched to the lead or customer, and its details are picked out.' },
      { title: 'You check it', text: 'Missing or unclear details are flagged so you can ask before quoting.' },
      { title: 'It becomes an RFQ', text: 'One click turns the email into an RFQ, ready for pricing.' },
    ],
    faqs: [
      { q: 'Which email providers can I connect?', a: 'Gmail and Outlook mailboxes. You can connect a shared team mailbox or personal ones.' },
      { q: 'Does it create RFQs on its own?', a: 'No. It suggests the details it found and flags what is missing; a person reviews and creates the RFQ.' },
      { q: 'Can I bring my existing leads?', a: 'Yes. Import them from a CSV file, or add them one by one.' },
    ],
    related: ['quotes', 'team-control'],
  },
  {
    id: 'quotes',
    path: '/services/quotes',
    icon: 'FileText',
    color: 'indigo',
    menuTitle: 'RFQs & Quotes',
    menuDesc: 'From rate request to accepted quote',
    metaTitle: 'RFQ & Freight Quotation Software',
    metaDescription:
      'Manage freight RFQs from enquiry to win, build quotes with costs and margins, get them approved, and let customers accept online.',
    badge: 'RFQs & Quotes',
    lead: 'Quote faster,',
    accent: 'without losing margin',
    subtitle:
      'Every rate request moves from new to quoting to won, with nothing lost in email. Build quotes line by line, see your margin before you send, and let the customer accept online.',
    image: '/images/product/quotations.webp',
    imageAlt: 'The LogisticsHQ quotations list with stages, prices and margins (sample data)',
    facts: [
      { label: 'RFQ stages', value: 'New, Quoting, Won, Lost' },
      { label: 'Approval', value: 'Before a quote is sent' },
      { label: 'Customer', value: 'Accepts online or by PDF' },
    ],
    features: [
      { icon: 'ClipboardList', title: 'RFQs in one pipeline', text: 'See every request by stage, with a readiness check that shows which details are still missing before you price.' },
      { icon: 'Calculator', title: 'Quotes line by line', text: 'Add freight, origin, destination and document charges. Cost, sell price and margin are worked out for you.' },
      { icon: 'BookMarked', title: 'Templates', text: 'Save the charges you use on a lane as a template and start the next quote from it.' },
      { icon: 'CheckCircle2', title: 'Approval before sending', text: 'A quote goes for review and approval before it reaches the customer, so no unchecked price goes out.' },
      { icon: 'Link2', title: 'Online acceptance', text: 'Send the quote as a PDF or a secure link. The customer can accept or decline it online, and you see it straight away.' },
      { icon: 'Clock', title: 'Validity that counts', text: 'Every quote has a valid-until date. Expired quotes are marked, and only accepted quotes can become bookings.' },
    ],
    steps: [
      { title: 'RFQ comes in', text: 'From email, the website or typed in by your team.' },
      { title: 'You price it', text: 'Add charges or start from a template; see the margin.' },
      { title: 'It is approved', text: 'A manager reviews it, or asks for changes.' },
      { title: 'Customer accepts', text: 'Online or by reply, and the RFQ is marked won.' },
      { title: 'It becomes a booking', text: 'The accepted quote turns into a carrier booking.' },
    ],
    faqs: [
      { q: 'Can I send a quote without approval?', a: 'No. Quotes are reviewed and approved first; whoever has the approval permission in your team signs them off.' },
      { q: 'Which modes can I quote?', a: 'Ocean (FCL and LCL), air and road. Each quote records its mode, service type, Incoterm and payment terms.' },
      { q: 'What happens when a quote expires?', a: 'It is shown as expired and can\'t be turned into a booking. Copy it into a new quote with fresh rates.' },
    ],
    related: ['carrier-bookings', 'sales-crm'],
  },
  {
    id: 'carrier-bookings',
    path: '/services/carrier-bookings',
    icon: 'Anchor',
    color: 'teal',
    menuTitle: 'Bookings & Schedules',
    menuDesc: 'Book carriers and find sailings',
    metaTitle: 'Carrier Bookings, Sailing Schedules & Contract Rates',
    metaDescription:
      'Book space with MSC and Maersk, search MSC and ONE sailing schedules, and use your carrier contract rates, from inside LogisticsHQ.',
    badge: 'Bookings & Schedules',
    lead: 'Book carriers',
    accent: 'without leaving your desk',
    subtitle:
      'Send bookings to the carrier, see when they are confirmed, and find the right sailing first. Your own carrier accounts, connected once and used by the whole team.',
    image: '/images/product/bookings.webp',
    imageAlt: 'The LogisticsHQ carrier bookings list with status from the carrier (sample data)',
    secondImage: '/images/product/schedules.webp',
    secondImageAlt: 'Searching MSC sailing schedules in LogisticsHQ',
    facts: [
      { label: 'Book with', value: 'MSC and Maersk' },
      { label: 'Schedules', value: 'MSC and ONE' },
      { label: 'Contract rates', value: 'MSC, Maersk and ONE' },
    ],
    features: [
      { icon: 'Ship', title: 'Bookings sent to the carrier', text: 'Send a booking request to MSC or Maersk from the app and follow it to confirmation, amendment or cancellation.' },
      { icon: 'CalendarSearch', title: 'Sailing schedules', text: 'Search point-to-point sailings, vessel voyages and port schedules from MSC and ONE, then send a sailing straight into an RFQ.' },
      { icon: 'Timer', title: 'Port call times', text: 'See planned and estimated arrival and departure times at each port call from MSC.' },
      { icon: 'Receipt', title: 'Your contract rates', text: 'Bring in your contract rates from MSC, Maersk and ONE and use them when you build a quote.' },
      { icon: 'AlertTriangle', title: 'Bookings that need you', text: 'Bookings waiting on the carrier, rejected or unclear are counted on their own, so nothing waits unnoticed.' },
      { icon: 'KeyRound', title: 'Your own carrier accounts', text: 'Connect with your own carrier API credentials. They are stored encrypted and used only for your company.' },
    ],
    steps: [
      { title: 'Find a sailing', text: 'Search the carrier\'s schedule for your lane and dates.' },
      { title: 'Quote is accepted', text: 'The customer accepts and the booking is created.' },
      { title: 'Send to the carrier', text: 'The request goes to MSC or Maersk.' },
      { title: 'Carrier confirms', text: 'The status updates and the shipment is created.' },
    ],
    faqs: [
      { q: 'Which carriers are connected?', a: 'Bookings: MSC and Maersk. Schedules: MSC and ONE. Contract rates: MSC, Maersk and ONE. Tracking: MSC, Maersk, ONE and Hapag-Lloyd. See Carrier connections for the full list.' },
      { q: 'Do I need my own carrier account?', a: 'Yes. LogisticsHQ uses your company\'s own API access with each carrier, so the bookings and rates are yours.' },
      { q: 'Can I still book carriers that are not connected?', a: 'Yes. Create the booking in LogisticsHQ and record the carrier\'s answer yourself; everything else works the same.' },
    ],
    related: ['shipments', 'quotes'],
  },
  {
    id: 'shipments',
    path: '/services/shipments',
    icon: 'Container',
    color: 'blue',
    menuTitle: 'Shipments & Tracking',
    menuDesc: 'Milestones, problems and documents',
    metaTitle: 'Shipment Management & Container Tracking',
    metaDescription:
      'Follow every shipment from booking to delivery, with carrier tracking from MSC, Maersk, ONE and Hapag-Lloyd, problem alerts and documents in one place.',
    badge: 'Shipments & Tracking',
    lead: 'Every shipment,',
    accent: 'one clear view',
    subtitle:
      'Each shipment keeps its booking, customer, route, milestones, documents and costs together. Tracking comes from the carrier, and problems are flagged before the customer asks.',
    image: '/images/product/shipment-detail.webp',
    imageAlt: 'A LogisticsHQ shipment page with route, milestones and carrier details (sample data)',
    facts: [
      { label: 'Tracking from', value: 'MSC, Maersk, ONE, Hapag-Lloyd' },
      { label: 'Milestones', value: 'Booked to delivered' },
      { label: 'Documents', value: 'Checked and approved' },
    ],
    features: [
      { icon: 'Route', title: 'Milestones that make sense', text: 'Booked, departed, in transit, arrived and delivered, with planned and actual dates and how late or early each one is.' },
      { icon: 'Satellite', title: 'Carrier tracking', text: 'Refresh tracking from MSC, Maersk, ONE and Hapag-Lloyd. For other carriers, update milestones yourself.' },
      { icon: 'AlertOctagon', title: 'Problems flagged early', text: 'Delays and exceptions are raised on the shipment and counted on your dashboard until someone resolves them.' },
      { icon: 'FolderCheck', title: 'Documents in one place', text: 'Upload bills of lading, invoices and certificates, and approve or reject them with a reason.' },
      { icon: 'Wallet', title: 'Costs and billing', text: 'See the shipment\'s charges and margin, and create its invoice from the same page.' },
      { icon: 'Search', title: 'Find any shipment', text: 'Search by shipment, booking, B/L or container number, and filter by stage or problems.' },
    ],
    steps: [
      { title: 'Booking confirmed', text: 'The shipment is created from the booking.' },
      { title: 'Tracking updates', text: 'Carrier events move the milestones on.' },
      { title: 'Problems are flagged', text: 'Delays and exceptions show up for your team.' },
      { title: 'Delivered and billed', text: 'Close the shipment and invoice the customer.' },
    ],
    faqs: [
      { q: 'Which carriers can be tracked automatically?', a: 'MSC, Maersk, ONE and Hapag-Lloyd. For airlines, trucking companies and other carriers, you update the milestones yourself.' },
      { q: 'Can my customer see the tracking?', a: 'Not yet in their own login. Share updates with them by email from LogisticsHQ.' },
      { q: 'What counts as a problem?', a: 'A milestone running late, or an exception your team or the carrier raises, such as a hold or a rollover.' },
    ],
    related: ['carrier-bookings', 'billing'],
  },
  {
    id: 'billing',
    path: '/services/billing',
    icon: 'Receipt',
    color: 'emerald',
    menuTitle: 'Billing & Finance',
    menuDesc: 'Invoices, payments and reports',
    metaTitle: 'Freight Invoicing, Payments & Reports',
    metaDescription:
      'Invoice shipments, record part and full payments, follow overdue balances, issue debit and credit notes, and see your numbers in reports.',
    badge: 'Billing & Finance',
    lead: 'Get paid for',
    accent: 'every shipment',
    subtitle:
      'Invoice straight from the shipment, record payments as they come in, and see what is overdue at a glance. Debit and credit notes and reports are built in.',
    image: '/images/product/invoices.webp',
    imageAlt: 'The LogisticsHQ invoices list with balances and overdue invoices (sample data)',
    secondImage: '/images/product/reports.webp',
    secondImageAlt: 'LogisticsHQ reports worked out from your own records',
    facts: [
      { label: 'Invoices', value: 'Draft, issued, paid' },
      { label: 'Payments', value: 'Part or full' },
      { label: 'Adjustments', value: 'Debit and credit notes' },
    ],
    features: [
      { icon: 'FileSpreadsheet', title: 'Invoices from shipments', text: 'Create an invoice from the shipment\'s charges. Lines set the total, and only issued invoices can be paid.' },
      { icon: 'Banknote', title: 'Payments and balances', text: 'Record part or full payments; the balance and status update on their own, and overpayments are refused.' },
      { icon: 'CalendarClock', title: 'Overdue at a glance', text: 'See what is due, overdue and by how many days, for every customer.' },
      { icon: 'FileMinus', title: 'Debit and credit notes', text: 'Adjust an invoice after it is issued with a debit or credit note linked to it.' },
      { icon: 'MailCheck', title: 'Reminders you approve', text: 'Payment reminders are drafted for overdue invoices, and nothing is sent until someone approves it.' },
      { icon: 'BarChart3', title: 'Reports from your records', text: 'Shipments, revenue, quotes won and contracts, worked out from your own data and exportable as CSV.' },
    ],
    steps: [
      { title: 'Shipment delivered', text: 'Its charges are ready to bill.' },
      { title: 'Invoice issued', text: 'Draft it, check it, issue it.' },
      { title: 'Payments recorded', text: 'Part payments lower the balance.' },
      { title: 'Paid in full', text: 'The invoice closes on its own.' },
    ],
    faqs: [
      { q: 'Can I invoice in different currencies?', a: 'Yes. Each invoice has its own currency.' },
      { q: 'Can an invoice be changed after it is issued?', a: 'Not directly. Issue a debit or credit note against it, so the history stays clear.' },
      { q: 'Does it send reminders automatically?', a: 'It drafts them for overdue invoices. A person approves each one before it is sent.' },
    ],
    related: ['shipments', 'team-control'],
  },
  {
    id: 'team-control',
    path: '/services/team-control',
    icon: 'ShieldCheck',
    color: 'amber',
    menuTitle: 'Team & Approvals',
    menuDesc: 'Roles, approvals and audit log',
    metaTitle: 'Roles, Permissions, Approvals & Audit Log',
    metaDescription:
      'Give every person the access their job needs, approve quotes and messages before they go out, and see who did what in the audit log.',
    badge: 'Team & Approvals',
    lead: 'Grow the team,',
    accent: 'keep control',
    subtitle:
      'Sales sees sales, finance sees finance, and managers approve what goes out. Every important action is recorded, so you always know who did what.',
    image: '/images/product/roles.webp',
    imageAlt: 'LogisticsHQ roles and permissions settings (sample data)',
    facts: [
      { label: 'Roles', value: 'Ready-made or your own' },
      { label: 'Approvals', value: 'Quotes, messages, reports' },
      { label: 'Audit log', value: 'Who did what, when' },
    ],
    features: [
      { icon: 'UserCog', title: 'Roles for every job', text: 'Start from ready-made roles such as Sales, Operations and Finance, or create your own.' },
      { icon: 'LockKeyhole', title: 'Access by section', text: 'Choose, section by section, who can view, create, change and delete. The server checks it too, not just the screen.' },
      { icon: 'Stamp', title: 'Approvals', text: 'Quotes, outgoing messages and reports can wait for a manager\'s approval. You can\'t approve your own request.' },
      { icon: 'History', title: 'Audit log', text: 'Sign-ins, quotes sent, invoices issued and other key actions are recorded with the person and time.' },
      { icon: 'Building', title: 'Companies kept apart', text: 'Each company\'s data is separate. Nobody outside your company can open your records.' },
      { icon: 'Bell', title: 'Notifications', text: 'People are told when something needs them, such as an approval or a shipment problem.' },
    ],
    steps: [
      { title: 'Invite your team', text: 'Add people and give each a role.' },
      { title: 'Set the rules', text: 'Decide who can see and change each section.' },
      { title: 'Approve what matters', text: 'Managers sign off quotes and messages.' },
      { title: 'Review the log', text: 'See every key action afterwards.' },
    ],
    faqs: [
      { q: 'Can I create my own roles?', a: 'Yes. Start from a ready-made role or create one and pick its permissions section by section.' },
      { q: 'Is hiding a menu item the only protection?', a: 'No. The server checks every request against the person\'s role, so a hidden section can\'t be reached another way.' },
      { q: 'Can someone approve their own quote?', a: 'No. Approvals have to come from someone else.' },
    ],
    related: ['sales-crm', 'billing'],
  },
];

/** Carriers connected today, and what each connection does. Shown on the Carrier connections page. */
export const CARRIER_CAPABILITIES = {
  columns: ['Bookings', 'Tracking', 'Sailing schedules', 'Contract rates', 'Documents'],
  rows: [
    { carrier: 'MSC', cells: [true, true, true, true, false], note: 'Also vessel voyages, port call times and reference data' },
    { carrier: 'Maersk', cells: [true, true, false, true, true], note: 'Also spot rates' },
    { carrier: 'ONE (Ocean Network Express)', cells: [false, true, true, true, false] },
    { carrier: 'Hapag-Lloyd', cells: [false, true, false, false, false] },
  ],
};

export const CARRIER_CONNECTIONS = {
  id: 'carrier-connections',
  path: '/solutions/carrier-connections',
  icon: 'Plug',
  color: 'teal',
  menuTitle: 'Carrier connections',
  menuDesc: 'MSC, Maersk, ONE and Hapag-Lloyd',
  metaTitle: 'Carrier Connections: MSC, Maersk, ONE, Hapag-Lloyd',
  metaDescription:
    'Connect your own MSC, Maersk, ONE and Hapag-Lloyd accounts to LogisticsHQ for bookings, tracking, sailing schedules and contract rates.',
  badge: 'Carrier connections',
  lead: 'Your carriers,',
  accent: 'connected once',
  subtitle:
    'Connect your company\'s own carrier accounts and the whole team can book, track and search schedules from LogisticsHQ, without logging in to each carrier\'s website.',
  image: '/images/product/schedules.webp',
  imageAlt: 'Choosing between MSC and ONE schedules in LogisticsHQ',
  facts: [
    { label: 'Carriers', value: 'MSC, Maersk, ONE, Hapag-Lloyd' },
    { label: 'Accounts', value: 'Your own, stored encrypted' },
    { label: 'Others', value: 'Work by hand, same screens' },
  ],
  features: [
    { icon: 'KeyRound', title: 'Your own credentials', text: 'Enter your company\'s API credentials for each carrier once. They are stored encrypted and used only for your company.' },
    { icon: 'Activity', title: 'Connection status', text: 'See which carriers are connected and working, and which need attention, in Settings.' },
    { icon: 'Users', title: 'Shared by the team', text: 'Once a carrier is connected, everyone with the right role can use it.' },
    { icon: 'Hand', title: 'Other carriers too', text: 'Carriers that aren\'t connected still work: create bookings and update milestones yourself.' },
  ],
  steps: [],
  faqs: [
    { q: 'Where do I get carrier API credentials?', a: 'From each carrier\'s developer or API portal, usually through your account manager there.' },
    { q: 'Are more carriers coming?', a: 'Yes. Tell us which carriers you use and we will let you know when they are connected.' },
    { q: 'What if a carrier connection stops working?', a: 'Its status changes in Settings, and you can keep working by hand until it is fixed.' },
  ],
  related: ['carrier-bookings', 'shipments'],
};

/** Solutions by team: who LogisticsHQ is for, and which modules each team lives in. */
export const TEAMS = [
  {
    id: 'for-sales',
    path: '/solutions/for-sales',
    icon: 'Users',
    color: 'violet',
    menuTitle: 'Sales teams',
    menuDesc: 'Follow every lead and enquiry',
    metaTitle: 'LogisticsHQ for Freight Sales Teams',
    metaDescription:
      'Keep every lead, customer and rate enquiry in one place, reply from a shared inbox, and see which quotes are waiting on the customer.',
    badge: 'For sales teams',
    lead: 'Never lose an',
    accent: 'enquiry in email again',
    subtitle:
      'Every customer email, lead and rate request lands in one shared workspace. See who needs a reply, who is waiting for a quote, and which customers said yes.',
    image: '/images/product/rfqs.webp',
    imageAlt: 'RFQs grouped by stage in LogisticsHQ (sample data)',
    facts: [
      { label: 'Works with', value: 'Gmail and Outlook' },
      { label: 'You see', value: 'Leads, RFQs, quotes' },
      { label: 'Customers', value: 'Accept quotes online' },
    ],
    features: [
      { icon: 'Inbox', title: 'One inbox for the team', text: 'Customer emails in a shared workspace, linked to the right lead or customer, so anyone can pick up a thread.' },
      { icon: 'Sparkles', title: 'Enquiries read for you', text: 'Route, cargo and dates are picked out of a rate request, with anything missing flagged before you quote.' },
      { icon: 'ClipboardList', title: 'RFQs by stage', text: 'New, quoting, won and lost, with a count on each, so you know where every enquiry stands.' },
      { icon: 'Link2', title: 'Quotes customers can accept', text: 'Send an approved quote by PDF or a secure link and see the moment it is accepted.' },
      { icon: 'UserPlus', title: 'Leads to customers', text: 'Import or add leads, follow them up, and turn them into customers with their history kept.' },
      { icon: 'Send', title: 'Campaigns', text: 'Group leads into outreach campaigns and keep track of who replied.' },
    ],
    steps: [
      { title: 'Enquiry arrives', text: 'In the shared inbox or added by hand.' },
      { title: 'RFQ is created', text: 'From the email, with details picked out.' },
      { title: 'Pricing quotes it', text: 'The quote is built and approved.' },
      { title: 'You send it', text: 'The customer accepts online.' },
    ],
    faqs: [
      { q: 'Do I have to copy emails into the system?', a: 'No. Connect your mailbox and customer emails appear in LogisticsHQ, ready to link or turn into RFQs.' },
      { q: 'Can sales see finance data?', a: 'Only if their role allows it. Each role sees only the sections it needs.' },
    ],
    related: ['sales-crm', 'quotes'],
  },
  {
    id: 'for-pricing',
    path: '/solutions/for-pricing',
    icon: 'Calculator',
    color: 'indigo',
    menuTitle: 'Pricing desk',
    menuDesc: 'Build quotes and protect margin',
    metaTitle: 'LogisticsHQ for Freight Pricing Teams',
    metaDescription:
      'Price RFQs line by line, use your carrier contract rates, see the margin before you send, and keep every quote approved and on record.',
    badge: 'For the pricing desk',
    lead: 'Price every RFQ',
    accent: 'with the margin in view',
    subtitle:
      'Build quotes from charges and templates, check them against your carrier contract rates, and send nothing that has not been approved.',
    image: '/images/product/quotations.webp',
    imageAlt: 'Quotations with prices and margins in LogisticsHQ (sample data)',
    facts: [
      { label: 'Quotes', value: 'Cost, sell and margin' },
      { label: 'Contract rates', value: 'MSC, Maersk and ONE' },
      { label: 'Before sending', value: 'Review and approval' },
    ],
    features: [
      { icon: 'Calculator', title: 'Charges, not spreadsheets', text: 'Add freight, origin, destination and document charges; totals and margin are worked out as you go.' },
      { icon: 'BookMarked', title: 'Lane templates', text: 'Save the charges you use on a lane and start the next quote from them.' },
      { icon: 'Receipt', title: 'Contract rates to hand', text: 'Bring in your contract rates from MSC, Maersk and ONE and look them up while you price.' },
      { icon: 'CalendarSearch', title: 'Schedules alongside', text: 'Check MSC and ONE sailings for the lane and send a sailing straight into the RFQ.' },
      { icon: 'CheckCircle2', title: 'Approved before sent', text: 'Quotes go for review; a manager approves or asks for changes.' },
      { icon: 'Clock', title: 'Validity tracked', text: 'Each quote has a valid-until date and is marked when it expires.' },
    ],
    steps: [
      { title: 'RFQ is ready', text: 'The readiness check shows what is missing.' },
      { title: 'Build the quote', text: 'From charges, a template or contract rates.' },
      { title: 'Submit for review', text: 'A manager approves it.' },
      { title: 'Sales sends it', text: 'And the customer answers.' },
    ],
    faqs: [
      { q: 'Can I see my margin before sending?', a: 'Yes. Every charge has a cost and a sell price, and the quote shows the total margin.' },
      { q: 'Do I need carrier API access for contract rates?', a: 'Yes, for MSC, Maersk and ONE. Without it you can still enter rates by hand.' },
    ],
    related: ['quotes', 'carrier-bookings'],
  },
  {
    id: 'for-operations',
    path: '/solutions/for-operations',
    icon: 'Container',
    color: 'blue',
    menuTitle: 'Operations',
    menuDesc: 'Bookings, tracking and problems',
    metaTitle: 'LogisticsHQ for Freight Operations Teams',
    metaDescription:
      'Send bookings to carriers, follow shipments milestone by milestone with carrier tracking, and see every delay or exception in one list.',
    badge: 'For operations',
    lead: 'Know which shipments',
    accent: 'need you today',
    subtitle:
      'Bookings, tracking, documents and problems for every shipment, in one place. Carrier updates come in on their own, and anything late is flagged.',
    image: '/images/product/shipment-detail.webp',
    imageAlt: 'A shipment with its route and milestones in LogisticsHQ (sample data)',
    facts: [
      { label: 'Bookings with', value: 'MSC and Maersk' },
      { label: 'Tracking from', value: 'MSC, Maersk, ONE, Hapag-Lloyd' },
      { label: 'Problems', value: 'Flagged and counted' },
    ],
    features: [
      { icon: 'Ship', title: 'Bookings to the carrier', text: 'Send booking requests to MSC or Maersk and follow them to confirmation.' },
      { icon: 'AlertTriangle', title: 'Bookings that are stuck', text: 'Bookings waiting on the carrier, rejected or unclear are shown on their own.' },
      { icon: 'Satellite', title: 'Tracking that updates', text: 'Refresh carrier tracking for MSC, Maersk, ONE and Hapag-Lloyd shipments.' },
      { icon: 'AlertOctagon', title: 'Problems in one list', text: 'Delays and exceptions stay on the shipment and on your dashboard until resolved.' },
      { icon: 'FolderCheck', title: 'Documents checked', text: 'Upload, approve or reject each shipment\'s documents with a reason.' },
      { icon: 'Search', title: 'Find it fast', text: 'Search by shipment, booking, B/L or container number.' },
    ],
    steps: [
      { title: 'Quote accepted', text: 'The booking is created from it.' },
      { title: 'Booking confirmed', text: 'By the carrier, and the shipment opens.' },
      { title: 'Tracking runs', text: 'Milestones update; problems are flagged.' },
      { title: 'Delivered', text: 'Hand over to finance for billing.' },
    ],
    faqs: [
      { q: 'What about carriers that are not connected?', a: 'Create the booking and update its milestones by hand. Everything else, from documents to billing, works the same.' },
      { q: 'Can I see all late shipments at once?', a: 'Yes. Filter the shipments list by "Needs attention" to see every shipment with an open problem.' },
    ],
    related: ['carrier-bookings', 'shipments'],
  },
  {
    id: 'for-finance',
    path: '/solutions/for-finance',
    icon: 'Receipt',
    color: 'emerald',
    menuTitle: 'Finance',
    menuDesc: 'Invoices, payments and overdue',
    metaTitle: 'LogisticsHQ for Freight Finance Teams',
    metaDescription:
      'Invoice shipments, record payments, follow overdue balances and adjust with debit and credit notes, with every change on record.',
    badge: 'For finance',
    lead: 'Bill every shipment,',
    accent: 'chase every balance',
    subtitle:
      'Invoices come from the shipment\'s own charges, payments update the balance, and overdue invoices are easy to spot.',
    image: '/images/product/invoices.webp',
    imageAlt: 'Invoices with balances and due dates in LogisticsHQ (sample data)',
    facts: [
      { label: 'Invoices', value: 'From shipment charges' },
      { label: 'Payments', value: 'Part or full' },
      { label: 'Overdue', value: 'Shown by days late' },
    ],
    features: [
      { icon: 'FileSpreadsheet', title: 'Invoices from shipments', text: 'Start an invoice from the shipment; its lines set the total.' },
      { icon: 'Banknote', title: 'Payments recorded', text: 'Part and full payments, with overpayments refused.' },
      { icon: 'CalendarClock', title: 'Overdue tracked', text: 'See what is overdue and by how many days, customer by customer.' },
      { icon: 'FileMinus', title: 'Debit and credit notes', text: 'Adjust an issued invoice with a linked note.' },
      { icon: 'MailCheck', title: 'Reminders you approve', text: 'Reminders are drafted for overdue invoices; nothing is sent without approval.' },
      { icon: 'BarChart3', title: 'Reports and exports', text: 'Revenue and shipment reports from your own records, exportable as CSV.' },
    ],
    steps: [
      { title: 'Shipment delivered', text: 'Its charges are ready to bill.' },
      { title: 'Invoice issued', text: 'Checked and sent to the customer.' },
      { title: 'Payments come in', text: 'And the balance updates.' },
      { title: 'Closed', text: 'Paid in full, on record.' },
    ],
    faqs: [
      { q: 'Can a draft invoice be paid?', a: 'No. Only issued invoices take payments, so nothing is paid before it is final.' },
      { q: 'Can I export my invoices?', a: 'Yes. Lists and reports export as CSV for your accounting software.' },
    ],
    related: ['billing', 'team-control'],
  },
  {
    id: 'for-owners',
    path: '/solutions/for-owners',
    icon: 'Building2',
    color: 'amber',
    menuTitle: 'Owners & managers',
    menuDesc: 'See the business, keep control',
    metaTitle: 'LogisticsHQ for Freight Forwarding Owners & Managers',
    metaDescription:
      'See your enquiries, quotes, shipments and revenue in one place, decide who can do what, and approve what goes out to customers.',
    badge: 'For owners & managers',
    lead: 'Run the whole business',
    accent: 'from one place',
    subtitle:
      'From the first enquiry to the final payment, see how the business is doing, give each person the right access, and approve what matters.',
    image: '/images/product/reports.webp',
    imageAlt: 'Reports worked out from your own records in LogisticsHQ (sample data)',
    facts: [
      { label: 'You see', value: 'Enquiry to payment' },
      { label: 'Access', value: 'Role by role' },
      { label: 'Record', value: 'Audit log of key actions' },
    ],
    features: [
      { icon: 'BarChart3', title: 'The business at a glance', text: 'Open enquiries, quotes waiting, shipments moving and money owed, on one dashboard.' },
      { icon: 'UserCog', title: 'Roles for your team', text: 'Ready-made roles for sales, operations and finance, or your own.' },
      { icon: 'Stamp', title: 'Approve what goes out', text: 'Quotes and customer messages can wait for your sign-off.' },
      { icon: 'History', title: 'Audit log', text: 'See who sent, changed or approved what, and when.' },
      { icon: 'ShieldCheck', title: 'Your data stays yours', text: 'Each company\'s records are kept apart and checked on every request.' },
      { icon: 'KeyRound', title: 'Carrier accounts in one place', text: 'Connect your carrier accounts once for the whole team.' },
    ],
    steps: [
      { title: 'Set up the company', text: 'Invite your team and give them roles.' },
      { title: 'Connect carriers and email', text: 'Your own accounts, used by the team.' },
      { title: 'Work runs through it', text: 'Enquiries, quotes, shipments and invoices.' },
      { title: 'You see and approve', text: 'On the dashboard and in the audit log.' },
    ],
    faqs: [
      { q: 'How long does it take to start?', a: 'Book a demo and we will set up your company with you, including your carriers and mailbox.' },
      { q: 'Is my data shared with other forwarders?', a: 'No. Every company\'s data is separate and every request is checked against it.' },
    ],
    related: ['team-control', 'billing'],
  },
];

/** Rate comparison and compliance: honest product pages for the Solutions tools menu. */
export const TOOL_PAGES = [
  {
    id: 'rate-comparison',
    path: '/solutions/rate-comparison',
    icon: 'BarChart3',
    color: 'indigo',
    menuTitle: 'Rate comparison',
    menuDesc: 'Carrier and vendor rates side by side',
    metaTitle: 'Freight Rate Comparison & Margins',
    metaDescription:
      'Compare contract rates from MSC, Maersk and ONE with your own vendor rates, then quote with the buy rate, sell rate and margin on every charge.',
    badge: 'Rate comparison',
    lead: 'Know your buy rate',
    accent: 'before you quote',
    subtitle:
      'Pull contract rates from the carriers you have connected, add the rates your transporters and agents send you, and price each quote with the margin in view.',
    image: '/images/product/quotations.webp',
    imageAlt: 'Quotations with charges and margins in LogisticsHQ (sample data)',
    facts: [
      { label: 'Contract rates', value: 'MSC, Maersk, ONE' },
      { label: 'Vendor rates', value: 'Entered by your team' },
      { label: 'On every quote', value: 'Buy, sell and margin' },
    ],
    features: [
      { icon: 'Ship', title: 'Carrier contract rates', text: 'Look up your contracted ocean rates from MSC, Maersk and ONE once your accounts are connected.' },
      { icon: 'FileSpreadsheet', title: 'Your vendor rates', text: 'Record the rates transporters, airlines and overseas agents give you, so they are not lost in email.' },
      { icon: 'Wallet', title: 'Margin on every charge', text: 'Each charge on a quote has a buy rate and a sell rate, and the margin is worked out for you.' },
      { icon: 'ShieldCheck', title: 'Approval before sending', text: 'Quotes go to a manager for approval, so no one sends a price below cost by mistake.' },
      { icon: 'History', title: 'Rate history', text: 'See what you quoted on a lane before, and what the customer said.' },
      { icon: 'Calculator', title: 'Free calculators', text: 'Freight cost, CBM, volumetric weight and container load calculators, open to everyone.' },
    ],
    steps: [
      { title: 'Check the lane', text: 'Look up contract rates and the vendor rates your team has collected.' },
      { title: 'Pick the buy rate', text: 'Choose the carrier or vendor that fits the cargo, the date and the price.' },
      { title: 'Set your sell price', text: 'Add your sell rate per charge and see the margin straight away.' },
      { title: 'Send for approval', text: 'A manager checks the quote before it goes to the customer.' },
    ],
    faqs: [
      { q: 'Does LogisticsHQ show live market rates?', a: 'No. It shows your own contract rates from connected carriers and the rates your vendors give you. We do not sell market rate data.' },
      { q: 'Which carriers send contract rates?', a: 'MSC, Maersk and ONE, once you connect your own accounts. Other carriers\' rates can be entered by hand.' },
      { q: 'Can I see my margin before sending?', a: 'Yes. Every charge shows its buy rate, sell rate and margin, and the quote shows the total.' },
    ],
    related: ['quotes', 'carrier-connections'],
  },
  {
    id: 'compliance',
    path: '/solutions/compliance',
    icon: 'FolderCheck',
    color: 'amber',
    menuTitle: 'Documents & compliance',
    menuDesc: 'Document checks, HSN codes, duty',
    metaTitle: 'Shipping Documents & Compliance',
    metaDescription:
      'Keep invoices, packing lists, bills of lading and certificates on each shipment, approve or reject them with a reason, and look up HSN codes and duty.',
    badge: 'Documents & compliance',
    lead: 'The right papers,',
    accent: 'checked before they go',
    subtitle:
      'Every shipment keeps its own documents. Your team approves or rejects each one with a reason, and holds or missing papers are flagged as problems until they are fixed.',
    image: '/images/product/shipment-detail.webp',
    imageAlt: 'A shipment with its documents and problems in LogisticsHQ (sample data)',
    facts: [
      { label: 'Documents', value: 'On the shipment' },
      { label: 'Checks', value: 'Approve or reject' },
      { label: 'Free tools', value: 'HSN codes and duty' },
    ],
    features: [
      { icon: 'FileText', title: 'Documents on the job', text: 'Upload commercial invoices, packing lists, bills of lading and certificates to the shipment they belong to.' },
      { icon: 'CheckCircle2', title: 'Approve or reject', text: 'Each document is checked by your team, and a rejected one carries the reason.' },
      { icon: 'AlertTriangle', title: 'Problems flagged', text: 'Customs holds and missing documents are raised as problems on the shipment until someone resolves them.' },
      { icon: 'Search', title: 'HSN code lookup', text: 'Find HS headings in the free HSN reference and keep the code with the quote.' },
      { icon: 'Calculator', title: 'Duty estimates', text: 'Estimate Indian import duty with the free duty calculator before you quote.' },
      { icon: 'AlertOctagon', title: 'Dangerous goods guide', text: 'A free reference to the nine hazard classes and what each one needs.' },
    ],
    steps: [
      { title: 'Upload', text: 'Add the shipment\'s documents as they arrive from the customer or the carrier.' },
      { title: 'Check', text: 'Approve each one, or reject it with a reason so it can be fixed.' },
      { title: 'Flag', text: 'Anything missing or held is raised as a problem on the shipment.' },
      { title: 'Close', text: 'The problem is resolved and the shipment moves on.' },
    ],
    faqs: [
      { q: 'Does LogisticsHQ file with customs?', a: 'No. It does not file with ICEGATE or other customs systems. Your customs broker files; LogisticsHQ keeps the documents, checks and holds with the job.' },
      { q: 'Does it check documents automatically?', a: 'No. Your team approves or rejects each document. LogisticsHQ keeps the record of who checked what.' },
      { q: 'Are the HSN and duty tools free?', a: 'Yes. They are part of Trade Intelligence and open to everyone, with or without an account.' },
    ],
    related: ['shipments', 'quotes'],
  },
];

export const PRODUCT_PAGES = [...MODULES, CARRIER_CONNECTIONS, ...TOOL_PAGES, ...TEAMS];

export const moduleById = (id) => PRODUCT_PAGES.find((m) => m.id === id);
export const moduleByPath = (path) => PRODUCT_PAGES.find((m) => m.path === path);
