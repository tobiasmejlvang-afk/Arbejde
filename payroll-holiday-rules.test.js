import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateAll, defaultJob, emptyState, validateState} from './domain.js';
import {reconcileSlip} from './payroll-review.js';

const free = {id:'off', jobId:'job', type:'off', date:'2026-12-25'};
const work = {id:'work', jobId:'job', type:'work', scheme:'5', date:'2026-12-20', start:'06:00', end:'10:00',
  overtimeBasis:'actualStart', breakMinutes:0, empties:8, crew:'Alene', extras:[], waste:[]};
function rule(when, type, value, options={}) {
  return {id:when+type, name:when+type, scope:'personal', source:'Test', status:'user',
    from:'2026-01-01', approved:true, approvedOn:'2026-01-01', when, type, value,
    combine:type==='piece'?'stack':'highest', basis:'base', priority:10,
    ...(when==='free'?{freeHours:7.5}:{}), ...options};
}
function calculate(entry, rules, options={}) {
  const state = emptyState();
  state.jobs = [defaultJob({id:'job', scheme:'5', hourlyRate:100, overtimeRule:'atlFixed',
    overtimeRateType:'supplement', overtimeRate:25, overtimeRate2:50, payroll:{rules}, ...options})];
  state.settings.defaultJobId = 'job';
  state.entries = [entry];
  assert.deepEqual(validateState(state).errors, []);
  return calculateAll(state)[0];
}

test('Højeste sammenligner de fulde timesatser på en arbejdsfri juledag', () => {
  for (const [type, value] of [['total',100], ['factor',1]]) {
    assert.equal(calculate(free,[rule('free',type,value)]).grossPay, 750);
    const r = calculate(free, [rule('free',type,value), rule('free','hour',60)]);
    assert.deepEqual([r.grossPay,r.extraPay,r.actualHours,r.rateMissing], [750,750,0,false]);
    assert.equal(r.detail.length, 1);
  }
  const fixed = calculate(free,[rule('free','total',80)],{hourlyRate:0});
  assert.deepEqual([fixed.grossPay,fixed.missingRates], [600,[]]);
});

test('Højeste kræver både en kendt overtidssats og kendte konkurrerende tillæg', () => {
  const r = calculate(work, [rule('sunday','hour',10)], {overtimeRate2:0});
  assert.deepEqual(r.missingRates, ['overtimeRate2']);
  const slip = {jobId:'job', periodStart:work.date, periodEnd:work.date, grossPay:r.grossPay};
  assert.equal(reconcileSlip([r],slip,r.job).incomplete, true);
  const missingTier = calculate(work, [rule('sunday','tier1',0)], {overtimeRate:0});
  assert.deepEqual(missingTier.missingRates, ['overtimeRate']);
  const missingBase = calculate(free, [rule('free','factor',1)], {hourlyRate:0});
  assert.deepEqual(missingBase.missingRates, ['hourlyRate']);
});

test('Erstat udelader ukendte satser, der ikke skal bruges ved beregningen', () => {
  const rules = [rule('sunday','tier1',0), rule('sunday','hour',70,{combine:'replace'})];
  const r = calculate(work, rules, {overtimeRate:0, overtimeRate2:0});
  assert.deepEqual([r.grossPay,r.missingRates], [680,[]]);
  const paid = rule('sunday','percent',50,{basis:'paid',combine:'replace'});
  assert.deepEqual(calculate(work,[paid],{overtimeRate2:0}).missingRates, ['overtimeRate2']);
});

test('Et styktillæg betales én gang for alle tømninger på dækkede kalenderdatoer', () => {
  const piece = rule('holiday','piece',5);
  const shift = {...work, date:'2026-12-25', start:'22:00', end:'02:00'};
  for (const e of [shift, {...shift,end:'00:00'}, {...shift,date:'2026-12-24',breakStart:'22:00',breakMinutes:120}]) {
    const r = calculate(e, [piece]);
    assert.deepEqual([r.extraPay,r.detail.length,r.detail[0]?.date], [40,1,'2026-12-25']);
    assert.doesNotMatch(r.overtimeWarnings.join(' '), /styktillæg/i);
  }
});

test('Delvis dækning af en nattevagt kræver afstemning af tømninger, også ved satsskift', () => {
  const shift = {...work, date:'2026-12-24', start:'22:00', end:'02:00'};
  for (const piece of [rule('holiday','piece',5), rule('all','piece',5,{to:'2026-12-24'}),
    rule('all','piece',5,{from:'2026-12-25'})]) {
    const r = calculate(shift, [piece]);
    assert.equal(r.extraPay, 0);
    assert.match(r.overtimeWarnings.join(' '), /styktillæg/i);
  }
});

test('Søndagsbeløb afrundes pr. lønart ligesom bruttolønnen',()=>{
  const r=calculate({...work,start:'05:00',end:'13:08'},[rule('sunday','hour',10,{combine:'stack'})],{hourlyRate:180.65,overtimeRate2:109.4});
  assert.equal(r.sundayHolidayPay,r.grossPay);
  assert.equal(r.sundayHolidaySupplementPay,Math.round((r.extraPay+r.overtimeTier2SupplementPay)*100)/100);
});
test('Procenttillæg på grundløn kræver grundløn, også ved en fuld overtidssats',()=>{
  const r=calculate(work,[rule('sunday','percent',10,{combine:'stack'})],{hourlyRate:0,overtimeRateType:'total',overtimeRate2:150});
  assert.deepEqual(r.missingRates,['hourlyRate']);
});
