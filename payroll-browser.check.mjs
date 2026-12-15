// Standalone UI regression. Playwright may be provided by the test environment.
import {createRequire} from 'node:module';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import assert from 'node:assert/strict';
import {emptyState,defaultJob,todayISO} from './domain.js';

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
const origin='http://127.0.0.1:39714';
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const browser=await chromium.launch({headless:true,executablePath:process.env.EDGE_PATH||undefined});
const state=emptyState();
const job=defaultJob({id:'job',name:'Test · daghold',scheme:'4',overtimeRule:'atlFixed',hourlyRate:100,overtimeRate:25,overtimeRate2:50,overtimeRateType:'supplement'});
state.jobs=[job];state.settings.defaultJobId=job.id;
const date=todayISO();
state.entries=[{id:'one',date,jobId:job.id,scheme:'4',type:'work',start:'06:00',end:'16:00',overtimeBasis:'actualStart',crew:'Alene',empties:12,breakMinutes:30,waste:[],extras:[]}];
const resources=new Map(),errors=[];
const ctx=await browser.newContext({locale:'da-DK',timezoneId:'Europe/Copenhagen',serviceWorkers:'block',viewport:{width:1366,height:880},hasTouch:true});
await ctx.route('**/*',async route=>{
  const url=new URL(route.request().url()),path=resolve('.','.'+decodeURIComponent(url.pathname));
  if(url.origin!==origin){errors.push('external request');return route.abort();}
  if(!path.startsWith(resolve('.')+sep)||!mime[extname(path)])return route.abort();
  try{
    if(!resources.has(path))resources.set(path,await readFile(path));
    await route.fulfill({body:resources.get(path),contentType:mime[extname(path)]});
  }catch{await route.fulfill({status:404});}
});
const page=await ctx.newPage();
page.on('pageerror',err=>errors.push(err.message));
page.setDefaultTimeout(45000);
page.on('dialog',d=>d.dismiss());
const data=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('arbejde.data.v1')));
const field=k=>page.locator('#editor [name="'+k+'"]');
const click=k=>page.locator('[data-pay="'+k+'"]').first().click();
const save=async()=>{
  await page.locator('#editor button[type="submit"]').click();
  await page.locator('#editor').waitFor({state:'hidden',timeout:8000});
};
await page.addInitScript(seed=>{
  if(!localStorage.getItem('arbejde.data.v1'))localStorage.setItem('arbejde.data.v1',JSON.stringify(seed));
},state);
try{
  await page.goto(origin+'/index.html?offlineTest=1#loen',{timeout:90000});
  await page.locator('.pay-tabs').waitFor();
  for(const width of [320,390,800,1280,1536]){
    await page.setViewportSize({width,height:width<500?830:970});
    for(const tab of ['control','explain','rules','calendar','assistant','sim','overview']){
      await click('tab:'+tab);
      if(tab==='explain')await page.locator('.pay-detail summary').first().click();
      if(tab==='sim'){
        await click('years');
        assert.equal(await page.locator('#sim-results article').count(),3);
      }
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
      if(overflow>1)errors.push([tab,width,overflow]);
      if(process.env.QA_DIR&&((tab==='rules'&&width===390)||(tab==='explain'&&width===1280)))await page.screenshot({path:resolve(process.env.QA_DIR,'qa-'+tab+'.png')});
    }
    console.log('Checked seven views at',width);
  }
  assert.equal((await data()).entries.length,1);
  await click('tab:rules');
  await click('atl');
  await click('preset:0');
  await save();
  assert.equal((await data()).jobs[0].payroll.events[0].approved,false);
  await page.locator('[data-pay^="approve:"]').first().evaluate(b=>b.closest('details').open=true);
  await page.locator('[data-pay^="approve:"]').first().click();
  await field('retro').check();
  await save();
  assert.equal((await data()).jobs[0].payroll.events[0].approved,true);
  await click('add:rule');
  await field('name').fill('Nattillæg');
  await field('source').fill('Testbilag 1');
  await field('when').selectOption('all');
  await field('start').fill('23:00');await field('end').fill('05:00');
  await field('value').fill('20');
  await field('approved').check();
  await save();
  await click('add:profile');
  await field('name').fill('Testprofil');
  await field('source').fill('Testbilag 2');
  await field('weekDays').fill('3');await field('dayHours').fill('8');
  await field('approved').check();await save();
  await click('tab:control');
  await click('slip');
  await field('netPay').fill('900');await field('grossPay').fill('1100');
  await field('pensionEmployer').fill('121');await save();
  assert.equal((await data()).payslips[0].pensionEmployer,121);
  await page.locator('.pay-detail summary').first().click();
  const dl=page.waitForEvent('download');await click('export');assert.match((await dl).suggestedFilename(),/loenkontrol/);
  await page.goto(origin+'/index.html?offlineTest=1#indstillinger');
  await page.locator('details.pay-detail summary').click();await click('lab');
  assert.match(await page.locator('#editor').innerText(),/3 bestået/);
  await page.locator('#editor [type="submit"]').click();
  assert.match(await page.locator('#lab-output').innerText(),/1.200/);
  assert.equal((await data()).entries.length,1);
  assert.deepEqual(errors,[]);
  console.log('Pay views, simulator, changes, approval, rules, payslip, export and Quality Lab passed.');
}catch(err){
  console.error(errors,(await page.locator('body').innerText()).slice(-1400));throw err;
}finally{await browser.close();}
