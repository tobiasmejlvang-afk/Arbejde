import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,calculateAll,validateState,summarize} from './domain.js';
import {prepareBatch,projectBatch} from './entry-batch.js';
import {simulate,planForecast,reconcileSlip} from './payroll-review.js';

function setup(scheme='4',overrides={}){
  const state=emptyState(),job=state.jobs[0];
  Object.assign(job,{scheme,hourlyRate:100,overtimeRate:25,overtimeRate2:50,
    overtimeRateType:'supplement',overtimeRule:'atlFixed',restDayOvertimeRule:'first3',...overrides});
  const shift=(date,fields={})=>({id:date,date,jobId:job.id,scheme,type:'work',start:'06:00',end:'10:00',
    overtimeBasis:'actualStart',overtimeMode:'auto',restMode:'auto',breakMinutes:0,
    crew:'Alene',empties:0,waste:[],extras:[],...fields});
  function rows(...entries){
    state.entries=entries;
    assert.deepEqual(validateState(state).errors,[]);
    return calculateAll(state);
  }
  return {state,job,shift,rows};
}

for(const date of ['2026-12-24','2026-12-31']){
  for(const scheme of ['3','4','5'])test('ATL '+date+' · '+scheme+' days · no guarantee or normal day for special hours alone',()=>{
    const {state,job,shift,rows}=setup(scheme);
    const entry=shift(date);
    const batch=prepareBatch(state,entry);
    projectBatch(state,batch);
    state.plans=[{id:'p',title:'Vagt',kind:'work',date,jobId:job.id,scheme,start:entry.start,end:entry.end}];
    const forecast=planForecast(state,job,date,date)[0].estimate;
    for(const r of [forecast,batch.rows[0].result,simulate(job,{from:date,shift:{end:'10:00'}}).rows[0],rows(entry)[0]]){
      assert.deepEqual([r.dayIndex,r.guaranteeHours,r.paidHours,r.overtimeTier2Hours,r.grossPay],[null,0,4,4,600]);
      assert.deepEqual(r.overtimeWarnings,[]);
    }
  });
  test('ATL '+date+' · split shifts and early start before agreed hours',()=>{
    const {rows,shift}=setup();
    const fixed={overtimeBasis:'fixedSchedule',normalDate:date,normalStart:'05:30',normalEnd:'14:45'};
    const sum=summarize(rows(shift(date,{...fixed,start:'05:00',end:'07:00'}),
      shift(date,{...fixed,id:'later',start:'09:00',end:'11:00'})));
    assert.deepEqual([sum.guaranteeHours,sum.overtimeTier1Hours,sum.overtimeTier2Hours,sum.grossPay],[0,.5,3.5,587.5]);
  });
}

for(const date of ['2026-12-23','2026-12-30']){
  test('Night before an eve · '+date+' · no agreed hours, split at 06 even with an unpaid break',()=>{
    const {rows,shift}=setup('5',{weekdayHours:8});
    const [r]=rows(shift(date,{start:'23:00',end:'08:00',breakStart:'05:45',breakMinutes:30}));
    assert.deepEqual([r.baseHours,r.overtimeTier1Hours,r.overtimeTier2Hours,r.grossPay],[6.75,0,1.75,937.5]);
    assert.deepEqual(r.timeline.filter(t=>t.kind==='tier2').map(t=>t.start),['06:15']);
  });
}
test('An old ATL shift without scheduled hours still pays Sunday minutes after midnight',()=>{
  const {rows,shift}=setup('4');
  const e=shift('2026-12-19',{start:'23:00',end:'02:00',breakMinutes:30,breakStart:'00:15'});
  delete e.overtimeMode;
  delete e.overtimeBasis;
  const [r]=rows(e);
  assert.deepEqual([r.guaranteeHours,r.overtimeTier2Hours,r.grossPay],[8.25,1.5,1150]);
  const [manual]=rows({...e,overtimeTier2Minutes:0});
  assert.equal(manual.overtimeTier2Hours,0);
  assert.match(manual.overtimeWarnings.join(' '),/Manuel/);
});
test('Sunday that is also Christmas Day pays the high rate once, with a full hourly rate',()=>{
  const {rows,shift}=setup('4',{overtimeRateType:'total',overtimeRate:125,overtimeRate2:150});
  const [r]=rows(shift('2027-12-26',{end:'13:10',restMode:'rest'}));
  assert.deepEqual([r.guaranteeHours,r.overtimeTier1Hours,r.overtimeTier2Hours,r.grossPay],[0,0,430/60,1075]);
  assert.equal(r.overtimeTier2SupplementPay,358.33);
});
test('Manual contract keeps the saved amount but flags an uncovered Sunday in wage review',()=>{
  const {rows,shift,job}=setup('4',{overtimeRule:'manual'});
  const [r]=rows(shift('2026-12-20'));
  assert.equal(r.grossPay,925);
  assert.match(r.overtimeWarnings.join(' '),/søn- og helligdag/i);
  assert.equal(reconcileSlip([r],{jobId:job.id,periodStart:r.entry.date,periodEnd:r.entry.date,grossPay:925},job).incomplete,true);
});
test('An unworked holiday benefit is not granted on top of a night shift from the same calendar date',()=>{
  const {rows,shift,job}=setup();
  job.payroll={rules:[{id:'a',name:'SH',source:'Fiktiv',scope:'personal',status:'user',approved:true,approvedOn:'2026-01-01',
    from:'2026-01-01',when:'free',type:'minimum',basis:'base',combine:'highest',priority:10,value:7.5}]};
  const day={id:'off',jobId:job.id,date:'2026-12-25',type:'off'};
  const e=shift(day.date,{start:'23:00',end:'01:00',normalDate:'2026-12-26',normalStart:'00:00',normalEnd:'08:00',overtimeBasis:'fixedSchedule'});
  const [off,night]=rows(day,e);
  assert.deepEqual([off.grossPay,night.grossPay],[0,300]);
  assert.match(off.overtimeWarnings.join(' '),/arbejdsfri/i);
  assert.equal(rows(day)[0].grossPay,750);
});

test('Sunday hours are a subset of paid work, including only the worked minutes after midnight',()=>{
  const {rows,shift}=setup('5');
  const weekend=rows(shift('2026-12-19',{start:'22:00',end:'02:00',breakStart:'23:45',breakMinutes:30}),
    shift('2026-12-20',{start:'09:00',end:'11:00'}));
  const sum=summarize(weekend);
  assert.deepEqual([sum.sundayHolidayHours,sum.sundayHolidayPay,sum.sundayHolidaySupplementPay],[3.75,562.5,187.5]);
  assert.deepEqual([sum.grossPay,sum.paidHours],[781.25,5.5]);
  assert.equal(weekend[0].sundayHolidayHours,1.75);
});

test('Holiday preview sees a New Year’s Day night shift assigned to the next week',()=>{
  const {state,job,shift}=setup();
  job.payroll={rules:[{id:'a',name:'SH',source:'Fiktiv',scope:'personal',status:'user',approved:true,approvedOn:'2023-01-01',
    from:'2023-01-01',when:'free',type:'day',basis:'base',combine:'highest',priority:10,value:750}]};
  state.entries=[shift('2023-01-01',{start:'23:00',end:'02:00',overtimeBasis:'fixedSchedule',
    normalDate:'2023-01-02',normalStart:'00:00',normalEnd:'08:00'})];
  const batch=prepareBatch(state,{date:'2023-01-01',jobId:job.id,type:'off',extras:[]});
  assert.deepEqual(batch.errors,[]);
  projectBatch(state,batch);
  const preview=batch.rows[0].result;
  assert.match(preview.overtimeWarnings.join(' '),/arbejdsfri/);
  assert.equal(preview.grossPay,0);
  assert.equal(calculateAll({...state,entries:batch.entries})[0].grossPay,preview.grossPay);
});
test('Saturday over the weekly limit and Sunday work are distinguishable even at the same rate',()=>{
  const {rows,shift}=setup('4');
  const sum=summarize(rows(...[14,15,16,17,19,20].map(d=>shift('2026-12-'+d))));
  assert.deepEqual([sum.overtimeTier1Hours,sum.overtimeTier2Hours,sum.sundayHolidayHours],[3,5,4]);
  assert.deepEqual([sum.sundayHolidaySupplementPay,sum.sundayHolidayPay,sum.grossPay],[200,600,4825]);
});
test('Actual start on the eve is the estimated normal start even before 06:00',()=>{
  const {rows,shift}=setup('4');
  const [r]=rows(shift('2026-12-24',{start:'05:15',end:'11:15'}));
  assert.deepEqual([r.guaranteeHours,r.overtimeTier2Hours,r.grossPay],[0,6,900]);
  assert.equal(r.sundayHolidayHours,0,'Christmas Eve is an agreement day, not a calendar holiday');
});
test('A replacement supplement appears once in the worked holiday amount, flat day rates stay separate',()=>{
  const common={name:'Eksempel',source:'Fiktiv',scope:'personal',status:'user',approved:true,approvedOn:'2026-01-01',
    from:'2026-01-01',when:'holiday',basis:'base',combine:'replace',priority:10};
  const {rows,shift}=setup('4',{payroll:{rules:[{...common,id:'1',type:'hour',value:60},{...common,id:'2',type:'day',value:90}]}});
  const [r]=rows(shift('2027-12-26'));
  assert.deepEqual([r.sundayHolidayHours,r.sundayHolidaySupplementPay,r.sundayHolidayPay,r.grossPay],[4,240,640,730]);
});

test('An agreed weekly rest rate still applies before the special eve begins',()=>{
  const {rows,shift}=setup('4',{restDayOvertimeRule:'tier2'});
  for(const date of ['2026-12-24','2026-12-31']){
    const [r]=rows(shift(date,{start:'05:00',end:'07:00',restMode:'rest',
      overtimeBasis:'fixedSchedule',normalDate:date,normalStart:'06:00',normalEnd:'15:15'}));
    assert.deepEqual([r.guaranteeHours,r.overtimeTier2Hours,r.grossPay],[0,2,300]);
  }
});

test('Unplaced break that removes all Sunday minutes on an old night shift still needs review',()=>{
  const {rows,shift}=setup();
  const entry=shift('2026-12-19',{start:'17:00',end:'00:15',breakMinutes:30});
  delete entry.overtimeBasis;
  const [r]=rows(entry);
  assert.equal(r.overtimeTier2Hours,0);
  assert.match(r.overtimeWarnings.join(' '),/Pausens placering/);
});
