import {overlappingSlips} from './payroll-review.js';
import {needsPayrollReview} from './review-issues.js';
import {classifyDay} from './calendar.js';
import * as reviewEditor from './review-editor.js';
import {cycleHelp,routeCycleLabel,routeParity,routeYear} from './route-cycle.js';
import {checkFields,retainHistory,effectiveJob} from './payroll.js';
import { defaultJob, defaultPreferences, uid, todayISO, addDays, payPeriod, paydaysBetween, money, hours, durationText, summarize, validateState, WASTE_TYPES } from './domain.js';
import { entryForPlan, plannedRestDay, plannedEntryPreset } from './daily-tools.js';

const typeLabels = { work: 'Arbejdsdag', sick: 'Sygdom', off: 'Fridag', holiday: 'Ferie', freeHoliday: 'Feriefridag', absence: 'Fravær' };
const weekdays = ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag', 'Søndag'];
const routeParities = { all: 'Alle uger', even: 'Lige uger', odd: 'Ulige uger' };
const overtimeRules = { manual: 'Manuel fordeling', atlFixed: 'Automatisk efter normal arbejdstid / dagsnorm' };
const overtimeRateTypes = { total: 'Fuld timeløn inklusive tillæg', supplement: 'Tillæg oven i normal timeløn' };
const restDayOvertimeRules = { review: 'Kræver kontrol efter lokal aftale', first3: 'Første 3 timer sats 1, derefter sats 2', tier2: 'Sats 2 fra første time' };
const periodLabels = { month: 'Kalendermåned', '14days': '14 dage' };
const pensionBases = { gross: 'Bruttoløn', grossWithAccruals: 'Bruttoløn med ferie- og frivalgsopsparing' };
const jobNormalHours = job => job.normalStart && job.normalEnd ? `${job.normalStart}–${job.normalEnd}` : '';
const percentText = value => `${number(value).toLocaleString('da-DK')} %`;
const payrollProfileFields = {
  hourlyRate: ['Normal timeløn', money],
  weekdayHours: ['5-dages uge · timer mandag–torsdag', value => `${hours(value)} timer`],
  fridayHours: ['5-dages uge · timer fredag', value => `${hours(value)} timer`],
  overtimeRate: ['Overarbejde · sats 1', money],
  overtimeRate2: ['Overarbejde · sats 2', money],
  overtimeRule: ['Fordeling af overarbejde', value => overtimeRules[value || 'manual']],
  overtimeRateType: ['Overarbejdssatser angives som', value => overtimeRateTypes[value || 'total']],
  restDayOvertimeRule: ['Sats på ugentlig fridag', value => restDayOvertimeRules[value || 'review']],
  pensionEmployee: ['Pension · eget bidrag', percentText],
  pensionEmployer: ['Pension · arbejdsgiver', percentText],
  pensionBase: ['Pensionsgrundlag', value => pensionBases[value || 'gross']],
  holidayPercent: ['Ferieopsparing', percentText],
  choicePercent: ['Frivalgsopsparing', percentText],
  periodType: ['Lønperiode', value => periodLabels[value]],
  periodAnchor: ['Første dag i en 14-dages periode', value => dateText(value)],
  paydayOffset: ['Dage fra periodens slutning til løndag', String],
  scheme: ['Arbejdsuge', value => schemeLabel(value)],
  startDate: ['Ansættelsesdato', value => dateText(value)],
  sickPayPercent: ['Løn ved sygdom', percentText]
};
const payrollProfileTextFields = ['overtimeRule', 'overtimeRateType', 'restDayOvertimeRule', 'pensionBase', 'periodType', 'periodAnchor', 'scheme', 'startDate'];
const ui = { month: null, calendarSource: null, calendarMode: 'work', work: { query: '', job: '', type: '', month: '' } };
let latestPayrollProfileRead = 0;
let latestPayslipRead = 0;
const safeDate = value => new Date(`${String(value).slice(0, 10)}T12:00:00`);
const isoDate = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const schemeLabel = scheme => Number(scheme) === 3 ? '3 dage · 12,33 t/dag' : Number(scheme) === 4 ? '4 dage · 9,25 t/dag' : '5 dage · timeløn';
const attr = (ctx, value) => ctx.escape(String(value ?? ''));
const selected = (a, b) => String(a ?? '') === String(b ?? '') ? ' selected' : '';
const checked = value => value ? ' checked' : '';
const getJob = (ctx, id) => ctx.state.jobs.find(job => job.id === id);
const jobName = (ctx, id) => getJob(ctx, id)?.name || 'Intet job';
const dateText = value => value ? safeDate(value).toLocaleDateString('da-DK', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const number = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const rowsFor = ctx => (ctx.calcs || []).map(row => row.entry ? row : { entry: row, actualHours: 0, overtimeHours: 0, grossPay: 0 });
const brandIcon = (name, className = 'panel-icon', size = 40) => `<img class="${className}" src="assets/brand/${name}.png" alt="" width="${size}" height="${size}" decoding="async">`;

function pageHeading(icon, label, title, description, actions = '') {
  return `<div class="page-heading"><div class="page-intro">${brandIcon(icon, 'page-title-icon', 64)}<div class="page-heading-copy"><span class="section-label">${label}</span><h1>${title}</h1><p class="muted">${description}</p></div></div>${actions ? `<div class="heading-actions">${actions}</div>` : ''}</div>`;
}

export function renderPeriodSummary(ctx, rows = ctx.rows || [], period = ctx.range) {
  const totals = summarize(rows);
  const sickRows = rows.filter(row => row.entry.type === 'sick');
  const payday = period?.payday;
  const payslips = (ctx.state.payslips || []).filter(slip => (!ctx.jobFilter || slip.jobId === ctx.jobFilter)
    && (ctx.periodMode === 'pay' ? slip.periodStart >= period?.start && slip.periodEnd <= period?.end
      : slip.payday >= period?.start && slip.payday <= period?.end)).sort((a, b) => b.payday.localeCompare(a.payday));
  const overlaps = overlappingSlips(ctx.state.payslips || []);
  const manual = payslips.some(slip => overlaps.has(slip));
  const provisional = rows.some(needsPayrollReview);
  const paidNet = manual ? null : payslips.reduce((total, slip) => total + Math.round(slip.netPay * 100), 0) / 100;
  const recordedPay = manual ? null : payslips.reduce((total, slip) => total + Math.round(slip.grossPay * 100), 0) / 100;
  const payRows = [
    ['Normal løn', totals.normalWorkHours + totals.overtimeHours, totals.normalWorkPay + totals.overtimeBasePay, 'baseHours'],
    ['Sygeløn', totals.sickPaidHours, totals.sickPay, 'sickHours'],
    ['Overtidstillæg · sats 1', totals.overtimeTier1Hours, totals.overtimeTier1SupplementPay, 'overtimeTier1Hours'],
    ['Overtidstillæg · sats 2', totals.overtimeTier2Hours, totals.overtimeTier2SupplementPay, 'overtimeTier2Hours']
  ];
  const specialWork = totals.sundayHolidayHours ? `<div data-pay-line="sundayHolidayHours">
    <dt>Heraf søn- og helligdage<small>${durationText(totals.sundayHolidayHours)} · inkl. timetillæg</small></dt>
    <dd><strong>${totals.rateMissing?'Kontrollér satser':money(totals.sundayHolidayPay)}</strong>
    ${totals.rateMissing?'':`<small>Heraf tillæg ${money(totals.sundayHolidaySupplementPay)}</small>`}</dd></div>` : '';
  const slipHours = key => payslips.every(slip => typeof slip[key] === 'number' && Number.isFinite(slip[key]))
    ? hours(payslips.reduce((total, slip) => total + slip[key], 0)) + ' t.' : 'Ikke oplyst';
  const comparison = manual
    ? '<div class="period-pay-comparison"><h3>Sammenligning af lønperioden</h3><p class="text-amber">Overlappende lønsedler. Afstem perioderne manuelt i Lønkontrol. Timer og beløb vises kun for hver enkelt lønseddel.</p></div>'
    : ctx.periodMode === 'pay' && payslips.length ? `<div class="period-pay-comparison"><h3>Sammenligning af lønperioden</h3><table class="period-hours-comparison"><caption class="muted">Timer fordelt på lønposter</caption><thead><tr><th scope="col">Lønpost</th><th scope="col">App</th><th scope="col">Lønseddel</th></tr></thead><tbody>${payRows.map(([label, quantity, , key]) => `<tr data-pay-hours="${key}"><th scope="row">${label}</th><td><strong>${hours(quantity)} t.</strong></td><td>${slipHours(key)}</td></tr>`).join('')}</tbody></table><p class="muted small">Normal løn omfatter også grundlønnen for overarbejde. Tillæggenes timer indgår allerede i normaltimerne. Lønseddeltimer vises, når de er angivet for alle periodens lønsedler.</p><details class="period-amount-comparison"><summary>Se sammenligning af beløb</summary><dl><div><dt>Appens registrerede bruttoløn</dt><dd>${money(totals.grossPay)}</dd></div><div><dt>Lønsedlernes ferieberettigede løn</dt><dd>${money(recordedPay)}</dd></div><div><dt>Forskel · app minus lønsedler</dt><dd>${money((Math.round(totals.grossPay * 100) - Math.round(recordedPay * 100)) / 100)}</dd></div></dl><p class="muted small">Afvigelsen kan skyldes manglende dage eller satsfordeling.</p></details></div>` : '';
  return `<section class="card period-summary" aria-label="Sygdom og løn i den valgte periode">
    <div class="panel-head"><div><span class="surface-label">DEN VALGTE PERIODE</span><h2>Sygdom & løn samlet</h2><p>${attr(ctx, dateText(period?.start))} – ${attr(ctx, dateText(period?.end))}</p></div><div class="row-actions">${payday ? `<span class="badge">Løndag ${attr(ctx, dateText(payday))}</span>` : ''}<button type="button" class="button secondary" data-panel-action="new-payslip">Tilføj udbetaling</button><button type="button" class="button subtle" data-panel-action="import-payslips">Importér lønudbetalinger</button></div></div>
    <div class="period-summary-grid">
      <div class="period-income"><h3>Lønberegning · timer</h3><dl>${payRows.map(([label, quantity, amount, key]) => `<div data-pay-line="${key}"><dt>${label}${key === 'baseHours' ? '<small>Inkl. grundløn for overarbejde</small>' : ''}</dt><dd><strong>${hours(quantity)} t.</strong><small>${money(amount)}</small></dd></div>`).join('')}${totals.extraPay?`<div><dt>Øvrige tillæg</dt><dd>${money(totals.extraPay)}</dd></div>`:''}<div class="period-hours-total"><dt>Betalte timer i alt</dt><dd><strong>${hours(totals.paidHours)} t.</strong></dd></div><div class="period-income-total"><dt>Brutto i alt</dt><dd>${money(totals.grossPay)}</dd></div>${specialWork}</dl><p class="muted">Overtidstillæggenes timer indgår allerede i normaltimerne.</p></div>
      <div class="period-illness"><h3>Sygdom</h3><strong>${totals.sickDays} ${totals.sickDays === 1 ? 'dag' : 'dage'}</strong><p>${hours(totals.sickHours)} planlagte timer</p><p>${money(totals.sickPay)} i beregnet sygeløn</p>${sickRows.length ? `<details><summary>Se sygedagene</summary><ul>${sickRows.map(row => `<li><button type="button" class="text-button" data-panel-action="edit-entry" data-id="${attr(ctx, row.entry.id)}">${attr(ctx, dateText(row.entry.date))}</button><span>${attr(ctx, jobName(ctx, row.entry.jobId))}</span><b>${money(row.grossPay)}</b></li>`).join('')}</ul></details>` : '<p class="muted">Ingen sygedage registreret i perioden.</p>'}</div>
      <div class="period-payout"><h3>${payslips.length ? 'Netto ifølge lønsedler' : 'Forventet løn'}</h3><strong>${manual ? 'Afstem manuelt' : money(payslips.length ? paidNet : totals.grossPay)}</strong><p>${manual ? 'Se de enkelte udbetalinger nedenfor.' : payslips.length ? 'Samlet nettobeløb på de registrerede lønsedler.' : 'Estimeret løn før skat og eget pensionsbidrag.'}</p>${payday ? `<p>Forventet løndag ${attr(ctx, dateText(payday))}.</p>` : '<p class="muted">Vælg Lønperiode og et job for at se løndatoen.</p>'}${!payslips.length ? '<p class="muted">Tilføj lønsedlens nettobeløb, når lønnen er udbetalt.</p>' : ''}${totals.rateMissing ? '<p class="text-amber">Der mangler satser. Lønoverslaget er ufuldstændigt.</p>' : provisional ? '<p class="text-amber">Foreløbig beregning. Gennemgå markeringerne i Kontrolcenter.</p>' : ''}</div>
    </div>${comparison}${payslips.length ? `<div class="period-payments"><h3>Lønudbetalinger</h3><p class="muted small">${ctx.periodMode === 'pay' ? 'Lønsedler for den viste lønperiode.' : 'Udbetalinger med løndag i den viste måned. Vælg Lønperiode for at sammenholde samme datointerval.'} Ferieberettiget løn bruges som sammenligningsgrundlag for appens løn.</p><ul>${payslips.map(slip => `<li><div><strong>${attr(ctx, dateText(slip.payday))} · ${attr(ctx, jobName(ctx, slip.jobId))}</strong><p>${attr(ctx, dateText(slip.periodStart))} – ${attr(ctx, dateText(slip.periodEnd))}</p><p>Ferieberettiget løn ${money(slip.grossPay)} · ${slip.payday > todayISO() ? 'Til udbetaling efter skat' : 'Udbetalt efter skat'} ${money(slip.netPay)}</p>${slip.sickHours !== undefined || slip.sickPay !== undefined ? `<p>Sygdom på lønsedlen${slip.sickHours !== undefined ? ` · ${hours(slip.sickHours)} timer` : ''}${slip.sickPay !== undefined ? ` · ${money(slip.sickPay)}` : ''}</p>` : ''}${slip.notes ? `<p class="muted">${attr(ctx, slip.notes)}</p>` : ''}</div><div class="row-actions"><button type="button" class="button subtle" data-panel-action="edit-payslip" data-id="${attr(ctx, slip.id)}">Ret</button><button type="button" class="button subtle danger" data-panel-action="delete-payslip" data-id="${attr(ctx, slip.id)}">Slet</button></div></li>`).join('')}</ul></div>` : ''}<input id="payslips-file" type="file" accept="application/json,.json" hidden></section>`;
}

function field(ctx, label, name, value = '', options = {}) {
  const { type = 'text', required = false, min, max, step, maxLength, hint, full = false, placeholder = '', list } = options;
  return `<label class="field${full ? ' full' : ''}"><span>${label}</span><input name="${name}" type="${type}" value="${attr(ctx, value)}"${required ? ' required' : ''}${min !== undefined ? ` min="${min}"` : ''}${max !== undefined ? ` max="${max}"` : ''}${step !== undefined ? ` step="${step}"` : ''}${maxLength !== undefined ? ` maxlength="${maxLength}"` : ''}${placeholder ? ` placeholder="${attr(ctx, placeholder)}"` : ''}${list ? ` list="${attr(ctx, list)}"` : ''}>${hint ? `<small class="field-hint muted">${hint}</small>` : ''}</label>`;
}

function selectField(ctx, label, name, value, options, full = false) {
  return `<label class="field${full ? ' full' : ''}"><span>${label}</span><select name="${name}">${options.map(([key, text]) => `<option value="${attr(ctx, key)}"${selected(value, key)}>${attr(ctx, text)}</option>`).join('')}</select></label>`;
}

function schemeField(ctx, value) {
  return selectField(ctx, 'Arbejdsuge', 'scheme', value, [[3, '3 dage · akkord · 12,33 timer pr. dag'], [4, '4 dage · akkord · 9,25 timer pr. dag'], [5, '5 dage · timeløn']]);
}

function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function calendarMonth(ctx) {
  const incoming = ctx.calendarDate instanceof Date ? isoDate(ctx.calendarDate) : ctx.calendarDate;
  if (incoming && incoming !== ui.calendarSource) { ui.calendarSource = incoming; ui.month = incoming; }
  const value = ui.month || incoming || todayISO();
  const date = safeDate(value);
  return new Date(date.getFullYear(), date.getMonth(), 1, 12);
}

function plansOn(ctx, date) {
  const weekday = safeDate(date).getDay() || 7;
  return (ctx.state.plans || []).filter(plan => plan.date ? plan.date === date : date >= plan.from && date <= plan.to && (plan.weekdays || []).map(Number).includes(weekday));
}

function planSource(ctx, plan) {
  const source = plan.source;
  if (!source) return '<span class="muted">Egen arbejdsplan</span>';
  const label = source.type === 'pdf' ? 'PDF' : 'Kalenderfil';
  return `<span class="source-badge">${label}${source.week ? ` · uge ${Number(source.week)}` : ''}</span><small class="plan-source">${attr(ctx, source.fileName || '')}${source.page ? ` · side ${Number(source.page)}` : ''}${source.row ? ` · række ${attr(ctx, source.row)}` : ''}</small>`;
}

function calendarPlanChip(ctx, plan, date) {
  if(plan.originalCollectionDate&&plan.kind==='unassigned')return '<button class="calendar-chip calendar-plan calendar-informational" data-panel-action="edit-plan" data-id="'+attr(ctx,plan.id)+'" title="Tømning flyttet fra '+attr(ctx,plan.originalCollectionDate)+' · afventer køreplan"><span class="calendar-chip-compact">Flyt</span><span class="calendar-chip-detail">Flyttet tømning · ingen vagtplan</span></button>';
  const imported = Boolean(plan.source);
  const registered = plan.source?.type === 'calendar' && Boolean(entryForPlan(ctx.state, plan, date));
  const kind = plan.kind || 'work';
  const labels = { work: 'Arbejde', off: plan.restDay ? 'Ugentlig fridag' : 'Fridag', holiday: 'Ferie', freeHoliday: 'Feriefridag', sick: 'Sygdom', absence: 'Fravær', unassigned: 'Ingen bemanding', unknown: 'Uafklaret plan' };
  const people = plan.driver || (plan.people || []).join(', ');
  const vehicle = plan.vehicle ? /^\d+$/.test(String(plan.vehicle).trim()) ? `Vogn ${plan.vehicle}` : String(plan.vehicle) : '';
  const identity = [vehicle, people].filter(Boolean).join(' · ');
  const time = plan.start && plan.end ? `${plan.start}–${plan.end}` : 'Planlagt · ingen tider';
  const compact = registered ? 'Gemt' : plan.restDay ? 'Fridag' : kind === 'work' ? 'Plan' : labels[kind] || 'Plan';
  return `<button class="calendar-chip calendar-plan${imported ? ' calendar-pdf' : ''}${['unassigned', 'unknown'].includes(kind) ? ' calendar-informational' : ''}" data-panel-action="register-plan" data-id="${attr(ctx, plan.id)}" data-date="${date}" title="${attr(ctx, `${labels[kind] || 'Plan'} · ${identity || plan.title || 'Arbejdsplan'} · ${time}`)}" aria-label="${attr(ctx, `${registered ? 'Registreret · ' : ''}${labels[kind] || 'Plan'} · ${identity || plan.title || 'Arbejdsplan'} · ${time}`)}"><span class="calendar-chip-compact" aria-hidden="true">${attr(ctx, compact)}</span><span class="calendar-chip-detail">${attr(ctx, registered ? 'Registreret · se arbejdsdag' : kind === 'work' ? time : labels[kind] || 'Plan')}</span>${identity ? `<small class="calendar-chip-detail">${attr(ctx, identity)}</small>` : ''}<small class="calendar-chip-meta calendar-chip-detail">${attr(ctx, plan.title || jobName(ctx, plan.jobId))}</small>${imported ? `<span class="source-badge calendar-chip-detail">${plan.source.type === 'pdf' ? 'PDF' : 'Kalenderfil'}${plan.source.week ? ` · uge ${Number(plan.source.week)}` : ''}</span>` : ''}</button>`;
}

function calendarEntryChip(ctx, entry, calculation) {
  const work = entry.type === 'work';
  const timemap = work && entry.workTimeSource === 'timemap' && Number.isInteger(entry.recordedWorkMinutes);
  const type = typeLabels[entry.type] || 'Registrering';
  const vehicle = String(entry.vehicle || '').trim();
  const numericVehicle = /^\d+$/.test(vehicle);
  const vehicleLabel = numericVehicle ? `Vogn ${vehicle}` : vehicle;
  let compact = entry.type === 'freeHoliday' ? 'Fri' : type;
  if (work) compact = numericVehicle ? `V${vehicle}` : 'Vagt';
  const label = [type, dateText(entry.date), work && `${entry.start || ''}–${entry.end || ''}`,
    work && vehicleLabel, timemap && `Arbejdstid fra Timemap: ${hours(calculation?.actualHours || 0)} timer`, jobName(ctx, entry.jobId)].filter(Boolean).join(' · ');
  const detail = work
    ? `${attr(ctx, entry.start || '')}–${attr(ctx, entry.end || '')}<small>${attr(ctx, hours(calculation?.actualHours || 0))} t.${timemap ? ' · Timemap' : ''}${number(calculation?.overtimeHours) > 0 ? ' · OT' : ''}</small>${vehicleLabel ? `<small class="calendar-entry-vehicle">${attr(ctx, vehicleLabel)}</small>` : ''}`
    : attr(ctx, type);
  return `<button class="calendar-chip calendar-entry${work ? '' : ' calendar-absence'}" data-panel-action="edit-entry" data-id="${attr(ctx, entry.id)}" title="${attr(ctx, label)}" aria-label="${attr(ctx, label)}"><span class="calendar-chip-compact" aria-hidden="true">${attr(ctx, compact)}</span><span class="calendar-chip-detail">${detail}</span></button>`;
}

function paydaysIn(ctx, from, to) {
  const result = new Map();
  for (const job of ctx.state.jobs) {
    for(const period of paydaysBetween(job,from,to)){
      if(!result.has(period.payday))result.set(period.payday,[]);
      const note=period.ordinaryPayday?' · '+period.paydayNote+' fra '+dateText(period.ordinaryPayday):'';
      result.get(period.payday).push({name:job.name,note});
    }
  }
  return result;
}

export function renderCalendar(ctx) {
  const month = calendarMonth(ctx);
  const monthISO = isoDate(month);
  const first = addDays(monthISO, -((month.getDay() + 6) % 7));
  const last = addDays(first, 41);
  const paydays = paydaysIn(ctx, first, last);
  const byDate = new Map();
  for (const entry of ctx.state.entries) {
    if (!byDate.has(entry.date)) byDate.set(entry.date, []);
    byDate.get(entry.date).push(entry);
  }
  const calcMap = new Map(rowsFor(ctx).map(row => [row.entry.id, row]));
  const monthLabel = month.toLocaleDateString('da-DK', { month: 'long', year: 'numeric' });
  const monthEntries = ctx.state.entries.filter(entry => entry.date.startsWith(monthISO.slice(0, 7))).length;
  return `${pageHeading('calendar', 'PLANLÆG DIN ARBEJDSTID', 'Kalender', 'Se arbejdsplaner, fravær og løndage.', '<button class="button primary" data-nav="planimport">Importér plan</button><button class="button secondary" data-panel-action="new-plan">+ Ny plan</button>')}
    <section class="card calendar-surface"><div class="calendar-monthbar"><div class="calendar-month-title"><span class="surface-label">DIN MÅNED</span><h2>${attr(ctx, monthLabel)}</h2></div><div class="calendar-toolbar-meta"><span class="badge">${monthEntries} registreringer</span><div class="month-navigation"><button class="icon-button" aria-label="Forrige måned" data-panel-action="prev-month">‹</button><button class="button secondary" data-panel-action="current-month">I dag</button><button class="icon-button" aria-label="Næste måned" data-panel-action="next-month">›</button></div></div></div>
    <div class="calendar-quick-actions"><div class="segmented" role="group" aria-label="Handling ved tryk på en kalenderdato"><button type="button" data-panel-action="calendar-work-mode" aria-pressed="${ui.calendarMode === 'work'}" class="${ui.calendarMode === 'work' ? 'active' : ''}">Registrér dag</button><button type="button" data-panel-action="calendar-off-mode" aria-pressed="${ui.calendarMode === 'weeklyOff'}" class="${ui.calendarMode === 'weeklyOff' ? 'active' : ''}">Ugentlig fridag</button></div><p class="muted">${ui.calendarMode === 'weeklyOff' ? 'Tryk på datoen for din fridag i en 3- eller 4-dages uge.' : 'Tryk på datoen for at registrere arbejde eller fravær.'}</p></div>
    <div class="calendar-legend"><span><i class="legend-dot"></i>Registreret arbejde</span><span><i class="legend-dot plan-dot"></i>Arbejdsplan</span><span><i class="legend-dot absence-dot"></i>Fravær & fri</span><span><i class="legend-dot payday-dot"></i>Løndag</span></div>
    <div class="calendar-scroll calendar-with-weeks"><div class="calendar-weekdays"><span class="calendar-week-label">Uge</span>${weekdays.map(day => `<span>${day.slice(0, 3)}</span>`).join('')}</div><div class="calendar-grid">${Array.from({ length: 42 }, (_, index) => {
      const date = addDays(first, index);
      const day=classifyDay(date,ctx.job||ctx.state.jobs[0]);
      const entries = byDate.get(date) || [];
      // One unlinked entry can share a vehicle or date with several plans.
      // Only a confirmed match may hide a plan's registration button.
      const plans = plansOn(ctx, date).filter(plan => plan.restDay || plan.kind === 'unassigned' || plan.source?.type === 'calendar' ||
        !entryForPlan(ctx.state, plan, date));
      const dailyPaydays = paydays.get(date) || [];
      const outside = date.slice(0, 7) !== monthISO.slice(0, 7);
      const weekLabel = `Uge ${day.week} i ${day.weekYear}`;
      const weekNumber = day.weekday === 1
        ? `<span class="calendar-week-number" title="${weekLabel}"><span class="sr-only">Uge </span>${day.week}<span class="sr-only"> i ${day.weekYear}</span></span>`
        : '';
      return `${weekNumber}<div class="calendar-cell${outside ? ' outside' : ''}${date === todayISO() ? ' today' : ''}"><button class="calendar-day-number" data-panel-action="calendar-add" data-date="${date}" aria-label="${ui.calendarMode === 'weeklyOff' ? 'Markér ugentlig fridag' : 'Registrer'} ${attr(ctx, dateText(date))}, ${weekLabel}">${safeDate(date).getDate()}</button>
        ${day.official||day.mark||day.local?`<span class="pay-holiday">${attr(ctx,day.label)}</span>`:''}
        ${dailyPaydays.map(job => `<span class="calendar-chip calendar-payday" title="${attr(ctx, `Løndag · ${job.name}${job.note}`)}"><span class="calendar-chip-detail">Lønudbetaling</span><span class="calendar-chip-compact">Løn</span></span>`).join('')}
        ${entries.map(entry => calendarEntryChip(ctx, entry, calcMap.get(entry.id))).join('')}
        ${plans.map(plan => calendarPlanChip(ctx, plan, date)).join('')}
      </div>`;
    }).join('')}</div></div><div class="calendar-help"><p>Vælg handlingen ovenfor, og tryk på datoen. Åbn en vagt for at se detaljerne.</p><span class="muted">Løndage følger dine kontrakter.</span></div></section>
    <section class="card"><div class="panel-head"><div class="panel-title-group">${brandIcon('time')}<div><span class="surface-label">EN FAST RYTME</span><h2>Dine arbejdsplaner</h2></div></div><button class="button secondary" data-panel-action="new-plan">+ Opret plan</button></div>${ctx.state.plans.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Plan</th><th>Periode</th><th>Arbejdsdage</th><th>Tid</th><th>Kilde</th><th><span class="sr-only">Handlinger</span></th></tr></thead><tbody>${ctx.state.plans.map(plan => `<tr><td><strong>${attr(ctx, plan.title || 'Arbejdsplan')}</strong>${plan.originalCollectionDate?`<small>Normal tømning ${attr(ctx,plan.originalCollectionDate)} · ${plan.kind==='unassigned'?'Afventer køreplan':'Flyttet'}</small>`:''}<small class="muted">${attr(ctx, jobName(ctx, plan.jobId))}</small>${plan.driver || plan.people?.length ? `<small class="muted">${attr(ctx, plan.driver || plan.people.join(', '))}</small>` : ''}</td><td>${plan.date ? dateText(plan.date) : `${dateText(plan.from)} – ${dateText(plan.to)}`}</td><td>${(plan.weekdays || [safeDate(plan.date).getDay() || 7]).map(day => weekdays[Number(day) - 1]?.slice(0, 3)).join(', ')}</td><td>${plan.start && plan.end ? `${attr(ctx, plan.start)}–${attr(ctx, plan.end)}` : 'Tid ikke angivet'}</td><td class="plan-source-note">${planSource(ctx, plan)}</td><td class="row-actions"><button class="button subtle" data-panel-action="edit-plan" data-id="${attr(ctx, plan.id)}">Ret</button><button class="button subtle danger" data-panel-action="delete-plan" data-id="${attr(ctx, plan.id)}">Slet</button></td></tr>`).join('')}</tbody></table></div>` : `<div class="empty-state">${brandIcon('calendar', 'empty-art', 84)}<h3>Find din faste rytme</h3><p>Vælg ugedage og arbejdstider. Planen giver dig et udgangspunkt, når du registrerer dagen.</p><button class="button primary" data-panel-action="new-plan">Opret din første arbejdsplan</button></div>`}</section>`;
}

export function renderJobs(ctx) {
  const percent = percentText;
  const importControl = ctx.state.jobs.length ? '<button class="button secondary" type="button" data-panel-action="import-payroll-profile">Importér lønprofil</button>' : '';
  return `${pageHeading('job', 'DIT ANSÆTTELSESFORHOLD', 'Job & kontrakter', 'Dine aftaler er grundlaget. Her hænger arbejdstid, løn og opsparing sammen.', `<button type="button" class="button secondary" data-pay="tab:rules">Lønregler &amp; Aftaler</button>${importControl}<button class="button primary" data-panel-action="new-job">+ Opret job</button>`)}
    <input id="payroll-profile-file" type="file" accept="application/json,.json" hidden>
    <div class="jobs-stack">${ctx.state.jobs.map(item=>effectiveJob(item,todayISO())).map(job => `<section class="card contract-card"><div class="contract-card-header"><div class="contract-identity">${brandIcon('job', 'contract-emblem', 64)}<div><span class="surface-label">${attr(ctx, job.employer || 'DIN ARBEJDSPLADS')}</span><h2>${attr(ctx, job.name)}</h2><p class="muted">${attr(ctx, job.role || job.employment || 'Din arbejdsaftale')}</p></div></div><div class="contract-status">${job.id === ctx.state.settings.defaultJobId ? '<span class="badge accent">Dit standardjob</span>' : '<span class="badge">Jobkontrakt</span>'}</div></div>
    <div class="contract-body"><section class="contract-section"><span class="contract-section-title">LØN & SATSER</span><div class="contract-primary-rate"><span class="muted">Normal timeløn</span><strong>${money(job.hourlyRate)}</strong><small>pr. time før skat</small></div>
    <div class="contract-rate-grid"><span class="muted">Overarbejde · sats 1${job.overtimeRateType === 'supplement' ? ' · tillæg' : ' · fuld timeløn'}</span><strong>${money(job.overtimeRate)} <small>/ time</small></strong></div>
    <div class="contract-rate-grid"><span class="muted">Overarbejde · sats 2${job.overtimeRateType === 'supplement' ? ' · tillæg' : ' · fuld timeløn'}</span>${job.overtimeRate2 > 0 ? `<strong>${money(job.overtimeRate2)} <small>/ time</small></strong>` : '<small class="muted">Ikke angivet</small>'}</div>
    ${job.overtimeRateType === 'supplement' ? `<p class="muted small">Samlet timeløn ved overarbejde · sats 1 ${money(number(job.hourlyRate) + number(job.overtimeRate))} · sats 2 ${money(number(job.hourlyRate) + number(job.overtimeRate2))}.</p>` : ''}<div class="contract-rate-grid"><span class="muted">Fordeling af overarbejde</span><strong>${overtimeRules[job.overtimeRule || 'manual']}</strong></div>
    ${job.overtimeRule === 'atlFixed' && jobNormalHours(job) ? `<div class="contract-rate-grid"><span class="muted">Normal arbejdstid</span><strong>${attr(ctx, jobNormalHours(job))}</strong></div>` : ''}
    ${!number(job.hourlyRate) ? '<p class="notice">Tilføj dine satser for at få et lønoverslag.</p>' : ''}</section>
    <section class="contract-section"><span class="contract-section-title">DIN ARBEJDSAFTALE</span><dl class="job-details"><div><dt>Arbejdsuge</dt><dd>${schemeLabel(job.scheme)}</dd></div><div><dt>Lønperiode</dt><dd>${job.periodType === '14days' ? '14 dage' : 'Kalendermåned'}</dd></div><div><dt>Ansættelse</dt><dd>${attr(ctx, job.employment || 'Ikke angivet')}</dd></div><div><dt>Startdato</dt><dd>${dateText(job.startDate)}</dd></div><div><dt>Løndag for perioden</dt><dd>${dateText(payPeriod(job, todayISO()).payday)}</dd></div></dl></section>
    <section class="contract-section"><span class="contract-section-title">OPSPARING & FRIHED</span><dl class="job-details"><div><dt>Pension · dig / arbejdsgiver</dt><dd>${percent(job.pensionEmployee)} / ${percent(job.pensionEmployer)}</dd></div><div><dt>Pensionsgrundlag</dt><dd>${pensionBases[job.pensionBase || 'gross']}</dd></div><div><dt>Frivalgsopsparing</dt><dd>${percent(job.choicePercent)}</dd></div><div><dt>Ferieopsparing</dt><dd>${percent(job.holidayPercent)}</dd></div><div><dt>Ferie / feriefridage årligt</dt><dd>${number(job.holidayDays)} / ${number(job.freeHolidayDays)} dage</dd></div><div><dt>Løn ved sygdom</dt><dd>${percent(job.sickPayPercent)}</dd></div></dl></section></div>
    <div class="contract-footer">${job.notes ? `<p class="muted contract-notes">${attr(ctx, job.notes)}</p>` : '<p class="muted">Aftalen bruges automatisk på registreringer til dette job.</p>'}<div class="row-actions"><button class="button secondary" data-panel-action="edit-job" data-id="${attr(ctx, job.id)}">Ret kontrakt</button><button class="button subtle danger" data-panel-action="delete-job" data-id="${attr(ctx, job.id)}">Slet job</button></div></div></section>`).join('')}</div>
    ${!ctx.state.jobs.length ? `<section class="card empty-state">${brandIcon('job', 'empty-art', 96)}<h2>Dit første job starter her</h2><p>Tilføj din kontrakt. Så følger timer, overarbejde og løn dine egne aftaler.</p><button class="button primary" data-panel-action="new-job">Opret job</button></section>` : ''}
    <div class="card info-card"><div class="panel-title-group">${brandIcon('pay')}<div><span class="surface-label">GODT AT VIDE</span><h3>Din kontrakt, omsat til overblik</h3></div></div><p class="muted">Ved 3- og 4-dages uge bruges akkordgarantien på de første aftalte arbejdsdage, også når du arbejder kortere. Tid over dagsnormen og ekstra arbejdsdage beregnes som overarbejde. Ved 5-dages uge bruges de faktisk arbejdede timer.</p><p class="muted">Retter du kontrakten, genberegnes jobbets registreringer. Beløb er overslag før skat; pension, feriepenge og frivalg vises særskilt.</p></div>`;
}

function filteredRows(ctx) {
  const { query, job, type, month } = ui.work;
  const search = query.trim().toLocaleLowerCase('da-DK');
  return rowsFor(ctx).filter(row => {
    const entry = row.entry;
    const haystack = [entry.date, entry.vehicle, entry.route, entry.notes, entry.note, entry.driver, entry.colleague, jobName(ctx, entry.jobId), typeLabels[entry.type]].join(' ').toLocaleLowerCase('da-DK');
    return (!job || entry.jobId === job) && (!type || entry.type === type) && (!month || entry.date.startsWith(month)) && (!search || haystack.includes(search));
  }).sort((a, b) => b.entry.date.localeCompare(a.entry.date) || String(b.entry.start || '').localeCompare(String(a.entry.start || '')));
}

function workOvertime(ctx, row) {
  const total = row.overtimeHours > 0 ? `<strong class="accent-text">${hours(row.overtimeHours)}</strong>` : '—';
  const showTiers = row.overtimeTier2Hours > 0 || row.overtimeTier2Clamped;
  const tiers = showTiers ? [
    [1, row.overtimeTier1Hours, row.overtimeTier1Pay, 'overtimeRate'],
    [2, row.overtimeTier2Hours, row.overtimeTier2Pay, 'overtimeRate2']
  ] : [];
  const details = tiers.map(([tier, worked, pay, rate]) => {
    const amount = row.missingRates?.includes(rate) ? 'Sats mangler' : money(pay);
    return `<small class="muted">Sats ${tier} · ${hours(worked)} t. · ${amount}</small>`;
  }).join('');
  const note = row.overtimeTier2Clamped ? '<small class="text-amber">Sats 2 er begrænset til registreringens overarbejde.</small>' : '';
  const warnings = (row.overtimeWarnings || []).map(warning => `<small class="text-amber">${attr(ctx, warning)}</small>`).join('');
  return total + details + note + warnings;
}

function workTable(ctx) {
  const rows = filteredRows(ctx);
  if (!rows.length) return `<div class="empty-state">${brandIcon('time', 'empty-art', 88)}<h3>Ingen registreringer fundet</h3><p>Prøv et andet filter, eller giv en ny arbejdsdag plads i dit overblik.</p><button class="button primary" data-panel-action="new-work">+ Registrer arbejdsdag</button></div>`;
  return `<div class="table-wrap"><table class="data-table"><thead><tr><th>Dato & job</th><th>Registrering</th><th>Vogn / tur</th><th>Arbejdet</th><th>Overarbejde</th><th>Lønoverslag</th><th><span class="sr-only">Handlinger</span></th></tr></thead><tbody>${rows.map(row => {
    const entry = row.entry;
    return `<tr><td><strong>${dateText(entry.date)}</strong><small class="muted">${attr(ctx, jobName(ctx, entry.jobId))}</small></td><td><span class="badge${entry.type === 'work' ? '' : ' neutral'}">${typeLabels[entry.type] || 'Fravær'}</span>${entry.type === 'work' ? `<small class="muted">${attr(ctx, entry.start || '')}–${attr(ctx, entry.end || '')}</small>` : ''}</td><td>${entry.vehicle ? attr(ctx, /^\d+$/.test(String(entry.vehicle).trim()) ? `Vogn ${entry.vehicle}` : entry.vehicle) : '—'}<small class="muted">${entry.route ? `Tur ${attr(ctx, entry.route)}` : ''}</small>${entry.driver ? `<small class="muted">Chauffør: ${attr(ctx, entry.driver)}</small>` : ''}${entry.colleague ? `<small class="muted">Kollega: ${attr(ctx, entry.colleague)}</small>` : ''}</td><td>${hours(row.actualHours || 0)}${entry.workTimeSource === 'timemap' ? '<small class="muted">Timemap</small>' : ''}</td><td>${workOvertime(ctx, row)}</td><td>${row.rateMissing ? '<span class="muted">Sats mangler</span>' : money(row.grossPay || 0)}</td><td><div class="row-actions"><button class="button subtle" data-panel-action="edit-entry" data-id="${attr(ctx, entry.id)}">Ret</button><button class="button subtle danger" data-panel-action="delete-entry" data-id="${attr(ctx, entry.id)}">Slet</button></div></td></tr>`;
  }).join('')}</tbody><tfoot><tr><td colspan="3">${rows.length} registreringer</td><td>${hours(rows.reduce((sum, row) => sum + number(row.actualHours), 0))}</td><td>${hours(rows.reduce((sum, row) => sum + number(row.overtimeHours), 0))}</td><td>${money(rows.reduce((sum, row) => sum + number(row.grossPay), 0))}</td><td></td></tr></tfoot></table></div>`;
}

export function renderWork(ctx) {
  if (ui.work.job && !ctx.state.jobs.some(job => job.id === ui.work.job)) ui.work.job = '';
  return `${pageHeading('time', 'DETALJERNE I DIN ARBEJDSDAG', 'Arbejde', 'Alle dine registreringer. Find dagen, ret detaljerne, eller tag tallene med dig.', '<button class="button secondary" data-panel-action="export-csv">Eksportér CSV</button><button class="button primary" data-panel-action="new-work">+ Registrer arbejde</button>')}
    <section class="card filter-region" aria-label="Filtrer registreringer"><div class="filter-region-heading"><span class="surface-label">FIND DET, DU LEDER EFTER</span><span class="muted">Vælg job, type eller måned</span></div><div class="work-filters form-grid"><label class="field"><span>Søg i dit arbejde</span><input type="search" data-work-filter="query" placeholder="Job, vogn, tur eller note…" value="${attr(ctx, ui.work.query)}"></label><label class="field"><span>Job</span><select data-work-filter="job"><option value="">Alle job</option>${ctx.state.jobs.map(job => `<option value="${attr(ctx, job.id)}"${selected(ui.work.job, job.id)}>${attr(ctx, job.name)}</option>`).join('')}</select></label><label class="field"><span>Type</span><select data-work-filter="type"><option value="">Alle registreringer</option>${Object.entries(typeLabels).map(([key, label]) => `<option value="${key}"${selected(ui.work.type, key)}>${label}</option>`).join('')}</select></label><label class="field"><span>Måned</span><input type="month" data-work-filter="month" value="${attr(ctx, ui.work.month)}"></label></div><div class="toolbar filter-toolbar"><span class="muted" id="work-result-count" aria-live="polite">${filteredRows(ctx).length} registreringer</span><button class="button subtle" data-panel-action="reset-filters">Nulstil filtre</button></div></section>
    <section class="card work-results"><div class="panel-head work-results-head"><div><span class="surface-label">DIT ARKIV</span><h2>Registreringer</h2></div><span class="muted">Timer og løn beregnes automatisk</span></div><div id="work-table">${workTable(ctx)}</div></section>`;
}

function settingsDefaults(ctx) {
  const names = [...new Set((ctx.state.directory?.people || []).map(person => person.name))];
  const vehicles = [...new Set([...ctx.state.vehicles, ...(ctx.state.directory?.vehicles || []).map(vehicle => vehicle.number)])];
  return `<label class="field"><span>Din standardchauffør · valgfrit</span><input name="defaultDriver" list="settings-driver-options" value="${attr(ctx, ctx.state.settings.defaultDriver || '')}" maxlength="200" placeholder="Vælg eller skriv dit navn"></label><label class="field"><span>Din standardvogn · valgfrit</span><input name="defaultVehicle" list="settings-vehicle-options" value="${attr(ctx, ctx.state.settings.defaultVehicle || '')}" maxlength="100" placeholder="Vælg eller skriv vognnummer"></label><datalist id="settings-driver-options">${names.map(name => `<option value="${attr(ctx, name)}"></option>`).join('')}</datalist><datalist id="settings-vehicle-options">${vehicles.map(vehicle => `<option value="${attr(ctx, vehicle)}"></option>`).join('')}</datalist><p class="field-hint full settings-default-hint">Dine standardvalg gør det lettere at finde din egen plan og registrere dagens arbejde. Du kan ændre dem på hver arbejdsdag.</p>`;
}

function routeScheduleLabel(route) {
  return `${weekdays[route.weekday - 1]} · ${routeCycleLabel(route.weekParity,routeYear(todayISO()))}`;
}

function renderRouteTemplates(ctx) {
  const routes = [...(ctx.state.routeTemplates || [])].sort((a, b) => a.weekday - b.weekday || a.name.localeCompare(b.name, 'da-DK'));
  const defaultRouteId = ctx.state.settings.preferences?.defaultRouteId;
  const list = routes.map(route => {
    const label = attr(ctx, route.name);
    const id = attr(ctx, route.id);
    const details = [routeScheduleLabel(route), route.vehicle, `${route.empties.toLocaleString('da-DK')} tømninger`, route.waste.join(', ')].filter(Boolean);
    return `<li><div class="route-template-copy"><strong>${label}</strong>${route.id === defaultRouteId ? ' <span class="badge">Standard</span>' : ''}<p class="muted small">${attr(ctx, details.join(' · '))}</p></div><div class="row-actions"><button type="button" class="button subtle" data-panel-action="edit-route-template" data-id="${id}" aria-label="Ret rute ${label}">Ret</button><button type="button" class="button subtle danger" data-panel-action="delete-route-template" data-id="${id}" aria-label="Slet rute ${label}">Slet</button></div></li>`;
  });
  return `<section class="card settings-section settings-quick-card route-template-card full"><div class="settings-section-head panel-head"><div class="panel-title-group">${brandIcon('vehicle', 'panel-icon', 48)}<div><span class="surface-label">RUTEPLAN</span><h2>Gemte ruter</h2></div></div><button type="button" class="button secondary" data-panel-action="new-route-template">+ Opret rute</button></div><p class="settings-copy muted">Gem vogn, affaldstyper og antal tømninger for en fast ugedag. ${cycleHelp}</p>${list.length ? `<ul class="settings-list">${list.join('')}</ul>` : '<div class="empty-state compact"><p>Du har endnu ingen gemte ruter.</p></div>'}</section>`;
}

function renderQuickList(ctx, key, title, label, icon) {
  const items = ctx.state[key].map((value, index) => {
    const name = attr(ctx, value);
    const itemLabel = label.toLowerCase();
    return `<li><span><span class="muted">${label}</span> <strong>${name}</strong></span><div class="row-actions"><button type="button" class="button subtle" data-panel-action="edit-list-item" data-list="${key}" data-index="${index}" aria-label="Ret ${itemLabel} ${name}">Ret</button><button type="button" class="button subtle danger" data-panel-action="delete-list-item" data-list="${key}" data-index="${index}" aria-label="Fjern ${itemLabel} ${name}">Fjern</button></div></li>`;
  });
  return `<section class="card settings-quick-card"><div class="panel-head"><div class="panel-title-group">${brandIcon(icon)}<h3>${title}</h3></div><button type="button" class="button secondary" data-panel-action="new-list-item" data-list="${key}">+ Tilføj</button></div>${items.length ? `<ul class="settings-list">${items.join('')}</ul>` : `<div class="empty-state compact"><p>Ingen ${title.toLowerCase()} tilføjet endnu.</p></div>`}<p class="muted field-hint">Brug listen til hurtige valg ved nye registreringer.</p></section>`;
}

export function renderRoutes(ctx) {
  return `${pageHeading('vehicle', 'FASTE KØRSLER', 'Ruteplan', 'Saml dine faste ruter og turnumre, så de er klar ved næste registrering.')}
    <div class="settings-layout">${renderRouteTemplates(ctx)}<div class="full">${renderQuickList(ctx, 'routes', 'Turnumre', 'Turnummer', 'time')}</div></div>`;
}

function renderPreferences(ctx) {
  const prefs = { ...defaultPreferences(), ...ctx.state.settings.preferences };
  const routes = (ctx.state.routeTemplates || []).map(route => [route.id, `${route.name} (${routeScheduleLabel(route)})`]);
  const tools = [
    ['showOverviewChart', 'Ugegraf på Overblik'],
    ['showOverviewActivity', 'Aktivitet og seneste registreringer på Overblik'],
    ['showQuickTools', 'Genveje på Arbejdstid'],
    ['showTimer', 'Start/stop-timer på Arbejdstid']
  ];
  return `<section class="card settings-section advanced-settings-card full"><div class="settings-section-head"><div class="panel-title-group">${brandIcon('settings', 'panel-icon', 48)}<h2>Avancerede indstillinger</h2></div></div><form id="preferences-form" class="form-grid">
    <div class="full form-section-title"><h3>Udseende</h3></div>
    ${selectField(ctx, 'Tema', 'theme', prefs.theme, [['dark', 'Mørk'], ['light', 'Lys'], ['contrast', 'Høj kontrast']], true)}
    <label class="check-field"><input type="checkbox" name="compact"${checked(prefs.compact)}><span>Kompakt visning</span></label>
    <label class="check-field"><input type="checkbox" name="reduceMotion"${checked(prefs.reduceMotion)}><span>Reducér bevægelse</span></label>
    <div class="full form-section-title"><h3>Navigation</h3></div>
    ${selectField(ctx, 'Menuplacering', 'navigation', prefs.navigation, [['auto', 'Automatisk'], ['sidebar', 'Sidemenu'], ['bottom', 'Bundmenu']])}
    ${selectField(ctx, 'Startside', 'startupView', prefs.startupView, [['overblik', 'Overblik'], ['daglig', 'Arbejdstid'], ['kalender', 'Kalender'], ['arbejde', 'Registreringer']])}
    <div class="full form-section-title"><h3>Værktøjer og overblik</h3></div>
    ${tools.map(([name, label]) => `<label class="check-field"><input type="checkbox" name="${name}"${checked(prefs[name])}><span>${label}</span></label>`).join('')}
    <p class="field-hint muted full">En startet timer bliver på siden, indtil du gemmer eller kasserer den.</p>
    <div class="full form-section-title"><h3>Standarder for arbejdsdagen</h3></div>
    ${field(ctx, 'Standardstart', 'defaultStart', prefs.defaultStart, { type: 'time' })}
    ${field(ctx, 'Standardslut', 'defaultEnd', prefs.defaultEnd, { type: 'time' })}
    <p class="field-hint muted full">Udfyld begge tider, eller lad begge stå tomme for at indtaste dem selv.</p>
    ${field(ctx, 'Ubetalt pause som standard (min.)', 'defaultBreakMinutes', prefs.defaultBreakMinutes ?? 0, { type: 'number', min: 0, max: 1439, step: 1, required: true })}
    ${selectField(ctx, 'Standardrute', 'defaultRouteId', prefs.defaultRouteId, [['', 'Ingen standardrute'], ...routes])}
    <div class="full"><button class="button primary" type="submit">Gem avancerede indstillinger</button></div></form></section>`;
}

export function renderSettings(ctx) {
  const settings = ctx.state.settings;
  const installed = Boolean(ctx.isInstalled || globalThis.matchMedia?.('(display-mode: standalone)')?.matches);
  return `${pageHeading('settings', 'ET ARBEJDSRUM, DER PASSER DIG', 'Indstillinger', 'Din profil, dine faste valg og dine data. Samlet på ét sted.')}
    <div class="settings-layout"><section class="card settings-section settings-profile-card full"><div class="settings-section-head"><div class="panel-title-group">${brandIcon('settings', 'panel-icon', 48)}<div><h2>Profil</h2></div></div></div><form id="settings-form" class="form-grid">${field(ctx, 'Dit navn', 'name', settings.name, { placeholder: 'Dit navn', maxLength: 200 })}${selectField(ctx, 'Standardjob', 'defaultJobId', settings.defaultJobId, [['', 'Vælg job'], ...ctx.state.jobs.map(job => [job.id, job.name])])}${settingsDefaults(ctx)}<div class="full"><button class="button primary" type="submit">Gem indstillinger</button></div></form></section>
    ${renderPreferences(ctx)}
    <section class="settings-section full"><div class="settings-section-head"><div><h2>Vogne og ture</h2></div></div><div class="settings-quick-grid">${renderQuickList(ctx, 'vehicles', 'Vogne', 'Vognnummer', 'vehicle')}<section class="card settings-quick-card"><div class="panel-head"><div class="panel-title-group">${brandIcon('time')}<h3>Ture</h3></div><button type="button" class="button secondary" data-nav="ture">Åbn ture</button></div></section></div></section>
    ${ctx.syncCard || ''}
    <section class="card settings-section settings-data-card"><div class="settings-section-head"><div class="panel-title-group">${brandIcon('export', 'panel-icon', 48)}<div><h2>Sikkerhedskopi</h2></div></div></div><p class="settings-copy muted">Download en sikkerhedskopi for at gemme eller flytte dine registreringer.</p><div class="backup-actions"><button class="button primary" data-panel-action="backup">Download sikkerhedskopi</button><button class="button secondary" data-panel-action="import">Importér kopi</button><input id="backup-file" type="file" accept="application/json,.json" hidden></div><p class="muted field-hint">Import erstatter dine data efter bekræftelse. JSON-kopien indeholder henvisninger til billeder. Billedfilerne gemmes på enheden og på din konto efter synkronisering.</p></section>
    <section class="card settings-section settings-install-card"><div class="settings-section-head"><div class="panel-title-group">${brandIcon('overview', 'panel-icon', 48)}<div><h2>Installér appen</h2></div></div></div><p class="settings-copy muted">Åbn Arbejde fra skrivebordet på Windows eller startskærmen på din telefon eller tablet.</p><button class="button secondary" type="button" data-action="install-app"${installed ? ' disabled' : ''}>${installed ? 'Appen er allerede installeret' : 'Installér app'}</button><p class="muted field-hint">Brug samme browserprofil til dine lokale data, og gem en sikkerhedskopi, før du rydder browserdata.</p></section></div>`;
}

export function renderCreate(ctx) {
  const choices = [
    ['work', 'time', 'Arbejdsdag', 'Arbejdstid, tur, tømninger og dagens ekstraopgaver.', 'REGISTRÉR DAGEN'],
    ['plan', 'calendar', 'Arbejdsplan', 'Giv dine gentagne arbejdsdage en fast plads i kalenderen.', 'PLANLÆG UGEN'],
    ['job', 'job', 'Job & kontrakt', 'Saml lønsatser og aftaler om din ansættelse.', 'DIN ARBEJDSAFTALE'],
    ['sick', 'absence', 'Sygdom', 'Registrer en sygedag og hold dit overblik opdateret.', 'FRAVÆR'],
    ['off', 'calendar', 'Fridag', 'Tilføj en fridag, så kalenderen følger din uge.', 'FRI FRA ARBEJDE'],
    ['holiday', 'absence', 'Ferie', 'Giv dine feriedage plads i kalenderen.', 'FERIEDAGE'],
    ['freeHoliday', 'absence', 'Feriefridag', 'Registrer en dag fri med dine feriefridage.', 'FERIEFRIDAGE'],
    ['absence', 'absence', 'Andet fravær', 'Tilføj fravær og en note om dagen.', 'ANDET FRAVÆR']
  ];
  const cards = items => items.map(([type, icon, title, description, label]) => `<button class="card create-card${type === 'work' ? ' create-card-featured' : ''}" data-panel-action="create" data-panel-type="${type}"><span class="create-card-art">${brandIcon(icon, 'create-icon-image', 88)}</span><span class="create-card-copy"><span class="surface-label">${label}</span><strong>${title}</strong><span class="muted">${description}</span></span><span class="create-card-footer">${type === 'work' ? 'Registrér arbejde' : `Opret ${title.toLocaleLowerCase('da-DK')}`}<span aria-hidden="true">↗</span></span></button>`).join('');
  return `${pageHeading('overview', 'GIV ARBEJDSDAGEN PLADS', 'Opret', 'En arbejdsdag, en plan eller en fridag. Vælg det, du vil tilføje.')}
    <section class="create-section"><div class="create-section-heading"><span class="surface-label">ARBEJDE & PLANLÆGNING</span><h2>Start med din arbejdsdag</h2></div><div class="create-grid">${cards(choices.slice(0, 3))}</div></section>
    <section class="create-section"><div class="create-section-heading"><span class="surface-label">FRIHED & FRAVÆR</span><h2>Plads til dagene imellem</h2></div><div class="create-grid">${cards(choices.slice(3))}</div></section>`;
}

function saveChange(ctx, message, options) {
  let saved = false;
  try { saved = ctx.save(options) !== false; } catch { /* Keep the validated change in memory and the form open. */ }
  if (!saved) { ctx.toast('Ændringen er kun i hukommelsen. Prøv at gemme igen, eller download en sikkerhedskopi.'); return false; }
  ctx.toast(ctx.isDemo ? 'Ændringen vises kun i demovisningen og gemmes ikke.' : message);
  return true;
}

function saveRemoval(ctx, changes, message) {
  const saved = ctx.saveRemoval
    ? ctx.saveRemoval(changes)
    : reviewEditor.commitDraft(ctx.state, changes, () => ctx.save(), () => ctx.render?.());
  if (!saved) { ctx.toast('Sletningen blev ikke gemt. Dine oplysninger er bevaret.'); return false; }
  ctx.toast(ctx.isDemo ? 'Ændringen vises kun i demovisningen.' : message);
  return true;
}

function savePayslips(ctx, payslips, message) {
  const validation = validateState({ ...ctx.state, payslips });
  if (!validation.ok) { ctx.toast(validation.errors[0] || 'Kontrollér lønudbetalingen.'); return false; }
  if (payslips.length < (ctx.state.payslips?.length || 0))
    return saveRemoval(ctx, {payslips: validation.state.payslips}, message);
  const previous = ctx.state.payslips;
  ctx.state.payslips = validation.state.payslips;
  let saved = false;
  try { saved = ctx.save() !== false; } catch { /* Restore the last saved payment list below. */ }
  if (!saved) {
    if (previous === undefined) delete ctx.state.payslips;
    else ctx.state.payslips = previous;
    ctx.toast('Lønudbetalingen blev ikke gemt. Prøv igen.');
    return false;
  }
  ctx.toast(ctx.isDemo ? 'Ændringen vises kun i demovisningen.' : message);
  return true;
}

export function editPayslip(ctx, id, review=null) {
  if (!ctx.state.jobs.length) { ctx.toast('Opret et job, før du tilføjer en lønudbetaling.'); return; }
  const job = getJob(ctx, ctx.jobFilter || ctx.state.settings.defaultJobId) || ctx.state.jobs[0];
  const period = ctx.periodMode === 'pay' ? ctx.range : payPeriod(job, ctx.periodDate || todayISO());
  const slip = id ? (ctx.state.payslips || []).find(item => item.id === id) : {
    id: uid(), jobId: job.id, periodStart: period.start, periodEnd: period.end, payday: period.payday, grossPay: '', netPay: '', notes: ''
  };
  if (!slip) return;
  if(review)Object.assign(slip,review.fields,{payday:'',periodStart:'',periodEnd:''});
  const moreFields=Object.keys(checkFields).filter(k=>!['baseHours','sickHours','overtimeTier1Hours','overtimeTier2Hours','sickPay','grossPay'].includes(k));
  ctx.modal(id ? 'Ret lønudbetaling' : 'Tilføj lønudbetaling', `<div class="form-grid">
    ${review?`<div class="full"><h3>Godkend forslag fra PDF</h3><p>Angiv optjeningsperiode og løndag, og kontrollér alle beløb. Ukendte linjer bliver ikke gemt.</p>
    <p>${attr(ctx,(review.warnings||[]).join(' '))}</p><details open><summary>Til manuel kontrol · ${review.unknown.length} linjer</summary><pre class="pay-unknown">${attr(ctx,review.unknown.join('\n'))}</pre></details>
    <label class="check-field"><input type="checkbox" name="confirmPdf" required>Jeg har kontrolleret tallene mod lønsedlen</label></div>`:''}
    ${selectField(ctx, 'Job', 'jobId', slip.jobId, ctx.state.jobs.map(item => [item.id, item.name]), true)}
    ${field(ctx, 'Lønperiodens første dag', 'periodStart', slip.periodStart, { type: 'date', required: true })}
    ${field(ctx, 'Lønperiodens sidste dag', 'periodEnd', slip.periodEnd, { type: 'date', required: true })}
    ${field(ctx, 'Udbetalingsdato', 'payday', slip.payday, { type: 'date', required: true, full: true })}
    ${field(ctx, 'Ferieberettiget løn fra lønsedlen · kr.', 'grossPay', slip.grossPay, { type: 'number', required: true, min: 0, max: 100000000, step: 0.01 })}
    ${field(ctx, 'Nettoudbetaling fra lønsedlen · kr.', 'netPay', slip.netPay, { type: 'number', required: true, min: 0, max: 100000000, step: 0.01 })}
    ${field(ctx, 'Normallønstimer inkl. overarbejde · valgfrit', 'baseHours', slip.baseHours ?? '', { type: 'number', min: 0, max: 744, step: 0.01, hint: 'Timer på lønsedlens normale lønpost, inklusive grundløn for overarbejde.' })}
    ${field(ctx, 'Sygdomstimer på lønsedlen · valgfrit', 'sickHours', slip.sickHours ?? '', { type: 'number', min: 0, max: 744, step: 0.01 })}
    ${field(ctx, 'Overtidstillæg · sats 1 · timer · valgfrit', 'overtimeTier1Hours', slip.overtimeTier1Hours ?? '', { type: 'number', min: 0, max: 744, step: 0.01 })}
    ${field(ctx, 'Overtidstillæg · sats 2 · timer · valgfrit', 'overtimeTier2Hours', slip.overtimeTier2Hours ?? '', { type: 'number', min: 0, max: 744, step: 0.01 })}
    ${field(ctx, 'Sygeløn på lønsedlen · kr. · valgfrit', 'sickPay', slip.sickPay ?? '', { type: 'number', min: 0, max: 100000000, step: 0.01 })}
    ${moreFields.map(k=>field(ctx,checkFields[k]+' · kr. · valgfrit',k,slip[k]??'',{type:'number',min:0,max:100000000,step:0.01})).join('')}
    <label class="field full"><span>Note · valgfrit</span><textarea name="notes" rows="2" maxlength="5000">${attr(ctx, slip.notes)}</textarea></label>
    <p class="muted field-hint full">Brug ferieberettiget løn som sammenligningsgrundlag og nettobeløbet fra den faktiske lønseddel. Sygdom i appens registreringer vises ved siden af oplysningerne fra lønsedlen.</p></div>`, data => {
    if(review&&!data.has('confirmPdf'))throw Error('Godkend forslagene før gemning.');
    const updated = { id: slip.id };
    for (const key of ['jobId', 'periodStart', 'periodEnd', 'payday', 'notes']) updated[key] = String(data.get(key) || '').trim();
    for (const key of ['grossPay', 'netPay']) updated[key] = Number(data.get(key));
    for (const key of [...moreFields,'baseHours', 'overtimeTier1Hours', 'overtimeTier2Hours', 'sickHours', 'sickPay']) if (String(data.get(key) ?? '').trim()) updated[key] = Number(data.get(key));
    const current = ctx.state.payslips || [];
    const duplicate = current.find(item => item.id !== updated.id && item.jobId === updated.jobId
      && item.periodStart === updated.periodStart && item.periodEnd === updated.periodEnd && item.payday === updated.payday);
    if (duplicate) { ctx.toast('Der er allerede en lønudbetaling for jobbet, perioden og løndatoen. Ret den eksisterende udbetaling.'); return false; }
    return savePayslips(ctx, id ? current.map(item => item.id === id ? updated : item) : [...current, updated], 'Lønudbetalingen er gemt.');
  });
}

async function importPayslips(ctx, file) {
  if (!file || ctx.isDemo) return;
  if (file.size > 2 * 1024 * 1024) { ctx.toast('Filen må højst fylde 2 MB.'); return; }
  const request = ++latestPayslipRead;
  const state = ctx.state;
  let envelope;
  try { envelope = JSON.parse(await file.text()); } catch { ctx.toast('Lønudbetalingerne kunne ikke læses. Vælg en gyldig JSON-fil.'); return; }
  if (request !== latestPayslipRead || ctx.state !== state || ctx.isDemo) return;
  if (!envelope || envelope.kind !== 'arbejde-payslips' || envelope.version !== 1 || !Array.isArray(envelope.payslips)
    || !envelope.payslips.length || envelope.payslips.length > 1000 || envelope.payslips.some(item => !item || typeof item !== 'object' || Array.isArray(item))) { ctx.toast('Vælg en fil med lønudbetalinger til Arbejde.'); return; }
  const job = getJob(ctx, ctx.jobFilter || ctx.state.settings.defaultJobId) || ctx.state.jobs[0];
  if (!job) { ctx.toast('Opret først det job, lønudbetalingerne hører til.'); return; }
  const incoming = envelope.payslips.map((item, index) => ({ ...item, id: item.id || `payslip-import-${index}-${uid()}`, jobId: job.id }));
  const validation = validateState({ ...state, payslips: incoming });
  if (!validation.ok) { ctx.toast(validation.errors[0] || 'Kontrollér lønudbetalingerne i filen.'); return; }
  ctx.modal('Gennemgå lønudbetalinger', `<div class="form-grid">${selectField(ctx, 'Gem på job', 'jobId', job.id, state.jobs.map(item => [item.id, item.name]), true)}<p class="muted full">${incoming.length} lønudbetalinger er klar til gennemgang. Allerede gemte udbetalinger springes over, når beløbene stemmer.</p><div class="table-wrap full"><table class="data-table"><thead><tr><th>Periode</th><th>Løndag</th><th>Ferieberettiget løn</th><th>Udbetalt efter skat</th></tr></thead><tbody>${incoming.map(item => `<tr><td>${attr(ctx, dateText(item.periodStart))} – ${attr(ctx, dateText(item.periodEnd))}</td><td>${attr(ctx, dateText(item.payday))}</td><td>${money(item.grossPay)}</td><td>${money(item.netPay)}</td></tr>`).join('')}</tbody></table></div></div>`, data => {
    if (ctx.state !== state || ctx.isDemo) return false;
    const jobId = String(data.get('jobId') || '');
    const merged = [...(state.payslips || [])];
    for (const incomingSlip of incoming) {
      const item = { ...incomingSlip, jobId };
      const existing = merged.find(slip => slip.jobId === jobId && ((slip.periodStart === item.periodStart && slip.periodEnd === item.periodEnd && slip.payday === item.payday) || slip.id === item.id));
      if (existing) {
        if (['periodStart','periodEnd','payday','netPay',...Object.keys(checkFields)].some(key => existing[key] !== item[key])) {
          ctx.toast('En gemt udbetaling har andre oplysninger. Ret den eksisterende udbetaling før import.');
          return false;
        }
        continue;
      }
      merged.push(merged.some(slip => slip.id === item.id) ? { ...item, id: uid() } : item);
    }
    return savePayslips(ctx, merged, 'Lønudbetalingerne er importeret.');
  });
}

function editRouteTemplate(ctx, id) {
  const route = id ? ctx.state.routeTemplates?.find(item => item.id === id) : {
    id: uid(), name: '', weekday: 1, weekParity: 'all', vehicle: '', waste: [], empties: 0
  };
  if (!route) return;
  const year=routeYear(todayISO());
  const vehicles = [...new Set([...ctx.state.vehicles, ...(ctx.state.directory?.vehicles || []).map(item => item.number)])];
  const html = `<div class="form-grid">
    ${field(ctx, 'Rutenavn / turnummer', 'name', route.name, { required: true, maxLength: 100, full: true, placeholder: 'Fx Rute 12' })}
    ${selectField(ctx, 'Ugedag', 'weekday', route.weekday, weekdays.map((day, index) => [index + 1, day]))}
    ${selectField(ctx, 'Uger', 'weekParity', routeParity(route.weekParity,year), Object.entries(routeParities))}
    ${id?`<input type="hidden" name="routeReferenceYear" value="${year}">`:
      selectField(ctx,'Ugevalg gælder for ISO-året','routeReferenceYear',year,[-1,0,1,2].map(n=>[year+n,year+n]))}
    <p class="muted field-hint full">${id?`Ugevalget gælder for ${year}. `:''}${cycleHelp}</p>
    ${field(ctx, 'Vogn / arbejdssted', 'vehicle', route.vehicle, { maxLength: 100, list: 'route-template-vehicles' })}
    ${field(ctx, 'Antal tømninger', 'empties', route.empties, { type: 'number', min: 0, max: 100000, step: 1, required: true })}
    <datalist id="route-template-vehicles">${vehicles.map(vehicle => `<option value="${attr(ctx, vehicle)}"></option>`).join('')}</datalist>
    <div class="full" role="group" aria-labelledby="route-waste-label"><span class="field-label" id="route-waste-label">Affaldstyper</span><div class="waste-choices">${WASTE_TYPES.map(waste => `<label><input type="checkbox" name="waste" value="${attr(ctx, waste)}"${checked(route.waste.includes(waste))}><span>${attr(ctx, waste)}</span></label>`).join('')}</div></div></div>`;
  ctx.modal(id ? 'Ret gemt rute' : 'Opret gemt rute', html, data => {
    const updated = {
      id: route.id,
      name: String(data.get('name') || '').trim(),
      weekday: Number(data.get('weekday')),
      weekParity: routeParity(String(data.get('weekParity') || ''), Number(data.get('routeReferenceYear') || 2026)),
      vehicle: String(data.get('vehicle') || '').trim(),
      waste: data.getAll('waste'),
      empties: Number(data.get('empties'))
    };
    const existing = ctx.state.routeTemplates || [];
    const routeTemplates = existing.some(item => item.id === updated.id)
      ? existing.map(item => item.id === updated.id ? updated : item)
      : [...existing, updated];
    const validation = validateState({ ...ctx.state, routeTemplates });
    if (!validation.ok) { ctx.toast(validation.errors[0] || 'Kontrollér oplysningerne for ruten.'); return false; }
    ctx.state.routeTemplates = validation.state.routeTemplates;
    return saveChange(ctx, id ? 'Ruten er opdateret.' : 'Ruten er oprettet.');
  });
}

function deleteRouteTemplate(ctx, id) {
  const route = ctx.state.routeTemplates?.find(item => item.id === id);
  if (!route) return;
  return ctx.showConfirm('Slet gemt rute?', `“${route.name}” fjernes som valgmulighed ved nye registreringer.`, () => {
    const changes = {routeTemplates: ctx.state.routeTemplates.filter(item => item.id !== id)};
    const {settings} = ctx.state;
    if (settings.preferences?.defaultRouteId === id)
      changes.settings = {...settings, preferences: {...settings.preferences, defaultRouteId: ''}};
    return saveRemoval(ctx, changes, 'Ruten er slettet.');
  });
}

function savePreferences(ctx, data) {
  const preferences = {
    compact: data.has('compact'),
    reduceMotion: data.has('reduceMotion'),
    theme: String(data.get('theme') || 'dark'),
    navigation: String(data.get('navigation') || 'auto'),
    startupView: String(data.get('startupView') || 'overblik'),
    showOverviewChart: data.has('showOverviewChart'),
    showOverviewActivity: data.has('showOverviewActivity'),
    showQuickTools: data.has('showQuickTools'),
    showTimer: data.has('showTimer'),
    defaultBreakMinutes: Number(data.get('defaultBreakMinutes')),
    defaultStart: String(data.get('defaultStart') || ''),
    defaultEnd: String(data.get('defaultEnd') || ''),
    defaultRouteId: String(data.get('defaultRouteId') || '')
  };
  const validation = validateState({ ...ctx.state, settings: { ...ctx.state.settings, preferences } });
  if (!validation.ok) { ctx.toast(validation.errors[0] || 'Kontrollér dine avancerede indstillinger.'); return; }
  ctx.state.settings = validation.state.settings;
  saveChange(ctx, 'Dine avancerede indstillinger er gemt.');
}

function checkRateChanges(job,updated,from,data) {
  const keys=(job.payroll?.events||[]).filter(e=>e.approved&&(!e.to||e.to>=from))
    .flatMap(e=>e.changes.filter(c=>job[c.field]!==updated[c.field]).map(c=>[c.field,e.from>from?e.from:from]));
  if(!keys.length||data.has('acceptRegulated'))return;
  const lines=keys.map(([field,d])=>{
    const old=effectiveJob(job,d),next=effectiveJob(updated,d);
    return (payrollProfileFields[field]?.[0]||field)+' '+d+' · '+old[field]+' → '+next[field];
  });
  throw Error('En godkendt regulering gælder også for de ændrede felter. '+lines.join(' · ')+'. Kontrollér dobbeltregulering og markér godkendelse.');
}
const confirmRegulated=job=>job.payroll?.events?.some(r=>r.approved)?
  '<label class="check-field full"><input type="checkbox" name="acceptRegulated">Jeg har kontrolleret, at beløbene er før øvrige godkendte reguleringer.</label>':'';

export function editJob(ctx, id, issue = null) {
  const job = id ? getJob(ctx, id) : defaultJob({ name: '', hourlyRate: 0, overtimeRate: 0 });
  if (!job) return;
  const html = `<div class="form-grid">${field(ctx, 'Jobnavn', 'name', job.name, { required: true, placeholder: 'Fx renovationsmedarbejder' })}${field(ctx, 'Arbejdsgiver', 'employer', job.employer)}${field(ctx, 'Stilling / arbejdsområde', 'role', job.role)}${field(ctx, 'Ansættelsesforhold', 'employment', job.employment, { placeholder: 'Fx fastansat, 37 timer' })}${field(ctx, 'Ansættelsesdato', 'startDate', job.startDate, { type: 'date' })}${schemeField(ctx, job.scheme)}
    <div class="full form-section-title"><h3>Løn & lønperiode</h3><p class="muted">Vælg, om overarbejdssatserne er tillæg eller den samlede timeløn.</p></div>
    ${field(ctx, 'Normal timeløn · kr.', 'hourlyRate', job.hourlyRate, { type: 'number', required: true, min: 0, step: 0.01, full: true })}
    ${selectField(ctx, 'Overarbejdssatser angives som', 'overtimeRateType', job.overtimeRateType || 'total', Object.entries(overtimeRateTypes), true)}
    ${field(ctx, 'Overarbejde · sats 1 (kr./t.)', 'overtimeRate', job.overtimeRate, { type: 'number', required: true, min: 0, step: 0.01 })}
    ${field(ctx, 'Overarbejde · sats 2 (kr./t.)', 'overtimeRate2', job.overtimeRate2 || '', { type: 'number', min: 0, max: 100000, step: 0.01, hint: 'Udfyld, hvis din kontrakt har sats 2.' })}
    ${selectField(ctx, 'Fordeling af overarbejde', 'overtimeRule', job.overtimeRule || 'manual', Object.entries(overtimeRules), true)}
    <p class="muted field-hint full" data-overtime-rate-summary></p>
    <p class="muted field-hint full">Ved fast normal arbejdstid bruges timen før normal start og de første tre timer efter normal slut til sats 1. Uden normale tider bruges dagsnormen fra faktisk start. Kontrollér denne fordeling mod jeres arbejdstidsaftale.</p>
    ${field(ctx, 'Normal starttid · valgfri', 'normalStart', job.normalStart, { type: 'time' })}
    ${field(ctx, 'Normal sluttid · valgfri', 'normalEnd', job.normalEnd, { type: 'time' })}
    ${field(ctx, '5-dages uge · timer mandag–torsdag', 'weekdayHours', job.weekdayHours ?? 7.4, { type: 'number', min: 0.01, max: 24, step: 0.01 })}
    ${field(ctx, '5-dages uge · timer fredag', 'fridayHours', job.fridayHours ?? 7, { type: 'number', min: 0.01, max: 24, step: 0.01 })}
    <p class="muted field-hint full">Dagsnormerne bruges, når en arbejdsdag registreres med 5-dages uge. 7,5 timer mandag–torsdag og 7 timer fredag giver 37 timer om ugen.</p>
    ${selectField(ctx, 'Overarbejdssats på ugentlig fridag', 'restDayOvertimeRule', job.restDayOvertimeRule || 'review', Object.entries(restDayOvertimeRules), true)}
    <p class="muted field-hint full">Alt arbejde på en ugentlig fridag tæller som overarbejde. Vælg satsfordelingen efter jeres lokale aftale. Ved automatisk ATL-fordeling får arbejde på søn- og helligdage sats 2. Ved manuel fordeling skal du selv kontrollere tillægget.</p>
    ${selectField(ctx, 'Lønperiode', 'periodType', job.periodType, [['month', 'Kalendermåned'], ['14days', '14 dage']])}${field(ctx, 'Første dag i en 14-dages periode', 'periodAnchor', job.periodAnchor, { type: 'date', hint: 'Påkrævet ved 14-dages lønperiode.' })}${field(ctx, 'Løndag i måneden', 'payday', job.payday, { type: 'number', required: true, min: 1, max: 31, step: 1, hint: 'Bruges ved månedsløn. 31 betyder sidste dag i korte måneder.' })}${field(ctx, 'Dage fra periodens slutning til løndag', 'paydayOffset', job.paydayOffset, { type: 'number', required: true, min: 0, max: 60, step: 1, hint: 'Bruges ved 14-dages lønperiode.' })}
    <div class="full form-section-title"><h3>Pension, opsparing & fravær</h3></div>
    ${field(ctx, 'Pension · eget bidrag %', 'pensionEmployee', job.pensionEmployee, { type: 'number', min: 0, max: 100, step: 0.01 })}${field(ctx, 'Pension · arbejdsgiver %', 'pensionEmployer', job.pensionEmployer, { type: 'number', min: 0, max: 100, step: 0.01 })}
    ${selectField(ctx, 'Pensionsgrundlag', 'pensionBase', job.pensionBase || 'gross', Object.entries(pensionBases), true)}
    ${field(ctx, 'Frivalgsopsparing %', 'choicePercent', job.choicePercent, { type: 'number', min: 0, max: 100, step: 0.01 })}${field(ctx, 'Feriepenge / ferieopsparing %', 'holidayPercent', job.holidayPercent, { type: 'number', min: 0, max: 100, step: 0.01 })}${field(ctx, 'Feriedage pr. år', 'holidayDays', job.holidayDays, { type: 'number', min: 0, max: 100, step: 0.5 })}${field(ctx, 'Feriefridage pr. år', 'freeHolidayDays', job.freeHolidayDays, { type: 'number', min: 0, max: 100, step: 0.5 })}${field(ctx, 'Løn ved sygdom %', 'sickPayPercent', job.sickPayPercent, { type: 'number', min: 0, max: 100, step: 0.01, hint: 'Andel af dagsnorm og timeløn ved en sygedag.' })}<label class="field full"><span>Kontraktnoter</span><textarea name="notes" rows="3" placeholder="Supplerende aftaler om ferie, sygdom eller ansættelse">${attr(ctx, job.notes || '')}</textarea></label><p class="muted field-hint full">Redigér kontraktens grundvilkår her. Planlagte reguleringer gælder oveni. Brug Lønregler &amp; Aftaler til fremtidige ændringer.</p>${confirmRegulated(job)}${id?field(ctx,'Grundvilkår gælder fra','validFrom',todayISO(),{type:'date',required:true,max:todayISO(),full:true})+'<label class="check-field full"><input type="checkbox" name="approvePast">Jeg godkender genberegning fra en tidligere dato</label>':''}</div>`;
  const consequences = id ? '<p class="entry-review-alert">Dette ændrer jobvilkår. Lønsatser gælder fra den valgte dato. Ændringer af lønperioden kan påvirke hele historikken. Vagternes egne oplysninger bevares.</p><section class="entry-review" data-review-preview aria-live="polite"></section>' : '';
  function readValues(data) {
    const name = String(data.get('name') || '').trim();
    const updated = { ...job, id: job.id || uid(), name };
    for (const key of ['employer', 'role', 'employment', 'startDate', 'periodType', 'periodAnchor', 'notes']) updated[key] = String(data.get(key) || '').trim();
    updated.scheme = String(data.get('scheme'));
    updated.overtimeRule = String(data.get('overtimeRule') || job.overtimeRule || 'manual');
    updated.overtimeRateType = String(data.get('overtimeRateType') || job.overtimeRateType || 'total');
    updated.restDayOvertimeRule = String(data.get('restDayOvertimeRule') || job.restDayOvertimeRule || 'review');
    updated.pensionBase = String(data.get('pensionBase') || job.pensionBase || 'gross');
    const normalStart = String(data.get('normalStart') || '');
    const normalEnd = String(data.get('normalEnd') || '');
    if (normalStart || normalEnd) Object.assign(updated, { normalStart, normalEnd });
    else { delete updated.normalStart; delete updated.normalEnd; }
    for (const key of ['hourlyRate', 'overtimeRate', 'overtimeRate2', 'payday', 'paydayOffset', 'pensionEmployee', 'pensionEmployer', 'choicePercent', 'holidayPercent', 'holidayDays', 'freeHolidayDays', 'sickPayPercent']) updated[key] = number(data.get(key));
    for (const key of ['weekdayHours', 'fridayHours']) {
      const value = data.get(key);
      if (value !== null && value !== '') updated[key] = Number(value);
      else if (value === '') delete updated[key];
    }
    return updated;
  }
  let initial, previewTimer;
  function proposedJob(data, saving) {
    const values = readValues(data);
    if (!values.name) throw Error('Giv jobbet et navn.');
    const updated = initial ? reviewEditor.changedFields(job,initial,values) : values;
    if (updated.periodType === '14days' && !updated.periodAnchor) throw Error('Vælg første dag i en 14-dages lønperiode.');
    if(id){
      const from=String(data.get('validFrom'));
      if(!data.get('validFrom') || from>todayISO() || (saving && from<todayISO() && !data.has('approvePast')))
        throw Error('Godkend genberegning eller vælg dags dato.');
      if(saving) checkRateChanges(job,updated,from,data);
      return retainHistory(job,updated,from,saving ? uid() : 'draft','Redigeret kontrakt');
    }
    return updated;
  }
  ctx.modal(id ? 'Ret job & kontrakt' : 'Opret job & kontrakt', html + consequences, data => {
    let updated;
    try { updated = proposedJob(data,true); }
    catch (error) {
      if (id) throw error;
      ctx.toast(error.message);
      return false;
    }
    if (id && previewTimer) {
      previewChange();
      form.querySelector('[data-review-preview]').scrollIntoView({block:'nearest'});
      throw Error('Kontrollér de berørte lønperioder, og vælg Gem igen.');
    }
    const jobs = ctx.state.jobs.some(item => item.id === updated.id) ? ctx.state.jobs.map(item => item.id === updated.id ? updated : item) : [...ctx.state.jobs, updated];
    const changes = {jobs};
    if (!id && !ctx.state.settings.defaultJobId) changes.settings = {...ctx.state.settings,defaultJobId:updated.id};
    const validation = reviewEditor.validateDraft(ctx.state,changes);
    if (!validation.ok) {
      const message = validation.errors[0] || 'Kontrollér oplysningerne i kontrakten.';
      if (id) throw Error(message);
      ctx.toast(message);
      return false;
    }
    // New contracts retain their original retry behaviour and stable ID.
    // Only edits of saved contracts need rollback to an existing version.
    if (!id) {
      Object.assign(ctx.state,changes);
      return saveChange(ctx,'Dit job er oprettet.');
    }
    if (!reviewEditor.commitDraft(ctx.state,changes,() => ctx.save(),() => (ctx.rollbackDraft||ctx.render)()))
      throw Error('Ændringen kunne ikke gemmes. Tidligere lønvilkår og kladden er bevaret.');
    ctx.toast('Kontrakten er opdateret.');
    return true;
  });
  const form = document.querySelector('dialog[open] form');
  function previewChange() {
    clearTimeout(previewTimer);
    previewTimer = null;
    if (!form.isConnected) return;
    const target = form.querySelector('[data-review-preview]');
    try {
      const draft = proposedJob(new FormData(form),false);
      const comparison = reviewEditor.compareDraft(ctx.state,ctx.calcs,{job:draft,entryId:issue?.entryId});
      reviewEditor.showComparison(form,comparison,ctx.escape);
      if (issue && draft.payroll?.history?.at(-1)?.from > (issue.normalDate || issue.date))
        target.insertAdjacentHTML('afterbegin','<p class="entry-review-alert">Den valgte dato ligger efter vagten. Dens historiske sats bevares.</p>');
    } catch (error) {
      target.textContent = error.message || 'Kontrollér jobvilkårene.';
    }
  }
  if (id && form) {
    initial = readValues(new FormData(form));
    form.addEventListener('input', () => {
      clearTimeout(previewTimer);
      form.querySelector('[data-review-preview]').textContent = 'Beregner berørte perioder …';
      previewTimer = setTimeout(previewChange,220);
    });
    form.addEventListener('change', () => { if (previewTimer) previewChange(); });
    previewChange();
    reviewEditor.focusIssue(form,issue);
  }
  const showRates = () => {
    const fields = form?.elements;
    const summary = form?.querySelector('[data-overtime-rate-summary]');
    if (!fields || !summary) return;
    const supplement = fields.overtimeRateType.value === 'supplement';
    const base = supplement ? number(fields.hourlyRate.value) : 0;
    summary.textContent = `Samlet betaling pr. overarbejdstime · sats 1 ${money(base + number(fields.overtimeRate.value))} · sats 2 ${money(base + number(fields.overtimeRate2.value))}.`;
    for (const name of ['overtimeRate', 'overtimeRate2']) {
      const label = fields[name].closest('label')?.querySelector('span');
      if (label) label.textContent = `${name === 'overtimeRate' ? 'Sats 1' : 'Sats 2'} · ${supplement ? 'tillæg' : 'samlet timeløn'} (kr./t.)`;
    }
  };
  for (const name of ['hourlyRate', 'overtimeRate', 'overtimeRate2', 'overtimeRateType']) form?.elements?.[name]?.addEventListener('input', showRates);
  showRates();
}

function editWeeklyOff(ctx, date = todayISO()) {
  if (!ctx.state.jobs.length) { ctx.toast('Opret et job, før du tilføjer en ugentlig fridag.'); return; }
  const job = getJob(ctx, ctx.state.settings.defaultJobId) || ctx.state.jobs[0];
  const id = uid();
  ctx.modal('Ugentlig fridag', `<div class="form-grid">
    ${field(ctx, 'Dato', 'date', date, { type: 'date', required: true, full: true })}
    ${selectField(ctx, 'Job', 'jobId', job.id, ctx.state.jobs.map(item => [item.id, item.name]), true)}
    ${selectField(ctx, 'Arbejdsuge', 'scheme', ['3', '4'].includes(String(job.scheme)) ? job.scheme : '4', [['3', '3-dages uge'], ['4', '4-dages uge']], true)}
    <p class="muted field-hint full">Gem dagen som ugentlig fridag. Arbejde på datoen tæller automatisk som overarbejde. Har du allerede registreret arbejde på dagen, genberegnes det som arbejde på fridag.</p></div>`, data => {
    const selectedDate = String(data.get('date') || '');
    const jobId = String(data.get('jobId') || '');
    if (plannedRestDay(ctx.state, jobId, selectedDate)) { ctx.toast('Datoen er allerede markeret som ugentlig fridag for jobbet.'); return false; }
    const plan = { id, title: 'Ugentlig fridag', date: selectedDate, jobId, scheme: String(data.get('scheme') || ''), kind: 'off', restDay: true, start: '', end: '', vehicle: '', route: '' };
    const plans = [...ctx.state.plans, plan];
    const validation = validateState({ ...ctx.state, plans });
    if (!validation.ok) { ctx.toast(validation.errors[0] || 'Kontrollér fridagen.'); return false; }
    const previous = ctx.state.plans;
    ctx.state.plans = validation.state.plans;
    let saved = false;
    try { saved = ctx.save() !== false; } catch { /* Restore the calendar when saving fails. */ }
    if (!saved) { ctx.state.plans = previous; ctx.toast('Fridagen blev ikke gemt. Prøv igen.'); return false; }
    ctx.toast(ctx.isDemo ? 'Fridagen vises kun i demovisningen.' : 'Ugentlig fridag er tilføjet.');
    return true;
  });
}

function editPlan(ctx, id) {
  if (!ctx.state.jobs.length) { ctx.toast('Opret et job, før du laver en arbejdsplan.'); ctx.navigate('job'); return; }
  const jobId = ctx.state.settings.defaultJobId || ctx.state.jobs[0].id;
  const job = getJob(ctx, jobId);
  let plan = id ? ctx.state.plans.find(item => item.id === id) : { id: uid(), title: '', jobId, from: todayISO(), to: addDays(todayISO(), 27), weekdays: Number(job?.scheme) === 3 ? [1, 2, 3] : Number(job?.scheme) === 4 ? [1, 2, 3, 4] : [1, 2, 3, 4, 5], scheme: job?.scheme || '3', start: '06:00', end: '14:00', vehicle: '', route: '' };
  if (!plan) return;
  const singleDate = Boolean(plan.date);
  const planKind = plan.restDay ? 'weeklyOff' : plan.kind || 'work';
  if (plan.date) plan = { ...plan, from: plan.date, to: plan.date, weekdays: [safeDate(plan.date).getDay() || 7], scheme: plan.scheme || getJob(ctx, plan.jobId)?.scheme || '3' };
  const listSelect = (label, name, values, value) => selectField(ctx, label, name, value, [['', 'Ikke valgt'], ...Array.from(new Set([...values, ...(value ? [value] : [])])).map(text => [text, text])]);
  const dates = singleDate ? field(ctx, 'Dato', 'from', plan.from, { type: 'date', required: true }) : `${field(ctx, 'Fra dato', 'from', plan.from, { type: 'date', required: true })}${field(ctx, 'Til og med', 'to', plan.to, { type: 'date', required: true })}<fieldset class="field full weekday-picker"><legend>Arbejdsdage</legend><div class="check-group">${weekdays.map((day, index) => `<label><input type="checkbox" name="weekdays" value="${index + 1}"${checked(plan.weekdays.map(Number).includes(index + 1))}><span>${day.slice(0, 3)}</span></label>`).join('')}</div></fieldset>`;
  ctx.modal(id ? 'Ret arbejdsplan' : 'Tilføj arbejdsplan', `<div class="form-grid">${field(ctx, 'Navn på planen', 'title', plan.title, { required: true, placeholder: 'Fx fast ugeplan' })}${selectField(ctx, 'Job', 'jobId', plan.jobId, ctx.state.jobs.map(item => [item.id, item.name]))}${selectField(ctx, 'Plantype', 'planKind', planKind, [['work', 'Arbejdsdag'], ['weeklyOff', 'Ugentlig fridag'], ...Object.entries(typeLabels).filter(([key]) => key !== 'work'), ...(['unknown', 'unassigned'].includes(planKind) ? [[planKind, planKind === 'unknown' ? 'Uafklaret plan' : 'Ingen bemanding']] : [])])}${dates}${plan.originalCollectionDate?`<p class="full">Oprindelig tømmedag ${attr(ctx,plan.originalCollectionDate)}. Afvent køreplanen, før du vælger Arbejdsdag.</p>`:''}${schemeField(ctx, plan.scheme)}${listSelect('Vogn / arbejdssted', 'vehicle', ctx.state.vehicles, plan.vehicle)}${listSelect('Turnummer', 'route', ctx.state.routes, plan.route)}<div class="full form-grid" data-plan-time-fields>${field(ctx, 'Starttid · valgfrit', 'start', plan.start, { type: 'time' })}${field(ctx, 'Sluttid · valgfrit', 'end', plan.end, { type: 'time' })}${field(ctx,'Ubetalt pause · minutter','breakMinutes',plan.breakMinutes??'',{type:'number',min:0,max:1439,step:1})}</div><p class="muted field-hint full">Ugentlige fridage gemmes uden tider. Arbejder du alligevel på dagen, foreslår registreringen fuldt overarbejde. Lad begge tidsfelter være tomme for en heldagsplan. Timer og løn tæller først efter registrering.</p></div>`, data => {
    const from = String(data.get('from') || '');
    const to = singleDate ? from : String(data.get('to') || '');
    const chosenDays = singleDate ? [safeDate(from).getDay() || 7] : data.getAll('weekdays').map(Number);
    if (!chosenDays.length) { ctx.toast('Vælg mindst én arbejdsdag.'); return false; }
    if (to < from) { ctx.toast('Slutdatoen skal være på eller efter startdatoen.'); return false; }
    const chosenKind = String(data.get('planKind') || planKind);
    const restDay = chosenKind === 'weeklyOff';
    const kind = restDay ? 'off' : chosenKind;
    const start = kind === 'work' ? String(data.get('start') || '') : '', end = kind === 'work' ? String(data.get('end') || '') : '';
    if (Boolean(start) !== Boolean(end) || (start && start === end)) { ctx.toast('Angiv både start og slut, eller lad begge være tomme. Tiderne må ikke være ens.'); return false; }
    if(plan.originalCollectionDate&&plan.kind==='unassigned'&&kind==='work'&&!start)throw Error('Indtast vagttiderne fra den endelige køreplan først.');
    const updated = { ...plan, title: String(data.get('title') || '').trim(), jobId: String(data.get('jobId')), from, to, weekdays: chosenDays, scheme: String(data.get('scheme')), kind, restDay, start, end, vehicle: String(data.get('vehicle') || ''), route: String(data.get('route') || '') };
    if(kind!=='work'||!start||!data.get('breakMinutes'))delete updated.breakMinutes;
    else updated.breakMinutes=Number(data.get('breakMinutes'));
    if (singleDate) { updated.date = from; delete updated.from; delete updated.to; delete updated.weekdays; }
    else delete updated.date;
    const plans = ctx.state.plans.some(item => item.id === updated.id) ? ctx.state.plans.map(item => item.id === updated.id ? updated : item) : [...ctx.state.plans, updated];
    const validation = validateState({ ...ctx.state, plans });
    if (!validation.ok) { ctx.toast(validation.errors[0] || 'Kontrollér oplysningerne i arbejdsplanen.'); return false; }
    ctx.state.plans = plans;
    return saveChange(ctx, id ? 'Arbejdsplanen er opdateret.' : 'Arbejdsplanen er tilføjet.');
  });
  const form = document.querySelector('dialog[open] form');
  const kindInput = form?.elements?.planKind;
  const updateTimes = () => {
    const section = form.querySelector('[data-plan-time-fields]');
    if (!section) return;
    section.hidden = kindInput.value !== 'work';
    for (const input of section.querySelectorAll('input')) input.disabled = section.hidden;
  };
  if (kindInput) { kindInput.addEventListener('change', updateTimes); updateTimes(); }
}

function editListItem(ctx, key, index) {
  if (!['vehicles', 'routes'].includes(key)) return;
  const editing = index !== undefined && index !== null && index !== '';
  let savedIndex = editing ? Number(index) : null;
  const old = editing ? ctx.state[key][Number(index)] : '';
  const label = key === 'vehicles' ? 'Vognnummer' : 'Turnummer';
  ctx.modal(`${editing ? 'Ret' : 'Tilføj'} ${label.toLowerCase()}`, field(ctx, label, 'value', old, { required: true, full: true, maxLength: 100, placeholder: key === 'vehicles' ? 'Fx 142' : 'Fx 21A' }), data => {
    const value = String(data.get('value') || '').trim();
    if (!value) { ctx.toast(`Indtast et ${label.toLowerCase()}.`); return false; }
    if (ctx.state[key].some((item, itemIndex) => item.toLocaleLowerCase() === value.toLocaleLowerCase() && itemIndex !== savedIndex)) { ctx.toast('Nummeret findes allerede på listen.'); return false; }
    const values = [...ctx.state[key]];
    if (savedIndex !== null) values[savedIndex] = value; else values.push(value);
    const validation = validateState({ ...ctx.state, [key]: values });
    if (!validation.ok) { ctx.toast(validation.errors[0] || 'Kontrollér værdien på listen.'); return false; }
    ctx.state[key] = values;
    if (savedIndex === null) savedIndex = values.length - 1;
    return saveChange(ctx, `${label} er gemt.`);
  });
}

function exportCSV(ctx) {
  const rows = filteredRows(ctx);
  if (!rows.length) { ctx.toast('Der er ingen registreringer at eksportere med de valgte filtre.'); return; }
  const decimal = value => number(value).toFixed(2).replace('.', ',');
  const csvCell = value => {
    let text = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const headers = [
    'Dato', 'Job', 'Type', 'Start', 'Slut', 'Vogn', 'Tur', 'Chauffør', 'Kollega', 'Arbejdet timer',
    'Normale løntimer', 'Overarbejde timer', 'Løntimer i alt', 'Bruttoløn kr.', 'Pension eget bidrag kr.',
    'Pension arbejdsgiver kr.', 'Frivalgsopsparing kr.', 'Ferieopsparing kr.', 'Note',
    'Overarbejde sats 1 timer', 'Overarbejde sats 1 kr.', 'Overarbejde sats 2 timer', 'Overarbejde sats 2 kr.'
  ];
  const data = [headers, ...rows.map(row => {
    const { entry } = row;
    return [
      entry.date, jobName(ctx, entry.jobId), typeLabels[entry.type], entry.start, entry.end, entry.vehicle, entry.route,
      entry.driver || '', entry.colleague || '', decimal(row.actualHours), decimal(row.baseHours), decimal(row.overtimeHours),
      decimal(row.paidHours), decimal(row.grossPay), decimal(row.pensionEmployee), decimal(row.pensionEmployer),
      decimal(row.choice), decimal(row.holidayAccrual), entry.notes || entry.note || '',
      decimal(row.overtimeTier1Hours), decimal(row.overtimeTier1Pay), decimal(row.overtimeTier2Hours), decimal(row.overtimeTier2Pay)
    ];
  })];
  download(`arbejde-registreringer-${todayISO()}.csv`, '\uFEFF' + data.map(row => row.map(csvCell).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
  ctx.toast(`${rows.length} registreringer er eksporteret.`);
}

async function importBackup(ctx, file) {
  const ticket = Symbol();
  importBackup.current = ticket;
  if (!file) return;
  if (ctx.isDemo) { ctx.toast('Skift til dine egne data, før du importerer en sikkerhedskopi.'); return; }
  if (ctx.timer?.snapshot?.()) { ctx.toast('Afslut timerens arbejdsdag, før du importerer en sikkerhedskopi.'); return; }
  if (file.size > 10 * 1024 * 1024) { ctx.toast('Filen er for stor. Vælg en sikkerhedskopi under 10 MB.'); return; }
  try {
    const original = ctx.state, before = JSON.stringify(original);
    const unchanged = () => importBackup.current === ticket && original === ctx.state && JSON.stringify(ctx.state) === before;
    const data = JSON.parse(await file.text());
    if (importBackup.current !== ticket) return;
    if (!unchanged()) {ctx.toast('Data blev ændret, mens filen blev læst. Vælg kopien igen.');return;}
    const validation = validateState(data);
    if (!validation.ok) { ctx.toast(`Kopien kunne ikke indlæses: ${(validation.errors || []).slice(0, 2).join(' ') || 'Ugyldigt dataformat.'}`); return; }
    // Validation normalizes legacy records for calculations. Restore the
    // validated source instead, without manufacturing optional fields.
    const incoming = data;
    if (ctx.isDemo || ctx.timer?.snapshot?.()) { ctx.toast('Skift til dine egne data og afslut timeren, før sikkerhedskopien importeres.'); return; }
    ctx.showConfirm('Importér sikkerhedskopi?', `${ctx.needsRecovery ? 'Download først de oprindelige data fra fejlmeddelelsen, før du erstatter dem. ' : ''}Kopien indeholder ${incoming.entries.length} registreringer, ${incoming.jobs.length} job og ${incoming.plans.length} arbejdsplaner. Den erstatter hele arbejdsrummet, også lønregler og historik. Tidligere kontrolkvitteringer afsluttes. En beskadiget kontrolhistorik gemmes separat før ny kontrol. Hvis du er logget ind, synkroniseres ændringen med kontoen. Hent gerne en sikkerhedskopi først.`, () => {
      if (ctx.isDemo || ctx.timer?.snapshot?.()) { ctx.toast('Skift til dine egne data og afslut timeren, før sikkerhedskopien importeres.'); return false; }
      if (!unchanged()) {ctx.toast('Kontrollér de ændrede data, og vælg kopien igen.');return false;}
      ui.work = { query: '', job: '', type: '', month: '' };
      if (ctx.restoreBackup) {
        const ok = ctx.restoreBackup(incoming);
        if (ok) ctx.toast('Din sikkerhedskopi er importeret.');
        return ok;
      }
      // Contexts without a workspace controller receive an exact replacement too.
      const replace = next => {
        for (const key of Object.keys(ctx.state)) if (!Object.hasOwn(next, key)) delete ctx.state[key];
        Object.assign(ctx.state, next);
      };
      replace(incoming);
      const ok = saveChange(ctx, 'Din sikkerhedskopi er importeret.', { restoreBackup: true });
      if (!ok) replace(JSON.parse(before));
      return ok;
    });
  } catch { ctx.toast('Filen kunne ikke læses. Vælg en gyldig JSON-sikkerhedskopi fra Arbejde.'); }
}

function payrollProfileAllowed(ctx) {
  const message = ctx.isDemo ? 'Skift til dine egne data for at importere en lønprofil.'
    : ctx.needsRecovery ? 'Gendan dine data, før du importerer en lønprofil.'
    : !ctx.state.jobs.length ? 'Opret et job, før du importerer en lønprofil.'
    : '';
  if (message) ctx.toast(message);
  return !message;
}

function readPayrollProfile(envelope) {
  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  if (!isRecord(envelope) || envelope.kind !== 'arbejde-payroll-profile' || envelope.version !== 1
    || Object.keys(envelope).some(key => !['kind', 'version', 'contract', 'note'].includes(key)) || !isRecord(envelope.contract)) return null;
  if (Object.hasOwn(envelope, 'note') && (typeof envelope.note !== 'string' || envelope.note.trim().length > 1000)) return null;
  const terms = Object.entries(envelope.contract);
  if (!terms.length || terms.some(([key, value]) => !Object.hasOwn(payrollProfileFields, key)
    || (payrollProfileTextFields.includes(key) ? typeof value !== 'string' || !value.trim() : !Number.isFinite(value)))) return null;
  return { contract: envelope.contract, note: envelope.note?.trim() || '' };
}

function preparePayrollContract(state, jobId, { contract, note }) {
  const job = state.jobs.find(item => item.id === jobId);
  if (!job) return { error: 'Vælg et eksisterende job.' };
  const updated = { ...job, ...contract };
  const notes = (job.notes || '').trim();
  const noteAdded = Boolean(note && !`\n\n${notes}\n\n`.includes(`\n\n${note}\n\n`));
  if (noteAdded) updated.notes = [job.notes, note].filter(Boolean).join('\n\n');
  const jobs = state.jobs.map(item => item === job ? updated : item);
  const validation = validateState({ ...state, jobs });
  if (!validation.ok) return { error: validation.errors[0] || 'Lønprofilen indeholder ugyldige vilkår.' };
  return { job, jobs, noteAdded };
}

function reviewPayrollProfile(ctx, state, profile, jobId) {
  if (ctx.state !== state || !payrollProfileAllowed(ctx)) return false;
  const preview = preparePayrollContract(state, jobId, profile);
  if (preview.error) { ctx.toast(preview.error); return false; }
  const rows = Object.entries(profile.contract).map(([key, next]) => {
    const [label, format] = payrollProfileFields[key];
    const old = preview.job[key];
    const hasDefault = key === 'overtimeRule' || key === 'pensionBase';
    const before = old === undefined && !hasDefault ? 'Ikke angivet' : format(old);
    return `<tr><th scope="row">${label}</th><td>${attr(ctx, before)}</td><td>${attr(ctx, format(next))}</td></tr>`;
  }).join('');
  const notePreview = profile.note ? `<h3>${preview.noteAdded ? 'Note tilføjes til kontrakten' : 'Noten findes allerede i kontrakten'}</h3><p>${attr(ctx, profile.note).replace(/\r?\n/g, '<br>')}</p>` : '';
  const registered = state.entries.filter(entry => entry.jobId === jobId).length;
  const history = registered ? `<p class="notice">Fra den valgte dato genberegner appen lønoverslag for ${registered === 1 ? 'jobbets ene registrering' : `jobbets ${registered} registreringer`} med de nye vilkår.</p>` : '';
  const html = `<p>Opdatér lønvilkår for <strong>${attr(ctx, preview.job.name)}</strong>.</p>
    ${confirmRegulated(preview.job)}${field(ctx,'Brug satser fra','validFrom',todayISO(),{type:'date',required:true,max:todayISO()})}
    <label class="check-field"><input type="checkbox" name="approvePast">Godkend eventuel historisk genberegning</label>
    <div class="table-wrap"><table class="data-table payroll-profile-table"><thead><tr><th scope="col">Vilkår</th><th scope="col">Nuværende</th><th scope="col">Fra lønprofil</th></tr></thead><tbody>${rows}</tbody></table></div>${notePreview}${history}`;
  ctx.modal('Gennemgå lønprofil', html, data => {
    if (ctx.state !== state || !payrollProfileAllowed(ctx)) return false;
    const update = preparePayrollContract(state, jobId, profile);
    if (update.error) { ctx.toast(update.error); return false; }
    const previousJobs = state.jobs;
    const from=data?.get?.('validFrom')||todayISO();
    if(from>todayISO()||(from<todayISO()&&!data?.has('approvePast')))throw Error('Godkend historisk genberegning eller vælg dags dato.');
    checkRateChanges(update.job,update.jobs.find(j=>j.id===jobId),from,data);
    // An initial profile effective before the start of employment has no earlier pay period.
    const initial=profile.contract.startDate && from<=profile.contract.startDate &&
      !state.entries.some(e=>e.jobId===jobId&&e.date<from) && !update.job.payroll;
    state.jobs = update.jobs.map(j=>j.id===jobId&&!initial?retainHistory(update.job,j,from,uid(),'Importeret lønprofil'):j);
    try {
      if (ctx.save() === false) throw new Error('Kunne ikke gemme');
    } catch {
      state.jobs = previousJobs;
      ctx.render();
      ctx.toast('Lønprofilen kunne ikke gemmes. Prøv igen.');
      return false;
    }
    ctx.toast('Lønprofilen er gemt på jobbet.');
    return true;
  }, { submitLabel: 'Gem lønvilkår' });
  return true;
}

async function importPayrollProfile(ctx, file, input) {
  if (!file || !payrollProfileAllowed(ctx)) return;
  const read = ++latestPayrollProfileRead;
  const state = ctx.state;
  if (file.size > 32 * 1024) { ctx.toast('Vælg en lønprofil under 32 KB.'); return; }
  let profile;
  try { profile = readPayrollProfile(JSON.parse((await file.text()).replace(/^\uFEFF/, ''))); } catch { /* Format error is displayed below. */ }
  if (read !== latestPayrollProfileRead || ctx.state !== state || document.querySelector('#payroll-profile-file') !== input) return;
  if (!payrollProfileAllowed(ctx)) return;
  if (!profile) { ctx.toast('Vælg en gyldig Arbejde-lønprofil i JSON-format.'); return; }
  const suggested = getJob(ctx, state.settings.defaultJobId)?.id || state.jobs[0].id;
  const jobs = state.jobs.map(job => [job.id, job.name]);
  const html = `<div class="form-grid"><p class="muted full">Vælg kontrakten, og gennemgå lønvilkårene før du gemmer.</p>${selectField(ctx, 'Job', 'jobId', suggested, jobs, true)}</div>`;
  ctx.modal('Importér lønprofil', html, data => reviewPayrollProfile(ctx, state, profile, String(data.get('jobId') || '')), { submitLabel: 'Gennemgå vilkår' });
}

function act(ctx, button) {
  const { panelAction: action, id, panelType: type, date, list, index } = button.dataset;
  if (action === 'new-job' || (action === 'create' && type === 'job')) return editJob(ctx);
  if (action === 'edit-job') return editJob(ctx, id);
  if (action === 'import-payroll-profile' && payrollProfileAllowed(ctx)) return document.querySelector('#payroll-profile-file')?.click();
  if (action === 'new-plan' || (action === 'create' && type === 'plan')) return editPlan(ctx);
  if (action === 'edit-plan') return editPlan(ctx, id);
  if (action === 'new-work') return ctx.openEntry(null, { type: 'work', date: todayISO() });
  if (action === 'new-payslip') return editPayslip(ctx);
  if (action === 'edit-payslip') return editPayslip(ctx, id);
  if (action === 'import-payslips') return document.querySelector('#payslips-file')?.click();
  if (action === 'delete-payslip') return ctx.showConfirm('Slet lønudbetaling?', 'Den registrerede lønudbetaling fjernes fra lønoversigten.', () => savePayslips(ctx, (ctx.state.payslips || []).filter(item => item.id !== id), 'Lønudbetalingen er slettet.'));
  if (action === 'create') return ctx.openEntry(null, { type, date: todayISO() });
  if (action === 'edit-entry') return ctx.openEntry(id);
  if (action === 'calendar-work-mode' || action === 'calendar-off-mode') { ui.calendarMode = action === 'calendar-off-mode' ? 'weeklyOff' : 'work'; ctx.render(); return; }
  if (action === 'calendar-add') return ui.calendarMode === 'weeklyOff' ? editWeeklyOff(ctx, date) : ctx.openEntry(null, { type: 'work', date });
  if (action === 'register-plan') {
    const plan = ctx.state.plans.find(item => item.id === id);
    if (!plan) return;
    if (typeof ctx.openPlannedEntry === 'function') return ctx.openPlannedEntry(plan, date);
    const kind = plan.kind || 'work';
    if (['unassigned', 'unknown'].includes(kind)) { ctx.toast('Denne plan er kun til information. Kontrollér bemandingen, før du opretter en arbejdsdag.'); return; }
    ctx.openEntry(null, plannedEntryPreset(ctx.state, plan, date));
    return;
  }
  if (action === 'prev-month' || action === 'next-month' || action === 'current-month') {
    const current = action === 'current-month' ? safeDate(todayISO()) : calendarMonth(ctx);
    if (action !== 'current-month') current.setMonth(current.getMonth() + (action === 'prev-month' ? -1 : 1));
    ui.month = isoDate(new Date(current.getFullYear(), current.getMonth(), 1, 12));
    if (typeof ctx.setCalendarDate === 'function') ctx.setCalendarDate(ui.month); else ctx.render();
    return;
  }
  if (action === 'delete-plan') return ctx.showConfirm('Slet arbejdsplan?', 'Planlagte dage fra denne plan fjernes fra kalenderen. Allerede gemte registreringer beholdes.', () => saveRemoval(ctx, {plans: ctx.state.plans.filter(plan => plan.id !== id)}, 'Arbejdsplanen er slettet.'));
  if (action === 'delete-entry') {
    const entry = ctx.state.entries.find(item => item.id === id);
    return ctx.showConfirm('Slet registrering?', `${entry ? dateText(entry.date) : 'Registreringen'} fjernes fra kalender, timer og lønoversigt.`, () => saveRemoval(ctx, {entries: ctx.state.entries.filter(item => item.id !== id)}, 'Registreringen er slettet.'));
  }
  if (action === 'delete-job') {
    if (ctx.timer?.snapshot?.()?.jobId === id) { ctx.toast('Afslut timerens arbejdsdag, før jobbet slettes.'); return; }
    if (getJob(ctx,id)?.payroll || ctx.state.entries.some(entry => entry.jobId === id) || ctx.state.plans.some(plan => plan.jobId === id) || (ctx.state.payslips || []).some(slip => slip.jobId === id)) { ctx.toast('Jobbet bruges af registreringer, arbejdsplaner eller lønudbetalinger. Flyt eller slet dem, før jobbet slettes.'); return; }
    return ctx.showConfirm('Slet job?', `Kontrakten “${jobName(ctx, id)}” fjernes.`, () => { if (ctx.timer?.snapshot?.()?.jobId === id) { ctx.toast('Afslut timerens arbejdsdag, før jobbet slettes.'); return false; } const jobs = ctx.state.jobs.filter(job => job.id !== id);
      const changes = {jobs};
      if (ctx.state.settings.defaultJobId === id) changes.settings = {...ctx.state.settings, defaultJobId: jobs[0]?.id || ''};
      return saveRemoval(ctx, changes, 'Jobbet er slettet.'); });
  }
  if (action === 'new-list-item') return editListItem(ctx, list);
  if (action === 'edit-list-item') return editListItem(ctx, list, index);
  if (action === 'new-route-template') return editRouteTemplate(ctx);
  if (action === 'edit-route-template') return editRouteTemplate(ctx, id);
  if (action === 'delete-route-template') return deleteRouteTemplate(ctx, id);
  if (action === 'delete-list-item' && ['vehicles', 'routes'].includes(list)) {
    const value = ctx.state[list][Number(index)];
    if (value === undefined) return;
    return ctx.showConfirm('Fjern fra listen?', `“${value}” fjernes som valgmulighed. Tidligere registreringer og planer beholdes.`, () => {
      if (ctx.state[list][Number(index)] !== value) { ctx.toast('Listen har ændret sig. Åbn den igen.'); return false; }
      return saveRemoval(ctx, {[list]: ctx.state[list].filter((_, i) => i !== Number(index))}, 'Valgmuligheden er fjernet.');
    });
  }
  if (action === 'export-csv') return exportCSV(ctx);
  if (action === 'reset-filters') { ui.work = { query: '', job: '', type: '', month: '' }; ctx.render(); return; }
  if (action === 'backup') { download(`arbejde-sikkerhedskopi-${todayISO()}.json`, JSON.stringify(ctx.state, null, 2), 'application/json'); ctx.toast('Sikkerhedskopien er downloadet.'); return; }
  if (action === 'import') {
    if (ctx.isDemo) { ctx.toast('Skift til dine egne data, før du importerer en sikkerhedskopi.'); return; }
    if (ctx.timer?.snapshot?.()) { ctx.toast('Afslut timerens arbejdsdag, før du importerer en sikkerhedskopi.'); return; }
    document.querySelector('#backup-file')?.click();
  }
}

export function bindPanels(ctx) {
  document.querySelectorAll('[data-panel-action]').forEach(button => button.addEventListener('click', () => act(ctx, button)));
  document.querySelectorAll('[data-work-filter]').forEach(input => input.addEventListener(input.type === 'search' ? 'input' : 'change', () => {
    ui.work[input.dataset.workFilter] = input.value;
    const table = document.querySelector('#work-table');
    if (table) { table.innerHTML = workTable(ctx); table.querySelectorAll('[data-panel-action]').forEach(button => button.addEventListener('click', () => act(ctx, button))); }
    const count = document.querySelector('#work-result-count');
    if (count) count.textContent = `${filteredRows(ctx).length} registreringer`;
  }));
  document.querySelector('#settings-form')?.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const settings = { ...ctx.state.settings, name: String(data.get('name') || '').trim(), defaultJobId: String(data.get('defaultJobId') || ''), defaultDriver: String(data.get('defaultDriver') || '').trim(), defaultVehicle: String(data.get('defaultVehicle') || '').trim() };
    const checked = validateState({ ...ctx.state, settings });
    if (!checked.ok) { ctx.toast(checked.errors[0] || 'Kontrollér dine indstillinger.'); return; }
    ctx.state.settings = checked.state.settings;
    saveChange(ctx, 'Dine indstillinger er gemt.');
  });
  document.querySelector('#preferences-form')?.addEventListener('submit', event => {
    event.preventDefault();
    savePreferences(ctx, new FormData(event.currentTarget));
  });
  document.querySelector('#backup-file')?.addEventListener('change', event => { importBackup(ctx, event.target.files?.[0]); event.target.value = ''; });
  document.querySelector('#payslips-file')?.addEventListener('change', event => {
    const imported = importPayslips(ctx, event.target.files?.[0]);
    event.target.value = '';
    return imported;
  });
  document.querySelector('#payroll-profile-file')?.addEventListener('change', event => {
    const input = event.currentTarget;
    importPayrollProfile(ctx, input.files?.[0], input);
    input.value = '';
  });
}

