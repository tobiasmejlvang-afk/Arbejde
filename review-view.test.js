import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registrationGroups,initialFilters,filterReview,totals} from './review-view.js';
import {example} from './review-fixture.mjs';
import {reviewIssues} from './review-issues.js';
import {calculateAll} from './domain.js';

const s=example(),calcs=calculateAll(s);
const issues=reviewIssues(s,calcs).map(i=>({...i,status:i.date<'2026-11-01'?'approved':'open'}));
const jobs=new Map(s.jobs.map(j=>[j.id,j])),entries=new Map(calcs.map(r=>[r.entry.id,r]));
const select=(f={},source=issues,h=false)=>filterReview(source,{...initialFilters(),...f},entries,jobs,h);
test('reference totals, every issue is reachable, no duplicate keys',()=>{
 assert.deepEqual(totals(issues,17),{pending:4,critical:0,approved:12,deferred:0,warnings:5,errors:0,info:0,open:4,clean:1});
 assert.deepEqual(select().map(i=>i.date.slice(-2)),['18','09','04','04','02']);
 assert.equal(new Set(select({status:''}).map(i=>i.issueKey)).size,17);
 assert.equal(select({status:'approved'}).length,12);
 assert.equal(select({status:''},issues.map(i=>({...i,status:'open'}))).length,17);
});
test('zero, single, mixed, partial approval, defer and seen critical',()=>{
 assert.equal(totals([],2).clean,2);
 const a={entryId:'1',status:'open',severity:'warning'};
 const b={...a,status:'approved'},c={...a,status:'seen',severity:'critical'};
 assert.equal(totals([a],1).open,1);
 assert.equal(totals([b,a],1).approved,0);
 assert.equal(totals([b,b],1).approved,1);
 assert.equal(totals([b,{...a,status:'deferred'}],1).deferred,1);
 assert.deepEqual(totals([a,b,c,c],1),{pending:0,critical:1,approved:0,deferred:0,warnings:1,errors:2,info:0,open:1,clean:0});
 assert.equal(select({severity:'critical'},[a,b,c]).length,1);
});
test('filters, free text, ordering and combinations use real jobs, entries and periods',()=>{
 for(const [f,n] of [[{date:'2026-11-04'},2],[{week:'2026-W47'},1],[{week:'2026-W45'},3],[{month:'2026-10',status:'approved'},4],[{year:'2027'},0],[{year:'2026'},5],[{period:'2026-11-18',date:'2026-11-18'},1],[{period:'2026-11-18',date:'2026-11-02'},1],[{period:'2026-11-18',date:'2026-10-28',status:'approved'},0],[{type:'work'},5],[{type:'vacation'},0],[{job:'j'},5],[{job:'j2'},0],[{q:'52'},1],[{q:'DagHOLD'},5],[{problem:'MISSING_NORMAL_SCHEDULE'},2],[{severity:'warning'},5],[{severity:'critical'},0],[{status:'deferred'},0],[{q:'68',job:'j',week:'2026-W47',month:'2026-11',type:'work'},1]]){
  assert.equal(select(f).length,n,JSON.stringify(f));
 }
 assert.equal(select({sort:'asc'})[0].date,'2026-11-02');
 assert.equal(select({sort:'severity'},[{...issues[0],status:'open'},{...issues[1],status:'open',severity:'critical'}])[0].severity,'critical');
});
test('ISO week-year, independent event ordering and history status',()=>{
 const h=[{date:'2027-01-03',to:'approved',at:'2027-02-02'},{date:'2027-01-04',to:'open',at:'2027-02-01'}];
 assert.equal(select({week:'2026-W53',status:'approved'},h,true)[0].date,'2027-01-03');
 assert.equal(select({week:'2027-W01'},h,true)[0].date,'2027-01-04');
 assert.deepEqual(select({status:''},h,true).map(x=>x.to),['approved','open']);
});

test('status filter follows the displayed highest priority and retains partial receipts on the tab',()=>{
 const rows=[
  {entryId:'a',status:'open',severity:'warning'},
  {entryId:'b',status:'approved',severity:'warning'},
  {entryId:'a',status:'seen',severity:'critical'},
  {entryId:'b',status:'deferred',severity:'warning'},
  {entryId:'c',status:'open',severity:'info'},
  {entryId:'d',status:'approved',severity:'warning'}
 ];
 const groups=registrationGroups(rows);
 assert.deepEqual(Object.fromEntries(groups),{a:'critical',b:'deferred',c:'pending',d:'approved'});
 assert.equal(select({status:'approved'},rows).length,2);
 assert.equal(totals(rows,4).approved,1);
});
test('contrast of review text and actions against the lightest dark surfaces and light theme',async()=>{
 const {readFileSync}=await import('node:fs');
 const css=readFileSync('review.css','utf8')+readFileSync('preferences.css','utf8');
 function luminance(hex){
  assert.ok(css.toLowerCase().includes('#'+hex));
  const [r,g,b]=hex.match(/../g).map(c=>parseInt(c,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return .2126*r+.7152*g+.0722*b;
 }
 for(const [text,surface] of [['f8eddf','514e4c'],['e4d7ca','333132'],['ffa516','333132'],['19120b','e96800'],['292119','eee6dc'],['645546','fffcf8'],['a0440c','fffcf8']]){
  const a=luminance(text),b=luminance(surface);
  assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5,text+' / '+surface);
 }
 assert.match(css,/safe-area-inset-bottom/);
 assert.match(css,/safe-area-inset-top/);
});
