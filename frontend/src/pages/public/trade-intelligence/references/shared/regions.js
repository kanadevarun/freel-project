/** Regions used to filter the airport and port directories, in display order. */
export const REGIONS = [
  { id: 'india', label: 'India' },
  { id: 'south-asia', label: 'South Asia' },
  { id: 'middle-east', label: 'Middle East' },
  { id: 'east-asia', label: 'East Asia' },
  { id: 'southeast-asia', label: 'Southeast Asia' },
  { id: 'europe', label: 'Europe' },
  { id: 'africa', label: 'Africa' },
  { id: 'north-america', label: 'North America' },
  { id: 'latin-america', label: 'Latin America' },
  { id: 'oceania', label: 'Oceania' },
];

export const regionLabel = (id) => REGIONS.find((r) => r.id === id)?.label || id;
