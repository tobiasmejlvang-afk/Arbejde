// Satser i øre pr. km. Kun dokumenterede indkomstår. Se BEFORDRING.md.
export const SKAT = 'https://skat.dk/borger/fradrag/koerselsfradrag/koerselsfradrag-befordringsfradrag';
export const AREAS = 'https://info.skat.dk/data.aspx?oid=2061744';
const rates = new Map([
  [2025, [223, 112, 247]],
  [2026, [317, 159, 351]],
  [2027, [244, 122, 270]]
]);
export const years = [...rates.keys()];
export function tariff(year, special) {
  const values = rates.get(year);
  if (!values) return null;
  const [normal, long, area] = values;
  return special ? [area, area] : [normal, long];
}

// Input uses Danish or international decimal separator. No grouping or exponents.
export function metres(value) {
  const match = /^(\d{1,4})(?:[,.](\d{1,3}))?$/.exec(String(value).trim());
  if (!match) return null;
  const m = Number(match[1]) * 1000 + Number((match[2] || '').padEnd(3, '0'));
  return m > 0 ? m : null;
}

// Unit throughout = 1/1000 øre. No daily rounding or rounding of individual legs.
export function daily(total, bands) {
  if (!bands || !Number.isSafeInteger(total) || total < 0 || total >= 20000000) return null;
  const middle = Math.min(96000, Math.max(0, total - 24000));
  const high = Math.max(0, total - 120000);
  return {total, middle, high, amount: middle * bands[0] + high * bands[1]};
}
// Omit fractional kroner only on the copy, matching SKAT's 203 × 87,84 kr. example.
export const wholeKroner = amount => Math.floor(amount / 100000);
const validDay = (date, year) => typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date)
  && date.startsWith(year+'-') && Number.isFinite(Date.parse(date))
  && new Date(date).toISOString().slice(0, 10) === date;
const monthLength = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
export function targetDays(input, year, month) {
  if (!/^\d{1,2}$/.test(input) || Number(input) > monthLength(year, month)) return null;
  return Number(input);
}

export function defaults() {
  return {version:1, out:'', back:'', special:false, exceptions:{}, targets:{}};
}
export function readOptions(json, year) {
  if (json == null) return defaults();
  const o = JSON.parse(json);
  const known = (obj, keys) => obj && Object.getPrototypeOf(obj) === Object.prototype
    && Object.keys(obj).every(k => keys.includes(k));
  if (!known(o, Object.keys(defaults())) || o.version !== 1 || typeof o.special !== 'boolean'
    || ![o.out, o.back].every(km => typeof km === 'string' && (km === '' || metres(km)))
    || !o.exceptions || Object.getPrototypeOf(o.exceptions) !== Object.prototype
    || !Object.entries(o.exceptions).every(([d,v]) => validDay(d, year)
      && known(v, ['skip','km']) && typeof v.skip === 'boolean'
      && typeof v.km === 'string' && (v.km === '' || metres(v.km)))
    || !o.targets || Object.getPrototypeOf(o.targets) !== Object.prototype
    || !Object.entries(o.targets).every(([m,v]) => /^([1-9]|1[0-2])$/.test(m)
      && typeof v === 'string' && targetDays(v, year, +m) !== null)) {
    throw Error('Ugyldige indstillinger for kørselsfradrag');
  }
  return o;
}

// Rebuild from registered work only. Payroll dates, plans and running timers are unrelated.
export function calculateCommute(entries, year, today, options, forecast = false) {
  const bands = tariff(year, options.special);
  const out = metres(options.out);
  const back = options.back === '' ? out : metres(options.back);
  const base = out && back ? daily(out + back, bands) : null;
  const dates = new Map();
  for (const e of entries) {
    if (e?.type !== 'work' || !validDay(e.date, year) || e.date > today) continue;
    if (!dates.has(e.date)) dates.set(e.date, []);
    dates.get(e.date).push(e);
  }
  const months = Array.from({length:12}, (_,i) => ({
    month:i+1, length:monthLength(year, i+1), days:[], trips:0, extra:0, distance:0, amount:0
  }));
  let multiple = 0, missing = false;
  for (const date of [...dates.keys()].sort()) {
    const m = months[Number(date.slice(5,7)) - 1];
    const shifts = dates.get(date);
    const {skip = false, km = ''} = options.exceptions[date] || {};
    const trip = km ? daily(metres(km), bands) : base;
    m.days.push({date, shifts, skip, km, trip});
    if (skip) continue;
    if (shifts.length > 1 && !km) multiple++;
    m.trips++;
    if (!trip) { missing = true; continue; }
    m.distance += trip.total;
    m.amount += trip.amount;
  }
  let trips = 0, extra = 0, distance = 0, amount = 0;
  for (const m of months) {
    const target = options.targets[m.month];
    if (forecast && target !== undefined && target !== '') {
      const expected = targetDays(target, year, m.month);
      if (expected === null) missing = true;
      else {
        m.extra = Math.min(m.length - m.days.length, Math.max(0, expected - m.trips));
        m.adjusted = expected !== m.trips + m.extra;
      }
    }
    if (m.extra && !base) missing = true;
    m.distance += m.extra * (base?.total || 0);
    m.amount += m.extra * (base?.amount || 0);
    trips += m.trips;
    extra += m.extra;
    distance += m.distance;
    amount += m.amount;
  }
  const ready = Boolean(bands && !missing && (base || trips));
  return {year, bands, base, months, work:dates.size, trips, extra, multiple,
    distance, amount, ready, copy:ready && trips + extra ? String(wholeKroner(amount)) : ''};
}
