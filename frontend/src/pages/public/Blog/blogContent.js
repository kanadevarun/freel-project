/**
 * The LogisticsHQ blog has not published yet. Each category lists topics the
 * team plans to write about: no dates, read times or figures until an article
 * really exists. Readers can sign up to hear when the first one is out.
 */
const TI = (name) => `/images/trade-intelligence/${name}.webp`;

export const BLOG_CATEGORIES = [
  {
    id: 'industry',
    path: '/blog/industry',
    label: 'Industry',
    title: 'Industry Insights',
    accent: 'Insights',
    intro: 'Freight markets, trade rules and port news for Indian forwarders, written for the people who move the cargo.',
    image: TI('port-aerial'),
    imageAlt: 'An aerial view of a container port',
    color: 'teal',
    topics: [
      { tag: 'Ports', title: 'Nhava Sheva and Mundra, side by side', text: 'How India\'s two biggest container gateways compare for forwarders: terminals, inland links and paperwork.' },
      { tag: 'Road', title: 'E-way bills for freight forwarders', text: 'When a road leg needs one, who raises it, and what to keep on the shipment.' },
      { tag: 'Air cargo', title: 'Air cargo from Delhi, Mumbai and Chennai', text: 'What changes for forwarders when they quote air freight out of India\'s main cargo airports.' },
      { tag: 'Rules', title: 'Dangerous goods paperwork, step by step', text: 'The documents a shipper and forwarder need before DG cargo is accepted, by sea and by air.' },
      { tag: 'Trade', title: 'Reading an HSN code properly', text: 'Why the right code matters for duty and documents, and how the digits are built.' },
      { tag: 'Ocean', title: 'Detention and demurrage, explained', text: 'Free time, who pays when, and how forwarders keep these charges from surprising the customer.' },
    ],
  },
  {
    id: 'engineering',
    path: '/blog/engineering',
    label: 'Engineering',
    title: 'Engineering Blog',
    accent: 'Blog',
    intro: 'How LogisticsHQ is built: carrier connections, keeping each company\'s data apart, and the lessons along the way.',
    image: TI('control-tower'),
    imageAlt: 'A logistics control room with screens',
    color: 'indigo',
    topics: [
      { tag: 'Carriers', title: 'Connecting to MSC, Maersk, ONE and Hapag-Lloyd', text: 'What each carrier\'s API gives a forwarder, and how we turn it into one view.' },
      { tag: 'Security', title: 'Keeping every company\'s data apart', text: 'How each record belongs to one company and every request is checked against the user\'s role.' },
      { tag: 'Email', title: 'Turning a rate request email into an RFQ', text: 'Picking the route, cargo and dates out of an email, and flagging what is unclear.' },
      { tag: 'Credentials', title: 'Storing carrier credentials safely', text: 'Why your carrier API keys are encrypted and used only for your company.' },
      { tag: 'Testing', title: 'Testing a forwarder\'s whole day', text: 'Following one job from enquiry to payment in automated tests.' },
    ],
  },
  {
    id: 'design',
    path: '/blog/design',
    label: 'Design',
    title: 'Design Blog',
    accent: 'Blog',
    intro: 'Designing software that a sales desk, a pricing desk and an operations team can all use on a busy day.',
    image: TI('warehouse-operations'),
    imageAlt: 'A warehouse team at work',
    color: 'violet',
    topics: [
      { tag: 'Quotes', title: 'Designing a quote screen around margin', text: 'Why buy, sell and margin sit on every line, and what that changed for pricing teams.' },
      { tag: 'Tracking', title: 'Showing problems first', text: 'How a shipments list puts late and stuck jobs at the top without hiding the rest.' },
      { tag: 'Roles', title: 'One product, five desks', text: 'Giving sales, pricing, operations, finance and owners the screens they need, and no more.' },
      { tag: 'Clarity', title: 'Plain words over jargon', text: 'Why we write "waiting on the carrier" instead of a status code.' },
    ],
  },
];

export const categoryById = (id) => BLOG_CATEGORIES.find((c) => c.id === id);
