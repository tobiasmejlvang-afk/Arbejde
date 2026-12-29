import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultJob,emptyState,calculateAll} from './domain.js';
import {renderPeriodSummary} from './panels.js';
import {needsPayrollReview,reviewIssues} from './review-issues.js';
import {filterReview,initialFilters} from './review-view.js';
import {createReviewStore} from './review-store.js';
import {simulate,reconcileSlip,overlappingSlips,reconcileHistory} from './payroll-review.js';

const job=defaultJob({id:'j',name:'Fiktiv',scheme:'5',hourlyRate:100,overtimeRate:150,overtimeRate2:200,overtimeRule:'manual'});
function fixture(changes={}) {
  const entry={id:'a',jobId:'j',type:'work',date:'2026-11-09',start:'06:00',end:'16:00',scheme:'5',crew:'Alene',
    breakMinutes:0,empties:0,waste:[],extras:[],overtimeBasis:'actualStart',...changes};
  const state={...emptyState(),jobs:[job],entries:[entry]};
  const rows=calculateAll(state);
  return {state,rows};
}
const slip={id:'s',jobId:'j',periodStart:'2026-11-09',periodEnd:'2026-11-22',payday:'2026-11-26',grossPay:400,netPay:300,baseHours:4};
test('Unallocated 156 minutes stay provisional even when the payslip gross matches',()=>{
  const {state,rows}=fixture();
  assert.equal(rows[0].grossPay,1130);
  assert.equal(needsPayrollReview(rows[0]),true);
  assert.ok(reviewIssues(state,rows).some(i=>i.issueCode==='OVERTIME_ALLOCATION_UNCONFIRMED'&&i.minutes===156));
  const result=reconcileSlip(rows,{...slip,grossPay:1130},job);
  assert.equal(result.delta,0);
  assert.equal(result.incomplete,true);
});
test('Manual zero is confirmed while a clamped manual allocation is provisional',()=>{
  const zero=fixture({overtimeMode:'manual',overtimeTier2Minutes:0});
  assert.equal(reconcileSlip(zero.rows,slip,job).incomplete,false);
  const bad=fixture({overtimeMode:'manual',overtimeTier2Minutes:250});
  assert.ok(needsPayrollReview(bad.rows[0]));
  assert.ok(needsPayrollReview(structuredClone(bad.rows[0])));
  assert.equal(reconcileSlip(bad.rows,slip,job).incomplete,true);
});
test('Overlapping wage statements are listed without summed hours, difference or net',()=>{
  const {state,rows}=fixture({end:'10:00'});
  const payslips=[slip,{...slip,id:'t',payday:'2026-11-27'}];
  const ctx={state:{...state,payslips},jobFilter:'j',range:{start:slip.periodStart,end:slip.periodEnd},
    periodMode:'pay',rows,escape:v=>String(v)};
  const html=renderPeriodSummary(ctx);
  assert.match(html,/Overlappende lønsedler/);
  assert.equal((html.match(/data-panel-action="edit-payslip"/g)||[]).length,2);
  assert.doesNotMatch(html,/data-pay-hours|Forskel · app minus|600,00/);
  assert.ok(reconcileHistory(rows,payslips,job).every(item=>item.manual&&item.delta===null));
});
test('Nested and single-day overlaps are checked per job',()=>{
  const b={...slip,periodStart:'2026-11-13',periodEnd:'2026-11-14'};
  const c={...slip,periodStart:slip.periodEnd,periodEnd:'2026-11-25'};
  const other={...slip,jobId:'other'};
  const adjacent={...slip,periodStart:'2026-11-26',periodEnd:'2026-11-27'};
  assert.deepEqual(overlappingSlips([c,other,adjacent,b,slip]),new Set([slip,b,c]));
});
test('Simulator counts Tue–Thu instead of Easter Monday as three prior normal days',()=>{
  const terms={...job,scheme:'3',overtimeRule:'atlFixed',restDayOvertimeRule:'first3'};
  const args={from:'2026-04-10',previous:3,shift:{start:'06:00',end:'12:00'}};
  const {rows:[row]}=simulate(terms,args);
  assert.equal(row.dayIndex,4);
  assert.equal(row.grossPay,1050); // 3 × 150 + 3 × 200
  assert.throws(()=>simulate(terms,{...args,previous:4}),/færre tidligere arbejdsdage/);
  assert.equal(simulate(terms,{...args,previous:2}).rows[0].grossPay,1233);
});
function journal(){
  const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  const {state,rows}=fixture();
  const issues=reviewIssues(state,rows);
  const store=createReviewStore({storage,workspaceKey:'fiction',getIssues:()=>issues});
  const first=store.scan(issues).issues[0];
  const result=store.act('approve',first);
  assert.equal(result.ok,true,result.error);
  return {store,result,issues};
}
const select=(history,type)=>filterReview(history,{...initialFilters(),status:'',type},
  new Map([['a',{entry:{type:'sick'}}]]),new Map([['j',job]]),true);
test('Historical events retain their original registration type after a type change or deletion',()=>{
  const {result,store}=journal();
  assert.equal(result.history[0].type,'work');
  assert.equal(select(result.history,'work').length,1);
  assert.equal(select(result.history,'sick').length,0);
  assert.equal(store.exportBackup().events[0].type,'work');
});
test('Old journal without a type remains readable and is never attributed to a later day type',()=>{
  const {store}=journal();
  const old=structuredClone(store.exportBackup());
  delete old.events[0].type;
  const data=new Map();
  const fresh=createReviewStore({workspaceKey:'fiction',storage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)},getIssues:()=>[]});
  const loaded=fresh.restoreBackup(old);
  assert.ok(loaded.ok,loaded.error);
  assert.equal(select(loaded.history,'sick').length,0);
  assert.ok(loaded.history.some(e=>e.action==='approve'));
  const forged=structuredClone(old);
  forged.events[0].type='invalid';
  assert.equal(fresh.restoreBackup(forged).ok,false);
});
