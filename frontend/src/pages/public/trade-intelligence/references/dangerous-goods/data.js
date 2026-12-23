/**
 * The nine UN hazard classes (UN Model Regulations, used by the IATA DGR and
 * the IMDG Code) and common items with their usual UN numbers. A planning
 * summary only: shippers must classify from the product's Safety Data Sheet.
 *
 * label: CSS background for the hazard diamond (drawn rotated 45°, so 135deg
 * gradients split it into top and bottom halves) and the number colour.
 * chip: draw the number on a white badge where the pattern would hide it.
 */
const SPLIT = (top, bottom) => `linear-gradient(135deg, ${top} 50%, ${bottom} 50%)`;

export const HAZARD_CLASSES = [
  {
    cls: '1', name: 'Explosives', label: { bg: '#f97316', fg: '#111827' },
    summary: 'Articles and substances that can explode, burst or throw fragments.',
    divisions: [['1.1', 'Mass explosion hazard'], ['1.2', 'Projection hazard'], ['1.3', 'Fire hazard with minor blast'], ['1.4', 'Minor hazard, such as consumer fireworks'], ['1.5', 'Very insensitive substances'], ['1.6', 'Extremely insensitive articles']],
    examples: ['Fireworks', 'Ammunition', 'Signal flares', 'Detonators'],
    notes: 'Most explosives cannot fly; only some Division 1.4 items are accepted by air. Sea shipments need advance approval from the carrier and ports.',
  },
  {
    cls: '2', name: 'Gases', label: { bg: '#dc2626', fg: '#fff' },
    summary: 'Compressed, liquefied or dissolved gases, including aerosols.',
    divisions: [['2.1', 'Flammable gas'], ['2.2', 'Non-flammable, non-toxic gas'], ['2.3', 'Toxic gas']],
    examples: ['Aerosol sprays', 'LPG cylinders', 'Lighters', 'Fire extinguishers', 'Compressed oxygen'],
    notes: 'Cylinders need protected valves and pressure-rated packaging. Most toxic gases (2.3) are forbidden by air.',
  },
  {
    cls: '3', name: 'Flammable liquids', label: { bg: '#dc2626', fg: '#fff' },
    summary: 'Liquids that give off flammable vapour at 60 °C or below.',
    divisions: [['PG I', 'High danger: lowest boiling point'], ['PG II', 'Medium danger'], ['PG III', 'Low danger: flash point 23–60 °C']],
    examples: ['Paints', 'Perfumes', 'Adhesives', 'Alcohol-based sanitiser', 'Printing ink', 'Fuels'],
    notes: 'The packing group (I, II or III) depends on flash point and boiling point. Small inner packs can often ship as Limited Quantities with lighter rules.',
  },
  {
    cls: '4', name: 'Flammable solids', label: { bg: 'repeating-linear-gradient(45deg, #dc2626 0 7px, #fff 7px 14px)', fg: '#111827', chip: true },
    summary: 'Solids that burn easily, heat up by themselves, or react with water.',
    divisions: [['4.1', 'Flammable solids and self-reactive substances'], ['4.2', 'Liable to spontaneous combustion'], ['4.3', 'Dangerous when wet: give off flammable gas']],
    examples: ['Matches', 'Sulphur', 'Activated carbon', 'Calcium carbide', 'Sodium metal'],
    notes: 'Keep 4.3 goods completely dry; they are usually stowed away from water and other hazards.',
  },
  {
    cls: '5', name: 'Oxidisers and organic peroxides', label: { bg: '#facc15', fg: '#111827' },
    summary: 'Substances that release oxygen and make other materials burn more fiercely.',
    divisions: [['5.1', 'Oxidising substances'], ['5.2', 'Organic peroxides']],
    examples: ['Hydrogen peroxide', 'Ammonium nitrate fertiliser', 'Pool chlorine', 'Resin hardeners'],
    notes: 'Segregate from flammable cargo. Some organic peroxides must travel temperature-controlled.',
  },
  {
    cls: '6', name: 'Toxic and infectious substances', label: { bg: '#fff', fg: '#111827' },
    summary: 'Poisons, and materials that can carry disease.',
    divisions: [['6.1', 'Toxic substances'], ['6.2', 'Infectious substances']],
    examples: ['Pesticides', 'Arsenic compounds', 'Medical specimens', 'Clinical waste'],
    notes: 'Infectious substances need UN-tested triple packaging; patient specimens usually ship as UN3373, Biological Substance Category B.',
  },
  {
    cls: '7', name: 'Radioactive material', label: { bg: SPLIT('#facc15', '#fff'), fg: '#111827' },
    summary: 'Material that emits ionising radiation above set limits.',
    divisions: [['I–III', 'White, Yellow-II or Yellow-III labels by radiation level']],
    examples: ['Medical isotopes', 'Industrial gauges', 'Uranium ore'],
    notes: 'Needs specialist carriers, a transport index on the label, and often approval from the national nuclear regulator.',
  },
  {
    cls: '8', name: 'Corrosives', label: { bg: SPLIT('#fff', '#111827'), fg: '#111827', chip: true },
    summary: 'Substances that damage skin, metal or other cargo on contact.',
    divisions: [['PG I–III', 'Graded by how fast they damage skin or corrode steel']],
    examples: ['Wet car batteries', 'Hydrochloric acid', 'Sulphuric acid', 'Caustic soda', 'Strong cleaning agents'],
    notes: 'Leak-proof, acid-resistant packaging, stowed away from food and from Class 5 oxidisers.',
  },
  {
    cls: '9', name: 'Miscellaneous dangerous goods', label: { bg: `linear-gradient(135deg, transparent 50%, #fff 50%), repeating-linear-gradient(45deg, #111827 0 5px, #fff 5px 10px)`, fg: '#111827', chip: true },
    summary: 'Hazards that fit no other class, including the most common one in trade: lithium batteries.',
    divisions: [['9', 'Including lithium batteries (with their own Class 9A label), dry ice and environmentally hazardous substances']],
    examples: ['Lithium batteries', 'Dry ice', 'Magnetised material', 'Vehicles and engines', 'Environmentally hazardous substances'],
    notes: 'Lithium batteries have their own packing instructions (IATA PI 965–970 by air) and state-of-charge limits for cells shipped alone.',
  },
];

/** Common goods and their usual UN entry. Always confirm from the SDS (section 14). */
export const COMMON_ITEMS = [
  { item: 'Lithium-ion batteries, shipped on their own', un: 'UN3480', cls: '9' },
  { item: 'Lithium-ion batteries in or packed with equipment', un: 'UN3481', cls: '9' },
  { item: 'Lithium metal batteries, shipped on their own', un: 'UN3090', cls: '9' },
  { item: 'Perfume and cologne', un: 'UN1266', cls: '3' },
  { item: 'Paint and paint-related material', un: 'UN1263', cls: '3' },
  { item: 'Adhesives containing flammable liquid', un: 'UN1133', cls: '3' },
  { item: 'Aerosols (spray cans)', un: 'UN1950', cls: '2.1 / 2.2' },
  { item: 'Lighters', un: 'UN1057', cls: '2.1' },
  { item: 'Consumer fireworks', un: 'UN0336', cls: '1.4G' },
  { item: 'Dry ice (solid carbon dioxide)', un: 'UN1845', cls: '9' },
  { item: 'Wet, acid-filled vehicle batteries', un: 'UN2794', cls: '8' },
  { item: 'Hydrochloric acid', un: 'UN1789', cls: '8' },
  { item: 'Sodium hydroxide (caustic soda), solid', un: 'UN1823', cls: '8' },
  { item: 'Hydrogen peroxide solution (20–60%)', un: 'UN2014', cls: '5.1' },
  { item: 'Ammonium nitrate based fertiliser', un: 'UN2067', cls: '5.1' },
  { item: 'Calcium hypochlorite (pool chlorine), dry', un: 'UN1748', cls: '5.1' },
  { item: 'Safety matches', un: 'UN1944', cls: '4.1' },
  { item: 'Biological substance, Category B (patient specimens)', un: 'UN3373', cls: '6.2' },
  { item: 'Vehicles powered by flammable liquid', un: 'UN3166', cls: '9' },
  { item: 'Environmentally hazardous substance, liquid', un: 'UN3082', cls: '9' },
];

export const SHIPPING_STEPS = [
  { title: 'Classify', text: "Get the Safety Data Sheet from the manufacturer. Section 14 gives the UN number, proper shipping name, class and packing group." },
  { title: 'Check the rules', text: 'Follow the IATA Dangerous Goods Regulations for air or the IMDG Code for sea, plus your carrier’s own restrictions.' },
  { title: 'Pack', text: 'Use UN-specification packaging marked for the class and packing group, unless the goods qualify as a Limited or Excepted Quantity.' },
  { title: 'Mark and label', text: 'Each package shows the UN number, proper shipping name and the hazard label for its class.' },
  { title: 'Declare', text: 'A trained person signs the Shipper’s Declaration for Dangerous Goods (air) or the dangerous goods declaration (sea).' },
  { title: 'Book early', text: 'Carriers must accept dangerous goods before loading, and some lanes, ports and aircraft refuse certain classes.' },
];

/** Class number for a division such as '5.1' or '1.4G' → '5' / '1'. */
export const mainClass = (cls) => String(cls).trim().charAt(0);
