// Synthetic regression suite. Copy next to domain.js in a disposable 3.5.4 tree.
import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyDay,isSundayOrHoliday} from './calendar.js';
import {emptyState,validateState,calculateAll,summarize,addDays,weekStart,monthRange,payPeriod,paydaysBetween} from './domain.js';
import {atl2027,payCalendar,effectiveJob} from './payroll.js';
import {planForecast,simulate,reconcileSlip,retroAudit} from './payroll-review.js';
import {prepareBatch,projectBatch} from './entry-batch.js';
import {parseSchedule} from './schedule-parser.js';
import {routeParity,routeYear} from './route-cycle.js';
import {bindPayroll,payrollWorkspace} from './payroll-ui.js';

const march='2027-03-01',feb='2027-02-28',eve='2026-12-31',jan='2027-01-01',sun='2027-01-03',mon='2027-01-04';
const night={start:'22:00',end:'02:00'};
const fixed=date=>({overtimeBasis:'fixedSchedule',normalDate:date,normalStart:'00:00',normalEnd:'08:00'});
const event=(changes,opts={})=>({id:'raise',name:'Test',scope:'atl',source:'Fiktiv test',status:'user',from:march,approved:true,approvedOn:'2026-12-25',changes,...opts});
const raise=event([{field:'hourlyRate',op:'add',value:4.5}]);
const rates=event(atl2027.slice(0,3).map(([field,op,value])=>({field,op,value})));
function setup(overrides={}){
  const state=emptyState(),job=state.jobs[0];
  Object.assign(job,{id:'j',scheme:'5',weekdayHours:8,fridayHours:8,hourlyRate:190.5,overtimeRate:44.54,overtimeRate2:109.40,
    overtimeRule:'atlFixed',overtimeRateType:'supplement',restDayOvertimeRule:'first3',choicePercent:16.75,holidayPercent:12.5,
    pensionEmployer:11,pensionEmployee:2,periodType:'14days',periodAnchor:mon,paydayOffset:4,...overrides});
  state.settings.defaultJobId=job.id;
  const shift=(date,opts={})=>({id:date,date,jobId:job.id,scheme:job.scheme,type:'work',start:'06:00',end:'14:00',
    overtimeBasis:'actualStart',overtimeMode:'auto',restMode:'auto',breakMinutes:0,crew:'Alene',empties:0,waste:[],extras:[],...opts});
  const rows=(...entries)=>{
    state.entries=entries;
    assert.deepEqual(validateState(state).errors,[]);
    const prior=structuredClone(state),out=calculateAll(state);
    assert.deepEqual(state,prior);
    return out;
  };
  return {state,job,shift,rows};
}
const slip=(data,job,periodStart,periodEnd,grossPay)=>reconcileSlip(data,{jobId:job.id,periodStart,periodEnd,grossPay},job);
const triplet=p=>[p.start,p.end,p.payday];
const sumMinutes=r=>r.timeline.reduce((n,t)=>n+t.minutes,0);

test('ISO • datoer, ugedage og ugeår fra 21/12 til 17/1',()=>{
  const days=['2026-12-21','2026-12-28',mon,'2027-01-11'];
  for(const [w,monday] of days.entries())for(let d=0;d<7;d++){
    const date=new Date(Date.UTC(2026,11,21+w*7+d)).toISOString().slice(0,10);
    const c=classifyDay(date);
    assert.deepEqual([weekStart(date),c.weekYear,c.week,c.weekday],[monday,w<2?2026:2027,[52,53,1,2][w],d+1]);
    assert.equal(routeYear(date),c.weekYear);
  }
  assert.equal(routeParity('even',routeYear(sun)),'even');
  assert.equal(routeParity('even',routeYear(mon)),'odd');
});
test('Datoer • nytår, skuddag og ikke-skudår',()=>{
  assert.equal(addDays(eve,1),jan);assert.equal(addDays(mon,-1),sun);
  assert.equal(addDays(feb,1),march);assert.equal(addDays('2028-02-28',1),'2028-02-29');
  assert.equal(classifyDay('2028-02-29').weekday,2);
  assert.deepEqual([eve,jan,'2027-01-02',sun,mon].map(d=>classifyDay(d).label),
    ['Nytårsaftensdag','Nytårsdag','Lørdag','Søndag','Hverdag']);
  assert.deepEqual([eve,jan,'2027-01-02',sun,mon].map(isSundayOrHoliday),[false,true,false,true,false]);
});
test('Påske og pinse • 2027 inklusive søndag, ingen Store bededag',()=>{
  for(const [date,label] of Object.entries({'03-25':'Skærtorsdag','03-26':'Langfredag','03-28':'Påskedag','03-29':'2. påskedag','04-23':'','05-06':'Kristi himmelfartsdag','05-16':'Pinsedag','05-17':'2. pinsedag'}))
    assert.equal(classifyDay('2027-'+date).official,label);
});
test('Import • uge 53 i 2027 afvises til kontrol',()=>{
  const item=(text,x,y)=>({text,x,y,width:text.length*5,height:10});
  const doc={pages:[{pageNumber:1,width:890,height:600,items:[item('Uge 53 2027',0,5),item('Vogn',0,25),item('Mandag',110,25),item('Tirsdag',220,25),item('Vogn 901',0,50),item('Test',110,50)]}]};
  const p=parseSchedule(doc);
  assert.equal(p.candidates.length,1);assert.ok(!p.candidates[0].date&&p.candidates[0].needsReview);
});
test('Perioder • alle 14 dage, før og efter anker, månedsgrænser',()=>{
  const {job}=setup();
  for(let i=0;i<14;i++){
    assert.deepEqual(triplet(payPeriod(job,addDays('2026-12-21',i))),['2026-12-21',sun,'2027-01-07']);
    assert.deepEqual(triplet(payPeriod(job,addDays(mon,i))),[mon,'2027-01-17','2027-01-21']);
  }
  assert.deepEqual(monthRange(jan),{start:jan,end:'2027-01-31'});
  assert.deepEqual(triplet(payPeriod({...job,periodType:'month'},feb)),['2027-02-01',feb,feb]);
});
test('Udbetaling • flytning over årsskiftet ændrer hverken anker eller næste periode',()=>{
  const {job,state}=setup({paydayOffset:0,payroll:{paydays:[{start:'2026-12-21',from:sun,to:eve}]}});
  assert.deepEqual(validateState(state).errors,[]);
  assert.deepEqual(paydaysBetween(job,eve,mon).map(triplet),[['2026-12-21',sun,eve]]);
  assert.deepEqual(paydaysBetween(job,jan,sun),[]);
  assert.deepEqual(triplet(payPeriod(job,mon)),[mon,'2027-01-17','2027-01-17']);
});
test('Udbetaling • 60 dages forskydning og seks dages manuel flytning på grænsen',()=>{
  const {job}=setup({periodAnchor:'2026-10-19',paydayOffset:60,payroll:{paydays:[{start:'2026-10-19',from:eve,to:'2027-01-06'}]}});
  assert.deepEqual(paydaysBetween(job,'2027-01-06','2027-01-06').map(triplet),[['2026-10-19','2026-11-01','2027-01-06']]);
});
for(const scheme of ['3','4','5'])test('ATL • 31/12 kl. 22 til 1/1 kl. 02, ordning '+scheme,()=>{
  const {rows,shift}=setup({scheme});
  const [r]=rows(shift(eve,night));
  assert.deepEqual([r.dayIndex,r.guaranteeHours,r.overtimeTier2Hours,r.sundayHolidayHours,r.sundayHolidayPay,r.grossPay],[null,0,4,2,599.8,1199.6]);
  assert.deepEqual(r.timeline.map(t=>[t.date,t.minutes]),[[eve,120],[jan,120]]);
  assert.equal(r.overtimeWarnings.length,0);
});
test('Midnat • en vagt der slutter præcis 00.00 skaber ingen minutter næste dag',()=>{
  const {rows,shift}=setup();
  const [r]=rows(shift(eve,{start:'23:59',end:'00:00'}));
  assert.deepEqual([sumMinutes(r),r.sundayHolidayHours,r.grossPay],[1,0,5]);
});
test('Pause • hen over midnat, betalt og ubetalt, afstemmes på startdato',()=>{
  const {rows,shift,job}=setup();
  const e=shift(eve,{...night,breakMinutes:30,breakStart:'23:45'});
  const [r]=rows(e);
  assert.deepEqual([sumMinutes(r),r.sundayHolidayHours,r.sundayHolidayPay,r.grossPay],[210,1.75,524.83,1049.65]);
  assert.equal(slip([r],job,eve,eve,1049.65).delta,0);assert.equal(slip([r],job,jan,jan,0).delta,0);
  assert.equal(rows({...e,paidBreak:true})[0].grossPay,1199.6);
});
test('Uge 53 → 1 • søndagsstart, mandagsnorm, én garanti og én rapportperiode',()=>{
  const {job,rows,shift}=setup({scheme:'4'});
  const data=rows(shift(sun,{...night,...fixed(mon)}),shift(mon,{start:'03:00',end:'06:00',...fixed(mon)}));
  const sum=summarize(data);
  assert.deepEqual(data.map(r=>[r.normalDate,r.dayIndex]),[[mon,1],[mon,1]]);
  assert.deepEqual([sum.workDays,sum.guaranteeHours,sum.paidHours,sum.sundayHolidayHours,sum.grossPay],[1,4.25,11.25,2,2361.93]);
  assert.equal(slip(data,job,'2026-12-21',sun,980.8).delta,0);
  assert.equal(slip(data,job,mon,'2027-01-17',1381.13).delta,0);
});
test('Uge 53 • 31/12 og 1/1 på høj sats bruger ingen normaldag',()=>{
  const {rows,shift}=setup({scheme:'4'});
  const data=rows(...['2026-12-28','2026-12-29','2026-12-30',eve,jan,'2027-01-02',sun,mon].map(d=>shift(d)));
  assert.deepEqual(data.map(r=>r.dayIndex),[1,2,3,null,null,4,null,1]);
  assert.equal(data[5].paidHours,9.25);assert.equal(data[6].paidHours,8);
});
test('Nytårsdag • prognose, forhåndsvisning, simulator og bogført testvagt',()=>{
  const {state,job,shift,rows}=setup();
  const e=shift(jan);
  state.plans=[{id:'p',title:'Test',kind:'work',date:jan,jobId:job.id,scheme:'5',start:e.start,end:e.end}];
  const a=planForecast(state,job,jan,jan)[0].estimate;
  const b=prepareBatch(state,e);projectBatch(state,b);
  for(const r of [a,b.rows[0].result,simulate(job,{from:jan,shift:{start:e.start,end:e.end}}).rows[0],rows(e)[0]])
    assert.deepEqual([r.grossPay,r.sundayHolidayPay,r.overtimeTier2Hours],[2399.2,2399.2,8]);
});

test('ATL • skabelon, godkendelse og fortsat sats i 2028',()=>{
  assert.deepEqual(atl2027.map(a=>a.slice(0,3)),[['hourlyRate','add',4.5],['overtimeRate','set',45.88],['overtimeRate2','set',112.68],['choicePercent','set',11]]);
  const {job}=setup({payroll:{events:[{...rates,approved:false}]}});
  const profile=d=>{const p=effectiveJob(job,d);return [p.hourlyRate,p.overtimeRate,p.overtimeRate2,p.choicePercent,p.pensionEmployer,p.pensionEmployee,p.holidayPercent]};
  const old=[190.5,44.54,109.4,16.75,11,2,12.5],next=[195,45.88,112.68,16.75,11,2,12.5];
  assert.deepEqual(profile(march),old);
  job.payroll.events=[rates];
  for(const d of [jan,feb])assert.deepEqual(profile(d),old);
  for(const d of [march,'2028-03-01'])assert.deepEqual(profile(d),next);
});
test('Regulering • 37 faktiske timer og prognose for 52 uger',()=>{
  const {job,rows,shift}=setup({payroll:{events:[rates]}});
  const week=d=>summarize(rows(...[0,1,2,3,4].map(i=>shift(addDays(d,i),{end:i===4?'11:00':'14:00'}))));
  const a=week('2027-02-22'),b=week(march);
  assert.deepEqual([a.actualHours,b.actualHours,a.grossPay,b.grossPay],[37,37,7048.5,7215]);
  const [p]=payCalendar(job,feb,37);
  assert.deepEqual([p.days,p.notify,p.week,p.fortnight,p.month,p.year],[1,true,166.5,333,721.5,8658]);
});
test('Dateret overtid • 8 normale timer, 3 på sats 1 og 1 på sats 2',()=>{
  const {rows,shift}=setup({payroll:{events:[rates]}});
  const data=rows(...['2027-02-26',march].map(d=>shift(d,{end:'18:00'})));
  assert.deepEqual(data.map(r=>[r.baseHours,r.overtimeTier1Hours,r.overtimeTier2Hours,r.grossPay]),[[8,3,1,2529.02],[8,3,1,2590.32]]);
});
test('Martsnat • gammel søndag, ny mandag, frivalg og pension pr. del',()=>{
  const {job,rows,shift}=setup({payroll:{events:[rates]}});
  const [r]=rows(shift(feb,{start:'23:00',end:'02:00',...fixed(march)}));
  assert.deepEqual(r.timeline.map(t=>[t.date,t.base,t.ot,t.amount]),[[feb,190.5,109.4,299.9],[march,195,0,390]]);
  assert.deepEqual([r.normalDate,r.grossPay,r.choice,r.pensionEmployer,r.sundayHolidayPay],[march,689.90,115.56,75.89,299.9]);
  assert.equal(slip([r],job,feb,feb,689.9).delta,0);assert.equal(slip([r],job,march,march,0).delta,0);
});
test('Martsnat • 4-dagesgaranti til mandagens nye sats',()=>{
  const {rows,shift}=setup({scheme:'4',payroll:{events:[rates]}});
  const [r]=rows(shift(feb,{start:'23:00',end:'02:00',...fixed(march)}));
  assert.deepEqual([r.guaranteeHours,r.basePay,r.grossPay],[7.25,1803.75,2103.65]);
});
test('Efterbetaling • også februarstart, ingen bogføring eller ændring af data',()=>{
  const {state,job,rows,shift}=setup({payroll:{events:[{...raise,approvedOn:'2027-03-03',retro:true}]}});
  rows(shift(feb,{start:'23:00',end:'02:00',...fixed(march)}),shift('2027-03-02'),shift('2027-03-03'));
  const prior=structuredClone(state),audit=retroAudit(state,job,'events','raise');
  assert.deepEqual(audit.lines.map(l=>[l.date,l.difference.grossPay]),[[feb,9],['2027-03-02',36]]);
  assert.equal(audit.grossDifference,45);assert.deepEqual(state,prior);
});
test('Tidsvinduer • særskilt aftale, slutdato inklusive, nyt nattillæg efter midnat',()=>{
  const rule=(id,start,end,value,from,to='')=>({id,name:id,source:'Test',scope:'local',status:'user',approved:true,approvedOn:'2026-12-25',
    when:'all',type:'hour',combine:'stack',basis:'base',priority:10,start,end,value,from,to});
  const rules=[rule('a','18:00','23:00',46.93,jan,feb),rule('b','23:00','06:00',52.65,jan,feb),
    rule('c','18:00','23:00',48.57,march),rule('d','23:00','06:00',54.49,march)];
  const {rows,shift}=setup({payroll:{rules,events:[rates]}});
  const [r,m]=rows(shift(feb,{start:'21:00',end:'02:00',...fixed(march)}),shift('2027-03-02',{start:'18:00',end:'23:00'}));
  assert.equal(r.extraPay,255.49);assert.equal(m.extraPay,242.85);
});
test('Opsparing • kun eksplicit ændring, 10 → 11 eller 16,75 + 1 procentpoint',()=>{
  for(const [choicePercent,op,value,expected] of [[10,'set',11,11],[16.75,'add',1,17.75]]){
    const {job,rows,shift}=setup({choicePercent,payroll:{events:[event([{field:'choicePercent',op,value}])]}});
    assert.equal(effectiveJob(job,feb).choicePercent,choicePercent);
    assert.equal(effectiveJob(job,march).choicePercent,expected);
    assert.equal(rows(shift(march))[0].choice,choicePercent===10?167.64:270.51);
  }
});
test('Sikkerhed • samme stigning to gange afvises, separat job uberørt',()=>{
  const {job,state}=setup({payroll:{events:[rates,{...raise,id:'duplicate'}]}});
  assert.equal(validateState(state).ok,false);
  job.payroll.events=[rates];
  const second={...job,id:'other',name:'Andet job',payroll:{}};
  state.jobs.push(second);assert.deepEqual(validateState(state).errors,[]);
  assert.equal(effectiveJob(second,march).hourlyRate,190.5);
});
test('Kontrol • ingen falsk pauseadvarsel ved betalt, placeret eller ensartet pause',()=>{
  const {rows,shift}=setup();
  for(const e of [shift(eve,{...night,breakMinutes:30,paidBreak:true}),shift(eve,{...night,breakMinutes:30,breakStart:'22:30'}),
    shift(mon,{breakMinutes:30}),shift(mon,{...night,breakMinutes:30})])
    assert.doesNotMatch(rows(e)[0].overtimeWarnings.join(' '),/Pausens placering/);
});
test('Kontrol • absolut sats kan etablere grundløn, derefter er stigning gyldig',()=>{
  const base=event([{field:'hourlyRate',op:'set',value:190.5}],{id:'base',from:jan});
  const {rows,shift}=setup({hourlyRate:0,payroll:{events:[raise,base]}});
  const [r]=rows(shift(march));
  assert.deepEqual([r.grossPay,r.rateMissing],[1560,false]);
});

// These checks deliberately express the desired safeguards and fail on unmodified 3.5.4.
test('F1 • +4,50 uden kendt grundløn må ikke blive hele timesatsen',()=>{
  const {rows,shift,job}=setup({hourlyRate:0,payroll:{events:[raise]}});
  const [r]=rows(shift(march));
  assert.deepEqual([r.grossPay,r.rateMissing,r.missingRates],[0,true,['hourlyRate']]);
  assert.equal(simulate(job,{from:march}).value,null);
  assert.equal(slip([r],job,march,march,0).incomplete,true);
});
test('F1 • lønkalender viser manglende grundløn og undlader fremskrivning',()=>{
  const {job,state}=setup({hourlyRate:0,payroll:{events:[{...raise,approved:false}]}});
  const ctx={state,job,view:'loen',periodMode:'month',range:monthRange(march),escape:String,render(){}};
  const previous=globalThis.document,b={dataset:{pay:'tab:calendar'}};
  try{
    globalThis.document={querySelectorAll:()=>[b],querySelector:()=>null};
    bindPayroll(ctx);b.onclick();
    const html=payrollWorkspace(ctx);
    assert.match(html.match(/id="pay-events">([\s\S]*?)<\/section>/)?.[1]||'',/grundløn mangler/i);
    assert.equal(payCalendar(job,feb)[0].week,0);
  }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});
test('F2 • ukendt pause mellem nytårsaften og helligdag kræver kontrol',()=>{
  const {rows,shift,job}=setup();
  const e=shift(eve,{...night,breakMinutes:30});
  const [r]=rows(e);
  assert.equal(r.grossPay,1049.65);
  assert.deepEqual(['22:30','01:00'].map(breakStart=>rows({...e,breakStart})[0].sundayHolidayPay),[599.8,449.85]);
  assert.match(r.overtimeWarnings.join(' '),/Pausens placering/);
  assert.equal(slip([r],job,eve,eve,1049.65).incomplete,true);
});
test('F2 • uplaceret pause og satsskift i samme lønart kræver kontrol',()=>{
  const {rows,shift}=setup({overtimeRule:'manual',payroll:{events:[raise]}});
  const e=shift(feb,{...night,breakMinutes:30});
  assert.deepEqual(['22:30','01:00'].map(breakStart=>rows({...e,breakStart})[0].grossPay),[831.64,829.39]);
  assert.match(rows(e)[0].overtimeWarnings.join(' '),/Pausens placering/);
});
test('F3 • kalenderen afviser ugyldige og ikke-kanoniske datoer uden falsk søndag',()=>{
  for(const x of ['2027-02-29','2026-11-31','2027-01-03T00:00:00Z','2027-1-3','2027-01','',null]){
    assert.equal(classifyDay(x).kind,'unknown',String(x));assert.equal(isSundayOrHoliday(x),false);
  }
});
