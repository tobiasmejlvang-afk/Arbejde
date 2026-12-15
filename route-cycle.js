import {classifyDay} from './calendar.js';

const labels={all:'Alle uger',even:'Lige uger',odd:'Ulige uger'};
export const cycleHelp='Tømning hver anden uge fortsætter med 14 dages mellemrum. Uge 52 i 2026 fortsætter i uge 1 i 2027, og uge 53 fortsætter i uge 2. Efter hvert år med uge 53 bytter ruterne mellem lige og ulige uger. Planer med faste datoer ændres ikke.';

export function routeYear(date) {
  return classifyDay(date).weekYear;
}

// The existing weekParity field is the route's phase in ISO year 2026.
// 4 January always belongs to ISO week 1. Count whole weeks since Monday
// of week 52 in 2026. A phase swap is its own inverse, so the same mapping
// translates in both directions. Earlier years retain the legacy ISO labels.
export function routeParity(parity,year) {
  if (!Object.hasOwn(labels,parity) || !Number.isInteger(year) || year<1 || year>9999) return '';
  if (parity==='all' || year<=2026) return parity;
  const firstWeek=Math.floor((Date.UTC(year,0,4)-Date.UTC(2026,11,21))/604800000);
  return firstWeek%2 ? parity : parity==='odd'?'even':'odd';
}
export function routeCycleLabel(parity,year) {
  if (parity==='all') return labels.all;
  const years=[...new Set([2026,2027,year,year+1])];
  return years.map(y=>labels[routeParity(parity,y)]+' i '+y).join(' · ');
}
export function routeDateHint(date) {
  const {weekYear,week}=classifyDay(date);
  if (!weekYear) return 'Vælg en gyldig startdato.';
  return `Uge ${week} i ${weekYear}. Vælg lige eller ulige uger ud fra dette ugeår. ${cycleHelp}`;
}
