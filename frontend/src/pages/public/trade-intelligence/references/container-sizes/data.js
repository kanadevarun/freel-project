/**
 * Typical ISO container specifications. Figures vary by manufacturer and
 * carrier, so the page labels them as typical. The three dry boxes match the
 * CONTAINERS used by the calculators.
 *
 * Lengths in metres, weights in kg, capacity in cubic metres.
 * door is null for flat racks (no doors); capacityCbm is null where it does not apply.
 */
export const CONTAINER_FAMILIES = [
  { id: 'dry', label: 'Dry' },
  { id: 'reefer', label: 'Reefer' },
  { id: 'open-top', label: 'Open top' },
  { id: 'flat-rack', label: 'Flat rack' },
];

export const CONTAINER_SPECS = [
  {
    id: '20GP', name: "20' Standard", family: 'dry', iso: '22G1', teu: 1,
    internal: { l: 5.898, w: 2.352, h: 2.393 }, door: { w: 2.343, h: 2.28 },
    capacityCbm: 33.2, tareKg: 2280, maxGrossKg: 30480, payloadKg: 28200,
    bestFor: 'Heavy, dense cargo such as machinery parts, tiles, metals and bagged goods.',
  },
  {
    id: '40GP', name: "40' Standard", family: 'dry', iso: '42G1', teu: 2,
    internal: { l: 12.032, w: 2.352, h: 2.393 }, door: { w: 2.343, h: 2.28 },
    capacityCbm: 67.7, tareKg: 3780, maxGrossKg: 30480, payloadKg: 26700,
    bestFor: 'General cargo that fills space before it reaches the weight limit.',
  },
  {
    id: '40HC', name: "40' High Cube", family: 'dry', iso: '45G1', teu: 2,
    internal: { l: 12.032, w: 2.352, h: 2.698 }, door: { w: 2.343, h: 2.585 },
    capacityCbm: 76.4, tareKg: 3980, maxGrossKg: 30480, payloadKg: 26500,
    bestFor: 'Light, bulky goods: furniture, textiles, cartons of consumer goods.',
  },
  {
    id: '45HC', name: "45' High Cube", family: 'dry', iso: 'L5G1', teu: 2.25,
    internal: { l: 13.556, w: 2.352, h: 2.698 }, door: { w: 2.34, h: 2.585 },
    capacityCbm: 86, tareKg: 4800, maxGrossKg: 32500, payloadKg: 27700,
    bestFor: 'Maximum volume on lanes and roads that accept 45-foot units.',
  },
  {
    id: '20RF', name: "20' Reefer", family: 'reefer', iso: '22R1', teu: 1,
    internal: { l: 5.444, w: 2.29, h: 2.268 }, door: { w: 2.29, h: 2.264 },
    capacityCbm: 28.3, tareKg: 3050, maxGrossKg: 30480, payloadKg: 27430,
    bestFor: 'Dense chilled or frozen cargo such as meat, seafood and pharmaceuticals.',
  },
  {
    id: '40RH', name: "40' High Cube Reefer", family: 'reefer', iso: '45R1', teu: 2,
    internal: { l: 11.583, w: 2.294, h: 2.554 }, door: { w: 2.29, h: 2.569 },
    capacityCbm: 67.9, tareKg: 4600, maxGrossKg: 34000, payloadKg: 29400,
    bestFor: 'Fruit, vegetables, dairy and other temperature-controlled loads.',
  },
  {
    id: '20OT', name: "20' Open Top", family: 'open-top', iso: '22U1', teu: 1,
    internal: { l: 5.898, w: 2.352, h: 2.348 }, door: { w: 2.34, h: 2.28 },
    capacityCbm: 32.6, tareKg: 2350, maxGrossKg: 30480, payloadKg: 28130,
    bestFor: 'Tall or crane-loaded cargo such as machinery, stone blocks and scrap.',
  },
  {
    id: '40OT', name: "40' Open Top", family: 'open-top', iso: '42U1', teu: 2,
    internal: { l: 12.032, w: 2.352, h: 2.348 }, door: { w: 2.34, h: 2.28 },
    capacityCbm: 66.4, tareKg: 3850, maxGrossKg: 30480, payloadKg: 26630,
    bestFor: 'Long, tall items loaded from above, such as pipes and timber.',
  },
  {
    id: '20FR', name: "20' Flat Rack", family: 'flat-rack', iso: '22P1', teu: 1,
    internal: { l: 5.638, w: 2.208, h: 2.233 }, door: null,
    capacityCbm: null, tareKg: 2750, maxGrossKg: 34000, payloadKg: 31250,
    bestFor: 'Out-of-gauge cargo such as vehicles, boats, generators and heavy machinery.',
  },
  {
    id: '40FR', name: "40' Flat Rack", family: 'flat-rack', iso: '45P3', teu: 2,
    internal: { l: 11.66, w: 2.236, h: 1.95 }, door: null,
    capacityCbm: null, tareKg: 5700, maxGrossKg: 45000, payloadKg: 39300,
    bestFor: 'Long or wide heavy lifts: transformers, construction equipment, steel structures.',
  },
];

export const M_TO_FT = 3.28084;
export const CBM_TO_CFT = 35.3147;
export const KG_TO_LB = 2.20462;

/** 5.898 → "19' 4\"" */
export function feetInches(m) {
  const totalIn = Math.round(m * M_TO_FT * 12);
  return `${Math.floor(totalIn / 12)}' ${totalIn % 12}"`;
}

const num = (v, d = 0) => v.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });

export function formatLength(m, units) {
  return units === 'imperial' ? feetInches(m) : `${num(m, 2)} m`;
}

export function formatVolume(cbm, units) {
  if (cbm == null) return 'Open sides';
  return units === 'imperial' ? `${num(cbm * CBM_TO_CFT)} cu ft` : `${num(cbm, 1)} CBM`;
}

export function formatWeight(kg, units) {
  return units === 'imperial' ? `${num(kg * KG_TO_LB)} lb` : `${num(kg)} kg`;
}

/** Share of a closed container's capacity you can really fill once cartons and gaps are counted. */
export const USABLE_SHARE = 0.85;

/**
 * Which dry container carries this cargo? Checks each dry box against usable
 * volume (85% of capacity) and payload, and returns them smallest first with
 * the number of boxes each needs. The first entry with count 1 is the pick.
 */
export function suggestContainers(cbm, kg) {
  const volume = Math.max(0, Number(cbm) || 0);
  const weight = Math.max(0, Number(kg) || 0);
  if (!volume && !weight) return [];
  return CONTAINER_SPECS.filter((c) => c.family === 'dry')
    .map((c) => {
      const usable = c.capacityCbm * USABLE_SHARE;
      const count = Math.max(1, Math.ceil(volume / usable), Math.ceil(weight / c.payloadKg));
      return {
        spec: c,
        count,
        volumePct: Math.round((volume / (usable * count)) * 100),
        weightPct: Math.round((weight / (c.payloadKg * count)) * 100),
      };
    })
    .sort((a, b) => a.count * a.spec.capacityCbm - b.count * b.spec.capacityCbm);
}
