import {todayISO,addDays,dateLabel,calculateAll,validateEntry,workDate,weekStart,hours,money,isPersonalPlan,isPlannedRestDay} from './domain.js';
import {classifyDay} from './calendar.js';
import {effectiveJob} from './payroll.js';
import {needsPayrollReview} from './review-issues.js';
import {formatTimerElapsed,stopTimer,timerEntryPreset} from './timer-domain.js';
const kindLabels={work:'Arbejdsdag',off:'Fridag',holiday:'Ferie',freeHoliday:'Feriefridag',sick:'Sygdom',absence:'Fravær',unknown:'Uafklaret',unassigned:'Ingen bemanding'};
const normalized=v=>String(v||'').trim().toLocaleLowerCase('da-DK');
const vehicleLabel=v=>/^\d+$/.test(v||'')?`Vogn ${v}`:v||'Vogn ikke valgt';
function occursOn(plan,date){
  return plan.date?plan.date===date:date>=plan.from&&date<=plan.to&&plan.weekdays?.includes(classifyDay(date).weekday);
}
export function plansForDate(state,date=todayISO(),{personal=true}={}){
  return (state.plans || []).filter(p=>occursOn(p,date) && (!personal || isPersonalPlan(state,p)))
    .sort((a,b)=>(a.start||'99:99').localeCompare(b.start||'99:99')||String(a.vehicle).localeCompare(String(b.vehicle),'da',{numeric:true}));
}
export function entriesForPlan(state,plan,date){
  if(!occursOn(plan,date))return [];
  const job=state.jobs.find(j=>j.id===plan.jobId);
  const linked=state.entries.filter(entry=>{
    if(!entry.planId||entry.planId!==plan.id||entry.jobId!==plan.jobId)return false;
    // A repeated plan can cover both dates. Use the same occurrence as
    // prepareBatch, falling back to a plan that only covers the actual start.
    const normal=workDate(entry,job);
    return (occursOn(plan,normal)?normal:entry.date)===date;
  });
  if(linked.length)return linked;
  if(plan.source?.type!=='calendar'||(plan.kind||'work')!=='work'||!normalized(plan.vehicle))return [];
  const related=plansForDate(state,date,{personal:false}).filter(other=>other.jobId===plan.jobId&&
    (other.kind||'work')==='work'&&(!normalized(other.vehicle)||normalized(other.vehicle)===normalized(plan.vehicle)));
  if(related.length!==1||related[0].id!==plan.id)return [];
  const matching=state.entries.filter(entry=>{
    if(entry.planId||entry.type!=='work'||entry.jobId!==plan.jobId||entry.date!==date||normalized(entry.vehicle)!==normalized(plan.vehicle))return false;
    const names=[entry.driver,...String(entry.colleague||'').split(',')].filter(name=>normalized(name));
    return !names.length||names.some(name=>normalized(name)===normalized(plan.driver));
  });
  return matching.length===1?matching:[];
}
export function entryForPlan(state,plan,date){
  return entriesForPlan(state,plan,date)[0]??null;
}
export function plannedRestDay(state,jobId,date=todayISO()){
  return isPlannedRestDay(state,jobId,date);
}
const workPlansOn = (state,jobId,date) => plansForDate(state,date)
  .filter(plan=>plan.jobId===jobId && (plan.kind||'work')==='work');

// Two planned intervals describe parts of a day, not two independent norms.
// The forecast, registration form and timer must propose the same basis.
export function planSchedule(profile,date,plan,workPlans){
  const timed=plan?.start && plan.end;
  const normalStart=timed?plan.start:profile.normalStart,normalEnd=timed?plan.end:profile.normalEnd;
  if (profile.overtimeRule==='atlFixed' && (!plan || workPlans.length===1)
      && normalStart && normalEnd && normalStart!==normalEnd)
    return {normalStart,normalEnd,normalDate:date,overtimeBasis:'fixedSchedule'};
  return {overtimeBasis:'actualStart'};
}

export function plannedEntryPreset(state,plan,date){
  const profile=effectiveJob(state.jobs.find(j=>j.id===plan.jobId),date);
  const type=plan.kind||'work';
  return {
    date,jobId:plan.jobId,scheme:plan.scheme||profile.scheme,type,planId:plan.id,
    restDay:isPlannedRestDay(state,plan.jobId,date),
    start:plan.start||'',end:plan.end||'',
    ...(plan.breakMinutes!=null?{breakMinutes:plan.breakMinutes}:{}),
    ...(type==='work'?planSchedule(profile,date,plan,workPlansOn(state,plan.jobId,date)):{}),
    vehicle:plan.vehicle||'',route:plan.route||'',driver:plan.driver||state.settings?.defaultDriver||'',
    colleague:plan.colleague||'',crew:plan.crew||'Alene',notes:plan.title||''
  };
}

export function timerDraft(state,draft){
  const job=state.jobs.find(j=>j.id===draft.jobId);
  if (!job) throw Error('Timerens job findes ikke længere. Kontrollér arbejdsdagen, før den gemmes.');
  // The plan can be moved, deleted or reassigned while the timer is running.
  // Keep the timer's own times and metadata, dropping a stale link on the draft only.
  const plans=draft.planId?workPlansOn(state,job.id,draft.date):[];
  const plan=plans.find(p=>p.id===draft.planId);
  return {...draft,planId:plan?.id||'',...planSchedule(effectiveJob(job,draft.date),draft.date,plan,plans),
    crew:plan?.crew||'Alene',colleague:plan?.colleague||'',notes:plan?.title||''};
}
export function upcomingPlans(state,days=28){const rows=[];for(let i=0;i<=days&&rows.length<7;i++){const date=addDays(todayISO(),i);for(const plan of plansForDate(state,date))if((plan.kind||'work')==='work')rows.push({plan,date});}return rows.slice(0,7);}
export function timerEstimate(state,timer,now=Date.now()) {
  const job=state.jobs.find(item=>item.id===timer.jobId);
  if (!job) return 'Vælg job for at se et lønoverslag.';
  let draft;
  try { draft=timerDraft(state,timerEntryPreset(stopTimer(timer,now),{adjustDST:true})); }
  catch (error) { return error.message; }
  if (!draft.end) return 'Lønoverslag vises efter første hele minut.';
  const entry={...draft,id:'preview-'+timer.id,empties:0,waste:[],extras:[],restMode:'auto',overtimeMode:'auto'};
  // A Sunday night can overlap Monday even when its normal workweek is different.
  // Check neighbouring dates and timer ids first. Only the pay calculation is weekly.
  const yesterday=addDays(draft.date,-1),tomorrow=addDays(draft.date,1);
  const adjacent=state.entries.filter(item=>item.timerId===timer.id || (item.jobId===job.id && item.date>=yesterday && item.date<=tomorrow));
  const warnings=validateEntry(entry,{...state,entries:adjacent});
  if (warnings.length) return 'Lønoverslag afventer · '+warnings[0];
  const monday=weekStart(draft.date);
  const entries=state.entries.filter(item=>item.jobId===job.id && weekStart(workDate(item,job))===monday);
  const result=calculateAll({...state,entries:[...entries,entry]}).find(row=>row.entry.id===entry.id);
  if (!result || result.rateMissing || !job.hourlyRate && !result.job?.hourlyRate) return 'Udfyld lønsatser for at se et lønoverslag.';
  const detached=timer.planId&&!draft.planId?' · planen er ændret, kontrollér tider og job':'';
  return `Vejledende · ${hours(result.paidHours)} betalte timer · ${money(result.grossPay)} brutto${needsPayrollReview(result)?' · kontrollér tillæg og overarbejde':''}${detached}`;
}
function planRow(ctx,plan,date){const info=classifyDay(date,ctx.state.jobs.find(job=>job.id===plan.jobId));const e=ctx.escape,entry=entryForPlan(ctx.state,plan,date),kind=plan.kind||'work',label=plan.restDay?'Ugentlig fridag':kindLabels[kind]||'Planlagt';return `<article class="today-plan ${entry?'today-plan-done':''}"><div class="today-plan-date"><span>${e(dateLabel(date,{weekday:'short'}))}</span><b>${Number(date.slice(-2))}</b></div><div class="today-plan-copy"><span class="surface-label">${e(label)} · Uge ${e(info.week)} · ${e(info.label)}${plan.scheme?' · '+e(plan.scheme)+' dage':''}</span><h3>${e(plan.title||vehicleLabel(plan.vehicle))}</h3><p>${e([vehicleLabel(plan.vehicle),plan.driver||((plan.people||[]).join(' / '))].filter(Boolean).join(' · '))}</p><div class="today-plan-tags"><span class="badge">${kind==='work'?(plan.start&&plan.end?`${e(plan.start)} – ${e(plan.end)}`:'Tider ikke angivet'):e(label)}</span>${plan.source?.type==='pdf'?`<span class="source-badge">PDF · uge ${Number(plan.source.week)||'—'}</span>`:''}${entry?'<span class="badge success">Registreret</span>':''}</div>${plan.restDay?'<p class="muted small">Arbejder du på fridagen? Vælg Arbejdsdag i registreringen.</p>':''}</div><button class="button ${entry?'secondary':'primary'}" data-planned-entry="${e(plan.id)}" data-plan-date="${date}">${entry?'Se registrering':kind==='work'?'Registrér dagen':kind==='off'?'Registrér fridag':'Se plan'}</button></article>`;}
export function renderTimerHeader(ctx){const t=ctx.isDemo?null:ctx.timer.snapshot();if(!t)return '';return `<button class="timer-header-pill" data-nav="daglig" aria-label="Åbn din aktive arbejdsdag"><i class="status-dot"></i><span>${t.status==='stopped'?'Klar til at gemme':t.status==='paused'?'Pause':'På arbejde'}</span><b data-timer-elapsed>${formatTimerElapsed(ctx.timer.elapsed())}</b></button>`;}
export function renderDaySummary(ctx){const t=ctx.isDemo?null:ctx.timer.snapshot();if(t)return `<section class="day-summary card"><img src="./assets/brand/time.png" alt=""><div><span class="surface-label">DIN ARBEJDSDAG</span><h3>${t.status==='stopped'?'Afslut og gem din registrering':t.status==='paused'?'Du har sat arbejdsdagen på pause':'Arbejdsdagen er i gang'}</h3><p>${ctx.escape([t.vehicle&&vehicleLabel(t.vehicle),t.driver].filter(Boolean).join(' · '))}</p></div><b data-timer-elapsed>${formatTimerElapsed(ctx.timer.elapsed())}</b><button class="button secondary" data-nav="daglig">Åbn arbejdsdag</button></section>`;
  const next=upcomingPlans(ctx.state)[0];return `<section class="day-summary card"><img src="./assets/brand/calendar.png" alt=""><div><span class="surface-label">${next?.date===todayISO()?'DAGENS PLAN':'NÆSTE ARBEJDSDAG'}</span><h3>${next?ctx.escape(`${dateLabel(next.date,{weekday:'long',day:'numeric',month:'long'})} · ${vehicleLabel(next.plan.vehicle)}`):'Få din vagtplan ind i kalenderen'}</h3><p>${next?ctx.escape(next.plan.driver||next.plan.title):'Indlæs jeres PDF, vælg dig selv eller en vogn, og gennemgå de foreslåede dage.'}</p></div><button class="button secondary" data-nav="${next?'daglig':'planimport'}">${next?'Se min arbejdsdag':'Importér vagtplan (PDF)'}</button></section>`;}
export function renderDailyTools(ctx){const e=ctx.escape,t=ctx.isDemo?null:ctx.timer.snapshot(),today=todayISO(),plans=plansForDate(ctx.state,today),workPlans=plans.filter(p=>(p.kind||'work')==='work'&&!entryForPlan(ctx.state,p,today));let timer='';
  if(t){
    ctx.timer.onEstimate?.((snapshot,now)=>timerEstimate(ctx.state,snapshot,now));
    const paused=t.status==='paused',stopped=t.status==='stopped',job=ctx.state.jobs.find(j=>j.id===t.jobId);timer=`<section class="card work-timer"><div class="work-timer-top"><div><span class="surface-label">${stopped?'KLAR TIL REGISTRERING':'DIN AKTUELLE ARBEJDSDAG'}</span><h2>${stopped?'Timeren er stoppet':paused?'Tid til en pause':'Arbejdsdagen er i gang'}</h2></div><span class="badge ${paused?'accent':'success'}">${stopped?'Ikke gemt endnu':paused?'Pause':'Kører'}</span></div><div class="timer-clock" data-timer-elapsed>${formatTimerElapsed(ctx.timer.elapsed())}</div><div class="timer-details"><span>Startet<b>${e(new Date(t.startedAt).toLocaleTimeString('da-DK',{hour:'2-digit',minute:'2-digit'}))}</b></span><span>Ubetalt pause<b data-timer-pause>${Math.round(ctx.timer.pauseMs()/60000)} min.</b></span><span>Job<b>${e(job?.name||'Vælg job ved afslutning')}</b></span></div><p class="timer-estimate" data-timer-estimate></p><p class="timer-assignment">${e([t.vehicle&&vehicleLabel(t.vehicle),t.driver,t.route].filter(Boolean).join(' · ')||'Du kan tilføje vogn og tur, når arbejdsdagen gemmes.')}</p><div class="timer-buttons">${stopped?'<button class="button primary" data-timer-action="finish">Gennemgå & gem arbejdsdag</button>':`<button class="button secondary" data-timer-action="${paused?'resume':'pause'}">${paused?'Fortsæt arbejdet':'Start pause'}</button><button class="button primary" data-timer-action="stop">Stop & registrér</button>`}<button class="text-button" data-timer-action="discard">Kassér timer</button></div><p class="timer-hint">Lønoverslaget er for denne vagt og kan omfatte akkordgaranti. Starttid og pauser gemmes på denne enhed. Efter stop gennemgår du tider og opgaver, før dagen tæller med. Registreringen bruger hele minutter.</p></section>`;
  }else if(ctx.state.settings.preferences?.showTimer!==false) timer=`<section class="card work-timer timer-ready"><div class="work-timer-top"><div><span class="surface-label">ÉT TRYK, NÅR DU MØDER IND</span><h2>Klar til din arbejdsdag?</h2></div><img src="./assets/brand/time.png" alt=""></div><p>Start timeren, når arbejdet begynder. Hold styr på pauserne, og stop, når du er færdig. Dagens plan følger med.</p>${workPlans.length?`<label class="field timer-plan-choice">Brug dagens plan<select id="timer-plan-choice"><option value="">Start uden en plan</option>${workPlans.map(p=>`<option value="${e(p.id)}" ${workPlans.length===1?'selected':''}>${e([vehicleLabel(p.vehicle),p.driver||p.title].filter(Boolean).join(' · '))}</option>`).join('')}</select></label>`:''}<div class="timer-buttons"><button class="button primary" data-timer-action="start">Start arbejdsdag</button><button class="button secondary" data-action="new">Registrér manuelt</button></div><p class="timer-hint">Timeren fortsætter, hvis du skifter side eller lukker appen. Arbejdstid og løn gemmes først efter din gennemgang.</p></section>`;
  const next=upcomingPlans(ctx.state).filter(x=>x.date>today).slice(0,4);
  return timer+`<section class="card daily-plan-list"><div class="panel-head"><div><span class="surface-label">${e(dateLabel(today,{weekday:'long',day:'numeric',month:'long'}))} · Uge ${classifyDay(today,ctx.job).week} · ${e(classifyDay(today,ctx.job).label)}</span><h2>Min plan i dag</h2></div><button class="text-button" data-nav="planimport">Importér PDF ↗</button></div>${plans.length?`<div class="today-plan-list">${plans.map(p=>planRow(ctx,p,today)).join('')}</div>`:'<div class="empty-state compact"><h3>Ingen planlagt vagt i dag</h3><p>Du kan registrere din arbejdsdag manuelt.</p></div>'}<div class="daily-profile-note">${e(ctx.state.settings.defaultDriver?`Viser planer for ${ctx.state.settings.defaultDriver}`:ctx.state.settings.defaultVehicle?`Viser planer for ${vehicleLabel(ctx.state.settings.defaultVehicle)}`:'Viser dine importerede og manuelt oprettede planer')} · <button class="text-button" data-nav="indstillinger">Ret standardvalg</button></div></section>${next.length?`<section class="card daily-upcoming"><div class="panel-head"><div><span class="surface-label">DET NÆSTE PÅ PROGRAMMET</span><h2>Kommende arbejdsdage</h2></div><button class="text-button" data-nav="kalender">Se kalender ↗</button></div><div class="today-plan-list">${next.map(x=>planRow(ctx,x.plan,x.date)).join('')}</div></section>`:''}`;
}
