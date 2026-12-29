// The initial form is a view. It can contain defaults, translated labels,
// disabled inputs and trimmed values which were never saved on the record.
import {addDays, calculateAll, money, payPeriod, summarize, weekStart, workDate} from './domain.js';
import {needsPayrollReview} from './review-issues.js';
import {rateKeys} from './payroll.js';
import {originalDocument} from './storage-migration.js';

const same = (a,b) => Object.is(a,b) || (a && b && typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));

export function validateDraft(state,changes) {
  return originalDocument({...state,...changes},state);
}

export function changedFields(original, initial, current) {
  const result = {...original};
  for (const key of new Set([...Object.keys(initial), ...Object.keys(current)])) {
    if (same(initial[key],current[key]) && Object.hasOwn(initial,key) === Object.hasOwn(current,key)) continue;
    if (!Object.hasOwn(current,key)) delete result[key];
    else if (key === 'extras') {
      result.extras = current.extras.map(extra => {
        const saved = original.extras?.find(item => item.id === extra.id);
        const first = initial.extras?.find(item => item.id === extra.id);
        return saved && first ? changedFields(saved,first,extra) : extra;
      });
    } else result[key] = current[key];
  }
  return result;
}

export function entryDraft(original, initial, current) {
  const result = changedFields(original,initial,current);
  // Absences have no work inputs. A deliberate conversion to work needs
  // the required work fields, even where an input started at zero.
  if (original.type !== 'work' && current.type === 'work') {
    for (const key of ['start','end','breakMinutes','empties','crew','waste','extras']) result[key] = current[key];
  }
  if (current.type === 'work' && initial.overtimeMode !== current.overtimeMode && current.overtimeMode === 'auto')
    delete result.overtimeTier2Minutes;
  // Historical times can exist without a selected basis. Editing a note
  // or an allocation must not opt that shift into the current defaults.
  if (current.type === 'work' && current.overtimeBasis === 'fixedSchedule' && initial.overtimeBasis !== 'fixedSchedule') {
    for (const key of ['normalStart','normalEnd','normalDate']) result[key] = current[key];
  }
  // An inactive field is not an instruction to erase a previous timetable.
  if (current.type === 'work' && current.overtimeBasis !== 'fixedSchedule') {
    if (!Object.hasOwn(current,'normalStart'))
      for (const key of ['normalStart','normalEnd','normalDate']) if (Object.hasOwn(original,key)) result[key] = original[key];
    if (original.normalDate && current.date && current.date !== original.date) {
      const offset = (Date.parse(original.normalDate)-Date.parse(original.date))/86400000;
      if (Number.isFinite(offset)) result.normalDate = addDays(current.date,offset);
    }
  }
  return result;
}

// Batch creation is also used to validate single shifts. It normally moves an
// edit to the end and writes computed rest flags. Keep the original position
// and the explicit draft instead. Replacing another day is a separate action.
export function singleEdit(batch, entries, draft) {
  if (batch.errors.length && batch.offEntries.length) {
    const message = 'Denne dato har en fridag. Ret fridagen særskilt for at bevare begge registreringer.';
    batch.errors[0] = message;
    batch.rows[0].errors[0] = message;
  }
  if (batch.errors.length) return batch;
  if (batch.offEntries.length || batch.additions.length !== 1 || !entries.some(item => item.id === draft.id))
    throw Error('En rettelse kan kun ændre den valgte registrering. Kontrollér de øvrige dage særskilt.');
  batch.rows[0].shift = draft;
  batch.additions = [draft];
  batch.entries = batch.previewEntries = entries.map(item => item.id === draft.id ? draft : item);
  return batch;
}

export function commitDraft(state, changes, save, render) {
  const keys = Object.keys(changes);
  if (keys.every(key => same(state[key],changes[key]))) return true;
  const previous = {...state};
  Object.assign(state,changes);
  try {
    if (save() !== false) return true;
  } catch { /* Restore both the model and the UI behind the open form. */ }
  for (const key of keys) {
    if (Object.hasOwn(previous,key)) state[key] = previous[key];
    else delete state[key];
  }
  render();
  return false;
}

const outcome = ['actualHours','paidHours','baseHours','guaranteeHours','overtimeTier1Hours','overtimeTier2Hours',
  'grossPay','choice','holidayAccrual','pensionEmployee','pensionEmployer','sh','other','rateMissing',
  'dayIndex','nominalHours','extraDay','overtimeTier2Clamped','overtimeWarnings'];

// Recalculate only the old and new work weeks, plus their neighbours for
// overnight shifts. Contract changes can affect the entire job history.
export function compareDraft(state, calculations, {entry, job, entryId = entry?.id}) {
  const before = calculations.find(row => row.entry.id === entryId);
  const oldJobs = new Map(state.jobs.map(item => [item.id,item]));
  const original = job && oldJobs.get(job.id);
  const periodChanged = job && ['periodType','periodAnchor','payday','paydayOffset','name','employer'].some(key => original[key] !== job[key]);
  if (job && !periodChanged && job.payroll === original.payroll && rateKeys.every(key => job[key] === original[key]))
    return {before,after:before,periods:[]};
  const jobs = job ? state.jobs.map(item => item.id === job.id ? job : item) : state.jobs;
  const contracts = new Map(jobs.map(item => [item.id,item]));
  const changedWeeks = [];
  if (entry) {
    if (!before) throw Error('Den oprindelige registrering mangler. Åbn formularen igen.');
    for (const shift of [before.entry,entry]) {
      const monday = Date.parse(weekStart(workDate(shift,contracts.get(shift.jobId))));
      changedWeeks.push({jobId:shift.jobId,monday});
    }
  }
  const relevant = item => {
    if (job) return item.jobId === job.id;
    const time = Date.parse(item.date);
    return changedWeeks.some(({jobId,monday}) => item.jobId === jobId && time >= monday-8*86400000 && time < monday+15*86400000);
  };
  const prior = calculations.filter(row => relevant(row.entry));
  const entries = prior.map(row => entry && row.entry.id === entry.id ? entry : row.entry);
  const proposed = calculateAll({...state,jobs,entries});
  // Neighbouring weeks are context for overnights. Never replace a complete
  // historical result with a calculation at the edge of the limited window.
  const affected = row => {
    if (job || row.entry.id === entryId) return true;
    const time = Date.parse(workDate(row.entry,contracts.get(row.entry.jobId)));
    return changedWeeks.some(({jobId,monday}) => row.entry.jobId === jobId &&
      time >= monday-2*86400000 && time < monday+9*86400000);
  };
  const updated = new Map(proposed.filter(affected).map(row => [row.entry.id,row]));
  const after = updated.get(entryId);
  const periods = new Map();
  const note = (row,contract) => {
    // Løn uses the calendar date of the start, even with a separate normal date.
    const period = payPeriod(contract,row.entry.date);
    const key = JSON.stringify([contract.id,period.start,period.end]);
    if (!periods.has(key)) periods.set(key,{jobId:contract.id,start:period.start,end:period.end,before:[],after:[]});
    return periods.get(key);
  };
  for (const old of prior) {
    const next = updated.get(old.entry.id);
    if (!next) continue;
    const differentPeriod = periodChanged && !same(payPeriod(original,old.entry.date),payPeriod(job,old.entry.date));
    if ((job || old !== before) && !differentPeriod && !outcome.some(key => !same(old[key],next[key])) &&
        !(job && rateKeys.some(key => old.job[key] !== next.job[key]))) continue;
    note(old,oldJobs.get(old.entry.jobId));
    note(next,contracts.get(next.entry.jobId));
  }
  if (periods.size) {
    const bounds = new Map();
    for (const item of periods.values()) {
      const range = bounds.get(item.jobId) || {start:item.start,end:item.end};
      if (item.start < range.start) range.start = item.start;
      if (item.end > range.end) range.end = item.end;
      bounds.set(item.jobId,range);
    }
    const collect = (row,contract,key) => {
      const range = bounds.get(row.entry.jobId);
      if (!range || row.entry.date < range.start || row.entry.date > range.end) return;
      const period = payPeriod(contract,row.entry.date);
      const bucket = periods.get(JSON.stringify([contract.id,period.start,period.end]));
      if (bucket) {
        bucket[key].push(row);
        bucket[key+'Payday'] = period.payday;
      }
    };
    for (const old of calculations) {
      const next = updated.get(old.entry.id) || old;
      collect(old,oldJobs.get(old.entry.jobId),'before');
      collect(next,contracts.get(next.entry.jobId),'after');
    }
  }
  return {before,after,periods:[...periods.values()].map(item => ({...item,
    before:reviewSummary(item.before),after:reviewSummary(item.after)
  }))};
}

function reviewSummary(rows) {
  const sum = summarize(rows);
  if (rows.some(needsPayrollReview)) sum.provisional = true;
  return sum;
}

const minutes = hours => Math.round((hours || 0)*60);
function amount(row) {
  if (row.rateMissing) return 'Lønsats mangler';
  return money(row.grossPay) + (row.provisional || needsPayrollReview(row) ||
    row.overtimeReviewEntries || row.overtimeTier2ClampedEntries ? ' (foreløbig)' : '');
}
function details(row) {
  return 'Arbejdet ' + minutes(row.actualHours) + ' min. · Garanti ' + minutes(row.guaranteeHours) +
    ' min. · Sats 1 ' + minutes(row.overtimeTier1Hours) + ' min. · Sats 2 ' + minutes(row.overtimeTier2Hours) + ' min.';
}
const change = (a,b) => a.rateMissing || b.rateMissing ? 'Forskellen kan ikke opgøres' : 'Forskel i brutto ' + money(b.grossPay-a.grossPay);

export function showComparison(form, comparison, escape) {
  const target = form.querySelector('[data-review-preview]');
  const {before,after,periods} = comparison;
  const rows = [];
  if (before && after) rows.push(
    '<div class="entry-review-row needs-review"><b>Nuværende beregning · '+amount(before)+'</b><span>'+details(before)+'</span>'+
    '<b>Foreslået beregning · '+amount(after)+'</b><span>'+details(after)+'</span><strong>'+change(before,after)+'</strong></div>');
  const summary = periods.map(item => {
    const {before:a,after:b} = item;
    const saved = [['Egen pension','pensionEmployee'],['Arbejdsgiverpension','pensionEmployer'],['Frivalg','choice'],
      ['Ferie','holidayAccrual'],['SH','sh'],['Øvrig opsparing','other']].filter(([,key]) => a[key] !== b[key]);
    return '<div class="entry-review-row"><b>'+escape(item.start+' – '+item.end)+'</b><span>Nuværende · '+amount(a)+'</span>'+
      '<span>Foreslået · '+amount(b)+'</span><strong>'+change(a,b)+'</strong>'+
      (item.beforePayday !== item.afterPayday ? '<span>Løndag '+escape((item.beforePayday || '—')+' → '+(item.afterPayday || '—'))+'</span>' : '')+
      saved.map(([label,key]) => '<span>'+label+' '+money(a[key])+' → '+money(b[key])+'</span>').join('')+'</div>';
  }).join('');
  rows.push(summary ? '<details'+(periods.length <= 2 ? ' open' : '')+'><summary class="button secondary">Berørte lønperioder · '+
    periods.length+'</summary><div class="entry-review">'+summary+'</div></details>' : '<span>Ingen registrerede lønperioder påvirkes.</span>');
  target.innerHTML = rows.join('');
}

export function focusIssue(form,issue) {
  if (!issue?.field) return;
  let control = form.elements.namedItem(issue.field);
  if (issue.field === 'overtimeTier2Minutes' && control?.disabled) control = form.elements.overtimeMode;
  if (['normalDate','normalStart','normalEnd'].includes(issue.field) && control?.disabled) control = form.elements.overtimeBasis;
  if (!control || control.disabled) return;
  const label = control.closest('label');
  label?.classList.add('entry-review-alert');
  const hint = document.createElement('span');
  hint.id = 'review-edit-reason';
  hint.textContent = [issue.title,issue.question || issue.reason].filter(Boolean).join(' · ');
  hint.className = 'full entry-review-row needs-review';
  label?.before(hint);
  const target = form.querySelector('[data-review-preview]');
  const anchor = issue.field === 'overtimeTier2Minutes' ? form.querySelector('[data-manual-tier]') : control.closest('fieldset') || label;
  if (anchor && target && form.elements.overtimeMode) anchor.after(target);
  control.setAttribute('aria-describedby', [control.getAttribute('aria-describedby'),hint.id].filter(Boolean).join(' '));
  control.focus({preventScroll:true});
  control.scrollIntoView({block:'center'});
}
