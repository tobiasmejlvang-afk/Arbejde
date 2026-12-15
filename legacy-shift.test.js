import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,calculateAll,validateEntry,validateState} from './domain.js';
import {createDataStore} from './data-store.js';
import {migrateState} from './storage-migration.js';

function oldWorkspace(type='off'){
  const state=emptyState();
  delete state.schemaVersion;
  const job=state.jobs[0];
  job.id=state.settings.defaultJobId='test-job';
  job.overtimeRule='atlFixed';
  state.entries=[
    {id:'night',jobId:job.id,type:'work',date:'2026-12-22',normalDate:'2026-12-21',
      normalStart:'22:00',normalEnd:'06:00',start:'00:15',end:'05:30',scheme:'4',
      breakMinutes:30,crew:'Alene',empties:0,waste:[],extras:[]},
    {id:'away',type,jobId:job.id,date:'2026-12-21'}
  ];
  return state;
}

for(const type of ['off','sick','absence','freeHoliday','holiday']){
  test('3.5.2 delayed night shift with separate '+type+' survives migration and reopening',()=>{
    const original=oldWorkspace(type);
    const raw=JSON.stringify(original), key='fixture';
    const map=new Map([[key,raw]]);
    const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
    const store=createDataStore(storage,key);
    const data=store.load();
    assert.equal(store.needsRecovery,false);
    assert.equal(store.snapshot('migration'),raw);
    assert.deepEqual(data.entries,[{...original.entries[0],legacyAbsenceId:'away'},original.entries[1]]);
    assert.equal(migrateState(data).changed,false);
    assert.deepEqual(migrateState(original).state,data);
    assert.equal(JSON.stringify(original),raw);
    const shift=calculateAll(data).find(r=>r.entry.id==='night');
    assert.equal(shift.actualHours,4.75);
    assert.match(shift.overtimeWarnings.join(' '),/fravær/);
    data.settings.name='Test';
    assert.equal(store.save(data).ok,true);
    assert.deepEqual(createDataStore(storage,key).load(),data);
    assert.equal(map.get(key+'.before-3.5.3'),raw);
    data.entries=data.entries.filter(e=>e.id==='night');
    assert.equal(store.save(data).ok,true);
    assert.doesNotMatch(calculateAll(data)[0].overtimeWarnings.join(' '),/fravær/);
  });
}

test('New conflicts, mismatched references, duplicates and physical overlaps are still rejected',()=>{
  const edited=oldWorkspace();
  edited.schemaVersion=353;
  assert.equal(validateState(edited).ok,false);
  assert.ok(validateEntry(edited.entries[0],edited).length);
  edited.entries[0].legacyAbsenceId='other';
  assert.equal(validateState(edited).ok,false);
  const duplicate=oldWorkspace();
  duplicate.entries.push({...duplicate.entries[1],id:'copy'});
  assert.equal(migrateState(duplicate).ok,false);
  const overlap=oldWorkspace();
  Object.assign(overlap.entries[0],{date:'2026-12-20',start:'23:00'});
  assert.equal(migrateState(overlap).ok,false);
  const invalid=oldWorkspace();
  invalid.entries[0].legacyAbsenceId={bad:true};
  assert.equal(migrateState(invalid).ok,false);
});
