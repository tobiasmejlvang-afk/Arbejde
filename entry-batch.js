import {addDays, calculateAll, clockChange, dailyNorm, dateLabel, durationText, hours, isPlannedRestDay, isRestDay, money, uid, validateEntry, weekStart, workDate} from './domain.js';
import {classifyDay} from './calendar.js';
import {plansForDate} from './daily-tools.js';

const weekdays = ['Mandag','Tirsdag','Onsdag','Torsdag','Fredag','Lørdag','Søndag'];
export const repeatModes = [
  ['weekdays','Kun hverdage'], ['all','Alle kalenderdage'], ['weekends','Kun weekender'],
  ['planned','Kun planlagte arbejdsdage'], ['days','Vælg ugedage'], ['dates','Vælg datoer']
];
const timestamp = date => Date.parse(date+'T00:00:00Z');
const validDate = date => Number.isFinite(timestamp(date)) && new Date(timestamp(date)).toISOString().slice(0,10) === date;
const delta = (from,to) => (timestamp(to)-timestamp(from))/86400000;
function dateRange(from,until) {
  if (!validDate(from) || !validDate(until)) return {dates:[],error:'Angiv gyldige datoer.'};
  const days = delta(from,until);
  if (days < 0) return {dates:[],error:'Slutdato skal være på eller efter startdato.'};
  if (days > 366) return {dates:[],error:'Vælg højst ét år ad gangen.'};
  return {dates:Array.from({length:days+1},(_,i)=>addDays(from,i))};
}
export function batchControls(select) {
  return `<fieldset class="entry-waste-group full" data-repeat hidden>
    <legend>Gentag registrering</legend>${select('repeatMode','Medtag i perioden',repeatModes,'weekdays')}
    <div class="entry-waste entry-date-options" data-days hidden>${weekdays.map((name,i)=>`<label><input type="checkbox" name="repeatWeekday" value="${i+1}"><span>${name}</span></label>`).join('')}</div>
    <div class="entry-waste entry-date-options" data-dates hidden></div>
    <p class="muted small">Datoerne angiver faktisk start. Ved nattevagt flytter den normale dato med. Tid, tur og manuelle valg gælder alle valgte datoer.</p>
  </fieldset>`;
}
export function updateBatchControls(form) {
  const block=form.querySelector('[data-repeat]');
  if (!block) return;
  const {date,until,repeatMode}=form.elements;
  block.hidden=!until.value || until.value===date.value;
  const weekdaysBlock=block.querySelector('[data-days]');
  weekdaysBlock.hidden=repeatMode.value!=='days';
  const dateBlock=block.querySelector('[data-dates]');
  dateBlock.hidden=repeatMode.value!=='dates';
  const key=date.value+'/'+until.value;
  if (!block.hidden && !dateBlock.hidden && dateBlock.dataset.key!==key) {
    const checked=new Set(new FormData(form).getAll('repeatDate'));
    dateBlock.dataset.key=key;
    dateBlock.innerHTML=dateRange(date.value,until.value).dates.map(day=>
      `<label><input type="checkbox" name="repeatDate" value="${day}" ${checked.has(day)?'checked':''}><span>${dateLabel(day,{weekday:'short',year:'numeric'})}</span></label>`).join('');
  }
}
function selectDay(state,entry,day,offset,{mode,days,dates}) {
  const weekday=new Date(timestamp(day)).getUTCDay()||7;
  switch (mode) {
    case 'all': return true;
    case 'weekdays': return weekday<=5;
    case 'weekends': return weekday>=6;
    case 'days': return days.includes(String(weekday));
    case 'dates': return dates.includes(day);
    case 'planned': return plansForDate(state,addDays(day,offset)).some(p=>p.jobId===entry.jobId && (p.kind||'work')==='work');
    default: return false;
  }
}

// Build the complete transaction before touching state. Preview and save share the same selection,
// dates, replacements and validation. A normal work date can differ from the actual shift start.
export function prepareBatch(state,entry,{until=entry.date,mode='weekdays',days=[],dates=[],replaceOff=false,editId}={}) {
  const range=dateRange(entry.date,until);
  const rows=[], offEntries=[], errors=[];
  const job=state.jobs.find(item=>item.id===entry.jobId);
  const offset=validDate(entry.normalDate)?delta(entry.date,entry.normalDate):0;
  const offByDate=new Map();
  for (const item of state.entries) {
    if (item.id!==editId && item.jobId===entry.jobId && item.type==='off') offByDate.set(item.date,item);
  }
  if (range.error) errors.push(range.error);
  else if (range.dates.length>1 && (entry.timerId || editId)) errors.push('En gemt registrering eller tidsmåling kan kun bruges én gang.');
  else if (!job) errors.push('Vælg et job.');
  else for (const date of range.dates) {
    if (range.dates.length>1 && !selectDay(state,entry,date,offset,{mode,days,dates})) continue;
    const shift={...entry,date,id:editId||uid(),extras:entry.extras.map(extra=>editId?extra:{...extra,id:uid()})};
    if (entry.normalDate && validDate(entry.normalDate)) shift.normalDate=addDays(date,offset);
    const normal=workDate(shift,job);
    if (!editId && entry.planId) {
      const covered = day => plansForDate(state,day,{personal:false}).some(p=>p.id===entry.planId && p.jobId===entry.jobId);
      // A repeated overnight shift could otherwise claim the same occurrence
      // once by its normal date and again by the following shift's start.
      if (!covered(normal) && (range.dates.length>1 || date===normal || !covered(date))) shift.planId='';
    }
    const off=shift.type==='work' && offByDate.get(normal);
    if (off) offEntries.push(off);
    if (shift.type==='work') {
      if (off && replaceOff && shift.restMode==='auto' && !isPlannedRestDay(state,entry.jobId,normal)) shift.restMode='rest';
      shift.restDay=isRestDay(shift,state);
    } else if (shift.type==='off') shift.restDay=entry.restDay===true && !!editId || isPlannedRestDay(state,entry.jobId,normal);
    rows.push({shift,normal,off,errors:[]});
  }
  if (!rows.length && !errors.length) errors.push('Ingen datoer valgt. Kontrollér perioden og dit valg af dage.');
  const removed=new Set(replaceOff?offEntries.map(item=>item.id):[]);
  const entries=state.entries.filter(item=>item.id!==editId && !removed.has(item.id));
  // A shift lasts less than 24 hours. An actual overlap can only start on this
  // date or an adjacent one, while a shared work date may cross midnight.
  const additions=[], nearby=new Map(), byNormal=new Map(), timerRows=[];
  function index(item) {
    if (entry.timerId && item.timerId===entry.timerId) timerRows.push(item);
    if (item.jobId!==entry.jobId) return;
    const normal=workDate(item,job);
    if (!nearby.has(item.date)) nearby.set(item.date,[]);
    if (!byNormal.has(normal)) byNormal.set(normal,[]);
    nearby.get(item.date).push(item);
    byNormal.get(normal).push(item);
  }
  if (rows.length>1) for (const item of entries) index(item);
  for (const row of rows) {
    if (row.off && !replaceOff) row.errors.push('Fridag registreret. Markér erstatning for at fortsætte.');
    const check=rows.length===1 ? entries : [...new Set([
      ...timerRows, ...(byNormal.get(row.normal)||[]),
      ...[-1,0,1].flatMap(d=>nearby.get(addDays(row.shift.date,d))||[])
    ])];
    row.errors.push(...validateEntry(row.shift,{...state,entries:check}));
    if (row.errors.length) errors.push(row.shift.date+' · '+row.errors.join(' '));
    else {
      additions.push(row.shift);
      entries.push(row.shift);
      if (rows.length>1) index(row.shift);
    }
  }
  return {rows,errors,offEntries,additions:errors.length?[]:additions,entries:errors.length?state.entries:entries,previewEntries:entries,job};
}
export function batchFromForm(form,state,entry,editId) {
  const data=new FormData(form);
  return prepareBatch(state,entry,{
    until:data.get('until')||entry.date, mode:data.get('repeatMode')||'weekdays',
    days:data.getAll('repeatWeekday'), dates:data.getAll('repeatDate'),
    replaceOff:data.has('replaceOff'),editId
  });
}

// Preview only affected weeks while retaining all existing shifts that share the weekly allowance.
export function projectBatch(state,batch) {
  const {job,rows,previewEntries}=batch;
  const weeks=new Set(rows.filter(row=>!row.errors.length).map(row=>weekStart(row.normal)));
  if (!weeks.size) return;
  const dates=new Set([...weeks].flatMap(monday=>Array.from({length:7},(_,i)=>addDays(monday,i))));
  // A night shift assigned to Monday can start on the calendar Sunday
  // of a proposed holiday benefit in the preceding week.
  const offDates=new Set(rows.filter(r=>!r.errors.length&&r.shift.type==='off').map(r=>r.shift.date));
  const relevant=previewEntries.filter(e=>e.jobId===job.id && (dates.has(workDate(e,job)) || offDates.has(e.date)));
  const results=new Map(calculateAll({...state,entries:relevant}).map(row=>[row.entry.id,row]));
  for (const row of rows) {
    if (row.errors.length) continue;
    const result=results.get(row.shift.id);
    row.result=result;
    if (result && row.shift.overtimeMode==='manual') {
      const auto=result.automaticTier2Minutes/60;
      if (Math.abs(result.overtimeTier2Hours-auto)>1e-8 || result.overtimeTier2Clamped)
        row.warning=`Manuel fordeling afviger. Automatisk beregning giver ${hours(result.overtimeHours-auto)} t. på sats 1 og ${hours(auto)} t. på sats 2.`;
    }
  }
}
function classification(date,job) {
  const day=classifyDay(date,job);
  return [dateLabel(date,{weekday:'short',year:'numeric'}),'uge '+day.week,day.label].filter(Boolean).join(' · ');
}
export function showBatch(form,state,batch,escape) {
  const {job,rows,errors,offEntries}=batch;
  const fields=form.elements;
  form.querySelector('[data-replace-off]').hidden=!offEntries.length;
  fields.replaceOff.disabled=!offEntries.length;
  if (!offEntries.length) fields.replaceOff.checked=false;
  form.querySelector('[data-replace-off-hint]').textContent=offEntries.length?
    'Disse fridage erstattes ved gemning · '+offEntries.map(item=>dateLabel(item.date,{year:'numeric'})).join(', ')+'. Kontrollér fridagsvalget.':'';
  projectBatch(state,batch);
  const first=rows[0];
  form.querySelector('#norm-hint').textContent=!first?'—':first.shift.restDay?'Ugentlig fridag · fuldt overarbejde':
    hours(first.result?.nominalHours??dailyNorm(first.shift.scheme,first.normal,job))+' t. · '+first.shift.scheme+' dage pr. uge';
  form.querySelector('#calendar-rest-day-hint').textContent=first?
    'Normal arbejdsdato · '+classification(first.normal,job)+(isPlannedRestDay(state,job.id,first.normal)?' · Ugentlig fridag i kalenderen':''):'';
  const display=form.querySelector('#entry-preview');
  const items=rows.map(({shift,normal,errors,result,warning,off})=>{
    const warnings=[...errors,warning,...(result?.overtimeWarnings||[]).filter(w=>!warning||!w.startsWith('Manuel fordeling afviger'))].filter(Boolean);
    if (result?.overtimeTier2Clamped) warnings.push('Sats 2 begrænses til de beregnede overarbejdstimer.');
    const dates=classification(shift.date,job)+(shift.date!==normal?' → '+classification(normal,job):'');
    return `<li class="entry-review-row${warnings.length?' needs-review':''}"><b>${escape(dates)}</b>
      <span>${shift.restDay?'Ugentlig fridag · ':''}${off&&!errors.length?'Erstatter fridag · ':''}${result?(result.rateMissing?'Udfyld lønsats':money(result.grossPay)):''}</span>
      ${result?`<span>Arbejdet ${hours(result.actualHours)} t. · Betalt ${hours(result.paidHours)} t. · Overarbejde ${hours(result.overtimeHours)} t.</span>`:''}
      ${result && (result.overtimeHours || shift.overtimeMode==='manual')?`<span>Sats 1 <b>${hours(result.overtimeTier1Hours)} t.</b> · Sats 2 <b>${hours(result.overtimeTier2Hours)} t.</b></span>`:''}
      ${result?.sundayHolidayHours?`<span>Heraf søn- og helligdage · ${durationText(result.sundayHolidayHours)}${result.rateMissing?'':' · '+money(result.sundayHolidayPay)+' inkl. timetillæg'}</span>`:''}
      ${warnings.map(w=>'<span class="entry-review-alert">'+escape(w)+'</span>').join('')}</li>`;
  }).join('');
  display.innerHTML=rows.length?`<div class="entry-review-title">Forhåndsvisning · ${rows.length} ${rows.length===1?'dato':'datoer'}
    ${errors.length?' · Ret konflikter før gemning':''}</div><ul class="entry-review">${items}</ul>`:
    `<div class="preview-info">${escape(errors[0])}</div>`;
}

function pauseRow(field,pause={}) {
  return `<div class="entry-pause-row" data-pause>
    ${field('pauseTime','Start',pause.start||'','time','required')}
    ${field('pauseDuration','Minutter',pause.minutes||'','number','required min="1" max="1439" step="1"')}
    <button class="button secondary" type="button" data-remove-pause>Fjern</button>
  </div>`;
}
export function breakControls(entry,field,select) {
  return `<fieldset class="entry-waste-group full" data-pauses>
    <legend>Pauser</legend>
    <div class="form-grid">${field('breakMinutes','Pause i alt (min.)',entry.breakMinutes,'number','min="0" max="1439" step="1" required')}
      ${field('breakStart','Start på pause (valgfrit)',entry.breakStart,'time')}
      <label class="check-field full"><input name="paidBreak" type="checkbox" ${entry.paidBreak?'checked':''}><span>Betalt pause</span></label>
    </div>
    <div data-pause-list>${(entry.breaks||[]).map(p=>pauseRow(field,p)).join('')}</div>
    <button class="button secondary" type="button" data-add-pause>Angiv flere pauser</button>
    <p class="muted small">Angiv placering for præcis fordeling mellem satser. Ved flere pauser lægges minutterne sammen.</p>
  </fieldset>
  <div class="full" data-clock-change hidden>
    ${select('dstMinutes','Urskift under vagten',[[0,'Ingen korrektion'],[-60,'Sommertid · træk 60 min. fra'],[60,'Vintertid · læg 60 min. til']],entry.dstMinutes||0)}
    <p class="muted small">Kontrollér start og slut. Timeren bruger den målte forskel ved urskift.</p>
  </div>`;
}
export function bindPauses(form,field,preview) {
  const panel=form.querySelector('[data-pause-list]');
  const fields=form.elements;
  form.querySelector('[data-add-pause]').onclick=()=>{
    if (!panel.children.length && Number(fields.breakMinutes.value)>0)
      panel.insertAdjacentHTML('beforeend',pauseRow(field,{start:fields.breakStart.value,minutes:fields.breakMinutes.value}));
    panel.insertAdjacentHTML('beforeend',pauseRow(field));
    preview();
    panel.lastElementChild.querySelector('input').focus();
  };
  panel.addEventListener('click',event=>{
    if (!event.target.closest('[data-remove-pause]')) return;
    event.target.closest('[data-pause]').remove();
    if (!panel.children.length) { fields.breakMinutes.value=0; fields.breakStart.value=''; }
    preview();
  });
}
export function updatePauses(form,work,event) {
  const fields=form.elements, list=form.querySelector('[data-pause-list]');
  const multiple=list.children.length>0;
  fields.breakStart.closest('label').hidden=multiple;
  fields.breakStart.disabled=!work || multiple;
  fields.breakMinutes.readOnly=multiple;
  if (multiple) fields.breakMinutes.value=Array.from(list.querySelectorAll('[name="pauseDuration"]')).reduce((n,f)=>n+Number(f.value),0);
  const date=fields.date.value,start=fields.start.value,end=fields.end.value;
  const change=clockChange({type:'work',date,start,end});
  if (['date','start','end'].includes(event?.target?.name) && !change) fields.dstMinutes.value='0';
  const clock=form.querySelector('[data-clock-change]');
  clock.hidden=!change && !Number(fields.dstMinutes.value);
  fields.dstMinutes.disabled=!work || clock.hidden;
}
