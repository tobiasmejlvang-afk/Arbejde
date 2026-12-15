import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import vm from 'node:vm';
import {emptyState,defaultJob,validateState,validateEntry,isPlannedRestDay} from './domain.js';
import {prepareBatch,projectBatch} from './entry-batch.js';
import {timerEstimate} from './daily-tools.js';
import {startTimer,stopTimer,pauseTimer,resumeTimer,timerEntryPreset,validateTimer} from './timer-domain.js';

const start='2026-12-19',until='2026-12-23';
const source=await readFile(new URL('./app.js',import.meta.url),'utf8');
const readForm=source.slice(source.indexOf('function readEntry('),source.indexOf('function matchingRoutes('));
function fixture() {
  const state=emptyState();
  const job=defaultJob({id:'job-winter',scheme:'4',name:'Test',hourlyRate:100,overtimeRate:25,overtimeRate2:50,
    overtimeRateType:'supplement',overtimeRule:'atlFixed',normalStart:'06:00',normalEnd:'15:15'});
  state.jobs=[job];state.settings.defaultJobId=job.id;
  const entry={id:'candidate',jobId:job.id,type:'work',date:start,scheme:'4',start:'06:00',end:'14:00',breakMinutes:0,
    restMode:'auto',restDay:false,overtimeBasis:'actualStart',overtimeMode:'auto',vehicle:'',route:'',crew:'Alene',
    driver:'',colleague:'',planId:'',timerId:'',empties:0,waste:[],extras:[],notes:''};
  return {state,entry,job};
}
const off=(date,id='day-off')=>({id,date,jobId:'job-winter',kind:'off',restDay:true,scheme:'4',start:'',end:'',vehicle:'',route:'',title:'Fri',notes:''});
function read(state,values,id) {
  const fields={...values};
  class Form {
    get(k){return fields[k]??null;}
    getAll(k){return Array.isArray(fields[k])?fields[k]:[];}
  }
  const parse=vm.runInNewContext('('+readForm.trim()+')',{state,FormData:Form,isPlannedRestDay,uid:()=>'test-form'});
  // Translate the VM's ordinary objects to this realm before applying validation.
  return structuredClone(parse({elements:{},querySelectorAll:()=>[]},id));
}
const fixed={date:'2026-12-20',start:'23:00',end:'12:00',overtimeBasis:'fixedSchedule',normalDate:'2026-12-21',normalStart:'06:00',normalEnd:'15:15'};
test('normal Monday determines rest status at read, preview and save despite a Sunday off',()=>{
  const {state,entry}=fixture();
  state.plans=[off('2026-12-20')];
  state.entries=[{...entry,id:'actual-off',type:'off',date:'2026-12-20',restDay:true,start:'',end:''}];
  const draft=read(state,{...entry,...fixed});
  assert.equal(draft.restDay,false);
  const batch=prepareBatch(state,draft);
  assert.deepEqual(batch.errors,[]);
  assert.equal(batch.rows[0].normal,'2026-12-21');
  assert.equal(batch.additions[0].restDay,false);
  assert.equal(batch.offEntries.length,0);
  assert.equal(batch.entries.length,2);
  projectBatch(state,batch);
  assert.equal(batch.rows[0].result.actualHours,13);
  // Only 23–00 is Sunday. 05–06 is the first hour before normal start.
  // Local treatment of 00–05 is unconfirmed; the existing estimate uses tier 1 and must warn.
  assert.equal(batch.rows[0].result.overtimeHours,7);
  assert.equal(batch.rows[0].result.overtimeTier1Hours,6);
  assert.equal(batch.rows[0].result.overtimeTier2Hours,1);
  assert.match(batch.rows[0].result.overtimeWarnings.join(' '),/bekræft|uafklaret|kontrol/i);
  assert.equal(validateState({...state,entries:batch.entries}).ok,true);
});
test('repeated night shifts move normal date before looking up recurring rest days',()=>{
  const {state,entry}=fixture();
  state.plans=[off('2026-12-20'),off('2026-12-22','tuesday')];
  const draft=read(state,{...entry,...fixed});
  const result=prepareBatch(state,draft,{until:'2026-12-22',mode:'all'});
  assert.deepEqual(result.errors,[]);
  assert.deepEqual(result.additions.map(e=>[e.date,e.normalDate,e.restDay]),[
    ['2026-12-20','2026-12-21',false],['2026-12-21','2026-12-22',true],['2026-12-22','2026-12-23',false]
  ]);
});
test('manual rest and normal-day overrides survive repetition independent of the calendar',()=>{
  const {state,entry}=fixture();
  state.plans=[off('2026-12-21')];
  for (const [mode,expected] of [['normal',[false,false]],['rest',[true,true]],['auto',[true,false]]]) {
    const draft=read(state,{...entry,...fixed,restMode:mode});
    assert.equal(draft.restDay,expected[0]);
    const batch=prepareBatch(state,draft,{until:'2026-12-21',mode:'all'});
    assert.deepEqual(batch.additions.map(e=>e.restDay),expected);
  }
});
for (const [mode,dates] of [
  ['all',[19,20,21,22,23]],['weekdays',[21,22,23]],['weekends',[19,20]],
  ['planned',[20,23]],['days',[20,21]],['dates',[19,22]]
]) test('Christmas date choice · '+mode,()=>{
  const {state,entry}=fixture();
  state.plans=[off('2026-12-21'),{...off('2026-12-20','sunday'),kind:'work',restDay:false},
    {id:'planned',from:'2026-12-16',to:'2026-12-31',weekdays:[3],jobId:entry.jobId}];
  const batch=prepareBatch(state,entry,{until,mode,days:['7','1'],dates:['2026-12-19','2026-12-22','2026-12-22']});
  assert.deepEqual(batch.errors,[]);
  assert.deepEqual(batch.additions.map(e=>e.date),dates.map(day=>'2026-12-'+day));
  assert.equal(new Set(batch.additions.map(item=>item.id)).size,dates.length);
  assert.equal(state.entries.length,0);
});
test('range invalidity, overlap and double timer usage stop the whole transaction',()=>{
  const {state,entry}=fixture();
  state.entries=[{...entry,id:'historic',date:'2026-12-22'}];
  const before=structuredClone(state);
  for (const opts of [{mode:'all',until},{until:'2026-12-18'},{until:'2028-01-01'},{mode:'dates',until},{until:'invalid'}]) {
    const batch=prepareBatch(state,entry,opts);
    assert.ok(batch.errors.length);
    assert.equal(batch.additions.length,0);
    assert.deepEqual(batch.entries,before.entries);
    assert.deepEqual(state,before);
  }
  const conflicts=prepareBatch(state,entry,{mode:'all',until});
  assert.equal(conflicts.rows.length,5);
  assert.equal(conflicts.rows.filter(item=>item.errors.length)[0].shift.date,'2026-12-22');
  assert.ok(prepareBatch(state,{...entry,timerId:'once'},{until,mode:'all'}).errors.length);
});
test('only selected rest records can be replaced, after explicit consent',()=>{
  const {state,entry}=fixture();
  state.entries=['2026-12-19','2026-12-21'].map(date=>({...entry,id:date,date,start:'',end:'',type:'off'}));
  const pending=prepareBatch(state,entry,{until,mode:'weekends'});
  assert.equal(pending.offEntries.length,1);
  assert.ok(pending.errors.length>0);
  const resolved=prepareBatch(state,entry,{until,mode:'weekends',replaceOff:true});
  assert.deepEqual(resolved.errors,[]);
  assert.equal(resolved.additions[0].restDay,true);
  assert.equal(resolved.entries[0].date,'2026-12-21');
  assert.equal(state.entries.length,2);
});
test('automatic mode ignores stale zero, manual zero warns and remains intentional',()=>{
  const {state,entry}=fixture();
  const base={...entry,...fixed,overtimeTier2Minutes:'0'};
  const auto=read(state,base);
  assert.equal('overtimeTier2Minutes' in auto,false);
  const manual=read(state,{...base,overtimeMode:'manual'});
  assert.equal(manual.overtimeTier2Minutes,0);
  const batch=prepareBatch(state,manual);
  projectBatch(state,batch);
  assert.equal(batch.rows[0].result.overtimeTier2Hours,0);
  assert.match(batch.rows[0].warning,/afviger/);
  const invalid=read(state,{...base,overtimeMode:'manual',overtimeTier2Minutes:''});
  assert.ok(validateEntry(invalid,state).length>0);
});
test('timer stores multiple positioned pauses, rejects overlapping logs and fills the form without changing totals',()=>{
  const {state,entry}=fixture();
  const at=new Date(2026,11,21,6).getTime(),minute=60_000;
  let timer=startTimer({jobId:entry.jobId,scheme:'4'},at);
  for (const [from,to] of [[60,70],[120,140]]) timer=resumeTimer(pauseTimer(timer,at+from*minute),at+to*minute);
  const saved=JSON.parse(JSON.stringify(timer));
  const preset=timerEntryPreset(stopTimer(saved,at+480*minute));
  assert.equal(preset.breakMinutes,30);
  assert.deepEqual(preset.breaks,[{start:'07:00',minutes:10},{start:'08:00',minutes:20}]);
  saved.pauses[1].start=saved.pauses[0].start;
  assert.equal(validateTimer(saved).ok,false);
  const shift=read(state,{...entry,...preset,pauseTime:['07:00','08:00'],pauseDuration:['10','20']});
  assert.deepEqual(shift.breaks,preset.breaks);
  assert.deepEqual(validateEntry(shift,state),[]);
});
test('timer forecast has no effect on actual data or the running timer',()=>{
  const {state,job}=fixture();
  Object.assign(job,{scheme:'5',overtimeRule:'manual'});
  const at=new Date(2026,11,21,6).getTime();
  const timer=startTimer({jobId:job.id,scheme:'5'},at);
  const before=structuredClone({state,timer});
  const result=timerEstimate(state,timer,at+4*3600_000);
  assert.match(result,/4,00/);
  assert.match(result,/400,00/);
  assert.deepEqual({state,timer},before);
});
test('Danish spring and autumn transitions use elapsed time after explicit opt-in',()=>{
  const url=new URL('./timer-domain.js',import.meta.url).href;
  const code=`import assert from 'node:assert/strict';
    import {startTimer,stopTimer,timerEntryPreset} from ${JSON.stringify(url)};
    for(const [a,b,offset] of [
      ['2027-03-28T00:30:00Z','2027-03-28T02:30:00Z',-60],
      ['2027-10-30T23:30:00Z','2027-10-31T02:30:00Z',60]
    ]) {
      const t=stopTimer(startTimer({jobId:'test'},Date.parse(a)),Date.parse(b));
      const preset=timerEntryPreset(t,{adjustDST:true});
      assert.equal(preset.dstMinutes,offset);
    }
    const duplicate=stopTimer(startTimer({jobId:'test'},Date.parse('2027-10-31T00:45:00Z')),Date.parse('2027-10-31T01:15:00Z'));
    assert.throws(()=>timerEntryPreset(duplicate,{adjustDST:true}),/tvetydige/);`;
  const result=spawnSync(process.execPath,['--input-type=module','--eval',code],{env:{...process.env,TZ:'Europe/Copenhagen'},encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
});
