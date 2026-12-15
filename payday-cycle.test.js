import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultJob,emptyState,payPeriod,paydaysBetween,validateState} from './domain.js';
import {classifyDay} from './calendar.js';
import {renderCalendar} from './panels.js';
import {migrateState} from './storage-migration.js';

const fortnight=overrides=>defaultJob({id:'job',name:'Testvagt',employer:'NVF · fiktivt job',
  periodType:'14days',periodAnchor:'2026-10-12',paydayOffset:4,...overrides});
const from='2026-12-24',start='2026-12-07';

test('Christmas 2026 changes one transfer but never the earning dates or the fortnight anchor',()=>{
  const job=fortnight(),copy=structuredClone(job);
  for(const date of ['2026-12-07','2026-12-14','2026-12-20']){
    const p=payPeriod(job,date);
    assert.deepEqual([p.start,p.end,p.payday,p.ordinaryPayday],[start,'2026-12-20','2026-12-23',from]);
  }
  assert.deepEqual(job,copy);
  const next=payPeriod(job,'2026-12-23');
  assert.deepEqual([next.start,next.end,next.payday],['2026-12-21','2027-01-03','2027-01-07']);
});

test('Week 53 changes the ISO parity of the regular transfers, including periods before the anchor',()=>{
  const job=fortnight({periodAnchor:'2027-01-04'});
  const dates=paydaysBetween(job,'2026-11-25','2027-02-10');
  assert.deepEqual(dates.map(p=>[p.payday,classifyDay(p.payday).week]),[
    ['2026-11-26',48],['2026-12-10',50],['2026-12-23',52],['2027-01-07',1],['2027-01-21',3],['2027-02-04',5]
  ]);
  assert.equal(payPeriod(job,'2027-01-01').start,'2026-12-21');
});

test('Only the matching employer and matching 14-day transfer use the Christmas adjustment',()=>{
  assert.equal(payPeriod(fortnight({name:'Lemvig Beton · Test',employer:''}),start).payday,'2026-12-23');
  assert.equal(payPeriod(fortnight({employer:'Andet firma'}),start).payday,from);
  assert.equal(payPeriod(fortnight({paydayOffset:5}),start).payday,'2026-12-25');
  assert.equal(payPeriod(fortnight({periodType:'month',payday:24}),start).payday,from);
  assert.equal(payPeriod(fortnight({periodAnchor:'2026-10-19'}),start).payday,'2026-12-17');
});

test('A job-specific date takes precedence, survives backup and leaves actual payslips untouched',()=>{
  const job=fortnight({payroll:{paydays:[{start,from,to:'2026-12-22'}]}});
  const data=emptyState();data.settings.defaultJobId=job.id;data.jobs=[job];
  data.payslips=[{id:'p',jobId:job.id,periodStart:start,periodEnd:'2026-12-20',grossPay:900,netPay:600,payday:from,notes:''}];
  const checked=migrateState(JSON.parse(JSON.stringify(data)));
  assert.deepEqual(checked.errors,[]);
  assert.equal(checked.state.payslips[0].payday,from);
  assert.equal(payPeriod(checked.state.jobs[0],start).payday,'2026-12-22');
  job.payroll.paydays[0].to=from;
  assert.equal(payPeriod(job,start).payday,from);
  job.payroll.paydays.push({start,from,to:'2026-12-23'});
  assert.equal(validateState(data).ok,false);
  job.payroll.paydays=[{start,from,to:'2026-02-30'}];
  assert.equal(validateState(data).ok,false);
});

test('Calendar shows a single payout on Wednesday and none on Christmas Eve',()=>{
  const state=emptyState(),job=fortnight();
  state.jobs=[job];state.settings.defaultJobId=job.id;
  const html=renderCalendar({state,job,calendarDate:'2026-12-01',rows:[],calcs:[],escape:String,icon:()=>''});
  const cells=html.split('class="calendar-day-number"').slice(1);
  const payouts=cells.filter(c=>c.includes('calendar-payday')).map(c=>c.match(/data-date="([^"]+)"/)[1]);
  assert.deepEqual(payouts,['2026-12-10','2026-12-23','2027-01-07']);
  assert.match(cells.find(c=>c.includes('data-date="2026-12-23"')),/Fremrykket på grund af jul/);
});

test('Explicit change in a neighbouring month can appear in the visible month without duplicates',()=>{
  const job=fortnight({periodType:'month',payday:1,payroll:{paydays:[{start:'2027-01-01',from:'2027-01-01',to:'2026-12-30'}]}});
  assert.deepEqual(paydaysBetween(job,'2026-12-01','2026-12-31').map(p=>p.payday),['2026-12-01','2026-12-30']);
  assert.deepEqual(paydaysBetween(job,'2027-01-01','2027-01-31'),[]);
});
