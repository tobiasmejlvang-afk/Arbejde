// Independent synthetic 3.5.3 coverage. These are new examples, not the historical Christmas ZIP.
import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,defaultJob,calculateAll,validateState} from './domain.js';

function setup(profile,scheme) {
  const state=emptyState();
  const rates=profile==='A'
    ? {hourlyRate:100,overtimeRate:20,overtimeRate2:50,overtimeRateType:'supplement',overtimeRule:'atlFixed',restDayOvertimeRule:'first3'}
    : {hourlyRate:120,overtimeRate:180,overtimeRate2:240,overtimeRateType:'total',overtimeRule:'manual'};
  const job=defaultJob({id:'job-winter',scheme,name:'Fiktiv aftale '+profile,...rates});
  state.jobs=[job];state.settings.defaultJobId=job.id;
  const shift=(date,fields={})=>({
    id:'s-'+date,jobId:job.id,date,scheme,type:'work',start:'06:00',end:'10:00',breakMinutes:0,
    overtimeBasis:'actualStart',overtimeMode:'auto',restMode:'auto',restDay:false,
    vehicle:'',route:'',crew:'Alene',empties:0,waste:[],extras:[],notes:'',...fields
  });
  return {state,shift};
}

// Fixed expected ledger for a four-hour shift. No date, rate, calendar or rounding
// helper from the application is used to construct an expected result.
// Each row gives paid hours, guarantee hours, OT1, OT2, gross DKK.
const ledger={
  A3:[12.33,8.33,0,0,1233], A4:[9.25,5.25,0,0,925], A5:[4,0,0,0,400],
  B3:[12.33,8.33,0,0,1479.60], B4:[9.25,5.25,0,0,1110], B5:[4,0,0,0,480],
  high:[4,0,0,4,600], split:[4,0,3,1,510], extra:[4,0,4,0,720], chosen:[4,0,3,1,780]
};
// A uses the ATL time rule and explicitly marks both eves as weekly rest days.
// B uses independent total hourly rates, prior worked dates and one chosen 3+1 split.
// The column order of each expected array is 3-, 4- and 5-day schedules.
const matrix=[
  ['2026-12-19',['A3','A4','split'], ['extra','extra','extra'],[14,15,16,17]],
  ['2026-12-20',['high','high','high'], ['extra','extra','extra'],[14,15,16,17,18]],
  ['2026-12-21',['A3','A4','A5'], ['B3','B4','B5'],[]],
  ['2026-12-22',['A3','A4','A5'], ['chosen','chosen','chosen'],[21]],
  ['2026-12-23',['A3','A4','A5'], ['B3','B4','B5'],[21,22]],
  ['2026-12-24',['high','high','high'], ['extra','B4','B5'],[21,22,23]],
  ['2026-12-25',['high','high','high'], ['extra','extra','B5'],[21,22,23,24]],
  ['2026-12-26',['high','high','high'], ['extra','extra','extra'],[]],
  ['2026-12-27',['high','high','high'], ['extra','extra','extra'],[]],
  ['2026-12-31',['high','high','high'], ['extra','B4','B5'],[28,29,30]],
  ['2027-01-01',['high','high','high'], ['extra','extra','B5'],[28,29,30,31]]
];
for (const [date,A,B,prior] of matrix) {
  for (const profile of ['A','B']) for (const [index,scheme] of ['3','4','5'].entries()) {
    test(`New 3.5.3 Christmas matrix · ${date} · ${scheme} days · ${profile}`,()=>{
      const {state,shift}=setup(profile,scheme);
      const rest=(profile==='A'?['2026-12-24','2026-12-31']:['2026-12-22','2026-12-26','2026-12-27']).includes(date);
      const chosen=profile==='B' && date==='2026-12-22';
      const target=shift(date,{restMode:rest?'rest':'auto',restDay:rest,...(chosen?{overtimeMode:'manual',overtimeTier2Minutes:60}:{})});
      state.entries=[target,...(profile==='B'?prior.map(n=>shift('2026-12-'+n)):[])];
      assert.deepEqual(validateState(state).errors,[]);
      const row=calculateAll(state).find(item=>item.entry.id===target.id);
      const expected=ledger[(profile==='A'?A:B)[index]];
      assert.equal(row.actualHours,4);
      assert.deepEqual([row.paidHours,row.guaranteeHours,row.overtimeTier1Hours,row.overtimeTier2Hours,row.grossPay],expected);
    });
  }
}
test('Christmas 67 · Sunday night starts the next normal week and preserves unresolved pre-start time',()=>{
  const {state,shift}=setup('A','4');
  state.plans=[{id:'p',jobId:'job-winter',date:'2026-12-20',scheme:'4',kind:'off',restDay:true,title:'Fri',start:'',end:'',notes:'',vehicle:'',route:''}];
  state.entries=[shift('2026-12-20',{start:'23:00',end:'12:00',overtimeBasis:'fixedSchedule',normalDate:'2026-12-21',normalStart:'06:00',normalEnd:'15:15'})];
  const [row]=calculateAll(state);
  assert.equal(row.dayIndex,1);
  assert.equal(row.actualHours,13);
  assert.equal(row.overtimeHours,7);
  assert.equal(row.overtimeTier2Hours,1);
  assert.match(row.overtimeWarnings.join(' '),/bekræft|uafklaret|kontrol/i);
});
test('Christmas 68 · Christmas Eve 22–02, highest rate on both sides of midnight',()=>{
  const {state,shift}=setup('A','5');
  state.entries=[shift('2026-12-24',{start:'22:00',end:'02:00',restDay:true,restMode:'rest'})];
  const [row]=calculateAll(state);
  assert.equal(row.overtimeTier2Hours,4);
  assert.equal(row.grossPay,600);
});
test('Christmas 69 · split shifts use a single daily guarantee',()=>{
  const {state,shift}=setup('B','4');
  state.entries=[shift('2026-12-21'),shift('2026-12-21',{id:'afternoon',start:'12:00',end:'16:00'})];
  const [first,second]=calculateAll(state);
  assert.equal(first.paidHours+second.paidHours,9.25);
  assert.equal(first.guaranteeHours+second.guaranteeHours,1.25);
  assert.equal(first.grossPay+second.grossPay,1110);
});
test('Christmas 70 · fifth day of ISO week 53 remains extra in January and Monday resets the count',()=>{
  const {state,shift}=setup('B','4');
  state.entries=['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-04'].map(date=>shift(date));
  const rows=calculateAll(state);
  assert.deepEqual(rows.slice(-2).map(row=>[row.dayIndex,row.paidHours,row.grossPay]),[[5,4,720],[1,9.25,1110]]);
});
test('Christmas 71 · paid pause on a Sunday keeps the payment for the full four hours',()=>{
  const {state,shift}=setup('A','5');
  state.entries=[shift('2026-12-20',{breakStart:'07:00',breakMinutes:30,paidBreak:true})];
  const [row]=calculateAll(state);
  assert.equal(row.paidHours,4);
  assert.equal(row.overtimeTier2Hours,4);
  assert.equal(row.grossPay,600);
});
test('Christmas 72 · two unpaid breaks on a public holiday remove exactly forty-five minutes',()=>{
  const {state,shift}=setup('A','5');
  state.entries=[shift('2026-12-25',{breakMinutes:45,breaks:[{start:'07:00',minutes:15},{start:'08:15',minutes:30}]})];
  const [row]=calculateAll(state);
  assert.equal(row.actualHours,3.25);
  assert.equal(row.overtimeTier2Hours,3.25);
  assert.equal(row.grossPay,487.50);
});
