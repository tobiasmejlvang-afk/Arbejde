import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {emptyState,validateState} from './domain.js';
import {bindPanels} from './panels.js';
import {createDataStore} from './data-store.js';
import {createReviewStore} from './review-store.js';
import {createTimerController} from './timer-controller.js';
import {legacyPhotoAllowed} from './photos.js';

const key='synthetic.qa';
const photo={id:'a'.repeat(32),size:150,mime:'image/jpeg',name:'test.jpg'};
function sample(){
  const s=emptyState();
  delete s.schemaVersion;
  delete s.directory;
  const job=s.jobs[0];
  s.entries=[{type:'work',jobId:job.id,id:'e',date:'2027-01-05',scheme:'4',start:'06:00',end:'13:00',
    breakMinutes:0,vehicle:'Test',crew:'Alene',empties:0,waste:[],extras:[],photos:[photo]}];
  return s;
}
function fixture(raw){
  const values=new Map();
  if(raw!==undefined)values.set(key,raw);
  const storage={
    getItem:k=>values.get(k)??null,
    setItem(k,v){if(k===this.fail)throw Error('quota');values.set(k,v);},
    removeItem:k=>values.delete(k)
  };
  const open=()=>createDataStore(storage,key,{deferMigration:true});
  const data=open();
  return {storage,open,values,data,state:data.load()};
}
const approve={issueKey:'sample',issueCode:'test',entryId:'e',jobId:'j',date:'2027-01-05',
  normalDate:'2027-01-05',severity:'warning',fingerprint:'abc',ruleVersion:'1',
  title:'Test',reason:'Fiktiv',canApprove:true,provisional:false};
function withReview(f){
  return createReviewStore({storage:f.storage,workspaceKey:key,getIssues:()=>[approve],
    isCurrent:()=>!f.data.needsRecovery&&f.data.isCurrent(),sourceCurrent:f.data.isCurrent});
}

test('Afbrudt gendannelse af ødelagt dokument frigiver egen markør og kan gentages',()=>{
  const f=fixture(JSON.stringify(sample())),r=withReview(f);
  assert.equal(r.act('approve',r.scan([approve]).issues[0]).ok,true);
  const journal=f.values.get(r.key);
  f.values.set(key,'{broken');f.data.load();
  const guard=r.prepareReplace({recover:true});
  assert.equal(guard.ok,true);
  f.storage.fail=key+'.before-restore';
  assert.equal(f.data.save(sample(),{restoreBackup:true}).ok,false);
  assert.equal(r.cancelReplace(guard.token).ok,true);
  assert.equal(f.values.has(r.pendingKey),false);
  assert.equal(f.values.get(r.key),journal);
  assert.equal(f.values.get(key),'{broken');
  f.storage.fail=null;
  const next=r.prepareReplace({recover:true});
  assert.equal(next.ok,true);
  assert.equal(f.data.save(sample(),{restoreBackup:true}).ok,true);
  assert.equal(r.invalidate('Gendannelse',next.token,{recover:true}).ok,true);
  assert.equal(r.scan([approve]).issues[0].status,'open');
  assert.equal(f.values.get(key+'.before-restore'),'{broken');
});

test('Et nyere arbejdsrum gør selv egen markør urørlig ved annullering',()=>{
  const f=fixture('{broken'),r=withReview(f);
  f.values.set(r.key,'{bad');
  const g=r.prepareReplace({recover:true});
  f.values.set(key,JSON.stringify(sample()));
  assert.equal(r.cancelReplace(g.token).ok,false);
  assert.equal(f.values.get(r.pendingKey),g.token);
});

for(const mode of ['journal','marker','both']){
  test('Beskadigede kontroldata arkiveres kun ved udtrykkelig reparation · '+mode,()=>{
    const raw=JSON.stringify(sample()),f=fixture(raw),r=withReview(f);
    if(mode!=='marker')f.values.set(r.key,'{bad-history');
    if(mode!=='journal')f.values.set(r.pendingKey,'bad-token');
    const before=new Map(f.values);
    assert.equal(r.scan([approve]).repairable,true);
    const repair=r.prepareRepair();
    assert.deepEqual(f.values,before);
    assert.equal(repair().ok,true);
    assert.equal(repair().ok,false);
    assert.equal(f.values.has(r.pendingKey),false);
    assert.equal(r.scan([approve]).issues[0].status,'open');
    for(const [k,value] of before)if(k!==key){
      assert.ok([...f.values].some(([name,v])=>name.startsWith(k+'.damaged.')&&v===value));
    }
    assert.equal(f.values.get(key),raw);
  });
}

test('Markør og ødelagt historik blokerer ikke godkendt gendannelse af arbejdsdata',()=>{
  const f=fixture('{broken'),r=withReview(f);
  f.values.set(r.key,'{corrupt');
  f.values.set(r.pendingKey,'a'.repeat(32));
  const guard=r.prepareReplace({recover:true});
  assert.equal(guard.ok,true);
  assert.equal(f.data.save(sample(),{restoreBackup:true}).ok,true);
  f.storage.fail=r.key+'.damaged.'+guard.token;
  assert.equal(r.invalidate('Ny kontrol',guard.token,{recover:true}).ok,false);
  assert.equal(f.values.get(r.key),'{corrupt');
  assert.equal(f.values.get(r.pendingKey),guard.token);
  f.storage.fail=null;
  assert.equal(r.invalidate('Ny kontrol',guard.token,{recover:true}).ok,true);
  assert.equal(f.values.get(r.key+'.damaged.'+guard.token),'{corrupt');
  assert.equal(r.scan([approve]).ok,true);
});

test('En ødelagt før-kopi erstattes ikke og en verificeret ekstra kopi kræves',()=>{
  const raw=JSON.stringify(sample(),null,2),f=fixture(raw);
  f.values.set(key+'.before-3.5.3','broken');
  f.state.settings.name='Revideret';
  assert.match(f.data.migrationStatus,/Beskadiget/);
  f.storage.fail=key+'.before-3.5.3.recovery';
  assert.equal(f.data.save(f.state).ok,false);
  assert.equal(f.values.get(key),raw);
  f.storage.fail=null;
  assert.equal(f.data.save(f.state).ok,true);
  assert.equal(f.data.snapshot('migration'),'broken');
  assert.equal(f.data.snapshot('fallback'),raw);
  f.state.settings.name='Anden rettelse';
  assert.equal(f.data.save(f.state).ok,true);
  assert.equal(f.data.snapshot('fallback'),raw);
  assert.equal(f.data.photoOrigin(),null);
});

test('Oprindelige lokale billedhenvisninger virker før første gemning uden at lære kladder',()=>{
  const raw=JSON.stringify(sample()),f=fixture(raw);
  assert.equal(legacyPhotoAllowed(photo,f.data.photoOrigin()),true);
  assert.equal(f.values.size,1);
  const other={...photo,id:'b'.repeat(32)};
  f.state.entries[0].photos.push(other);
  assert.equal(legacyPhotoAllowed(other,f.data.photoOrigin()),false);
  assert.equal(f.data.save(f.state).ok,true);
  assert.equal(legacyPhotoAllowed(photo,f.data.photoOrigin()),true);
  assert.equal(legacyPhotoAllowed(other,f.data.photoOrigin()),false);
  f.values.set(key,'{changed');
  assert.equal(f.data.photoOrigin(),null);
});

for(const origin of ['empty','modern','legacy','cloud']){
  test('Indlæst v1-kopi giver aldrig adgang til lokale billeder efter genstart · '+origin,()=>{
    const start=sample();start.entries=[];
    if(origin==='modern')start.schemaVersion=353;
    const f=fixture(['empty','cloud'].includes(origin)?undefined:JSON.stringify(start));
    assert.equal(f.data.save(sample(),origin==='cloud'?{}:{restoreBackup:true}).ok,true);
    for(let i=0;i<2;i++){
      const store=f.open(),s=store.load();
      assert.equal(legacyPhotoAllowed(photo,store.photoOrigin()),false);
      s.settings.name='Profil '+i;
      assert.equal(store.save(s).ok,true);
      assert.equal(legacyPhotoAllowed(photo,store.photoOrigin()),false);
    }
  });
}

test('Et gammelt billede tilknyttes kun til oprindeligt arbejdsrum i det lokale billedlager',async t=>{
  const image=new Uint8Array(photo.size);
  image.set([255,216,255]);
  const db=new Map([[JSON.stringify(photo.id),new Blob([image],{type:photo.mime})]]);
  const original=Object.getOwnPropertyDescriptor(globalThis,'indexedDB');
  t.after(()=>{if(original)Object.defineProperty(globalThis,'indexedDB',original);else delete globalThis.indexedDB;});
  const indexedDB={open(){
    const request={result:{transaction(){
      const tx={objectStore:()=>({
        get:k=>({result:db.get(JSON.stringify(k))}),
        add:(v,k)=>({result:db.set(JSON.stringify(k),v)})
      })};
      queueMicrotask(()=>tx.oncomplete());
      return tx;
    }}};
    queueMicrotask(()=>request.onsuccess());
    return request;
  }};
  Object.defineProperty(globalThis,'indexedDB',{value:indexedDB,configurable:true});
  const {readPhoto}=await import('./photos.js?qa=legacy');
  const owner=fixture(JSON.stringify(sample())),foreign=fixture();
  assert.equal(foreign.data.save(sample(),{restoreBackup:true}).ok,true);
  const opened=foreign.open(),loaded=opened.load();
  loaded.settings.name='Anden enhed';
  assert.equal(opened.save(loaded).ok,true);
  assert.equal(await readPhoto(photo,'other',opened.photoOrigin),null);
  assert.equal(db.size,1);
  const blob=await readPhoto(photo,'origin',owner.data.photoOrigin);
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()),image);
  assert.equal(db.size,2);
  assert.equal(db.has(JSON.stringify(['origin',photo.id])),true);
  assert.equal(db.has(JSON.stringify(['other',photo.id])),false);
  assert.equal(owner.values.size,1);
});

test('Import i panelet bevarer gyldige oprindelige felter uden normalisering',async t=>{
  const original=globalThis.document;
  t.after(()=>{if(original===undefined)delete globalThis.document;else globalThis.document=original;});
  let change,confirm,received;
  globalThis.document={querySelectorAll:()=>[],querySelector:s=>s==='#backup-file'?{addEventListener:(_,fn)=>change=fn}:null};
  const source=sample();
  const job=source.jobs[0],work=source.entries[0];
  Object.assign(job,{overtimeRule:'atlFixed'});
  Object.assign(work,{date:'2027-01-06',start:'00:15',end:'05:30',normalStart:'06:00',normalEnd:'15:15',normalDate:'2027-01-05'});
  source.entries.unshift({id:'s',jobId:job.id,date:'2027-01-05',scheme:'4',type:'sick'});
  const check=validateState(source);
  assert.equal(check.ok,true,check.errors.join(' '));
  assert.equal(check.state.directory,null);
  assert.equal(check.state.entries[1].legacyAbsenceId,'s');
  bindPanels({state:emptyState(),showConfirm:(_t,_d,fn)=>confirm=fn,restoreBackup:v=>{received=v;return true;},toast(){}});
  change({target:{files:[{size:1024,text:async()=>JSON.stringify(source)}]}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(received,undefined);
  assert.equal(confirm(),true);
  assert.deepEqual(received,source);
});

test('En timer i hukommelsen bevares ved tvunget kontoskift og er skjult på den anden konto',async t=>{
  const f=fixture();
  const previous=globalThis.localStorage;
  t.after(()=>{if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;});
  globalThis.localStorage=f.storage;
  const src=await readFile(new URL('./app.js',import.meta.url),'utf8');
  const timerKey='arbejde.timer.v1';
  const env={dataEpoch:0,workspaceKey:key,KEY:key,storage:f.storage,createDataStore,location:{hash:'#test'},
    toast(){},closeModal(){},workspaceTimer:key=>createTimerController({key}),timer:createTimerController({key:timerKey})};
  runInNewContext(src.slice(src.indexOf('const pausedWorkspaces='),src.indexOf('function canApplyCloud(')),env);
  f.storage.fail=timerKey;
  env.timer.start({id:'original',jobId:'test'});
  assert.equal(env.canSwitchWorkspace(),false);
  env.switchWorkspace('other');
  assert.equal(env.timer.snapshot(),null);
  env.timer.start({id:'other',jobId:'other-job'});
  assert.equal(env.canSwitchWorkspace(),true);
  env.switchWorkspace(null);
  assert.equal(env.timer.snapshot().id,'original');
  assert.equal(env.timer.unsaved,true);
  f.storage.fail=null;
  assert.equal(env.canSwitchWorkspace(),true);
  assert.equal(JSON.parse(f.values.get(timerKey)).id,'original');
  assert.equal(JSON.parse(f.values.get(timerKey+'.other')).id,'other');
});
