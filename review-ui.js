import {addDays,payPeriod,money,todayISO,calculateAll} from './domain.js';
import {reviewIssues} from './review-issues.js';
import {createReviewStore,reviewDeadline} from './review-store.js';
import {totals,registrationGroups,active,filterReview,initialFilters} from './review-view.js';
import {explanation} from './payroll-ui.js';
import {brandArt} from './experience.js';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const time=n=>Math.floor(n/60)+' t '+String(n%60).padStart(2,'0')+' min';
const localDate={timeZone:'Europe/Copenhagen',day:'numeric',month:'long',year:'numeric'};
const shortDate=new Intl.DateTimeFormat('da-DK',localDate);
const fullDate=new Intl.DateTimeFormat('da-DK',{...localDate,weekday:'long'});
const dateText=(iso,long=false)=>{
 const s=(long?fullDate:shortDate).format(new Date(iso+'T12:00Z'));
 return s[0].toLocaleUpperCase('da-DK')+s.slice(1).replace(' den ',' ');
};
const localStamp=new Intl.DateTimeFormat('da-DK',{timeZone:'Europe/Copenhagen',dateStyle:'short',timeStyle:'short'});
const stamp=t=>localStamp.format(new Date(t));
const count=(n,s,p)=>n+' '+(n===1?s:p);
const codes={open:'Kræver kontrol',seen:'Set · stadig aktiv',approved:'Manuelt godkendt',deferred:'Udskudt',resolved:'Løst',new:'Ny',none:'Ny'};
const severity={warning:'Advarsel',critical:'Kritisk fejl',info:'Information'};
const names={approve:'Godkendt',defer:'Udskudt',seen:'Set',reopen:'Genåbnet',resolve:'Løst',expire:'Frist nået',change:'Grundlag ændret',conflict:'Konflikt',invalidate:'Tidligere kontrol afsluttet'};
const shape={back:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',down:'M5 9l7 7 7-7',up:'M5 15l7-7 7 7',filter:'M2 6h12m5 0h3M2 18h3m5 0h12M19 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M10 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0',clock:'M12 6v6l4 2 M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',calendar:'M4 5h16q2 0 2 2v13q0 2-2 2H4q-2 0-2-2V7q0-2 2-2zm3-3v6m10-6v6M2 11h20'};
function icon(name,size=20){
 const shield=name==='alert'||name==='shield',line=shape[name];
 const path=shield?'M12 2L21 5v6q0 7-9 11Q3 18 3 11V5z':'';
 const mark=name==='good'||name==='shield'?'M7.5 12l3.2 3.2 6.2-6.3':name==='info'?'M12 7v.25m0 4v5':'M12 7v6m0 3v.2';
 return `<svg class="rv-icon rv-${line?'glyph-'+name:name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${line?`<path d="${line}"/>`:`${shield?`<path d="${path}" fill="url(#rv-gold)" stroke="currentColor" stroke-width="1.7"/>`:`<circle cx="12" cy="12" r="10.6" stroke-width="1" fill="url(#rv-${name})"/>`}<path d="${mark}" stroke="${shield?'currentColor':'white'}"/>`}</svg>`;
}
export function reviewArt(){
 return '<svg aria-hidden="true" width="0" height="0" class="rv-defs"><defs>'+Object.entries({gold:['#ae5d07','#462309'],good:['#8bd154','#295c14'],error:['#fd584f','#9a1711'],info:['#6ab4ff','#22518f']}).map(([id,c])=>`<linearGradient id="rv-${id}" x2="0%" y2="100%"><stop stop-color="${c[0]}"/><stop offset="100%" stop-color="${c[1]}"/></linearGradient>`).join('')+'</defs></svg>';
}
export function workspaceClock(ctx){
 const t=ctx.isDemo?null:ctx.timer.snapshot(),show=ctx.state.settings.preferences?.showTimer!==false;
 const minutes=Math.round(ctx.calcs.reduce((n,r)=>n+(r.entry.date===todayISO()?r.actualHours*60:0),0));
 const title=!t?'Arbejdstid i dag':t.status==='paused'?'Arbejdsdag på pause':t.status==='stopped'?'Klar til at gemme':'Timeren kører';
 return `<section class="rv-work"><h2><i></i>Dit personlige arbejdsrum</h2><div><span class="rv-dial">${brandArt('time')}</span><div><span>${title}</span>${t?'<b data-timer-elapsed></b>':`<b>${time(minutes)}</b>`}
 <button class="rv-btn" ${t||!show||ctx.isDemo?'data-nav="daglig"':'data-timer-action="start"'}>${t?'Åbn arbejdsdag':!show||ctx.isDemo?'Se arbejdsdag':'Start timer'}</button></div></div></section>`;
}
function btn(action,text,cls='',attrs=''){return `<button type="button" class="rv-btn ${cls}" data-rv="${action}" ${attrs}>${text}</button>`}
const issueLabel=i=>i.severity==='critical'?'Kritisk fejl':i.status==='open'?(i.severity==='info'?'Information':codes.open):codes[i.status];
const issueIcon=i=>i.severity==='critical'?'error':i.status==='approved'?'good':i.status==='deferred'?'clock':i.severity==='info'?'info':'alert';
const position=i=>`data-key="${esc(i.issueKey)}"`;
const statusClass=i=>i.severity==='critical'?'critical':i.status==='open'?(i.severity==='info'?'info':i.provisional?'provisional':'warning'):i.status;
const inMinutes=r=>Math.round((r.entry.extras||[]).reduce((n,x)=>n+x.minutes,0));
const safeClock=s=>s?esc(s.replace(':','.')):'—';
const jobLine=(e,j)=>[e.vehicle&&'Vogn '+e.vehicle,e.route&&(/^tur\b/i.test(e.route)?e.route:'Tur '+e.route)].filter(Boolean).join('  ·  ')||j?.name||'';
function details(i,r){
 const e=r.entry;
 const work=e.start&&e.end?safeClock(e.start)+' – '+safeClock(e.end):time(Math.round(60*r.actualHours));
 const extra=inMinutes(r);
 const summary=extra?['Ekstraarbejde',time(extra)]:['Berørt tid',i.minutes!=null?time(Math.round(i.minutes)):'Uafklaret'];
 return `<div class="rv-date">${dateText(i.date,true)}</div><div class="rv-route">${esc(jobLine(e,r.job))}</div>
 <div class="rv-hours"><div>Arbejdstid<b>${work}</b></div><div>${summary[0]}<b>${summary[1]}</b></div></div>`;
}
function card(i,r,expanded,id){
 const attrs=position(i),summary=`aria-expanded="${expanded}" aria-controls="rv-body-${id}" ${attrs}`;
 const head=expanded?`${icon(issueIcon(i),23)}<span>${issueLabel(i)}</span>${icon('up',18)}`:
 `${icon(active(i)&&i.severity==='warning'?'calendar':issueIcon(i),23)}<span><b>${dateText(i.date)}</b>${esc(i.title)}<small>${i.status==='deferred'?'Frist '+stamp(i.until):i.severity==='critical'?'Kritisk fejl':i.status==='approved'?'Manuelt godkendt':''}</small></span>${icon('right',17)}`;
 const approved=i.status==='approved',deferred=i.status==='deferred',critical=i.severity==='critical';
 const accept=critical?btn('seen',i.status==='seen'?'Set · stadig aktiv':'Set','',attrs):i.canApprove?btn('approve',icon('good',21)+' Godkend','',attrs):'';
 const edit=btn('edit',esc(i.action),'rv-primary',attrs);
 return `<article class="rv-card ${statusClass(i)} ${expanded?'expanded':''}">
 ${btn('toggle',head,'rv-head',summary+` aria-label="${esc(issueLabel(i)+' · '+dateText(i.date)+' · '+i.title)}"`)}
 <div id="rv-body-${id}" ${expanded?'':'hidden'}>${expanded?`<div class="rv-content">${details(i,r)}
 <h2>${esc(i.title)}</h2><p>${esc(i.question||i.reason)}</p>
 ${deferred?`<p>Udskudt til ${stamp(i.until)}</p>`:''}${i.note?`<p>Bemærkning · ${esc(i.note)}</p>`:''}
 ${btn('details','Vis beregning '+icon('right',15),'rv-link',attrs)}
 <div class="rv-actions">${approved||deferred?btn('reopen',approved?'Fortryd godkendelse':'Genåbn','rv-primary',attrs):edit+accept}</div>
 ${!approved&&!deferred&&!critical?btn('defer',icon('clock',17)+' Gennemgå senere','rv-later',attrs):''}
 </div>`:''}</div></article>`;
}
function historyCard(h,types){
 return `<article class="rv-history"><b>${esc(names[h.action]||h.action)} · ${esc(h.title||h.issueCode)}</b>
 <p>${esc(types[h.type]||'Type ikke gemt')} · ${dateText(h.normalDate||h.date)} · ${esc(codes[h.from]||h.from||'Ny')} → ${esc(codes[h.to]||h.to)}</p>
 <p>${esc(h.reason||h.issueReason)}${h.note?' · '+esc(h.note):''}</p>
 <small>${stamp(h.at)}${h.until?' · Frist '+stamp(h.until):''}</small></article>`;
}

function summaryText(c){
 return [count(c.warnings,'advarsel','advarsler'),count(c.errors,'kritisk fejl','kritiske fejl'),c.info?c.info+' til information':''].filter(Boolean).join('  ·  ');
}
const option=(key,text,cur)=>`<option value="${esc(key)}" ${cur===key?'selected':''}>${esc(text)}</option>`;
function filtersForm(f,list,ctx){
 const statuses={active:'Alle aktive',open:codes.open,seen:codes.seen,approved:codes.approved,deferred:codes.deferred};
 if(list===ctx.reviewReport.history)statuses.resolved=codes.resolved;
 const select=(k,label,options,all='Alle')=>`<label class="field">${label}<select name="${k}">${all?option('',all,f[k]):''}${Object.entries(options).map(([v,l])=>option(v,l,f[k])).join('')}</select></label>`;
 const input=(key,label,type='text',attrs='')=>`<label class="field">${label}<input name="${key}" type="${type}" value="${esc(f[key])}" ${attrs}></label>`;
 return `<div class="form-grid">${input('q','Søg','search','maxlength="200"')}
 ${select('sort','Sortering',{desc:'Nyeste først',asc:'Ældste først',severity:'Mest alvorlige først'},'')}
 ${select('status','Status',statuses)}
 ${select('severity','Alvor',severity)}${select('job','Job',Object.fromEntries(ctx.state.jobs.map(j=>[j.id,j.name])))}
 ${select('type','Registreringstype',ctx.types)}${select('problem','Problem',Object.fromEntries(list.map(i=>[i.issueCode,i.title])))}
 ${input('date','Startdato','date')}${input('week','ISO-uge','week','placeholder="2026-W46" pattern="[0-9]{4}-W[0-9]{2}"')}
 ${input('month','Måned','month')}${input('year','År','number','min="1" max="9999"')}
 ${input('period','Lønperiode med datoen','date')}</div>`;
}

function consequence(i,row){
 const a=Math.round(row.overtimeTier1Hours*60),b=Math.round(row.overtimeTier2Hours*60);
 return `<div class="rv-preview"><strong>${dateText(i.date)} · ${esc(i.title)}</strong>
 <p>${esc(i.reason)}</p><p>${esc(row.job.name)} · ${time(Math.round(row.actualHours*60))} arbejdet · ${i.minutes??'Ukendt antal'} min. berørt</p>
 <p>${row.job.overtimeRule==='atlFixed'?'ATL':'Manuel'} · ${row.entry.overtimeBasis==='actualStart'?'Faktisk start og dagsnorm':row.entry.normalStart&&row.entry.normalEnd?'Aftalt mødetid og sluttid':'Kontrollér beregningsgrundlag'}</p>
 <p>Sats 1 · ${a} min. &nbsp; Sats 2 · ${b} min.</p>
 <b>${row.rateMissing?'Nødvendig lønsats mangler':(i.provisional?'Foreløbig brutto':'Brutto')+' · '+money(row.grossPay)}</b></div>`;
}
const unavailable=error=>({ok:false,issues:[],history:[],error:error||'Kontrolstatus kunne ikke indlæses.'});
export function createReviewUI({getContext,workspace,storage,available,sourceCurrent=available,openJob,onRule,fail}){
 let store,key,report,counts,controlError='',byKey,rows,jobs,expiry;
 let group='',sourceDetails=[],sourceView='',sourceControls=[];
 let tab='active',filters=initialFilters(),openKey=null,expanded=false,origin='overblik',scroll=0,originFocus='',nextFocus='',returning=false;
 const demo=new Map(),mem={getItem:k=>demo.get(k)??null,setItem:(k,v)=>demo.set(k,v)};
 function reset(){
   group='';sourceDetails=[];sourceView='';sourceControls=[];tab='active';filters=initialFilters();openKey=null;expanded=false;origin='overblik';scroll=0;returning=false;originFocus='';nextFocus='';
 }
 function ensure(){
   const current=workspace();
   if(store&&key===current)return;
   key=current;controlError='';reset();
   store=createReviewStore({storage:getContext().isDemo?mem:storage,workspaceKey:key,
     isCurrent:()=>current===workspace()&&available(),
     sourceCurrent:()=>current===workspace()&&sourceCurrent(),
     getIssues:()=>{const {state}=getContext();return reviewIssues(state,calculateAll(state))}});
 }
 function refresh(){
   const ctx=getContext();
   clearTimeout(expiry);
   try{
     ensure();
     rows=new Map(ctx.calcs.map(r=>[r.entry.id,r]));
     jobs=new Map(ctx.state.jobs.map(j=>[j.id,j]));
     report=!available()?unavailable():store.scan(reviewIssues(ctx.state,ctx.calcs));
     if(controlError&&!report.pendingReplace)report=unavailable(controlError);
     if(report.nextDue)expiry=setTimeout(due,Math.max(100,Math.min(2147483600,Date.parse(report.nextDue)-Date.now()+50)));
   }catch{report=unavailable()}
   byKey=new Map(report.issues.map(i=>[i.issueKey,i]));
   counts=totals(report.issues,ctx.state.entries.length);
   return report;
 }
 function due(){
   if(report?.nextDue&&Date.parse(report.nextDue)<=Date.now())getContext().render();
   else if(report?.nextDue){clearTimeout(expiry);expiry=setTimeout(due,Math.min(2147483600,Date.parse(report.nextDue)-Date.now()+50))}
 }
 function shortcut(text='Kontrolcenter'){
   return btn('open',icon('shield',21)+text+icon('right',16),'rv-shortcut');
 }
 function banner(){
   if(!report.ok)return `<div class="rv-unavailable" role="alert">Kontrol utilgængelig · ${esc(report.error)}${shortcut()}</div>`;
   const c=counts,waiting=report.issues.filter(i=>i.status==='deferred');
   if(!c.open)return waiting.length?btn('laterList',icon('clock')+count(waiting.length,'udskudt kontrol','udskudte kontroller'),'rv-shortcut'):'';
   if(!c.errors&&!report.issues.some(i=>active(i)&&jobs.get(i.jobId)?.payroll?.automation!=='manual'))return shortcut();
   const list=expanded?filterReview(report.issues,initialFilters(),rows,jobs):[];
   const title=count(c.open,'registrering','registreringer')+' kræver kontrol';
   return `<section class="rv-banner ${c.errors?'critical':''}" aria-label="Kontrol af registreringer">
   <div class="rv-banner-symbol">${icon(c.errors?'error':'alert',31)}</div><div class="rv-banner-main">
   ${btn('expand',`<strong>${title}</strong>${icon(expanded?'up':'down',18)}<span>${summaryText(c)}</span>`,'rv-expand',`aria-expanded="${expanded}" aria-controls="rv-dates"`)}
   ${btn('open','Åbn kontrolcenter '+icon('right',15),'rv-enter')}</div>
   <div id="rv-dates" ${expanded?'':'hidden'}>${expanded?list.map(i=>btn('direct',icon(issueIcon(i))+`<span>${dateText(i.date)} · ${esc(i.title)}</span>`+icon('right',15),'rv-direct',position(i))).join(''):''}</div></section>`;
 }
 function shown(){
   let items=tab==='history'?report.history:report.issues;
   if(group){
     const groups=registrationGroups(report.issues);
     items=items.filter(i=>groups.get(i.entryId)===group);
   }
   return filterReview(items,filters,rows,jobs,tab==='history');
 }
 function center(){
   const ctx=getContext(),c=counts,back=btn('back',icon('back',17)+esc(({overblik:'Overblik',daglig:'Arbejdstid',loen:'Løn',arbejde:'Registreringer',kalender:'Kalender',indstillinger:'Indstillinger'})[origin]||'Tilbage'),'rv-back');
   const head=`${back}<h1><span>${icon('shield',35)}</span>Kontrolcenter</h1>`;
   if(!report.ok)return `<section class="rv-center">${head}<p role="alert">Kontrol utilgængelig · ${esc(report.error)}</p>${report.repairable?btn('repair','Gendan kontrolstatus'):report.pendingReplace?btn('finish','Gennemgå afbrudt erstatning'):btn('run','Kør ny kontrol')}</section>`;
   const items=shown();
   if(tab!=='history'&&openKey!==''&&!items.some(i=>i.issueKey===openKey))openKey=items[0]?.issueKey??null;
   const tabs={active:'Til kontrol',approved:'Godkendte',history:'Historik'};
   const custom=group||Object.keys(filters).some(k=>filters[k]!==initialFilters()[k]&&k!=='status')||filters.status!==(tab==='approved'?'approved':tab==='history'?'':'active');
   return `<section class="rv-center">${head}
   <div class="rv-stats" role="group" aria-label="Kontrolstatus" aria-live="polite">
    ${btn('pending',icon('alert',23)+`<span>${c.pending} til kontrol</span>`)}
    ${btn('errors',icon('error',23)+`<span>${c.critical} fejl</span>`)}
    ${btn('approved',icon('good',23)+`<span>${c.approved} godkendt</span>`)}
   </div>
   <div class="rv-tools"><div role="tablist" aria-label="Kontrolcenter">${Object.entries(tabs).map(([k,label])=>btn('tab',label,'',`data-tab="${k}" id="rv-tab-${k}" role="tab" aria-controls="rv-list" aria-selected="${k===tab}" tabindex="${k===tab?0:-1}"`)).join('')}</div>
   ${btn('filter',icon('filter',19),'rv-filter','aria-label="Filtre og handlinger"')}</div>
   ${custom?btn('clear','Ryd filtre · '+items.length+' vist','rv-clear'):''}
   <div id="rv-list" role="tabpanel" aria-labelledby="rv-tab-${tab}">${items.map((i,n)=>tab==='history'?historyCard(i,ctx.types):card(i,rows.get(i.entryId),openKey===i.issueKey,n)).join('')||`<p class="rv-empty">${custom?'Ingen resultater.':tab==='history'?'Ingen kontrolhistorik endnu.':tab==='approved'?'Ingen godkendte problemer.':report.issues.some(i=>i.status==='deferred')?'Ingen aktive problemer. Der er udskudte kontroller.':'Ingen aktive problemer.'}</p>`}</div>
   ${tab==='active'&&filters.status==='active'&&report.issues.some(i=>i.status==='deferred')?btn('laterList',icon('clock')+'Vis udskudte kontroller','rv-shortcut'):''}</section>`;
 }

 function run(action,items,opts={}){
   const result=store.act(action,items,opts);
   if(!result.ok){getContext().render();return fail(result.error)}
   openKey=null;nextFocus='current';
   getContext().render();
   getContext().toast(({approve:'Kontrol godkendt',defer:'Kontrol udskudt',reopen:'Kontrol genåbnet',seen:'Fejlen er markeret som set og er stadig aktiv.'})[action]);
 }
 function showDetails(i){
   const r=rows.get(i.entryId);
   const ctx=getContext();
   let difference='';
   if(i.issueCode==='MANUAL_OVERTIME_DIFFERENCE'&&!r.rateMissing){
     const entry={...r.entry,overtimeMode:'auto'};
     delete entry.overtimeTier2Minutes;
     const automatic=calculateAll({...ctx.state,entries:ctx.state.entries.map(e=>e.id===entry.id?entry:e)}).find(x=>x.entry.id===entry.id);
     if(automatic&&!automatic.rateMissing)difference='<p>Automatisk sammenligning for vagten · '+Math.round(automatic.overtimeTier1Hours*60)+' min. på sats 1 og '+Math.round(automatic.overtimeTier2Hours*60)+' min. på sats 2. Den manuelle fordeling giver en forskel på '+Math.round((r.paidHours-automatic.paidHours)*60)+' betalte minutter og '+money(r.grossPay-automatic.grossPay)+' brutto.</p>';
   }
   ctx.modal('Beregning og grundlag',consequence(i,r)+difference+
     '<p>En kontrolkvittering ændrer hverken timer eller beløb. En eventuel forskel ved rettelse vises i formularen inden gemning.</p>'+
     explanation(r,true),()=>true,{submitLabel:'Luk'});
 }
 function approve(items){
   const batch=items.length>1;
   getContext().modal(batch?'Godkend valgte kontroller':'Godkend kontrol',
    '<p>Du kvitterer for den viste afvigelse og fordeling. Foreløbig løn forbliver foreløbig. Ingen satser, beløb eller minutter ændres.</p>'+
    items.map((i,n)=>`<section>${consequence(i,rows.get(i.entryId))}${batch?`<label class="check-field"><input type="checkbox" name="picked" value="${n}"> Godkend denne afvigelse</label>`:''}</section>`).join('')+
    '<label class="field">Bemærkning · valgfri<textarea name="note" maxlength="500"></textarea></label>',
    data=>{
      const selected=batch?data.getAll('picked').map(n=>items[Number(n)]):items;
      if(!selected.length)return fail('Vælg mindst én kontrol.');
      return run('approve',selected,{note:data.get('note')});
    },{submitLabel:batch?'Bekræft de valgte':'Bekræft godkendelse'});
 }
 function defer(i){
   const current=payPeriod(jobs.get(i.jobId),new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Copenhagen'}));
   const nextPeriod=addDays(current.end,1);
   getContext().modal('Gennemgå senere',`<p>${dateText(i.date)} · ${esc(i.title)}</p><label class="field">Genåbn
   <select name="choice"><option value="later">Senere i dag</option><option value="tomorrow">I morgen</option><option value="3">Om 3 dage</option><option value="7">Om 7 dage</option><option value="nextPeriod">Næste lønperiode · ${dateText(nextPeriod)}</option><option value="custom">Vælg dato</option></select></label>
   <label class="field" id="rv-custom" hidden>Dato<input type="date" name="deadline"></label><p class="muted">Fristen følger dansk tid. Beløbet er uændret.</p>`,
   d=>run('defer',i,{until:reviewDeadline(d.get('choice'),{date:d.get('deadline'),nextPeriod})}),{submitLabel:'Udsæt kontrol'});
   const choice=document.querySelector('#editor [name=choice]');
   choice.onchange=()=>{document.querySelector('#rv-custom').hidden=choice.value!=='custom'};
 }
 function choose(name,status,extra={}){
    group='';tab=name;filters={...initialFilters(),status,...extra};openKey=null;
 }
 function rememberSource(){
   const ctx=getContext();
   if(ctx.view==='kontrolcenter'||sourceView===ctx.view)return;
   origin=sourceView=ctx.view;scroll=window.scrollY;
   originFocus=document.activeElement?.dataset.rv||'open';
   sourceDetails=[...document.querySelectorAll('#main details')].map(d=>d.open);
   sourceControls=[...document.querySelectorAll('#main input[type=search][id]')].map(el=>[el.id,el.value]);
 }
 function navigateTo(i,later){
   const ctx=getContext();
   if(ctx.view!=='kontrolcenter'){
     rememberSource();
     originFocus=i?.issueKey||document.activeElement?.dataset.rv||'open';
   }
   choose('active',later?'deferred':'active');
   if(i){openKey=i.issueKey;nextFocus='direct'}
   if(ctx.view==='kontrolcenter')ctx.render();
   else ctx.navigate('kontrolcenter');
 }
 function showFilters(){
   const ctx=getContext(),c=counts;
   const confirmable=tab==='history'?[]:shown().filter(i=>i.canApprove&&i.status==='open');
   const history=tab==='history',list=history?report.history:report.issues;
   ctx.modal('Filtre og handlinger',
    `<div class="rv-summary"><b>Samlet status</b><p>${count(c.open,'aktiv registrering','aktive registreringer')} · ${summaryText(c)}</p>
    <p><span class="rv-clean">${icon('good',17)} ${c.clean} uden problemer</span> · ${c.approved} manuelt godkendt · ${count(report.issues.filter(i=>i.status==='deferred').length,'udskudt problem','udskudte problemer')}</p>
    <small>Seneste kontrol · ${stamp(report.checkedAt)}</small>
    <div>${btn('run','Kør ny kontrol')}${btn('laterList','Udskudte')}${btn('clear','Ryd filtre')}</div></div>`+
    filtersForm(filters,list,ctx)+
    `<div class="rv-more">${confirmable.length?btn('bulk','Vælg til godkendelse · '+confirmable.length):''}
     ${btn('backup','Eksportér kontrolhistorik')}${btn('restore','Indlæs kontrolhistorik')}</div>`,
    fd=>{
      group='';filters=Object.fromEntries(Object.keys(initialFilters()).map(k=>[k,String(fd.get(k)||'')]));
      if(!history)tab=filters.status==='approved'?'approved':'active';
      openKey=null;ctx.render();
    },{submitLabel:'Vis resultater'});
   const root=document.querySelector('#editor');
   root.querySelectorAll('[data-rv]').forEach(b=>b.onclick=()=>{
     const task=b.dataset.rv;
     if(task==='bulk')return approve(confirmable);
     if(task==='backup'){
       try{
         const url=URL.createObjectURL(new Blob([JSON.stringify(store.exportBackup())],{type:'application/json'}));
         const link=document.createElement('a');link.download='arbejde-kontrol-'+todayISO()+'.json';link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
       }catch{fail('Kontrolhistorikken kunne ikke eksporteres.')}
       return;
     }
     if(task==='restore'){
       const target=store;
       ctx.modal('Indlæs kontrolhistorik','<p>Flet en separat kontrolkopi fra samme arbejdsrum. Modstridende afgørelser kræver en ny kontrol. Registreringerne berøres ikke.</p><label class="field">Kontrolkopi<input type="file" accept=".json" name="backup" required></label>',async data=>{
         const file=data.get('backup');
         if(!file?.size||file.size>16*1024*1024)return fail('Vælg en kontrolkopi på op til 16 MB.');
         let copy;
         try{copy=JSON.parse(await file.text())}catch{return fail('Filen indeholder ikke en læsbar kontrolkopi.')}
         if(target!==store||!root.open||root.querySelector('[name=backup]')?.files[0]!==file)return false;
         const r=target.restoreBackup(copy);if(!r.ok)return fail(r.error);
         ctx.render();ctx.toast('Kontrolhistorikken er flettet.');
       },{submitLabel:'Bekræft fletning'});
       return;
     }
     ctx.closeModal();handle(b);
   });
 }
 function handle(b){
   const ctx=getContext(),{rv:task,key:id}=b.dataset,i=byKey.get(id);
   if(id&&!i)return ctx.toast('Kontrollen er ændret. Kør en ny kontrol.');
   switch(task){
     case 'open':return navigateTo();
     case 'direct':return navigateTo(i);
     case 'laterList':return navigateTo(null,true);
     case 'expand':expanded=!expanded;nextFocus='expand';break;
     case 'back':returning=true;return ctx.navigate(origin);
     case 'repair':{
       const target=store;
       let repair;
       try{repair=target.prepareRepair()}catch{return fail('Kontrolhistorikken kunne ikke læses. Prøv igen.')}
       return ctx.showConfirm('Gendan kontrolstatus?','Beskadigede kontroldata gemmes separat før ny kontrol. Tidligere kvitteringer afsluttes. Arbejdsregistreringerne ændres ikke.',()=>{
         if(target!==store)return fail('Kontrollen er ændret. Åbn den igen.');
         const result=repair();
         if(!result.ok)return fail(result.error);
         controlError='';ctx.render();
       });
     }
     case 'finish':{
       const target=store,token=report.pendingToken;
       return ctx.showConfirm('Afslut afbrudt erstatning','Tidligere kontrolkvitteringer afsluttes. Beskadiget historik gemmes separat. De aktuelle registreringer kontrolleres igen.',()=>{
       if(!token||target!==store)return fail('Kontrollen er ændret. Åbn den igen.');
       const result=target.invalidate('Afslut afbrudt erstatning',token,{recover:true});
       if(!result.ok)return fail(result.error);
       controlError='';ctx.render();
     });}
     case 'run':ctx.render();return ctx.toast(report.ok?'Kontrollen er opdateret.':report.error);
     case 'toggle':openKey=openKey===id?'':id;nextFocus=id;break;
     case 'errors':choose('active','active',{severity:'critical'});break;
     case 'pending':choose('active','active');group='pending';break;
     case 'approved':choose('approved','approved');group='approved';break;
     case 'clear':
     case 'tab':{
       const name=b.dataset.tab||tab;
       choose(name,name==='history'?'':name);
       nextFocus='tab';break;
     }
     case 'details':return showDetails(i);
     case 'edit':
       if(i.field==='shPercent')return onRule(i);
       if(i.scope==='job')return openJob(ctx,i);
       return ctx.openEntry(i.entryId,{},i);
     case 'approve':return approve([i]);
     case 'defer':return defer(i);
     case 'reopen':return run('reopen',i);
     case 'seen':if(i.status==='seen')return ctx.toast('Fejlen er stadig aktiv.');return run('seen',i);
     case 'filter':return showFilters();
     default:return;
   }
   ctx.render();
 }
 function bind(){
   const root=document.querySelector('#app');
   root.querySelectorAll('[data-rv]').forEach(b=>b.onclick=()=>handle(b));
   const tabs=[...root.querySelectorAll('[data-rv="tab"]')];
   tabs.forEach((b,i)=>b.onkeydown=e=>{
     const n=({Home:0,End:2,ArrowRight:(i+1)%3,ArrowLeft:(i+2)%3})[e.key];
     if(n!==undefined){e.preventDefault();tabs[n].click()}
   });
   const ctx=getContext(),focus=nextFocus;
   nextFocus='';
   if(ctx.view!=='kontrolcenter'&&(returning||ctx.view===origin&&originFocus)){
     returning=false;const from=originFocus;originFocus='';sourceView='';
     root.querySelectorAll('#main details').forEach((el,k)=>{if(k<sourceDetails.length)el.open=sourceDetails[k]});
     for(const [id,value] of sourceControls){
       const el=document.getElementById(id);
       if(el&&el.type==='search'&&el.value!==value){el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}))}
     }
     requestAnimationFrame(()=>{
       const el=[...root.querySelectorAll('[data-rv]')].find(x=>x.dataset.key===from||x.dataset.rv===from);
       el?.focus({preventScroll:true});window.scrollTo(0,scroll);
     });
   }else if(focus){
     const el=focus==='tab'?tabs.find(t=>t.dataset.tab===tab):focus==='expand'?root.querySelector('[data-rv=expand]'):
        (focus==='direct'||focus==='current'?root.querySelector('.expanded [data-rv=toggle]')||root.querySelector('[aria-selected=true]'):[...root.querySelectorAll('[data-rv=toggle]')].find(x=>x.dataset.key===focus));
     if(document.querySelector('#editor')?.open)requestAnimationFrame(()=>el?.focus({preventScroll:true}));
     else el?.focus({preventScroll:true});
     if(focus==='direct')requestAnimationFrame(()=>el?.closest('article')?.scrollIntoView({block:'start'}));
   }
 }
 return {refresh,banner,shortcut,center,bind,due,rememberSource,
   prepareReplace(options){ensure();return store.prepareReplace(options)},
   cancelReplace(token){return store.cancelReplace(token)},
   invalidate(reason,token,options){try{ensure();const result=store.invalidate(reason,token,options);controlError=result.error||''}catch{controlError='Tidligere kontrolstatus kunne ikke afsluttes.'}},
   changed(event){if(store&&event.key===store.pendingKey){if(!event.newValue)controlError='';getContext().render()}else if(store&&event.key===store.key){store.mergeEvent(event.newValue);getContext().render()}},
   get report(){return report}
 };
}
