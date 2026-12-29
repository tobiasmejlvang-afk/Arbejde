import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {calculateAll, defaultJob, emptyState, isPlannedRestDay, validateEntry, validateState} from './domain.js';
import {effectiveJob, retainHistory} from './payroll.js';
import {createDataStore} from './data-store.js';
import {prepareBatch} from './entry-batch.js';
import {editJob} from './panels.js';
import {changedFields, commitDraft, compareDraft, entryDraft, singleEdit, showComparison} from './review-editor.js';

const source = await readFile(new URL('./app.js',import.meta.url),'utf8');
const reader = source.slice(source.indexOf('function readEntry('),source.indexOf('function matchingRoutes('));
class Fields {
  constructor(values) { this.values = values; }
  get(key) { return this.values[key] ?? null; }
  getAll(key) { return this.values[key] || []; }
  has(key) { return Object.hasOwn(this.values,key); }
}
function work(overrides = {}) {
  return {id:'shift',date:'2026-11-18',type:'work',jobId:'contract',scheme:'4',start:'05:30',end:'11:45',
    breakMinutes:0,vehicle:'70',route:'68',crew:'alone',empties:0,waste:[],notes:'',extras:[
      {id:'task',kind:'task',task:'Fiktiv opgave',minutes:75,paidOvertime:true}
    ],...overrides};
}
function fixture(...entries) {
  const state = emptyState();
  const job = defaultJob({id:'contract',name:'Testkontrakt',scheme:'4',hourlyRate:100,overtimeRate:150,overtimeRate2:200,
    overtimeRule:'atlFixed',restDayOvertimeRule:'review',periodType:'14days',periodAnchor:'2026-11-09'});
  state.settings.defaultJobId = job.id;
  state.jobs = [job];
  state.entries = entries;
  assert.deepEqual(validateState(state).errors,[]);
  return state;
}

// Use the application's real reader with the names and empty/missing values
// sent by enabled form controls. Omit all disabled and unchecked controls.
function editor(state) {
  const original = state.entries[0];
  const sandbox = {state,isPlannedRestDay,FormData:Fields};
  vm.runInNewContext(reader,sandbox);
  const controls = {date:original.date,type:'work',jobId:original.jobId,start:original.start,end:original.end,scheme:original.scheme,
    breakMinutes:String(original.breakMinutes),vehicle:original.vehicle,route:original.route,crew:'Alene',notes:original.notes,
    overtimeBasis:original.overtimeBasis || '',overtimeMode:'auto',restMode:original.restDay ? 'rest' : 'auto',
    waste:original.waste,empties:'0',elements:{},querySelectorAll:() => original.extras.map(extra => ({
      dataset:{extra:extra.id},querySelector:selector => {
        const key = selector.match(/extra-([^"]+)/)[1];
        return {value:extra[key],checked:extra[key]};
      }
    }))};
  const read = values => sandbox.readEntry({...controls,...values},original.id,effectiveJob);
  const initial = read({});
  return values => entryDraft(original,initial,read(values));
}

test('opening, cancelling and unchanged Save retain presence, unknown data and historical values', () => {
  const entry = work({planId:'plan',timerId:'clock',driver:'',callout:false,notes:'  Bevar  ',paidBreak:false,recordedWorkMinutes:374,workTimeSource:'timemap',
    photos:[{id:'a'.repeat(32),mime:'image/png',size:80,name:'test.png'}]});
  const state = fixture(entry);
  const original = structuredClone(state);
  const draft = editor(state)({});
  assert.deepEqual(draft,entry);
  const pending = prepareBatch(state,draft,{editId:entry.id});
  const staged = singleEdit(pending,state.entries,draft);
  assert.deepEqual(staged.entries,original.entries);
  let writes = 0;
  assert.equal(commitDraft(state,{entries:staged.entries},()=>writes++,()=>{}),true);
  assert.equal(writes,0);
  assert.deepEqual(state,original);
  const absent = {unknown:{value:[0,null,false]},blank:'',flag:false,zero:0,nil:null};
  const defaults = {newField:0,blank:'',flag:false,zero:0,nil:'',notes:''};
  assert.deepEqual(changedFields(absent,defaults,{...defaults,notes:'ny'}),{...absent,notes:'ny'});
});

test('a note does not choose an overtime basis, trim hidden tasks or alter job, order and other shifts', () => {
  const state = fixture(work(),work({id:'s2',date:'2026-11-19',extras:[],route:'73',end:'14:40'}));
  const original = structuredClone(state);
  const draft = editor(state)({notes:'Kontrolleret'});
  const batch = singleEdit(prepareBatch(state,draft,{editId:draft.id}),state.entries,draft);
  assert.deepEqual(batch.errors,[]);
  assert.deepEqual(batch.entries,[{...original.entries[0],notes:'Kontrolleret'},original.entries[1]]);
  assert.equal(batch.entries[1],state.entries[1]);
  assert.deepEqual(state,original);
  const first = {extras:[{id:'task',task:'A',address:'',minutes:30}]};
  const previous = {extras:[{id:'task',task:'A',minutes:30,extraData:null}]};
  const edited = changedFields(previous,first,{extras:[{...first.extras[0],minutes:45}]});
  assert.deepEqual(edited.extras,[{...previous.extras[0],minutes:45}]);
});

test('18 November · normal times and paid extra work are independent, with a real comparison before saving', () => {
  const state = fixture(work()), original = structuredClone(state);
  const draft = editor(state)({overtimeBasis:'fixedSchedule',normalStart:'05:30',normalEnd:'14:45',normalDate:'2026-11-18'});
  const comparison = compareDraft(state,calculateAll(state),{entry:draft});
  assert.equal(comparison.after.actualHours,6.25);
  assert.equal(comparison.after.overtimeHours,1.25);
  assert.equal(comparison.after.baseHours,9.25);
  assert.equal(comparison.after.grossPay,1112.50);
  assert.equal(comparison.after.overtimeWarnings.some(text=>text.includes('bekræftes')),true);
  assert.equal(comparison.after.overtimeWarnings.some(text=>text.includes('sluttider mangler')),false);
  const display = {};
  showComparison({querySelector:()=>display},comparison,String);
  assert.match(display.innerHTML,/Nuværende beregning/);
  assert.match(display.innerHTML,/Foreslået beregning/);
  assert.match(display.innerHTML,/Sats 1 75 min/);
  assert.match(display.innerHTML,/foreløbig/);
  assert.deepEqual(state,original);
});

test('9 November · manual zero differs from missing or invalid values and survives storage, reload and reset', () => {
  const state = fixture(work({date:'2026-11-09',start:'04:12',end:'14:42',vehicle:'52',route:'52',scheme:'5',extras:[],restDay:true}));
  state.entries[0].legacyMetadata = {optional:null,unchanged:false};
  const key = 'example.local';
  const storage = new Map([[key,JSON.stringify(state)]]);
  let writes = 0;
  const adapter = {getItem:k=>storage.get(k)??null,setItem:(k,value)=>{ writes++; storage.set(k,value); }};
  const connect = () => createDataStore(adapter,key,{deferMigration:true});
  const store = connect();
  assert.deepEqual(store.load(),state);
  assert.equal(writes,0);
  const read = editor(state);
  for (const value of ['', '-1','1.5','1440']) {
    const invalid = read({overtimeMode:'manual',overtimeTier2Minutes:value});
    assert.ok(validateEntry(invalid,state).length);
  }
  const excessive = read({overtimeMode:'manual',overtimeTier2Minutes:'631'});
  assert.equal(compareDraft(state,calculateAll(state),{entry:excessive}).after.overtimeTier2Clamped,true);
  const maximum = read({overtimeMode:'manual',overtimeTier2Minutes:'630'});
  const maximumRow = compareDraft(state,calculateAll(state),{entry:maximum}).after;
  assert.equal(maximumRow.overtimeTier2Clamped,false);
  assert.equal(maximumRow.grossPay,2100);
  const draft = read({overtimeMode:'manual',overtimeTier2Minutes:'0'});
  assert.deepEqual(draft,{...state.entries[0],overtimeMode:'manual',overtimeTier2Minutes:0});
  assert.equal(store.save({...state,entries:[draft]}).ok,true);
  const writesAfterSave = writes;
  const reloaded = connect().load();
  assert.equal(writes,writesAfterSave);
  assert.deepEqual(reloaded,{...state,entries:[draft]});
  assert.deepEqual(reloaded.entries,[draft]);
  const [row] = calculateAll(reloaded);
  assert.equal(row.actualHours,10.5);
  assert.equal(row.overtimeTier1Hours,10.5);
  assert.equal(row.grossPay,1575);
  const reset = entryDraft(draft,draft,{...draft,overtimeMode:'auto'});
  assert.equal(Object.hasOwn(reset,'overtimeTier2Minutes'),false);
});

test('19 November · distinguish absent choice, actual start, and fixed schedule without inferring times', () => {
  const state = fixture(work({date:'2026-11-19',end:'14:40',route:'73',extras:[]}));
  const draft = editor(state);
  assert.equal(Object.hasOwn(draft({}),'overtimeBasis'),false);
  const actual = draft({overtimeBasis:'actualStart'});
  assert.equal(Object.hasOwn(actual,'normalStart'),false);
  assert.deepEqual(validateEntry(actual,state),[]);
  const row = compareDraft(state,calculateAll(state),{entry:actual}).after;
  assert.equal(Math.round(row.actualHours*60),550);
  assert.equal(row.grossPay,925);
  assert.deepEqual(row.overtimeWarnings,[]);
  assert.ok(validateEntry(draft({overtimeBasis:'fixedSchedule'}),state).length);
  const fixed = draft({overtimeBasis:'fixedSchedule',normalStart:'06:00',normalEnd:'15:15',normalDate:'2026-11-19'});
  assert.deepEqual(validateEntry(fixed,state),[]);
  assert.equal(compareDraft(state,calculateAll(state),{entry:fixed}).after.overtimeTier1Hours,0.5);
  const hidden = entryDraft(fixed,fixed,actual);
  assert.equal(hidden.normalStart,'06:00');
  assert.equal(hidden.normalDate,'2026-11-19');
  assert.equal(compareDraft(state,calculateAll(state),{entry:hidden}).after.overtimeTier1Hours,0);
});

test('the preview accounts for split shifts, both sides of a moved shift and untouched earnings in each period', () => {
  const fixed = {scheme:'5',overtimeBasis:'actualStart',extras:[]};
  const state = fixture(work({...fixed,start:'06:00',end:'10:00'}),work({...fixed,id:'s2',start:'11:00',end:'15:00'}),
    work({...fixed,id:'s3',date:'2026-11-30',start:'10:00',end:'12:00'}));
  state.jobs[0].weekdayHours = 7.5;
  const original = structuredClone(state);
  const moved = {...state.entries[0],date:'2026-11-23'};
  const changes = compareDraft(state,calculateAll(state),{entry:moved});
  const totals = changes.periods.map(p=>[p.start,p.before.grossPay,p.after.grossPay]).sort();
  assert.deepEqual(totals,[['2026-11-09',825,400],['2026-11-23',200,600]]);
  assert.deepEqual(state,original);
});

test('moving an older overnight shifts its normal date without choosing a new calculation basis', () => {
  const night = work({date:'2026-12-20',start:'23:00',end:'12:00',normalDate:'2026-12-21',normalStart:'06:00',normalEnd:'15:15',extras:[]});
  const state = fixture(night);
  const draft = editor(state)({date:'2026-12-27'});
  assert.deepEqual(draft,{...night,date:'2026-12-27',normalDate:'2026-12-28'});
  assert.deepEqual(validateEntry(draft,state),[]);
});

test('preview window boundaries never alter pay in a preceding week', () => {
  const earlier = ['2026-11-02','2026-11-03','2026-11-04','2026-11-05','2026-11-08'].map((date,i)=>
    work({id:'older'+i,date,scheme:'4',overtimeBasis:'actualStart',extras:[]}));
  const state = fixture(work(),...earlier);
  state.jobs[0].overtimeRule = 'manual';
  const comparison = compareDraft(state,calculateAll(state),{entry:{...state.entries[0],notes:'Ny note'}});
  assert.deepEqual(comparison.periods.map(p=>[p.start,p.before.grossPay,p.after.grossPay]),[['2026-11-09',1112.5,1112.5]]);
});

test('a dated contract edit shows impacted periods without mutating earlier wages or any entry', () => {
  const state = fixture(work({extras:[]}),work({id:'s2',date:'2026-11-24',extras:[]}));
  const job = state.jobs[0], original = structuredClone(state);
  const changed = retainHistory(job,{...job,hourlyRate:120},'2026-11-23','example','Test');
  const comparison = compareDraft(state,calculateAll(state),{job:changed,entryId:'shift'});
  assert.equal(comparison.before.grossPay,925);
  assert.equal(comparison.after.grossPay,925);
  assert.deepEqual(comparison.periods.map(p=>[p.start,p.before.grossPay,p.after.grossPay]),[['2026-11-23',925,1110]]);
  assert.deepEqual(state,original);
});

test('failed save restores exact references and refreshes the UI while retaining the attempted draft', () => {
  const state = fixture(work()), previous = state.entries;
  const edited = editor(state)({notes:'Kladde'});
  const changes = {entries:[edited],missingBefore:0};
  let rendered = 0;
  for (const save of [()=>false,()=>{ throw Error('Test'); }]) {
    assert.equal(commitDraft(state,changes,save,()=>{ rendered++; assert.equal(state.entries,previous); }),false);
    assert.equal(Object.hasOwn(state,'missingBefore'),false);
    assert.equal(edited.notes,'Kladde');
  }
  assert.equal(rendered,2);
  assert.equal(commitDraft(state,changes,()=>true,()=>{}),true);
  assert.equal(state.entries[0].notes,'Kladde');
});

test('single edits cannot silently replace a recorded day off', () => {
  const state = fixture(work(),{id:'off',date:'2026-11-20',jobId:'contract',type:'off'});
  const moved = {...state.entries[0],date:'2026-11-20'};
  const batch = prepareBatch(state,moved,{editId:moved.id,replaceOff:true});
  assert.throws(()=>singleEdit(batch,state.entries,moved),/valgte registrering/);
  assert.equal(state.entries[1].id,'off');
});

test('the actual contract form changes one optional field only and can retry a failed write', t => {
  const state = fixture(work()), original = structuredClone(state);
  delete state.jobs[0].restDayOvertimeRule;
  delete original.jobs[0].restDayOvertimeRule;
  const data = {...state.jobs[0],validFrom:'2026-11-01',approvePast:'on',weekdayHours:'7.4',fridayHours:'7',
    restDayOvertimeRule:'review',overtimeRateType:'total',notes:'',normalStart:'',normalEnd:''};
  const preview = {}, form = {elements:{},isConnected:true,addEventListener(){},querySelector:selector=>selector==='[data-review-preview]'?preview:null};
  const oldFormData = globalThis.FormData;
  t.after(()=>{ delete globalThis.document; globalThis.FormData=oldFormData; });
  globalThis.FormData = class extends Fields { constructor() {super(data);} };
  globalThis.document = {querySelector:()=>form};
  let submit, success=false;
  const ctx = {state,calcs:calculateAll(state),escape:String,modal:(title,html,callback)=>{submit=callback;},toast(){},render(){},save:()=>success};
  editJob(ctx,'contract');
  assert.deepEqual(state,original);
  data.notes = 'Aftalt møde';
  assert.throws(()=>submit(new Fields(data)),/kunne ikke gemmes/);
  assert.deepEqual(state,original);
  success=true;
  assert.equal(submit(new Fields(data)),true);
  original.jobs[0].notes = data.notes;
  assert.deepEqual(state,original);
});
