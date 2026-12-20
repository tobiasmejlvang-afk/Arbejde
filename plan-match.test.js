import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateAll,emptyState,validateState} from './domain.js';
import {prepareBatch} from './entry-batch.js';
import {entryForPlan} from './daily-tools.js';
import {advice,planForecast} from './payroll-review.js';
import {renderCalendar} from './panels.js';

const sunday='2026-12-20',monday='2026-12-21';
function fixture(){
  const state=emptyState(),job=state.jobs[0];
  Object.assign(job,{scheme:'4',hourlyRate:100,overtimeRate:25,overtimeRate2:50,
    overtimeRateType:'supplement',overtimeRule:'atlFixed'});
  const plan={jobId:job.id,id:'p',title:'Julekørsel',kind:'work',date:monday,scheme:'4',start:'06:00',end:'15:15'};
  state.plans=[plan];
  const entry={id:'night',jobId:job.id,planId:plan.id,type:'work',scheme:'4',date:sunday,start:'23:00',end:'12:00',
    overtimeBasis:'fixedSchedule',normalDate:monday,normalStart:plan.start,normalEnd:plan.end,
    breakMinutes:0,crew:'Alene',empties:0,waste:[],extras:[]};
  return {state,job,plan,entry};
}
const calendar=state=>renderCalendar({state,calendarDate:monday,calcs:calculateAll(state),escape:String});

for(const end of ['05:00','12:00'])test('Linked Sunday night is recorded against Monday without a duplicate forecast, end '+end,()=>{
  const {state,job,plan,entry}=fixture();
  const batch=prepareBatch(state,{...entry,end});
  assert.deepEqual(batch.errors,[]);
  state.entries=batch.entries;
  assert.deepEqual(validateState(state).errors,[]);
  assert.equal(entryForPlan(state,plan,monday),state.entries[0]);
  const [item]=planForecast(state,job,monday,monday);
  assert.equal(item.problem,undefined);
  assert.equal(item.estimate,undefined);
  assert.equal(item.workedMinutes,end==='05:00'?360:780);
  const html=calendar(state);
  assert.doesNotMatch(html,/data-panel-action="register-plan" data-id="p"/);
  assert.match(html,/data-panel-action="edit-entry"/);
  assert.equal(calculateAll(state)[0].overtimeTier2Hours,1);
});

test('A recurring plan matches one occurrence per shift, including when both dates are planned',()=>{
  const {state,job,plan,entry}=fixture();
  delete plan.date;
  Object.assign(plan,{from:sunday,to:monday,weekdays:[7,1]});
  state.entries=[entry];
  const [sun,mon]=planForecast(state,job,sunday,monday);
  assert.equal(sun.estimate.overtimeTier2Hours,9.25);
  assert.deepEqual(sun.actual,[]);
  assert.deepEqual(mon.actual,[entry]);
  assert.equal(mon.estimate,undefined);
  const html=calendar(state);
  assert.match(html,/data-panel-action="register-plan" data-id="p" data-date="2026-12-20"/);
  assert.doesNotMatch(html,/data-panel-action="register-plan" data-id="p" data-date="2026-12-21"/);
  plan.weekdays=[7];
  assert.equal(entryForPlan(state,plan,sunday),entry);
  assert.equal(entryForPlan(state,plan,monday),null);
});

test('A single start-date link is preserved and cannot be adopted by another job',()=>{
  const {state,plan,entry}=fixture();
  plan.date=sunday;
  const batch=prepareBatch(state,entry);
  assert.deepEqual(batch.errors,[]);
  assert.equal(batch.additions[0].planId,plan.id);
  state.entries=[entry];
  assert.equal(entryForPlan(state,plan,sunday),entry);
  assert.equal(entryForPlan(state,plan,monday),null);
  entry.jobId='another';
  assert.equal(entryForPlan(state,plan,sunday),null);
});

test('A repeated night shift cannot link two workdays to one Monday plan',()=>{
  const {state,plan,entry}=fixture();
  const batch=prepareBatch(state,entry,{until:monday,mode:'all'});
  assert.deepEqual(batch.errors,[]);
  assert.deepEqual(batch.additions.map(e=>e.planId),[plan.id,'']);
});

test('All linked parts on one normal date count towards worked time',()=>{
  const {state,job,entry}=fixture();
  state.entries=[{...entry,end:'00:00'},{...entry,id:'am',date:monday,start:'06:00',end:'10:00'}];
  assert.deepEqual(validateState(state).errors,[]);
  const [item]=planForecast(state,job,monday,monday);
  assert.equal(item.workedMinutes,300);
  assert.equal(item.estimate,undefined);
});

test('Unlinked night work on the same normal date needs review before forecasting',()=>{
  const {state,job,entry}=fixture();
  state.entries=[{...entry,planId:'',end:'05:00'}];
  const [item]=planForecast(state,job,monday,monday);
  assert.match(item.problem,/uden entydig plantilknytning/);
  assert.equal(item.estimate,undefined);
});

test('A moved collection stays visible alongside registered work without becoming a forecast',()=>{
  const {state,job,entry}=fixture();
  state.plans=[{id:'collection',jobId:job.id,title:'Flyttet tømning',kind:'unassigned',date:sunday,originalCollectionDate:monday}];
  state.entries=[{...entry,planId:''}];
  assert.match(calendar(state),/data-panel-action="edit-plan" data-id="collection"/);
  assert.deepEqual(planForecast(state,job,sunday,monday),[]);
});

test('Forecast uses the agreed start of a single ATL plan on Christmas Eve',()=>{
  const {state,job,plan}=fixture();
  Object.assign(plan,{date:'2026-12-24',start:'05:00',end:'10:00',scheme:'5',breakMinutes:30});
  const [item]=planForecast(state,job,plan.date,plan.date);
  const {overtimeBasis,normalStart,normalEnd,normalDate}=item.estimate.entry;
  assert.deepEqual([overtimeBasis,normalStart,normalEnd,normalDate],['fixedSchedule','05:00','10:00',plan.date]);
  assert.equal(item.estimate.overtimeTier2Hours,4.5);
  assert.equal(item.estimate.grossPay,675);
  assert.deepEqual(state.entries,[]);
});

test('Fixed hours are only applied when ATL is active on the plan date',()=>{
  const {state,job,plan}=fixture();
  job.payroll={history:[{id:'h',source:'Fiktiv aftale',from:'2026-12-22',values:{overtimeRule:'manual'}}]};
  state.plans.push({...plan,id:'tue',date:'2026-12-22'});
  const items=planForecast(state,job,monday,'2026-12-22');
  assert.deepEqual(items.map(p=>p.estimate.entry.overtimeBasis),['actualStart','fixedSchedule']);
});

test('Separate planned intervals share the daily allowance without conflicting normal times',()=>{
  const {state,job,plan}=fixture();
  state.plans=[{...plan,end:'09:00'},{...plan,id:'b',start:'09:30',end:'12:30'}];
  const items=planForecast(state,job,monday,monday);
  assert.deepEqual(items.map(p=>p.estimate.actualHours),[3,3]);
  assert.equal(items.reduce((sum,p)=>sum+p.estimate.grossPay,0),925);
});

test('A completed shift linked to a plan without clock times does not need a second estimate',()=>{
  const {state,job,plan,entry}=fixture();
  Object.assign(plan,{start:'',end:''});
  const [pending]=planForecast(state,job,monday,monday);
  assert.equal(pending.problem,'Tider mangler');
  state.entries=[entry];
  const [done]=planForecast(state,job,monday,monday);
  assert.equal(done.estimate,undefined);
  assert.equal(done.problem,undefined);
  assert.equal(done.workedMinutes,780);
  assert.deepEqual(advice([],job,[done],[],monday),[]);
});
