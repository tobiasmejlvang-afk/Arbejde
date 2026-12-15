import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {emptyState} from './domain.js';
import {createDataStore} from './data-store.js';
import {legacyPhotoAllowed, photoKey} from './photos.js';
import {migrateState} from './storage-migration.js';
import {createCloudSync} from './cloud-sync.js';
import {connectionMode} from './cloud-account.js';

const key = 'synthetic.test.local';
const image = {id:'a'.repeat(32),size:150,mime:'image/jpeg',name:'test.jpg'};

function legacy(name='Eksempel') {
  const data = emptyState();
  delete data.schemaVersion;
  const job = data.jobs[0];
  job.id = data.settings.defaultJobId = 'synthetic';
  job.periodAnchor='2026-12-14';
  job.hourlyRate=211;
  data.settings.name=name;
  data.entries=[{
    id:'test-shift',jobId:job.id,date:'2026-12-21',type:'work',scheme:'4',start:'06:00',end:'16:00',
    breakMinutes:30,recordedWorkMinutes:569,workTimeSource:'timemap',overtimeTier2Minutes:0,
    vehicle:'Testvogn',route:'Eksempel',crew:'Alene',empties:12,waste:[],extras:[],photos:[image],notes:'Prøve'
  }];
  return data;
}

function fixture(raw) {
  const values = new Map(), writes = [];
  if (raw !== undefined) values.set(key,raw);
  const storage = {
    getItem:k=>values.get(k)??null,
    setItem(k,v) {writes.push(k);values.set(k,v);}
  };
  return {values,writes,storage,store:createDataStore(storage,key)};
}

test('3.5.3 migration preserves a deliberate zero, net time, photo references and original bytes exactly once',()=>{
  const original=legacy(), raw=JSON.stringify(original,null,2);
  const {store,storage,writes,values}=fixture(raw);
  const expected=structuredClone(original);
  expected.schemaVersion=353;
  expected.entries[0].overtimeMode='manual';
  const result=store.load();
  assert.deepEqual(result,expected);
  assert.deepEqual(writes,[key+'.before-3.5.3',key]);
  assert.equal(store.snapshot('migration'),raw);
  assert.deepEqual(JSON.parse(values.get(key)),expected);
  assert.equal(migrateState(expected).changed,false);
  const reopened=createDataStore(storage,key);
  assert.deepEqual(reopened.load(),expected);
  assert.ok(reopened.save(expected).ok);
  assert.equal(writes.length,2);
  assert.equal(reopened.snapshot('migration'),raw);
});

test('migration does not infer a rate, a normal-day override or a new automatic allocation',()=>{
  const original=legacy(), entry=original.entries[0];
  delete entry.overtimeTier2Minutes;
  entry.restDay=true;
  const copy=structuredClone(original);
  const result=migrateState(original);
  assert.equal(result.ok,true);
  assert.deepEqual(original,copy);
  assert.deepEqual(result.state.jobs,copy.jobs);
  assert.deepEqual(result.state.entries,[{...entry,restMode:'rest'}]);
});

test('a failed or unconfirmed pre-migration backup blocks writes, preserving the original',()=>{
  for(const mode of ['quota','unconfirmed']){
    const raw=JSON.stringify(legacy()), {storage,store,values}=fixture(raw);
    storage.setItem=()=>{if(mode==='quota')throw Error('quota');};
    const state=store.load();
    assert.equal(state.entries.length,1);
    assert.equal(store.readBlocked,true);
    assert.equal(store.save(state).ok,false);
    assert.equal(values.get(key),raw);
  }
});

test('another tab taking over during migration cannot be overwritten by the stale conversion',()=>{
  const raw=JSON.stringify(legacy()), replacement=JSON.stringify(legacy('Senere'));
  const {storage,store,values}=fixture(raw), put=storage.setItem;
  storage.setItem=(target,value)=>{put(target,value);if(target!==key)values.set(key,replacement);};
  store.load();
  assert.equal(store.readBlocked,true);
  assert.equal(values.get(key),replacement);
  assert.equal(store.snapshot('migration'),raw);
});

test('unknown schemas and corrupted or malformed backups cannot replace valid data',()=>{
  const raw=JSON.stringify(legacy()), {store,values}=fixture(raw);
  const state=store.load(), saved=values.get(key);
  for(const bad of [{...state,schemaVersion:354},{...state,entries:[null]},{...state,entries:[...state.entries,...state.entries]},JSON.parse('{"__proto__":{}}')]){
    assert.equal(store.save(bad,{restoreBackup:true}).ok,false);
    assert.equal(values.get(key),saved);
  }
  const restore=legacy('Gendannet');
  restore.entries=[];
  assert.equal(store.save(restore,{restoreBackup:true}).ok,true);
  assert.equal(store.snapshot('restore'),saved);
  assert.equal(store.snapshot('migration'),raw);
  assert.equal(store.load().entries.length,0);
  const restored=store.save(JSON.parse(store.snapshot('restore')),{restoreBackup:true});
  assert.deepEqual(restored.state,state);
});

test('account photo keys are distinct, and old blob adoption is limited to matching pre-migration references',()=>{
  const raw=JSON.stringify(legacy());
  assert.notDeepEqual(photoKey('test-A',image.id),photoKey('test-B',image.id));
  assert.throws(()=>photoKey('',image.id));
  assert.equal(legacyPhotoAllowed(image,raw),true);
  assert.equal(legacyPhotoAllowed({...image,size:10},raw),false);
  assert.equal(legacyPhotoAllowed(image,JSON.stringify({...legacy(),entries:[]})),false);
  assert.equal(legacyPhotoAllowed(image,'{'),false);
  assert.equal(legacyPhotoAllowed(image,null),false);
});

test('offline tests never initialize the real account, ordinary localhost requires explicit activation',()=>{
  assert.equal(connectionMode('http://127.0.0.1:8080/?offlineTest=1#job'),'offline');
  assert.equal(connectionMode('http://localhost:8080/'),'opt-in');
  assert.equal(connectionMode('file:///test/index.html'),'offline');
});

function cloudFixture(){
  const {storage}=fixture();
  let local=legacy(), row={document:legacy(),revision:8};
  const applied=[],writes=[],copies=[];
  const config={
    storage,metaKey:'test-meta',readState:()=>local,
    applyState(next,options){applied.push(options);local=next;return true;},
    preserveCloud:raw=>copies.push(JSON.parse(raw)),
    remote:{read:async()=>row,write:async(document,revision)=>{writes.push(revision);return row={document,revision:revision+1};}}
  };
  return {
    engine:createCloudSync(config),storage,applied,writes,copies,
    setRemote(next){row=next;},setLocal(next){local=next;}
  };
}

test('migrated local data and equivalent v1 cloud data do not spuriously upload a migration',async()=>{
  const fx=cloudFixture();
  const document=legacy();document.schemaVersion=353;document.entries[0].overtimeMode='manual';
  fx.setLocal(document);
  assert.deepEqual(await fx.engine.sync(),{state:'synced',revision:8});
  assert.equal(fx.writes.length+fx.applied.length,0);
});

test('a missing or regressed cloud revision and a newer metadata revision in another tab block silent replacement',async()=>{
  for(const stale of [null,{document:legacy('Ældre'),revision:7},{document:legacy(),revision:8}]){
    const fx=cloudFixture();
    await fx.engine.sync();
    fx.setLocal(legacy('Ny redigering'));
    if(stale?.revision===8){
      const meta=JSON.parse(fx.storage.getItem('test-meta'));
      fx.storage.setItem('test-meta',JSON.stringify({...meta,revision:9}));
    }
    fx.setRemote(stale);
    assert.deepEqual(await fx.engine.sync(),{state:'blocked',reason:'revision-lost'});
    assert.equal(fx.writes.length+fx.applied.length,0);
  }
});

test('a changed document without a revision bump requires review and preserves the rejected cloud copy',async()=>{
  const fx=cloudFixture();
  await fx.engine.sync();
  fx.setRemote({document:legacy('Konflikt'),revision:8});
  assert.deepEqual(await fx.engine.sync(),{state:'conflict',revision:8,reason:'revision-reused'});
  assert.equal(fx.writes.length+fx.applied.length,0);
  assert.deepEqual(await fx.engine.resolve('device'),{state:'synced',revision:9});
  assert.equal(fx.copies[0].settings.name,'Konflikt');
  assert.deepEqual(fx.writes,[8]);
});

test('accepting a conflicting cloud version requires the data store to back up the replaced workspace',async()=>{
  const fx=cloudFixture();
  await fx.engine.sync();
  fx.setRemote({document:legacy('Ny sky'),revision:9});
  fx.setLocal(legacy('Ny lokal'));
  assert.equal((await fx.engine.sync()).state,'conflict');
  await fx.engine.resolve('cloud');
  assert.deepEqual(fx.applied,[{replaceWorkspace:true}]);
});

test('polling while a confirmation is open cannot expand a previous decision to cover a newer conflict',async()=>{
  for(const choice of ['device','cloud']){
    const fx=cloudFixture();
    await fx.engine.sync();
    fx.setLocal(legacy('Min ændring'));
    fx.setRemote({document:legacy('Første konflikt'),revision:9});
    assert.equal((await fx.engine.sync()).state,'conflict');
    const confirm=fx.engine.prepareResolution(choice);
    fx.setRemote({document:legacy('Nyere konflikt'),revision:10});
    assert.equal((await fx.engine.sync()).revision,10);
    assert.deepEqual(await confirm(),{state:'conflict',revision:10,reason:'both-changed'});
    assert.equal(fx.writes.length+fx.applied.length+fx.copies.length,0);
  }
});

test('local SQL declares restrictive owner checks for documents and a private owner-scoped photo bucket',async()=>{
  const sql=(await readFile(new URL('./supabase/setup.sql',import.meta.url),'utf8')).replace(/\s+/g,' ');
  assert.match(sql,/alter table public\.arbejde_workspaces enable row level security;/);
  assert.match(sql,/arbejde_workspace_owner_guard on public\.arbejde_workspaces as restrictive for all to public using \(\(select auth\.uid\(\)\) = user_id\) with check \(\(select auth\.uid\(\)\) = user_id\)/);
  assert.match(sql,/values \('arbejde-photos', 'arbejde-photos', false,/);
  assert.match(sql,/arbejde_photos_owner_guard on storage\.objects as restrictive/);
  assert.match(sql,/storage\.foldername\(name\)\)\[1\] = \(select auth\.uid\(\)\)::text/);
});
