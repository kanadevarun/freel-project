/** Lower-case and strip accents: "São Paulo" → "sao paulo". */
export function normalise(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Rough singular form so "battery" finds "batteries" and "aerosol" finds "aerosols". */
function stem(word) {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

const words = (text) => normalise(text).split(/[^a-z0-9]+/).filter(Boolean).map(stem);

/** True when every word of the query appears in at least one of the fields (empty query matches all). */
export function matchesQuery(query, fields) {
  const terms = words(query);
  if (terms.length === 0) return true;
  const haystack = words(fields.join(' ')).join(' ');
  return terms.every((t) => haystack.includes(t));
}

/** Count of rows per value of `key`, for filter pills. */
export function countBy(rows, key) {
  return rows.reduce((acc, r) => ({ ...acc, [r[key]]: (acc[r[key]] || 0) + 1 }), {});
}
