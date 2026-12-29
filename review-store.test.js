import test from 'node:test';
import assert from 'node:assert/strict';
import {createReviewStore,reviewDeadline} from './review-store.js';

const start=Date.parse('2026-11-19T13:00:00Z');
const tomorrow='2026-11-19T23:00:00.000Z';
const workspaceKey='arbejde.data.v1.fiktiv';
const issue=(changes={})=>({
  issueKey:'job/entry/REST',issueCode:'REST',entryId:'entry',jobId:'job',
  date:'2026-11-18',normalDate:'2026-11-19',severity:'warning',fingerprint:'abc123',ruleVersion:'1',
  title:'Kontrollér fridag',reason:'Datoerne ligger på hver sin dag.',canApprove:true,provisional:false,
  ...changes
});
const other=()=>issue({issueKey:'job/entry/BREAK',issueCode:'BREAK',fingerprint:'def456'});
const critical=()=>issue({severity:'critical',canApprove:false,issueCode:'OVERLAP',issueKey:'job/entry/OVERLAP'});
function memory(){
  const data=new Map(),written=[];
  return {
    data,written,
    getItem:key=>data.get(key)??null,
    setItem(key,value){written.push(key);data.set(key,value);}
  };
}
function client(items=[issue()],storage=memory(),scope=workspaceKey){
  const local={storage,items,clock:start,current:true};
  local.open=()=>createReviewStore({
    storage,workspaceKey:scope,now:()=>local.clock,
    isCurrent:()=>local.current,getIssues:()=>local.items
  });
  local.store=local.open();
  local.scan=()=>local.store.scan(local.items);
  local.act=(action,index=0,opts={})=>local.store.act(action,local.scan().issues[index],opts);
  local.doc=()=>local.store.exportBackup();
  return local;
}
function good(result){assert.equal(result.ok,true,result.error);return result;}
function states(result){return good(result).issues.map(i=>i.status);}
function unavailable(result){
  assert.equal(result.ok,false);
  assert.ok(result.error);
  assert.equal(result.checkedAt,null);
  assert.deepEqual(result.issues,[]);
}

test('Tom eller uændret kontrol skriver intet og genbruger stabile identiteter',()=>{
  const c=client([]);
  assert.deepEqual(good(c.scan()).history,[]);
  c.items=[issue(),other()];
  const first=c.scan();
  assert.deepEqual(states(first),['open','open']);
  assert.deepEqual(c.scan(),first);
  assert.notEqual(first.issues[0].reviewId,first.issues[1].reviewId);
  assert.equal(c.storage.written.length,0);
});

test('Kontrol, godkendelse, udsættelse og genåbning bevarer alle kildedata, kø og uvedkommende felter',()=>{
  const c=client([issue({note:'oprindelig kommentar',photo:'billede',source:{unknown:[null,0,'',false]}}),other()]);
  const before=structuredClone(c.items);
  c.storage.data.set(workspaceKey,JSON.stringify(before));
  c.storage.data.set('arbejde.offlinequeue','afventer synkronisering');
  const reviewed=good(c.act('approve',0,{note:'  Vurderet manuelt  '}));
  assert.deepEqual(states(reviewed),['approved','open']);
  assert.deepEqual(states(c.act('defer',1,{until:tomorrow})),['approved','deferred']);
  assert.deepEqual(states(c.act('reopen')),['open','deferred']);
  assert.deepEqual(c.items,before);
  assert.deepEqual(c.storage.written,[c.store.key,c.store.key,c.store.key]);
  assert.equal(c.storage.data.get(workspaceKey),JSON.stringify(before));
  assert.equal(c.storage.data.get('arbejde.offlinequeue'),'afventer synkronisering');
  const body=c.storage.data.get(c.store.key);
  assert.doesNotMatch(body,/oprindelig kommentar|billede|unknown|source/);
  const h=good(c.scan()).history;
  assert.deepEqual(h.map(e=>[e.action,e.from,e.to]),[
    ['reopen','approved','open'],['defer','open','deferred'],['approve','open','approved']
  ]);
  assert.equal(h[2].note,'Vurderet manuelt');
  assert.equal(h[2].title,'Kontrollér fridag');
  assert.equal(h[2].issueReason,'Datoerne ligger på hver sin dag.');
  assert.equal(h[2].at,'2026-11-19T13:00:00.000Z');
  assert.equal(h[2].normalDate,'2026-11-19');
  assert.equal(h[2].reviewId,h[0].reviewId);
});

test('Kun konkrete advarsler kan godkendes. Set er fortsat kritisk',()=>{
  const c=client([critical(),issue({canApprove:false}),issue({issueKey:'info',severity:'info',canApprove:false})]);
  for(const [action,index] of [['approve',0],['defer',0],['approve',1],['seen',1],['approve',2],['defer',2]]){
    unavailable(c.act(action,index,{until:tomorrow}));
  }
  assert.equal(c.storage.written.length,0);
  const seen=good(c.act('seen'));
  assert.equal(seen.issues[0].status,'seen');
  assert.equal(seen.issues[0].severity,'critical');
  unavailable(c.act('approve'));
  unavailable(c.act('seen'));
  assert.deepEqual(states(c.act('reopen')),['open','open','open']);
});

test('En samlet godkendelse gemmes atomart efter frisk kontrol af alle udvalgte',()=>{
  const c=client([issue(),other(),critical()]);
  const stale=c.scan().issues;
  c.items[1].fingerprint='ændret';
  unavailable(c.store.act('approve',stale.slice(0,2)));
  unavailable(c.store.act('approve',[stale[0],stale[0]]));
  unavailable(c.store.act('approve',c.scan().issues));
  unavailable(c.store.act('approve',[]));
  assert.deepEqual(c.storage.written,[]);
  const result=c.store.act('approve',c.scan().issues.slice(0,2));
  assert.deepEqual(states(result),['approved','approved','open']);
  assert.equal(result.history.length,2);
  assert.equal(c.storage.written.length,1);
});

test('Tom, manglende eller fejlet kontrol mærkes utilgængelig ved fejl og skriver intet',()=>{
  const c=client();
  unavailable(c.store.scan(null));
  unavailable(c.store.scan([issue(),issue()]));
  unavailable(c.store.scan([issue({fingerprint:''})]));
  unavailable(c.store.scan([issue({severity:'critical',canApprove:true})]));
  unavailable(c.store.scan([issue({normalDate:'2026-02-29'})]));
  c.current=false;
  unavailable(c.scan());
  assert.equal(c.storage.written.length,0);
});

test('Visningstekst, almindelig note og appversion ændrer ikke en godkendelse',()=>{
  const c=client();
  const first=good(c.act('approve'));
  c.items[0]={...c.items[0],title:'Ny tekst',reason:'Ny formulering',note:'Rettet',appVersion:9,theme:'lys',phone:'fiktiv'};
  const restarted=good(c.open().scan(c.items));
  assert.deepEqual(states(restarted),['approved']);
  assert.equal(restarted.issues[0].reviewId,first.issues[0].reviewId);
  assert.deepEqual(restarted.history,first.history);
  assert.equal(c.storage.written.length,1);
});

for(const change of [{fingerprint:'fra-anden-vagt'},{ruleVersion:'2'},{entryId:'anden'},{jobId:'andet-job'},
  {normalDate:'2026-11-20'},{severity:'critical',canApprove:false},{provisional:true}]){
  test('Ændret '+Object.keys(change)[0]+' genåbner kun berørt problem én gang',()=>{
    const c=client([issue(),other()]);
    good(c.store.act('approve',c.scan().issues));
    Object.assign(c.items[0],change);
    const result=good(c.scan());
    assert.deepEqual(states(result),['open','approved']);
    assert.equal(result.history[0].action,'change');
    assert.deepEqual(c.scan(),result);
    assert.equal(c.storage.written.length,2);
  });
}

test('Sletning og genopstået fejl må ikke arve en godkendelse, heller ikke ved identisk fingeraftryk',()=>{
  const c=client();
  good(c.act('approve'));
  c.items=[];
  const solved=good(c.scan());
  assert.equal(solved.history[0].to,'resolved');
  assert.deepEqual(c.scan(),solved);
  c.items=[issue()];
  const again=good(c.scan());
  assert.deepEqual(states(again),['open']);
  assert.deepEqual(again.history.map(e=>e.action),['change','resolve','approve']);
  assert.deepEqual(again.history[0].from,'resolved');
  assert.deepEqual(c.scan(),again);
});

test('Udsættelse udløber ved fristen, også efter lukning og genstart',()=>{
  const c=client([issue(),other()]);
  good(c.act('defer',0,{until:tomorrow}));
  const result=good(c.act('defer',1,{until:'2026-11-23T00:00:00+01:00'}));
  assert.equal(result.nextDue,tomorrow);
  c.clock=Date.parse(tomorrow)-1;
  assert.deepEqual(states(c.scan()),['deferred','deferred']);
  c.clock++;
  const due=good(c.open().scan(c.items));
  assert.deepEqual(states(due),['open','deferred']);
  assert.equal(due.history[0].action,'expire');
  assert.equal(due.nextDue,'2026-11-22T23:00:00.000Z');
  assert.deepEqual(c.scan(),due);
  assert.equal(c.storage.written.length,3);
});

test('Danske frister håndterer sommer- og vintertid, midnat og årsskifte',()=>{
  const d=(choice,when,extra={})=>reviewDeadline(choice,{now:Date.parse(when),...extra});
  assert.equal(d('later','2026-11-19T13:00Z'),'2026-11-19T15:00:00.000Z');
  assert.equal(d('later','2026-11-19T22:30Z'),'2026-11-19T22:59:00.000Z');
  assert.equal(d('tomorrow','2026-03-29T00:10Z'),'2026-03-29T22:00:00.000Z');
  assert.equal(d('tomorrow','2026-10-25T00:10Z'),'2026-10-25T23:00:00.000Z');
  assert.equal(d('3','2026-12-30T00:00Z'),'2027-01-01T23:00:00.000Z');
  assert.equal(d('7','2026-12-29T23:30Z'),'2027-01-05T23:00:00.000Z');
  assert.equal(d('nextPeriod','2026-11-19T19:00Z',{nextPeriod:'2026-11-23'}),'2026-11-22T23:00:00.000Z');
  assert.equal(d('custom','2026-11-19T19:00Z',{date:'2028-02-29'}),'2028-02-28T23:00:00.000Z');
  assert.throws(()=>d('custom','2026-11-19T19:00Z',{date:'2027-02-29'}));
  assert.throws(()=>d('later','2026-11-19T22:59Z'));
  assert.throws(()=>d('custom','2026-11-19T19:00Z',{date:'2026-11-19'}));
});

test('Ugyldige eller passerede frister og for lange noter afvises',()=>{
  const c=client();
  for(const until of [null,'','2026-11-19','2026-11-19T21:00','2027-02-29T12:00Z',start,Infinity,'i morgen']){
    unavailable(c.act('defer',0,{until}));
  }
  unavailable(c.act('approve',0,{note:'x'.repeat(2001)}));
  assert.equal(c.storage.written.length,0);
});

test('Ødelagt lager, ukendt version, adgangsfejl og fuldt lager må ikke udløse nulstilling',()=>{
  const c=client();
  for(const text of ['{','null','',JSON.stringify({...c.doc(),version:2})]){
    c.storage.data.set(c.store.key,text);
    unavailable(c.scan());
    assert.equal(c.storage.data.get(c.store.key),text);
    assert.throws(()=>c.doc());
  }
  const blocked=client();
  blocked.storage.getItem=()=>{throw Error('afvist');};
  unavailable(blocked.scan());
  const full=client();
  full.storage.setItem=()=>{throw Error('fuldt');};
  unavailable(full.act('approve'));
  assert.equal(full.storage.data.size,0);
  assert.deepEqual(c.storage.written,[]);
});

test('Et arbejdsrum har sin egen kontrolhistorik, og backup fra en anden konto afvises',()=>{
  const a=client(), b=client([issue()],a.storage,'arbejde.data.v1.anden');
  good(a.act('approve'));
  assert.notEqual(a.store.key,b.store.key);
  assert.deepEqual(states(b.scan()),['open']);
  unavailable(b.store.restoreBackup(a.doc()));
  assert.equal(a.storage.written.length,1);
  assert.equal(b.doc().events.length,0);
});

test('Et åbent problem fra før kontoskift kan ikke godkendes i den nye konto med identiske data',()=>{
  const a=client(),b=client([issue()],a.storage,'arbejde.data.v1.anden');
  const displayed=good(a.scan()).issues[0];
  assert.notEqual(displayed.reviewRevision,good(b.scan()).issues[0].reviewRevision);
  unavailable(b.store.act('approve',displayed));
  assert.equal(a.storage.written.length,0);
  assert.deepEqual(states(b.act('approve')),['approved']);
  assert.deepEqual(states(a.scan()),['open']);
});

test('Eksport og gendannelse er valideret, uafhængig af originalen og idempotent',()=>{
  const a=client(),b=client();
  good(a.act('approve',0,{note:'Begrundelse'}));
  const backup=a.doc();
  assert.equal(backup.version,1);
  assert.deepEqual(states(b.store.restoreBackup(backup)),['approved']);
  good(b.store.restoreBackup(backup));
  assert.equal(b.storage.written.length,1);
  backup.events[0].note='ændret';
  assert.equal(a.doc().events[0].note,'Begrundelse');
  assert.equal(b.doc().events[0].note,'Begrundelse');
  unavailable(b.store.restoreBackup(backup));
  assert.equal(b.storage.written.length,1);
});

test('Gendannelse afviser ukendt version, ugyldige hændelser og manipulerede kritiske godkendelser før skrivning',()=>{
  const a=client(),b=client();
  good(a.act('approve'));
  for(const damage of [
    d=>{d.version=9;},d=>{d.format='arbejde';},d=>{d.invalidations=['fake'];},d=>{d.events.push(d.events[0]);},
    d=>{d.events[0].severity='critical';d.events[0].canApprove=false;},
    d=>{d.events[0].action='reopen';},d=>{d.events[0].from='deferred';},d=>{d.events[0].date='2026-02-29';},
    d=>{d.events[0].parents=[d.events[0].eventId];},d=>{d.events[0].at='bad';},d=>{d.events[0].until=tomorrow;},
    d=>{d.events[0].sourceData='ikke tilladt';},d=>{d.events[0].epoch=[d.events[0].eventId];},
    d=>{d.events[0].reviewId='anden';}
  ]){
    const doc=a.doc();
    damage(doc);
    unavailable(b.store.restoreBackup(doc));
  }
  for(const doc of [true,{},null,[],{entries:[]},undefined])unavailable(b.store.restoreBackup(doc));
  assert.equal(b.storage.written.length,0);
});

test('Når to faner vurderer samtidig, afvises forældet afgørelse også efter genåbning',()=>{
  const a=client(),b=client([issue()],a.storage);
  const displayed=good(a.scan()).issues[0];
  good(b.act('approve'));
  unavailable(a.store.act('defer',displayed,{until:tomorrow}));
  good(b.act('reopen'));
  unavailable(a.store.act('approve',displayed));
  assert.equal(a.storage.written.length,2);
  assert.deepEqual(states(a.scan()),['open']);
});

test('Samtidig ændring lige inden skrivning overskrives ikke',()=>{
  const a=client(), b=client();
  const displayed=good(a.scan()).issues[0];
  good(b.act('defer',0,{until:tomorrow}));
  const fresh=b.storage.data.get(b.store.key);
  let reads=0;
  const read=a.storage.getItem;
  a.storage.getItem=key=>{
    // Interleave on the last journal read, never on a replacement guard read.
    if(key===a.store.key&&++reads===3)a.storage.data.set(key,fresh);
    return read(key);
  };
  unavailable(a.store.act('approve',displayed));
  assert.equal(reads,3);
  assert.equal(a.storage.written.length,0);
  assert.equal(a.storage.data.get(a.store.key),fresh);
});

test('To offlineenheder bevarer uafhængige vurderinger og fletter uden gentagne skrivninger',()=>{
  const a=client([issue(),other()]),b=client([issue(),other()]);
  good(a.act('approve'));
  good(b.act('defer',1,{until:tomorrow}));
  assert.deepEqual(states(a.store.restoreBackup(b.doc())),['approved','deferred']);
  assert.deepEqual(states(b.store.restoreBackup(a.doc())),['approved','deferred']);
  good(a.store.restoreBackup(b.doc()));
  good(b.store.restoreBackup(a.doc()));
  assert.equal(a.storage.written.length,2);
  assert.equal(b.storage.written.length,2);
  assert.equal(b.doc().events.length,2);
});

test('Modstridende afgørelser uden fælles rækkefølge genåbnes og kan vurderes igen',()=>{
  const a=client(),b=client();
  good(a.act('approve'));
  b.clock+=300000;
  good(b.act('defer',0,{until:tomorrow}));
  const copy=b.doc();
  const merged=good(a.store.restoreBackup(copy));
  assert.deepEqual(states(merged),['open']);
  assert.equal(merged.history.filter(e=>e.action==='conflict').length,1);
  assert.equal(merged.history.length,3);
  assert.deepEqual(states(b.store.restoreBackup(a.doc())),['open']);
  good(a.act('approve'));
  assert.deepEqual(states(b.store.restoreBackup(a.doc())),['approved']);
  assert.deepEqual(states(a.store.restoreBackup(copy)),['approved']);
  assert.equal(a.doc().events.length,4);
});

test('Krydsende opslag fra to faner fletter via lagringshændelser uden uendelige konflikter',()=>{
  const a=client(),b=client();
  good(a.act('approve'));
  good(b.act('defer',0,{until:tomorrow}));
  const eventA=a.storage.data.get(a.store.key),eventB=b.storage.data.get(b.store.key);
  assert.deepEqual(states(a.store.mergeEvent(eventB)),['open']);
  assert.deepEqual(states(b.store.mergeEvent(eventA)),['open']);
  good(a.store.restoreBackup(b.doc()));
  good(b.store.restoreBackup(a.doc()));
  const writes=a.storage.written.length;
  assert.deepEqual(states(a.store.restoreBackup(b.doc())),['open']);
  assert.equal(a.storage.written.length,writes);
  good(a.act('approve'));
  assert.deepEqual(states(b.store.restoreBackup(a.doc())),['approved']);
});

test('Når to enheder ser samme løsning, udløser en fletning ingen ny åbning eller løkke',()=>{
  const a=client(),b=client();
  good(a.act('approve'));
  good(b.store.restoreBackup(a.doc()));
  a.items=[];
  b.items=[];
  good(a.scan());
  good(b.scan());
  good(a.store.restoreBackup(b.doc()));
  good(b.store.restoreBackup(a.doc()));
  const count=a.storage.written.length;
  const merged=good(a.store.restoreBackup(b.doc()));
  assert.equal(merged.history.filter(e=>e.action==='conflict').length,0);
  assert.equal(a.storage.written.length,count);
  a.items=[issue()];
  assert.deepEqual(states(a.scan()),['open']);
});

test('En almindelig synkronisering bevarer status. Erstatning og kildeimport genåbner den globalt',()=>{
  const a=client([issue(),other(),critical()]);
  good(a.act('approve'));
  good(a.act('defer',1,{until:tomorrow}));
  good(a.act('seen',2));
  const backup=a.doc();
  a.items=structuredClone(a.items);
  assert.deepEqual(states(a.scan()),['approved','deferred','seen']);
  assert.equal(a.storage.written.length,3);
  const reset=good(a.store.invalidate('Import af ældre kopi uden kontrolhistorik'));
  assert.equal(reset.history.filter(e=>e.action==='invalidate').length,3);
  assert.deepEqual(states(a.open().scan(a.items)),['open','open','open']);
  assert.deepEqual(states(a.store.restoreBackup(backup)),['open','open','open']);
  assert.equal(a.storage.written.length,4);
});

test('Også et arbejdsrum uden tidligere metadata afskærmes fra forældede godkendelser ved erstatning',()=>{
  const a=client(),b=client();
  const stale=good(a.scan()).issues[0];
  good(b.act('approve'));
  good(a.store.invalidate('Erstatning fra backup'));
  unavailable(a.store.act('approve',stale));
  const restored=good(a.store.restoreBackup(b.doc()));
  assert.deepEqual(states(restored),['open']);
  assert.equal(restored.history[0].action,'invalidate');
  assert.deepEqual(states(b.store.restoreBackup(a.doc())),['open']);
  good(a.act('approve'));
  assert.deepEqual(states(b.store.restoreBackup(a.doc())),['approved']);
});

test('Erstatning skriver kun en midlertidig markør ved eksisterende historik',()=>{
  const c=client();
  assert.deepEqual(c.store.prepareReplace(),{ok:true,token:null});
  assert.deepEqual(c.storage.written,[]);
  good(c.act('approve'));
  const guard=good(c.store.prepareReplace());
  assert.equal(c.storage.data.get(c.store.pendingKey),guard.token);
  assert.equal(c.scan().pendingReplace,true);
  unavailable(c.open().cancelReplace(guard.token));
  unavailable(c.store.cancelReplace('forkert'));
  good(c.store.cancelReplace(guard.token));
  assert.deepEqual(states(c.scan()),['approved']);
  const next=good(c.store.prepareReplace());
  good(c.store.invalidate('Erstatning',next.token));
  assert.deepEqual(states(c.scan()),['open']);
  assert.equal(c.scan().history[0].reason,'Erstatning');
});

test('Fuldt lager før en erstatning afviser klargøringen og bevarer den tidligere vurdering',()=>{
  const c=client();
  good(c.act('approve'));
  c.storage.setItem=()=>{throw Error('fuldt');};
  unavailable(c.store.prepareReplace());
  assert.deepEqual(states(c.open().scan(c.items)),['approved']);
});

test('Forsinket afslutning i en anden fane kan hverken genåbne nyere godkendelser eller afslutte et nyt dataskift',()=>{
  const a=client(),b=client([issue()],a.storage);
  good(a.act('approve'));
  const first=good(a.store.prepareReplace());
  const shown=b.scan();
  assert.equal(shown.pendingToken,first.token);
  good(a.store.invalidate('Afslutning i første fane',first.token));
  good(a.act('approve'));
  const count=a.storage.written.length;
  const stale=b.store.invalidate('Gammelt valg',shown.pendingToken);
  unavailable(stale);
  assert.equal(stale.pendingReplace,false);
  assert.equal(a.storage.written.length,count);
  assert.deepEqual(states(b.scan()),['approved']);
  const second=good(a.store.prepareReplace());
  const mismatch=b.store.invalidate('Gammelt valg',shown.pendingToken);
  unavailable(mismatch);
  assert.equal(mismatch.pendingToken,second.token);
  assert.equal(a.storage.written.length,count+1);
  assert.equal(a.storage.data.get(a.store.pendingKey),second.token);
  good(b.store.invalidate('Afslut nyt dataskift',b.scan().pendingToken));
  assert.deepEqual(states(a.scan()),['open']);
});

test('Fuldt lager efter dataskift skjuler gamle godkendelser også efter genstart indtil sikker afslutning',()=>{
  const c=client();
  good(c.act('approve'));
  const old=c.doc();
  const guard=good(c.store.prepareReplace());
  const write=c.storage.setItem;
  c.storage.setItem=()=>{throw Error('fuldt');};
  const result=c.store.invalidate('Erstatning',guard.token);
  unavailable(result);
  assert.equal(result.pendingReplace,true);
  c.store=c.open();
  unavailable(c.scan());
  assert.equal(c.scan().pendingReplace,true);
  assert.throws(()=>c.doc());
  unavailable(c.store.restoreBackup(old));
  unavailable(c.store.prepareReplace());
  c.storage.setItem=write;
  good(c.store.invalidate('Afslut afbrudt erstatning'));
  assert.deepEqual(states(c.scan()),['open']);
  assert.deepEqual(states(c.store.restoreBackup(old)),['open']);
  assert.equal(c.doc().invalidations.length,1);
});

test('Hvis afsluttende markør ikke kan fjernes, er gentaget afslutning idempotent',()=>{
  const c=client();
  good(c.act('approve'));
  const guard=good(c.store.prepareReplace());
  const write=c.storage.setItem;
  c.storage.setItem=(key,value)=>{
    if(key===c.store.pendingKey)throw Error('fuldt');
    write(key,value);
  };
  unavailable(c.store.invalidate('Erstatning',guard.token));
  const durable=c.storage.data.get(c.store.key);
  assert.equal(c.open().scan(c.items).pendingReplace,true);
  c.storage.setItem=write;
  good(c.open().invalidate());
  assert.equal(c.storage.data.get(c.store.key),durable);
  assert.equal(c.doc().events.filter(e=>e.action==='invalidate').length,1);
  assert.deepEqual(states(c.scan()),['open']);
});

test('Kopier med tidligere fingeraftryk eller slettet kilde genbruger ingen godkendelser',()=>{
  const a=client(), b=client([issue({fingerprint:'ny'})]), c=client([]);
  good(a.act('approve'));
  assert.deepEqual(states(b.store.restoreBackup(a.doc())),['open']);
  const deleted=good(c.store.restoreBackup(a.doc()));
  assert.equal(deleted.history[0].to,'resolved');
  c.items=[issue()];
  assert.deepEqual(states(c.scan()),['open']);
});

test('5.000 kontroller giver nul skrivninger frem til brugerens første beslutning',()=>{
  const c=client(Array.from({length:5000},(_,i)=>issue({issueKey:'job/'+i+'/REST',entryId:String(i)})));
  const list=good(c.scan()).issues;
  assert.equal(list.length,5000);
  assert.equal(new Set(list.map(e=>e.reviewId)).size,5000);
  assert.equal(c.storage.written.length,0);
  good(c.store.act('approve',list.slice(0,12)));
  const result=good(c.scan());
  assert.equal(result.issues.filter(e=>e.status==='approved').length,12);
  assert.equal(result.history.length,12);
  assert.equal(c.storage.written.length,1);
});
