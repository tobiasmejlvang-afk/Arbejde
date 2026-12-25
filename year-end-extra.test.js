// Fictitious fixtures for the 3.5.4 corrections. No user storage.
import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,calculateAll,validateState} from './domain.js';
import {effectiveJob,payCalendar} from './payroll.js';
import {classifyDay,isSundayOrHoliday} from './calendar.js';
import {simulate,reconcileSlip} from './payroll-review.js';

const march='2027-03-01',feb='2027-02-28';
const change=(id,from,op,value,opts={})=>({id,from,name:id,source:'Test',scope:'personal',status:'user',
  approved:true,approvedOn:'2026-12-01',changes:[{field:'hourlyRate',op,value}],...opts});
const raise=change('raise',march,'add',4.5);
function sample(payroll={},hourlyRate=0){
  const state=emptyState(),job=state.jobs[0];
  Object.assign(job,{hourlyRate,payroll,scheme:'5',weekdayHours:8,fridayHours:8,overtimeRule:'atlFixed',
    overtimeRateType:'supplement',overtimeRate:44.54,overtimeRate2:109.40,choicePercent:16.75,
    holidayPercent:12.5,pensionEmployee:2,pensionEmployer:11});
  const run=(opts={})=>{
    state.entries=[{id:'one',jobId:job.id,type:'work',date:march,start:'06:00',end:'14:00',scheme:'5',
      overtimeBasis:'actualStart',breakMinutes:0,crew:'Alene',empties:0,waste:[],extras:[],...opts}];
    assert.deepEqual(validateState(state).errors,[]);
    const prior=structuredClone(state);
    const [row]=calculateAll(state);
    assert.deepEqual(state,prior);
    return row;
  };
  return {state,job,run};
}
test('An expired absolute rate is unavailable even if valid the day before',()=>{
  const base=change('temporary','2027-01-01','set',190.50,{to:feb});
  const {job,run}=sample({events:[raise,base]});
  assert.equal(effectiveJob(job,feb).hourlyRate,190.5);
  assert.equal(run().rateMissing,true);
  const event=payCalendar(job,feb).find(e=>e.event.id==='raise');
  assert.equal(event.lines[0].missingBase,true);
  assert.deepEqual([event.week,event.fortnight,event.month,event.year],[0,0,0,0]);
  assert.equal(simulate(job,{from:march}).value,null);
});
test('Historical zero stays unknown, contract value from April applies once',()=>{
  const {job,run}=sample({history:[{id:'h',source:'Test',from:'2027-04-01',values:{hourlyRate:0}}],events:[raise]},190.5);
  assert.equal(run().rateMissing,true);
  assert.equal(run({date:'2027-04-01'}).grossPay,1560);
  assert.equal(effectiveJob(job,'2028-04-03').hourlyRate,195);
  const now=effectiveJob(job,march);
  assert.deepEqual([now.choicePercent,now.holidayPercent,now.pensionEmployee,now.pensionEmployer],[16.75,12.5,2,11]);
});
test('Only the earlier contract supplies the rate until expiry',()=>{
  const {job,run}=sample({history:[{id:'h',source:'Test',from:'2027-04-01',values:{hourlyRate:190.5}}],events:[raise]});
  assert.equal(run().grossPay,1560);
  assert.equal(effectiveJob(job,'2027-04-01').hourlyRate,0);
  assert.equal(run({date:'2027-04-01'}).rateMissing,true);
});
test('Two jobs, no leakage, proposal inactive and approved change saved',()=>{
  const {job,state,run}=sample({events:[{...raise,approved:false}]});
  const other={...structuredClone(job),id:'other',name:'Test 2',hourlyRate:190.5};
  state.jobs.push(other);
  assert.equal(run().rateMissing,true);
  assert.equal(effectiveJob(other,march).hourlyRate,190.5);
  job.payroll.events=[raise];
  const r=run();
  assert.equal(reconcileSlip([r],{periodStart:march,periodEnd:march,jobId:job.id,grossPay:36},job).incomplete,true);
  assert.deepEqual(job.payroll.events,[raise]);
  assert.equal(effectiveJob(other,march).hourlyRate,190.5);
});
test('A manual split survives a break removing one side of midnight',()=>{
  const {run}=sample({},190.50);
  const r=run({date:'2026-12-31',start:'23:30',end:'00:30',breakMinutes:30,
    overtimeMode:'manual',overtimeTier2Minutes:30});
  assert.equal(r.grossPay,149.95);
  assert.equal(r.overtimeTier2Hours,0.5);
  assert.equal(r.overtimeWarnings.filter(w=>w.includes('Pausens placering')).length,1);
});
test('Exact midnight and placed breaks do not trigger the additional warning',()=>{
  const {run}=sample({},190.5);
  for(const opts of [{end:'00:00'},{end:'01:00',breakStart:'23:45'}]){
    const r=run({date:'2026-12-31',start:'22:00',breakMinutes:30,...opts});
    assert.doesNotMatch(r.overtimeWarnings.join(' '),/Pausens placering/);
  }
});
test('Reject a timestamp even after caching the corresponding day and preserve local markers',()=>{
  const date='2028-02-29',job={payroll:{days:[{date,approved:true,name:'Prøve',kind:'agreement'}]}};
  assert.equal(classifyDay(date,job).kind,'agreement');
  assert.equal(classifyDay(date).kind,'weekday');
  assert.equal(classifyDay('2027-01-03').sunday,true);
  for(const bad of ['2027-01-03T00:00:00+01:00','2027-01-03 ','2027-01-03\n',new Date(0),0]){
    assert.deepEqual(classifyDay(bad,job),{label:'Vælg dato',week:'',kind:'unknown'});
    assert.equal(isSundayOrHoliday(bad),false);
  }
});
test('A synthetic all-days evening rule also covers Sunday, so it requires local verification',()=>{
  const {run}=sample({rules:[{id:'evening',source:'Test',scope:'local',name:'Test',approved:true,status:'user',
    approvedOn:'2026-12-01',from:march,when:'all',type:'hour',value:10,start:'18:00',end:'23:00',
    combine:'stack',priority:10,basis:'base'}]},190.50);
  assert.equal(run({date:'2027-03-07',start:'20:00',end:'21:00'}).extraPay,10);
});
