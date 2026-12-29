import {calculateAll, calculationFacts} from './domain.js';
import {amounts, effectiveJob} from './payroll.js';

// Increment only when the meaning of the control changes. Neither an app
// release nor edits to titles and explanations invalidate a receipt.
const ruleVersion = '1';
const has = (obj, key) => Object.hasOwn(obj, key);
const manual = e => e.overtimeMode === 'manual' || (!e.overtimeMode && has(e, 'overtimeTier2Minutes'));
const cleanMinutes = value => Math.round(value * 1e6) / 1e6;
const amount = minutes => minutes === 1 ? '1 minut' : String(minutes).replace('.', ',') + ' minutter';

// Compact, deterministic change detector, not an authentication mechanism.
// Only numeric or structural payroll facts enter the signature. Never store
// an entry, photo, note, person's name or a copy of the job in review data.
function digest(values) {
  const text = JSON.stringify(values);
  let a = 0x811c9dc5, b = 0x9e3779b9, c = 0x85ebca6b, d = 0xc2b2ae35;
  for (let i = 0; i < text.length; i++) {
    const n = text.charCodeAt(i);
    a = Math.imul(a ^ n, 16777619);
    b = Math.imul(b ^ n, 0x85ebca6b);
    c = Math.imul(c ^ (n + i), 0xc2b2ae35);
    d = Math.imul(d ^ (n + i), 0x27d4eb2d);
  }
  return [a,b,c,d].map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
}

function basis(row, contract) {
  const {job,entry:e} = row;
  const {explicitOT,rules,restAllocation} = calculationFacts(row);
  const applied = Array.from(rules || [], r => [r.when,r.type,r.start,r.end,r.value,r.combine,r.basis,r.freeHours,r.priority]);
  const dates = new Set([row.normalDate, ...row.timeline.map(t => t.date)]);
  const rates = Array.from(dates, date => {
    const p = date === row.normalDate ? job : effectiveJob(contract, date);
    return [date,p.hourlyRate,row.overtimeHours ? [p.overtimeRateType || 'total',p.overtimeRate,p.overtimeRate2] : null,
      p.choicePercent,p.holidayPercent,p.pensionEmployee,p.pensionEmployer,p.shIncluded,p.shPercent,p.otherPercent];
  });
  return digest([
    e.date,row.normalDate,e.type,e.start,e.end,e.scheme || job.scheme,
    e.overtimeBasis,e.overtimeBasis === 'actualStart' ? null : [e.normalStart,e.normalEnd],
    manual(e) ? ['manual',e.overtimeTier2Minutes] : 'auto', explicitOT, applied,
    applied.some(r=>r[1]==='piece') ? e.empties : null,
    e.breakMinutes,e.breakMinutes ? [!!e.paidBreak,e.breakStart,e.breaks?.map(b => [b.start,b.minutes])] : null,
    e.dstMinutes || 0,e.recordedWorkMinutes,job.overtimeRule,row.rest,
    restAllocation ? job.restDayOvertimeRule || 'review' : null,
    row.dayIndex,row.nominalHours,row.extraDay,row.actualHours,row.baseHours,row.guaranteeHours,
    row.overtimeHours,row.overtimeTier1Hours,row.overtimeTier2Hours,row.automaticTier2Minutes,
    row.grossPay,row.extraPay,row.minimumHours,row.sickPay,row.choice,row.sh,row.holidayAccrual,
    row.pensionEmployer,row.pensionEmployee,row.other,rates,
    row.timeline.map(t => [t.date,t.start,t.end,t.minutes,t.kind,t.base,t.ot,t.extra,t.amount]),
    row.detail.map(t => [t.date,t.minutes,t.rate,t.amount])
  ]);
}

// Existing warnings originate at the precise decision in calculateAll or
// payment. Reconcile the few additional control states here without modifying
// those warnings, copying a clock-time rule or running another wage simulation.
function findings(row) {
  const {findings:original,reviewRest,explicitOT,invalidSchedule} = calculationFacts(row);
  const list = [...original];
  const e = row.entry;
  if (e.type !== 'work') return list;
  const overtime = cleanMinutes(row.overtimeHours * 60);
  const actual = cleanMinutes(row.actualHours * 60);
  const hasCode = code => list.some(f => f.issueCode === code);
  const add = (issueCode,minutes) => {
    if (!hasCode(issueCode)) list.push({issueCode,minutes});
  };
  if (invalidSchedule) add('MISSING_NORMAL_SCHEDULE',actual);
  if (manual(e)) {
    const n = e.overtimeTier2Minutes;
    if (!Number.isInteger(n) || n < 0 || n > 1439 || row.overtimeTier2Clamped || n > overtime) {
      add('INVALID_MANUAL_OVERTIME',overtime);
      return list.filter(f => f.issueCode !== 'MANUAL_OVERTIME_DIFFERENCE');
    }
    // A provisional default for a rest day is not an agreed comparison rate.
    // A valid explicit allocation (including zero) resolves that question.
    if (reviewRest && !row.sundayHolidayHours) {
      return list.filter(f => f.issueCode !== 'MANUAL_OVERTIME_DIFFERENCE');
    }
    if (row.job.overtimeRule === 'atlFixed' && Math.abs(n - row.automaticTier2Minutes) > 1e-8 &&
        (e.overtimeBasis || e.normalStart || row.extraDay)) {
      add('MANUAL_OVERTIME_DIFFERENCE',Math.abs(n - row.automaticTier2Minutes));
    }
  } else if (hasCode('REST_DAY_RATE_UNDEFINED')) {
    // Both old warning strings may describe the very same missing rest rule.
    return list.filter(f => f.issueCode !== 'OVERTIME_ALLOCATION_UNCONFIRMED');
  } else if (overtime > 0) {
    if (row.job.overtimeRule === 'manual') add('OVERTIME_ALLOCATION_UNCONFIRMED',overtime);
    // Legacy records without schedule fields have no timed allocation object.
    else if (!e.overtimeBasis && !has(e,'normalStart') && !has(e,'normalEnd') &&
        !row.extraDay && explicitOT > 0 && !row.automaticTier2Minutes) {
      add('OVERTIME_ALLOCATION_UNCONFIRMED',Math.min(explicitOT,overtime));
    }
  }
  return list;
}

function describe(row, code, minutes, subject) {
  const e = row.entry;
  const allocate = {field:'overtimeTier2Minutes',action:'Ret fordeling'};
  switch (code) {
    case 'OVERTIME_ALLOCATION_UNCONFIRMED':
      return {...allocate,title:'Fordeling af overarbejde',
        reason:'Motoren har foreløbigt lagt ' + amount(minutes) + ' på sats 1. Minutterne er med i arbejdstiden.',
        question:'Hvordan skal ' + (minutes === 1 ? 'det ene minut' : 'de ' + amount(minutes)) + ' fordeles på sats 1 og sats 2?'};
    case 'REST_DAY_RATE_UNDEFINED':
      return {...allocate,title:'Sats på fridag',
        reason:'Arbejdet tæller som overarbejde. Der er ikke valgt en aftalt fordeling på fridage.'+
          (cleanMinutes(row.overtimeHours*60)>minutes?' Ved manuel fordeling skal du medregne de '+amount(cleanMinutes(row.overtimeHours*60-minutes))+' på sats 2 fra kalenderen.':''),
        question:'Hvordan skal ' + amount(minutes) + ' fordeles på sats 1 og sats 2?'};
    case 'MANUAL_OVERTIME_DIFFERENCE':
      return {...allocate,title:'Manuel fordeling af overarbejde',provisional:false,
        reason:'Den manuelle fordeling flytter ' + amount(minutes) + ' i forhold til automatikken.',
        question:'Er den valgte fordeling aftalt for denne vagt?'};
    case 'INVALID_MANUAL_OVERTIME':
      return {...allocate,title:'Ugyldig fordeling af overarbejde',severity:'critical',
        reason:'Sats 2 kræver et helt antal minutter fra 0 til ' + Math.min(Math.floor(minutes),1439) + '.',
        question:'Hvor mange af overarbejdsminutterne skal betales på sats 2?'};
    case 'MISSING_NORMAL_SCHEDULE':
      return {field:e.overtimeBasis === 'fixedSchedule' ? (e.normalStart ? 'normalEnd' : 'normalStart') : 'overtimeBasis',
        title:'Normale arbejdstider',action:'Ret mødetid',canApprove:false,
        reason:'Der mangler grundlag for at fastlægge den normale arbejdstid.',
        question:e.overtimeBasis === 'fixedSchedule' ? 'Hvornår var det aftalt, at du skulle møde og slutte?' :
          'Skal vagten beregnes efter faktisk start og dagsnorm eller efter aftalte mødetider?'};
    case 'MISSING_WAGE_RATE':
      return {scope:'job',field:subject,title:'Manglende lønsats',action:'Ret sats',severity:'critical',
        reason:amounts[subject] + ' mangler i beregningen. Beløbet er ufuldstændigt.',
        question:'Hvad var satsen for ' + amounts[subject].toLowerCase() + ' på arbejdsdagen?'};
    case 'LOW_TOTAL_RATE':
      return {scope:'job',field:'overtimeRateType',title:'Lav overarbejdssats',action:'Ret sats',
        reason:'Den samlede sats er lavere end grundlønnen.',
        question:'Er beløbet et tillæg eller den samlede timeløn?'};
    case 'UNKNOWN_PREMIUM_BREAK':
      return {field:'breakStart',title:'Pausens placering',action:'Ret pause',
        reason:'Uden tidspunktet for pausen kan tillæg eller minimumsbetaling være beregnet forkert.',
        question:'Hvornår begyndte pausen på ' + amount(minutes) + '?'};
    case 'UNKNOWN_BREAK_TIME':
    case 'UNKNOWN_MIDNIGHT_BREAK':
      return {field:'breakStart',title:'Pausens placering',action:'Ret pause',
        reason:code === 'UNKNOWN_MIDNIGHT_BREAK' ? 'Pausens placering omkring midnat kan ændre løn eller helligdagstimer.' :
          'Pausen er foreløbigt trukket fra de højeste satser først.',
        question:'Hvornår begyndte pausen på ' + amount(minutes) + '?'};
    case 'CLOCK_CHANGE':
      return {field:'dstMinutes',title:'Sommer- og vintertid',action:'Ret tider',
        reason:'Varigheden er korrigeret med ' + amount(minutes) + ' ved omstilling af uret.',
        question:'Passer varigheden og tillæggene med den faktiske vagt?'};
    case 'TIMEMAP_NET_DIFFERS':
      return {field:'recordedWorkTime',title:'Nettotid fra Timemap',action:'Ret nettotid',
        reason:'Forskellen på ' + amount(minutes) + ' er trukket fra sidst på vagten.',
        question:'Passer placeringen med de aftalte arbejdstider?'};
    case 'LEGACY_ABSENCE_CONFLICT':
      return {field:'normalDate',title:'Fravær og arbejde samme dag',action:'Ret dato',
        reason:'En tidligere fraværspost og vagten deler normaldato. Begge er bevaret.',
        question:'Passer normaldatoen og betalingen for vagten med det registrerede fravær?'};
    case 'MANUAL_HOLIDAY_RATE':
      return {...(row.overtimeHours ? allocate : {scope:'job',field:'overtimeRule',action:'Ret lønregel'}),title:'Søn- og helligdagsbetaling',
        reason:'Jobbet bruger manuel fordeling. Der er ikke beregnet automatisk sats 2 for disse minutter.',
        question:'Er arbejdet betalt efter aftalen for dagen?'};
    case 'HOLIDAY_WORK_CONFLICT':
      return {field:'date',title:'Arbejde på arbejdsfri helligdag',action:'Ret dato',
        reason:'Betalingen for en arbejdsfri helligdag er udeladt, fordi du også har arbejdet denne dato.',
        question:'Passer fridagen og arbejdsregistreringen?'};
    case 'PARTIAL_PIECE_RATE':
      return {field:'empties',title:'Styktillæg på en del af vagten',action:'Ret tømninger',
        reason:'Styktillægget dækker kun en del af vagten og er udeladt.',
        question:'Er tømningerne afstemt særskilt?'};
    case 'SH_ALREADY_INCLUDED':
      return {scope:'job',field:'shPercent',title:'SH indgår i frivalg',action:'Ret opsparing',
        reason:'Der er valgt både samlet og særskilt SH. Motoren har udeladt den særskilte optjening.',
        question:'Er SH allerede med i frivalgsprocenten?'};
    default: throw Error('Ukendt kontrolregel.');
  }
}

// Receipts only acknowledge a warning. A provisional estimate stays provisional.
export function needsPayrollReview(row) {
  if (row.rateMissing || row.overtimeTier2Clamped || row.overtimeWarnings?.length ||
      row.overtimeAllocationMode === 'needsReview') return true;
  if (calculationFacts(row)) return findings(row).length > 0;
  // Lightweight views may receive a copied row without private calculation facts.
  const e = row.entry;
  if (e?.type !== 'work') return false;
  const minutes = cleanMinutes(row.overtimeHours * 60);
  return manual(e)
    ? !Number.isInteger(e.overtimeTier2Minutes) || e.overtimeTier2Minutes < 0 || e.overtimeTier2Minutes > minutes
    : minutes > 0 && row.job?.overtimeRule === 'manual';
}

export function reviewIssues(state,calcs) {
  // A cloned or partial row collection has lost its private metadata.
  // Restore it once for the whole data set, never once per card.
  const entries = new Set(state.entries);
  const rows = calcs?.length === state.entries.length && calcs.every(r => entries.has(r.entry) && calculationFacts(r))
    ? calcs : calculateAll(state);
  const jobs = new Map(state.jobs.map(j => [j.id,j]));
  const issues = new Map();
  for (const row of rows) {
    const facts = findings(row);
    if (!facts.length) continue;
    const {entry:{id:entryId,jobId,date},normalDate} = row;
    const signature = basis(row,jobs.get(jobId));
    for (const {issueCode,minutes:raw,subject} of facts) {
      // A day amount, an omitted piece rate or an account has no defined
      // duration. Zero minutes would suggest an observed time interval.
      const minutes = ['SH_ALREADY_INCLUDED','PARTIAL_PIECE_RATE','HOLIDAY_WORK_CONFLICT'].includes(issueCode) ? null : cleanMinutes(raw);
      const issueKey = [jobId,entryId,issueCode,subject || ''].map(encodeURIComponent).join(':');
      const copy = describe(row,issueCode,minutes,subject);
      const severity = copy.severity || 'warning';
      const canApprove = severity !== 'critical' && copy.canApprove !== false && !row.rateMissing &&
        !facts.some(f => f.issueCode === 'INVALID_MANUAL_OVERTIME') && Number.isFinite(row.grossPay);
      const fingerprint = digest([signature,issueKey,minutes,ruleVersion]);
      const provisional = copy.provisional !== false || facts.length > 1;
      issues.set(issueKey,{scope:'entry',type:row.entry.type,...copy,provisional,issueCode,issueKey,entryId,jobId,date,normalDate,
        minutes,severity,canApprove,fingerprint,ruleVersion});
    }
  }
  return [...issues.values()];
}
