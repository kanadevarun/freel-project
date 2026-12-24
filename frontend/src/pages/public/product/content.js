/**
 * Long-form content for each product page: the catchy feature headline, the
 * before/after story, three deep-dive spotlights and a photo scene.
 * Kept apart from modules.js (menus, meta, facts) so each page reads well.
 * Every claim here must match what the product really does; no invented figures.
 */
const S = (name) => `/images/product/scenes/${name}.webp`;
const P = (name) => `/images/product/${name}.webp`;

export const PAGE_CONTENT = {
  'sales-crm': {
    featuresTitle: 'Turn every inbox into a pipeline',
    featuresSub: 'Leads, customers and rate requests in one shared workspace, so no enquiry is left waiting in someone\'s mailbox.',
    shift: [
      { from: 'Rate requests buried in five personal inboxes', to: 'One shared inbox, every thread linked to its customer' },
      { from: 'Retyping routes and cargo from emails', to: 'Route, cargo and dates picked out for you to check' },
      { from: 'Leads tracked in a spreadsheet nobody updates', to: 'Leads that move from new to won, with every touch on record' },
      { from: '"Who replied to that customer?"', to: 'The whole history on the customer\'s page' },
    ],
    spotlights: [
      { kicker: 'Shared inbox', title: 'Your Gmail or Outlook, worked as a team', text: 'Connect the mailbox your customers already write to. Threads are linked to the right lead or customer, so anyone can pick up a conversation.', bullets: ['Gmail and Outlook', 'Threads linked to customers', 'Replies from the same place'], image: P('email'), alt: 'The shared email workspace in LogisticsHQ (sample data)', shot: true },
      { kicker: 'Enquiries to RFQs', title: 'From "please quote" to an RFQ in one step', text: 'When a customer asks for a rate, the route, cargo, container type and dates are picked out of the email. Anything unclear is flagged so you ask before you quote.', bullets: ['Details picked out for you', 'Gaps flagged before pricing', 'One click to create the RFQ'], image: P('rfqs'), alt: 'RFQs grouped by stage in LogisticsHQ (sample data)', shot: true },
      { kicker: 'Customers', title: 'Every customer, with their whole story', text: 'Contacts, addresses, payment terms and every RFQ, quote, shipment and invoice for that customer, on one page.', bullets: ['Contacts and terms', 'Full commercial history', 'Leads become customers'], image: S('for-sales'), alt: 'A freight sales desk at work' },
    ],
    scene: { image: S('sales-crm'), kicker: 'Built for freight sales', title: 'Spend the day selling, not searching', text: 'When every enquiry, reply and quote lives in one place, your team answers faster and nothing slips through.' },
  },
  quotes: {
    featuresTitle: 'Quote fast. Keep the margin.',
    featuresSub: 'Build a quote charge by charge, see your margin as you go, and get a manager\'s yes before it reaches the customer.',
    shift: [
      { from: 'Quotes built in Excel, one copy per salesperson', to: 'Quotes built line by line, with cost, sell and margin' },
      { from: 'Prices sent without anyone checking', to: 'Approval before any quote leaves the building' },
      { from: '"Which version did the customer accept?"', to: 'Online acceptance, recorded on the quote' },
      { from: 'Expired quotes still being honoured', to: 'A valid-until date on every quote, marked when it passes' },
    ],
    spotlights: [
      { kicker: 'RFQ pipeline', title: 'Every request, by stage', text: 'New, quoting, won and lost, with a count on each. A readiness check shows which details are still missing before anyone starts pricing.', bullets: ['Stages with counts', 'Readiness checklist', 'Search and filters'], image: P('rfqs'), alt: 'RFQs grouped by stage in LogisticsHQ (sample data)', shot: true },
      { kicker: 'Pricing', title: 'Margin on every single charge', text: 'Add freight, origin, destination and document charges. Each has a buy rate and a sell rate, and the totals and margin are worked out for you. Save a lane as a template and start the next quote from it.', bullets: ['Buy, sell and margin per charge', 'Lane templates', 'Contract rates to hand'], image: P('quotations'), alt: 'Quotations with charges and margins in LogisticsHQ (sample data)', shot: true },
      { kicker: 'Approval & acceptance', title: 'Checked, sent, accepted', text: 'A manager approves the quote or asks for changes. Send it as a PDF or a secure link; the customer accepts or declines online, and an accepted quote turns into a booking.', bullets: ['Manager approval', 'PDF or secure link', 'Accepted quotes become bookings'], image: S('quotes'), alt: 'A pricing desk reviewing a quote' },
    ],
    scene: { image: S('for-pricing'), kicker: 'From enquiry to booking', title: 'One record from the first email to the booking', text: 'The RFQ, the quote, the approval and the customer\'s answer stay together, so anyone can see where a deal stands.' },
  },
  'carrier-bookings': {
    featuresTitle: 'Book the ship without leaving your desk',
    featuresSub: 'Search sailings, send bookings and follow them to confirmation with the carriers you have connected.',
    shift: [
      { from: 'Logging in to each carrier\'s website', to: 'Bookings sent to MSC and Maersk from one screen' },
      { from: 'Copying sailing schedules into emails', to: 'MSC and ONE schedules searched next to the quote' },
      { from: 'Bookings stuck with nobody noticing', to: 'Bookings waiting on the carrier counted on their own' },
      { from: 'Contract rates in a PDF somewhere', to: 'Contract rates from MSC, Maersk and ONE, ready to use' },
    ],
    spotlights: [
      { kicker: 'Bookings', title: 'Send it, then follow it to "confirmed"', text: 'Create the booking from an accepted quote and send it to MSC or Maersk. Its status updates as the carrier answers, and the shipment opens when it is confirmed.', bullets: ['MSC and Maersk bookings', 'Status from the carrier', 'Shipment opens on confirmation'], image: P('bookings'), alt: 'Carrier bookings in LogisticsHQ (sample data)', shot: true },
      { kicker: 'Schedules', title: 'Find the right sailing first time', text: 'Search point-to-point sailings, vessel voyages and port schedules from MSC and ONE, and see planned and estimated port call times from MSC.', bullets: ['Point-to-point sailings', 'Vessel voyages', 'Port call times'], image: P('schedules'), alt: 'Searching sailing schedules in LogisticsHQ', shot: true },
      { kicker: 'Your accounts', title: 'Your carrier accounts, shared safely', text: 'Connect with your company\'s own carrier API credentials. They are stored encrypted, used only for your company, and the whole team can work with them.', bullets: ['Your own credentials', 'Stored encrypted', 'Shared by the team'], image: S('carrier-bookings'), alt: 'A container ship at sea' },
    ],
    scene: { image: S('port-team'), kicker: 'Ocean, made simpler', title: 'From sailing search to confirmed booking', text: 'Quote, schedule and booking stay on one job, so operations never has to ask sales what was promised.' },
  },
  shipments: {
    featuresTitle: 'Know where every container is',
    featuresSub: 'Milestones, carrier tracking, problems and documents on one page per shipment, and one list for all of them.',
    shift: [
      { from: 'Customers calling to ask "where is my cargo?"', to: 'The answer on one screen, with the latest arrival date' },
      { from: 'Checking four carrier websites every morning', to: 'Tracking refreshed from MSC, Maersk, ONE and Hapag-Lloyd' },
      { from: 'Delays discovered when the customer complains', to: 'Late and stuck shipments flagged for your team' },
      { from: 'Documents spread across email threads', to: 'Every document on the shipment, checked and approved' },
    ],
    spotlights: [
      { kicker: 'One clear view', title: 'Everything about a shipment, on one page', text: 'Route, carrier, vessel, containers, milestones with planned and actual dates, documents, costs and problems, all in one place.', bullets: ['Planned vs actual dates', 'Containers and vessel', 'Costs and documents'], image: P('shipment-detail'), alt: 'A shipment in LogisticsHQ with milestones and problems (sample data)', shot: true },
      { kicker: 'Problems', title: 'Delays raised before the customer calls', text: 'A shipment past its planned date is flagged as late, with the number of days. Holds and missing documents stay open as problems until someone resolves them.', bullets: ['Days-late flags', 'Open problems list', 'Resolve and close'], image: S('shipments'), alt: 'An operations lead reviewing shipments' },
      { kicker: 'Find anything', title: 'Search by any number you are given', text: 'Shipment, booking, B/L or container number: type it and go. Filter the list by status, carrier and date, and export it as a spreadsheet.', bullets: ['B/L and container search', 'Status and carrier filters', 'CSV export'], image: S('warehouse'), alt: 'Trucks arriving at a warehouse' },
    ],
    scene: { image: S('for-operations'), kicker: 'Operations, calmer', title: 'A morning that starts with a list, not a panic', text: 'Open LogisticsHQ and the shipments that need you today are already at the top.' },
  },
  billing: {
    featuresTitle: 'Close the loop on every job',
    featuresSub: 'Invoice from the shipment, record payments as they arrive, and see what every customer owes.',
    shift: [
      { from: 'Invoices retyped from the job file', to: 'Invoices created from the shipment\'s own charges' },
      { from: 'Payments matched in a spreadsheet', to: 'Part and full payments recorded; balances update themselves' },
      { from: 'Overdue invoices found at month end', to: 'Overdue amounts and days visible every day' },
      { from: 'Reminders sent in a hurry', to: 'Reminders drafted for you, sent only when approved' },
    ],
    spotlights: [
      { kicker: 'Invoices', title: 'An invoice that matches the job', text: 'Start the invoice from the shipment. Its lines set the total, it begins as a draft, and it is issued properly before any payment can be recorded.', bullets: ['From shipment charges', 'Draft, then issue', 'Debit and credit notes'], image: P('invoices'), alt: 'Invoices and balances in LogisticsHQ (sample data)', shot: true },
      { kicker: 'Payments', title: 'Every rupee accounted for', text: 'Record part payments and full payments. The balance and status update on their own, and paying more than is owed is refused.', bullets: ['Part payments', 'Automatic balances', 'Overpayments refused'], image: S('billing'), alt: 'Reviewing a delivery confirmation on a tablet' },
      { kicker: 'Reports', title: 'Numbers worked out from your own records', text: 'Shipments, revenue, quotes won and contracts, calculated from the data in LogisticsHQ and exportable as CSV.', bullets: ['Revenue and shipments', 'Quotes won', 'CSV export'], image: P('reports'), alt: 'Reports in LogisticsHQ (sample data)', shot: true },
    ],
    scene: { image: S('for-finance'), kicker: 'Finance, in step with operations', title: 'Delivered today, invoiced today', text: 'Because the invoice starts from the shipment, finance never waits for operations to send the details.' },
  },
  'team-control': {
    featuresTitle: 'Grow fast without losing control',
    featuresSub: 'Roles, approvals and a full record of who did what, so you can hand work to the team with confidence.',
    shift: [
      { from: 'Everyone can see and change everything', to: 'Each role sees only the sections it needs' },
      { from: 'Quotes sent before anyone checks them', to: 'Managers approve quotes and messages first' },
      { from: '"Who changed this invoice?"', to: 'An audit log with the person and the time' },
      { from: 'Shared passwords for carrier websites', to: 'Carrier accounts connected once, for the team' },
    ],
    spotlights: [
      { kicker: 'Roles', title: 'The right access for every job', text: 'Start from ready-made roles such as Sales, Operations and Finance, or create your own. Choose, section by section, who can view, create, change and delete. The server checks it on every request.', bullets: ['Ready-made roles', 'Section-by-section rights', 'Checked on the server'], image: P('roles'), alt: 'Roles and permissions in LogisticsHQ', shot: true },
      { kicker: 'Approvals', title: 'Nothing important goes out unchecked', text: 'Quotes, outgoing messages and reports can wait for a manager\'s approval. Nobody can approve their own work.', bullets: ['Quote approvals', 'Message approvals', 'No self-approval'], image: S('team-control'), alt: 'A team in a logistics control room' },
      { kicker: 'Audit log', title: 'A clear record of who did what', text: 'Sign-ins, quotes sent, invoices issued and other key actions are recorded with the person and the time. Each company\'s data is kept apart from every other company.', bullets: ['Who and when', 'Key actions recorded', 'Companies kept apart'], image: S('for-owners'), alt: 'An owner reviewing the business' },
    ],
    scene: { image: S('team-control'), kicker: 'Trust, built in', title: 'Hand over the work, keep the oversight', text: 'Give each person what they need to do their job, and see everything that matters in one place.' },
  },
  'carrier-connections': {
    featuresTitle: 'Plug in your carriers once',
    featuresSub: 'Connect your own accounts and the whole team books, tracks and searches schedules from LogisticsHQ.',
    shift: [
      { from: 'A different website and login for every carrier', to: 'MSC, Maersk, ONE and Hapag-Lloyd from one place' },
      { from: 'Passwords shared on sticky notes', to: 'Your API credentials, stored encrypted' },
      { from: 'Not sure if a connection still works', to: 'Connection status visible in Settings' },
      { from: 'Unconnected carriers mean a separate process', to: 'The same screens, worked by hand' },
    ],
    spotlights: [
      { kicker: 'Bookings', title: 'Book with MSC and Maersk', text: 'Send booking requests from an accepted quote and follow the carrier\'s answer to confirmation.', bullets: ['From the accepted quote', 'Carrier status updates', 'Shipment opens when confirmed'], image: P('bookings'), alt: 'Carrier bookings in LogisticsHQ (sample data)', shot: true },
      { kicker: 'Schedules & rates', title: 'Sailings and contract rates to hand', text: 'Search MSC and ONE sailings, and bring in contract rates from MSC, Maersk and ONE to price quotes.', bullets: ['MSC and ONE schedules', 'Contract rates', 'Used while quoting'], image: P('schedules'), alt: 'Choosing between MSC and ONE schedules in LogisticsHQ', shot: true },
      { kicker: 'Tracking', title: 'Tracking from four carriers', text: 'Refresh container milestones from MSC, Maersk, ONE and Hapag-Lloyd onto each shipment, with late shipments flagged.', bullets: ['Four carriers', 'Milestones on the shipment', 'Late flags'], image: S('carrier-connections'), alt: 'An automated container port' },
    ],
    scene: { image: S('carrier-connections'), kicker: 'Connected ocean', title: 'Four carriers today, more on the way', text: 'Tell us which carriers you use and we will tell you when they are connected.' },
  },
  'rate-comparison': {
    featuresTitle: 'Know your buy rate before you quote',
    featuresSub: 'Your contract rates and your vendors\' rates side by side, with the margin in view on every charge.',
    shift: [
      { from: 'Vendor rates scattered across emails', to: 'Vendor rates recorded where the team can find them' },
      { from: 'Contract rates locked in PDFs', to: 'Contract rates from MSC, Maersk and ONE, ready to use' },
      { from: 'Guessing the margin on a quote', to: 'Buy, sell and margin on every charge' },
      { from: 'Below-cost quotes slipping out', to: 'Approval before a quote is sent' },
    ],
    spotlights: [
      { kicker: 'Rates', title: 'Contract and vendor rates together', text: 'Look up your contracted ocean rates from connected carriers, and record the rates transporters, airlines and overseas agents send you.', bullets: ['MSC, Maersk, ONE contract rates', 'Your vendor rates', 'Rate history on the lane'], image: S('rate-comparison'), alt: 'Reviewing rates at a seaport' },
      { kicker: 'Margins', title: 'See the margin before the customer does', text: 'Every charge on a quote carries a buy rate and a sell rate, and the margin is worked out for each line and for the total.', bullets: ['Per-charge margin', 'Quote totals', 'Lane templates'], image: P('quotations'), alt: 'Quotations with charges and margins in LogisticsHQ (sample data)', shot: true },
      { kicker: 'Free tools', title: 'Calculators for every enquiry', text: 'Freight cost, CBM, volumetric weight and container load calculators, free for everyone in Trade Intelligence.', bullets: ['Freight cost', 'CBM and volumetric weight', 'Container load'], image: S('for-pricing'), alt: 'Planning road and sea routes' },
    ],
    scene: { image: S('rate-comparison'), kicker: 'Pricing with confidence', title: 'The right price, with the margin you meant', text: 'When rates and margins sit next to the quote, pricing is faster and nobody quotes below cost by mistake.' },
  },
  compliance: {
    featuresTitle: 'Get the paperwork right the first time',
    featuresSub: 'Documents on the shipment, checked by your team, with holds and missing papers flagged until they are fixed.',
    shift: [
      { from: 'Documents spread across inboxes and drives', to: 'Every document on the shipment it belongs to' },
      { from: 'Wrong papers reaching the broker', to: 'Each document approved or rejected with a reason' },
      { from: 'Customs holds discovered late', to: 'Holds raised as problems until resolved' },
      { from: 'Looking up HSN codes and duty in five places', to: 'Free HSN and duty tools, one click away' },
    ],
    spotlights: [
      { kicker: 'Documents', title: 'Every paper, on the right shipment', text: 'Upload commercial invoices, packing lists, bills of lading and certificates to the shipment. Your team approves or rejects each one, and a rejected document carries the reason.', bullets: ['Upload to the shipment', 'Approve or reject', 'Reason recorded'], image: P('shipment-detail'), alt: 'A shipment with its documents in LogisticsHQ (sample data)', shot: true },
      { kicker: 'Holds', title: 'Holds that cannot be forgotten', text: 'Customs holds and missing documents are raised as problems on the shipment and stay on the dashboard until someone resolves them.', bullets: ['Problems on the shipment', 'On the dashboard', 'Resolve and close'], image: S('compliance'), alt: 'Checking trucks at a port gate' },
      { kicker: 'Free tools', title: 'HSN codes, duty and dangerous goods', text: 'Find HS headings, estimate Indian import duty and check the nine hazard classes in the free Trade Intelligence tools.', bullets: ['HSN code lookup', 'Duty calculator', 'Dangerous goods guide'], image: S('port-team'), alt: 'A team at a container port' },
    ],
    scene: { image: S('compliance'), kicker: 'Fewer surprises at the border', title: 'Checked papers, smoother clearance', text: 'LogisticsHQ does not file with customs. It makes sure the papers your broker files are the right ones.' },
  },
  'for-sales': {
    featuresTitle: 'Answer first. Win more.',
    featuresSub: 'Every enquiry in one place, read for you and turned into an RFQ, so your team replies before the competition.',
    shift: [
      { from: 'Enquiries lost in personal inboxes', to: 'A shared inbox the whole team can see' },
      { from: 'Copying details out of every email', to: 'Route, cargo and dates picked out for you' },
      { from: 'Chasing pricing for an update', to: 'RFQs by stage, with quotes you can send' },
      { from: '"Did they accept?"', to: 'Customers accept online, and you see it' },
    ],
    spotlights: [
      { kicker: 'Inbox', title: 'One inbox, the whole team', text: 'Connect Gmail or Outlook. Customer emails are linked to the right lead or customer, so anyone can reply.', bullets: ['Gmail and Outlook', 'Linked to customers', 'Shared by the team'], image: P('email'), alt: 'The shared email workspace in LogisticsHQ (sample data)', shot: true },
      { kicker: 'Pipeline', title: 'See every deal at a glance', text: 'New, quoting, won and lost, with a count on each. Leads become customers with their history kept.', bullets: ['RFQ stages', 'Leads to customers', 'Outreach campaigns'], image: P('rfqs'), alt: 'RFQs grouped by stage in LogisticsHQ (sample data)', shot: true },
      { kicker: 'Close', title: 'Send it, and see the yes', text: 'Send an approved quote by PDF or a secure link and see the moment the customer accepts.', bullets: ['PDF or secure link', 'Online acceptance', 'Becomes a booking'], image: S('for-sales'), alt: 'A salesperson reviewing a booking' },
    ],
    scene: { image: S('sales-crm'), kicker: 'For freight sales teams', title: 'Be the forwarder who always replies first', text: 'Speed wins freight. LogisticsHQ takes the retyping out of every enquiry.' },
  },
  'for-pricing': {
    featuresTitle: 'Price smart. Protect every margin.',
    featuresSub: 'Charges, templates, contract rates and schedules in one place, with approval before anything goes out.',
    shift: [
      { from: 'A spreadsheet per quote', to: 'Quotes built from charges, with totals worked out' },
      { from: 'Starting every lane from scratch', to: 'Lane templates you reuse' },
      { from: 'Rates in PDFs and inboxes', to: 'Contract rates from MSC, Maersk and ONE to hand' },
      { from: 'Quotes sent without a check', to: 'Review and approval built in' },
    ],
    spotlights: [
      { kicker: 'Charges', title: 'Charges, not spreadsheets', text: 'Add freight, origin, destination and document charges with buy and sell rates. Totals and margin are worked out as you go.', bullets: ['Buy and sell per charge', 'Live totals', 'Margin shown'], image: P('quotations'), alt: 'Quotations with charges and margins in LogisticsHQ (sample data)', shot: true },
      { kicker: 'Schedules', title: 'Price the sailing you can book', text: 'Check MSC and ONE sailings for the lane while you build the quote.', bullets: ['MSC and ONE sailings', 'Vessel voyages', 'Port call times'], image: P('schedules'), alt: 'Searching sailing schedules in LogisticsHQ', shot: true },
      { kicker: 'Approval', title: 'A second pair of eyes on every price', text: 'Quotes go for review; a manager approves or asks for changes, and validity dates are tracked.', bullets: ['Manager approval', 'Change requests', 'Validity tracked'], image: S('for-pricing'), alt: 'Planning routes on a digital map' },
    ],
    scene: { image: S('quotes'), kicker: 'For pricing desks', title: 'Fast quotes that still make money', text: 'See the cost, the sell price and the margin on every line before the quote is sent.' },
  },
  'for-operations': {
    featuresTitle: 'Run the day, not the inbox',
    featuresSub: 'Bookings, tracking, problems and documents in one place, with the shipments that need you at the top.',
    shift: [
      { from: 'Morning spent checking carrier websites', to: 'Tracking refreshed from four carriers' },
      { from: 'Stuck bookings found by accident', to: 'Bookings waiting on the carrier counted on their own' },
      { from: 'Problems remembered, not recorded', to: 'Problems open on the shipment until resolved' },
      { from: 'Documents hunted down in email', to: 'Documents on the shipment, checked' },
    ],
    spotlights: [
      { kicker: 'Bookings', title: 'Bookings that cannot get stuck quietly', text: 'Send bookings to MSC or Maersk. Bookings waiting on the carrier, rejected or unclear are counted on their own, so they get attention.', bullets: ['MSC and Maersk', 'Waiting and rejected counts', 'Confirmations update the shipment'], image: P('bookings'), alt: 'Carrier bookings in LogisticsHQ (sample data)', shot: true },
      { kicker: 'Shipments', title: 'The shipments that need you, first', text: 'Late, held and stuck shipments rise to the top, with the number of days late and the open problems on each.', bullets: ['Days late', 'Open problems', 'Planned vs latest ETA'], image: P('shipment-detail'), alt: 'A shipment in LogisticsHQ with milestones and problems (sample data)', shot: true },
      { kicker: 'Hand-off', title: 'Delivered, then straight to billing', text: 'When a shipment is delivered, finance can invoice from the same record without asking for details.', bullets: ['Proof of delivery', 'Costs on the shipment', 'Invoice from the job'], image: S('warehouse'), alt: 'Trucks arriving at a warehouse' },
    ],
    scene: { image: S('for-operations'), kicker: 'For operations teams', title: 'Fewer calls, fewer surprises', text: 'When the problems come to you, you spend the day fixing them instead of finding them.' },
  },
  'for-finance': {
    featuresTitle: 'Bill faster. Collect sooner.',
    featuresSub: 'Invoices from the shipment, payments recorded as they arrive, and overdue balances you can see every day.',
    shift: [
      { from: 'Waiting for operations to send job details', to: 'Invoices started from the shipment' },
      { from: 'Balances worked out by hand', to: 'Balances that update with each payment' },
      { from: 'Overdue lists built at month end', to: 'Overdue days visible customer by customer' },
      { from: 'Corrections by cancelling invoices', to: 'Linked debit and credit notes' },
    ],
    spotlights: [
      { kicker: 'Invoices', title: 'Invoices that match the job', text: 'Start the invoice from the shipment; its lines set the total, and it is issued before payments can be recorded.', bullets: ['From the shipment', 'Draft, then issue', 'Debit and credit notes'], image: P('invoices'), alt: 'Invoices and balances in LogisticsHQ (sample data)', shot: true },
      { kicker: 'Collections', title: 'Know who owes what, today', text: 'See what is due and overdue, by how many days, for every customer. Reminders are drafted for you and sent only when approved.', bullets: ['Overdue by days', 'Reminders you approve', 'Part payments'], image: S('for-finance'), alt: 'A delivery handover being confirmed' },
      { kicker: 'Reports', title: 'Revenue from your own records', text: 'Revenue and shipment reports calculated from LogisticsHQ data, exportable as CSV.', bullets: ['Revenue', 'Shipments', 'CSV export'], image: P('reports'), alt: 'Reports in LogisticsHQ (sample data)', shot: true },
    ],
    scene: { image: S('billing'), kicker: 'For finance teams', title: 'From delivered to paid, without the chase', text: 'Finance sees the job as soon as it is delivered, and every payment as soon as it is recorded.' },
  },
  'for-owners': {
    featuresTitle: 'Your whole business, on one screen',
    featuresSub: 'See the work, approve what matters and keep control as the team grows.',
    shift: [
      { from: 'Asking each team for an update', to: 'Enquiries, quotes, shipments and money owed at a glance' },
      { from: 'Trusting that quotes were checked', to: 'Approvals on quotes and messages' },
      { from: '"Who did this?"', to: 'An audit log of key actions' },
      { from: 'Carrier logins held by one person', to: 'Carrier accounts connected for the company' },
    ],
    spotlights: [
      { kicker: 'Overview', title: 'The business, at a glance', text: 'Open enquiries, quotes waiting, shipments moving and money owed on one dashboard, with reports from your own records.', bullets: ['Dashboard', 'Reports', 'CSV export'], image: P('reports'), alt: 'Reports in LogisticsHQ (sample data)', shot: true },
      { kicker: 'Control', title: 'Roles and approvals you set', text: 'Give each person the access their job needs, and decide which quotes and messages wait for your sign-off.', bullets: ['Roles by section', 'Approvals', 'No self-approval'], image: P('roles'), alt: 'Roles and permissions in LogisticsHQ', shot: true },
      { kicker: 'Peace of mind', title: 'A record of everything that matters', text: 'Sign-ins, quotes sent and invoices issued are logged with the person and time, and your company\'s data is kept apart from everyone else\'s.', bullets: ['Audit log', 'Data kept apart', 'Encrypted carrier credentials'], image: S('for-owners'), alt: 'An owner reviewing operations on a screen' },
    ],
    scene: { image: S('hub-solutions'), kicker: 'For owners and managers', title: 'Grow the business without growing the chaos', text: 'Every enquiry, quote, shipment and invoice runs through one system you can see and control.' },
  },
};

/** Real integrations, shown as a strip on every product page. */
export const WORKS_WITH = ['Gmail', 'Outlook', 'MSC', 'Maersk', 'ONE', 'Hapag-Lloyd', 'PDF quotes', 'CSV export'];
