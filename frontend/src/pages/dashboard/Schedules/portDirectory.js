/**
 * portDirectory.js
 *
 * UN/LOCODE directory and helper functions for maritime port resolution.
 */

export const PORT_DIRECTORY = {
  INNSA: { code: 'INNSA', name: 'Nhava Sheva (JNPT)', country: 'India', city: 'Mumbai', region: 'South Asia' },
  INBOM: { code: 'INBOM', name: 'Mumbai Port', country: 'India', city: 'Mumbai', region: 'South Asia' },
  INMAA: { code: 'INMAA', name: 'Chennai', country: 'India', city: 'Chennai', region: 'South Asia' },
  INCOK: { code: 'INCOK', name: 'Cochin', country: 'India', city: 'Kochi', region: 'South Asia' },
  INMUN: { code: 'INMUN', name: 'Mundra', country: 'India', city: 'Mundra', region: 'South Asia' },
  NLRTM: { code: 'NLRTM', name: 'Rotterdam', country: 'Netherlands', city: 'Rotterdam', region: 'Northern Europe' },
  BEANR: { code: 'BEANR', name: 'Antwerp', country: 'Belgium', city: 'Antwerp', region: 'Northern Europe' },
  DEHAM: { code: 'DEHAM', name: 'Hamburg', country: 'Germany', city: 'Hamburg', region: 'Northern Europe' },
  DEBRV: { code: 'DEBRV', name: 'Bremerhaven', country: 'Germany', city: 'Bremerhaven', region: 'Northern Europe' },
  DEFBG: { code: 'DEFBG', name: 'Duisburg', country: 'Germany', city: 'Duisburg', region: 'Northern Europe' },
  CNSHA: { code: 'CNSHA', name: 'Shanghai', country: 'China', city: 'Shanghai', region: 'East Asia' },
  CNNGB: { code: 'CNNGB', name: 'Ningbo-Zhoushan', country: 'China', city: 'Ningbo', region: 'East Asia' },
  CNSZX: { code: 'CNSZX', name: 'Shenzhen (Yantian/Shekou)', country: 'China', city: 'Shenzhen', region: 'East Asia' },
  SGSIN: { code: 'SGSIN', name: 'Singapore', country: 'Singapore', city: 'Singapore', region: 'Southeast Asia' },
  USLAX: { code: 'USLAX', name: 'Los Angeles', country: 'United States', city: 'Los Angeles', region: 'North America' },
  USLGB: { code: 'USLGB', name: 'Long Beach', country: 'United States', city: 'Long Beach', region: 'North America' },
  USNYC: { code: 'USNYC', name: 'New York / New Jersey', country: 'United States', city: 'New York', region: 'North America' },
  USSAV: { code: 'USSAV', name: 'Savannah', country: 'United States', city: 'Savannah', region: 'North America' },
  AEJEA: { code: 'AEJEA', name: 'Jebel Ali', country: 'United Arab Emirates', city: 'Dubai', region: 'Middle East' },
  AEDXB: { code: 'AEDXB', name: 'Port Rashid', country: 'United Arab Emirates', city: 'Dubai', region: 'Middle East' },
  GBLON: { code: 'GBLON', name: 'London Gateway', country: 'United Kingdom', city: 'London', region: 'Northern Europe' },
  GBFXT: { code: 'GBFXT', name: 'Felixstowe', country: 'United Kingdom', city: 'Felixstowe', region: 'Northern Europe' },
  GBSOU: { code: 'GBSOU', name: 'Southampton', country: 'United Kingdom', city: 'Southampton', region: 'Northern Europe' },
  FRLEH: { code: 'FRLEH', name: 'Le Havre', country: 'France', city: 'Le Havre', region: 'Northern Europe' },
  JPTYO: { code: 'JPTYO', name: 'Tokyo', country: 'Japan', city: 'Tokyo', region: 'East Asia' },
  JPYOK: { code: 'JPYOK', name: 'Yokohama', country: 'Japan', city: 'Yokohama', region: 'East Asia' },
  KRPUS: { code: 'KRPUS', name: 'Busan', country: 'South Korea', city: 'Busan', region: 'East Asia' },
  BRSSZ: { code: 'BRSSZ', name: 'Santos', country: 'Brazil', city: 'Santos', region: 'South America' },
  VNSGN: { code: 'VNSGN', name: 'Ho Chi Minh City', country: 'Vietnam', city: 'Ho Chi Minh', region: 'Southeast Asia' },
  EGSUZ: { code: 'EGSUZ', name: 'Suez Canal / Port Said', country: 'Egypt', city: 'Port Said', region: 'Mediterranean' },
  ESBCN: { code: 'ESBCN', name: 'Barcelona', country: 'Spain', city: 'Barcelona', region: 'Mediterranean' },
  ESVLC: { code: 'ESVLC', name: 'Valencia', country: 'Spain', city: 'Valencia', region: 'Mediterranean' },
  ITGOA: { code: 'ITGOA', name: 'Genoa', country: 'Italy', city: 'Genoa', region: 'Mediterranean' },
};

export const COMMON_HUB_PORTS = [
  { code: 'INNSA', name: 'Nhava Sheva' },
  { code: 'NLRTM', name: 'Rotterdam' },
  { code: 'SGSIN', name: 'Singapore' },
  { code: 'CNSHA', name: 'Shanghai' },
  { code: 'DEHAM', name: 'Hamburg' },
  { code: 'USNYC', name: 'New York' },
  { code: 'AEJEA', name: 'Jebel Ali' },
  { code: 'BEANR', name: 'Antwerp' },
  { code: 'DEFBG', name: 'Duisburg' },
];

/**
 * Resolve a UN/LOCODE to port details or fallback to clean code
 */
export function resolvePort(code, fallbackName = '') {
  if (!code) return { code: '—', name: fallbackName || 'Unknown Port', country: '' };
  const clean = String(code).toUpperCase().trim();
  const found = PORT_DIRECTORY[clean];
  if (found) {
    return found;
  }
  return {
    code: clean,
    name: fallbackName || clean,
    country: '',
    city: '',
  };
}

/**
 * Validate UN/LOCODE format (5 alphanumeric characters, typically 2 letters country + 3 letters/numbers location)
 */
export function isValidUNLocationCode(code) {
  if (!code) return false;
  return /^[A-Z]{2}[A-Z2-9]{3}$/.test(String(code).trim().toUpperCase());
}
