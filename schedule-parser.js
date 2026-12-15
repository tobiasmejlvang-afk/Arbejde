// Generic, local-only interpretation of positioned weekly schedule text.
// Candidates are plans, never proof of attendance or actual worked hours.
const DAY = 86400000;
const WEEKDAYS = ['mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag', 'søndag'];
const norm = value => String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ø/gi, 'o').replace(/æ/gi, 'ae').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
const unique = values => [...new Set(values.filter(Boolean))];
const dateISO = value => new Date(value).toISOString().slice(0, 10);
function weekMonday(year, week) {
  if (!Number.isInteger(year) || year < 1900 || year > 2199 || !Number.isInteger(week) || week < 1 || week > 53) return null;
  const jan4 = Date.UTC(year, 0, 4), monday = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * DAY + (week - 1) * 7 * DAY;
  if (new Date(monday + 3 * DAY).getUTCFullYear() !== year) return null;
  return monday;
}
function stableId(value) {
  let result = 2166136261;
  for (const character of value) { result ^= character.charCodeAt(0); result = Math.imul(result, 16777619); }
  return `schedule-${(result >>> 0).toString(36)}`;
}
function normalizePage(page, index) {
  const items = (page.items || page.words || []).map(item => ({text: String(item.text ?? item.str ?? '').trim(), x: Number(item.x ?? item.x0), y: Number(item.y ?? item.top), width: Number(item.width ?? (item.x1 - item.x0)) || 0, height: Number(item.height ?? (item.bottom - item.top)) || 10, origin: item.origin || 'text'})).filter(item => item.text && Number.isFinite(item.x) && Number.isFinite(item.y));
  return {page: page.pageNumber ?? page.page ?? index + 1, width: page.width || 0, height: page.height || 0, items};
}
function lines(items, tolerance = 3) {
  const result = [];
  for (const item of [...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
    let line = result.at(-1);
    if (line && item.y - line.y > tolerance) line = null;
    if (!line) { line = {y: item.y, items: []}; result.push(line); }
    line.items.push(item);
  }
  for (const line of result) { line.items.sort((a, b) => a.x - b.x); line.text = line.items.map(item => item.text).join(' '); }
  return result;
}
const headerWeek = /\b(?:uge|week)[\s:#-]*(\d{1,2})\b(?:[\s/,-]+(20\d{2})\b)?/i;
const nameIndex = new Map(WEEKDAYS.flatMap((name, day) => [[norm(name), day], [norm(name.slice(0, 3)), day]]));
function tables(page) {
  const groups = lines(page.items, 4);
  const headers = [];
  let previous = -1;
  for (const [index, group] of groups.entries()) {
    const days = group.items.flatMap(item => {
      const day = nameIndex.get(norm(item.text));
      return day === undefined ? [] : [{ ...item, day }];
    });
    if (days.length < 2 || !days.every((item, i) => !i || (item.day > days[i - 1].day && item.x > days[i - 1].x))) continue;
    const remark = group.items.find(item => norm(item.text).startsWith('bemaerk'));
    const title = groups.slice(previous + 1, index + 1);
    const marker = title.findLastIndex(row => headerWeek.test(row.text));
    const from = marker < 0 ? (previous < 0 ? 0 : index) : previous + 1 + marker;
    if (headers.length) headers.at(-1).end = from;
    const unknownHeaders = group.items.filter(item => item.x > days[0].x && (!remark || item.x < remark.x) && !nameIndex.has(norm(item.text)));
    const columns = [...days, ...unknownHeaders].sort((a,b) => a.x - b.x);
    headers.push({ index, end: groups.length, days, columns, remarkX: remark?.x ?? (page.width || Infinity) + 1,
      title: groups.slice(from, index + 1).map(row => row.text).join(' '),
      ocr: page.items.some(item => item.origin === 'ocr'), uncertain: Boolean(unknownHeaders.length) });
    previous = index;
  }
  return headers.map((header, i) => ({ page, header, rows: groups.slice(header.index + 1, header.end), table: i }));
}

function readCell(cell) {
  const ranges = [...cell.matchAll(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*(?:-|–|—|til)\s*([01]?\d|2[0-3])[:.]([0-5]\d)\b/gi)];
  const warnings = [];
  let start = '', end = '';
  if (ranges.length === 1) {
    const [match, h1, m1, h2, m2] = ranges[0];
    start = h1.padStart(2, '0') + ':' + m1;
    end = h2.padStart(2, '0') + ':' + m2;
    cell = cell.replace(match, '').trim();
    warnings.push('Kontrollér de angivne plantider mod kilden.');
  }
  if (/\d[:.]\d/.test(cell)) {
    warnings.push('Tidsangivelsen er ikke entydig. Ret rækken ud fra originalen.');
    return { person: '', start: '', end: '', warnings };
  }
  return { person: cell, start, end, warnings };
}

function rosterFromPage(page) {
  const grouped = lines(page.items);
  if (!grouped.length) return [];
  const header = grouped[0];
  const anchors = unique(header.items.filter(item => page.items.filter(other => other.y > header.y + 5 && Math.abs(other.x - item.x) < 2).length >= 3).map(item => item.x)).sort((a, b) => a - b);
  if (!anchors.length || anchors.length > 4) return [];
  const records = [];
  for (const [column, anchor] of anchors.entries()) {
    const next = anchors[column + 1] ?? page.width + 1;
    const category = header.items.filter(item => item.x >= anchor - 2 && item.x < next - 2).map(item => item.text).join(' ');
    for (const line of grouped.slice(1)) {
      const columnItems = line.items.filter(item => item.x >= anchor - 2 && item.x < next - 2);
      if (!columnItems.length || Math.abs(columnItems[0].x - anchor) > 3) continue;
      const nameItems = [], noteItems = [];
      let previousEnd = anchor;
      for (const item of columnItems) {
        if (!nameItems.length || (!noteItems.length && item.x - previousEnd < 12)) nameItems.push(item);
        else noteItems.push(item);
        previousEnd = item.x + item.width;
      }
      const person = nameItems.map(item => item.text).join(' ').trim();
      if (person) records.push({person, category, note: noteItems.map(item => item.text).join(' '), meaning: 'unspecified', source: {page: page.page, row: records.length + 1}});
    }
  }
  return records;
}
function namesInCell(text, roster) {
  const dictionary = new Set(roster.flatMap(name => [norm(name), norm(name.split(/\s+/)[0])]).filter(Boolean));
  const parts = text.split(/\s+/).filter(Boolean), names = [];
  let unknown = [], recognized = 0;
  const flush = () => { if (unknown.length) { names.push(unknown.join(' ')); unknown = []; } };
  for (let index = 0; index < parts.length;) {
    let count = 0;
    for (let length = Math.min(6, parts.length - index); length > 0; length--) if (dictionary.has(norm(parts.slice(index, index + length).join(' ')))) { count = length; break; }
    if (count) { flush(); names.push(parts.slice(index, index + count).join(' ')); recognized++; index += count; }
    else if (/^[A-ZÆØÅ]$/.test(parts[index]) && names.length && !unknown.length) { names[names.length - 1] += ` ${parts[index++]}`; }
    else unknown.push(parts[index++]);
  }
  flush();
  return {people: unique(names), uncertain: !roster.length || recognized === 0 || names.some(name => !dictionary.has(norm(name)))};
}

export function parseSchedule(document, options = {}) {
  const input = Array.isArray(document) ? { pages: document } : document || {};
  const fileName = options.fileName || input.filename || input.fileName || '';
  const fileHash = options.fingerprint || input.fingerprint || '';
  const pages = (input.pages || []).map(normalizePage);
  const layouts = pages.flatMap(tables);
  const assignedPages = new Set(layouts.map(layout => layout.page.page));
  const warnings = (input.warnings || []).map(warning => typeof warning === 'string' ? warning : String(warning.message || warning));
  const fileWeek = fileName.match(/(?:uge|week)[_\s-]*(\d{1,2})(?:[_\s-]+(20\d{2}))?/i);
  const fileYear = fileWeek?.[2] || fileName.match(/(?:^|[_\s-])(20\d{2})(?:[_\s.-]|$)/)?.[1];
  if (!layouts.length) warnings.push('Ingen tabel med mindst to tydelige ugedagskolonner blev fundet.');
  const availability = pages.filter(page => !assignedPages.has(page.page) && page.items.length && !page.items.some(item => item.origin === 'ocr'))
    .flatMap(rosterFromPage).map(record => ({ ...record, source: { ...record.source, fileName, ...(fileHash ? { fileHash } : {}) } }));
  const roster = unique(availability.map(record => record.person));
  const candidates = [], weeks = [];
  for (const { page, header, rows, table } of layouts) {
    const printed = header.title.match(headerWeek);
    const printedYear = printed?.[2] || header.title.match(/\b(20\d{2})\b/)?.[1];
    const previous = weeks.at(-1);
    const hints = !previous;
    const week = Number(printed?.[1] || (hints && (options.week || fileWeek?.[1]))) || null;
    const weekSource = printed ? 'header' : !hints || !week ? 'missing' : options.week ? 'override' : 'filename';
    let year = Number(printedYear || (hints && (options.year || fileYear))) || null;
    let yearSource = printedYear ? 'header' : !year ? 'missing' : options.year ? 'override' : 'filename';
    if (!year && previous?.year && previous.week && week && (week >= previous.week || (previous.week >= 52 && week === 1))) {
      year = previous.year + Number(week < previous.week);
      yearSource = 'inferred';
    }
    const monday = weekMonday(year, week);
    const dateWarnings = [];
    if (monday === null) dateWarnings.push('Ugen og året mangler eller er ugyldige. Angiv datoen før import.');
    if (yearSource === 'filename' || weekSource === 'filename') dateWarnings.push('Uge eller år er læst fra filnavnet. Kontrollér datoerne.');
    if (yearSource === 'inferred') dateWarnings.push('År er foreslået ud fra forrige tabel. Kontrollér årsskiftet.');
    if (hints && ((printed && fileWeek && Number(printed[1]) !== Number(fileWeek[1])) || (printedYear && fileYear && printedYear !== fileYear)))
      dateWarnings.push('Tabellen afviger fra filnavnet. Kontrollér datoerne.');
    if (hints && ((options.week && Number(options.week) !== week) || (options.year && Number(options.year) !== year)))
      dateWarnings.push('Tabellens oplysninger afviger fra din indtastning. Kontrollér datoerne.');
    if (header.ocr) dateWarnings.push('OCR kan aflæse forkert. Bekræft dato, vogn, tider og bemanding i originalen.');
    if (header.uncertain) dateWarnings.push('Ukendte kolonneoverskrifter er udeladt. Kontrollér tabellen.');
    warnings.push(...dateWarnings);
    weeks.push({ week, year, weekSource, yearSource, weekStart: monday === null ? '' : dateISO(monday), weekEnd: monday === null ? '' : dateISO(monday + 6 * DAY) });
    const leftEdge = header.days[0].x - 5;
    for (const [rowIndex, row] of rows.entries()) {
      const label = row.items.filter(item => item.x < leftEdge).map(item => item.text).join(' ').trim();
      const remark = row.items.filter(item => item.x >= header.remarkX - 5).map(item => item.text).join(' ');
      if (!label) {
        if (remark) warnings.push(`Generel bemærkning uden sikker person/dato: ${remark}`);
        else warnings.push(`Side ${page.page} har en række uden vogn eller arbejdssted. Kontrollér originalen.`);
        continue;
      }
      if (/^(?:uge|vogn\s*nr|side)\b/i.test(label)) continue;
      const number = label.match(/^vogn\s*(\d+[A-Za-z-]*)$/i)?.[1];
      for (const [index, day] of header.columns.entries()) {
        if (day.day === undefined) continue;
        const endX = (header.columns[index + 1]?.x ?? header.remarkX) - 5;
        const cell = row.items.filter(item => item.x >= day.x - 5 && item.x < endX).map(item => item.text).join(' ').trim();
        if (!cell) continue;
        const parsed = readCell(cell), person = parsed.person;
        const kind = /^(ingen|ubemandet)$/i.test(person) ? 'unassigned' : !person || /^[?\s]+$/.test(person) ? 'unknown' : 'work';
        const found = kind === 'work' ? namesInCell(person, roster) : { people: [], uncertain: true };
        const candidateWarnings = [...dateWarnings, ...parsed.warnings];
        if (kind === 'unassigned') candidateWarnings.push('Vognen er uden angivet bemanding. Det viser ikke en fridag.');
        if (kind === 'unknown') candidateWarnings.push('Personen er ukendt i planen.');
        if (kind === 'work' && found.uncertain) candidateWarnings.push('Kontrollér navne og bemanding mod kilden.');
        if (!number) candidateWarnings.push('Kontrollér om rækkeetiketten betegner et arbejdssted, en opgave eller en vogn.');
        if (remark) candidateWarnings.push('Rækken har en fælles bemærkning. Kontrollér hvilken dag den gælder.');
        if (row.items.some(item => item.origin === 'annotation')) candidateWarnings.push('Rækken indeholder en udfyldt PDF-annotation. Kontrollér den.');
        const vehicle = number || label;
        const source = { fileName, ...(fileHash ? {fileHash} : {}), page: page.page, row: rowIndex + 1, week, year };
        const date = monday === null ? '' : dateISO(monday + day.day * DAY);
        candidates.push({ id: stableId(`${fileHash || fileName}|${page.page}|${table}|${rowIndex}|${day.day}|${vehicle}|${cell}`), date, person, people: found.people, vehicle, task: number ? '' : label, route: '', start: parsed.start, end: parsed.end, kind, status: kind === 'work' ? 'assigned' : kind, absenceCode: '', notes: remark, source, confidence: kind !== 'work' || monday === null || header.ocr ? 'low' : candidateWarnings.length ? 'medium' : 'high', warnings: candidateWarnings, needsReview: candidateWarnings.length > 0 });
      }
    }
  }
  if (candidates.length) warnings.push('Plantider er vejledende. Registrér arbejdstiden særskilt.');
  if (availability.some(record => record.note)) warnings.push('Personalelistens sidenoter har ukendt betydning og bliver ikke til vagter eller fravær.');
  const meta = { ...(weeks[0] || {week: null, year: null, weekStart: '', weekEnd: '', yearSource: 'missing', weekSource: 'missing'}), weeks, pageCount: pages.length, assignmentPages: [...assignedPages], blankPages: pages.filter(page => !page.items.length).map(page => page.page) };
  const { week, year } = meta;
  return { candidates, people: unique([...roster, ...candidates.filter(candidate => candidate.kind === 'work').flatMap(candidate => candidate.people)]), vehicles: unique(candidates.map(candidate => candidate.vehicle)), availability: availability.map(a => ({...a, week, year})), warnings: unique(warnings), meta, week, year };
}

function oneEdit(a, b) {
  if (a.length < 4 || b.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length <= b.length) j++;
    if (a.length >= b.length) i++;
  }
  return edits + (i < a.length || j < b.length ? 1 : 0) === 1;
}
export function matchSchedulePerson(candidate, query) {
  const needle = norm(query), names = unique([...(candidate.people || []), candidate.person]);
  if (!needle) return {match: true, kind: 'contains', needsReview: false, matchedName: ''};
  const exact = names.find(name => norm(name) === needle);
  if (exact) {
    const strict = name => String(name).normalize('NFC').trim().toLocaleLowerCase('da-DK');
    const changed = strict(exact) !== strict(query);
    return {match: true, kind: changed ? 'similar' : 'exact', needsReview: changed, matchedName: exact};
  }
  const contains = names.find(name => ` ${norm(name)} `.includes(` ${needle} `));
  if (contains) return {match: true, kind: 'contains', needsReview: true, matchedName: contains};
  const similar = names.find(name => oneEdit(norm(name), needle));
  return similar ? {match: true, kind: 'similar', needsReview: true, matchedName: similar} : {match: false, kind: 'none', needsReview: false, matchedName: ''};
}
