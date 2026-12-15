import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { ocrBoxes, pdfText } from './pdf-reader.js';
import { parseSchedule, matchSchedulePerson } from './schedule-parser.js';
import { prepareScheduleImport, applyScheduleImport } from './schedule-domain.js';
import { periodDays, reviewPeriod, addPeriod } from './schedule-periods.js';
import { emptyState, validateState, calculateAll } from './domain.js';

const item = (text,x,y) => ({text,x,y,width: text.length * 5,height:10});
function week(title, y=0, days=['Fredag','Lørdag','Søndag']) {
  return [item(title,0,y+5),item('Vogn',0,y+25),...days.map((day,i)=>item(day,110*(i+1),y+25)),
    item('Vogn 901',0,y+50),...['Signe','Malene','Mona'].map((name,i)=>item(name,110*(i+1),y+50))];
}
const pdf = (...pages) => ({filename:'prøve.pdf',fingerprint:'f'.repeat(64),pages:pages.map((items,i)=>({items,pageNumber:i+1,width:890,height:600}))});
const dates = doc => parseSchedule(doc).candidates.map(c=>c.date);
const setup = (from='2026-12-19',to='2026-12-23') => {
  const state=emptyState();
  const draft={title:'Prøvekørsel',jobId:state.jobs[0].id,days:periodDays({from,to,scheme:'4',start:'06:00',end:'15:45',breakMinutes:30})};
  return {state,draft};
};

test('a seven-column PDF maps Saturday and Sunday independently, never to Friday',()=>{
  const header=['Mandag','Tirsdag','Onsdag','Torsdag','Fredag','Lørdag','Søndag'];
  const sheet=[item('Uge 51 2026',100,10), ...header.map((name,i)=>item(name,(i+1)*100,30)),item('Vogn 901',0,50),item('Signe',500,50),item('Mona',600,50),item('Malene',700,50)];
  assert.deepEqual(parseSchedule(pdf(sheet)).candidates.map(c=>[c.person,c.date]),[['Signe','2026-12-18'],['Mona','2026-12-19'],['Malene','2026-12-20']]);
});

test('three tables on two sheets retain each ISO week and correct year at New Year',()=>{
  const doc=pdf([...week('Uge 52 2026'),...week('Uge 53 2026',120)],week('Uge 1 2027'));
  const parsed=parseSchedule(doc);
  assert.deepEqual(dates(doc),['2026-12-25','2026-12-26','2026-12-27','2027-01-01','2027-01-02','2027-01-03','2027-01-08','2027-01-09','2027-01-10']);
  assert.deepEqual(parsed.meta.weeks.map(w=>[w.year,w.week]),[[2026,52],[2026,53],[2027,1]]);
  assert.equal(new Set(parsed.candidates.map(c=>c.id)).size,9);
});

test('inferred year changes require confirmation and missing week never silently reuses previous week',()=>{
  const parsed=parseSchedule(pdf(week('Uge 53 2026'),week('Uge 1'),week('Plan')));
  assert.equal(parsed.candidates[3].date,'2027-01-08');
  assert.match(parsed.candidates[3].warnings.join(' '),/årsskiftet/);
  assert.equal(parsed.candidates[3].needsReview,true);
  assert.equal(parsed.candidates[6].date,'');
});

test('an explicit shift range is proposed only with review, ambiguity does not invent times',()=>{
  const sheet=week('Uge 51 2026');
  sheet[6].text='Signe 6.00–14.30';
  sheet[7].text='Malene 9.00-10.00 11:00-17:00';
  const [a,b,c]=parseSchedule(pdf(sheet)).candidates;
  assert.deepEqual([a.person,a.start,a.end,a.needsReview],['Signe','06:00','14:30',true]);
  assert.deepEqual([b.kind,b.start,b.end,b.people],['unknown','','',[]]);
  assert.deepEqual([c.start,c.end,c.route],['','','']);
});

test('OCR boxes preserve position, order and confidence without promoting automatic matches',()=>{
  const tsv=['5\t1\t1\t1\t1\t2\t200\t60\t65\t24\t94.5\t120,00','5\t1\t1\t1\t1\t1\t50\t61\t80\t21\t80\tTillæg','1\t1\t0\t0\t0\t0\t0\t0\t1400\t1100\t-1\t'].join('\n');
  const items=ocrBoxes(tsv,2);
  assert.equal(items.length,2);
  assert.deepEqual([items[0].x,items[0].y,items[0].width,items[0].confidence,items[0].needsReview],[100,30,32.5,94.5,true]);
  assert.equal(pdfText({pages:[{items},{items:[item('Pension',1,1)]}]}),'Tillæg 120,00\n\nPension');
  assert.throws(()=>ocrBoxes(tsv,0));
});

test('even a known name read by OCR requires explicit review and approval before any plan is saved',()=>{
  const {state,draft}=setup();
  const sheet=week('Uge 53 2026').map(i=>({...i,origin:'ocr'}));
  const roster=[item('Hold A',0,10),item('Signe',0,30),item('Malene',0,50),item('Mona',0,70)];
  const opts={jobId:draft.jobId,target:{mode:'person',value:'Malene'}};
  const proposed=parseSchedule(pdf(sheet,roster)).candidates;
  const preview=prepareScheduleImport(state,proposed,opts);
  assert.equal(preview.counts.needsReview,1);
  assert.match(preview.items[0].warnings.join(' '),/OCR/);
  const selected=[preview.items[0].id];
  assert.throws(()=>applyScheduleImport(state,preview,selected));
  const added=applyScheduleImport(state,preview,selected,{acknowledgeWarnings:true});
  assert.equal(added.state.plans[0].date,'2027-01-02');
  assert.equal(added.state.entries.length,0);
  assert.equal(prepareScheduleImport(added.state,proposed,opts).counts.duplicate,1);
});

test('bundled Danish model and WebAssembly engine are present and usable offline',async()=>{
  const file=path=>readFile(new URL('./assets/ocr/'+path,import.meta.url));
  assert.equal(createHash('sha256').update(await file('dan.traineddata')).digest('hex'),'acb1fd074487a31d1294fcdfd7d7c673467ffd8aeacb2ccd61ebcbf04eb4e2fa');
  assert.equal(WebAssembly.validate(await file('tesseract-core-lstm.wasm')),true);
});

test('another device editing a conflicting plan invalidates stale replacement approval',()=>{
  const {state,draft}=setup();
  const opts={jobId:draft.jobId,target:{mode:'person',value:'Mona'}};
  const proposed=parseSchedule(pdf(week('Uge 51 2026'))).candidates;
  const base=prepareScheduleImport(state,proposed,opts);
  const current=applyScheduleImport(state,base,[base.items[0].id],{acknowledgeWarnings:true}).state;
  const next=prepareScheduleImport(current,proposed.map(c=>({...c,start:'06:00',end:'09:00'})),opts);
  current.plans[0].notes='Rettet på anden enhed';
  assert.throws(()=>applyScheduleImport(current,next,[next.items[0].id],{replaceImported:true,acknowledgeWarnings:true}),/ændret/);
  assert.equal(current.plans[0].notes,'Rettet på anden enhed');
});

test('special periods include weekends, separate ordinary and weekly rest, never count as completed work',()=>{
  const {state,draft}=setup();
  draft.days[0].scheme='3';
  draft.days[1].kind='weeklyOff';
  draft.days[2].kind='off';
  draft.days[3].kind='skip';
  draft.days[4].scheme='5';
  const result=addPeriod(state,draft);
  assert.equal(result.added,4);
  assert.deepEqual(result.plans.map(p=>[p.date,p.restDay,p.scheme,p.breakMinutes]),[
    ['2026-12-19',false,'3',30],['2026-12-20',true,'4',0],['2026-12-21',false,'4',0],['2026-12-23',false,'5',30]
  ]);
  assert.equal(state.plans.length,0);
  const next={...state,plans:result.plans};
  assert.equal(validateState(next).ok,true);
  assert.deepEqual(calculateAll(next),[]);
  assert.throws(()=>addPeriod(next,draft),/overlapper/);
});

test('special period can span three ISO weeks and the calendar year',()=>{
  const {state,draft}=setup('2026-12-19','2027-01-05');
  const result=addPeriod(state,draft);
  assert.equal(result.added,18);
  assert.equal(result.plans[13].date,'2027-01-01');
  assert.equal(result.plans.at(-1).date,'2027-01-05');
});

test('night shift overlaps, invalid breaks, invalid leap dates and overlong periods block the whole batch',()=>{
  const {state,draft}=setup();
  draft.days[0].start='23:00';
  draft.days[0].end='07:00';
  assert.match(reviewPeriod(state,draft)[1].error,/overlapper/);
  assert.throws(()=>addPeriod(state,draft));
  assert.equal(state.plans.length,0);
  draft.days[1].start='07:00';
  assert.equal(addPeriod(state,draft).added,5);
  draft.days[1].breakMinutes=525;
  assert.throws(()=>addPeriod(state,draft),/pause/);
  assert.throws(()=>periodDays({from:'2026-02-29',to:'2026-03-01'}));
  assert.throws(()=>periodDays({from:'2026-01-01',to:'2026-09-01'}));
});

test('normal work date blocks retroactive rest day even when actual shift started on Sunday',()=>{
  const {state,draft}=setup('2026-12-21','2026-12-21');
  state.jobs[0].overtimeRule='atlFixed';
  state.entries=[{id:'sample',jobId:draft.jobId,type:'work',date:'2026-12-20',start:'23:00',end:'23:55',normalDate:'2026-12-21',normalStart:'06:00',normalEnd:'15:15',overtimeBasis:'fixedSchedule'}];
  draft.days[0].kind='weeklyOff';
  assert.throws(()=>addPeriod(state,draft),/registreret/);
  assert.equal(state.plans.length,0);
});

test('spelling variants must be reviewed before making an identity match',()=>{
  assert.equal(matchSchedulePerson({person:'Signe',people:['Signe']},'Sigge').needsReview,true);
  assert.equal(matchSchedulePerson({person:'Søren',people:['Søren']},'Soren').needsReview,true);
  assert.equal(matchSchedulePerson({person:'Søren',people:['Søren']},'SØREN').needsReview,false);
});

import { readSlip } from './payroll-review.js';
import { extractPdf } from './pdf-reader.js';
function textSlip() {
  // Synthetic PDF with amounts earlier than labels in the content stream.
  const content = [
    'BT /F1 14 Tf 250 250 Td (12.345,67) Tj ET',
    'BT /F1 14 Tf 20 250 Td (Bruttol\\370n) Tj ET',
    'BT /F1 14 Tf 20 215 Td (Normaltimer) Tj 230 0 Td (74,50) Tj ET',
    'BT /F1 14 Tf 20 185 Td (Til udbetaling) Tj 230 0 Td (8.901,23) Tj ET',
    'BT /F1 14 Tf 20 155 Td (KODE 908) Tj 230 0 Td (432,10) Tj ET'
  ].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 360 300] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    '<< /Length '+content.length+' >>\nstream\n'+content+'\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
  ];
  let pdf = '%PDF-1.7\n';
  const offsets = [];
  objects.forEach((value,i)=> { offsets.push(pdf.length); pdf += (i+1)+' 0 obj\n'+value+'\nendobj\n'; });
  const start = pdf.length;
  pdf += 'xref\n0 6\n0000000000 65535 f \n'+ offsets.map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('') +
    'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n';
  return new File([pdf],'synthetic-slip.pdf',{type:'application/pdf'});
}

test('PDF text-layer payslip is sorted by coordinates and only exact line labels are proposed',async()=>{
  const parsed = await extractPdf(textSlip(), {ocr:'auto'});
  assert.equal(Boolean(parsed.pages[0].ocr),false);
  assert.deepEqual(readSlip(pdfText(parsed)),{
    fields: {grossPay:12345.67,baseHours:74.5,netPay:8901.23},
    unknown:['KODE 908 432,10']
  });
});

import { parseCollections } from './schedule-periods.js';
import { planForecast } from './payroll-review.js';

const proposal = () => ({
  format: 'collection-proposals-v1', title: 'Fiktiv tømmeplan', note: 'Kun kalenderforslag',
  rows: [
    { originalCollectionDate: '2028-03-06', date: '2028-03-04', weekday: 6 },
    { originalCollectionDate: '2028-03-07', date: '2027-03-05', weekday: 7, suggestedDate: '2028-03-05' }
  ]
});
test('collection proposals are excluded until selected and never create personal work or payment',()=>{
  const {state,draft}=setup();
  const input=parseCollections(proposal());
  const config={...draft,collection:true,days:input.rows};
  assert.ok(input.rows.every(r=>r.kind==='skip'));
  assert.throws(()=>addPeriod(state,config),/mindst/);
  input.rows[0].kind='notice';
  const {plans}=addPeriod(state,config);
  assert.equal(plans.length,1);
  assert.deepEqual(plans[0],{id:plans[0].id,jobId:draft.jobId,title:draft.title,kind:'unassigned',date:'2028-03-04',originalCollectionDate:'2028-03-06'});
  const roundTrip=validateState(JSON.parse(JSON.stringify({...state,plans})));
  assert.equal(roundTrip.ok,true);
  assert.deepEqual(roundTrip.state.plans,plans);
  assert.deepEqual(calculateAll(roundTrip.state),[]);
  assert.deepEqual(planForecast(roundTrip.state,state.jobs[0],'2028-03-01','2028-03-10'),[]);
  assert.throws(()=>addPeriod(roundTrip.state,config),/allerede/);
});
test('a contradictory weekday and year require a manually corrected and individually confirmed date',()=>{
  const {state,draft}=setup();
  const days=parseCollections(proposal()).rows;
  const config={...draft,collection:true,days};
  assert.equal(days[1].date,'');
  assert.match(days[1].issue,/ugedag/);
  assert.match(days[1].issue,/årstallet/);
  days[1].kind='notice';
  assert.throws(()=>addPeriod(state,config),/Afklar/);
  days[1].date='2028-03-04';
  assert.throws(()=>addPeriod(state,config),/ugedag/);
  days[1].date='2028-03-05';
  assert.throws(()=>addPeriod(state,config),/Bekræft/);
  days[1].confirmed=true;
  const result=addPeriod(state,config);
  assert.equal(result.plans[0].date,'2028-03-05');
  assert.equal(result.plans[0].originalCollectionDate,'2028-03-07');
});
test('collection file cannot carry employee data, vehicles or hours',()=>{
  for (const extra of [{person:'ABC'},{start:'06:00'},{vehicle:'TEST'},{weekday:0},{originalCollectionDate:'2028-02-31'}]) {
    const data=proposal();
    Object.assign(data.rows[0],extra);
    assert.throws(()=>parseCollections(data),/Ugyldigt/);
  }
  const {state,draft}=setup();
  const rows=parseCollections(proposal()).rows;
  rows[0].kind='work';
  assert.throws(()=>addPeriod(state,{...draft,collection:true,days:rows}),/plantype/);
});
test('a collection notice cannot prevent a separately confirmed, later imported work plan',()=>{
  const {state,draft}=setup();
  const days=parseCollections(proposal()).rows;
  days[0].kind='notice';
  state.plans=addPeriod(state,{...draft,collection:true,days}).plans;
  const candidate=parseSchedule(pdf(week('Uge 9 2028'))).candidates[1];
  assert.equal(candidate.date,'2028-03-04');
  const opts={jobId:draft.jobId,target:{mode:'person',value:'Malene'}};
  const preview=prepareScheduleImport(state,[candidate],opts);
  assert.equal(preview.counts.new,1);
  const added=applyScheduleImport(state,preview,[candidate.id],{acknowledgeWarnings:true});
  assert.equal(added.state.plans.length,2);
  assert.equal(added.state.plans[0].kind,'unassigned');
  assert.equal(added.state.entries.length,0);
});
