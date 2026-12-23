/**
 * Trade profiles for India's main partner countries, written for Indian
 * shippers. Trade flows are broad, indicative categories, not statistics.
 * seaports are UN/LOCODEs from the Port Directory; airports are IATA codes
 * from the Airport Directory; lanes are SEA_LANES ids (transit from Nhava Sheva).
 */
export const COUNTRY_PROFILES = [
  {
    id: 'ae', name: 'United Arab Emirates', flag: '🇦🇪', currency: 'AED · UAE dirham', region: 'Middle East',
    agreement: { name: 'India–UAE CEPA', detail: 'In force since May 2022', status: 'in-force' },
    seaports: ['AEJEA', 'AEKHL'], airports: ['DXB', 'DWC', 'AUH', 'SHJ'], lanes: ['AEJEA'],
    exports: ['Petroleum products', 'Gems and jewellery', 'Rice', 'Engineering goods', 'Apparel'],
    imports: ['Crude oil', 'Gold', 'LPG and petroleum gases'],
    customs: [
      'Most goods pay 5% duty under the GCC common external tariff; CEPA cuts this to nil or less with a certificate of origin.',
      'Free zones such as Jebel Ali let goods be stored and re-exported without paying UAE duty.',
      'Dubai is a major re-export hub for the Gulf, East Africa and Central Asia.',
    ],
  },
  {
    id: 'us', name: 'United States', flag: '🇺🇸', currency: 'USD · US dollar', region: 'North America',
    agreement: { name: 'No trade agreement', detail: 'Most-favoured-nation and any additional US tariffs apply', status: 'none' },
    seaports: ['USNYC', 'USSAV', 'USLAX', 'USLGB', 'USHOU'], airports: ['JFK', 'ORD', 'LAX', 'MIA', 'ATL'], lanes: ['USNYC', 'USLAX'],
    exports: ['Pharmaceuticals', 'Smartphones and electronics', 'Gems and jewellery', 'Textiles and apparel', 'Engineering goods'],
    imports: ['Crude oil and LNG', 'Machinery', 'Aircraft and parts', 'Almonds and nuts'],
    customs: [
      'Ocean shipments need an Importer Security Filing (ISF, “10+2”) at least 24 hours before loading at origin.',
      'Food, drugs and cosmetics need FDA registration and, for food, prior notice before arrival.',
      'US tariff rates have changed often since 2025: check the current rate for your HTS code before quoting.',
    ],
  },
  {
    id: 'cn', name: 'China', flag: '🇨🇳', currency: 'CNY · Renminbi', region: 'East Asia',
    agreement: { name: 'Asia-Pacific Trade Agreement', detail: 'Limited tariff concessions between members', status: 'partial' },
    seaports: ['CNSHA', 'CNNGB', 'CNYTN', 'CNSHK', 'CNTAO'], airports: ['PVG', 'PEK', 'CAN', 'SZX'], lanes: ['CNSHA'],
    exports: ['Iron ore', 'Organic chemicals', 'Marine products', 'Spices'],
    imports: ['Electronics and components', 'Machinery', 'Organic chemicals', 'Solar cells and modules', 'Plastics'],
    customs: [
      'Overseas food manufacturers must register with China Customs (GACC) before exporting.',
      'Many electrical and electronic products need CCC certification.',
      'Most Indian imports from China arrive via Shanghai, Ningbo and the Shenzhen ports.',
    ],
  },
  {
    id: 'sg', name: 'Singapore', flag: '🇸🇬', currency: 'SGD · Singapore dollar', region: 'Southeast Asia',
    agreement: { name: 'India–Singapore CECA', detail: 'In force since 2005', status: 'in-force' },
    seaports: ['SGSIN'], airports: ['SIN'], lanes: ['SGSIN'],
    exports: ['Petroleum products', 'Machinery and electrical goods', 'Organic chemicals'],
    imports: ['Electronics and components', 'Machinery', 'Petroleum products'],
    customs: [
      'A near-free port: customs duty applies only to liquor, tobacco, motor vehicles and petroleum.',
      'GST of 9% is charged on most imports.',
      'One of the world’s biggest transhipment hubs, linking Indian cargo to East Asia and Australia.',
    ],
  },
  {
    id: 'sa', name: 'Saudi Arabia', flag: '🇸🇦', currency: 'SAR · Saudi riyal', region: 'Middle East',
    agreement: { name: 'No trade agreement', detail: 'GCC common external tariff applies', status: 'none' },
    seaports: ['SAJED', 'SADMM'], airports: ['RUH', 'JED'], lanes: [],
    exports: ['Basmati rice', 'Vehicles', 'Machinery', 'Engineering goods'],
    imports: ['Crude oil', 'LPG', 'Fertilisers', 'Petrochemicals and plastics'],
    customs: [
      'Most goods pay 5% duty under the GCC common tariff; some sensitive goods pay more.',
      'Regulated products need conformity certificates through the SABER platform.',
      'Consumer goods need Arabic labelling.',
    ],
  },
  {
    id: 'nl', name: 'Netherlands', flag: '🇳🇱', currency: 'EUR · Euro', region: 'Europe',
    agreement: { name: 'EU trade agreement with India', detail: 'Check the current status before claiming preference', status: 'check' },
    seaports: ['NLRTM'], airports: ['AMS'], lanes: ['NLRTM'],
    exports: ['Petroleum products', 'Smartphones and electronics', 'Organic chemicals'],
    imports: ['Machinery', 'Chemicals', 'Plastics'],
    customs: [
      'Importers need an EU EORI number; goods cleared in Rotterdam move freely across the EU single market.',
      'Sea cargo needs an ICS2 entry summary declaration before loading at origin.',
      'Steel, aluminium, cement and fertiliser imports fall under the EU Carbon Border Adjustment Mechanism (CBAM).',
    ],
  },
  {
    id: 'gb', name: 'United Kingdom', flag: '🇬🇧', currency: 'GBP · Pound sterling', region: 'Europe',
    agreement: { name: 'India–UK CETA', detail: 'Signed in 2025; check whether it is in force for your goods', status: 'check' },
    seaports: ['GBFXT', 'GBLGP', 'GBSOU'], airports: ['LHR'], lanes: ['GBFXT'],
    exports: ['Apparel and textiles', 'Pharmaceuticals', 'Machinery', 'Gems and jewellery', 'Footwear'],
    imports: ['Machinery', 'Scotch whisky and beverages', 'Metal scrap'],
    customs: [
      'Importers need a GB EORI number; duties follow the UK Global Tariff.',
      'Wooden pallets and crates must be ISPM 15 treated and stamped.',
      'Felixstowe and London Gateway handle most UK container traffic from India.',
    ],
  },
  {
    id: 'de', name: 'Germany', flag: '🇩🇪', currency: 'EUR · Euro', region: 'Europe',
    agreement: { name: 'EU trade agreement with India', detail: 'Check the current status before claiming preference', status: 'check' },
    seaports: ['DEHAM', 'DEBRV'], airports: ['FRA', 'MUC', 'LEJ'], lanes: ['DEHAM'],
    exports: ['Machinery', 'Organic chemicals', 'Apparel', 'Auto parts', 'Electronics'],
    imports: ['Machinery', 'Vehicles and parts', 'Chemicals', 'Electrical equipment'],
    customs: [
      'EU rules apply: EORI number, ICS2 pre-loading data and CBAM for covered metals and materials.',
      'Packaged consumer goods must be registered under Germany’s Packaging Act (LUCID register).',
      'Frankfurt and Leipzig are major air cargo gateways; Hamburg is the main seaport.',
    ],
  },
  {
    id: 'bd', name: 'Bangladesh', flag: '🇧🇩', currency: 'BDT · Taka', region: 'South Asia',
    agreement: { name: 'SAFTA', detail: 'South Asian Free Trade Area', status: 'in-force' },
    seaports: ['BDCGP'], airports: ['DAC'], lanes: [],
    exports: ['Cotton and yarn', 'Cereals', 'Petroleum products', 'Vehicles', 'Sugar'],
    imports: ['Jute and jute goods', 'Apparel', 'Fish'],
    customs: [
      'Much of the trade moves by road through the Petrapole–Benapole land border.',
      'Sea cargo usually goes via Chittagong, often transhipped through Colombo or Singapore.',
      'Payment is often by letter of credit; match documents exactly to the LC terms.',
    ],
  },
  {
    id: 'jp', name: 'Japan', flag: '🇯🇵', currency: 'JPY · Yen', region: 'East Asia',
    agreement: { name: 'India–Japan CEPA', detail: 'In force since 2011', status: 'in-force' },
    seaports: ['JPTYO', 'JPYOK'], airports: ['NRT', 'HND', 'KIX'], lanes: [],
    exports: ['Organic chemicals', 'Marine products', 'Machinery', 'Apparel'],
    imports: ['Machinery', 'Electronics', 'Iron and steel', 'Auto parts'],
    customs: [
      'Food imports are checked under the Food Sanitation Act, with strict residue limits.',
      'Declarations are filed electronically through NACCS.',
      'CEPA preference needs a certificate of origin issued in India.',
    ],
  },
  {
    id: 'au', name: 'Australia', flag: '🇦🇺', currency: 'AUD · Australian dollar', region: 'Oceania',
    agreement: { name: 'India–Australia ECTA', detail: 'In force since December 2022', status: 'in-force' },
    seaports: ['AUMEL', 'AUSYD', 'AUBNE'], airports: ['SYD', 'MEL', 'BNE'], lanes: ['AUSYD'],
    exports: ['Petroleum products', 'Pharmaceuticals', 'Textiles and apparel', 'Gems and jewellery'],
    imports: ['Coal', 'LNG', 'Gold', 'Copper ores'],
    customs: [
      'Strict biosecurity: wood packaging must be ISPM 15 treated and many shipments need a packing declaration.',
      'Goods may be inspected or fumigated on arrival if they carry a biosecurity risk.',
      'ECTA preference needs a certificate of origin.',
    ],
  },
];

export const AGREEMENT_LABEL = { 'in-force': 'Trade agreement in force', partial: 'Partial preferences', none: 'No trade agreement', check: 'Check current status' };
