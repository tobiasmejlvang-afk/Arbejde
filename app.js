import * as reviewEditor from './review-editor.js';
import {createReviewUI,reviewArt,workspaceClock} from './review-ui.js';
import {createCommute} from './commute-ui.js';
import {effectiveJob} from './payroll.js';
import {payrollWorkspace,bindPayroll,payAlerts,openReviewRules} from './payroll-ui.js';
import {todayISO,uid,emptyState,demoState,defaultJob,calculateAll,summarize,validateEntry,validateState,weekStart,addDays,monthRange,payPeriod,money,hours,dateLabel,isPlannedRestDay,dailyNorm} from './domain.js';
import {renderCalendar,renderJobs,editJob,renderWork,renderSettings,renderCreate,renderRoutes,bindPanels} from './panels.js';
import {brandArt,renderOverview,renderDailyWorkspace,renderWageWorkspace,renderAbsenceWorkspace,renderStatisticsWorkspace,renderExportWorkspace} from './experience.js';
import {renderDirectory,bindDirectory} from './directory-ui.js';
import {renderWasteCentres,bindWasteCentres} from './waste-centres-ui.js';
import {validateDirectory,mergeDirectoryState} from './directory-domain.js';
import {renderScheduleImport,bindScheduleImport,schedulePending} from './schedule-import-ui.js';
import {createTimerController} from './timer-controller.js';
import {routeYear,routeParity,routeDateHint} from './route-cycle.js';
import {createDataStore} from './data-store.js';
import {createCloudAccount} from './cloud-account.js';
import {bindEntryPhotos,copyWorkspacePhotos} from './photos.js';
import {registerUpdates,cacheVersion} from './pwa-update.js';
import {batchControls, batchFromForm, bindPauses, breakControls, showBatch, updateBatchControls, updatePauses} from './entry-batch.js';
import {plansForDate,entryForPlan,plannedEntryPreset,timerDraft,renderTimerHeader,renderDaySummary,renderDailyTools} from './daily-tools.js';

const KEY='arbejde.data.v1';
const escape = value => String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',clock:'M12 8v4l3 2 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',calendar:'M4 5h16v16H4z M4 10h16 M8 3v4 M16 3v4',work:'M3 7h18v14H3z M8 7V3h8v4 M3 12c6 4 12 4 18 0 M12 11v5',plus:'M12 5v14 M5 12h14',job:'M4 21V5h10v16 M14 10h6v11 M2 21h20 M8 8h2 M8 12h2 M8 16h2 M17 14h1 M17 18h1',settings:'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8 M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1z',arrow:'M5 12h14 M14 7l5 5-5 5',check:'M5 12l4 4L19 6',chevron:'M9 5l7 7-7 7',truck:'M2 5h12v12H2z M14 9h4l4 4v4h-8 M8 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0 M20 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0',wallet:'M3 6h17v15H3z M3 6l13-3v3 M15 11h6v5h-6z',download:'M12 3v12 M7 10l5 5 5-5 M4 17v4h16v-4',leaf:'M20 3C7 1 1 10 6 17c6 5 14-1 14-14z M4 21L15 9',edit:'M4 16L16 4l4 4L8 20H4z M13 7l4 4',close:'M6 6l12 12 M18 6L6 18',sun:'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2'};
const icon=(name,size=20)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]||paths.clock}"/></svg>`;
const types={work:'Arbejdsdag',sick:'Sygdom',off:'Fridag',holiday:'Ferie',freeHoliday:'Feriefridag',absence:'Fraværsdag'};
const schemes={'3':'3 dage · 12,33 t.','4':'4 dage · 9,25 t.','5':'5 dage · timeløn'};
const wastes=['Mad','Rest','Pap/Papir','Plast','Glas','Metal','Haveaffald','Storskrald'];
const nav=[['overblik','overview','Overblik'],['daglig','time','Arbejdstid'],['loen','pay','Løn'],['kalender','calendar','Kalender'],['arbejde','overview','Registreringer'],['befordring','vehicle','Befordringsfradrag'],['opret','job','Opret'],['job','job','Job & kontrakt'],['fravaer','absence','Fravær'],['vogntur','vehicle','Vogn & kollegaer'],['ture','vehicle','Ture'],['affaldscentre','vehicle','Affaldscentre'],['statistik','statistics','Statistik'],['planimport','calendar','Importér vagtplan'],['eksport','export','Eksport'],['indstillinger','settings','Indstillinger'],['kontrolcenter','pay','Kontrolcenter']];
let menuOpen=false,dataEpoch=0;
let storageProblem='',state=emptyState(),realState,demoMode=false,calcs=[],periodMode='month',periodDate=todayISO(),jobFilter='',calendarDate=todayISO(),view=location.hash.slice(1)||'overblik';
const storage={getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value),removeItem:key=>localStorage.removeItem(key)};
let workspaceKey=KEY,modalCleanup,cloudAccount;
const commute=createCommute(storage,()=>demoMode?'demo':workspaceKey);
let dataStore=createDataStore(storage,workspaceKey,{deferMigration:true});
state=dataStore.load();storageProblem=dataStore.error;
if(!location.hash)view=state.settings.preferences?.startupView||'overblik';
let pendingInstallPrompt=null,installedThisSession=false;
const app=document.querySelector('#app'),editor=document.querySelector('#editor');
function toast(message){const node=document.querySelector('#toast');node.textContent=message;node.classList.add('visible');clearTimeout(toast.timer);toast.timer=setTimeout(()=>node.classList.remove('visible'),4500);}
function workspaceTimer(key){return createTimerController({key,onChange:()=>render(),onError:message=>toast(message)});}
let timer=workspaceTimer('arbejde.timer.v1');
timer.reconcile(state.entries);
function rollbackDraft(){if(!dataStore.needsRecovery&&dataStore.isCurrent())storageProblem='';render();}
function save(options, next=state){
  // A failed removal must never reach the rendered model, journal or sync queue.
  if (!demoMode) {
    const result=dataStore.save(next,options);
    storageProblem=result.error||'';
    if (!result.ok) { toast(storageProblem); render(); return false; }
  }
  state=next;
  if (!demoMode) { timer.reconcile(state.entries); cloudAccount?.schedule(); }
  render();
  return true;
}
function downloadOriginalData(){
  const raw=dataStore.rawRecovery;if(raw===null)return;
  try{const url=URL.createObjectURL(new Blob([raw],{type:'application/json'}));const anchor=document.createElement('a');anchor.href=url;anchor.download='arbejde-oprindelige-data-'+todayISO()+'.json';document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('De oprindelige data er klargjort til download. Kontrollér browserens downloadliste.');}
  catch{toast('De oprindelige data kunne ikke downloades. Hold appen åben, og kontrollér browserens downloadindstillinger.');}
}
function navigate(page){menuOpen=false;closeModal();if(location.hash.slice(1)===page){view=page;render();}else location.hash=page;}
function closeModal(){
  modalCleanup?.();modalCleanup=undefined;
  if(editor.open){if(typeof editor.close==='function')editor.close();else editor.removeAttribute('open');}
  editor.replaceChildren();
}
function modal(title,html,onSubmit,{submitLabel='Gem ændringer',guardData=true}={}){
  closeModal();const openedEpoch=dataEpoch;
  editor.innerHTML=`<form id="modal-form"><div class="dialog-heading"><div><span class="section-label">ARBEJDE · TID & LØN</span><h2 id="dialog-title">${escape(title)}</h2></div><button type="button" class="icon-button" id="close-editor" aria-label="Luk">${icon('close')}</button></div><div class="dialog-body">${html}<div id="form-errors" role="alert" class="form-errors" hidden></div></div><div class="dialog-footer"><button class="button secondary" id="cancel-editor" type="button">Annuller</button><button class="button primary" type="submit">${icon('check',17)} ${escape(submitLabel)}</button></div></form>`;
  editor.querySelector('#close-editor').onclick=closeModal;editor.querySelector('#cancel-editor').onclick=closeModal;
  const form=editor.querySelector('form');let submitting=false;
  form.onsubmit=async event=>{
    event.preventDefault();if(submitting)return;
    if(guardData&&openedEpoch!==dataEpoch){formError('Oplysningerne er ændret, mens formularen var åben. Luk den og åbn den igen, så du arbejder med de nyeste data.');return;}
    submitting=true;const submit=form.querySelector('button[type="submit"]');if(submit)submit.disabled=true;
    try{const result=await onSubmit(new FormData(form));if(result!==false&&editor.querySelector('form')===form)closeModal();}
    catch(err){if(editor.querySelector('form')===form)formError(err.message||'Registreringen kunne ikke gemmes.');}
    finally{submitting=false;if(submit&&editor.querySelector('form')===form)submit.disabled=false;}
  };
  if(typeof editor.showModal==='function')editor.showModal();else editor.setAttribute('open','');
}
function formError(message){const node=editor.querySelector('#form-errors');if(node){node.hidden=false;node.textContent=message;node.scrollIntoView({block:'nearest'});}else toast(message);return false;}
function showConfirm(title,description,callback){modal(title,`<p class="muted">${escape(description)}</p>`,()=>callback(),{submitLabel:'Bekræft'});}
function ctx(){return {get state(){return state;},get needsRecovery(){return dataStore.needsRecovery||dataStore.readBlocked;},calcs,view,calendarDate,escape,save,saveRemoval:changes=>save(undefined,{...state,...changes}),navigate,openEntry,openPlannedEntry,timer,get isDemo(){return demoMode;},
  get rollbackDraft(){return rollbackDraft;},get reviewReport(){return review.report;},get syncCard(){return (cloudAccount?.render()||'')+snapshotPanel();},
  get migrationStatus(){return dataStore.migrationStatus;},
  get syncStatus(){return cloudAccount?.status||'Kun på enheden';},
  get cacheVersion(){return cacheVersion;},
  get restoreBackup(){return restoreWorkspace;},
  get dailyToolsHTML(){return renderDailyTools(this);},get daySummaryHTML(){return renderDaySummary(this);},toast,modal,closeModal,render,showConfirm,isInstalled:isAppInstalled(),setCalendarDate:date=>{calendarDate=date;render();},icon,types,schemes,periodMode,periodDate,jobFilter:reportJobFilter(),rows:selectedRows(),range:periodRange(),job:activeJob(),entryTable};}
const options=(items,value)=>items.map(([v,label])=>`<option value="${escape(v)}" ${String(v)===String(value)?'selected':''}>${escape(label)}</option>`).join('');
const field=(name,label,value='',type='text',extra='')=>`<label class="field">${label}<input name="${name}" type="${type}" value="${escape(value)}" ${extra}></label>`;
const select=(name,label,items,value,extra='')=>`<label class="field">${label}<select name="${name}" ${extra}>${options(items,value)}</select></label>`;
function activeJob(){return state.jobs.find(j=>j.id===jobFilter)||state.jobs.find(j=>j.id===state.settings.defaultJobId)||state.jobs[0];}
function periodRange(){const job=activeJob();return periodMode==='pay'&&job?payPeriod(job,periodDate):monthRange(periodDate);}
function reportJobFilter(){return periodMode==='pay'?(activeJob()?.id||''):jobFilter;}
function selectedRows(){const range=periodRange(),filter=reportJobFilter();return calcs.filter(c=>c.entry.date>=range.start&&c.entry.date<=range.end&&(!filter||c.entry.jobId===filter));}
function header(title,subtitle,actions=''){return `<div class="page-heading"><div><div class="section-label">DIT PERSONLIGE ARBEJDSRUM</div><h1>${title}</h1><p>${subtitle}</p></div>${actions}</div>`;}
function entryTable(rows,limit=6){return rows.length?`<div class="table-wrap"><table class="data-table"><thead><tr><th>Dato / registrering</th><th>Tur & vogn</th><th>Arbejdet</th><th>Betalte timer</th><th>Overarbejde</th><th></th></tr></thead><tbody>${rows.slice(0,limit).map(c=>`<tr><td><div class="table-title">${escape(dateLabel(c.entry.date))}</div><span class="muted small">${escape(types[c.entry.type])}</span></td><td><div>${escape(c.entry.route||'—')}</div><span class="muted small">${escape(c.entry.vehicle?`Vogn ${c.entry.vehicle}`:'—')}</span></td><td>${hours(c.actualHours)}</td><td>${hours(c.paidHours)}</td><td><span class="${c.overtimeHours?'text-amber':'muted'}">${hours(c.overtimeHours)}</span></td><td><button class="icon-button" data-edit="${escape(c.entry.id)}" aria-label="Rediger ${escape(dateLabel(c.entry.date))}">${icon('edit',17)}</button></td></tr>`).join('')}</tbody></table></div>`:`<div class="empty-state">${icon('calendar',32)}<h3>Her begynder dit overblik</h3><p>Registrér din første arbejdsdag.<br>Timer, overarbejde og løn følger automatisk med.</p><button class="button secondary" data-action="new">${icon('plus',17)} Tilføj arbejdsdag</button></div>`;}
const review=createReviewUI({
  getContext:ctx,storage,fail:formError,
  workspace:()=>demoMode?'demo':workspaceKey,
  available:()=>demoMode||(!storageProblem&&!dataStore.needsRecovery&&dataStore.isCurrent()),
  sourceCurrent:()=>demoMode||dataStore.isCurrent(),
  openJob:(context,i)=>editJob(context,i.jobId,i),
  onRule:i=>openReviewRules(Object.assign(ctx(),{job:state.jobs.find(j=>j.id===i.jobId)}),i)
});
function renderDashboard(){
  const viewContext=ctx();
  return review.banner()+renderOverview(Object.assign(viewContext,{reviewClock:workspaceClock(viewContext),payNotices:payAlerts(viewContext)}));
}
function renderDaily(){return review.shortcut()+renderDailyWorkspace(ctx());}
function render(){
  if(!nav.some(([id])=>id===view))view='overblik';
  if(jobFilter&&!state.jobs.some(job=>job.id===jobFilter))jobFilter='';
  const preferences=state.settings.preferences||{};
  const root=document.documentElement;
  root.dataset.theme=preferences.theme||'dark';
  root.dataset.navigation=preferences.navigation||'auto';
  root.classList.toggle('compact-workspace',Boolean(preferences.compact));
  root.classList.toggle('reduce-motion',Boolean(preferences.reduceMotion));
  calcs=calculateAll(state);
  review.refresh();
  root.dataset.view=view;
  const activeSection=view==='kontrolcenter'?'loen':view;
  const page={befordring:()=>commute.page(ctx()),kontrolcenter:()=>review.center(),overblik:renderDashboard,daglig:renderDaily,loen:()=>review.shortcut()+payrollWorkspace(ctx()),kalender:()=>renderCalendar(ctx()),planimport:()=>renderScheduleImport(ctx()),arbejde:()=>renderWork(ctx()),opret:()=>renderCreate(ctx()),job:()=>renderJobs(ctx()),fravaer:()=>renderAbsenceWorkspace(ctx()),vogntur:()=>renderDirectory(ctx()),ture:()=>renderRoutes(ctx()),affaldscentre:()=>renderWasteCentres(ctx()),statistik:()=>renderStatisticsWorkspace(ctx()),eksport:()=>renderExportWorkspace(ctx()),indstillinger:()=>renderSettings(ctx())+'<details class="pay-detail"><summary>Teknisk kontrol</summary><button class="button secondary" data-pay="lab">Quality Lab</button></details>'}[view]();
  const navItem=([id,art,label])=>`<a href="#${id}" aria-label="${escape(label)}" title="${escape(label)}" ${view===id?'aria-current="page"':''} class="nav-link ${view===id?'active':''}">${brandArt(art,'nav-art')}<span>${label}</span>${id==='opret'?'<kbd>+</kbd>':''}</a>`;
  app.innerHTML=`${reviewArt()}<div class="app-frame ${menuOpen?'drawer-open':''}"><button class="drawer-scrim" data-action="close-menu" aria-label="Luk menu" ${menuOpen?'':'hidden'}></button><aside class="sidebar"><a class="brand" href="#overblik"><img src="./assets/brand/monogram.png" alt=""><span>Arbejde<small>Tid & Løn</small></span></a><div class="workspace-label">DIT ARBEJDSRUM</div><nav aria-label="Hovedmenu"><div class="nav-group">${nav.slice(0,4).map(navItem).join('')}</div><div class="workspace-label nav-section-label">ARBEJDE & PLANLÆGNING</div><div class="nav-group">${nav.slice(4,13).map(navItem).join('')}</div><div class="workspace-label nav-section-label">DIN APP</div><div class="nav-group">${nav.slice(13).map(navItem).join('')}</div></nav><div class="sidebar-bottom"><div class="local-note"><span class="status-dot"></span><div>${cloudAccount?.user?'Personligt arbejdsrum':'Personligt & lokalt'}<small>${cloudAccount?.user?'Dine gemte data følger din konto':'Dit arbejde bliver på din enhed'}</small></div></div><button class="profile" data-nav="indstillinger"><span class="avatar">${escape((state.settings.name||'M').slice(0,1).toUpperCase())}</span><span>${escape(state.settings.name||'Min profil')}<small>${escape(state.directory?.name||'Mit arbejdsrum')}</small></span>${icon('chevron',16)}</button></div></aside><div class="main-shell"><header class="topbar"><div class="topbar-left"><button class="icon-button menu-toggle" data-action="toggle-menu" aria-label="Åbn menu" aria-expanded="${menuOpen}">☰</button><a class="topbar-brand" href="#overblik"><img src="./assets/brand/logo-horizontal.png" alt="Arbejde – Tid & Løn"></a><div class="breadcrumb">Mit arbejdsrum ${icon('chevron',12)} <b>${escape(nav.find(n=>n[0]===view)?.[2])}</b></div></div><div class="topbar-right">${renderTimerHeader(ctx())}<span class="topbar-date">${escape(dateLabel(todayISO(),{weekday:'short',day:'numeric',month:'long',year:'numeric'}))}</span><span aria-label="${escape(connectionLabel())}" title="${escape(connectionLabel())}" role="status" class="saved-indicator ${storageProblem||!navigator.onLine?'unsaved':''}"><span class="status-dot"></span>${demoMode?'Demovisning':storageProblem?'Ikke gemt':cloudAccount?.user?'Gemt på enheden · Konto':'Gemt på enheden'}</span><button class="avatar small-avatar" data-nav="indstillinger" aria-label="Åbn profil">${escape((state.settings.name||'M').slice(0,1).toUpperCase())}</button></div></header><main id="main" tabindex="-1">${demoMode?`<div class="notice demo-notice"><span><b>Demovisning</b> · Eksempeldata. Ændringer gemmes ikke.</span><button class="text-button" data-action="exit-demo">Til mine egne data ${icon('arrow',15)}</button></div>`:!state.entries.length?`<div class="notice welcome-notice"><span><span class="status-dot"></span>Dit arbejdsrum er klar. Tilføj dine satser og registrér den første dag.</span><button class="text-button" data-action="demo">Prøv demovisning ${icon('arrow',15)}</button></div>`:''}${storageProblem?`<div class="notice error-notice" role="alert">${escape(storageProblem)}${dataStore.rawRecovery!==null?'<button class="text-button" data-action="download-original">Download oprindelige data</button>':''}<button class="text-button" data-nav="eksport">Åbn backup</button></div>`:''}${page}</main><footer class="app-footer"><span>Arbejde <b>· Tid & Løn</b></span><span>Dit personlige arbejdsrum</span></footer></div><nav class="mobile-nav" aria-label="Hurtig navigation">${nav.slice(0,4).map(([id,art,label])=>`<a href="#${id}" class="${activeSection===id?'active':''}" ${activeSection===id?'aria-current="page"':''}>${brandArt(art)}<span>${label}</span></a>`).join('')}<button data-action="toggle-menu" aria-label="Åbn alle sider" aria-expanded="${menuOpen}">${brandArt('settings')}<span>Mere</span></button></nav></div>`;
  bindRoot();bindPanels(ctx());bindPayroll(ctx());bindDirectory(ctx());bindScheduleImport(ctx());bindWasteCentres(ctx());timer.attach();review.bind();commute.bind(ctx());
}
function openPlannedEntry(plan,date){
  if(!plan)return;
  date ||= plan.date||todayISO();
  const existing=entryForPlan(state,plan,date);if(existing){openEntry(existing.id);return;}
  const kind=plan.kind||'work';
  if(!types[kind]){modal('Oplysning fra vagtplan',`<p>${escape(plan.title||'Bemanding ikke afklaret')}</p><p class="muted">Denne plan kan ses i kalenderen. Afklar bemandingen, før du registrerer en arbejdsdag.</p>`,()=>true);return;}
  openEntry(null,plannedEntryPreset(state,plan,date));
}
function finishTimer(){
  const current=timer.snapshot();if(!current)return;
  const existing=state.entries.find(e=>e.timerId===current.id);if(existing){openEntry(existing.id);return;}
  try{
    const draft=timerDraft(state,timer.preset());
    openEntry(null,draft);
    if(current.planId&&!draft.planId)toast('Arbejdsplanen er ændret eller fjernet. Kontrollér tider og job før gemning.');
  }catch(error){toast(error.message);}
}
function timerAction(action){
  if(demoMode){toast('Skift til dine egne data for at starte en arbejdsdag.');return;}
  try{
    if(action==='start'){
      if(dataStore.needsRecovery||dataStore.readBlocked){toast(storageProblem||'Gendan dine data, før du starter en ny arbejdsdag.');return;}
      const plan=plansForDate(state,todayISO()).find(p=>p.id===document.querySelector('#timer-plan-choice')?.value);
      const job=state.jobs.find(j=>j.id===(plan?.jobId||state.settings.defaultJobId))||state.jobs[0];
      if(!job){toast('Opret dit job, før du starter arbejdsdagen.');navigate('job');return;}
      timer.start({jobId:job.id,scheme:plan?.scheme||effectiveJob(job,todayISO()).scheme,vehicle:plan?.vehicle||state.settings.defaultVehicle||'',driver:plan?.driver||state.settings.defaultDriver||'',route:plan?.route||'',planId:plan?.id||''});
    }else if(action==='pause')timer.pause();
    else if(action==='resume')timer.resume();
    else if(action==='stop'){timer.stop();finishTimer();}
    else if(action==='finish')finishTimer();
    else if(action==='discard'){const id=timer.snapshot()?.id;showConfirm('Kassér timeren?','Starttid og pauser for denne igangværende arbejdsdag slettes. Gemte registreringer bevares.',()=>timer.clear(id));}
  }catch(error){toast(error.message||'Timeren kunne ikke opdateres.');}
}
function bindRoot(){
document.querySelectorAll('[data-action="download-original"]').forEach(button=>button.onclick=downloadOriginalData);
document.querySelectorAll('[data-timer-action]').forEach(button=>button.onclick=()=>timerAction(button.dataset.timerAction));
document.querySelectorAll('[data-planned-entry]').forEach(button=>button.onclick=()=>openPlannedEntry(state.plans.find(p=>p.id===button.dataset.plannedEntry),button.dataset.planDate));document.querySelectorAll('[data-action="toggle-menu"]').forEach(b=>b.onclick=()=>{menuOpen=!menuOpen;render();});document.querySelector('[data-action="close-menu"]')?.addEventListener('click',()=>{menuOpen=false;render();});document.querySelector('[data-action="install-app"]')?.addEventListener('click',installApp);document.querySelectorAll("[data-height]").forEach(node=>node.style.height=Number(node.dataset.height)+"%");document.querySelectorAll('[data-nav]').forEach(b=>b.onclick=()=>navigate(b.dataset.nav));document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>openEntry(b.dataset.edit));document.querySelectorAll('[data-type]').forEach(b=>b.onclick=()=>openEntry(null,{type:b.dataset.type}));document.querySelectorAll('[data-day]').forEach(b=>b.onclick=()=>openEntry(null,{date:b.dataset.day}));document.querySelectorAll('[data-action="new"]').forEach(b=>b.onclick=()=>openEntry());document.querySelector('[data-action="demo"]')?.addEventListener('click',()=>{realState=state;state=demoState();demoMode=true;dataEpoch++;render();});document.querySelector('[data-action="exit-demo"]')?.addEventListener('click',()=>{state=realState||emptyState();demoMode=false;dataEpoch++;render();});document.querySelectorAll('[data-period]').forEach(b=>b.onclick=()=>{periodMode=b.dataset.period;render();});document.querySelector('#overview-job')?.addEventListener('change',e=>{jobFilter=e.target.value;render();});document.querySelectorAll('[data-shift]').forEach(b=>b.onclick=()=>{const direction=Number(b.dataset.shift),range=periodRange();periodDate=direction>0?addDays(range.end,1):addDays(range.start,-1);render();});}

function extraHtml(extra={}){const e={id:uid(),kind:'emptying',minutes:0,paidOvertime:false,...extra};return `<div class="extra-card" data-extra="${escape(e.id)}"><div class="extra-heading"><span class="badge">${e.kind==='task'?'Andet arbejde':'Ekstra tømning'}</span><input type="hidden" name="extra-kind" value="${e.kind}"><button class="icon-button remove-extra" type="button" aria-label="Fjern ekstraopgave">${icon('close',16)}</button></div><div class="form-grid">${field('extra-task',e.kind==='task'?'Arbejdsopgave':'Beskrivelse',e.task,'text','required maxlength="250"')}${field('extra-minutes','Tidsforbrug (min.)',e.minutes,'number','min="1" max="1440" required step="1"')}${field('extra-vehicle','Vogn nr.',e.vehicle,'text','list="vehicle-options" maxlength="60"')}${e.kind==='emptying'?field('extra-forVehicle','Hentes for vogn nr.',e.forVehicle,'text','list="vehicle-options" maxlength="60"'):''}${field('extra-from','Kørsel fra',e.from,'text','maxlength="250"')}${field('extra-to','Kørsel til',e.to,'text','maxlength="250"')}${e.kind==='emptying'?`${field('extra-address','Adresse(r)',e.address,'text','maxlength="500"')}${select('extra-waste','Affaldstype',[['','Vælg affaldstype'],...wastes.map(w=>[w,w])],e.waste)}${field('extra-container','Containerstørrelse',e.container,'text','placeholder="Fx 240 liter" maxlength="60"')}`:''}<label class="check-field full"><input type="checkbox" name="extra-paidOvertime" ${e.paidOvertime?'checked':''}><span>Med overarbejdsbetaling</span></label></div></div>`;}
function readEntry(form,id,resolveProfile=job=>job){
  const data=new FormData(form);
  const type=data.get('type'),work=type==='work';
  const jobId=data.get('jobId');
  const existing=id?state.entries.find(entry=>entry.id===id):null;
  const selectedBasis=data.get('overtimeBasis');
  const actualStart=work&&(selectedBasis?selectedBasis==='actualStart':!existing||existing.type!=='work'||existing.overtimeBasis==='actualStart');
  const profileDate=actualStart?data.get('date'):data.get('normalDate')||existing?.normalDate||data.get('date');
  const atl=work&&resolveProfile(state.jobs.find(job=>job.id===jobId),profileDate)?.overtimeRule==='atlFixed';
  const fixedSchedule=atl&&selectedBasis==='fixedSchedule';
  const legacyNormal=atl&&!actualStart&&existing&&('normalStart'in existing||'normalEnd'in existing);
  const overtimeMode=data.get('overtimeMode')==='manual'?'manual':'auto';
  const restMode=data.get('restMode') || (data.get('restDay')==='on'?'rest':'auto');
  const tier2=data.get('overtimeTier2Minutes');
  const normalDate=String(data.get('normalDate')??existing?.normalDate??'');
  const calendarDate=(fixedSchedule||legacyNormal)&&normalDate?normalDate:data.get('date');
  const restDay=work
    ? restMode==='rest'||(restMode!=='normal'&&isPlannedRestDay(state,jobId,calendarDate))
    : type==='off'&&(existing?.restDay===true||isPlannedRestDay(state,jobId,data.get('date')));
  const pauseDurations=data.getAll('pauseDuration');
  const pauses=work?data.getAll('pauseTime').map((start,i)=>({start,minutes:Number(pauseDurations[i])})):[];
  const paidBreak=data.get('paidBreak')==='on';
  const dstMinutes=Number(data.get('dstMinutes')||0);
  const sameSourceShift=work&&existing?.type==='work'&&['date','jobId','start','end'].every(key=>data.get(key)===existing[key])&&Number(data.get('breakMinutes')||0)===existing.breakMinutes
    && paidBreak===!!existing.paidBreak && dstMinutes===(existing.dstMinutes||0)
    && (pauses.length || String(data.get('breakStart')||'')===String(existing.breakStart||''))
    && JSON.stringify(pauses)===JSON.stringify((existing.breaks||[]).map(({start,minutes})=>({start,minutes})));
  const sourceTime=data.get('recordedWorkTime');
  const recordedWorkMinutes=sameSourceShift&&existing.workTimeSource==='timemap'
    ? sourceTime===null?existing.recordedWorkMinutes:sourceTime===''?null:/^([01]\d|2[0-3]):[0-5]\d$/.test(sourceTime)?Number(sourceTime.slice(0,2))*60+Number(sourceTime.slice(3)):NaN
    : null;
  const extras=work?[...form.querySelectorAll('[data-extra]')].map(node=>{
    const value=name=>node.querySelector(`[name="extra-${name}"]`)?.value||'';
    return {
      id:node.dataset.extra,kind:value('kind'),task:value('task'),minutes:Number(value('minutes')),
      vehicle:value('vehicle'),forVehicle:value('forVehicle'),from:value('from'),to:value('to'),
      address:value('address'),waste:value('waste'),container:value('container'),
      paidOvertime:node.querySelector('[name="extra-paidOvertime"]').checked
    };
  }):[];
  return {
    id:id||uid(),date:data.get('date'),jobId,type,restDay,
    ...(work?{restMode,overtimeMode,paidBreak,callout:data.get('callout')==='on',dstMinutes}:{}),
    ...(pauses.length?{breaks:pauses}:{}),
    scheme:form.elements.scheme?.value||data.get('scheme')||state.jobs.find(job=>job.id===jobId)?.scheme||'4',
    start:work?data.get('start'):'',end:work?data.get('end'):'',breakMinutes:work?Number(data.get('breakMinutes')||0):0,
    ...(recordedWorkMinutes!==null?{recordedWorkMinutes,workTimeSource:'timemap'}:{}),
    ...(work&&overtimeMode==='manual'?{overtimeTier2Minutes:tier2===null||tier2===''?NaN:Number(tier2)}:{}),
    ...(actualStart?{overtimeBasis:'actualStart'}:{}),
    ...(fixedSchedule?{overtimeBasis:'fixedSchedule'}:{}),
    ...(work&&!pauses.length?{breakStart:String(data.get('breakStart')||'')}:{}),
    ...(fixedSchedule||legacyNormal?{
      normalStart:String(data.get('normalStart')??existing?.normalStart??''),normalEnd:String(data.get('normalEnd')??existing?.normalEnd??''),
      normalDate
    }:{}),
    vehicle:data.get('vehicle')||'',route:data.get('route')||'',crew:data.get('crew')||'Alene',
    planId:String(data.get('planId')||''),timerId:String(data.get('timerId')||''),
    driver:String(data.get('driver')||'').trim(),colleague:String(data.get('colleague')||'').trim(),
    empties:work?Number(data.get('empties')||0):0,waste:work?data.getAll('waste'):[],extras,
    notes:String(data.get('notes')||'').trim()
  };
}
function matchingRoutes(date) {
  const thursday = new Date(`${date}T12:00:00Z`);
  if (!Number.isFinite(thursday.getTime()) || thursday.toISOString().slice(0,10)!==date) return [];
  const weekday = thursday.getUTCDay() || 7;
  thursday.setUTCDate(thursday.getUTCDate() + 4 - weekday);
  const year = thursday.getUTCFullYear();
  // Preserve old ISO assignments through 2026. Thereafter use elapsed weeks
  // from Thursday in even week 52, without resetting the cycle on 1 January.
  const week = year<=2026
    ? Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / 604800000) + 1
    : Math.floor((thursday.getTime() - Date.UTC(2026, 11, 24)) / 604800000);
  const parity = week % 2 ? 'odd' : 'even';
  return (state.routeTemplates || []).filter(route => route.weekday === weekday && (route.weekParity === 'all' || route.weekParity === parity));
}

function openEntry(id = null, preset = {}, issue = null) {
  if (!state.jobs.length) {
    toast('Opret først dit job og vælg din arbejdsuge.');
    navigate('job');
    return;
  }
  const existing = id ? state.entries.find(entry => entry.id === id) : null;
  if (id && !existing) return;
  const job = effectiveJob(state.jobs.find(item => item.id === (preset.jobId || existing?.jobId || state.settings.defaultJobId)) || state.jobs[0],existing?.normalDate||existing?.date||preset.date||todayISO());
  const preferences = state.settings.preferences;
  const date = existing?.date || preset.date || todayISO();
  const allowDefaultRoute = !existing && !preset.planId && !preset.timerId && !preset.route && !preset.vehicle && !preset.waste && preset.empties==null;
  const defaultRoute = allowDefaultRoute && matchingRoutes(date).find(route => route.id === preferences?.defaultRouteId);
  const entry = {
    date, jobId: job.id, type: 'work', scheme: job.scheme, restDay: isPlannedRestDay(state,job.id,date),
    start: preferences?.defaultStart ?? '06:00', end: preferences?.defaultEnd ?? '14:00',
    normalStart: job.normalStart || '', normalEnd: job.normalEnd || '', normalDate: date,
    breakMinutes: preferences?.defaultBreakMinutes ?? 0,
    vehicle: defaultRoute?.vehicle || state.settings.defaultVehicle || state.vehicles[0] || '',
    route: defaultRoute?.name || state.routes[0] || '',
    crew: 'Alene', driver: state.settings.defaultDriver || '', colleague: '',
    planId: '', timerId: '', empties: defaultRoute?.empties ?? 0,
    waste: defaultRoute?.waste || [], extras: [], notes: '', photos: [], ...preset, ...existing
  };
  entry.restMode ||= existing?.restDay===true || (preset.restDay===true && !isPlannedRestDay(state,entry.jobId,entry.date)) ? 'rest' : 'auto';
  entry.overtimeMode ||= Object.hasOwn(entry,'overtimeTier2Minutes') ? 'manual' : 'auto';
  const historical = existing?.type === 'work' && !existing.overtimeBasis;
  const bases = [['fixedSchedule','Aftalt mødetid og sluttid'],['actualStart','Faktisk start og dagsnorm']];
  if (historical) {
    bases.unshift(['',existing.normalStart && existing.normalEnd
      ? 'Behold gemte tider uden nyt valg' : 'Intet gemt valg · behold uændret']);
    entry.overtimeBasis = '';
  } else entry.overtimeBasis ||= entry.normalStart && entry.normalEnd && entry.normalStart !== entry.normalEnd ? 'fixedSchedule' : 'actualStart';
  if (existing?.type === 'work') {
    // Missing historical data must not be presented as a recorded agreement.
    entry.normalStart = existing.normalStart ?? '';
    entry.normalEnd = existing.normalEnd ?? '';
    entry.vehicle = existing.vehicle ?? '';
    entry.route = existing.route ?? '';
    entry.driver = existing.driver ?? '';
  }
  entry.crew = ({alone:'Alene', colleague:'Med kollega', substitute:'Afløser', temp:'Vikar'})[entry.crew] || entry.crew;
  const routeOptions = day => [['', 'Vælg en tur for datoen'], ...matchingRoutes(day).map(route => [route.id, route.name])];
  const routeSuggestions = day => options([...new Set([...state.routes,...matchingRoutes(day).map(route=>route.name)])].map(value=>[value,value]),'');
  const wasteFields = wastes.map(waste => `<label><input type="checkbox" name="waste" value="${escape(waste)}" ${entry.waste.includes(waste) ? 'checked' : ''}><span>${escape(waste)}</span></label>`).join('');
  const html = `<input type="hidden" name="planId" value="${escape(entry.planId)}">
    <input type="hidden" name="timerId" value="${escape(entry.timerId)}">
    <div class="form-grid">
      ${select('type', 'Registreringstype', Object.entries(types), entry.type)}
      ${select('jobId', 'Job', state.jobs.map(item => [item.id, item.name]), entry.jobId, 'required')}
      ${field('date', 'Dato', entry.date, 'date', 'required')}
      ${!existing && !entry.timerId ? field('until', 'Til og med (valgfrit)', '', 'date') : ''}
      ${!existing && !entry.timerId ? batchControls(select) : ''}
      <div class="full" data-replace-off hidden>
        <label class="check-field"><input name="replaceOff" type="checkbox" disabled><span>Erstat den registrerede fridag med arbejdsdagen</span></label>
        <p class="muted field-hint" data-replace-off-hint></p>
      </div>
      <div class="work-fields full"><div class="form-grid">
        ${select('scheme', 'Arbejdsuge', Object.entries(schemes), entry.scheme)}
        <div class="field field-hint">Dagens norm<p id="norm-hint" class="muted"></p></div>
        ${select('restMode','Ugentlig fridag',[['auto','Automatisk fra arbejdsdato'],['rest','Ja · arbejde på fridag'],['normal','Nej · normal arbejdsdag']],entry.restMode)}
        <label class="check-field"><input type="checkbox" name="callout" ${entry.callout?'checked':''}><span>Særskilt tilkald</span></label>
        <p class="muted field-hint full" id="calendar-rest-day-hint"></p>
        ${field('start', 'Starttid', entry.start, 'time', 'required')}
        ${field('end', 'Sluttid', entry.end, 'time', 'required')}
        ${entry.workTimeSource==='timemap'?`<div class="full form-grid">${field('recordedWorkTime','Arbejdstid i Timemap',`${String(Math.floor(entry.recordedWorkMinutes/60)).padStart(2,'0')}:${String(entry.recordedWorkMinutes%60).padStart(2,'0')}`,'time')}<p class="muted field-hint">Timemaps nettotid bruges i beregningen. Ryd feltet for at bruge start/slut. Ændrer du dato, start, slut eller pause, beregnes tiden igen fra dine nye oplysninger.</p></div>`:''}
        ${breakControls(entry,field,select)}
        ${field('empties', 'Antal tømninger', entry.empties, 'number', 'min="0" max="100000" step="1" required')}
        <fieldset class="full entry-waste-group" data-atl-times><legend>Grundlag for overarbejde</legend>
          ${select('overtimeBasis', 'Beregn overarbejde ud fra', bases, entry.overtimeBasis)}
          <div data-fixed-schedule>
            <div class="form-grid">
            ${field('normalStart', 'Normal mødetid', entry.normalStart, 'time')}
            ${field('normalEnd', 'Normal sluttid', entry.normalEnd, 'time')}
            ${field('normalDate', 'Dato for normal mødetid', entry.normalDate, 'date')}
            </div>
            <p class="muted small">Aftalte tider bruges til tillæg før mødetid og efter normal sluttid.</p>
          </div>
          <p class="muted small" data-actual-start-hint>Faktisk start og dagsnorm kræver ingen aftalte klokkeslæt.</p>
          <p class="muted small" data-historical-hint hidden>Vælg kun et nyt grundlag, hvis du vil ændre beregningen af denne vagt. Aftalte tider udfyldes ikke fra faktisk start og slut.</p>
        </fieldset>
        ${select('overtimeMode','Fordeling af overarbejde',[['auto','Automatisk beregning'],['manual','Manuel fordeling']],entry.overtimeMode)}
        <label class="field" data-manual-tier>Overarbejde på sats 2 (min.)
          <input name="overtimeTier2Minutes" type="number" min="0" max="1439" step="1" value="${entry.overtimeMode==='manual'?escape(entry.overtimeTier2Minutes):''}" aria-describedby="overtime-tier-hint">
          <small id="overtime-tier-hint" class="muted"></small>
        </label>
        ${state.routeTemplates?.length ? select('routeTemplate', 'Hent oplysninger fra en gemt tur', routeOptions(date), defaultRoute?.id || '') : ''}
        ${field('vehicle', 'Vogn / arbejdssted', entry.vehicle, 'text', 'list="vehicle-options" maxlength="100"')}
        ${field('route', 'Tur nr. eller navn', entry.route, 'text', 'list="route-options" maxlength="100"')}
        ${select('crew', 'Bemanding', [['Alene','Alene'],['Med kollega','Med kollega'],['Afløser','Afløser'],['Vikar','Vikar']], entry.crew)}
        ${field('driver', 'Chauffør', entry.driver, 'text', 'list="driver-options" maxlength="200"')}
        ${field('colleague', 'Kollega / medhjælper', entry.colleague, 'text', 'list="driver-options" maxlength="200"')}
        <p class="field-hint full" id="vehicle-context"></p>
        <fieldset class="full entry-waste-group"><legend>Affaldstyper</legend><div class="waste-choices entry-waste">${wasteFields}</div></fieldset>
        <label class="check-field full"><input name="saveRouteTemplate" type="checkbox"><span>Gem turen i Ruteplan</span></label>
        <div class="form-grid full" data-save-route-settings hidden>
          ${select('routeWeekday', 'Ruten køres på', [1,2,3,4,5,6,7].map((day,index)=>[day,['Mandag','Tirsdag','Onsdag','Torsdag','Fredag','Lørdag','Søndag'][index]]), new Date(`${date}T12:00:00Z`).getUTCDay() || 7, 'disabled')}
          ${select('routeWeekParity', 'Uger', [['all','Hver uge'],['odd','Ulige uger'],['even','Lige uger']], 'all', 'disabled')}
          <p class="muted field-hint full" data-route-year>${escape(routeDateHint(date))}</p>
          <p class="muted field-hint full">Turens navn, vogn, affaldstyper og antal tømninger gemmes sammen med arbejdsdagen. Ruten kan derefter vælges igen og redigeres i Ruteplan.</p>
        </div>
      </div><div class="extra-section">
        <div class="panel-head"><div><h3>Dagens ekstraarbejde</h3><p>Tiden indgår i start/slut. Den lægges ikke til igen.</p></div></div>
        <div id="extras">${entry.extras.map(extraHtml).join('')}</div>
        <div class="extra-actions"><button type="button" class="button secondary" id="add-emptying">${icon('plus',16)} Ekstra tømning</button><button type="button" class="button secondary" id="add-task">${icon('plus',16)} Andet arbejde</button></div>
      </div></div>
      <label class="field full">Noter<textarea name="notes" rows="3" maxlength="4000" placeholder="Noget, du vil huske fra dagen?">${escape(entry.notes)}</textarea></label>
      <div class="full" data-entry-photos></div>
      ${existing?'<section class="full entry-review" data-review-preview aria-live="polite"></section>':''}
      <div class="full" id="entry-preview" aria-live="polite"></div>
      <p class="muted small full">Sluttid før starttid betyder nattevagt. Ved konflikter gemmes ingen datoer, før du har rettet valget.</p>
    </div>
    <datalist id="vehicle-options">${options(state.vehicles.map(value => [value, value]), '')}</datalist>
    <datalist id="route-options">${routeSuggestions(date)}</datalist>
    <datalist id="driver-options">${options((state.directory?.people || []).map(person => [person.name, person.name]), '')}</datalist>`;

  let photos, initialForm, draftRevision = 0;
  function readBatch(form) {
    const raw = readEntry(form,existing?.id,effectiveJob);
    if (!existing) return batchFromForm(form,state,raw);
    initialForm ||= raw;
    const draft = reviewEditor.entryDraft(existing,initialForm,raw);
    form.elements.replaceOff.checked = false;
    const batch = batchFromForm(form,state,{...draft,extras:draft.extras || []},existing.id);
    return reviewEditor.singleEdit(batch,state.entries,draft);
  }
  modal(existing ? 'Rediger registrering' : 'Ny registrering', html, async fields => {
    const form = editor.querySelector('form');
    const batch = readBatch(form);
    if (batch.errors.length) return formError(batch.errors[0]);
    showBatch(form,state,batch,escape);
    if (batch.rows.some(row=>row.result?.overtimeTier2Clamped))
      return formError('Sats 2 kan højst omfatte vagtens overarbejde. Ret fordelingen før gemning.');
    const {entries,additions}=batch;
    const candidate = additions[0];
    const routeTemplates = state.routeTemplates || [];
    let savedRoute;
    if (candidate.type === 'work' && fields.has('saveRouteTemplate')) {
      savedRoute = {
        id: uid(), name: (candidate.route || '').trim(),
        weekday: Number(fields.get('routeWeekday')), weekParity: routeParity(String(fields.get('routeWeekParity') || ''),routeYear(candidate.date)),
        vehicle: (candidate.vehicle || '').trim(), waste: [...candidate.waste], empties: candidate.empties
      };
      if (!savedRoute.name) return formError('Angiv turens nummer eller navn, før du gemmer den i Ruteplan.');
      const sameRoute = routeTemplates.find(route => route.name.toLocaleLowerCase('da-DK') === savedRoute.name.toLocaleLowerCase('da-DK') && route.weekday === savedRoute.weekday && route.weekParity === savedRoute.weekParity);
      if (sameRoute) return formError('Denne tur findes allerede for den valgte ugedag og uge. Ret den i Ruteplan, eller vælg et andet navn. Fjern markeringen for kun at gemme arbejdsdagen.');
      const validation = reviewEditor.validateDraft(state,{entries,routeTemplates:[...routeTemplates,savedRoute]});
      if (!validation.ok) return formError(validation.errors[0] || 'Kontrollér oplysningerne for ruten.');
    }
    const epoch = dataEpoch, revision = draftRevision;
    const attachments = await photos.save();
    if (editor.querySelector('form') !== form || epoch !== dataEpoch) return false;
    if (revision !== draftRevision) return formError('Kladden blev ændret, mens billederne blev gemt. Kontrollér ændringerne og gem igen.');
    if (!existing || attachments.length || existing.photos?.length)
      for (const next of additions) next.photos = attachments;
    const changes = savedRoute ? {entries,routeTemplates:[...routeTemplates,savedRoute]} : {entries};
    if (!reviewEditor.commitDraft(state,changes,save,rollbackDraft))
      return formError(storageProblem || 'Registreringen kunne ikke gemmes. Din kladde er bevaret.');
    toast(savedRoute ? 'Arbejdsdagen og turen i Ruteplan er gemt.' : existing ? 'Registreringen er opdateret.' : `${additions.length === 1 ? 'Registreringen er' : additions.length + ' registreringer er'} gemt.`);
    return true;
  });

  const form = editor.querySelector('form');
  const fields = form.elements;
  const photoStore = dataStore;
  photos = bindEntryPhotos(form, entry.photos, {
    workspace:demoMode?'demo':photoStore.key,
    original:demoMode?null:()=>photoStore.photoOrigin(),
    readRemote:meta=>!demoMode&&photoStore===dataStore?cloudAccount.readPhoto(meta):null,
    onError:toast
  });
  modalCleanup = () => photos.dispose();
  function updateVehicleContext() {
    const vehicle = state.directory?.vehicles.find(item => item.number === fields.vehicle.value);
    form.querySelector('#vehicle-context').textContent = vehicle ? [vehicle.makeModel,vehicle.registrationNumber,vehicle.description].filter(Boolean).join(' · ') : '';
  }
  function preview(event) {
    draftRevision++;
    if (event?.target?.closest?.('[data-entry-photos]')) return;
    if (['type','date','until','repeatMode','repeatWeekday','repeatDate','normalDate','overtimeBasis','jobId'].includes(event?.target?.name)) fields.replaceOff.checked=false;
    const work = fields.type.value === 'work';
    const section = form.querySelector('.work-fields');
    if (section.hidden === work) {
      section.hidden = !work;
      for (const control of section.querySelectorAll('input,select,button')) control.disabled = !work;
    }
    const routeSettings = form.querySelector('[data-save-route-settings]');
    routeSettings.hidden = !work || !fields.saveRouteTemplate.checked;
    for (const control of routeSettings.querySelectorAll('input,select')) control.disabled = routeSettings.hidden;
    const profileDate = fields.overtimeBasis.value === 'actualStart' ? fields.date.value : fields.normalDate.value || fields.date.value;
    const atl = work && effectiveJob(state.jobs.find(job => job.id === fields.jobId.value),profileDate)?.overtimeRule === 'atlFixed';
    const atlTimes = form.querySelector('[data-atl-times]');
    atlTimes.hidden = !atl;
    for (const control of atlTimes.querySelectorAll('input,select')) control.disabled = !atl;
    const fixedSchedule = atl && fields.overtimeBasis.value === 'fixedSchedule';
    const normalFields = form.querySelector('[data-fixed-schedule]');
    normalFields.hidden = !fixedSchedule;
    for (const input of normalFields.querySelectorAll('input')) { input.disabled = !fixedSchedule; input.required = fixedSchedule; }
    form.querySelector('[data-actual-start-hint]').hidden = fields.overtimeBasis.value !== 'actualStart';
    form.querySelector('[data-historical-hint]').hidden = !!fields.overtimeBasis.value;
    const manual=work && fields.overtimeMode.value==='manual';
    form.querySelector('[data-manual-tier]').hidden=!manual;
    fields.overtimeTier2Minutes.disabled=!manual;
    fields.overtimeTier2Minutes.required=manual;
    form.querySelector('#overtime-tier-hint').textContent='Angiv hele minutter pr. vagt. 0 fordeler alt overarbejde på sats 1.';
    updateBatchControls(form);
    updatePauses(form,work,event);
    if (fields.recordedWorkTime) fields.recordedWorkTime.disabled = !work;
    const batch = readBatch(form);
    showBatch(form,state,batch,escape);
    if (manual && batch.rows.some(row=>row.result?.overtimeTier2Clamped))
      form.querySelector('#overtime-tier-hint').textContent = 'Sats 2 overstiger det beregnede overarbejde. Ret minutterne før gemning.';
    if (existing) {
      if (batch.offEntries.length) {
        fields.replaceOff.disabled = true;
        form.querySelector('[data-replace-off]').hidden = true;
      }
      const target = form.querySelector('[data-review-preview]');
      if (batch.errors.length) target.textContent = batch.errors[0];
      else {
        const draft = batch.additions[0];
        if (fields.recordedWorkTime && fields.recordedWorkTime.value && !draft.workTimeSource)
          fields.recordedWorkTime.disabled = true;
        const comparison = reviewEditor.compareDraft(state,calcs,{entry:draft});
        reviewEditor.showComparison(form,comparison,escape);
      }
    }
  }
  bindPauses(form,field,preview);
  fields.vehicle.addEventListener('change', () => {
    updateVehicleContext();
    const vehicle = state.directory?.vehicles.find(item => item.number === fields.vehicle.value);
    if (!existing && vehicle?.driverIds.length === 1 && !fields.driver.value) fields.driver.value = state.directory.people.find(person => person.id === vehicle.driverIds[0])?.name || '';
  });
  fields.colleague.addEventListener('change', () => {
    if (fields.colleague.value && fields.crew.value === 'Alene') fields.crew.value = 'Med kollega';
  });
  fields.jobId.addEventListener('change', () => {
    if (existing) return;
    const nextJob=state.jobs.find(item=>item.id===fields.jobId.value);
    fields.scheme.value=nextJob?.scheme||'4';
    fields.normalStart.value=nextJob?.normalStart||'';
    fields.normalEnd.value=nextJob?.normalEnd||'';
    fields.normalDate.value=fields.date.value;
    fields.overtimeBasis.value=nextJob?.normalStart&&nextJob?.normalEnd?'fixedSchedule':'actualStart';
    fields.replaceOff.checked=false;
  });
  let previousDate = fields.date.value;
  let followDefault = allowDefaultRoute;
  form.addEventListener('input',event=>{
    if (['route','vehicle','waste','empties','routeTemplate'].includes(event.target.name)) followDefault=false;
  });
  fields.date.addEventListener('change', () => {
    if (fields.date.value && previousDate) {
      const offset=fields.normalDate.value?Math.round((Date.parse(fields.normalDate.value)-Date.parse(previousDate))/86400000):0;
      fields.normalDate.value=addDays(fields.date.value,Math.abs(offset)<=1?offset:0);
    }
    if (fields.date.value) previousDate=fields.date.value;
    fields.replaceOff.checked=false;
    form.querySelector('[data-route-year]').textContent=routeDateHint(fields.date.value);
    form.querySelector('#route-options').innerHTML=routeSuggestions(fields.date.value);
    if (fields.routeTemplate) {
      const current=matchingRoutes(fields.date.value);
      const automatic=followDefault && current.find(route=>route.id===preferences?.defaultRouteId);
      const prior=fields.routeTemplate.value;
      fields.routeTemplate.innerHTML=options(routeOptions(fields.date.value),followDefault?automatic?.id||'':prior);
      if (followDefault && (prior || automatic)) {
        fields.route.value=automatic?.name || state.routes[0] || '';
        fields.vehicle.value=automatic?.vehicle || state.settings.defaultVehicle || state.vehicles[0] || '';
        fields.empties.value=automatic?.empties ?? 0;
        for (const choice of form.querySelectorAll('[name="waste"]')) choice.checked=automatic?.waste.includes(choice.value) || false;
        updateVehicleContext();
      }
    }
    if (!fields.saveRouteTemplate.checked) fields.routeWeekday.value = new Date(`${fields.date.value}T12:00:00Z`).getUTCDay() || 7;
  });
  fields.routeTemplate?.addEventListener('change', () => {
    const route = matchingRoutes(fields.date.value).find(item => item.id === fields.routeTemplate.value);
    if (!route) return;
    fields.route.value = route.name;
    if (route.vehicle) fields.vehicle.value = route.vehicle;
    fields.empties.value = route.empties;
    for (const choice of form.querySelectorAll('[name="waste"]')) choice.checked = route.waste.includes(choice.value);
    updateVehicleContext();
  });
  function bindExtras() {
    for (const button of form.querySelectorAll('.remove-extra')) button.onclick = () => { button.closest('[data-extra]').remove(); preview(); };
  }
  function addExtra(kind) {
    form.querySelector('#extras').insertAdjacentHTML('beforeend', extraHtml({kind, vehicle: fields.vehicle.value}));
    bindExtras();
    preview();
  }
  form.querySelector('#add-emptying').onclick = () => addExtra('emptying');
  form.querySelector('#add-task').onclick = () => addExtra('task');
  form.addEventListener('input', preview);
  form.addEventListener('change', preview);
  form.querySelector('[data-entry-photos]').addEventListener('click',event=>{
    if (event.target.closest('button')) draftRevision++;
  });
  updateVehicleContext();
  bindExtras();
  preview();
  reviewEditor.focusIssue(form,issue);
}

function isAppInstalled(){return installedThisSession||Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches);}
function showInstallInfo(){
  const local=location.protocol==='file:';
  const html='<div class="form-grid"><section class="full"><h3>Windows · Edge</h3><p class="muted">Åbn browserens menu (⋯), og vælg Flere værktøjer → Apps → Installér dette websted som en app. Du kan også bruge installationsikonet i adresselinjen.</p></section><section class="full"><h3>Windows · Chrome</h3><p class="muted">Åbn menuen (⋮), og vælg Cast, gem og del → Installér siden som app. Følg derefter browserens trin.</p></section><section class="full"><h3>Samsung tablet · Chrome</h3><p class="muted">Åbn appen i Chrome, tryk på menuen (⋮), og vælg Installér app eller Føj til startskærm. Bekræft tilføjelsen på skærmen.</p></section>'+ (local?'<section class="full"><h3>Åbn installationssiden</h3><p class="muted">En lokal fil kan ikke installeres som denne app. Åbn appen via HTTPS for at installere den.</p><p><a class="button secondary" href="https://tobiasmejlvang-afk.github.io/Arbejde/" target="_blank" rel="noopener noreferrer">Åbn installationssiden ↗</a></p></section>':'')+'<p class="muted small full">Menuernes ordlyd kan variere med browsersprog og version. <a href="https://support.microsoft.com/en-us/edge/install-manage-or-uninstall-apps-in-microsoft-edge" target="_blank" rel="noopener noreferrer">Hjælp til Edge ↗</a> · <a href="https://support.google.com/chrome/answer/9658361" target="_blank" rel="noopener noreferrer">Hjælp til Chrome ↗</a></p></div>';
  modal('Installér arbejde',html,()=>true,{guardData:false});
  const submit=editor.querySelector('button[type="submit"]');if(submit)submit.textContent='Luk';
  const cancel=editor.querySelector('#cancel-editor');if(cancel)cancel.hidden=true;
}
async function installApp(){
  if(isAppInstalled()){toast('Appen er allerede installeret');return;}
  if(!pendingInstallPrompt){showInstallInfo();return;}
  const prompt=pendingInstallPrompt;pendingInstallPrompt=null;
  try{await prompt.prompt();const choice=await prompt.userChoice;if(choice.outcome==='accepted')toast('Installationen er startet. Følg browserens trin.');else toast('Du kan installere appen senere fra Indstillinger.');}catch{showInstallInfo();}
}
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();pendingInstallPrompt=event;});
window.addEventListener('appinstalled',()=>{pendingInstallPrompt=null;installedThisSession=true;toast('Appen er installeret.');if(view==='indstillinger')render();});
document.querySelector('.skip-link')?.addEventListener('click',event=>{event.preventDefault();const main=document.querySelector('#main');main?.focus();main?.scrollIntoView({block:'start'});});
window.addEventListener('hashchange',()=>{if(location.hash==='#kontrolcenter')review.rememberSource();closeModal();view=location.hash.slice(1);menuOpen=false;render();window.scrollTo({top:0});});
function applyStoredData(raw){
  dataEpoch++;const result=dataStore.accept(raw);
  if(!result.ok){storageProblem=result.error;render();toast(storageProblem);return;}
  if(demoMode)realState=result.state;else state=result.state;
  storageProblem='';timer.reconcile(result.state.entries);render();toast('Registreringer er opdateret fra en anden fane.');
}
window.addEventListener('storage',event=>{
  review.changed(event);
  commute.changed(event);
  if(event.key!==workspaceKey&&event.key!==null)return;
  try{
    if(storageProblem&&!dataStore.needsRecovery){
      dataEpoch++;toast('En anden fane har gemt. Hent en sikkerhedskopi af dine ændringer før genindlæsning.');return;
    }
    // Events can arrive out of order. Always read the current value.
    if(!dataStore.isCurrent())applyStoredData(localStorage.getItem(workspaceKey));
  }catch{dataEpoch++;storageProblem='Browseren kunne ikke læse de ændrede data. Gem en backup af din visning, og genindlæs appen.';render();toast(storageProblem);}
});
editor.addEventListener('cancel',event=>{event.preventDefault();closeModal();});
editor.addEventListener('click',event=>{if(event.target===editor){const r=editor.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closeModal();}});
const privateSeed=document.querySelector('#private-directory-seed');
if(privateSeed&&!state.directory&&!dataStore.needsRecovery&&!dataStore.readBlocked){try{const envelope=JSON.parse(privateSeed.textContent);const checked=validateDirectory(envelope.directory);if(envelope.kind==='arbejde-directory'&&checked.ok){showConfirm('Indlæs register','Der er vedlagt et privat register. Vil du tilføje det i dette arbejdsrum?',()=>{
 const next=mergeDirectoryState(state,checked.directory);
 const stored=dataStore.save(next);
 if(!stored.ok)return formError(stored.error);
 state=next;dataEpoch++;render();
});}}catch{storageProblem='Det private register kunne ikke indlæses. Brug registerimport under Vogn & kollegaer.';}}
window.addEventListener('keydown',event=>{if(event.key==='Escape'&&menuOpen){menuOpen=false;render();}});

// A session can also end involuntarily, e.g. through another tab. Keep
// unsaved timers isolated until that exact workspace is active again.
const pausedWorkspaces=new Map();
function canSwitchWorkspace(){
  if(timer.persistPending())return true;
  toast('Timeren er ikke gemt. Kontrollér lagerpladsen eller registrér arbejdsdagen før kontoskift.');
  return false;
}
function switchWorkspace(accountKey){
  closeModal();dataEpoch++;demoMode=false;realState=null;jobFilter='';
  if(!timer.persistPending()){
    pausedWorkspaces.set(workspaceKey,timer);
    toast('En timer er kun i hukommelsen. Vend tilbage til det tidligere arbejdsrum i denne fane før genindlæsning.');
  }
  workspaceKey=accountKey ? KEY+'.'+accountKey : KEY;
  timer.dispose();
  dataStore=createDataStore(storage,workspaceKey,{deferMigration:true});
  state=dataStore.load();storageProblem=dataStore.error;
  if(!location.hash)view=state.settings.preferences?.startupView||'overblik';
  if(pausedWorkspaces.has(workspaceKey)){
    timer=pausedWorkspaces.get(workspaceKey);
    pausedWorkspaces.delete(workspaceKey);
    timer.reconnect();
    canSwitchWorkspace();
  }else timer=workspaceTimer(accountKey ? 'arbejde.timer.v1.'+accountKey : 'arbejde.timer.v1');
  timer.reconcile(state.entries);
}
function canApplyCloud(){return !editor.open&&!demoMode&&!timer.snapshot()&&!storageProblem;}
function applyCloudState(next, options){
  if(!canApplyCloud())return false;
  const guard=options?.replaceWorkspace?review.prepareReplace():null;
  if(guard&&!guard.ok){toast(guard.error);return false;}
  const stored=dataStore.save(next,options);
  if(!stored.ok){if(guard)review.cancelReplace(guard.token);return false;}
  dataEpoch++;state=next;
  if(options?.replaceWorkspace)review.invalidate('Valg af anden version efter synkroniseringskonflikt',guard.token);
  if(!location.hash)view=state.settings.preferences?.startupView||'overblik';
  timer.reconcile(state.entries);render();
  return true;
}
function snapshotPanel(){
  if(demoMode)return '';
  const labels={migration:'Før 3.5.3',fallback:'Ekstra før-kopi',restore:'Før seneste erstatning',conflict:'Konto før konfliktvalg'};
  const buttons=Object.entries(labels).filter(([kind])=>dataStore.snapshot(kind)!==null)
    .map(([kind,label])=>`<button type="button" class="button secondary" data-snapshot="${kind}">Hent · ${label}</button>`).join('');
  if(!buttons)return '';
  return `<section class="card settings-section"><h2>Lokale gendannelseskopier</h2><p class="settings-copy muted">Hent en kopi, og brug Importér kopi efter kontrol. Billedfiler ligger separat på enheden og følger ikke med i JSON.</p><div class="backup-actions">${buttons}</div></section>`;
}
app.addEventListener('click',event=>{
  const kind=event.target.closest?.('[data-snapshot]')?.dataset.snapshot;
  if(!kind||demoMode)return;
  const raw=dataStore.snapshot(kind);
  if(raw===null)return toast('Kopien kunne ikke læses.');
  const url=URL.createObjectURL(new Blob([raw],{type:'application/json'}));
  const anchor=document.createElement('a');
  anchor.href=url;anchor.download='arbejde-'+kind+'-'+todayISO()+'.json';
  document.body.append(anchor);anchor.click();anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
});
function restoreWorkspace(next){
  if(timer.snapshot()||demoMode)return formError('Afslut arbejdsdagen og demovisningen først.');
  const guard=review.prepareReplace({recover:true});
  if(!guard.ok)return formError(guard.error);
  const result=dataStore.save(next,{restoreBackup:true});
  if(!result.ok){review.cancelReplace(guard.token);return formError(result.error);}
  state=result.state;dataEpoch++;storageProblem='';jobFilter='';
  review.invalidate('Erstatning af arbejdsrum',guard.token,{recover:true});
  timer.reconcile(state.entries);cloudAccount?.schedule();render();return true;
}
async function copyLocalToAccount(){
  if(!cloudAccount.user||demoMode)return false;
  if(timer.snapshot()){toast('Afslut arbejdsdagen, før du kopierer data.');return false;}
  const local=createDataStore(storage,KEY,{deferMigration:true});
  const next=local.load();
  if(local.error||storage.getItem(KEY)===null){toast('Der er ingen læsbare lokale data at kopiere.');return false;}
  const destination=dataStore, epoch=dataEpoch;
  await copyWorkspacePhotos(next,KEY,destination.key,()=>local.photoOrigin());
  if(destination!==dataStore||dataEpoch!==epoch||!local.isCurrent()||!editor.open||!cloudAccount.user||demoMode||timer.snapshot())return formError('Data er ændret. Kontrollér arbejdsrummet og prøv igen.');
  if(!restoreWorkspace(next))return false;
  toast('De lokale data er kopieret til kontoens arbejdsrum.');
  return true;
}
function connectionLabel(){
  return (navigator.onLine?'Online':'Offline')+' · '+(storageProblem?'Ikke gemt':demoMode?'Demovisning':cloudAccount?.status||'Kun på enheden');
}
function refreshIndicator(){
  const el=document.querySelector('.saved-indicator');
  if(el){el.title=connectionLabel();el.setAttribute('aria-label',el.title);el.classList.toggle('unsaved',Boolean(storageProblem)||!navigator.onLine)}
}
for(const event of ['online','offline'])window.addEventListener(event,refreshIndicator);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){review.due();commute.checkDate();refreshIndicator()}});
window.addEventListener('pageshow',review.due);
window.addEventListener('focus',review.due);
window.addEventListener('beforeunload',event=>{
  if(timer.unsaved||pausedWorkspaces.size){event.preventDefault();event.returnValue=true;}
});
cloudAccount=createCloudAccount({
  canSwitch:canSwitchWorkspace,
  switchWorkspace,getStore:()=>dataStore,readState:()=>{if(storageProblem||!dataStore.isCurrent())throw Error('Arbejde: Gem eller gendan dine lokale data, før synkroniseringen kan fortsætte.');return demoMode?realState:state;},
  applyState:applyCloudState,canApply:canApplyCloud,hasLocal:()=>storage.getItem(workspaceKey)!==null,
  copyLocal:copyLocalToAccount,onSession:({recovery})=>recovery?navigate('indstillinger'):render(),confirm:showConfirm,escape,storage
});
render();
cloudAccount.start(app);
registerUpdates(()=>({
  timer:timer.snapshot(),editor:editor.open,unsaved:commute.unsaved()||timer.unsaved||pausedWorkspaces.size>0||storageProblem||!dataStore.isCurrent(),busy:demoMode||cloudAccount.busy||schedulePending()||Boolean(document.querySelector('#slip-pdf:disabled'))
})).catch(()=>{});
