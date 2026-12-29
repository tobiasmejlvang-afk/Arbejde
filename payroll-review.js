import {needsPayrollReview} from './review-issues.js';
import {plansForDate,entriesForPlan,planSchedule} from './daily-tools.js';
import {addDays,weekStart,calculateAll,validateEntry,summarize,todayISO,defaultJob,interval,clockChange,workDate} from './domain.js';
import {classifyDay} from './calendar.js';
import {checkFields,accounts,payCalendar,effectiveJob} from './payroll.js';

const round=n=>Math.round(n*100)/100;
const minutes=s=>Number(s.slice(0,2))*60+Number(s.slice(3));
const isClock=t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const within=(d,a,b)=>d>=a&&d<=b;
export function savingsLedger(rows,job,through){
  const total=summarize(rows.filter(r=>r.entry.jobId===job.id&&r.entry.date<=through));
  return Object.entries(accounts).map(([field,name])=>{
    const entries=(job.payroll?.ledger||[]).filter(e=>e.approved&&e.account===field&&e.date<=through);
    const paid=round(entries.filter(r=>r.kind==='payout').reduce((n,r)=>n+r.amount,0));
    const adjusted=round(entries.filter(r=>r.kind==='correction').reduce((n,r)=>n+r.amount,0));
    return {field,name,earned:total[field],paid,adjusted,balance:round(total[field]-paid+adjusted)};
  });
}
export function reconcileSlip(rows,slip,job){
  const actual=rows.filter(r=>r.entry.jobId===slip.jobId&&within(r.entry.date,slip.periodStart,slip.periodEnd));
  const sum=summarize(actual);
  const corrections=(job?.payroll?.ledger||[]).filter(r=>r.approved&&r.account==='grossPay'&&within(r.date,slip.periodStart,slip.periodEnd));
  const expected={...sum,sickHours:sum.sickPaidHours,baseHours:sum.normalWorkHours+sum.overtimeHours,
    grossPay:round(sum.grossPay+corrections.reduce((n,r)=>n+r.amount,0))};
  const lines=Object.entries(checkFields).filter(([field])=>Number.isFinite(slip[field])).map(([field,name])=>{
    const value=round(expected[field]);
    return {field,name,expected:value,actual:slip[field],delta:round(slip[field]-value)};
  });
  return {slip,lines,corrections,delta:round(slip.grossPay-expected.grossPay),netPay:slip.netPay,
    incomplete:!actual.length||actual.some(needsPayrollReview)};
}
// Include both sides of each overlap, including nested periods and corrections
// paid later. Separate contracts may legitimately cover the same calendar days.
export function overlappingSlips(slips) {
  const overlap = new Set(), latest = new Map();
  for (const slip of [...slips].sort((a,b)=>a.periodStart.localeCompare(b.periodStart))) {
    const previous = latest.get(slip.jobId);
    if (previous && slip.periodStart <= previous.periodEnd) {
      overlap.add(previous);
      overlap.add(slip);
    }
    if (!previous || slip.periodEnd > previous.periodEnd) latest.set(slip.jobId,slip);
  }
  return overlap;
}

export function reconcileHistory(rows,slips,job){
  const selected=slips.filter(s=>s.jobId===job.id);
  const overlap=overlappingSlips(selected);
  return selected.sort((a,b)=>a.periodStart.localeCompare(b.periodStart)).reverse().map(s=>
    overlap.has(s)
      ? {slip:s,delta:null,manual:true,incomplete:true,corrections:[],lines:[],netPay:s.netPay}
      : reconcileSlip(rows,s,job));
}
// Only unambiguous single-value labels. Nothing here infers a rate, date or code.
export function readSlip(text){
  const labels={...checkFields,netPay:'Nettoudbetaling'};
  const aliases={'bruttoløn':'grossPay','til udbetaling':'netPay','nettoløn':'netPay',
    'normaltimer':'baseHours','overtid 1 timer':'overtimeTier1Hours','overtid 2 timer':'overtimeTier2Hours','feriepenge':'holidayAccrual'};
  for(const [k,v] of Object.entries(labels))aliases[v.toLocaleLowerCase('da-DK')]=k;
  const fields={},unknown=[],seen=new Map();
  for(const line of String(text).split(/\r?\n/).map(x=>x.trim()).filter(Boolean)){
    const match=line.match(/^(.+?)\s*[:=]?\s+((?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?)\s*(?:kr\.?|DKK|t\.?|timer)?$/i);
    const label=match?.[1].trim().toLocaleLowerCase('da-DK');
    const key=Object.hasOwn(aliases,label)?aliases[label]:null;
    if(!key||seen.has(key)){if(key&&Object.hasOwn(fields,key)){delete fields[key];unknown.push(seen.get(key));}unknown.push(line);continue;}
    fields[key]=Number(match[2].replaceAll('.','').replace(',','.'));seen.set(key,line);
  }
  return {fields,unknown};
}
function sample(job,date,values={}){
  return {id:'sim-'+date,jobId:job.id,date,type:'work',scheme:job.scheme,start:'06:00',end:'14:00',breakMinutes:0,
    overtimeBasis:'actualStart',crew:'Alene',empties:0,waste:[],extras:[],...values};
}
function forecastAdjustment(entry){
  const shift=clockChange(entry);
  if(shift?.ambiguous)throw Error('Uklart klokkeslæt ved urskift. Kontrollér vagten manuelt.');
  return shift?.minutes||0;
}
export function simulate(job,options){
  const {from,to=from,previous=0,shift={},rates={},withoutEvents=false}=options;
  if(!Number.isFinite(Date.parse(from))||!Number.isFinite(Date.parse(to))||addDays(from,0)!==from||addDays(to,0)!==to||to<from||to>addDays(from,365))throw Error('Vælg en gyldig periode på højst et år.');
  if(!Number.isInteger(previous)||previous<0||previous>6)throw Error('Vælg 0–6 forudgående arbejdsdage.');
  const contract={...job,...rates};
  if(withoutEvents)contract.payroll={...job.payroll,events:[]};
  const state={jobs:[contract],plans:[],entries:[]};
  const start=weekStart(from);
  if(addDays(start,previous)>from)throw Error('Der er færre tidligere dage i denne uge.');
  if (previous) {
    // Let the same engine decide which dates consume a normal day. A holiday
    // such as Easter Monday must not silently reduce the selected day count.
    const candidates=[];
    for (let d=start; d<from; d=addDays(d,1))
      candidates.push(sample(contract,d,{scheme:shift.scheme||contract.scheme,end:'07:00'}));
    const eligible=calculateAll({...state,entries:candidates})
      .filter(row=>row.dayIndex!=null && row.nominalHours>0);
    if (eligible.length<previous) throw Error('Der er færre tidligere arbejdsdage i denne uge, når fridage og helligdage er trukket fra.');
    state.entries=eligible.slice(0,previous).map(row=>row.entry);
  }
  for(let d=from;d<=to;d=addDays(d,1)){
    const e=sample(contract,d,shift);
    if(!Object.hasOwn(e,'dstMinutes'))e.dstMinutes=forecastAdjustment(e);
    const errors=validateEntry(e,state);
    if(errors.length)throw Error(errors[0]);
    state.entries.push(e);
  }
  const rows=calculateAll(state).filter(r=>r.entry.date>=from);
  const sum=summarize(rows);
  return {rows,sum,value:sum.rateMissing?null:round(sum.grossPay+sum.choice+sum.holidayAccrual+sum.pensionEmployer+sum.sh+sum.other)};
}
export function planForecast(state,job,from,to){
  const items=[],entries=state.entries.filter(e=>e.jobId===job.id&&e.date>=addDays(weekStart(from),-1)&&e.date<=addDays(to,1));
  const working={jobs:[job],entries:[...entries],plans:state.plans,settings:state.settings};
  const personal={...state,settings:state.settings||{},entries};
  // Earlier planned shifts consume normal days, even outside the selected report.
  for(let d=weekStart(from);d<=to;d=addDays(d,1)){
    const day=classifyDay(d,job),profile=effectiveJob(job,d);
    const plans=plansForDate(personal,d).filter(p=>p.jobId===job.id&&(!p.kind||p.kind==='work'));
    for(const plan of plans){
      const actual=entriesForPlan(personal,plan,d);
      const uncertain=!actual.length&&entries.some(e=>!e.planId&&(e.date===d||workDate(e,job)===d));
      const item={date:d,day,plan,actual,scheme:plan.scheme||profile.scheme};
      if(d>=from)items.push(item);
      if(!isClock(plan.start)||!isClock(plan.end)){
        if(!actual.length)item.problem='Tider mangler';
        continue;
      }
      item.plannedMinutes=(minutes(plan.end)-minutes(plan.start)+1440)%1440-(plan.breakMinutes||0);
      let dstMinutes;
      try{dstMinutes=forecastAdjustment({...plan,date:d,type:'work'});}
      catch(error){item.problem=error.message;continue;}
      item.plannedMinutes+=dstMinutes;
      if(uncertain){item.problem='Registrering samme dag uden entydig plantilknytning.';continue;}
      if(actual.length)continue;
      const e=sample(job,d,{dstMinutes,id:'forecast-'+plan.id+'-'+d,scheme:item.scheme,start:plan.start,end:plan.end,breakMinutes:plan.breakMinutes||0,
        ...planSchedule(profile,d,plan,plans)});
      const errors=validateEntry(e,working);
      if(errors.length){item.problem=errors[0];continue;}
      working.entries.push(e);item.id=e.id;
    }
  }
  const index=new Map(calculateAll(working).map(r=>[r.entry.id,r]));
  for(const item of items){
    item.estimate=index.get(item.id);
    item.workedMinutes=item.actual.reduce((n,e)=>n+(index.get(e.id)?.actualHours||0)*60,0);
  }
  return items;
}
export function advice(rows,job,plans,slips,today=todayISO(),allRows=rows){
  const issues=[];
  const add=(date,title,id)=>issues.push({date,title,id});
  // Validation rejects overlaps within a job. Cross-job overlap is advisory.
  const relevant=new Set(rows.filter(r=>r.entry.jobId===job.id).map(r=>r.entry.id));
  const active=[];
  for(const {entry} of allRows){
    if(entry.type!=='work')continue;
    const span=interval(entry);
    if(!span)continue;
    for(let i=active.length-1;i>=0;i--){
      const other=active[i];
      if(other.end<=span[0]){active.splice(i,1);continue;}
      if(other.entry.jobId===entry.jobId)continue;
      const target=[entry,other.entry].find(e=>relevant.has(e.id));
      if(target)add(target.date,'Vagten overlapper arbejde på et andet job.',target.id);
    }
    active.push({entry,end:span[1]});
  }
  for(const r of rows){
    const e=r.entry,d=e.date;
    const warn=t=>add(d,t,e.id);
    if(r.rateMissing)warn('En anvendt lønsats mangler.');
    if(!r.rateMissing&&!r.overtimeWarnings.length&&needsPayrollReview(r))warn('Kontrollér overarbejdets fordeling.');
    if(e.overtimeMode==='manual'||(!e.overtimeMode&&Object.hasOwn(e,'overtimeTier2Minutes')))warn('Manuel satsfordeling er aktiv.');
    for(const msg of r.overtimeWarnings)warn(msg);
    if(r.actualHours>14)warn('Vagten overstiger 14 timer.');
    if((r.actualHours>6&&!e.breakMinutes)||e.breakMinutes>r.actualHours*30)warn('Kontrollér pausens længde.');
    if(r.timeline.some(t=>{const day=classifyDay(t.date,job);return (day.official||day.sunday)&&t.extra<=0&&t.ot<=0&&!r.detail.some(l=>l.date===t.date&&l.amount>0);}))warn('Søn- eller helligdagsarbejde uden synligt tillæg. Kontrollér aftalen.');
    if(e.type==='work'&&!r.extraDay&&['3','4'].includes(e.scheme)&&r.nominalHours>0&&r.job.weekDays&&r.job.guaranteed===false)warn('Kontrollér om din ordning kræver en akkordgaranti.');
  }
  for(const p of plans){
    if(p.problem)add(p.date,p.problem);
    else if(!p.actual.length&&p.date<today)add(p.date,'Planlagt vagt uden registrering.');
    else if(p.actual.length&&(p.actual.some(e=>e.scheme!==p.scheme)||
      p.plannedMinutes!=null&&(Math.abs(p.plannedMinutes-p.workedMinutes)>0.01||p.actual[0].start!==p.plan.start)))add(p.date,'Plan og registrering har forskellig arbejdstid eller ordning.',p.actual[0].id);
  }
  for(const slip of slips)if(slip.manual||slip.lines.some(l=>l.delta))add(slip.slip.periodStart,slip.manual?'Overlappende lønsedler kræver manuel afstemning.':'Kontrollér afvigelsen på lønsedlen.');
  for(const event of payCalendar(job,today))if(event.notify||!event.event.approved)add(event.event.from,event.event.name+(event.event.approved?' · satsændring':' · afventer godkendelse'));
  return issues;
}
export function selfTest(){
  const job=defaultJob({id:'lab',hourlyRate:100,scheme:'5',weekdayHours:7.5,overtimeRateType:'supplement',overtimeRule:'atlFixed',overtimeRate:25,overtimeRate2:50});
  return [['Søndag','2026-12-20',1200],['Hverdag','2026-12-21',812.5],['Nytår','2027-01-01',1200]].map(([name,from,expected])=>{
    const actual=simulate(job,{from}).sum.grossPay;
    return {name,actual,expected,pass:actual===expected};
  });
}

export function retroAudit(state,job,key,id){
  const item=job.payroll?.[key]?.find(r=>r.id===id);
  if(!item?.retro||!item.approved)throw Error('Kræver en godkendt tilbagevirkende ændring.');
  const until=addDays(item.approvedOn,-1);
  const related=state.entries.filter(e=>e.jobId===job.id&&e.date>=addDays(weekStart(item.from),-1)&&e.date<=addDays(until,1));
  const baseline={...job,payroll:{...job.payroll,[key]:job.payroll[key].filter(r=>r!==item)}};
  const calc=j=>calculateAll({jobs:[j],plans:state.plans,entries:related,settings:state.settings}).filter(r=>r.entry.date<=until);
  const prior=calc(baseline),after=calc(job);
  const lines=after.flatMap((r,i)=>{
    const old=prior[i];
    const fields=['grossPay',...Object.keys(accounts)];
    const difference=Object.fromEntries(fields.map(k=>[k,round(r[k]-old[k])]));
    if(!Object.values(difference).some(Boolean))return [];
    return [{date:r.entry.date,entryId:r.entry.id,before:old.grossPay,after:r.grossPay,difference}];
  });
  return {change:item,until,lines,before:summarize(prior),after:summarize(after),
    grossDifference:round(lines.reduce((sum,line)=>sum+line.difference.grossPay,0))};
}
