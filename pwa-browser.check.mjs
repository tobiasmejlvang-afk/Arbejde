// Isolated Edge test with an ephemeral profile, loopback-only requests and
// a second synthetic service-worker response. No project files are modified.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
const root=fileURLToPath(new URL('.',import.meta.url));
const files=new Map();
const allowed=file=>/^(?:[\w-]+\.)*[\w-]+\.(js|css|html|png|webmanifest)$|^assets\/[.\w\/-]+$/.test(file)&&!file.includes('..')&&!file.endsWith('.test.js');
await Promise.all(fs.readdirSync(root,{recursive:true,withFileTypes:true}).map(async item=>{
  if(!item.isFile())return;
  const file=path.relative(root,path.join(item.parentPath,item.name)).split(path.sep).join('/');
  if(allowed(file)&&!file.endsWith('.bcmap'))files.set(file,await fs.promises.readFile(path.join(root,file)));
}));
let next=false;
const types={'.html':'text/html;charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm','.png':'image/png','.webmanifest':'application/manifest+json','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
  if(req.method!=='GET'||!files.has(file)){
    console.log('missing asset',file);
    res.writeHead(404);res.end();return;
  }
  try{
    let data=files.get(file);
    if(file==='sw.js'&&next)data=data.toString().replace("PREFIX + 'v3.5.8-r2'","PREFIX + 'v3.5.8-test'");
    const csp=file==='assets/ocr/reader.js'?"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'":"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'";
    res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Security-Policy':csp});res.end(data);
  }catch{console.log('missing file',file);res.writeHead(404);res.end();}
});
let browser;
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const daily=url+'/?offlineTest=1#daglig';
  browser=await chromium.launch({executablePath:process.env.EDGE_PATH||undefined,headless:true,timeout:120000,args:['--disable-background-networking']});
  const ctx=await browser.newContext({locale:'da-DK',timezoneId:'Europe/Copenhagen',viewport:{width:393,height:860},hasTouch:true});
  const errors=[];
  ctx.on('request',req=>{if(/^https?:/.test(req.url())&&!req.url().startsWith(url+'/'))errors.push('external request');});
  const page=await ctx.newPage();
  ctx.setDefaultTimeout(90000);
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.message);});
  page.on('console',msg=>{if(msg.type()==='error')console.error(msg.text().slice(0,200));});
  await page.goto(daily,{waitUntil:'domcontentloaded'});
  await page.waitForSelector('#main');
  await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
  const cache=await page.evaluate(async()=>await caches.keys());
  assert.deepEqual(cache,['arbejde-/-v3.5.8-r2']);
  const original=await page.evaluate(async()=>{
    const {emptyState}=await import('./domain.js');
    const state=emptyState();delete state.schemaVersion;
    state.settings.name='Testprofil';
    const raw=JSON.stringify(state);
    localStorage.setItem('arbejde.data.v1',raw);
    return raw;
  });
  await page.reload();
  await page.waitForSelector('#main');
  const storage=key=>page.evaluate(key=>localStorage.getItem(key),key);
  // 3.5.8 keeps legacy documents byte-for-byte until an explicit change.
  assert.equal(await storage('arbejde.data.v1'),original);
  assert.equal(await storage('arbejde.data.v1.before-3.5.3'),null);
  await page.evaluate(async()=>{
    const {createDataStore}=await import('./data-store.js');
    const store=createDataStore(localStorage,'arbejde.data.v1',{deferMigration:true});
    const draft=store.load();
    draft.settings.name='Testprofil 2';
    if(!store.save(draft).ok)throw Error('Explicit save failed');
  });
  await page.reload();
  await page.waitForSelector('#main');
  assert.equal(await storage('arbejde.data.v1.before-3.5.3'),original);
  const migrated=await storage('arbejde.data.v1');
  const expected=JSON.parse(original);
  expected.settings.name='Testprofil 2';
  assert.deepEqual(JSON.parse(migrated),expected);
  console.log('PASS deferred migration, original bytes, explicit change and real browser cache');
  // Simulate eviction in this disposable profile. A failed validation must
  // not leave half a release in the cache or touch stored working data.
  await page.evaluate(async key=>{await caches.delete(key);},cache[0]);
  const trusted=files.get('payroll.js');
  files.set('payroll.js',Buffer.from('throw Error("wrong version")'));
  const damaged=await ctx.newPage();
  assert.equal((await damaged.goto(daily)).status(),503);
  assert.equal(await damaged.evaluate(async name=>(await (await caches.open(name)).keys()).length,cache[0]),0);
  files.set('payroll.js',trusted);
  assert.equal((await damaged.reload()).status(),200);
  await damaged.waitForSelector('.app-frame #main');
  await damaged.close();
  assert.equal(await storage('arbejde.data.v1'),migrated);
  console.log('PASS atomically repaired missing cache, rejected wrong release, preserved workspace');
  const photos=await page.evaluate(async()=>{
    const {writePhoto,readPhoto}=await import('./photos.js');
    const blob=await (await fetch('./icon-192.png')).blob();
    const meta={id:'a'.repeat(32),size:blob.size,mime:'image/png'};
    await writePhoto(meta,blob,'sample-a');
    return [(await readPhoto(meta,'sample-a'))?.size===meta.size,await readPhoto(meta,'sample-b')===null];
  });
  assert.deepEqual(photos,[true,true]);
  console.log('PASS IndexedDB photo isolation');
  await page.locator('[data-timer-action=start]').first().click();
  await page.locator('[data-timer-action=pause]').first().click();
  const timer=await storage('arbejde.timer.v1');
  assert.equal(JSON.parse(timer).status,'paused');
  await ctx.setOffline(true);
  const response=await page.reload();
  assert.ok(response.fromServiceWorker());
  await page.waitForSelector('[data-timer-action=resume]');
  assert.equal(await storage('arbejde.timer.v1'),timer);
  assert.equal(await storage('arbejde.data.v1'),migrated);
  const assets=await page.evaluate(async()=>Promise.all(['assets/ocr/dan.traineddata','assets/ocr/tesseract-core-lstm.wasm','payroll.js','payroll.css','review-ui.js','review-store.js','review-view.js','review-editor.js','review-issues.js','review.css'].map(async file=>(await fetch(file)).status)));
  assert.deepEqual(assets,Array(10).fill(200));
  console.log('PASS offline start, OCR assets and paused timer');
  await ctx.setOffline(false);
  const tab=await ctx.newPage();
  await tab.goto(daily);
  await tab.waitForSelector('[data-timer-action=resume]');
  next=true;
  await page.evaluate(async()=>{const reg=await navigator.serviceWorker.ready;await reg.update();});
  const banner=page.locator('aside[aria-label="Opdatering af Arbejde"]');
  const apply=banner.locator('button').first();
  await apply.click();
  assert.match(await banner.innerText(),/arbejdsdag/);
  assert.equal(await storage('arbejde.timer.v1'),timer);
  console.log('PASS timer blocks update');
  await page.locator('[data-timer-action=discard]').first().click();
  await page.locator('#editor [type=submit]').click();
  await page.waitForSelector('[data-timer-action=start]');
  await apply.click();
  await banner.getByText(/andre faner og appvinduer/).waitFor();
  console.log('PASS second tab blocks update');
  await tab.close();
  const pending=page.waitForNavigation({waitUntil:'domcontentloaded'});
  await apply.click();
  await pending;
  await page.waitForSelector('#main');
  assert.equal(await storage('arbejde.data.v1'),migrated);
  assert.deepEqual(await page.evaluate(async()=>await caches.keys()),['arbejde-/-v3.5.8-test']);
  assert.deepEqual(errors,[]);
  console.log('PASS user-approved update and no external page requests');
})().catch(err=>{console.error(err);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();server.close();});
