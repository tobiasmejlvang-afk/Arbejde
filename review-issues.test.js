import test from 'node:test';
import assert from 'node:assert/strict';
import {addDays, calculateAll, defaultJob, emptyState, summarize, validateEntry, validateState} from './domain.js';
import {reviewIssues} from './review-issues.js';

function fixture(entries,overrides = {}) {
  const state = emptyState();
  const job = defaultJob({id:'j',name:'Testjob',scheme:'4',hourlyRate:180,
    overtimeRule:'atlFixed',overtimeRateType:'supplement',overtimeRate:40,overtimeRate2:100,
    restDayOvertimeRule:'review',choicePercent:16.75,holidayPercent:12.5,pensionEmployee:2,pensionEmployer:11,...overrides});
  state.jobs = [job];
  state.settings.defaultJobId = 'j';
  state.entries = entries;
  return state;
}
const make = (date,opts = {}) => ({id:'test-' + date,date,jobId:'j',type:'work',scheme:'4',start:'05:30',end:'11:45',
  vehicle:'70',route:'68',breakMinutes:0,crew:'Alene',empties:0,waste:[],extras:[],overtimeBasis:'actualStart',
  overtimeMode:'auto',restMode:'auto',...opts});
const ninth = (opts = {}) => make('2026-11-09',{scheme:'5',start:'04:12',end:'14:42',vehicle:'52',route:'52',restDay:true,restMode:'rest',...opts});
const eighteenth = (opts = {}) => make('2026-11-18',{extras:[{id:'ext',kind:'task',task:'Ekstratur',minutes:75,paidOvertime:true}],...opts});
const nineteenth = (opts = {}) => make('2026-11-19',{end:'14:40',route:'73',...opts});
function historical(entry) {
  const row = {...entry,normalStart:'',normalEnd:''};
  delete row.overtimeBasis;
  return row;
}
const terms = {id:'rule',name:'Test',source:'Fiktiv',scope:'local',approved:true,status:'user',from:'2026-01-01',approvedOn:'2026-01-01'};
const inspect = state => reviewIssues(state,calculateAll(state));
const codes = state => inspect(state).map(i => i.issueCode);
const stored = state => {
  const restored = validateState(JSON.parse(JSON.stringify(state)));
  assert.equal(restored.ok,true,restored.errors.join('\n'));
  return restored.state;
};

test('9. november · 630 minutter, 180 + 450 foreløbigt, kun ét spørgsmål om fridagens sats', () => {
  const s = stored(fixture([ninth()]));
  const [row] = calculateAll(s);
  assert.deepEqual([row.actualHours*60,row.baseHours,row.guaranteeHours,row.overtimeTier1Hours*60,row.overtimeTier2Hours*60,row.grossPay],
    [630,0,0,180,450,2760]);
  const issues = inspect(s);
  assert.equal(issues.length,1);
  const [i] = issues;
  assert.deepEqual([i.issueCode,i.title,i.minutes,i.canApprove,i.provisional],['REST_DAY_RATE_UNDEFINED','Sats på fridag',630,true,true]);
  assert.deepEqual([row.entry.vehicle,row.entry.route],['52','52']);
});

for (const [rule,tier1,tier2,gross] of [['first3',180,450,2760],['tier2',0,630,2940]]) {
  test('9. november · afklaret fridag med ' + rule + ' også for ældre vagt', () => {
    for (const entry of [ninth(),historical(ninth())]) {
      const s = stored(fixture([entry],{restDayOvertimeRule:rule}));
      const [row] = calculateAll(s);
      assert.deepEqual([row.overtimeTier1Hours*60,row.overtimeTier2Hours*60,row.grossPay],[tier1,tier2,gross]);
      assert.deepEqual(inspect(s),[]);
    }
  });
}

test('9. november · gemt nul afklarer fridagsvalget, skjult nul i automatisk tilstand gør ikke', () => {
  for (const entry of [ninth({overtimeMode:'manual',overtimeTier2Minutes:0}),ninth({overtimeTier2Minutes:0})]) {
    if (entry.overtimeMode === 'auto') delete entry.overtimeMode;
    const s = stored(fixture([entry]));
    // Review has no agreed automatic rate. The saved zero resolves this
    // question even if the legacy engine describes a provisional difference.
    assert.deepEqual(codes(s),[]);
    const [row] = calculateAll(s);
    assert.deepEqual([row.overtimeTier1Hours*60,row.overtimeTier2Hours,row.grossPay],[630,0,2310]);
    assert.equal(s.entries[0].overtimeTier2Minutes,0);
    assert.equal(s.entries[0].overtimeMode,entry.overtimeMode);
  }
  assert.deepEqual(codes(fixture([ninth({overtimeTier2Minutes:0})])),['REST_DAY_RATE_UNDEFINED']);
});

test('9. november · manuel forskel fra aftalt sats 2 er et særskilt valg, grænsen er inklusiv', () => {
  for (const n of [0,1,629,630]) {
    const s = stored(fixture([ninth({overtimeMode:'manual',overtimeTier2Minutes:n})],{restDayOvertimeRule:'tier2'}));
    const issues = inspect(s);
    assert.deepEqual(issues.map(i => [i.issueCode,i.minutes]),n === 630 ? [] : [['MANUAL_OVERTIME_DIFFERENCE',630-n]]);
  }
});

test('9. november · manglende, negative, for store og ugyldige manuelle værdier kan ikke godkendes', () => {
  for (const n of [undefined,null,'',false,-1,1.5,631,1440]) {
    const e = ninth({overtimeMode:'manual'});
    if (n !== undefined) e.overtimeTier2Minutes = n;
    const s = fixture([e]);
    const [i] = inspect(s);
    assert.deepEqual([i.issueCode,i.severity,i.canApprove],['INVALID_MANUAL_OVERTIME','critical',false]);
    if (n !== 631) assert.ok(validateEntry(e,s).length);
    else assert.equal(calculateAll(s)[0].overtimeTier2Clamped,true);
  }
});

test('18. november · 375 faktiske minutter indeholder allerede de 75 betalte ekstraminutter', () => {
  const s = stored(fixture([eighteenth()]));
  const [r] = calculateAll(s);
  assert.deepEqual([r.entry.vehicle,r.entry.route],['70','68']);
  // 300 normale + 255 garanti til 180 kr/t og 75 overarbejde til 220 kr/t.
  assert.deepEqual([r.actualHours*60,r.guaranteeHours*60,r.baseHours*60,r.overtimeHours*60,r.paidHours*60,r.grossPay],[375,255,555,75,630,1940]);
  assert.deepEqual(r.overtimeWarnings,['Satsen for en del af overarbejdet skal bekræftes. Disse minutter er beregnet på sats 1.']);
  const issues = inspect(s);
  assert.equal(issues.length,1);
  const [i] = issues;
  assert.deepEqual([i.issueCode,i.minutes,i.title,i.action,i.field,i.canApprove],
    ['OVERTIME_ALLOCATION_UNCONFIRMED',75,'Fordeling af overarbejde','Ret fordeling','overtimeTier2Minutes',true]);
  assert.equal(i.question,'Hvordan skal de 75 minutter fordeles på sats 1 og sats 2?');
  s.entries[0].extras[0].paidOvertime = false;
  assert.deepEqual(inspect(s),[]);
  assert.equal(calculateAll(s)[0].grossPay,1665);
});

test('18. november · begge advarsler overlever genindlæsning og kan løses hver for sig', () => {
  const s = stored(fixture([historical(eighteenth())]));
  assert.deepEqual(codes(s),['MISSING_NORMAL_SCHEDULE','OVERTIME_ALLOCATION_UNCONFIRMED']);
  const [schedule,allocation] = inspect(s);
  assert.equal(schedule.canApprove,false);
  assert.notEqual(schedule.issueKey,allocation.issueKey);
  assert.equal(allocation.minutes,75);
  Object.assign(s.entries[0],{overtimeBasis:'fixedSchedule',normalDate:'2026-11-18',normalStart:'05:30',normalEnd:'14:45'});
  const fixed = stored(s);
  const [remaining] = inspect(fixed);
  assert.equal(remaining.issueKey,allocation.issueKey);
  assert.notEqual(remaining.fingerprint,allocation.fingerprint);
  assert.deepEqual(codes(fixed),['OVERTIME_ALLOCATION_UNCONFIRMED']);
  Object.assign(fixed.entries[0],{overtimeMode:'manual',overtimeTier2Minutes:0});
  assert.deepEqual(inspect(stored(fixed)),[]);
  assert.equal(calculateAll(fixed)[0].grossPay,1940);
});

test('18. november · registrering uden nogen normfelter bevarer selvstændig ekstrakontrol', () => {
  const e = eighteenth();
  delete e.overtimeBasis;
  const s = stored(fixture([e]));
  assert.deepEqual(codes(s),['MISSING_NORMAL_SCHEDULE','OVERTIME_ALLOCATION_UNCONFIRMED']);
  assert.equal(inspect(s)[1].minutes,75);
});

test('19. november · 550 minutter med 5 minutters garanti og to forskellige gyldige grundlag', () => {
  for (const e of [nineteenth(),nineteenth({overtimeBasis:'fixedSchedule',normalStart:'05:30',normalEnd:'14:45',normalDate:'2026-11-19'})]) {
    const s = stored(fixture([e]));
    const [r] = calculateAll(s);
    assert.deepEqual([r.entry.vehicle,r.entry.route,r.actualHours*60,r.guaranteeHours*60,r.grossPay],['70','73',550,5,1665]);
    assert.deepEqual(inspect(s),[]);
  }
  const s = fixture([nineteenth({overtimeBasis:'fixedSchedule'})]);
  assert.ok(validateEntry(s.entries[0],s).length);
  assert.deepEqual(codes(s),['MISSING_NORMAL_SCHEDULE']);
  assert.equal(inspect(s)[0].canApprove,false);
  s.entries[0].overtimeBasis = 'actualStart';
  assert.deepEqual(inspect(stored(s)),[]);
});

test('kontrol ændrer aldrig løn, originalfelter eller ukendte data, heller ikke ved gentagelse', () => {
  const entries = [ninth(),eighteenth(),nineteenth({custom:{missing:null,other:'',flag:false,zero:0}})];
  const s = fixture(entries), rows = calculateAll(s);
  const old = structuredClone({state:s,rows,totals:summarize(rows)});
  const issues = reviewIssues(s,rows);
  assert.deepEqual(reviewIssues(s,rows),issues);
  assert.deepEqual(reviewIssues(s,structuredClone(rows)),issues);
  assert.deepEqual(reviewIssues(s,[]),issues);
  assert.deepEqual({state:s,rows,totals:summarize(rows)},old);
  assert.deepEqual(calculateAll(s),old.rows);
  assert.equal(Object.keys(rows[0]).includes('findings'),false);
  assert.equal(summarize(rows).grossPay,6365);
});

test('en ny tekst, telefon, foto, indstilling eller bemærkning genåbner ikke et problem', () => {
  const s = fixture([eighteenth()]), rows = calculateAll(s);
  const before = reviewIssues(s,rows);
  rows[0].overtimeWarnings[0] = 'En helt ny formulering';
  assert.deepEqual(reviewIssues(s,rows),before);
  Object.assign(s.entries[0],{notes:'Husk samtale',photos:[{id:'billede'}],colleague:'Test',vehicle:'77'});
  Object.assign(s.settings,{theme:'light',phone:'00000000',version:999});
  s.jobs[0].name='Nyt navn';
  s.entries[0].extras[0].task='Anden beskrivelse';
  assert.deepEqual(inspect(s),before);
  assert.doesNotMatch(JSON.stringify(before),/Husk samtale|Anden beskrivelse|billede|Nyt navn/);
});

test('beregningsgrundlag ændrer fingeraftryk ved satsændring, plan, timer og afhængig delvagt', () => {
  const s = fixture([eighteenth()]);
  const [first] = inspect(s);
  for (const edit of [
    x=>x.jobs[0].hourlyRate += 1,
    x=>x.jobs[0].overtimeRate2 += 1,
    x=>x.jobs[0].pensionEmployer += 1,
    x=>x.entries[0].extras[0].minutes++,
    x=>x.entries.push(make('2026-11-18',{id:'anden',start:'13:00',end:'13:15'}))
  ]) {
    const copy = structuredClone(s);
    edit(copy);
    const [other] = inspect(copy);
    assert.equal(other.issueKey,first.issueKey);
    assert.notEqual(other.fingerprint,first.fingerprint);
  }
  s.plans.push({id:'fri',jobId:'j',date:'2026-11-18',kind:'off',restDay:true});
  assert.deepEqual(codes(s),['REST_DAY_RATE_UNDEFINED']);
  s.plans = [];
  s.jobs[0].payroll = {events:[{...terms,from:'2027-03-01',changes:[{field:'hourlyRate',op:'add',value:4.5}]}]};
  assert.deepEqual(inspect(s),[first]);
});

test('eksempeltilstand · 5 advarsler på 4 arbejdsdage, 12 tidligere kan godkendes', () => {
  const previous = Array.from({length:12},(_,i) => {
    const date=addDays('2026-10-28',-7*i);
    return eighteenth({date,id:date});
  });
  const s = fixture([eighteenth(),ninth(),historical(eighteenth({id:'fire',date:'2026-11-04'})),historical(make('2026-11-02')),nineteenth(),...previous]);
  const issues = inspect(stored(s));
  assert.equal(issues.length,17);
  assert.equal(new Set(issues.map(i=>i.issueKey)).size,17);
  assert.equal(issues.filter(i=>i.date<'2026-11-01' && i.canApprove).length,12);
  assert.deepEqual(issues.filter(i=>i.date>='2026-11-01').map(i=>i.date.slice(-2)),['02','04','04','09','18']);
  assert.ok(issues.every(i=>i.severity==='warning'));
  assert.deepEqual(reviewIssues(fixture([])),[]);
});

test('forskellige manglende satser har hver sin nøgle og præcise minutter, også med akkordgaranti', () => {
  const s = fixture([eighteenth()],{hourlyRate:0,overtimeRate:0});
  const list = inspect(s);
  const missing = list.filter(i=>i.issueCode==='MISSING_WAGE_RATE');
  assert.deepEqual(missing.map(i=>[i.field,i.minutes]),[['hourlyRate',630],['overtimeRate',75]]);
  assert.equal(new Set(missing.map(i=>i.issueKey)).size,2);
  assert.ok(missing.every(i=>i.severity==='critical' && i.scope==='job'));
  assert.ok(list.every(i=>!i.canApprove));
  s.jobs[0].hourlyRate=180;
  assert.deepEqual(inspect(s).filter(i=>i.severity==='critical').map(i=>i.issueKey),[missing[1].issueKey]);
  s.jobs[0].overtimeRate=40;
  assert.equal(inspect(s)[0].canApprove,true);
});

test('midnat · tæller kun de berørte minutter på hver side af satsændringen', () => {
  const start = {...terms,from:'2027-03-01',changes:[{field:'hourlyRate',op:'set',value:180}]};
  const s = fixture([make('2027-02-28',{start:'23:00',end:'02:00',overtimeBasis:'fixedSchedule',
    normalDate:'2027-03-01',normalStart:'01:00',normalEnd:'10:15'})],{hourlyRate:0,payroll:{events:[start]}});
  const [i] = inspect(stored(s));
  assert.deepEqual([i.issueCode,i.date,i.normalDate,i.minutes],['MISSING_WAGE_RATE','2027-02-28','2027-03-01',60]);
});

test('søndag nat til mandag · de fem usikre timer tæller hverken søndag eller timen før normal start', () => {
  const s = fixture([make('2026-12-20',{start:'23:00',end:'12:00',overtimeBasis:'fixedSchedule',
    normalDate:'2026-12-21',normalStart:'06:00',normalEnd:'15:15'})]);
  const list = inspect(stored(s));
  assert.deepEqual(list.map(i=>[i.issueCode,i.minutes]),[['OVERTIME_ALLOCATION_UNCONFIRMED',300]]);
  const [r] = calculateAll(s);
  assert.deepEqual([r.actualHours,r.guaranteeHours,r.overtimeTier1Hours,r.overtimeTier2Hours],[13,3.25,6,1]);
});

test('én uafklaret fridag kan udløse to gamle tekster, men aldrig to identiske spørgsmål', () => {
  const s = fixture([ninth({overtimeBasis:'fixedSchedule',normalStart:'04:12',normalEnd:'14:42'})]);
  assert.equal(calculateAll(s)[0].overtimeWarnings.length,2);
  assert.deepEqual(codes(s),['REST_DAY_RATE_UNDEFINED']);
});

test('manuel jobprofil beder kun om uafklarede overarbejdsminutter og respekterer manuelt nul', () => {
  const s = fixture([eighteenth()],{overtimeRule:'manual'});
  const [i] = inspect(s);
  assert.deepEqual([i.issueCode,i.minutes],['OVERTIME_ALLOCATION_UNCONFIRMED',75]);
  Object.assign(s.entries[0],{overtimeMode:'manual',overtimeTier2Minutes:0});
  assert.deepEqual(inspect(s),[]);
});

test('pause, Timemap, sommertid og lave satser har selvstændige kontroller', () => {
  const pause = fixture([nineteenth({end:'18:00',breakMinutes:30})]);
  assert.deepEqual(inspect(pause).map(i=>[i.issueCode,i.minutes]),[['UNKNOWN_BREAK_TIME',30]]);
  pause.entries[0].breakStart='10:00';
  assert.deepEqual(inspect(pause),[]);
  const midnight = fixture([make('2026-12-24',{start:'23:00',end:'02:00',breakMinutes:20})]);
  assert.deepEqual(codes(midnight),['UNKNOWN_MIDNIGHT_BREAK']);
  const net = fixture([nineteenth({start:'05:59',end:'15:15',overtimeBasis:'fixedSchedule',
    normalStart:'06:00',normalEnd:'15:15',recordedWorkMinutes:555,workTimeSource:'timemap'})]);
  assert.deepEqual(inspect(net).map(i=>[i.issueCode,i.minutes]),[['TIMEMAP_NET_DIFFERS',1]]);
  const dst = fixture([make('2026-03-29',{start:'01:00',end:'04:00',dstMinutes:-60})]);
  assert.deepEqual(inspect(dst).map(i=>[i.issueCode,i.minutes]),[['CLOCK_CHANGE',60]]);
  const s = fixture([ninth()],{overtimeRateType:'total',overtimeRate:100,overtimeRate2:250,restDayOvertimeRule:'first3'});
  assert.deepEqual(inspect(s).map(i=>[i.issueCode,i.minutes]),[['LOW_TOTAL_RATE',180]]);
});

test('samme regeltekst på to styktillæg bevarer adskilte forekomster og afslører ingen kildetekst', () => {
  const rule = {...terms,id:'r001',name:'Fiktiv privat tekst',type:'piece',value:0.1,combine:'stack',priority:10,basis:'base',when:'holiday'};
  const s = fixture([make('2026-12-24',{start:'22:00',end:'02:00',empties:12})],{payroll:{rules:[rule,{...rule,id:'r002',value:0.2}]}});
  const first = inspect(s);
  assert.deepEqual(first.map(i=>i.issueCode),['PARTIAL_PIECE_RATE','PARTIAL_PIECE_RATE']);
  assert.notEqual(first[0].issueKey,first[1].issueKey);
  assert.doesNotMatch(JSON.stringify(first),/Fiktiv privat tekst/);
  rule.name='Ændret tekst';
  assert.deepEqual(inspect(s),first);
  rule.value=0.15;
  assert.notEqual(inspect(s)[0].fingerprint,first[0].fingerprint);
  s.entries[0].empties=13;
  assert.notEqual(inspect(s)[0].fingerprint,first[0].fingerprint);
});

test('søn- og helligdagskontrol følger egne betalinger, særskilt fra fravær og SH', () => {
  const s = fixture([make('2026-11-15')],{overtimeRule:'manual'});
  assert.deepEqual(codes(s),['MANUAL_HOLIDAY_RATE']);
  const sh = {...terms,changes:[{op:'set',field:'shIncluded',value:true},{op:'set',field:'shPercent',value:5}]};
  const withSH = fixture([nineteenth()],{payroll:{events:[sh]}});
  assert.deepEqual(codes(withSH),['SH_ALREADY_INCLUDED']);
  const free = {...terms,type:'day',value:700,combine:'stack',priority:10,basis:'base',when:'free'};
  const overlap = fixture([make('2026-12-24',{start:'22:00',end:'02:00'}),{jobId:'j',id:'absence',date:'2026-12-25',type:'off'}],
    {payroll:{rules:[free]}});
  assert.deepEqual(codes(overlap),['HOLIDAY_WORK_CONFLICT']);
});

test('ukendte felter og tomme værdier på historiske poster forbliver byte-for-byte uændret', () => {
  const s = fixture([historical(eighteenth()),nineteenth({customField:{blank:'',null:null,no:false,zero:0}})]);
  s.entries[0].normalStart=null;
  const raw=JSON.stringify(s);
  inspect(s);
  assert.equal(JSON.stringify(s),raw);
  assert.equal(Object.hasOwn(s.entries[0],'overtimeBasis'),false);
});

test('genindlæst arbejdsrum med lige så mange nye poster kan ikke arve forældede beregninger', () => {
  const original = fixture([nineteenth()]);
  const replacement = fixture([eighteenth()]);
  const report = reviewIssues(replacement,calculateAll(original));
  assert.deepEqual(report.map(i=>[i.issueCode,i.date]),[['OVERTIME_ALLOCATION_UNCONFIRMED','2026-11-18']]);
});
