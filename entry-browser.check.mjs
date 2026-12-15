// Run with Node and Playwright installed, or set PLAYWRIGHT_PATH and EDGE_PATH.
// No network service is required. All requests are intercepted in an isolated browser context.
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {emptyState,defaultJob,validateState} from './domain.js';

const root=fileURLToPath(new URL('.',import.meta.url));
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.EDGE_PATH||undefined});
const origin='http://127.0.0.1:39710';
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const errors=[];
async function scenario(width,steps) {
  const state=emptyState();
  const job=defaultJob({id:'demo',name:'Test',scheme:'4',overtimeRule:'atlFixed',normalStart:'06:00',normalEnd:'15:15',
    hourlyRate:100,overtimeRate:25,overtimeRate2:50,overtimeRateType:'supplement'});
  state.jobs=[job];state.settings.defaultJobId=job.id;
  state.plans=[{id:'p1',jobId:job.id,date:'2026-12-20',scheme:'4',title:'Fri',kind:'off',restDay:true,start:'',end:'',notes:'',vehicle:'',route:''}];
  assert.deepEqual(validateState(state).errors,[]);
  const context=await browser.newContext({locale:'da-DK',timezoneId:'Europe/Copenhagen',serviceWorkers:'block',
    viewport:{width,height:width>500?900:800},hasTouch:width<1400});
  try {
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if (url.origin!==origin) return route.abort('blockedbyclient');
      const path=resolve(root,'.'+decodeURIComponent(url.pathname));
      if (!path.startsWith(resolve(root)+sep)||!mime[extname(path)]) return route.abort('blockedbyclient');
      try { await route.fulfill({body:await readFile(path),contentType:mime[extname(path)]}); }
      catch { await route.fulfill({status:404}); }
    });
    const page=await context.newPage();
    page.setDefaultTimeout(60_000);
    page.on('pageerror',err=>errors.push(err.message));
    await page.addInitScript(seed=>{
      if(!localStorage.getItem('arbejde.data.v1')) localStorage.setItem('arbejde.data.v1',JSON.stringify(seed));
    },state);
    await page.goto(origin+'/index.html#daglig');
    const field=name=>page.locator('#editor [name="'+name+'"]');
    const data=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('arbejde.data.v1')));
    const open=()=>page.locator('[data-action="new"]:visible').first().click();
    const save=async()=>{
      await page.locator('#editor button[type="submit"]').click();
      await page.locator('#editor').waitFor({state:'hidden',timeout:20000});
    };
    const fits=async()=>{
      assert.ok(await page.locator('#editor .dialog-body').evaluate(n=>n.scrollWidth<=n.clientWidth+1),'Dialog fits '+width);
    };
    try { await open(); await steps({page,field,data,open,save,fits}); }
    catch (err) {
      console.error(errors,await page.locator('body').innerText().then(s=>s.slice(-1600)));
      throw err;
    }
  } finally {await context.close();}
}
try {
  await scenario(390,async({page,field,data,save,fits})=>{
    await field('date').fill('2026-12-20');
    await field('start').fill('23:00');
    await field('end').fill('12:00');
    await field('normalDate').fill('2026-12-21');
    const preview=page.locator('#entry-preview');
    assert.match(await preview.innerText(),/13,00/);
    assert.ok(await field('overtimeTier2Minutes').isHidden());
    await field('overtimeMode').selectOption('manual');
    await field('overtimeTier2Minutes').fill('0');
    assert.match(await preview.innerText(),/afviger/);
    await field('overtimeMode').selectOption('auto');
    assert.ok(await field('overtimeTier2Minutes').isDisabled());
    await fits();
    await save();
    const [item]=(await data()).entries;
    assert.equal(item.restDay,false);
    assert.equal(item.normalDate,'2026-12-21');
    assert.equal('overtimeTier2Minutes' in item,false);
    console.log('PASS 390 · normal Monday, manual zero warning, automatic mode, persistence');
  });
  await scenario(1280,async({page,field,data,open,save,fits})=>{
    await field('date').fill('2026-12-19');
    await field('until').fill('2026-12-23');
    const rows=page.locator('#entry-preview li');
    for (const [mode,count] of [['weekdays',3],['weekends',2],['planned',0],['all',5]]) {
      await field('repeatMode').selectOption(mode);
      assert.equal(await rows.count(),count);
    }
    await field('repeatMode').selectOption('days');
    await field('repeatWeekday').last().check();
    assert.equal(await rows.count(),1);
    await field('repeatMode').selectOption('dates');
    await field('repeatDate').first().check();
    await field('repeatDate').last().check();
    assert.equal(await rows.count(),2);
    await field('repeatMode').selectOption('all');
    await fits();
    await save();
    assert.deepEqual((await data()).entries.map(e=>e.date).sort(),[19,20,21,22,23].map(n=>'2026-12-'+n));
    await open();
    await field('date').fill('2026-12-19');
    await field('until').fill('2026-12-23');
    await field('repeatMode').selectOption('all');
    assert.equal(await page.locator('#entry-preview .needs-review').count(),5);
    await page.locator('#editor button[type="submit"]').click();
    assert.ok(await page.locator('#form-errors').isVisible());
    assert.equal((await data()).entries.length,5);
    console.log('PASS 1280 · six repeat modes, five dates saved, duplicates rejected');
  });
  await scenario(1550,async({page,field,data,save,fits})=>{
    await field('date').fill('2026-12-21');
    for (const [time,minutes] of [['07:00','10'],['09:45','20']]) {
      await page.locator('#editor [data-add-pause]').click();
      await field('pauseTime').last().fill(time);
      await field('pauseDuration').last().fill(minutes);
    }
    await field('paidBreak').check();
    await field('callout').check();
    await field('restMode').selectOption('rest');
    await field('overtimeMode').selectOption('manual');
    await field('overtimeTier2Minutes').fill('0');
    await fits();
    await save();
    const [item]=(await data()).entries;
    assert.equal(item.breakMinutes,30);
    assert.equal(item.paidBreak,true);
    assert.equal(item.callout,true);
    assert.equal(item.overtimeTier2Minutes,0);
    assert.equal(item.restDay,true);
    assert.deepEqual(item.breaks,[{start:'07:00',minutes:10},{start:'09:45',minutes:20}]);
    console.log('PASS 1550 · paid pauses, callout, explicit rest and manual zero');
  });
  await scenario(430,async({page,field,data,save,fits})=>{
    await page.locator('#cancel-editor').click();
    const action=name=>page.locator('[data-timer-action="'+name+'"]').click();
    const at=time=>page.clock.setFixedTime(new Date('2027-03-28T'+time+':00Z'));
    await at('00:30');
    await action('start');
    await at('01:30');
    await action('pause');
    await page.reload();
    await page.locator('[data-timer-action="resume"]').waitFor();
    assert.equal((await data()).entries.length,0);
    await at('01:45');
    await action('resume');
    await at('02:30');
    await action('stop');
    assert.equal(await field('dstMinutes').inputValue(),'-60');
    assert.equal(await field('breakMinutes').inputValue(),'15');
    assert.match(await page.locator('#entry-preview').innerText(),/1,75/);
    assert.equal((await data()).entries.length,0);
    await fits();
    await save();
    const [item]=(await data()).entries;
    assert.equal(item.dstMinutes,-60);
    assert.ok(item.timerId);
    assert.equal(await page.evaluate(()=>localStorage.getItem('arbejde.timer.v1')),null);
    console.log('PASS 430 · timer reload, spring transition, unpaid pause, draft until confirmed');
  });
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
