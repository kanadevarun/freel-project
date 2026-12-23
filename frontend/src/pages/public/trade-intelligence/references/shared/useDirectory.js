import { useMemo, useState } from 'react';
import { countBy, matchesQuery } from './search';
import { REGIONS } from './regions';

/**
 * Search + region filter state for the airport and port directories.
 * fields(row) returns the strings a search should match.
 */
export function useDirectory(rows, fields) {
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('all');

  const counts = useMemo(() => countBy(rows, 'region'), [rows]);
  const filters = useMemo(
    () => [{ id: 'all', label: 'All', count: rows.length }, ...REGIONS.filter((r) => counts[r.id]).map((r) => ({ id: r.id, label: r.label, count: counts[r.id] }))],
    [rows, counts],
  );
  const shown = useMemo(
    () => rows.filter((r) => (region === 'all' || r.region === region) && matchesQuery(query, fields(r))),
    [rows, region, query, fields],
  );

  return { query, setQuery, region, setRegion, filters, shown };
}
