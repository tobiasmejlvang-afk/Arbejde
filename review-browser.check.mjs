import {createRequire} from 'node:module';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import assert from 'node:assert/strict';
import {example} from './review-fixture.mjs';
import {calculateAll,validateState} from './domain.js';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
const origin='http://127.0.0.1:39789',out=resolve(process.argv[3]||'../billeder');
await mkdir(out,{recursive:true});
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const browser=await chromium.launch({headless:true,executablePath:process.env.EDGE_PATH||undefined,timeout:120000,args:['--disable-background-networking']});
const errors=[],s=example(),key='arbejde.data.v1',resources=new Map(),mode=process.argv[2]||'after';
const snap=async(p,n)=>{await p.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].filter(i=>i.getBoundingClientRect().top<innerHeight).map(i=>i.decode().catch(()=>{})))});await p.screenshot({path:resolve(out,n+'.png'),animations:'disabled'})};
async function setup(state=s,width=390,height=784){
 const ctx=await browser.newContext({locale:'da-DK',timezoneId:'Europe/Copenhagen',viewport:{width,height},hasTouch:width<1100,serviceWorkers:'block'});
 await ctx.route('**/*',async r=>{let u=new URL(r.request().url());if(u.origin!==origin)return r.abort();let f=resolve('.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(resolve('.')+sep))return r.abort();
 try{if(!resources.has(f))resources.set(f,await readFile(f));await r.fulfill({body:resources.get(f),contentType:mime[extname(f)]||'application/octet-stream'})}catch{await r.abort()}});
 const p=await ctx.newPage();p.setDefaultTimeout(20000);
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 await p.clock.setFixedTime(new Date('2026-11-20T09:00:00Z'));
 await p.addInitScript(({key,state})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(state))},{key,state});
 await p.goto(origin+'/?offlineTest=1#overblik');await p.waitForSelector('#main');
 return p;
}
const stored=p=>p.evaluate(k=>localStorage.getItem(k),key);
const go=async(p,id)=>{await p.evaluate(id=>location.hash=id,id);await p.waitForURL('**#'+id);await p.waitForTimeout(120)};
try{
 assert.deepEqual(validateState(s).errors,[]);
 const rows=calculateAll(s);
 console.log('fixture',rows.slice(-5).map(r=>[r.entry.date,r.actualHours*60,r.overtimeWarnings.length,r.rateMissing]));
 let page=await setup();
 if(mode==='before'){
 await snap(page,'foer-overblik');await go(page,'loen');await page.waitForSelector('[data-pay="tab:assistant"]');await snap(page,'foer-loen');await page.locator('[data-pay="tab:assistant"]').first().click();await snap(page,'foer-loenassistent');
 assert.equal(await stored(page),JSON.stringify(s));assert.deepEqual(errors,[]);
 console.log('PASS baseline, synthetic data unchanged');
 }else{
 await page.evaluate(async key=>{const {reviewIssues}=await import('./review-issues.js'),{createReviewStore}=await import('./review-store.js'),{calculateAll}=await import('./domain.js');const s=JSON.parse(localStorage.getItem(key)),getIssues=()=>reviewIssues(s,calculateAll(s));const store=createReviewStore({workspaceKey:key,storage:localStorage,getIssues});const rows=store.scan(getIssues());const before=rows.issues.filter(i=>i.date<'2026-11-01');const ok=store.act('approve',before,{note:'Test'}); if(!ok.ok||before.length!==12)throw Error(JSON.stringify([ok,before.length]));},key);
 await page.reload();await page.waitForSelector('.rv-banner');await snap(page,'efter-overblik');
 await page.locator('[data-rv="open"]').first().click();await page.waitForSelector('.rv-center');await snap(page,'efter-kontrolcenter');
 console.log(await page.locator('.rv-stats').innerText());console.log(await page.evaluate(()=> [".topbar",".rv-back",".rv-center h1",".rv-stats",".rv-tools",".rv-card",".rv-actions",".rv-later",".mobile-nav"].map(s=>{let b=document.querySelector(s)?.getBoundingClientRect();return [s,b?.y,b?.height]})));
 assert.equal(await stored(page),JSON.stringify(s));assert.deepEqual(errors,[]);
 const $=sel=>page.locator(sel),rv=k=>$('[data-rv="'+k+'"]').first(),click=k=>rv(k).click(),m=sel=>$('#editor '+sel);
 const submit=async()=>{await m('[type=submit]').click();await page.waitForTimeout(140);if(await m('#form-errors').isVisible())throw Error(await m('#form-errors').innerText());await $('#editor').waitFor({state:'hidden',timeout:3000})};
 const close=()=>$('#cancel-editor').click();
 const expectStats=async(a,b,c)=>assert.deepEqual((await $('.rv-stats').innerText()).match(/\d+/g).map(Number),[a,b,c]);
 await expectStats(4,0,12);
 assert.equal(await $('.rv-card').count(),5);
 assert.equal(await $('[role=tab]').count(),3);
 assert.equal(await $('.mobile-nav>*').count(),5);
 assert.equal(await $('.mobile-nav .active').innerText(),'Løn');
 assert.match(await $('.expanded').innerText(),/Onsdag 18. november 2026/);
 if(mode!=='layout'){
 if(mode!=='more'){
 await click('details');assert.match(await $('#editor').innerText(),/75 min/);await close();
 await click('edit');await m('[data-review-preview]').first().waitFor();
 console.log('focus',await page.evaluate(()=>document.activeElement?.name));
 assert.match(await page.evaluate(()=>document.activeElement?.name),/overtimeMode|overtimeTier2Minutes/);
 await close();assert.equal(await stored(page),JSON.stringify(s));
 await click('back');await rv('expand').waitFor();await click('expand');
 assert.equal(await rv('expand').getAttribute('aria-expanded'),'true');
 assert.equal(await $('#rv-dates button').count(),5);
 const direct=$('#rv-dates button').nth(3),chosen=await direct.getAttribute('data-key');
 await page.evaluate(()=>window.scrollTo(0,40));await page.waitForTimeout(250);const pos=await page.evaluate(()=>scrollY);
 await direct.click();await $('.rv-center').waitFor();await page.waitForTimeout(250);
 assert.equal(await $('.expanded .rv-head').getAttribute('data-key'),chosen);
 assert.equal(await page.evaluate(()=>document.activeElement?.dataset.key),chosen);
 await click('back');await $('#rv-dates button').first().waitFor();await page.waitForTimeout(260);
 assert.equal(await page.evaluate(()=>scrollY),pos);
 assert.equal(await page.evaluate(()=>document.activeElement?.dataset.key),chosen);
 await click('expand');await click('open');await $('.rv-center').waitFor();
 console.log('PASS source, direct focus, back, scroll and cancel');
 await click('approve');await m('[name=note]').fill('Kendt afvigelse');await submit();await expectStats(3,0,13);
 await page.reload();await expectStats(3,0,13);
 await click('approved');assert.match(await $('.expanded').innerText(),/Kendt afvigelse/);
 await click('reopen');await expectStats(4,0,12);
 await $('[data-tab=history]').click();assert.match(await $('#rv-list').innerText(),/Genåbnet/);
 await $('[data-tab=history]').press('Home');assert.equal(await $('[data-tab=active]').getAttribute('aria-selected'),'true');
 await click('defer');assert.equal(await m('[name=choice] option').count(),6);
 await m('[name=choice]').selectOption('tomorrow');await submit();await expectStats(3,0,12);
 await click('laterList');assert.match(await $('#rv-list').innerText(),/Udskudt/);
 await page.clock.setFixedTime(new Date('2026-11-20T23:01:00Z'));await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expectStats(4,0,12);
 await click('errors');assert.equal(await $('.rv-card').count(),0);
 await click('pending');assert.equal(await $('.rv-card').count(),5);
 await click('clear');await click('filter');
 assert.equal(await m('.form-grid [name]').count(),12);
 await m('[name=q]').fill('68');await m('[name=date]').fill('2026-11-18');await submit();
 assert.equal(await $('.rv-card').count(),1);
 await click('clear');await click('filter');await m('[data-rv=bulk]').click();
 assert.ok(await m('[name=picked]').count()>=2);
 await m('[name=picked]').first().check();await submit();await expectStats(3,0,13);
 await click('filter');await m('[data-rv=run]').click();await expectStats(3,0,13);
 assert.equal(await stored(page),JSON.stringify(s));
 console.log('PASS approval, reopen, history, keyboard, expiry, filter, explicit batch and unchanged data');
 await click('approved');await click('reopen');await $('[data-tab=active]').click();await click('edit');
 await m('[name=overtimeMode]').selectOption('manual');await m('[name=overtimeTier2Minutes]').fill('0');
 assert.match(await m('[data-review-preview]').first().innerText(),/Foreslået beregning/);
 await page.evaluate(k=>{const set=Storage.prototype.setItem;Storage.prototype.setItem=function(name,value){if(name===k)throw Error('test quota');return set.call(this,name,value)};window.restoreTest=()=>Storage.prototype.setItem=set},key);
 await m('[type=submit]').click();await m('#form-errors').waitFor({timeout:4000});
 assert.equal(await m('[name=overtimeTier2Minutes]').inputValue(),'0');
 assert.equal(await stored(page),JSON.stringify(s));await expectStats(4,0,12);
 await page.evaluate(()=>window.restoreTest());await submit();
 const edited=JSON.parse(await stored(page)),expected=structuredClone(s);
 Object.assign(expected.entries[0],{overtimeMode:'manual',overtimeTier2Minutes:0});
 assert.deepEqual(edited,expected);await page.reload();assert.deepEqual(JSON.parse(await stored(page)),expected);
 console.log('PASS saved zero, failed storage, retry, unchanged other entries');
 }
 const single=index=>{const state=example();state.entries=[state.entries[index]];return state};
 const replace=async next=>{
  await page.context().close();page=await setup(next);
  assert.equal(await stored(page),JSON.stringify(next));
 };
 const one=single(0);
 await replace(one);
 assert.match(await $('.rv-banner').innerText(),/1 registrering kræver kontrol/);
 await click('open');await click('defer');await m('[name=choice]').selectOption('custom');await m('[name=deadline]').fill('2026-11-25');await submit();
 await click('back');await rv('laterList').waitFor();assert.equal(await $('.rv-banner').count(),0);
 await click('laterList');await click('reopen');await click('pending');await click('approve');await submit();
 await click('back');await $('.rv-work').waitFor();assert.equal(await $('.rv-banner').count(),0);
 assert.equal(await stored(page),JSON.stringify(one));
 await go(page,'loen');await click('open');await click('approved');await click('filter');
 const download=page.waitForEvent('download');await m('[data-rv=backup]').click();
 const f=await (await download).path();await m('[data-rv=restore]').click();await m('[name=backup]').setInputFiles(f);await submit();await expectStats(0,0,1);
 await click('back');await $('[data-pay="tab:assistant"]').first().waitFor();
 assert.equal(await stored(page),JSON.stringify(one));
 console.log('PASS single / all deferred / all approved, separate backup and return to Pay');
 const bad=single(4);bad.jobs[0].hourlyRate=0;
 await replace(bad);await click('open');await expectStats(0,1,0);
 assert.equal(await rv('defer').count(),0);assert.equal(await rv('approve').count(),0);
 await click('seen');await expectStats(0,1,0);await click('edit');
 assert.equal(await page.evaluate(()=>document.activeElement?.name),'hourlyRate');
 await m('[name=hourlyRate]').fill('200');await m('[name=validFrom]').fill('2026-11-19');
 await page.waitForFunction(()=>document.querySelector('[data-review-preview]')?.textContent.includes('Berørte lønperioder'),null,{timeout:12000});
 await close();assert.equal(await stored(page),JSON.stringify(bad));
 await page.evaluate(k=>localStorage.setItem('arbejde.review.v1:'+k,'invalid'),key);
 await page.reload();await $('.rv-center [role=alert]').waitFor();assert.equal(await $('.rv-stats').count(),0);
 await click('back');await $('.rv-unavailable').waitFor();assert.equal(await stored(page),JSON.stringify(bad));
 console.log('PASS critical remains active, rate impact, cancel, storage unavailable');
 const dated=single(4);delete dated.entries[0].overtimeBasis;delete dated.schemaVersion;Object.assign(dated.entries[0],{normalStart:'',normalEnd:''});
 await replace(dated);await click('open');await click('edit');assert.equal(await m('[name=overtimeBasis]').inputValue(),'');
 await m('[name=overtimeBasis]').selectOption('actualStart');await page.waitForTimeout(410);await submit();
 dated.entries[0].overtimeBasis='actualStart';
 assert.deepEqual(JSON.parse(await stored(page)),dated);await expectStats(0,0,0);
 await page.reload();await expectStats(0,0,0);console.log('PASS actual start, empty historical schedule');
 await go(page,'arbejde');await $('[data-panel-action=edit-entry][data-id="t2026-11-19"]').first().click();await m('[name=overtimeBasis]').selectOption('fixedSchedule');
 await m('[name=normalStart]').fill('06:00');await m('[name=normalEnd]').fill('15:15');await page.waitForTimeout(410);await submit();
 await page.reload();await $('#main').waitFor();const r=JSON.parse(await stored(page)).entries[0];
 assert.equal(r.overtimeBasis,'fixedSchedule');assert.equal(r.normalEnd,'15:15');assert.equal(r.normalStart,'06:00');
 await go(page,'kontrolcenter');await expectStats(0,0,0);
 const double=single(0);delete double.entries[0].overtimeBasis;Object.assign(double.entries[0],{normalStart:'',normalEnd:''});await replace(double);
 assert.match(await $('.rv-banner').innerText(),/2 advarsler/);await click('open');
 const k=$('[data-rv=toggle][data-key*="MISSING_NORMAL_SCHEDULE"]');
 if(await k.getAttribute('aria-expanded')!=='true')await k.click();
 assert.equal(await rv('approve').count(),0);
 await click('edit');await m('[name=overtimeBasis]').selectOption('actualStart');await submit();
 await page.reload();await expectStats(1,0,0);assert.equal(await $('.rv-card').count(),1);
 assert.match(await $('.rv-card').innerText(),/75 minutter/);
 console.log('PASS two bases, legacy reload 19/11 and independent 75 min warning 18/11');
 const many=example();await replace(many);await click('open');await expectStats(16,0,0);
 assert.equal(await $('.rv-card').count(),17);
 await click('filter');await m('[data-rv=run]').click();await expectStats(16,0,0);
 assert.equal(await stored(page),JSON.stringify(many));
 console.log('PASS 16 registrations, 17 problems, repeated scan');
 const sh=single(4);
 sh.jobs[0].payroll={events:[{id:'rule',name:'Test',source:'Fiktiv',scope:'local',approved:true,status:'user',from:'2026-01-01',approvedOn:'2026-01-01',changes:[{op:'set',field:'shIncluded',value:true},{op:'set',field:'shPercent',value:5}]}]};
 await replace(sh);await click('open');await click('edit');
 assert.equal(await m('[name=field]').inputValue(),'shPercent');
 await m('[name=value]').fill('0');assert.match(await m('[data-review-preview]').innerText(),/Konsekvens ved godkendelse/);await close();
 assert.equal(await stored(page),JSON.stringify(sh));
 console.log('PASS SH rate change preview and cancel');
 const zero=single(4);await replace(zero);await $('.rv-work').waitFor();assert.equal(await $('.rv-banner').count(),0);
 await $('.rv-work [data-timer-action=start]').click();await $('.rv-work [data-timer-elapsed]').waitFor();
 await page.reload();await $('.rv-work [data-timer-elapsed]').waitFor();assert.equal(await stored(page),JSON.stringify(zero));
 console.log('PASS zero warnings, live dashboard timer survives reload');
 }
 if(mode==='after'){await page.context().close();page=await setup();await click('open');await $('.rv-center').waitFor()}
 if(mode==='layout'||mode==='after'){
 const dimensions=[[320,700],[360,780],[390,784],[412,892],[800,1280],[1280,800],[1536,904]];
 async function checkLayout(name,large){
  await page.evaluate(()=>document.fonts.ready);
  const violations=await page.evaluate(()=>{
    const errors=[];
    if(document.documentElement.scrollWidth>innerWidth)errors.push('document '+document.documentElement.scrollWidth);
    const visible=x=>x.offsetWidth&&x.offsetHeight;
    for(const el of document.querySelectorAll('.rv-btn,.rv-work button,.heading-actions .primary,.topbar .menu-toggle,.small-avatar,.mobile-nav>*')){
     if(!visible(el))continue;
     const r=el.getBoundingClientRect(),hit=getComputedStyle(el,':after');
     const h=hit.content==='none'?0:parseFloat(hit.height)||0;
     const w=hit.content==='none'?0:parseFloat(hit.width)||0;
     let label=el.getAttribute('aria-label')||el.innerText||el.title;
     if(!label.trim()||Math.max(w,r.width)<43.99||Math.max(h,r.height)<43.99||r.left<-.4||r.right>innerWidth+.4||el.scrollWidth>el.clientWidth+2&&hit.content==='none')errors.push([label,r.width,r.height,w,h,el.scrollWidth,el.clientWidth]);
    }
    for(const el of document.querySelectorAll('.rv-content,.rv-banner,.rv-center h1,.rv-work,.rv-tools,.rv-stats,.rv-route,.rv-hours,.rv-head,.rv-head span,.mobile-nav span')){
      if(visible(el)&&el.scrollWidth>el.clientWidth+2&&!el.classList.contains('rv-work'))errors.push([el.className,el.clientWidth,el.scrollWidth]);
    }
    return errors;
  });
  if(violations.length)console.log('LAYOUT',name,large,JSON.stringify(violations));return violations.length;
 }
 let count=0;
 for(const [w,h] of dimensions){
  await page.setViewportSize({width:w,height:h});
  for(const large of [false,true]){
   await page.evaluate(large=>{document.documentElement.style.fontSize=large?'22px':''},large);
   await page.waitForTimeout(70);
   count+=await checkLayout('center '+w,large);
   if(!large&&[320,800,1280,1536].includes(w))await snap(page,'center-'+w);
   await click('back');await $('.rv-banner').waitFor();
   count+=await checkLayout('overview '+w,large);
   if(!large&&[320,800,1280,1536].includes(w))await snap(page,'overblik-'+w);
   await click('open');await $('.rv-center').waitFor();
  }
  console.log('Checked',w,h,'normal / enlarged');
 }
 await page.evaluate(()=>{document.documentElement.style.fontSize=''});
 await page.setViewportSize({width:360,height:400});await click('filter');
 await m('[name=q]').focus();await m('[name=q]').scrollIntoViewIfNeeded();
 assert.equal(await page.evaluate(()=>document.activeElement?.name),'q');
 await m('[type=submit]').scrollIntoViewIfNeeded();assert.equal(await page.evaluate(()=>document.querySelector('#editor').scrollWidth<=innerWidth),true);
 await close();
 await $('[data-tab=active]').focus();await page.keyboard.press('ArrowRight');assert.equal(await page.evaluate(()=>document.activeElement?.dataset.tab),'approved');
 await page.keyboard.press('End');assert.equal(await page.evaluate(()=>document.activeElement?.dataset.tab),'history');
 await page.keyboard.press('ArrowRight');assert.equal(await page.evaluate(()=>document.activeElement?.dataset.tab),'active');
 assert.equal(count,0);
 console.log('PASS responsive, accessible names, 44 px hit areas, keyboard, reduced height');
 }
 assert.deepEqual(errors,[]);
 }
}finally{await browser.close()}
