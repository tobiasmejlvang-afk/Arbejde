import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,calculateAll,validateState} from './domain.js';
import {createDataStore} from './data-store.js';
import {createCloudSync} from './cloud-sync.js';
import {migrateState} from './storage-migration.js';
import {createReviewStore} from './review-store.js';
import {reviewIssues} from './review-issues.js';

const key='fiktiv.gammelt.arbejdsrum';
const beforeKey=key+'.before-3.5.3';
function legacy(){
  const data=emptyState();
  delete data.directory;
  const job=data.jobs[0];
  job.id=data.settings.defaultJobId='test';
  Object.assign(job,{hourlyRate:180,scheme:'4',periodAnchor:'2026-11-09',overtimeRule:'atlFixed',
    overtimeRateType:'supplement',overtimeRate:40,overtimeRate2:100,restDayOvertimeRule:'review'});
  const row=(id,date,values={})=>({
    id,date,jobId:'test',type:'work',scheme:'4',start:'05:30',end:'11:45',crew:'Alene',
    vehicle:'Eksempel',route:'Test',breakMinutes:0,empties:0,waste:[],extras:[],...values
  });
  data.entries=[
    row('a','2026-11-09',{restDay:true,end:'14:42',overtimeTier2Minutes:0}),
    row('b','2026-11-18',{normalStart:'',normalEnd:'',restDay:false,
      extras:[{id:'ext',kind:'task',task:'Ekstratur',minutes:75,paidOvertime:true}]}),
    row('c','2026-11-19',{notes:'',photos:[{id:'a'.repeat(32),size:150,mime:'image/jpeg',name:'test.jpg'}]})
  ];
  return data;
}
function fixture(data){
  const raw=typeof data==='string'?data:JSON.stringify(data,null,2);
  const values=new Map([[key,raw],['offlinequeue','urørt']]),writes=[];
  const storage={
    getItem:k=>values.get(k)??null,
    setItem(k,v){writes.push(k);values.set(k,v);}
  };
  const open=()=>createDataStore(storage,key,{deferMigration:true});
  return {raw,values,writes,storage,open,store:open()};
}

for(const schema of ['legacy','353']){
  test(schema+' bevarer nøjagtige kildebytes, alle felter og hele beregningen ved Gentag kontrol og handlinger',()=>{
    const data=legacy();
    if(schema==='353')data.schemaVersion=353;
    const expected=structuredClone(data);
    const initialPay=structuredClone(calculateAll(data));
    const f=fixture(data);
    const loaded=f.store.load();
    assert.equal(f.store.error,'');
    assert.deepEqual(loaded,expected);
    assert.deepEqual(f.store.accept(f.raw).state,expected);
    assert.deepEqual(f.open().load(),expected);
    assert.deepEqual(f.writes,[]);
    const getIssues=()=>reviewIssues(loaded,calculateAll(loaded));
    const review=createReviewStore({storage:f.storage,workspaceKey:key,isCurrent:f.store.isCurrent,getIssues});
    const first=review.scan(getIssues());
    assert.equal(first.ok,true,first.error);
    const issue=first.issues.find(i=>i.canApprove);
    assert.ok(issue);
    const approved=review.act('approve',issue);
    assert.equal(approved.ok,true,approved.error);
    const current=result=>result.issues.find(i=>i.issueKey===issue.issueKey);
    assert.equal(current(approved).status,'approved');
    const reopened=review.act('reopen',current(approved));
    assert.equal(reopened.ok,true,reopened.error);
    const later=review.act('defer',current(reopened),{until:Date.now()+7200000});
    assert.equal(later.ok,true,later.error);
    assert.equal(current(review.scan(getIssues())).status,'deferred');
    assert.deepEqual(loaded,expected);
    assert.deepEqual(calculateAll(loaded),initialPay);
    assert.equal(f.store.save(loaded).ok,true);
    assert.equal(f.values.get(key),f.raw);
    assert.equal(f.values.get('offlinequeue'),'urørt');
    assert.equal(f.values.has(beforeKey),false);
    assert.deepEqual(f.writes,[review.key,review.key,review.key]);
  });
}

test('Første eksplicitte ændring sikrer en før-kopi uden at udfylde tidligere registreringer',()=>{
  const source=legacy(),f=fixture(source);
  const loaded=f.store.load();
  loaded.entries[2].notes='Rettet';
  assert.equal(f.store.save(loaded).ok,true);
  assert.deepEqual(f.writes,[beforeKey,key]);
  assert.equal(f.values.get(beforeKey),f.raw);
  const expected=structuredClone(source);
  expected.entries[2].notes='Rettet';
  assert.deepEqual(JSON.parse(f.values.get(key)),expected);
  const next=f.open(),again=next.load();
  again.entries[2].notes='Anden rettelse';
  assert.equal(next.save(again).ok,true);
  assert.equal(f.values.get(beforeKey),f.raw);
  assert.deepEqual(f.writes,[beforeKey,key,key]);
  assert.deepEqual(f.open().load().entries.slice(0,2),source.entries.slice(0,2));
});

test('Mislykket før-kopi eller ændret kildedokument blokerer skrivning',()=>{
  const f=fixture(legacy());
  const state=f.store.load();
  state.entries[0].notes='Ændring';
  f.storage.setItem=()=>{throw Error('fuldt');};
  assert.equal(f.store.save(state).ok,false);
  assert.equal(f.values.get(key),f.raw);
  f.values.set(key,'anden fane');
  assert.equal(f.store.save(state).ok,false);
  assert.equal(f.values.get(key),'anden fane');
});

test('Ukendte felter på eksisterende lokale poster overlever formularer, som kun leverer kendte felter',()=>{
  const source=legacy();
  const opaque={test:[null,0,false,''],nested:{kode:'fremtidig'}};
  source.entries[0].extension=opaque;
  const f=fixture(source),state=f.store.load();
  assert.deepEqual(state,source);
  delete state.entries[0].extension;
  state.entries[0].notes='Rettet';
  const saved=f.store.save(state);
  assert.equal(saved.ok,true,saved.error);
  assert.deepEqual(saved.state.entries[0].extension,opaque);
  assert.deepEqual(f.open().load().entries[0].extension,opaque);
  assert.equal(f.values.get(beforeKey),f.raw);
  assert.equal(validateState(source).ok,false);
  assert.equal(migrateState(source).ok,false);
  assert.equal(f.store.save(source,{restoreBackup:true}).ok,false);
  assert.equal(f.store.save(source,{replaceWorkspace:true}).ok,false);
  const updated=f.store.load();
  updated.entries[0].extension.test[1]=7;
  assert.equal(f.store.save(updated).ok,false);
  const injected=f.store.load();
  injected.entries[1].extension=opaque;
  assert.equal(f.store.save(injected).ok,false);
  assert.deepEqual(f.writes,[beforeKey,key]);
});

test('Prototypefelter, ukendte dokumenttyper og fejl på kendte felter bevares kun som rå original',()=>{
  for(const field of ['__proto__','constructor','prototype','unknownRoot','badTime','newVersion']){
    const source=legacy();
    if(field==='unknownRoot')source.unknownRoot=1;
    else if(field==='newVersion')source.schemaVersion=999;
    else if(field==='badTime'){source.entries[0].extension=true;source.entries[0].start='25:00';}
    else source.entries[0].extraField=[{[field]:{sample:true}}];
    const f=fixture(source),state=f.store.load();
    assert.equal(f.store.rawRecovery,f.raw);
    assert.equal(f.store.save(state).ok,false);
    assert.equal(f.values.get(key),f.raw);
    assert.deepEqual(f.writes,[]);
    assert.equal(Object.prototype.sample,undefined);
  }
});

function syncFixture(local,remote){
  const f=fixture(local);
  let state=local;
  const writes=[],pulls=[];
  const transport={
    async read(){return structuredClone(remote);},
    async write(document,revision){
      assert.equal(revision,remote?.revision??null);
      writes.push(structuredClone(document));
      remote={document:structuredClone(document),revision:(revision||0)+1};
      return structuredClone(remote);
    }
  };
  const engine=createCloudSync({
    remote:transport,storage:f.storage,metaKey:'test.sync',deferMigration:true,
    readState:()=>state,applyState(value){pulls.push(value);state=value;return true;}
  });
  return {engine,writes,pulls,setRemote:value=>{remote=value;},setLocal:value=>{state=value;}};
}

test('Ny synk bruger oprindelige dokumenter begge veje og beholder manglende felter',async()=>{
  const source=legacy(),upload=syncFixture(source,null),download=syncFixture(null,{revision:1,document:source});
  assert.equal((await upload.engine.sync()).state,'synced');
  assert.deepEqual(upload.writes,[source]);
  assert.equal((await download.engine.sync()).state,'synced');
  assert.deepEqual(download.pulls,[source]);
  assert.equal((await upload.engine.sync()).state,'synced');
  assert.equal((await download.engine.sync()).state,'synced');
  assert.equal(upload.writes.length,1);
  assert.equal(download.pulls.length,1);
});

test('Allerede synkrone 3.5.5-data genudsendes ikke efter åbning af et ældre lokalt format',async()=>{
  const local=legacy(),cloud=migrateState(local).state;
  const c=syncFixture(local,{revision:2,document:cloud});
  assert.equal((await c.engine.sync()).state,'synced');
  assert.deepEqual(c.writes,[]);
  assert.deepEqual(c.pulls,[]);
  local.entries[0].notes='Ny ændring';
  const conflict=await c.engine.sync();
  assert.equal(conflict.state,'conflict');
  assert.equal(conflict.reason,'schema-downgrade');
  assert.equal((await c.engine.resolve('device')).state,'conflict');
  assert.deepEqual(c.writes,[]);
});

test('Ældre klient kan ikke nedgradere eller overskrive en nyere lokal kopi',async()=>{
  const source=legacy(),local=migrateState(source).state;
  const c=syncFixture(local,{revision:5,document:source});
  assert.equal((await c.engine.sync()).state,'synced');
  source.entries[1].notes='Fra gammel klient';
  c.setRemote({revision:6,document:source});
  assert.equal((await c.engine.sync()).reason,'schema-downgrade');
  assert.equal((await c.engine.resolve('cloud')).state,'conflict');
  assert.deepEqual(c.pulls,[]);
  assert.deepEqual(c.writes,[]);
});

test('Eksterne ukendte felter hverken uploades eller indlæses som almindelig backup',async()=>{
  const bad=legacy();
  bad.entries[0].unknownExtension='bevares';
  for(const c of [syncFixture(bad,null),syncFixture(null,{revision:1,document:bad})]){
    assert.equal((await c.engine.sync()).state,'error');
    assert.deepEqual(c.pulls,[]);
    assert.deepEqual(c.writes,[]);
  }
});
