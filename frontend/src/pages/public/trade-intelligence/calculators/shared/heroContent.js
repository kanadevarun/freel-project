/**
 * Hero copy for each calculator page: the title split for the gradient accent,
 * a worked example for the preview card, floating chips, quick facts and the
 * topic photo behind the hero.
 * Every example figure matches what the calculator itself returns.
 */
export const HERO_CONTENT = {
  '/tools/cbm-calculator': {
    image: '/images/trade-intelligence/warehouse-operations.webp',
    lead: 'CBM',
    accent: 'Calculator',
    tool: { title: 'Calculate your shipment volume', subtitle: 'Add each carton size you are shipping. Results update as you type.' },
    facts: [
      { value: '5 units', label: 'cm, mm, in, ft, m' },
      { value: 'CBM + CFT', label: 'Both at once' },
      { value: 'Free', label: 'No sign-up' },
    ],
    example: {
      title: '200 cartons · 60 × 40 × 40 cm',
      rows: [['Per carton', '0.096 CBM'], ['Cartons', '200'], ['Weight', '3,000 kg']],
      result: ['Total volume', '19.2 CBM'],
    },
    chips: [
      { title: "20' container", text: 'About 28 CBM practical load' },
      { title: '1 CBM', text: '≈ 35.31 cubic feet' },
    ],
  },
  '/tools/volumetric-weight': {
    image: '/images/trade-intelligence/air-cargo-loading.webp',
    lead: 'Volumetric Weight',
    accent: 'Calculator',
    tool: { title: 'Find your chargeable weight', subtitle: 'Pick how you ship, then add your cartons. We compare actual and volumetric weight for you.' },
    facts: [
      { value: '÷ 6000', label: 'IATA air' },
      { value: '÷ 5000', label: 'Courier' },
      { value: 'W/M', label: 'Sea LCL' },
    ],
    example: {
      title: 'Air · 50 × 40 × 30 cm · 8 kg',
      rows: [['Volume', '0.06 CBM'], ['Volumetric weight', '10 kg'], ['Actual weight', '8 kg']],
      result: ['Chargeable', '10 kg'],
    },
    chips: [
      { title: 'Air cargo', text: '1 CBM = 166.67 kg' },
      { title: 'Rounded up', text: 'To the next 0.5 kg' },
    ],
  },
  '/tools/container-load': {
    image: '/images/trade-intelligence/container-terminal.webp',
    lead: 'Container Load',
    accent: 'Planner',
    tool: { title: 'Plan your container load', subtitle: 'Enter one carton size. We try every way of stacking it and check the payload.' },
    facts: [
      { value: "20' · 40'", label: 'Standard sizes' },
      { value: 'High Cube', label: '2.70 m inside' },
      { value: '6 ways', label: 'Carton turned' },
    ],
    example: {
      title: "60 × 40 × 40 cm in a 40' High Cube",
      rows: [['Arrangement', '20 × 5 × 6'], ['Space used', '75%'], ["20' standard", '225 cartons']],
      result: ['Cartons per container', '600'],
    },
    chips: [
      { title: "20' standard", text: 'About 33 CBM inside' },
      { title: "40' High Cube", text: 'About 76 CBM inside' },
    ],
  },
  '/tools/freight-cost': {
    image: '/images/trade-intelligence/control-tower.webp',
    lead: 'Freight Cost',
    accent: 'Estimator',
    tool: { title: 'Build up your freight cost', subtitle: 'Enter the carrier’s rate and each surcharge. See the all-in total and cost per unit.' },
    facts: [
      { value: '4 modes', label: 'Air, LCL, FCL, road' },
      { value: '7 currencies', label: 'Plus ₹ conversion' },
      { value: 'All-in', label: 'Every charge itemised' },
    ],
    example: {
      title: 'Air · 100 kg chargeable',
      rows: [['Base 100 × $3.00', '$300.00'], ['Fuel $0.50 / kg', '$50.00'], ['Air waybill fee', '$25.00']],
      result: ['Estimated total', '$375.00'],
    },
    chips: [
      { title: 'Compare quotes', text: 'Like for like, line by line' },
      { title: 'Minimum charge', text: 'Applied automatically' },
    ],
  },
  '/tools/transit-time': {
    image: '/images/Massive_container_ship_crossing_the_202606052222.webp',
    lead: 'Transit Time',
    accent: 'Estimator',
    tool: { title: 'Plan your delivery dates', subtitle: 'Pick a lane and a cargo-ready date. Adjust any stage to match your experience.' },
    facts: [
      { value: '11 lanes', label: 'From Nhava Sheva' },
      { value: 'Door to door', label: 'Every stage' },
      { value: 'Real dates', label: 'Earliest and latest' },
    ],
    example: {
      title: 'Nhava Sheva → Rotterdam',
      rows: [['Origin and export', '3–7 days'], ['Port to port', '22–28 days'], ['Import and delivery', '3–8 days']],
      result: ['Door to door', '28–43 days'],
    },
    chips: [
      { title: 'Sea, air, road', text: 'Stage-by-stage timeline' },
      { title: 'Indicative', text: 'Check carrier schedules' },
    ],
  },
  '/tools/duty-calculator': {
    image: '/images/trade-intelligence/customs-border.webp',
    lead: 'Import Duty',
    accent: 'Calculator',
    tool: { title: 'Estimate your import duty', subtitle: 'Enter the shipment value and the rates for your HSN code. We work through each layer of duty.' },
    facts: [
      { value: 'BCD + SWS', label: 'Customs duty' },
      { value: 'IGST', label: 'And cess' },
      { value: 'India', label: 'Customs rules' },
    ],
    example: {
      title: 'US$1,000 FOB at ₹80',
      rows: [['Assessable value', '₹88,800'], ['BCD 10% + SWS', '₹9,768'], ['IGST 18%', '₹17,742']],
      result: ['Total duty and taxes', '₹27,510'],
    },
    chips: [
      { title: 'Unknown freight?', text: 'Customs adds 20% of FOB' },
      { title: 'IGST', text: 'Usually claimable as credit' },
    ],
  },
};
