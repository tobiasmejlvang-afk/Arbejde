import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultJob,emptyState,validateState,calculateAll,summarize} from './domain.js';
import {originalDocument} from './storage-migration.js';
import {reviewIssues} from './review-issues.js';
import {focusIssue} from './review-editor.js';

const terms={scope:'personal',source:'Fiktivt bilag',status:'user',from:'2026-01-01',approved:true,approvedOn:'2026-01-01'};
const rule=(id,type,value,extra={})=>({...terms,id,name:id,when:'all',type,value,combine:'stack',basis:'base',priority:10,...extra});
const work=(extra={})=>({id:'a',type:'work',jobId:'j',date:'2026-11-18',scheme:'5',start:'06:00',end:'09:00',
  overtimeBasis:'actualStart',crew:'Alene',empties:0,waste:[],extras:[],breakMinutes:0,...extra});
const state=(entries, rules=[], overrides={})=>({...emptyState(),schemaVersion:353,entries,settings:{name:'',defaultJobId:'j'},
  jobs:[defaultJob({name:'Test',id:'j',scheme:'5',hourlyRate:100,overtimeRule:'atlFixed',restDayOvertimeRule:'review',
    overtimeRateType:'total',overtimeRate:150,overtimeRate2:200,payroll:{rules},...overrides})]});
function run(s){
  assert.deepEqual(validateState(s).errors,[]);
  const before=JSON.stringify(s);
  const rows=calculateAll(s);
  const issues=reviewIssues(s,rows);
  assert.equal(JSON.stringify(s),before);
  return {rows,issues,summary:summarize(rows)};
}

const early=work(),late=work({id:'b',start:'16:00',end:'17:00',callout:true});
const dayMin=rule('dag','minimum',4),callMin=rule('tilkald','minimum',4,{when:'callout'});
for(const order of [[dayMin,callMin],[callMin,dayMin]])test('Minimum · tre timer og et tilkald på én time · '+order[0].name+' først',()=>{
  const {rows,summary}=run(state([late,early],order));
  assert.deepEqual(rows.map(r=>r.minimumHours),[0,3]);
  assert.deepEqual([summary.actualHours,summary.paidHours,summary.grossPay],[4,7,700]);
  assert.deepEqual(rows[1].detail.map(x=>[x.name,x.amount]),[['tilkald',300]]);
});
test('Minimum · fælles dagskrav reduceres af tilkaldets betalte timer uanset placering',()=>{
  const a=work({end:'07:00'}), b=late;
  for(const onFirst of [true,false]){
    const {summary}=run(state([{...a,callout:onFirst},{...b,callout:!onFirst}],[{...dayMin,value:6},callMin]));
    assert.deepEqual([summary.actualHours,summary.paidHours,summary.minimumHours,summary.grossPay],[2,6,4,600]);
  }
});
test('Minimum · to reelle tilkald får hvert sit minimum uden ekstra dagsbetaling',()=>{
  const {summary}=run(state([{...early,callout:true},late],[{...dayMin,value:6},callMin]));
  assert.deepEqual([summary.minimumHours,summary.grossPay],[4,800]);
});
const small=rule('grund','day',100,{combine:'highest'}),large=rule('tidsrum','day',150,{combine:'highest',start:'08:00',end:'09:00'});
test('Højeste dagsbeløb sammenlignes over hele kalenderdatoen',()=>{
  const {rows:[r]}=run(state([work({end:'10:00'})],[small,large]));
  assert.deepEqual([r.extraPay,r.grossPay],[150,550]);
  assert.deepEqual(r.detail.map(d=>d.name),['tidsrum']);
});
test('Højeste dagsbeløb deles også mellem adskilte vagter med et tidsrum i den sidste',()=>{
  const {rows,summary}=run(state([late,early],[{...large,start:'16:30',end:'17:00'},small]));
  assert.deepEqual([summary.grossPay,rows[0].extraPay,rows[1].extraPay],[550,0,150]);
});
test('En placeret pause kan fjerne et dagsbeløb, og erstatning respekterer prioritet',()=>{
  const stack=rule('ekstra','day',20,{priority:11}),replace={...large,combine:'replace',value:50};
  const {summary}=run(state([work({breakMinutes:60,breakStart:'08:00'})],[small,large]));
  assert.equal(summary.extraPay,100);
  assert.equal(run(state([early],[small,replace,stack,rule('lav','day',30)])).summary.extraPay,70);
});
test('Dagsbeløb efter midnat hører til næste dato og optjenes kun en gang pr. dato',()=>{
  const {summary}=run(state([work({date:'2026-11-17',start:'23:00',end:'01:00'}),{...early,id:'b'}],[small,large]));
  assert.equal(summary.extraPay,250);
});
test('Afrunding · 335 minutter à 160,14 kr. giver 894,115 kr. uanset pause og tidsgrænser',()=>{
  for(const e of [work({end:'11:35'}),work({end:'11:50',breakStart:'06:30',breakMinutes:15})]){
    const {summary}=run(state([e],[],{hourlyRate:160.14}));
    assert.equal(summary.grossPay,894.12);
  }
  const cuts=Array.from({length:15},(_,i)=>rule('r'+i,'hour',0,{start:'06:'+String(i).padStart(2,'0'),end:'06:30'}));
  assert.equal(run(state([work({end:'11:35'})],cuts,{hourlyRate:160.14})).summary.grossPay,894.12);
});
const transition=(before,after)=>state([work({date:'2027-02-28',start:'23:00',end:'01:00'})],[],{
  overtimeRate:before,overtimeRate2:before,payroll:{events:[{...terms,id:'skift',name:'Skift',from:'2027-03-01',
    changes:['overtimeRate','overtimeRate2'].map(field=>({op:'set',field,value:after}))}]}});
for(const rates of [[150,50],[50,150]])test('Lav samlet sats undersøges pr. kalenderdel · '+rates.join(' → '),()=>{
  const {issues,summary}=run(transition(...rates));
  assert.equal(summary.grossPay,200);
  assert.deepEqual(issues.map(x=>[x.issueCode,x.minutes]),[['LOW_TOTAL_RATE',60]]);
});
test('En erstattet lav samlet sats påvirker ikke betalingen',()=>{
  const {issues,summary}=run(state([work({date:'2026-11-15'})],[rule('søn','hour',70,{combine:'replace'})],{overtimeRate2:50}));
  assert.deepEqual([summary.grossPay,issues.length],[510,0]);
});
const premium=rule('time','hour',100,{start:'06:00',end:'07:00'});
test('Ubetalt pause uden tidspunkt og skiftende tillæg giver ét spørgsmål om pausen',()=>{
  const shift=work({end:'12:00',breakMinutes:60});
  const {issues,summary}=run(state([shift],[premium]));
  assert.equal(summary.grossPay,600);
  assert.deepEqual(issues.map(i=>[i.field,i.minutes]),[['breakStart',60]]);
  const placed=run(state([{...shift,breakStart:'06:00'}],[premium]));
  assert.deepEqual([placed.summary.grossPay,placed.issues.length],[500,0]);
  assert.equal(run(state([{...shift,paidBreak:true}],[premium])).issues.length,0);
  for(const r of [{...premium,approved:false},{...premium,when:'sunday'},{...premium,start:'04:00',end:'14:00'}])
    assert.equal(run(state([shift],[r])).issues.length,0);
});
test('Kontrollér også den del af et tillæg, der forsvinder ved foreløbigt pausefradrag',()=>{
  const shift=work({start:'22:00',end:'01:00',breakMinutes:60});
  const {issues}=run(state([shift],[{...premium,start:'00:00',end:'01:00'}]));
  assert.deepEqual(issues.map(i=>[i.field,i.minutes]),[['breakStart',60]]);
});
test('Søndag ved midnat er afklaret, kun lørdagens minutter afventer fordeling',()=>{
  const {issues,summary}=run(state([work({date:'2026-11-14',start:'22:00',end:'02:00',restDay:true})]));
  assert.equal(summary.grossPay,700);
  assert.deepEqual(issues.map(i=>[i.issueCode,i.minutes]),[['REST_DAY_RATE_UNDEFINED',120]]);
});
test('Foreløbig sats 2 efter tre timer på en almindelig fridag er fortsat uafklaret',()=>{
  const {issues}=run(state([work({end:'13:00',restDay:true})]));
  assert.deepEqual(issues.map(i=>[i.issueCode,i.minutes]),[['REST_DAY_RATE_UNDEFINED',420]]);
});
test('Ikke migreret fravær og nattevagt er synlige uden at indføre nye felter',()=>{
  const old=state([{type:'sick',id:'fri',date:'2026-11-09',jobId:'j'},
    work({date:'2026-11-10',normalDate:'2026-11-09',normalStart:'22:00',normalEnd:'06:00',start:'00:15',end:'05:30',overtimeBasis:undefined})]);
  delete old.schemaVersion;delete old.entries[1].overtimeBasis;
  const preserved=originalDocument(old).state;
  assert.ok(preserved);
  const {issues}=run(preserved);
  assert.deepEqual(issues.map(i=>[i.issueCode,i.field,i.minutes]),[['LEGACY_ABSENCE_CONFLICT','normalDate',315]]);
  assert.ok(!Object.hasOwn(preserved.entries[1],'legacyAbsenceId'));
  assert.equal(run({...preserved,entries:[preserved.entries[1]]}).issues.length,0);
});
test('Ved skjult normaldato peger kontrollen på valget af tidsgrundlag',()=>{
  const before=globalThis.document;let focused=false;
  const choice={closest:()=>null,setAttribute(){},getAttribute(){},focus(){focused=true},scrollIntoView(){}};
  try{
    globalThis.document={createElement:()=>({})};
    focusIssue({elements:{namedItem:()=>({disabled:true}),overtimeBasis:choice},querySelector:()=>null},{field:'normalDate'});
    assert.equal(focused,true);
  }finally{if(before===undefined)delete globalThis.document;else globalThis.document=before;}
});
