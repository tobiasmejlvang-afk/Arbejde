import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultJob,emptyState,validateState,calculateAll,summarize,addDays} from './domain.js';
import {classifyDay} from './calendar.js';
import {effectiveJob,payCalendar,retainHistory,validatePayroll} from './payroll.js';
import {retroAudit,reconcileHistory,simulate,planForecast,readSlip,reconcileSlip,advice,savingsLedger,selfTest} from './payroll-review.js';

const job=defaultJob({id:'j',name:'Fiktiv',scheme:'5',weekdayHours:8,fridayHours:8,hourlyRate:100,
  overtimeRule:'atlFixed',restDayOvertimeRule:'tier2',overtimeRateType:'supplement',overtimeRate:25,overtimeRate2:50});
const terms={id:'a',name:'Test',scope:'personal',source:'Fiktivt bilag',status:'user',from:'2027-03-01',approved:true,approvedOn:'2026-01-01'};
const change=(field,value,op='set',extra={})=>({...terms,id:field,changes:[{field,value,op}],...extra});
const rule=(when,type,value,extra={})=>({...terms,from:'2026-01-01',id:when+type,when,type,value,combine:'stack',basis:'base',priority:10,...extra});
const work=(date='2026-12-21',extra={})=>({date,type:'work',id:date,jobId:'j',overtimeBasis:'actualStart',start:'06:00',end:'14:00',scheme:'5',crew:'Alene',empties:0,breakMinutes:0,extras:[],waste:[],...extra});
const state=(entries,payroll={},contract=job)=>({...emptyState(),jobs:[{...contract,payroll}],entries,settings:{name:'',defaultJobId:'j'}});
function rows(entries,payroll={},contract=job){
  const s=state(entries,payroll,contract);
  assert.deepEqual(validateState(s).errors,[]);
  return calculateAll(s);
}
for(const [date,expected] of [['2027-02-26',800],['2027-03-01',880],['2027-03-02',880],['2026-02-26',800]]){
  test('Dateret sats på '+date,()=>assert.equal(rows([work(date)],{events:[change('hourlyRate',10,'add')]})[0].grossPay,expected));
}
test('Day before the change, Sunday and Monday after midnight use different base rates',()=>{
  const events=[change('hourlyRate',110),change('overtimeRate2',60)];
  const r=rows([work('2027-02-28',{start:'23:00',end:'02:00',normalDate:'2027-03-01',normalStart:'00:00',normalEnd:'08:00',overtimeBasis:'fixedSchedule'})],{events})[0];
  assert.deepEqual([r.grossPay,r.dayIndex,r.timeline.map(t=>t.amount)],[370,1,[150,220]]);
});
test('Three days across a raise, pension and both accruals split within a period',()=>{
  const events=[change('hourlyRate',10,'percent'),change('pensionEmployer',10),change('holidayPercent',12.5),change('choicePercent',15),change('pensionEmployee',2)];
  const sum=summarize(rows([work('2027-02-26'),work('2027-03-01'),work('2027-03-02')],{events}));
  assert.deepEqual([sum.grossPay,sum.holidayAccrual,sum.choice,sum.pensionEmployer,sum.pensionEmployee],[2560,220,264,176,35.2]);
});
test('Overtime rates 1 and 2 change on the approved day',()=>{
  const events=[change('overtimeRate',35),change('overtimeRate2',70)];
  assert.deepEqual(rows(['2027-02-26','2027-03-01'].map(d=>work(d,{end:'18:00'})),{events}).map(r=>r.grossPay),[1325,1375]);
});
test('Retroactive change needs approval and an explicit retroactive decision',()=>{
  const event=change('hourlyRate',120,'set',{approvedOn:'2027-04-01'});
  assert.equal(validateState(state([],{events:[event]})).ok,false);
  assert.equal(rows([work('2027-03-01')],{events:[{...event,approved:false}]})[0].grossPay,800);
  assert.equal(rows([work('2027-03-01')],{events:[{...event,retro:true}]})[0].grossPay,960);
});
test('Different IDs cannot duplicate a raise for the same field and day',()=>{
  assert.equal(validateState(state([],{events:[change('hourlyRate',5,'add'),change('hourlyRate',5,'add',{id:'other'})]})).ok,false);
});
test('An expired personal adjustment ends on its inclusive last date',()=>{
  const events=[change('hourlyRate',125,'set',{to:'2027-03-02'})];
  assert.deepEqual(rows(['2027-03-02','2027-03-03'].map(d=>work(d)),{events}).map(r=>r.grossPay),[1000,800]);
});
test('Contract edit cannot move an old fixed shift into the previous week',()=>{
  const next=retainHistory(job,{...job,hourlyRate:190,overtimeRule:'manual'},'2027-01-01','h','Fiktivt');
  const e=work('2026-12-20',{scheme:'4',start:'23:00',end:'12:00',overtimeBasis:'fixedSchedule',normalDate:'2026-12-21',normalStart:'06:00',normalEnd:'15:15'});
  const [r]=rows([e],next.payroll,next);
  assert.deepEqual([r.normalDate,r.dayIndex,r.grossPay,r.overtimeTier2Hours],['2026-12-21',1,1825,1]);
  assert.equal(effectiveJob(next,'2027-01-01').hourlyRate,190);
});
for(const n of [31,30,14,7,1,0,-1])test('Notice '+n+' days before change',()=>{
  const data=payCalendar({...job,payroll:{events:[change('hourlyRate',4,'add')]}},addDays('2027-03-01',-n),36)[0];
  assert.equal(data.notify,[30,14,7,1,0].includes(n));
  assert.deepEqual([data.week,data.fortnight,data.month,data.year],[144,288,624,7488]);
});
for(const [date,expected] of Object.entries({'2027-01-01':'Nytårsdag','2027-03-25':'Skærtorsdag','2027-03-26':'Langfredag','2027-03-28':'Påskedag',
  '2027-03-29':'2. påskedag','2027-05-06':'Kristi himmelfartsdag','2027-05-16':'Pinsedag','2027-05-17':'2. pinsedag',
  '2027-12-25':'1. juledag','2027-12-26':'2. juledag','2023-05-05':'Store bededag','2024-04-26':'','2028-02-29':''})){
  test('Official Danish holiday '+date,()=>assert.equal(classifyDay(date).official,expected));
}
test('ISO week-year and marked days',()=>{
  assert.deepEqual(['2026-12-27','2026-12-31','2027-01-01','2027-01-04'].map(d=>[classifyDay(d).week,classifyDay(d).weekYear]),[[52,2026],[53,2026],[53,2026],[1,2027]]);
  assert.deepEqual(['05-01','06-05','12-24','12-31'].map(k=>classifyDay('2026-'+k).kind),Array(4).fill('mark'));
});
test('Sunday replacement, stacks and highest avoid doubling base',()=>{
  const e=work('2026-12-20');
  for(const [type,value,combine,gross] of [['hour',65,'replace',1320],['percent',70,'highest',1360],['hour',10,'highest',1200],
    ['hour',10,'stack',1280],['total',180,'replace',1440],['factor',1.8,'replace',1440],['tier1',0,'replace',1000],['tier2',0,'replace',1200]]){
    assert.equal(rows([e],{rules:[rule('sunday',type,value,{combine})]})[0].grossPay,gross);
  }
});
test('Holiday rule replaces only matching hours on an overnight shift',()=>{
  const [r]=rows([work('2026-12-23',{start:'23:00',end:'08:00'})],{rules:[rule('local','hour',20,{start:'06:00',end:'08:00',combine:'replace'})]});
  assert.equal(r.grossPay,940);
  assert.equal(r.extraPay,40);
});
test('New Year holiday premium only applies after midnight',()=>{
  const [r]=rows([work('2026-12-31',{start:'22:00',end:'03:00'})],{rules:[rule('holiday','hour',30)]});
  assert.equal(r.extraPay,90);
});
test('One daily amount and a shared minimum across split shifts',()=>{
  const dates=[work(undefined,{end:'07:00'}),work(undefined,{id:'b',start:'08:00',end:'09:00'})];
  const sum=summarize(rows(dates,{rules:[rule('all','day',50),rule('all','minimum',4)]}));
  assert.deepEqual([sum.grossPay,sum.paidHours,sum.actualHours],[450,4,2]);
});
test('Separate callout minimum is only triggered by a confirmed callout',()=>{
  const e=work(undefined,{end:'07:00'});
  const rules=[rule('callout','minimum',4)];
  assert.equal(rows([e],{rules})[0].grossPay,100);
  assert.equal(rows([{...e,callout:true}],{rules})[0].grossPay,400);
});
test('Unworked holiday receives only explicit benefits, no work or ordinary day',()=>{
  const e={id:'off',type:'off',jobId:'j',date:'2026-12-25'};
  assert.equal(rows([e])[0].grossPay,0);
  const r=rows([e],{rules:[rule('free','minimum',7.5)]})[0];
  assert.deepEqual([r.grossPay,r.actualHours,r.dayIndex],[750,0,null]);
  assert.equal(rows([e],{rules:[rule('free','hour',20,{freeHours:7})]})[0].grossPay,140);
  assert.equal(validateState(state([],{rules:[rule('free','hour',20)]})).ok,false);
});
test('Identical stack rules with overlapping periods are rejected',()=>{
  const a=rule('all','hour',5);
  assert.equal(validateState(state([],{rules:[a,{...a,id:'b',from:'2026-02-01'}]})).ok,false);
});
test('Spring skips 02 and fall repeats it without paying a 03–04 supplement twice',()=>{
  const rules=[rule('sunday','hour',30,{start:'03:00',end:'04:00'})];
  for(const [date,delta,duration] of [['2027-03-28',-60,2],['2027-10-31',60,4]]){
    const r=rows([work(date,{start:'01:00',end:'04:00',dstMinutes:delta})],{rules})[0];
    assert.deepEqual([r.actualHours,r.extraPay,r.grossPay],[duration,30,duration*150+30]);
  }
});
test('Savings bases and SH suppression protect independently chosen terms',()=>{
  const events=[change('choicePercent',10),change('choiceBase','base'),change('shPercent',5),change('shIncluded',true),change('pensionEmployer',10),change('employerBase','grossWithAccruals')];
  const [r]=rows([work('2027-03-01',{end:'15:00'})],{events});
  assert.deepEqual([r.grossPay,r.choice,r.sh,r.pensionEmployer],[925,90,0,101.5]);
});
test('SH accrual, payout and correction are separate from wage',()=>{
  const ledger=[{id:'one',source:'Test',name:'SH',date:'2027-03-01',approved:true,kind:'payout',amount:20,account:'sh'},
    {id:'two',source:'Test',name:'SH',date:'2027-03-01',approved:true,kind:'correction',amount:-5,account:'sh'}];
  const calc=rows([work('2027-03-01')],{ledger,events:[change('shPercent',5)]});
  assert.equal(savingsLedger(calc,calc[0].job,'2027-03-01').find(s=>s.field==='sh').balance,15);
  assert.equal(calc[0].grossPay,800);
});
test('Interactive simulations do not edit the contract or store actual records',()=>{
  const frozen=structuredClone(job);
  const result=simulate(job,{from:'2026-12-21',to:'2026-12-22',rates:{hourlyRate:125}});
  assert.equal(result.sum.grossPay,2000);assert.deepEqual(job,frozen);
  assert.throws(()=>simulate(job,{from:'2026-02-29'}));
});
test('Individual working arrangements share one weekly threshold',()=>{
  const events=[change('weekDays',2),change('dayHours',6),change('guaranteed',true)];
  const calc=rows([1,2,3].map(d=>work('2027-03-0'+d,{end:'10:00'})),{events});
  assert.deepEqual(calc.map(r=>[r.guaranteeHours,r.overtimeHours]),[[2,0],[2,0],[0,4]]);
});
test('Unassigned collection days and tentative plans do not become paid work',()=>{
  const s=state([]),plan={id:'p',title:'Flyttet afhentning',jobId:'j',date:'2026-12-19',kind:'unassigned',originalCollectionDate:'2026-12-21'};
  s.plans.push(plan);
  assert.equal(validateState(s).ok,true);
  assert.deepEqual(planForecast(s,job,'2026-12-19','2026-12-23'),[]);
  s.plans.push({id:'q',jobId:'j',title:'Test',date:'2026-12-21',start:'06:00',end:'14:00',kind:'work'});
  const plans=planForecast(s,job,'2026-12-19','2026-12-23');
  assert.equal(plans[0].estimate.grossPay,800);
  assert.equal(advice([],job,plans,[],'2026-12-22').length,1);
  assert.deepEqual(calculateAll(s),[]);
});
test('Payslip text is conservative and preserves zero',()=>{
  const r=readSlip('Ukendt 10,00\nBrutto 1.234,56\nNormaltimer 0,00\nNettoløn 900,00\nFerieberettiget løn 750,50');
  assert.deepEqual(r.fields,{grossPay:1234.56,baseHours:0,netPay:900});
  assert.equal(r.unknown.length,2);
  assert.equal(readSlip('Brutto 100\nBrutto 200').fields.grossPay,undefined);
});
test('Lønkontrol compares paid hours, gross and correction, never net',()=>{
  const calc=rows([{id:'s',date:'2026-12-21',jobId:'j',type:'sick'}],{}, {...job,sickPayPercent:50});
  const audit=reconcileSlip(calc,{jobId:'j',periodStart:'2026-12-20',periodEnd:'2026-12-21',sickHours:4,grossPay:430,netPay:99},{payroll:{ledger:[{account:'grossPay',date:'2026-12-21',approved:true,amount:20}]}});
  assert.deepEqual([audit.delta,audit.netPay,audit.lines.find(l=>l.field==='sickHours').delta],[10,99,0]);
});
test('Corrupt rule data is rejected before resolving registered shifts',()=>{
  for(const p of [{events:[null]},{rules:[{}]},{days:[null]},{events:[change('hourlyRate',-1)]},{automation:'ignore'},{history:[{id:'x',values:{},from:'bad'}]}]){
    assert.equal(validateState(state([work()],p)).ok,false);
  }
});
test('Quality Lab uses independent fixed examples',()=>assert.deepEqual(selfTest().map(t=>t.actual),[1200,812.5,1200]));

test('Retroactive audit uses before and after rows without changing state',()=>{
  const s=state([work('2027-03-02'),work('2027-04-02')],{events:[change('hourlyRate',5,'add',{retro:true,approvedOn:'2027-04-01'})]});
  const prior=structuredClone(s);
  const a=retroAudit(s,s.jobs[0],'events','hourlyRate');
  assert.deepEqual([a.lines.length,a.grossDifference,a.before.grossPay,a.after.grossPay],[1,40,800,840]);
  assert.deepEqual(s,prior);
});
test('Two payslips covering the same days require manual reconciliation',()=>{
  const a={jobId:'j',periodStart:'2026-12-21',periodEnd:'2026-12-25',grossPay:500};
  const results=reconcileHistory(rows([work()]),[a,{...a,grossPay:300}],job);
  assert.deepEqual(results.map(r=>r.delta),[null,null]);
});
test('Repeated PDF fields preserve all candidate lines for approval',()=>{
  const r=readSlip('Brutto 100\nBrutto 200');
  assert.deepEqual(r.unknown,['Brutto 100','Brutto 200']);
});
test('A dated local piece premium uses only entered counts',()=>{
  const r=rows([work(undefined,{empties:12})],{rules:[rule('all','piece',2.50)]})[0];
  assert.deepEqual([r.actualHours,r.extraPay,r.grossPay],[8,30,830]);
});
test('Calendar markers do not invent an employee even with a damaged import',()=>{
  const s=state([]);s.plans.push({id:'i',jobId:'j',title:'Test',date:'2027-01-03',originalCollectionDate:'2027-01-01',kind:'unassigned',start:'06:00',end:'13:00'});
  assert.equal(validateState(s).ok,false);
});
test('Calendar agreement date and marker stay distinct',()=>{
  const day={id:'d',date:'2026-12-21',kind:'agreement',source:'Fiktiv',name:'Aftale',approved:true};
  assert.equal(rows([work()],{days:[day]})[0].grossPay,1200);
  assert.equal(rows([work()],{days:[{...day,kind:'mark'}]})[0].grossPay,800);
});
test('Unknown overtime preferences are inert until explicitly approved',()=>{
  const r=rows([work('2026-12-20')],{rules:[rule('sunday','hour',200,{approved:false,status:'unknown'})]})[0];
  assert.equal(r.grossPay,1200);
});
test('A split normal shift spanning calendar days uses the same normal date as a rest plan',()=>{
  const entry=work('2026-12-20',{start:'23:00',end:'12:00',normalDate:'2026-12-21',normalStart:'06:00',normalEnd:'15:15',overtimeBasis:'fixedSchedule',scheme:'4'});
  const s=state([{id:'off',date:'2026-12-20',jobId:'j',type:'off'},entry]);
  s.plans.push({id:'sun',date:'2026-12-20',title:'Ugefri',jobId:'j',kind:'off',restDay:true});
  assert.deepEqual(validateState(s).errors,[]);
  assert.equal(calculateAll(s).find(r=>r.entry.id===entry.id).dayIndex,1);
});
test('Forecast does not attach an ambiguous registration to two work plans',()=>{
  const s=state([work()]);
  s.plans=['a','b'].map(id=>({id,jobId:'j',title:id,date:'2026-12-21',start:'06:00',end:'14:00',kind:'work'}));
  const result=planForecast(s,job,'2026-12-21','2026-12-21');
  assert.deepEqual(result.map(p=>[p.actual.length,Boolean(p.problem)]),[[0,true],[0,true]]);
});

test('A Friday forecast inside a filtered period still sees the four preceding plans',()=>{
  const s=state([]);
  for(const date of ['2026-12-14','2026-12-15','2026-12-16','2026-12-17','2026-12-18']){
    s.plans.push({id:'day-'+date,jobId:'j',kind:'work',date,scheme:'4',title:'Vagt',start:'06:00',end:'10:00'});
  }
  const forecast=planForecast(s,job,'2026-12-18','2026-12-18');
  assert.equal(forecast.length,1);
  assert.deepEqual([forecast[0].estimate.dayIndex,forecast[0].estimate.guaranteeHours,forecast[0].estimate.overtimeHours],[5,0,4]);
  assert.deepEqual(s.entries,[]);
});
test('Forecast and simulator observe both Danish clock changes without changing actual entries',()=>{
  for(const [date,h] of [['2027-03-28',2],['2027-10-31',4]]){
    const shift={start:'01:00',end:'04:00'};
    const s=state([]);
    s.plans.push({id:'clock',jobId:'j',kind:'work',date,title:'Vagt',...shift});
    const [item]=planForecast(s,job,date,date);
    assert.deepEqual([item.plannedMinutes,item.estimate.grossPay,simulate(job,{from:date,shift}).sum.grossPay],[h*60,h*150,h*150]);
    assert.deepEqual(s.entries,[]);
  }
  assert.throws(()=>simulate(job,{from:'2027-10-31',shift:{start:'02:30',end:'05:00'}}),/urskift/i);
});
test('Employee and employer can use two independent pension bases in the explanation',()=>{
  const events=[change('employeeBase','ordinary'),change('employerBase','gross'),change('pensionEmployee',2),change('pensionEmployer',10)];
  const [r]=rows([work('2027-03-01',{end:'15:00'})],{events});
  assert.deepEqual([r.employeeBaseAmount,r.employerBaseAmount,r.pensionEmployee,r.pensionEmployer],[800,925,16,92.5]);
});
test('Assistant flags overlapping work across jobs and ignores adjacent shifts',()=>{
  const s=state([work(undefined,{id:'a'}),work(undefined,{jobId:'j2',id:'b',start:'13:00',end:'15:00'})]);
  s.jobs.push({...job,id:'j2'});
  const conflicts=()=>advice(calculateAll(s),job,[],[]).filter(i=>/overlapper/i.test(i.title));
  assert.equal(conflicts().length,1);
  s.entries[1].start='14:00';
  assert.equal(conflicts().length,0);
});
