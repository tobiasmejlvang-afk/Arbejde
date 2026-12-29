// Separate from the application state. All I/O uses just the review key and an
// explicitly supplied storage adapter. No entry, payroll or cloud write path.
const FORMAT='arbejde.review';
const VERSION=1;
const INVALID='Kontrolhistorikken er beskadiget eller fra en anden version. Den er ikke overskrevet.';
const STALE='Kontrolgrundlaget er ændret. Åbn problemet igen, før du fortsætter.';
const UNAVAILABLE='Kontrolstatus er utilgængelig. Kontrollér browserens lagerplads og adgang til lokale data.';
const PENDING='En erstatning af arbejdsrummet blev afbrudt. Afslut den tidligere kontrolstatus, før du fortsætter.';
const OPTIONS={timeZone:'Europe/Copenhagen',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
const danishClock=new Intl.DateTimeFormat('sv-SE',OPTIONS);
const transitions={
  approve:['approved','Advarslen er vurderet og godkendt.'],
  seen:['seen','Fejlen er set og skal stadig rettes.'],
  defer:['deferred','Gennemgangen er udsat.'],
  reopen:['open','Åbnet igen efter eget valg.'],
  resolve:['resolved','Problemet findes ikke længere ved kontrol.'],
  expire:['open','Fristen for gennemgang er nået.'],
  change:['open','Kontrolgrundlaget er ændret, eller problemet er opstået igen.'],
  conflict:['open','Flere samtidige vurderinger kræver ny kontrol.'],
  invalidate:['open','Arbejdsrummet er erstattet. Vurder problemet igen.']
};
const manual=['approve','seen','defer','reopen'];
const basis=['issueKey','issueCode','entryId','jobId','date','normalDate','severity','fingerprint','ruleVersion','canApprove','provisional'];
const eventKeys=[...basis,'reviewId','title','issueReason','eventId','parents','epoch','at','action','from','to','reason','note','until'];
// Existing 3.5.6 events have no type. Keep their original shape on merge.
const typedEventKeys=[...eventKeys,'type'];
const entryTypes=new Set(['work','off','holiday','freeHoliday','sick','absence']);
const docKeys=['format','version','workspaceKey','invalidations','events'];
function check(condition,message=INVALID){
  if(!condition)throw Object.assign(new Error(message),{reviewError:true});
}
function string(v,max=256,min=1){return typeof v==='string'&&v.length>=min&&v.length<=max&&!v.includes('\0');}
function shape(v,keys){return v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));}
function same(a,b){return basis.every(field=>a[field]===b[field]);}
function validDate(date){
  return typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date;
}
function utc(value){
  return typeof value==='string'&&value.length===24&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
}
function iso(ms){return new Date(ms).toISOString();}
function localParts(ms){
  const {year,month,day,hour,minute}=Object.fromEntries(danishClock.formatToParts(ms).map(p=>[p.type,p.value]));
  return {date:year+'-'+month+'-'+day,hour:Number(hour),minute:Number(minute)};
}
function midnight(date){
  // Offset of Copenhagen at the target midnight, independent of the device zone.
  const time=Date.parse(date);
  const {hour,minute}=localParts(time);
  return time-(60*hour+minute)*60000;
}
export function reviewDeadline(choice,{now=Date.now(),date,nextPeriod}={}){
  const day=Date.parse(localParts(now).date);
  const shift=days=>iso(day+days*86400000).slice(0,10);
  if(choice==='later'){
    const later=Math.min(now+7200000,midnight(shift(1))-60000);
    check(later>now,'Der er ikke tid til udsættelse i dag. Vælg en anden frist.');
    return iso(later);
  }
  const target=choice==='tomorrow'?shift(1):choice==='3'?shift(3):choice==='7'?shift(7):
    choice==='nextPeriod'?nextPeriod:choice==='custom'?date:null;
  check(validDate(target)&&midnight(target)>now,'Vælg en gyldig fremtidig dato.');
  return iso(midnight(target));
}
function asDeadline(value,now){
  const fail='Vælg en gyldig fremtidig frist.';
  if(typeof value==='string'){
    check(validDate(value.slice(0,10))&&/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(value),fail);
    value=Date.parse(value);
  }
  check(Number.isSafeInteger(value)&&value>now&&value<=253402300799999,fail);
  return iso(value);
}
function uid(){
  const bytes=globalThis.crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
function validId(id){return typeof id==='string'&&/^[a-f0-9]{32}$/.test(id);}
function sortedIds(ids){return Array.isArray(ids)&&ids.every((id,i)=>validId(id)&&(!i||ids[i-1]<id));}
function statusOf(e){return e?.to||'open';}
function allowed(action,from,issue){
  switch(action){
    case 'approve': return issue.severity==='warning'&&issue.canApprove===true&&['open','deferred'].includes(from);
    case 'defer': return issue.severity==='warning'&&from==='open';
    case 'seen': return issue.severity==='critical'&&from==='open';
    case 'reopen': return ['approved','deferred','seen'].includes(from);
    case 'expire': return from==='deferred';
    case 'resolve': return from!=='resolved';
    case 'invalidate': return ['approved','deferred','seen'].includes(from);
    case 'change': case 'conflict': return from!=='open';
    default: return false;
  }
}
function validateBasis(item){
  const critical=item.severity==='critical';
  check(string(item.issueKey,4096)&&string(item.issueCode)&&string(item.fingerprint)&&string(item.ruleVersion));
  check(string(item.entryId,1024,critical?0:1)&&string(item.jobId,1024,critical?0:1));
  for(const date of [item.date,item.normalDate])check(validDate(date)||(critical&&date===''));
  check(['warning','critical','info'].includes(item.severity)&&typeof item.canApprove==='boolean'&&typeof item.provisional==='boolean');
  check(!item.canApprove||item.severity==='warning');
}
function metadata(issue){
  // Explicit allow-list. Never copy an entry, source note, image or raw calculation.
  const item=Object.fromEntries(basis.map(k=>[k,issue[k]]));
  if (entryTypes.has(issue.type)) item.type=issue.type;
  item.canApprove=issue.canApprove===true;
  item.provisional=issue.provisional===true;
  validateBasis(item);
  check(string(issue.title,2048)&&string(issue.reason,8192));
  return {...item,reviewId:'review:'+item.issueKey,title:issue.title,issueReason:issue.reason};
}
function selectEvent(heads){
  // When parallel heads disagree, record the transition from a non-open
  // decision. Never let a client clock choose the winning approval.
  return heads.find(e=>e.to!=='open')||heads[0];
}
function validateEvent(e,events,invalidations){
  check((shape(e,eventKeys)||(shape(e,typedEventKeys)&&entryTypes.has(e.type)))&&validId(e.eventId)&&!events.has(e.eventId)&&sortedIds(e.parents));
  validateBasis(e);
  check(e.reviewId==='review:'+e.issueKey&&string(e.title,2048)&&string(e.issueReason,8192));
  check(string(e.reason,2048)&&string(e.note,2000,0)&&utc(e.at));
  check(sortedIds(e.epoch)&&e.epoch.every(id=>invalidations.has(id)));
  const parents=e.parents.map(id=>events.get(id));
  check(parents.every(p=>p&&p.issueKey===e.issueKey&&p.epoch.every(id=>e.epoch.includes(id))));
  const prior=selectEvent(parents);
  check(e.from===statusOf(prior)&&allowed(e.action,e.from,e)&&e.to===transitions[e.action][0]);
  check(e.action==='defer'?utc(e.until)&&e.until>e.at:e.until===null);
  if(e.action==='conflict')check(parents.length>1);
  if(e.action==='expire')check(prior.until<=e.at);
  if(e.action==='change')check(prior.to==='resolved'||!same(prior,e));
  if(manual.includes(e.action)&&['approved','seen','deferred'].includes(e.from))check(same(prior,e));
}
function validateDocument(doc,workspaceKey){
  check(shape(doc,docKeys)&&doc.format===FORMAT&&doc.version===VERSION&&sortedIds(doc.invalidations)&&Array.isArray(doc.events));
  check(doc.workspaceKey===workspaceKey,'Kontrolkopien tilhører et andet arbejdsrum.');
  const invalidations=new Set(doc.invalidations), events=new Map();
  for(const event of doc.events){
    validateEvent(event,events,invalidations);
    events.set(event.eventId,event);
  }
  return doc;
}
function empty(workspaceKey){return {format:FORMAT,version:VERSION,workspaceKey,invalidations:[],events:[]};}
function merge(doc,other){
  const known=new Map(doc.events.map(e=>[e.eventId,e]));
  doc.invalidations=[...new Set([...doc.invalidations,...other.invalidations])].sort();
  for(const e of other.events){
    const prior=known.get(e.eventId);
    if(prior)check(typedEventKeys.every(k=>JSON.stringify(prior[k])===JSON.stringify(e[k])),'To forskellige hændelser har samme ID. Kopien kan ikke flettes.');
    else doc.events.push(e);
  }
}
function makeIndex(doc){
  const heads=new Map();
  function add(event){
    const key=event.issueKey;
    if(!heads.has(key))heads.set(key,new Map());
    const set=heads.get(key);
    for(const id of event.parents)set.delete(id);
    set.set(event.eventId,event);
  }
  for(const e of doc.events)add(e);
  function get(key){
    const set=heads.get(key);
    const parents=set?[...set.keys()].sort():[];
    const tips=parents.map(id=>set.get(id));
    const last=selectEvent(tips);
    // Independent clients may both observe the same deletion or reopening.
    // These are compatible and must not trigger an endless merge/resolve loop.
    const conflict=tips.length>1&&!tips.every(e=>e.to==='open')&&!tips.every(e=>e.to==='resolved');
    const revision=JSON.stringify([doc.workspaceKey,doc.invalidations,parents]);
    return {last,parents,revision,status:statusOf(last),conflict};
  }
  return {add,get,keys:()=>heads.keys()};
}
function fail(error){
  return {ok:false,error:error?.reviewError?error.message:UNAVAILABLE,pendingReplace:error?.message===PENDING,issues:[],history:[],checkedAt:null,nextDue:null};
}

export function createReviewStore({storage,workspaceKey,isCurrent=()=>true,sourceCurrent=isCurrent,getIssues,now=Date.now}){
  const key=FORMAT+'.v'+VERSION+':'+workspaceKey;
  const pendingKey=FORMAT+'.replace.v'+VERSION+':'+workspaceKey;
  let ownedToken=null, previousGuard=null;
  function archive(slot,raw,token){
    const backup=slot+'.damaged.'+token;
    const prior=storage.getItem(backup);
    if(prior===null)storage.setItem(backup,raw);
    check(storage.getItem(backup)===raw,UNAVAILABLE);
  }
  function pending(){
    const token=storage.getItem(pendingKey);
    check(token===null||token===''||validId(token),PENDING);
    return token||null;
  }
  // The source and review documents cannot be written in one localStorage
  // transaction. Persist a guard before replacement. Never display approvals
  // again until the corresponding invalidation is durable.
  function prepareReplace({recover=false}={}){
    try{
      check(string(workspaceKey,2048),UNAVAILABLE);
      const prior=storage.getItem(pendingKey)||null;
      check(!prior||recover,PENDING);
      check(sourceCurrent(),STALE);
      if(!prior&&storage.getItem(key)===null)return {ok:true,token:null};
      const token=uid();
      if(prior&&!validId(prior))archive(pendingKey,prior,token);
      check(sourceCurrent()&&(storage.getItem(pendingKey)||null)===prior,STALE);
      storage.setItem(pendingKey,token);
      check(pending()===token,PENDING);
      ownedToken=token;previousGuard=prior;
      return {ok:true,token};
    }catch(error){return fail(error);}
  }
  function clearPending(token){
    check(token&&pending()===token,PENDING);
    if(storage.removeItem)storage.removeItem(pendingKey);
    else storage.setItem(pendingKey,'');
    check(!pending(),PENDING);
    ownedToken=previousGuard=null;
  }
  function cancelReplace(token){
    try{
      if(token===null)return {ok:true};
      // The persisted bytes can be unchanged even while the workspace is
      // unreadable. Cancelling our own marker needs no access to approvals.
      check(token&&token===ownedToken&&sourceCurrent()&&pending()===token,PENDING);
      if(previousGuard){
        storage.setItem(pendingKey,previousGuard);
        check(storage.getItem(pendingKey)===previousGuard,PENDING);
        ownedToken=previousGuard=null;
      }else clearPending(token);
      return {ok:true};
    }catch(error){return fail(error);}
  }
  function read(raw=storage.getItem(key)){
    check(string(workspaceKey,2048),UNAVAILABLE);
    if(raw===null)return {raw,doc:empty(workspaceKey)};
    check(typeof raw==='string');
    let doc;
    try{doc=JSON.parse(raw);}catch{check(false);}
    check(doc&&typeof doc==='object'&&Array.isArray(doc.events)&&doc.events.every(e=>e&&typeof e==='object'));
    return {raw,doc:validateDocument(doc,workspaceKey)};
  }
  function run(opts){
    let guard=null;
    try{
      guard=pending();
      check(!guard||opts.invalidate,PENDING);
      if(opts.token!==undefined)check(opts.token===guard,STALE);
      check(isCurrent(),STALE);
      const raw=storage.getItem(key);
      let doc;
      try{({doc}=read(raw));}
      catch(error){
        // Only a confirmed recovery may replace unreadable history. Never
        // assume that a failed storage read means the journal was empty.
        if(!opts.recover||!opts.invalidate||!guard||!error?.reviewError)throw error;
        check(typeof raw==='string'&&storage.getItem(key)===raw&&pending()===guard&&isCurrent(),STALE);
        archive(key,raw,guard);
        doc=empty(workspaceKey);
      }
      const count=doc.events.length, epochCount=doc.invalidations.length;
      if(opts.merge)merge(doc,validateDocument(opts.merge,workspaceKey));
      if(opts.invalidate&&!doc.invalidations.includes(guard))doc.invalidations=[...doc.invalidations,guard||uid()].sort();
      const time=now(), at=iso(time);
      const index=makeIndex(doc);
      const list=opts.invalidate?[]:opts.scan?opts.issues:getIssues();
      check(Array.isArray(list),UNAVAILABLE);
      const current=new Map();
      for(const issue of list){
        const meta=metadata(issue);
        check(!current.has(meta.issueKey),'Flere problemer har samme identitet. Kontrollér registreringerne.');
        current.set(meta.issueKey,meta);
      }
      function record(item,action,options={}){
        const {parents,status}=index.get(item.issueKey);
        const [to,reason]=transitions[action];
        check(allowed(action,status,item),'Handlingen er ikke tilladt for denne kontrolstatus.');
        const event={
          ...metadata({...item,reason:item.issueReason}),
          eventId:uid(),parents,epoch:doc.invalidations,at,action,from:status,to,
          reason:options.reason??reason,note:options.note??'',until:options.until??null
        };
        doc.events.push(event);
        index.add(event);
      }
      for(const issueKey of index.keys()){
        const {last,conflict,status}=index.get(issueKey);
        const fresh=current.get(issueKey);
        if(conflict)record(fresh||last,'conflict');
        else if(['approved','seen','deferred'].includes(status)&&last.epoch.length!==doc.invalidations.length){
          record(last,'invalidate',{reason:opts.invalidate||transitions.invalidate[1]});
        }
        if(opts.invalidate)continue;
        const head=index.get(issueKey);
        if(!fresh){
          if(head.status!=='resolved')record(head.last,'resolve');
        }else if(head.status==='resolved'||(head.status!=='open'&&!same(head.last,fresh)))record(fresh,'change');
        else if(head.status==='deferred'&&head.last.until<=at)record(fresh,'expire');
      }
      if(opts.act){
        const {action,selected,note,until}=opts;
        check(manual.includes(action)&&selected.length>0&&(selected.length===1||action==='approve'),'Vælg en gyldig handling.');
        check(string(note,2000,0),'Bemærkningen må højst være 2.000 tegn.');
        const deadline=action==='defer'?asDeadline(until,time):null;
        const seen=new Set();
        for(const issue of selected){
          const item=current.get(issue.issueKey);
          const head=index.get(issue.issueKey);
          check(item&&!seen.has(item.issueKey)&&same(metadata(issue),item)&&issue.reviewRevision===head.revision&&issue.status===head.status,STALE);
          seen.add(item.issueKey);
          record(item,action,{note:note.trim(),until:deadline});
        }
      }
      check(pending()===guard,PENDING);
      check(isCurrent()&&storage.getItem(key)===raw,STALE);
      if(doc.events.length!==count||doc.invalidations.length!==epochCount){
        validateDocument(doc,workspaceKey);
        const next=JSON.stringify(doc);
        check(pending()===guard,PENDING);
        check(isCurrent()&&storage.getItem(key)===raw,STALE);
        storage.setItem(key,next);
        check(storage.getItem(key)===next&&isCurrent(),STALE);
      }
      if(guard)clearPending(guard);
      else check(!pending(),PENDING);
      let nextDue=null;
      const issues=list.map(issue=>{
        const {last,status,revision}=index.get(issue.issueKey);
        const until=last?.until??null;
        if(until&&(!nextDue||until<nextDue))nextDue=until;
        return {...issue,status,reviewId:current.get(issue.issueKey).reviewId,reviewRevision:revision,note:last?.note||'',until};
      });
      const history=doc.events.reverse().sort((a,b)=>a.at===b.at?0:a.at>b.at?-1:1);
      return {ok:true,error:'',issues,history,nextDue,checkedAt:at};
    }catch(error){
      const failed=fail(error);
      if(guard)return {...failed,pendingReplace:true,pendingToken:guard};
      if(error?.reviewError&&(error.message===PENDING||error.message===INVALID||error.message==='Kontrolkopien tilhører et andet arbejdsrum.'))failed.repairable=true;
      return failed;
    }
  }
  function restoreBackup(backup){
    try{
      const copy=JSON.parse(JSON.stringify(backup));
      check(copy);
      return run({merge:copy});
    }catch(error){return fail(error);}
  }
  return {
    key,pendingKey,prepareReplace,cancelReplace,
    scan:issues=>run({scan:true,issues}),
    act:(action,issue,{note='',until}={})=>run({act:true,action,selected:Array.isArray(issue)?issue:[issue],note,until}),
    invalidate:(reason=transitions.invalidate[1],token,{recover=false}={})=>run({invalidate:reason||transitions.invalidate[1],token,recover}),
    prepareRepair(){
      const marker=storage.getItem(pendingKey),raw=storage.getItem(key);
      return ()=>{
        try{
          check(isCurrent()&&storage.getItem(pendingKey)===marker&&storage.getItem(key)===raw,STALE);
          const guard=prepareReplace({recover:true});
          if(!guard.ok)return guard;
          return run({invalidate:transitions.invalidate[1],token:guard.token,recover:true});
        }catch(error){return fail(error);}
      };
    },
    exportBackup(){check(!pending(),PENDING);return read().doc;},
    restoreBackup,
    mergeEvent(raw){
      try{
        if(raw===null||storage.getItem(key)===raw)return run({});
        return restoreBackup(JSON.parse(raw));
      }catch(error){return fail(error);}
    }
  };
}
