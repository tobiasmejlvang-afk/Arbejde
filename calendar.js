const DAY=86400000;
function easterSunday(year) {
  // Gregorian computus (Meeus/Jones/Butcher).
  const golden = year % 19;
  const century = Math.floor(year / 100), centuryYear = year % 100;
  const lunarCorrection = Math.floor((century - Math.floor((century + 8) / 25) + 1) / 3);
  const epact = (19 * golden + century - Math.floor(century / 4) - lunarCorrection + 15) % 30;
  const weekday = (32 + 2 * (century % 4) + 2 * Math.floor(centuryYear / 4) - epact - centuryYear % 4) % 7;
  const correction = Math.floor((golden + 11 * epact + 22 * weekday) / 451);
  const monthAndDay = epact + weekday - 7 * correction + 114;
  const month = Math.floor(monthAndDay / 31), day = monthAndDay % 31 + 1;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

const fixed = {'01-01':'Nytårsdag','12-25':'1. juledag','12-26':'2. juledag'};
const movable = {'-3':'Skærtorsdag','-2':'Langfredag',0:'Påskedag',1:'2. påskedag',39:'Kristi himmelfartsdag',49:'Pinsedag',50:'2. pinsedag'};
const marks = {'05-01':'1. maj','06-05':'Grundlovsdag','12-24':'Juleaftensdag','12-31':'Nytårsaftensdag'};
const memo = new Map();
function calendarDay(date) {
  const ms = Date.parse(date+'T00:00Z'), year = Number(date.slice(0,4)), md = date.slice(5);
  const weekday = new Date(ms).getUTCDay() || 7;
  const delta = (ms-Date.parse(easterSunday(year)))/DAY;
  const official = fixed[md] || movable[delta] || (year < 2024 && delta === 26 ? 'Store bededag' : '');
  const thursday = ms + (4-weekday)*DAY, weekYear = new Date(thursday).getUTCFullYear();
  const week = Math.ceil(((thursday-Date.parse(String(weekYear).padStart(4,'0')+'-01-01'))/DAY+1)/7);
  const mark = marks[md] || '';
  return {date, weekday, week, weekYear, official, mark, weekend:weekday>=6, sunday:weekday===7,
    label:official || mark || (weekday===7?'Søndag':weekday===6?'Lørdag':'Hverdag'),
    kind:official?'official':mark?'mark':weekday>=6?'weekend':'weekday'};
}
export function classifyDay(date,job) {
  if(!memo.has(date)){
    // Parse only canonical dates. Date.parse alone normalizes 2027-02-29 to March.
    const ms=typeof date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(date+'T00:00Z') : NaN;
    if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==date)
      return {label:'Vælg dato',week:'',kind:'unknown'};
    if(memo.size>=4000) memo.clear();
    memo.set(date,Object.freeze(calendarDay(date)));
  }
  const day = memo.get(date);
  const local = job?.payroll?.days?.find(d=>d.date===date && d.approved);
  if(!local)return day;
  return {...day,local,kind:day.official?'official':local.kind,
    label:[day.official,local.name,local.kind==='agreement'?'Aftalefri':'Mærkedag'].filter(Boolean).join(' · ')};
}
export function isSundayOrHoliday(date) {
  const day=classifyDay(date);
  return Boolean(day.sunday||day.official);
}
