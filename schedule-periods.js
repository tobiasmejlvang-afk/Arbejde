// A special period is a batch of ordinary dated plans. Neither the preview
// nor saving it inserts entries, modifies a contract or grants a pay rule.
import { addDays, todayISO, dateLabel, uid, validateState, workDate } from './domain.js';
import { classifyDay } from './calendar.js';
import { overlaps } from './schedule-domain.js';

const dayMs = 86400000;
function validDate(date) {
  return typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date) &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
}
const minute = value => /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : null;
function checkShift(row) {
  const { start, end, breakMinutes } = row;
  if (!start && !end && breakMinutes === 0) return '';
  const a = minute(start), b = minute(end);
  if (a === null || b === null || a === b) return 'Angiv to forskellige tider eller lad begge være tomme.';
  if (!Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes >= (b - a + 1440) % 1440)
    return 'Den ubetalte pause skal være kortere end vagten.';
  return '';
}

export function periodDays({ from, to, scheme, start = '', end = '', breakMinutes = 0 }) {
  if (!validDate(from) || !validDate(to) || to < from || Date.parse(to) - Date.parse(from) >= 93 * dayMs)
    throw Error('Vælg en periode fra 1 til 93 dage.');
  const error = checkShift({ start, end, breakMinutes });
  if (error) throw Error(error);
  const count = 1 + (Date.parse(to) - Date.parse(from)) / dayMs;
  return Array.from({ length: count }, (_, n) => ({ date: addDays(from, n), kind: 'work', scheme, start, end, breakMinutes }));
}

const weekdays = ['mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag', 'søndag'];
const shape = (item, keys) => item && typeof item === 'object' && !Array.isArray(item) && Object.keys(item).every(k => keys.includes(k));
const plausible = (date, original) => validDate(date) && validDate(original) && Math.abs(Date.parse(date) - Date.parse(original)) <= 31 * dayMs;
export function parseCollections(value) {
  if (!shape(value, ['format','title','note','rows']) || value.format !== 'collection-proposals-v1' ||
      typeof value.title !== 'string' || !value.title.trim() || value.title.length > 200 ||
      typeof (value.note ?? '') !== 'string' || (value.note || '').length > 500 ||
      !Array.isArray(value.rows) || !value.rows.length || value.rows.length > 93)
    throw Error('Vælg en JSON-fil med 1–93 tømmeforslag og formatet collection-proposals-v1.');
  const rows = value.rows.map((row, i) => {
    if (!shape(row, ['date','originalCollectionDate','weekday','sourceText','suggestedDate','requiresClarification']) ||
        !validDate(row.originalCollectionDate) || typeof row.date !== 'string' || row.date.length > 10 ||
        !Number.isInteger(row.weekday) || row.weekday < 1 || row.weekday > 7 ||
        typeof (row.sourceText ?? '') !== 'string' || (row.sourceText || '').length > 100 ||
        (row.requiresClarification !== undefined && typeof row.requiresClarification !== 'boolean') ||
        (row.suggestedDate && !validDate(row.suggestedDate))) throw Error(`Ugyldigt tømmeforslag i række ${i+1}.`);
    const warnings = [];
    if (!validDate(row.date)) warnings.push('Den nye dato er ugyldig.');
    else {
      if (classifyDay(row.date).weekday !== row.weekday) warnings.push('Dato og ugedag stemmer ikke.');
      if (!plausible(row.date, row.originalCollectionDate)) warnings.push('Kontrollér årstallet. Mere end 31 dages forskydning.');
    }
    if (row.requiresClarification && !warnings.length) warnings.push('Datoen kræver særskilt bekræftelse.');
    const issue = warnings.join(' ');
    return {
      originalCollectionDate: row.originalCollectionDate, date: issue ? '' : row.date,
      printed: row.sourceText || row.date, weekday: row.weekday, suggestedDate: row.suggestedDate || '',
      issue, kind: 'skip', start: '', end: '', breakMinutes: 0
    };
  });
  return { title: value.title.trim(), note: value.note || '', rows };
}

export async function openCollectionFile(ctx, file) {
  if (!file) return;
  if (ctx.isDemo) return ctx.toast('Skift til dine egne data før import af en tømmeplan.');
  const scope = ctx.state;
  try {
    if (file.size > 128 * 1024) throw Error('Filen må højst fylde 128 KB.');
    const batch = parseCollections(JSON.parse(await file.text()));
    if (scope !== ctx.state || !document.querySelector('#schedule-import')) return;
    if (!ctx.state.jobs.length) return ctx.toast('Opret først et job.');
    ctx.modal('Gennemgå tømmeforslag', `
      <p>${ctx.escape(batch.title)} · ${batch.rows.length} datoer</p>
      <p class="muted">Tømningsdatoerne viser borgernes tømninger. De dokumenterer ingen personlige vagter. Alle rækker er fravalgt. Tilføj kun bekræftede tømmedage som kalenderoplysninger. Opret senere en særskilt vagt, når køreplanen er kendt.</p>
      ${batch.note ? `<p class="schedule-warning">${ctx.escape(batch.note)}</p>` : ''}
      <label class="field"><span>Job</span><select name="jobId">${ctx.state.jobs.map(j => `<option value="${ctx.escape(j.id)}"${j.id === ctx.state.settings.defaultJobId ? ' selected' : ''}>${ctx.escape(j.name)}</option>`).join('')}</select></label>`,
    data => {
      const job = ctx.state.jobs.find(j => j.id === data.get('jobId'));
      if (!job) throw Error('Vælg et job.');
      openReview(ctx, job, batch.title, batch.rows.map(row => ({...row, scheme: job.scheme})), true);
    }, { submitLabel: 'Se datoer og advarsler' });
  } catch (error) {
    ctx.toast(error instanceof SyntaxError ? 'Ugyldig JSON-fil.' : error.message);
  }
}

export function reviewPeriod(state, { title, jobId, days, collection = false }) {
  const job = state.jobs.find(j => j.id === jobId);
  if (!job || !title?.trim() || title.length > 200) throw Error('Vælg job og navngiv perioden.');
  if (!Array.isArray(days) || !days.length || days.length > 93 || (!collection && days.some((d, i) => !validDate(d.date) || (i && d.date !== addDays(days[i - 1].date, 1)))))
    throw Error('Perioden skal indeholde sammenhængende datoer.');
  const dates = days.map(d => d.date).filter(validDate).sort();
  const first = dates.length ? addDays(dates[0], -1) : '', last = dates.length ? addDays(dates.at(-1), 1) : '';
  const existing = state.plans.filter(p => p.jobId === jobId && (p.date || p.from) <= last && (p.date || p.to) >= first);
  const actual = state.entries.filter(e => e.jobId === jobId && e.date >= first && e.date <= last);
  const plans = [];
  return days.map(row => {
    const { date, scheme, kind } = row;
    if (kind === 'skip') return { date, skipped: true };
    if (collection ? kind !== 'notice' : !['work', 'weeklyOff', 'off'].includes(kind) || !['3','4','5'].includes(scheme))
      throw Error('Kontrollér arbejdsordning og plantype.');
    const work = kind === 'work', restDay = kind === 'weeklyOff';
    const plan = collection ? { date, jobId, title: title.trim(), kind: 'unassigned', originalCollectionDate: row.originalCollectionDate } :
      { date, jobId, scheme, title: title.trim(), kind: work ? 'work' : 'off', restDay,
      start: work ? row.start : '', end: work ? row.end : '', breakMinutes: work ? row.breakMinutes : 0 };
    let error = collection ? '' : checkShift(plan);
    if (work && row.originalCollectionDate) plan.originalCollectionDate = row.originalCollectionDate;
    if (!validDate(date)) error = 'Afklar den nye dato før gemning.';
    else if (collection && (!plan.originalCollectionDate || classifyDay(date).weekday !== row.weekday))
      error = 'Den nye dato passer ikke med den oplyste ugedag. Kontrollér kilden.';
    else if (collection && row.issue && !row.confirmed) error = 'Bekræft den afklarede dato aktivt.';
    else if (plan.originalCollectionDate && !plausible(date, plan.originalCollectionDate))
      error = 'Kontrollér dato og år. Tømningsdato og plan skal ligge inden for 31 dage af hinanden.';
    else if (plan.originalCollectionDate && [...plans, ...state.plans].some(p => p.jobId === jobId && (p.kind === 'unassigned') === collection && p.originalCollectionDate === plan.originalCollectionDate))
      error = 'Den oprindelige tømmedato er allerede knyttet til en plan på jobbet.';
    if (!collection && !error && actual.some(e => overlaps(plan, e) || workDate(e, job) === date))
      error = 'Der findes allerede registreret arbejde eller fravær. Spring datoen over.';
    if (!collection && !error && existing.some(p => overlaps(plan, p)))
      error = 'Datoen overlapper en anden plan. Ret tiden eller spring datoen over.';
    if (!collection && !error && plans.some(p => overlaps(plan, p))) error = 'Vagten overlapper en tidligere dag i perioden.';
    if (!error) plans.push(plan);
    return { date, plan, error };
  });
}

export function addPeriod(state, draft) {
  const review = reviewPeriod(state, draft);
  const conflict = review.find(r => r.error);
  if (conflict) throw Error(conflict.date + ' · ' + conflict.error);
  const additions = review.filter(row => row.plan).map(row => ({ ...row.plan, id: uid() }));
  if (!additions.length) throw Error('Vælg mindst én dag.');
  const checked = validateState({ ...state, plans: [...state.plans, ...additions] });
  if (!checked.ok) throw Error(checked.errors[0]);
  return { plans: checked.state.plans, added: additions.length };
}

const shiftFields = (row, key = '') => `<label class="field"><span>Start</span><input type="time" name="start${key}" value="${row.start}"></label>
  <label class="field"><span>Slut</span><input type="time" name="end${key}" value="${row.end}"></label>
  <label class="field"><span>Pause · min.</span><input type="number" step="1" min="0" max="1439" name="pause${key}" value="${row.breakMinutes}"></label>`;
const getShift = (data, key = '') => ({ start: data.get('start' + key) || '', end: data.get('end' + key) || '', breakMinutes: Number(data.get('pause' + key) || 0) });
const schemeField = (scheme, key) => `<label class="field"><span>Arbejdsuge</span><select name="scheme${key}">${['3', '4', '5'].map(x => `<option value="${x}"${x === scheme ? ' selected' : ''}>${x} dage</option>`).join('')}</select></label>`;

export function openPeriod(ctx) {
  if (!ctx.state.jobs.length) return ctx.toast('Opret først et job.');
  const initial = ctx.state.jobs.find(j => j.id === ctx.state.settings.defaultJobId) || ctx.state.jobs[0];
  const from = ctx.calendarDate || todayISO();
  ctx.modal('Særlig arbejdsperiode', `<div class="form-grid">
    <label class="field"><span>Periodens navn</span><input required name="title" maxlength="200" placeholder="Fx julekørsel"></label>
    <label class="field"><span>Job</span><select name="jobId">${ctx.state.jobs.map(j => `<option value="${ctx.escape(j.id)}"${j === initial ? ' selected' : ''}>${ctx.escape(j.name)}</option>`).join('')}</select></label>
    <label class="field"><span>Fra</span><input required type="date" name="from" value="${ctx.escape(from)}"></label>
    <label class="field"><span>Til og med</span><input required type="date" name="to" value="${addDays(from, 6)}"></label>
    <p class="full muted">Medtag alle kalenderdage i op til 93 dage. På næste trin kan du vælge arbejdsuge og fridage pr. dato. Angiv kun start, slut og ubetalt pause, hvis de kendes.</p>
    ${shiftFields({start: '', end: '', breakMinutes: 0})}
  </div>`, data => {
    const title = data.get('title').trim(), job = ctx.state.jobs.find(j => j.id === data.get('jobId'));
    if (!title || !job) throw Error('Angiv navn og job.');
    const rows = periodDays({ from: data.get('from'), to: data.get('to'), scheme: job.scheme, ...getShift(data) });
    openReview(ctx, job, title, rows);
  }, { submitLabel: 'Gennemgå alle datoer' });
}

function legend(date, job) {
  if (!validDate(date)) return 'Datoen skal afklares';
  const info = classifyDay(date, job);
  return `${dateLabel(date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · Uge ${info.week} · ${info.label}`;
}

function openReview(ctx, job, title, rows, collection = false) {
  const draft = data => ({ title, jobId: job.id, collection, days: rows.map((row, i) => ({
    ...row, date: collection ? data.get('actual' + i) : row.date,
    originalCollectionDate: collection ? row.originalCollectionDate : data.get('original' + i),
    confirmed: data.get('confirm' + i) === 'on', kind: data.get('kind' + i), scheme: data.get('scheme' + i), ...getShift(data, i)
  })) });
  const html = rows.map((row, i) => {
    return `<fieldset class="schedule-period-day">
      <legend>${ctx.escape(legend(row.date,job))}</legend>
      ${collection ? `<p>Normal tømningsdag · ${ctx.escape(legend(row.originalCollectionDate,job))}</p>
        <p>Tømmes i stedet · ${ctx.escape(row.printed)} (${weekdays[row.weekday - 1]})</p>
        ${row.issue ? `<p class="schedule-warning" role="alert">${ctx.escape(row.issue)}${row.suggestedDate ? ' Muligt forslag · ' + ctx.escape(legend(row.suggestedDate,job)) : ''}</p>
          <label class="schedule-check"><input type="checkbox" name="confirm${i}"><span>Jeg har kontrolleret den nye tømmedato og ugedag ved kilden.</span></label>` : ''}
        <label class="field"><span>Tømmes i stedet · ny dato</span><input type="date" name="actual${i}" value="${row.date}"></label>`
        : `<label class="field"><span>Oprindelig tømmedato · valgfrit</span><input type="date" name="original${i}"></label>`}
      ${collection ? `<label class="field"><span>Kalenderoplysning</span><select name="kind${i}">
        <option value="skip">Spring over</option><option value="notice">Vis flyttet tømning</option>
      </select></label>` : `<div class="schedule-period-types"><label class="field"><span>Plan</span><select name="kind${i}">
        <option value="work">Arbejde</option><option value="weeklyOff">Ugentlig fridag</option><option value="off">Almindelig fridag</option><option value="skip">Spring over</option>
      </select></label>${schemeField(row.scheme, i)}</div>
      <div class="schedule-period-times">${shiftFields(row, i)}</div>`}
      <p class="schedule-error" hidden></p>
    </fieldset>`;
  }).join('');
  ctx.modal(title, `<p class="muted">${ctx.escape(job.name)} · ${collection ? 'Flyttede tømninger er kun kalenderoplysninger. Ingen personlig vagt, arbejdstid, rute eller løn oprettes.' : 'Kun planer gemmes. Registrér arbejdet særskilt i kalenderen. Pausen er ubetalt.'}</p>
    <p id="period-count" role="status"></p>${html}`, data => {
    const result = addPeriod(ctx.state, draft(data));
    const previous = ctx.state.plans;
    ctx.state.plans = result.plans;
    try {
      if (ctx.save() === false) throw Error('Perioden blev ikke gemt. Dine valg er bevaret i formularen.');
    } catch (error) {
      ctx.state.plans = previous;
      ctx.render();
      throw error;
    }
    ctx.toast(`${result.added} ${collection ? 'flyttede tømninger' : 'planer'} er tilføjet i kalenderen.`);
  }, { submitLabel: collection ? 'Gem kalenderoplysninger' : 'Gem planer' });
  const form = document.querySelector('#modal-form');
  const fields = [...form.querySelectorAll('.schedule-period-day')];
  const update = event => {
    fields.forEach((field, i) => {
      if (collection) {
        const input = form.elements.namedItem('actual' + i);
        const confirm = form.elements.namedItem('confirm' + i);
        if (event?.target === input && confirm) confirm.checked = false;
        field.querySelector('legend').textContent = legend(input.value,job);
        return;
      }
      const times = field.querySelector('.schedule-period-times');
      times.hidden = form.elements.namedItem('kind' + i).value !== 'work';
      form.elements.namedItem('original' + i).disabled = times.hidden;
      times.querySelectorAll('input').forEach(input => { input.disabled = times.hidden; });
    });
    const current = draft(new FormData(form));
    const status = reviewPeriod(ctx.state, current);
    const errors = status.filter(r => r.error).length;
    form.querySelector('#period-count').textContent = `${status.filter(r => !r.skipped).length} valgte dage · ${errors} konflikter`;
    status.forEach(({ error }, i) => {
      const alert = fields[i].querySelector('.schedule-error');
      alert.textContent = error || '';
      alert.hidden = !error;
    });
  };
  form.addEventListener('change', update);
  update();
}
