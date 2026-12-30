// Standalone QA. Headless, synthetic data and mocked route services only.
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {emptyState,validateState} from './domain.js';

const root=fileURLToPath(new URL('.',import.meta.url));
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const origin='http://127.0.0.1:39775';
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const errors=[], requests=[];
const state=emptyState();
const work={jobId:state.jobs[0].id,type:'work',scheme:'5',start:'06:00',end:'13:00',breakMinutes:0,
  vehicle:'',route:'',crew:'Alene',empties:0,waste:[],extras:[]};
state.jobs[0].scheme='5';
state.entries=[{...work,id:'a',date:'2026-03-04'},{...work,id:'b',date:'2026-03-07'},
  {...work,id:'c',date:'2026-03-07',start:'19:00',end:'23:00'},
  {id:'d',date:'2026-03-09',jobId:work.jobId,type:'sick',scheme:'5'}];
assert.deepEqual(validateState(state).errors,[]);
const browser=await chromium.launch({executablePath:process.env.EDGE_PATH||undefined,headless:true,
  timeout:120000,args:['--disable-background-networking']});
try {
  const context=await browser.newContext({locale:'da-DK',timezoneId:'Europe/Copenhagen',
    serviceWorkers:'block',viewport:{width:1440,height:1010}});
  let fail=false;
  await context.route('**/*',async r=>{
    const url=new URL(r.request().url());
    if (url.hostname==='photon.komoot.io') {
      requests.push('address');
      const p=Object.fromEntries(url.searchParams);
      return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{features:fail?[]:[{
        properties:{countrycode:'DK',type:'house',street:p.street,housenumber:p.housenumber,postcode:p.postcode,city:'Testby'},
        geometry:{type:'Point',coordinates:[p.postcode==='2222'?10.2:10.1,56.2]}}]}});
    }
    if (url.hostname==='routing.openstreetmap.de') {
      requests.push('road');
      return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{code:'Ok',routes:[{
        distance:60000,legs:[{distance:30500},{distance:29500}]}],waypoints:[1,2,3].map(()=>({distance:5}))}});
    }
    if (url.origin!==origin) return r.abort('blockedbyclient');
    const path=resolve(root,'.'+decodeURIComponent(url.pathname));
    if (!path.startsWith(resolve(root)+sep)||!mime[extname(path)]) return r.abort('blockedbyclient');
    try { await r.fulfill({body:await readFile(path),contentType:mime[extname(path)]}); }
    catch { await r.fulfill({status:404}); }
  });
  const page=await context.newPage();
  page.setDefaultTimeout(45000);
  page.on('pageerror',err=>errors.push(err.message));
  await page.clock.setFixedTime(new Date('2026-12-30T12:00:00Z'));
  await page.addInitScript(seed=>{
    if(!localStorage.getItem('arbejde.data.v1')) localStorage.setItem('arbejde.data.v1',JSON.stringify(seed));
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text;}}});
  },state);
  const el=s=>page.locator(s), id=s=>el('#commute-'+s);
  const data=()=>page.evaluate(()=>localStorage.getItem('arbejde.data.v1'));
  const check=async (sel,value)=>assert.equal((await el(sel).innerText()).replace(/\s/g,''),value,sel);
  const go=async view=>{
    await page.evaluate(v=>location.hash=v,view);
    await el('html[data-view="'+view+'"]').waitFor();
  };
  const fit=async(width,shot)=>{
    await page.setViewportSize({width,height:width>600?1020:860});
    await page.evaluate(()=>document.fonts.ready);
    const overflow=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('#commute, #commute .card, .cm-row, .cm-day, .cm-controls, .cm-counts, .cm-summary, .cm-total, .cm-legs, .cm-math')].filter(n=>n.scrollWidth>n.clientWidth+2).map(n=>[n.className,n.scrollWidth,n.clientWidth]));
    assert.deepEqual(overflow,[],String(width));
    if(shot && process.env.QA_DIR) {
      await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo({top:0,behavior:'instant'});});
      await page.screenshot({path:resolve(process.env.QA_DIR,'befordring-'+width+'.png'),fullPage:width>600});
    }
  };
  await page.goto(origin+'/index.html?offlineTest=1#loen');
  await el('.pay-tabs [data-nav=befordring]').click();
  await check('[data-work-count]','2');
  const before=await data();
  assert.equal(await id('year').inputValue(),'2026');
  assert.ok(await id('copy').isDisabled());
  await id('home').fill('Testvej 1, 1111 Testby');
  await id('work').fill('Eksempelvej 2, 2222 Testby');
  assert.deepEqual(requests,[]);
  await id('route').click();
  await page.waitForFunction(()=>document.querySelector('#commute-out').value==='30,5');
  assert.deepEqual(requests,['address','address','road']);
  assert.equal(await id('back').inputValue(),'29,5');
  await check('[data-total]','228,24kr.');
  await id('copy').click();
  assert.equal(await page.evaluate(()=>window.copied),'228');
  assert.ok(!await page.evaluate(()=>JSON.stringify(localStorage).includes('Testvej')));
  console.log('PASS Explicit lookup only, two road legs, no addresses stored, numeric copy');
  assert.match(await id('result').innerText(),/60 km pr. dag/);
  await el('[data-expand="3"]').click();
  await el('[data-include="2026-03-04"]').uncheck();
  await check('[data-work-count]','2');
  await check('[data-trip-count]','1');
  assert.ok(!await el('#editor').isVisible(),'Kørselsvalget må ikke åbne vagtformularen');
  await el('[data-km="2026-03-07"]').fill('130');
  await check('[data-total]','320,22kr.');
  await id('area').selectOption('area');
  await check('[data-total]','372,06kr.');
  await id('area').selectOption('normal');
  await el('[data-km="2026-03-07"]').fill('');
  await el('[data-include="2026-03-04"]').check();
  await id('out').fill('12');
  await id('back').fill('');
  await check('[data-total]','0,00kr.');
  await id('out').fill('30');
  await check('[data-total]','228,24kr.');
  await fit(1440,false);
  await fit(800,false);
  await fit(390,false);
  await fit(320,false);
  console.log('PASS Weekend, split shifts, skipped date, distance correction, 24 km, special rate, four widths');
  await el('[data-mode=forecast]').click();
  await el('[data-target="3"]').fill('20');
  await check('[data-total]','2.282,40kr.');
  await check('[data-expected]','20');
  await fit(320,false);
  await el('[data-target="2"]').fill('29');
  assert.ok(await id('copy').isDisabled());
  await el('[data-target="2"]').fill('');
  await el('[data-mode=actual]').click();
  await check('[data-total]','228,24kr.');
  await id('year').selectOption('2027');
  assert.equal(await id('out').inputValue(),'');
  await id('out').fill('30');
  await el('[data-target="1"]').fill('20');
  await check('[data-total]','1.756,80kr.');
  await id('year').selectOption('2026');
  await check('[data-total]','228,24kr.');
  assert.equal(await data(),before);
  console.log('PASS Monthly forecast, invalid target, independent tax years and untouched payroll document');
  await page.reload();
  await check('[data-total]','228,24kr.');
  assert.equal(await id('home').inputValue(),'');
  await id('home').fill('Testvej 1, 1111 Testby');
  await id('work').fill('Eksempelvej 2, 2222 Testby');
  assert.ok(await id('copy').isDisabled());
  fail=true;
  await id('route').click();
  await page.waitForFunction(()=>document.querySelector('#commute-result').innerText.includes('entydigt'));
  assert.ok(await id('copy').isDisabled());
  assert.equal(await id('out').inputValue(),'30');
  await id('manual').click();
  await check('[data-total]','228,24kr.');
  await page.evaluate(()=>navigator.clipboard.writeText=async()=>{throw Error('disabled')});
  await id('copy').click();
  assert.equal(await el('#commute-clipboard input').inputValue(),'228');
  console.log('PASS Storage reload, failed route, manual and clipboard fallback');
  await fit(1280,false);
  await go('daglig');
  await el('[data-action="new"]:visible').first().click();
  await el('#editor [name=date]').fill('2026-03-12');
  await el('#editor [name=start]').fill('06:00');
  await el('#editor [name=end]').fill('13:00');
  await el('#editor button[type="submit"]').click();
  await el('#editor').waitFor({state:'hidden'});
  await go('befordring');
  await check('[data-work-count]','3');
  await check('[data-total]','342,36kr.');
  await el('[data-mode=forecast]').click();
  await check('[data-expected]','20');
  await check('[data-total]','2.282,40kr.');
  assert.deepEqual(errors,[]);
  console.log('PASS Real form save adds one day and replaces an expected day, zero page errors');

  // A full synthetic year. No account or real browser profile is attached.
  state.entries=[];
  for(let m=1;m<=12;m++) {
    for(let d=1,n=0;n<16;d++) {
      const dt=new Date(Date.UTC(2026,m-1,d));
      if([0,6].includes(dt.getUTCDay())||d===1)continue;
      state.entries.push({...work,id:'s'+m+'-'+d,date:dt.toISOString().slice(0,10)});
      n++;
    }
  }
  assert.deepEqual(validateState(state).errors,[]);
  await page.evaluate(s=>localStorage.setItem('arbejde.data.v1',JSON.stringify(s)),state);
  await page.reload();
  await check('[data-work-count]','192');
  await check('[data-total]','21.911,04kr.');
  await id('home').fill('Testvej 1, 1111 Testby');
  await id('work').fill('Eksempelvej 2, 2222 Testby');
  fail=false;
  // Simulate autofill that updates visible values without dispatching input.
  await page.evaluate(()=>{
    document.querySelector('#commute-home').value='- Testvej 1, 1111 Testby til Eksempelvej 2, 2222 Testby';
    document.querySelector('#commute-work').value='';
  });
  await id('route').click();
  assert.equal(await id('home').inputValue(),'Testvej 1, 1111 Testby');
  assert.equal(await id('work').inputValue(),'Eksempelvej 2, 2222 Testby');
  await page.waitForFunction(()=>document.querySelector('#commute-out').value==='30,5');
  await check('[data-total]','21.911,04kr.');
  await fit(1440,true);
  await fit(390,true);
  await page.evaluate(()=>document.documentElement.dataset.theme='light');
  await fit(320,false);
  await page.evaluate(()=>document.documentElement.dataset.theme='contrast');
  await fit(800,false);
  await page.clock.setFixedTime(new Date('2027-01-02T09:00:00Z'));
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  assert.equal(await id('year').inputValue(),'2027');
  await check('[data-work-count]','0');
  await id('year').selectOption('2026');
  await check('[data-work-count]','192');
  assert.equal((JSON.parse(await data())).entries.length,192);
  const localKey='arbejde.commute.v1.arbejde.data.v1.2026';
  await page.evaluate(k=>localStorage.setItem(k,'{broken'),localKey);
  await page.reload();
  await id('year').selectOption('2026');
  await id('out').fill('32');
  assert.ok(await id('copy').isDisabled());
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),localKey),'{broken');
  assert.deepEqual(errors,[]);
  console.log('PASS 192 workdays, themes, year rollover, corrupt local settings protected');
} finally { await browser.close(); }
