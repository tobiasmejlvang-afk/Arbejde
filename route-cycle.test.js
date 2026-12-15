import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {routeParity,routeYear,routeCycleLabel,routeDateHint} from './route-cycle.js';
import {emptyState,validateState} from './domain.js';
import {bindPanels,renderRoutes} from './panels.js';

const source=await readFile(new URL('./app.js',import.meta.url),'utf8');
const matching=source.slice(source.indexOf('function matchingRoutes('),source.indexOf('function openEntry('));
const template=(weekParity,weekday)=>({
  id:weekParity+'-'+weekday,weekParity,weekday,name:'Test '+weekParity,vehicle:'',waste:[],empties:12
});
function matches(weekday) {
  const state={routeTemplates:['even','odd','all'].map(p=>template(p,weekday))};
  const match=vm.runInNewContext('('+matching.trim()+')',{state});
  return day=>Array.from(match(day),route=>route.weekParity);
}

test('mandage følger 14 dage fra uge 52 og uge 53 over nytår 2026/27',()=>{
  const find=matches(1);
  assert.deepEqual(find('2026-12-21'),['even','all']);
  assert.deepEqual(find('2026-12-28'),['odd','all']);
  assert.deepEqual(find('2027-01-04'),['even','all']);
  assert.deepEqual(find('2027-01-11'),['odd','all']);
  assert.deepEqual(find('2027-01-18'),['even','all']);
  assert.deepEqual(find('2027-01-19'),[]);
});
test('fredag i uge 53 tilhører det foregående ISO-år, også ved oprettelse',()=>{
  assert.equal(routeYear('2027-01-01'),2026);
  assert.equal(routeYear('2027-01-03'),2026);
  assert.equal(routeYear('2027-01-04'),2027);
  assert.deepEqual(matches(5)('2027-01-01'),['odd','all']);
  assert.deepEqual(matches(5)('2027-01-08'),['even','all']);
  assert.deepEqual(matches(5)('2027-01-15'),['odd','all']);
  assert.match(routeDateHint('2027-01-01'),/Uge 53 i 2026/);
});
test('år før 2026 beholder de oprindelige ISO-pariteter, også ved uge 53 i 2020',()=>{
  const find=matches(1);
  assert.deepEqual(find('2020-12-28'),['odd','all']);
  assert.deepEqual(find('2021-01-04'),['odd','all']);
  assert.deepEqual(find('2025-12-29'),['odd','all']);
  assert.deepEqual(find('bad'),[]);
  assert.deepEqual(find('2027-02-31'),[]);
});
test('lige og ulige bytter igen efter uge 53 i 2032',()=>{
  const find=matches(1);
  assert.deepEqual(find('2032-12-20'),['odd','all']);
  assert.deepEqual(find('2032-12-27'),['even','all']);
  assert.deepEqual(find('2033-01-03'),['odd','all']);
  assert.deepEqual(find('2033-01-10'),['even','all']);
  assert.equal(routeParity('even',2033),'even');
  assert.equal(routeParity('odd',2032),'even');
});
test('opret eller redigér i et andet ISO-år uden at ændre den gemte rytme',()=>{
  assert.equal(routeParity('even',2027),'odd');
  assert.equal(routeParity('odd',2027),'even');
  assert.equal(routeParity('all',2027),'all');
  assert.equal(routeParity('odd',2026),'odd');
  assert.match(routeCycleLabel('even',2027),/Lige uger i 2026 · Ulige uger i 2027/);
  for(const year of [2026,2027,2032,2033,2037,2038,2045,2051]) {
    for(const phase of ['even','odd','all']) assert.equal(routeParity(routeParity(phase,year),year),phase);
  }
});
test('alle syv ugedage bevarer 14-dagesrytmen hen over sommertid og flere 53-ugers år',()=>{
  for(let day=1;day<=7;day++){
    const find=matches(day);
    const date=new Date(Date.UTC(2026,11,20+day));
    for(let i=0;i<1100;i++) {
      const iso=date.toISOString().slice(0,10);
      assert.deepEqual(find(iso),[i%2?'odd':'even','all'],iso);
      date.setUTCDate(date.getUTCDate()+7);
    }
  }
});
test('Ruteplan gemmer en ny lige 2027-rute i korrekt fase uden at ændre andre ruter eller faste planer',t=>{
  const previous=globalThis.document;
  t.after(()=>{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;});
  let click,submit;
  const button={dataset:{panelAction:'new-route-template'},addEventListener:(name,fn)=>{if(name==='click')click=fn;}};
  globalThis.document={querySelectorAll:s=>s==='[data-panel-action]'?[button]:[],querySelector:()=>null};
  const state=emptyState();
  state.routeTemplates=[template('even',1)];
  state.plans=[{id:'p',date:'2027-01-04',jobId:state.jobs[0].id,scheme:'4',title:'Test',kind:'work',start:'06:00',end:'13:00',notes:'',vehicle:'',route:''}];
  const before=structuredClone(state);
  const ctx={state,escape:String,modal(title,html,fn){assert.match(html,/routeReferenceYear/);submit=fn;},
    save(){return true;},toast(){},render(){}};
  bindPanels(ctx);
  click();
  const data=new FormData();
  for(const [key,value] of Object.entries({name:'Ny test',weekday:'1',weekParity:'even',routeReferenceYear:'2027',empties:'4',vehicle:''})) data.set(key,value);
  assert.equal(submit(data),true);
  assert.equal(state.routeTemplates[1].weekParity,'odd');
  assert.deepEqual(state.routeTemplates[0],before.routeTemplates[0]);
  assert.deepEqual(state.plans,before.plans);
  assert.deepEqual(validateState(state).errors,[]);
  assert.match(renderRoutes(ctx),/Uge 52 i 2026 fortsætter i uge 1 i 2027/);
});
