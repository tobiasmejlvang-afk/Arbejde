import {classifyDay,isSundayOrHoliday} from './calendar.js';

export const ENGINE='3.5.8';
export const amounts={hourlyRate:'Grundløn',overtimeRate:'Overarbejde 1',overtimeRate2:'Overarbejde 2',
  choicePercent:'Frivalg %',holidayPercent:'Ferie %',pensionEmployee:'Egen pension %',pensionEmployer:'Arbejdsgiverpension %',
  shPercent:'SH %',otherPercent:'Øvrig opsparing %',sickPayPercent:'Sygeløn %'};
export const bases={gross:'Bruttoløn',base:'Grundløn inkl. overtid',ordinary:'Almindelig løn',supplements:'Kun tillæg',grossWithAccruals:'Brutto + ferie og frivalg'};
export const conditions={saturday:'Lørdag',sunday:'Søndag',holiday:'Helligdag',weekdayHoliday:'Søgnehelligdag',
  free:'Arbejdsfri helligdag',rest:'Ugentlig fridag',callout:'Tilkald',local:'Lokal mærkedag',all:'Alle arbejdsdage'};
export const formats={hour:'Tillæg pr. time',piece:'Styktillæg pr. tømning',total:'Samlet timeløn',percent:'Procenttillæg',factor:'Gange grundløn',
  day:'Beløb pr. dag',minimum:'Mindst betalte timer',tier1:'Overtidstillæg 1',tier2:'Overtidstillæg 2'};
export const accounts={choice:'Frivalg',holidayAccrual:'Ferie',sh:'SH',other:'Øvrig opsparing',pensionEmployer:'Arbejdsgiverpension',pensionEmployee:'Egen pension'};
export const checkFields={grossPay:'Brutto',baseHours:'Normaltimer inkl. overtid',sickHours:'Sygetimer',sickPay:'Sygeløn',
  overtimeTier1Hours:'Timer på sats 1',overtimeTier2Hours:'Timer på sats 2',overtimeTier1SupplementPay:'Tillæg 1',
  overtimeTier2SupplementPay:'Tillæg 2',extraPay:'Andre tillæg',...accounts};
export const atl2027=[
  ['hourlyRate','add',4.50,'§ 6, stk. 2','Grundlønsstigning'],
  ['overtimeRate','set',45.88,'§ 7, stk. 1','Overtidstillæg 1'],
  ['overtimeRate2','set',112.68,'§ 7, stk. 1','Overtidstillæg 2'],
  ['choicePercent','set',11,'§ 8, stk. 2','Kun særskilt særlig opsparing']
];
export const suggestedSavings={choicePercent:16.75,holidayPercent:12.5,pensionEmployer:11,pensionEmployee:2};
const options={scheme:['3','4','5'],overtimeRule:['manual','atlFixed'],overtimeRateType:['total','supplement'],
  restDayOvertimeRule:['review','tier2','first3'],pensionBase:Object.keys(bases),choiceBase:['gross','base','ordinary','supplements'],
  holidayBase:['gross','base','ordinary','supplements'],shBase:Object.keys(bases),otherBase:Object.keys(bases),
  employeeBase:Object.keys(bases),employerBase:Object.keys(bases),shIncluded:[true,false],guaranteed:[true,false]};
const norms=['weekDays','dayHours','weekdayHours','fridayHours'];
export const rateKeys=[...Object.keys(amounts),...Object.keys(options),...norms];
const validDate=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const isText=(v,len=300)=>typeof v==='string'&&v.trim().length>0&&v.length<=len;
const plain=v=>v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype;
const allowed=(item,keys)=>plain(item)&&Object.keys(item).every(k=>keys.includes(k));
const finite=(v,min=0,max=100000)=>Number.isFinite(v)&&v>=min&&v<=max;
const clock=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const active=(r,d)=>r.approved && r.from<=d && (!r.to||d<=r.to);
const money=n=>Math.round(n*100+Math.abs(n*100)*Number.EPSILON)/100;
const common=['id','name','source','status','approved','from','to','scope','retro','approvedOn'];
function validField(k,v){
  if(Object.hasOwn(options,k))return options[k].includes(v);
  if(norms.includes(k))return k==='weekDays'?Number.isInteger(v)&&finite(v,1,7):finite(v,0.01,24);
  return Object.hasOwn(amounts,k)&&finite(v,0,k.toLowerCase().includes('rate')?100000:100);
}
function validEvent(r){
  if(!allowed(r,[...common,'changes'])||!Array.isArray(r.changes)||r.changes.length<1||r.changes.length>40)return false;
  const seen=new Set();
  return r.changes.every(c=>{
    if(!allowed(c,['field','op','value'])||!rateKeys.includes(c.field)||seen.has(c.field))return false;
    seen.add(c.field);
    if(c.op==='set')return validField(c.field,c.value);
    return Object.hasOwn(amounts,c.field)&&['add','percent'].includes(c.op)&&finite(c.value,c.op==='percent'?-100:-100000);
  });
}
function validRule(r){
  return allowed(r,[...common,'when','type','value','start','end','combine','priority','basis','freeHours'])&&
    (r.type!=='piece'||(r.when!=='free'&&!r.start&&!r.end&&r.combine==='stack'))&&
    (!('freeHours'in r)||finite(r.freeHours,0.01,24))&&
    (r.when!=='free'||(!r.start&&!r.end&&(['day','minimum'].includes(r.type)||finite(r.freeHours,0.01,24))))&&
    typeof r.when==='string'&&typeof r.type==='string'&&Object.hasOwn(conditions,r.when)&&Object.hasOwn(formats,r.type)&&finite(r.value,0,r.type==='minimum'?24:100000)&&
    ['stack','highest','replace'].includes(r.combine)&&Number.isInteger(r.priority)&&finite(r.priority,0,100)&&
    ['base','paid'].includes(r.basis)&&((!r.start&&!r.end)||(clock(r.start)&&clock(r.end)&&r.start!==r.end));
}
export function validatePayroll(p,job){
  const fail=msg=>['Lønregler · '+msg];
  if(!allowed(p,['rules','events','ledger','days','history','automation','paydays'])||('automation'in p&&!['auto','ask','manual'].includes(p.automation)))return fail('ugyldig profil.');
  if('paydays' in p){
    if(!Array.isArray(p.paydays)||p.paydays.length>2000)return fail('ugyldig løndagsliste.');
    const seen=new Set();
    for(const change of p.paydays){
      if(!allowed(change,['start','from','to'])||![change.start,change.from,change.to].every(validDate)||
        change.start>change.from||Math.abs(Date.parse(change.to)-Date.parse(change.from))>6*86400000||
        seen.has(change.start+'/'+change.from))return fail('ugyldig eller gentaget løndag.');
      seen.add(change.start+'/'+change.from);
    }
  }
  const ids=new Set(), unique=new Set(),priorRules=[];
  for(const key of ['events','rules','ledger','days','history']){
    if(!(key in p))continue;
    if(!Array.isArray(p[key])||p[key].length>2000)return fail('ugyldig historik.');
    for(const r of p[key]){
      if(!plain(r)||!isText(r.id,150)||ids.has(r.id)||!isText(r.source,1000))return fail('kontrollér id og kilde.');
      ids.add(r.id);
      if(key==='history'){
        if(!allowed(r,['id','source','from','values'])||!validDate(r.from)||!allowed(r.values,rateKeys)||
          Object.entries(r.values).some(([k,v])=>v!==null&&!validField(k,v)))return fail('ugyldig kontrakthistorik.');
        continue;
      }
      if(!isText(r.name)||typeof r.approved!=='boolean')return fail('navn eller godkendelse mangler.');
      if(key==='days'){
        if(!allowed(r,['id','source','date','name','approved','kind'])||!validDate(r.date)||!['agreement','mark'].includes(r.kind)||unique.has(r.date))return fail('ugyldig eller gentaget mærkedag.');
        unique.add(r.date);continue;
      }
      if(key==='ledger'){
        if(!allowed(r,['id','source','name','approved','date','account','amount','kind'])||!validDate(r.date)||
          ![...Object.keys(accounts),'grossPay'].includes(r.account)||!finite(r.amount,-1e8,1e8)||!['payout','correction'].includes(r.kind)||
          (r.kind==='payout'&&(r.amount<=0||r.account==='grossPay')))return fail('ugyldig postering.');
        continue;
      }
      if(!validDate(r.from)||('to'in r&&r.to!==''&&(!validDate(r.to)||r.from>r.to))||('approvedOn'in r&&!validDate(r.approvedOn))||!['verified','user','unknown'].includes(r.status)||
         !['atl','local','personal'].includes(r.scope)||('retro'in r&&typeof r.retro!=='boolean')||
         (r.approved&&(!validDate(r.approvedOn)||(r.from<r.approvedOn&&!r.retro))))return fail('kontrollér perioden og godkendelsen af efterbetaling.');
      if(key==='events'?!validEvent(r):!validRule(r))return fail('ugyldig sats eller tillægsregel.');
      if(!r.approved)continue;
      if(key==='rules'){
        const fingerprint=JSON.stringify([r.when,r.start,r.end,r.type,r.value,r.combine,r.basis,r.name.trim().toLowerCase()]);
        if(priorRules.some(item=>item.fingerprint===fingerprint&&item.from<=(r.to||'9999-12-31')&&r.from<=item.to))return fail('identisk regel overlapper en anden periode.');
        priorRules.push({fingerprint,from:r.from,to:r.to||'9999-12-31'});
      }
      const keys=key==='events'?r.changes.map(c=>[c.field,r.from].join('/')):[JSON.stringify([r.when,r.from,r.start,r.end,r.type,r.value,r.combine,r.basis])];
      for(const token of keys){
        if(unique.has(token))return fail('samme sats eller tillæg er allerede reguleret denne dag.');
        unique.add(token);
      }
    }
  }
  const dates=new Set();
  for(const e of [...(p.events||[]),...(p.history||[])]){
    dates.add(e.from);
    if(e.to&&e.to<'9999-12-31')dates.add(new Date(Date.parse(e.to)+86400000).toISOString().slice(0,10));
  }
  for(const d of dates){
    const j=effectiveJob(job,d);
    for(const key of Object.keys(amounts))if(key in j&&!validField(key,j[key]))return fail('reguleringen giver en ugyldig sats.');
  }
  return [];
}

// Existing job fields remain editable. Previous values apply strictly before the change.
export function retainHistory(before,after,from,id,source){
  const values={};
  for(const key of rateKeys)if(before[key]!==after[key])values[key]=before[key]??null;
  if(!Object.keys(values).length)return after;
  const p=before.payroll||{}, history=p.history||[];
  if(history.some(h=>h.from>from))throw Error('Brug Lønregler & Aftaler for en tidligere dato end sidste kontraktrettelse.');
  return {...after,payroll:{...p,history:[...history,{id,source,from,values}]}};
}
export function effectiveJob(job,date){
  if(!job?.payroll)return job;
  const out={...job},p=job.payroll;
  for(const h of [...(p.history||[])].reverse())if(date<h.from){
    for(const [k,v] of Object.entries(h.values))if(v===null)delete out[k];else out[k]=v;
  }
  const applied=(p.events||[]).filter(r=>active(r,date)).sort((a,b)=>a.from.localeCompare(b.from));
  for(const e of applied)for(const {field,op,value} of e.changes){
    const old=out[field]||0;
    // Zero denotes an unknown hourly wage. A raise cannot establish that wage.
    // Keep saved events intact so a documented base or earlier 'set' can unlock it.
    if(field==='hourlyRate'&&op==='add'&&value>0&&!old)continue;
    out[field]=op==='set'?value:money(op==='add'?old+value:old*(1+value/100));
  }
  out.applied=applied;
  return out;
}
export function payCalendar(job,today,hours=37){
  const p=job.payroll||{};
  return [...(p.events||[])].sort((a,b)=>a.from.localeCompare(b.from)).map(event=>{
    const days=(Date.parse(event.from)-Date.parse(today))/86400000;
    const before=effectiveJob(job,new Date(Date.parse(event.from)-86400000).toISOString().slice(0,10));
    const after=effectiveJob({...job,payroll:{...p,events:p.events.map(e=>e===event?{...e,approved:true}:e)}},event.from);
    const lines=event.changes.map(({field,op,value})=>{
      const old=before[field]??0,next=after[field]??0,diff=money(next-old);
      if(field==='hourlyRate'&&op==='add'&&value>0&&!next)
        return {field,old,next,diff:0,percent:null,missingBase:true};
      return {field,old,next,diff,percent:old?money(diff/old*100):null};
    });
    const rise=lines.find(l=>l.field==='hourlyRate')?.diff||0;
    return {event,days,lines,notify:[30,14,7,1,0].includes(days),week:money(rise*hours),fortnight:money(rise*hours*2),month:money(rise*hours*52/12),year:money(rise*hours*52)};
  });
}

const clockMinutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
const isoMinute=m=>new Date(Math.floor(m/1440)*86400000).toISOString().slice(0,10);
function clockLabel(m){
  const n=((Math.round(m)%1440)+1440)%1440;
  return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
}

// Allocate the already computed quota to real clock intervals. Preserve the ATL
// decision first, then consume any manually reclassified balance from the end.
export function classifySegments(segments,ordinary,tier2){
  const parts=[];
  let regular=ordinary;
  for(const s of segments){
    if(s.minutes<=1e-8)continue;
    const take=s.key==='regular'?Math.min(regular,s.minutes):0;
    if(take>1e-8)parts.push({...s,minutes:take,kind:'regular'});
    regular-=take;
    if(s.minutes>take+1e-8)parts.push({...s,from:s.from+take,minutes:s.minutes-take,kind:'tier1'});
  }
  for(const preferred of [true,false]){
    for(let i=parts.length-1;i>=0&&tier2>1e-8;i--){
      const s=parts[i];
      if(s.kind!=='tier1'||(s.key==='tier2')!==preferred)continue;
      const take=Math.min(s.minutes,tier2);
      if(take<s.minutes-1e-8){
        s.minutes-=take;
        parts.splice(i+1,0,{...s,from:s.from+s.minutes,minutes:take,kind:'tier2'});
      }else s.kind='tier2';
      tier2-=take;
    }
  }
  return parts;
}
function matches(rule,day,entry,rest){
  const off=entry.type==='off'||entry.type==='freeHoliday';
  if(entry.type!=='work')return off&&rule.when==='free'&&Boolean(day.official||day.local?.kind==='agreement');
  return Boolean(({all:true,saturday:day.weekday===6,sunday:day.sunday,holiday:day.official,
    weekdayHoliday:day.official&&!day.sunday,local:day.local||day.mark,rest,callout:entry.callout})[rule.when]);
}
function timedRules(list,minute){
  return list.filter(r=>{
    if(!r.start)return true;
    const a=clockMinutes(r.start),b=clockMinutes(r.end);
    return a<b?minute>=a&&minute<b:minute>=a||minute<b;
  });
}
// Return the length covered by a time window within one calendar day.
// Both the payable spans and the original interval can cross midnight.
function coverage(rule,start,end){
  if(!rule.start)return end-start;
  const a=clockMinutes(rule.start),b=clockMinutes(rule.end);
  const overlap=(lo,hi)=>Math.max(0,Math.min(end,hi)-Math.max(start,lo));
  return a<b?overlap(a,b):overlap(0,b)+overlap(a,1440);
}
function variablePremium(entry,contract,rest,reviewRules){
  const from=clockMinutes(entry.start),to=clockMinutes(entry.end)+(entry.end<entry.start?1440:0);
  const portions=[[entry.date,from,Math.min(to,1440)]];
  if(to>1440)portions.push([new Date(Date.parse(entry.date)+86400000).toISOString().slice(0,10),0,to-1440]);
  let variable=false;
  for(const rule of contract.payroll.rules){
    if(!rule.approved||rule.type==='piece')continue;
    let minutes=0;
    for(const [date,start,end] of portions){
      if(active(rule,date)&&matches(rule,classifyDay(date,contract),entry,rest))minutes+=coverage(rule,start,end);
    }
    if(minutes>0&&minutes<to-from){
      reviewRules?.add(rule);
      variable=true;
    }
  }
  return variable;
}

const byValue=(a,b)=>b.value-a.value||b.priority-a.priority||a.id.localeCompare(b.id);
function fixedAmounts(rules){
  const fixed=rules.filter(r=>r.type==='day');
  const replace=fixed.filter(r=>r.combine==='replace').sort((a,b)=>b.priority-a.priority||byValue(a,b))[0];
  const chosen=replace||fixed.filter(r=>r.combine==='highest').sort(byValue)[0];
  return fixed.filter(r=>r===chosen||r.combine==='stack'&&(!replace||r.priority>replace.priority));
}

// Decide fixed payments across all eligible spans before pricing the first
// row. Fixed amounts belong to calendar days. Minimums use normal workdays,
// except for an explicit callout which must first meet its own floor.
export function dailyAdjustments(groups,jobs,allocation){
  const result=new Map(),calendar=new Map(),rulesByJob=new Map();
  for(const job of jobs.values()){
    const rules=job.payroll?.rules?.filter(r=>r.approved&&(r.type==='day'||r.type==='minimum'));
    if(rules?.length)rulesByJob.set(job.id,rules);
  }
  if(!rulesByJob.size)return result;
  function add(entry,part){
    if(!result.has(entry.id))result.set(entry.id,[]);
    result.get(entry.id).push(part);
  }
  for(const group of groups){
    const job=jobs.get(group.entries[0].jobId),rules=rulesByJob.get(job.id);
    if(!rules)continue;
    let hours=0,dayMinimum,owner;
    for(const entry of group.entries){
      const c=allocation.get(entry.id);
      let callMinimum;
      for(const span of c.segments){
        const date=isoMinute(span.from),start=span.from%1440,day=classifyDay(date,job);
        for(const r of rules){
          if(!active(r,date)||!matches(r,day,entry,c.rest)||!coverage(r,start,start+span.minutes))continue;
          if(r.type==='day'){
            const key=job.id+'/'+date;
            if(!calendar.has(key))calendar.set(key,{date,entries:new Map()});
            const entries=calendar.get(key).entries;
            if(!entries.has(r))entries.set(r,entry);
          }else if(r.when==='callout'){
            if(!callMinimum||byValue(r,callMinimum)<0)callMinimum=r;
          }else if(!dayMinimum||byValue(r,dayMinimum)<0){
            dayMinimum=r;
            owner=entry;
          }
        }
      }
      const paid=c.actualHours+c.guaranteeHours;
      const topUp=(callMinimum?.value||0)-paid;
      if(topUp>1e-9)add(entry,{rule:callMinimum,hours:topUp});
      hours+=paid+Math.max(0,topUp);
    }
    if(dayMinimum&&dayMinimum.value-hours>1e-9)add(owner,{rule:dayMinimum,hours:dayMinimum.value-hours});
  }
  for(const {date,entries} of calendar.values()){
    for(const rule of fixedAmounts([...entries.keys()]))add(entries.get(rule),{rule,date});
  }
  return result;
}
function totalRate(job,kind){
  if(kind==='regular')return job.hourlyRate||0;
  return (kind==='tier2'?job.overtimeRate2:job.overtimeRate)||0;
}
function overtimeExtra(job,kind){
  if(kind==='regular')return 0;
  return totalRate(job,kind)-(job.overtimeRateType==='supplement'?0:job.hourlyRate||0);
}
function hourlyRule(r,job,ot){
  const h=job.hourlyRate||0,base=r.basis==='paid'?h+ot:h;
  // On an unworked holiday no base pay has already been credited.
  const free=r.when==='free';
  switch(r.type){
    case 'hour':return r.value;
    case 'total':return free?r.value:Math.max(0,r.value-h);
    case 'percent':return base*r.value/100;
    case 'factor':return free?base*r.value:Math.max(0,base*r.value-base);
    case 'tier1':case 'tier2':return Math.max(0,overtimeExtra(job,r.type));
    default:return 0;
  }
}
function selectRules(rules,job,missing,kind='regular'){
  const ot=overtimeExtra(job,kind);
  const candidates=rules.map(r=>({rule:r,rate:hourlyRule(r,job,ot)}));
  const replace=candidates.filter(c=>c.rule.combine==='replace').sort((a,b)=>b.rule.priority-a.rule.priority||b.rate-a.rate)[0];
  const stack=candidates.filter(c=>c.rule.combine==='stack'&&(!replace||c.rule.priority>replace.rule.priority));
  // "Highest" needs both sides of the comparison even if one defaults to zero.
  // A replacement discards competing rates unless its basis includes overtime.
  const required=replace?[replace,...stack]:candidates;
  const usesOvertime=!replace||required.some(({rule:r})=>r.basis==='paid'&&['percent','factor'].includes(r.type));
  if(usesOvertime&&kind!=='regular'&&!totalRate(job,kind))missing.add(kind==='tier1'?'overtimeRate':'overtimeRate2');
  for(const {rule:r} of required){
    const needsBase=r.when==='free' ? !['hour','total'].includes(r.type) :
      r.combine==='highest'||r.type==='total'||(r.basis==='base'&&['percent','factor'].includes(r.type))||
      (job.overtimeRateType!=='supplement'&&['tier1','tier2'].includes(r.type));
    if(needsBase&&!job.hourlyRate)missing.add('hourlyRate');
    if(['tier1','tier2'].includes(r.type)&&!totalRate(job,r.type))missing.add(r.type==='tier1'?'overtimeRate':'overtimeRate2');
  }
  if(replace)return {ot:0,chosen:required,replaced:true};
  const best=candidates.filter(c=>c.rule.combine==='highest').sort((a,b)=>b.rate-a.rate||b.rule.priority-a.rule.priority)[0];
  return best&&best.rate>ot?{ot:0,chosen:[...stack,best],replaced:true}:{ot,chosen:stack,replaced:false};
}
function savings(b,job){
  const basis={gross:b.grossPay,base:b.basePay+b.overtimeBasePay,ordinary:b.basePay,supplements:money(b.grossPay-b.basePay-b.overtimeBasePay)};
  const calc=(key,pct,def='gross')=>money((basis[job[key]||def]||0)*(job[pct]||0)/100);
  const choice=calc('choiceBase','choicePercent'),holidayAccrual=calc('holidayBase','holidayPercent');
  basis.grossWithAccruals=money(b.grossPay+choice+holidayAccrual);
  const pensionBaseAmount=basis[job.pensionBase]??basis.gross;
  const employeeBaseAmount=basis[job.employeeBase]??pensionBaseAmount;
  const employerBaseAmount=basis[job.employerBase]??pensionBaseAmount;
  return {choice,holidayAccrual,pensionBaseAmount,employeeBaseAmount,employerBaseAmount,sh:job.shIncluded?0:calc('shBase','shPercent'),other:calc('otherBase','otherPercent'),
    pensionEmployee:calc('employeeBase','pensionEmployee',job.pensionBase),pensionEmployer:calc('employerBase','pensionEmployer',job.pensionBase)};
}
// Unrounded buckets hold øre × minutes. Integer minutes and two-decimal
// rates therefore add exactly, irrespective of how a shift is partitioned.
// Keep finer percentage rates and legacy fractional minutes until settlement.
function ore(kr){
  const n=kr*100;
  return Math.abs(n-Math.round(n))<=Math.abs(n)*Number.EPSILON*4?Math.round(n):n;
}
const settle=units=>money(units/6000);
const newAmounts=()=>({basePay:0,ot1:0,ot2:0,base1:0,base2:0,extraPay:0});
function addTime(amounts,kind,minutes,base,pick){
  const ordinary=minutes*ore(base);
  if(kind==='regular')amounts.basePay+=ordinary;
  else{
    const k=kind==='tier1'?1:2;
    amounts['ot'+k]+=minutes*ore(base+pick.ot);
    amounts['base'+k]+=ordinary;
  }
  for(const {rate} of pick.chosen)amounts.extraPay+=minutes*ore(rate);
}
function roundedWage(b){
  const basePay=settle(b.basePay),overtimeTier1Pay=settle(b.ot1),overtimeTier2Pay=settle(b.ot2),extraPay=settle(b.extraPay);
  const overtimePay=money(overtimeTier1Pay+overtimeTier2Pay),grossPay=money(basePay+overtimePay+extraPay);
  const overtimeBasePay=money(settle(b.base1)+settle(b.base2));
  return {basePay,overtimePay,overtimeBasePay,overtimeTier1Pay,overtimeTier2Pay,
    overtimeTier1SupplementPay:money(overtimeTier1Pay-settle(b.base1)),overtimeTier2SupplementPay:money(overtimeTier2Pay-settle(b.base2)),extraPay,grossPay};
}
export function payment(entry,contract,c,normalDate,daily){
  const timeline=[], detail=[], missing=new Set(), buckets=new Map(), units=contract.payroll?.rules||[];
  // Keep the first-seen rate order and count each missing rate once per
  // interval, even if several competing rules need that same rate.
  const missingMinutes=new Map(), intervalMissing=new Set();
  function missingRate(field,minutes){
    missing.add(field);
    missingMinutes.set(field,(missingMinutes.get(field)||0)+minutes);
  }
  let sundayHolidayMinutes=0,lowRateMinutes=0;
  const bucket=date=>{
    if(!buckets.has(date))buckets.set(date,{job:effectiveJob(contract,date),...newAmounts(),special:newAmounts()});
    return buckets.get(date);
  };
  const relevant=(d,job)=>units.filter(r=>active(r,d)&&matches(r,classifyDay(d,job),entry,c.rest));
  const notes=[...c.overtimeWarnings];
  const warn=(code,minutes,text,subject)=>{
    notes.push(text);
    daily.report?.(code,minutes,subject);
  };
  const once=(rule,date,amount)=>{
    const key=JSON.stringify([contract.id,date,rule.id]);
    if(daily.seen.has(key))return;
    daily.seen.add(key);
    bucket(date).extraPay+=ore(amount)*60;
    detail.push({date,name:rule.name,amount:money(amount),source:rule.source});
  };
  const adjustments=daily.adjustments||[];
  const regularDate=bucket(normalDate),profile=regularDate.job;
  const absence=entry.type!=='work';
  if(absence){
    const benefits=relevant(normalDate,profile);
    for(const rule of benefits)daily.reviewRules?.add(rule);
    const rules=daily.workedOnDate?[]:benefits;
    if(daily.workedOnDate&&benefits.length)warn('HOLIDAY_WORK_CONFLICT',0,'Der er registreret arbejde på kalenderdagen. Betaling for en arbejdsfri helligdag er udeladt og skal kontrolleres.');
    for(const r of fixedAmounts(rules))once(r,normalDate,r.value);
    const minimum=rules.filter(r=>r.type==='minimum').sort(byValue)[0];
    if(minimum?.value)adjustments.push({rule:minimum,hours:minimum.value});
    const hourly=rules.filter(r=>r.freeHours&&!['day','minimum'].includes(r.type));
    for(const {rule:r,rate} of selectRules(hourly,profile,intervalMissing).chosen){
      once(r,normalDate,r.freeHours*rate);
    }
    for(const field of intervalMissing){
      const affected=hourly.filter(r=>field==='hourlyRate'?!['hour','total'].includes(r.type):r.type===(field==='overtimeRate'?'tier1':'tier2'));
      missingRate(field,Math.max(0,...affected.map(r=>r.freeHours))*60);
    }
  }
  if(!absence&&entry.empties>0&&units.some(r=>r.type==='piece')){
    // Counts belong to the shift. A rule must cover every date actually worked.
    const dates=[...new Set(c.segments.map(seg=>isoMinute(seg.from)))];
    const coverage=new Map();
    for(const date of dates){
      for(const rule of relevant(date,bucket(date).job)){
        if(rule.type==='piece')coverage.set(rule,(coverage.get(rule)||0)+1);
      }
    }
    for(const [rule,count] of coverage){
      daily.reviewRules?.add(rule);
      if(count!==dates.length){
        warn('PARTIAL_PIECE_RATE',0,rule.name+' gælder kun en del af vagten. Afstem styktillægget særskilt.',rule.id);
        continue;
      }
      const date=dates[0],amount=entry.empties*rule.value;
      bucket(date).extraPay+=ore(amount)*60;
      detail.push({date,name:rule.name+' · '+entry.empties+' tømninger',amount:money(amount),source:rule.source});
    }
  }
  // Inspect the full interval before any unplaced break is deducted, even if
  // that deduction removed an entire premium window from the paid spans.
  if(!absence&&units.length&&entry.breakMinutes>0&&!entry.paidBreak&&!entry.breakStart&&!entry.breaks?.length&&
     !c.review.findings.some(f=>['UNKNOWN_MIDNIGHT_BREAK','UNKNOWN_BREAK_TIME'].includes(f.issueCode))&&
     variablePremium(entry,contract,c.rest,daily.reviewRules)){
    warn('UNKNOWN_PREMIUM_BREAK',entry.breakMinutes,'Pausens placering kan ændre tillæggene. Angiv tidspunktet for den ubetalte pause.');
  }
  for(const seg of c.segments||[]){
    const date=isoMinute(seg.from),dayStart=Math.floor(seg.from/1440)*1440,b=bucket(date),job=b.job;
    const list=relevant(date,job),end=seg.from+seg.minutes;
    const cuts=[seg.from,end];
    for(const r of list)if(r.start)for(const t of [r.start,r.end]){
      const point=dayStart+clockMinutes(t);
      if(point>seg.from&&point<end)cuts.push(point);
    }
    cuts.sort((a,b)=>a-b);
    for(let i=1;i<cuts.length;i++){
      const from=cuts[i-1],to=cuts[i],minutes=to-from;
      if(minutes<1e-8)continue;
      const applicable=timedRules(list,from-dayStart);
      for(const rule of applicable)if(rule.type!=='piece')daily.reviewRules?.add(rule);
      const h=job.hourlyRate||0;
      intervalMissing.clear();
      const pick=selectRules(applicable.filter(r=>!['day','minimum','piece'].includes(r.type)),job,intervalMissing,seg.kind);
      if(!h&&(seg.kind==='regular'||job.overtimeRateType==='supplement'||pick.replaced))intervalMissing.add('hourlyRate');
      for(const field of intervalMissing)missingRate(field,minutes);
      if(seg.kind!=='regular'&&!pick.replaced&&job.overtimeRateType!=='supplement'&&totalRate(job,seg.kind)>0&&totalRate(job,seg.kind)<h)
        lowRateMinutes+=minutes;
      addTime(b,seg.kind,minutes,h,pick);
      // The Sunday/holiday subtotal excludes guarantees, absence, minimums,
      // piece and day rates. Use the same wage types and rounding as gross.
      if(isSundayOrHoliday(date)){
        sundayHolidayMinutes+=minutes;
        addTime(b.special,seg.kind,minutes,h,pick);
      }
      let extra=0;
      for(const {rule,rate} of pick.chosen){
        extra+=rate;
        detail.push({date,name:rule.name,minutes,rate,amount:settle(minutes*ore(rate)),source:rule.source});
      }
      timeline.push({date,start:clockLabel(from),end:clockLabel(to),minutes,kind:seg.kind,base:h,ot:pick.ot,extra,
        amount:settle(minutes*ore(h+pick.ot+extra)),rules:pick.chosen.map(x=>x.rule.name),profiles:job.applied?.map(x=>x.name)||[]});
    }
  }
  if(lowRateMinutes)warn('LOW_TOTAL_RATE',lowRateMinutes,'En fuld overarbejdssats er lavere end normaltimelønnen. Er beløbene tillæg, skal jobbet bruge tillæg oven i timeløn.');
  let minimumHours=0;
  for(const {rule,date,hours} of adjustments){
    if(rule.type==='day')once(rule,date,rule.value);
    else{
      minimumHours+=hours;
      detail.push({date:normalDate,name:rule.name,minutes:hours*60,amount:money(hours*(profile.hourlyRate||0)),source:rule.source});
    }
  }
  if(profile.overtimeRule!=='atlFixed'){
    const unconfirmed=timeline.filter(t=>isSundayOrHoliday(t.date)&&t.kind!=='tier2'&&
      !t.rules.length&&!detail.some(l=>l.date===t.date&&!l.minutes&&l.amount>0));
    if(unconfirmed.length)warn('MANUAL_HOLIDAY_RATE',unconfirmed.reduce((n,t)=>n+t.minutes,0),'Kontrollér søn- og helligdagsbetaling. Jobbet bruger manuel fordeling og anvender ikke automatisk sats 2.');
  }
  const guarantee=c.guaranteeHours||0,otherBase=absence?c.baseHours:guarantee;
  if(otherBase&&!profile.hourlyRate)missingRate('hourlyRate',otherBase*60);
  if(minimumHours&&!profile.hourlyRate)missingRate('hourlyRate',minimumHours*60);
  regularDate.basePay+=(otherBase+minimumHours)*60*ore(profile.hourlyRate||0);
  if(profile.shIncluded&&profile.shPercent)warn('SH_ALREADY_INCLUDED',0,'SH er allerede indeholdt i frivalg. Ingen særskilt optjening.');
  for(const [field,minutes] of missingMinutes)daily.report?.('MISSING_WAGE_RATE',minutes,field);
  const result={};
  // Preserve per-registration rounding across midnight when the effective
  // rates and savings bases are identical. Split only if terms actually change.
  const groups=[];
  for(const b of buckets.values()){
    const prior=groups.find(g=>rateKeys.every(key=>g.job[key]===b.job[key]));
    if(prior){
      for(const field of Object.keys(b.special)){
        prior[field]+=b[field];
        prior.special[field]+=b.special[field];
      }
    }else groups.push(b);
  }
  for(const b of groups){
    const row=roundedWage(b);
    const special=roundedWage(b.special);
    row.sundayHolidayPay=special.grossPay;
    row.sundayHolidaySupplementPay=money(special.grossPay-special.basePay-special.overtimeBasePay);
    Object.assign(row,savings(row,b.job));
    for(const [key,value] of Object.entries(row))result[key]=money((result[key]||0)+value);
  }
  return {...result,sundayHolidayHours:sundayHolidayMinutes/60,normalDate,classification:classifyDay(entry.date,contract),timeline,detail,minimumHours,
    baseHours:c.baseHours+minimumHours,paidHours:c.baseHours+c.overtimeHours+minimumHours,
    sickHours:entry.type==='sick'?c.nominalHours:0,sickPaidHours:entry.type==='sick'?c.baseHours:0,sickPay:entry.type==='sick'?result.basePay:0,
    normalWorkHours:!absence?c.baseHours+minimumHours:0,normalWorkPay:!absence?result.basePay:0,
    rateMissing:missing.size>0,missingRates:[...missing],overtimeWarnings:notes};
}
