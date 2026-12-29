import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,calculateAll,isPlannedRestDay,validateState} from './domain.js';
import {plansForDate,plannedRestDay,plannedEntryPreset,timerDraft,timerEstimate} from './daily-tools.js';
import {prepareBatch} from './entry-batch.js';
import {planForecast} from './payroll-review.js';
import {renderCalendar} from './panels.js';
import {startTimer,stopTimer,timerEntryPreset} from './timer-domain.js';

// All jobs, names, rates and times below are synthetic.
const monday='2026-11-09';
const at=h=>new Date(2026,10,9,h).getTime();
const hour=3600000;
const source={type:'pdf',fileName:'example.pdf',fileHash:'',page:1,row:1,importedAt:'2026-10-28T12:00:00Z'};
function fixture(){
  const state=emptyState(),job=state.jobs[0];
  Object.assign(job,{name:'Eksempel',scheme:'5',hourlyRate:100,sickPayPercent:100,
    overtimeRule:'atlFixed',overtimeRateType:'total',overtimeRate:150,overtimeRate2:200});
  const plan={id:'p',title:'Testplan',jobId:job.id,kind:'work',date:monday,start:'06:00',end:'13:00'};
  const work={id:'e',jobId:job.id,type:'work',date:monday,scheme:'5',start:'06:00',end:'13:00',
    breakMinutes:0,restMode:'auto',overtimeMode:'auto',overtimeBasis:'actualStart',crew:'Alene',
    empties:0,waste:[],extras:[]};
  const start=(h=6)=>startTimer({jobId:job.id,planId:plan.id,scheme:'5',vehicle:'001'},at(h));
  return {state,job,plan,work,start};
}
const preset=(timer,hours)=>timerEntryPreset(stopTimer(timer,timer.startedAt+hour*hours));
const calendar=state=>renderCalendar({state,calendarDate:monday,calcs:calculateAll(state),escape:String});

for(const imported of ['pdf','calendar'])test('Imported '+imported+' rest day respects personal scope in forecast, entry and payroll',()=>{
  const {state,job,plan,work}=fixture();
  state.settings.defaultDriver='Ada Test';
  const off={...plan,id:'off',kind:'off',restDay:true,start:'',end:'',driver:'Eva Demo',source:{...source,type:imported}};
  state.plans=[plan,off];
  assert.deepEqual(validateState(state).errors,[]);
  assert.deepEqual(plansForDate(state,monday),[plan]);
  assert.equal(isPlannedRestDay(state,job.id,monday),false);
  assert.equal(plannedRestDay(state,job.id,monday),false);
  assert.equal(plannedEntryPreset(state,plan,monday).restDay,false);
  assert.equal(planForecast(state,job,monday,monday)[0].estimate.grossPay,700);
  state.entries=[work];
  assert.equal(calculateAll(state)[0].grossPay,700);
  work.restMode='rest';
  assert.equal(calculateAll(state)[0].grossPay,1250);
  work.restMode='auto';
  off.people=['Ada Test'];
  assert.equal(calculateAll(state)[0].grossPay,1250);
  work.restMode='normal';
  assert.equal(calculateAll(state)[0].grossPay,700);
});

test('Recurring rest day uses the selected vehicle when no driver is set',()=>{
  const {state,job,work}=fixture();
  state.settings.defaultVehicle='Demo 1';
  state.plans=[{id:'p',jobId:job.id,title:'Fri',from:monday,to:'2026-11-30',weekdays:[1],
    kind:'off',restDay:true,vehicle:'Demo 2',source}];
  state.entries=[work];
  assert.equal(calculateAll(state)[0].grossPay,700);
  state.settings.defaultVehicle='DEMO 2';
  assert.equal(calculateAll(state)[0].grossPay,1250);
  assert.equal(isPlannedRestDay(state,job.id,'2026-11-10'),false);
});

test('Legacy work and sick plans inherit the job scheme instead of the first option',()=>{
  const {state,plan,work}=fixture();
  state.plans=[plan];
  const original=structuredClone(plan);
  const proposal=plannedEntryPreset(state,plan,monday);
  assert.equal(proposal.scheme,'5');
  assert.equal(proposal.overtimeBasis,'fixedSchedule');
  assert.equal(calculateAll({...state,entries:[{...work,...proposal}]})[0].grossPay,700);
  assert.deepEqual(plan,original);
  Object.assign(plan,{kind:'sick',start:'',end:''});
  const sick=plannedEntryPreset(state,plan,monday);
  assert.equal(sick.scheme,'5');
  assert.equal(calculateAll({...state,entries:[{id:'s',...sick}]})[0].sickPay,740);
  plan.scheme='4';
  assert.equal(plannedEntryPreset(state,plan,monday).scheme,'4');
});

for(const changed of ['job','date','kind','removed'])test('Timer ignores stale plan after change to '+changed,()=>{
  const {state,job,plan,start}=fixture();
  state.plans=[plan];
  state.jobs.push({...job,id:'other',name:'Alternativ'});
  const timer=start(),before=structuredClone(timer);
  assert.match(timerEstimate(state,timer,at(13)),/700,00/);
  Object.assign(plan,{start:'09:00',end:'16:00',title:'Different plan',colleague:'Test B'});
  if(changed==='job')plan.jobId='other';
  if(changed==='date')plan.date='2026-11-10';
  if(changed==='kind')plan.kind='off';
  if(changed==='removed')state.plans=[];
  assert.deepEqual(validateState(state).errors,[]);
  const estimate=timerEstimate(state,timer,at(13));
  assert.match(estimate,/700,00/);
  assert.match(estimate,/planen er ændret/);
  const draft=timerDraft(state,preset(timer,7));
  assert.deepEqual([draft.jobId,draft.vehicle,draft.planId,draft.date,draft.start,draft.end],
    [job.id,'001','',monday,'06:00','13:00']);
  assert.deepEqual([draft.normalStart,draft.normalEnd,draft.notes,draft.colleague],[undefined,undefined,'','']);
  assert.deepEqual(timer,before);
});

test('Timer keeps a valid recurring work plan on the original date after midnight',()=>{
  const {state,plan,start}=fixture();
  delete plan.date;
  Object.assign(plan,{from:monday,to:'2026-11-30',weekdays:[1],start:'22:00',end:'04:00'});
  state.plans=[plan];
  const draft=timerDraft(state,preset(start(22),6));
  assert.deepEqual([draft.planId,draft.normalDate,draft.normalStart,draft.normalEnd],['p',monday,'22:00','04:00']);
});

test('Timer sees Sunday overlap before Monday pay, allowing exactly adjacent shifts',()=>{
  const {state,work,start}=fixture();
  const timer=start(2);
  state.entries=[{...work,date:'2026-11-08',start:'22:00',end:'03:00'}];
  const before=structuredClone(state);
  const estimate=timerEstimate(state,timer,at(8));
  assert.match(estimate,/overlapper/);
  assert.doesNotMatch(estimate,/brutto/);
  assert.deepEqual(state,before);
  state.entries[0].end='02:00';
  assert.match(timerEstimate(state,timer,at(8)),/600,00/);
});

test('Manual overtime remains visibly provisional in a timer estimate',()=>{
  const {state,job,plan,start}=fixture();
  job.overtimeRule='manual';
  state.plans=[plan];
  assert.match(timerEstimate(state,start(),at(16)),/kontrollér.*overarbejde/);
  assert.doesNotMatch(timerEstimate(state,start(),at(13)),/kontrollér.*overarbejde/);
});

test('One unlinked shift cannot hide multiple plans even with a shared driver and vehicle',()=>{
  const {state,plan,work}=fixture();
  state.plans=[{...plan,end:'10:00'},{...plan,id:'p2',start:'13:00',end:'17:00'}];
  state.entries=[{...work,end:'10:00'}];
  const buttons=()=>[...calendar(state).matchAll(/data-panel-action="register-plan" data-id="(.*?)"/g)].map(m=>m[1]);
  assert.deepEqual(buttons(),['p','p2']);
  for(const row of [...state.entries,...state.plans])Object.assign(row,{driver:'Testperson',vehicle:'001'});
  assert.deepEqual(buttons(),['p','p2']);
  state.entries[0].planId=plan.id;
  assert.deepEqual(buttons(),['p2']);
});

test('Two planned shifts agree across the forecast, forms, timer and saved work',()=>{
  const {state,job,plan,work,start}=fixture();
  Object.assign(job,{normalStart:'06:00',normalEnd:'13:24'});
  state.plans=[{...plan,end:'10:00'},{...plan,id:'p2',start:'13:00',end:'17:00'}];
  assert.deepEqual(planForecast(state,job,monday,monday).map(p=>p.estimate.grossPay),[400,430]);
  assert.equal(timerDraft(state,preset(start(),4)).overtimeBasis,'actualStart');
  for(const part of state.plans){
    const proposal=plannedEntryPreset(state,part,monday);
    assert.equal(proposal.overtimeBasis,'actualStart');
    assert.equal(proposal.normalStart,undefined);
    const batch=prepareBatch(state,{...work,...proposal});
    assert.deepEqual(batch.errors,[]);
    state.entries=batch.entries;
  }
  assert.deepEqual(validateState(state).errors,[]);
  assert.deepEqual(calculateAll(state).map(row=>row.grossPay),[400,430]);
  assert.deepEqual(planForecast(state,job,monday,monday).map(p=>p.workedMinutes),[240,240]);
});
