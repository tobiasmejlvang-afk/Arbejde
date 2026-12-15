// Standalone browser regression. No remote project, account, profile or user file.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = '47172';
const origin = 'http://127.0.0.1:' + port;
const server = spawn(process.execPath, ['serve.mjs'], {
  cwd: new URL('.', import.meta.url), env: { ...process.env, HOST: '127.0.0.1', PORT: port }, windowsHide: true
});
let browser;
try {
  await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw Error('Serverstart fejlede'); })]);
  browser = await chromium.launch({ headless: true, executablePath: process.env.EDGE_PATH || undefined });
  const page = await browser.newPage();
  const external = [];
  page.setDefaultTimeout(60000);
  page.on('pageerror', error => console.error(error.message));
  await page.context().route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    external.push(url.origin);
    return route.abort();
  });
  // An image-only PDF created in memory by the test browser.
  await page.setContent('<canvas width="1500" height="500" style="width: 750px"></canvas>');
  await page.evaluate(() => {
    const context = document.querySelector('canvas').getContext('2d');
    context.fillStyle = 'white';
    context.fillRect(0, 0, 1500, 500);
    context.fillStyle = 'black';
    context.font = '44px Arial';
    context.fillText('Uge 53 2026', 40, 100);
    context.fillText('Vogn', 40, 200);
    context.fillText('Fredag', 400, 200);
    context.fillText('Lørdag', 800, 200);
    context.fillText('Søndag', 1150, 200);
    context.fillText('Vogn 901', 40, 300);
    context.fillText('Malene', 400, 300);
    context.fillText('Signe', 800, 300);
    context.fillText('Mona', 1150, 300);
  });
  const data = await page.pdf({ width: '800px', height: '450px', printBackground: true });
  const slips = [];
  for (const raster of [false, true]) {
    const rows = ['Bruttoløn 12.345,67', 'Til udbetaling 8.901,23', 'Normaltimer 74,50', 'Forsøgskode 432,10'];
    if (raster) {
      await page.setContent('<canvas width="1500" height="650" style="width: 750px"></canvas>');
      await page.evaluate(rows => {
        const c = document.querySelector('canvas').getContext('2d');
        c.fillStyle = 'white';
        c.fillRect(0,0,1500,650);
        c.font = '56px Arial';
        c.fillStyle = 'black';
        rows.forEach((row,i) => c.fillText(row,70,120+120*i));
      },rows);
    } else await page.setContent('<main style="font: 24px/2 Arial">' + rows.join('<br>') + '</main>');
    slips.push((await page.pdf({ width: '800px', height: '450px', printBackground: true })).toString('base64'));
  }
  await page.goto(origin + '/README.md');
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('./sw.js');
    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) => setTimeout(() => reject(Error('Cache-installation afbrudt')), 45000))
    ]);
  });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  // Import the reader and both workers for the first time *after* disconnection.
  await page.context().setOffline(true);
  const result = await page.evaluate(async data => {
    const { extractPdf, pdfText } = await import('./pdf-reader.js');
    const { parseSchedule } = await import('./schedule-parser.js');
    const file = new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], 'synthetic.pdf', { type: 'application/pdf' });
    const parsed = await extractPdf(file, { ocr: 'auto' });
    return { text: pdfText(parsed), ocr: parsed.pages[0].ocr, candidates: parseSchedule(parsed).candidates };
  }, data.toString('base64'));
  console.log(result.text);
  assert.equal(result.ocr, true);
  assert.match(result.text, /Uge 53 2026/);
  assert.deepEqual(result.candidates.map(c => [c.date, c.person, c.needsReview]), [
    ['2027-01-01', 'Malene', true], ['2027-01-02', 'Signe', true], ['2027-01-03', 'Mona', true]
  ]);
  assert.deepEqual(external, []);
  const checkedSlips = await page.evaluate(async buffers => {
    const { extractPdf, pdfText } = await import('./pdf-reader.js');
    const { readSlip } = await import('./payroll-review.js');
    const out = [];
    for (const data of buffers) {
      const file = new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], 'synthetic-slip.pdf', { type: 'application/pdf' });
      const parsed = await extractPdf(file, { ocr: 'auto' });
      out.push({ ocr: Boolean(parsed.pages[0].ocr), ...readSlip(pdfText(parsed)) });
    }
    return out;
  }, slips);
  for (const [index, result] of checkedSlips.entries()) {
    console.log(index ? 'Skannet lønseddel' : 'Tekstlønseddel', result);
    assert.equal(result.ocr, index === 1);
    assert.deepEqual(result.fields, { grossPay: 12345.67, netPay: 8901.23, baseHours: 74.5 });
    assert.equal(result.unknown.length, 1);
    assert.match(result.unknown[0], /432,10/);
  }
  // Test through a new offline page in an isolated profile, with a mobile viewport.
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(origin + '/index.html#planimport', { waitUntil: 'commit' });
  const overflows = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth ||
    (document.querySelector('#editor[open] .dialog-body')?.scrollWidth || 0) > innerWidth);
  await page.locator('[data-schedule-action="period"]').click();
  console.log('Periode åbnet offline');
  assert.equal(await overflows(), false);
  await page.locator('#editor [name="title"]').fill('Prøvekørsel');
  await page.locator('#editor [name="from"]').fill('2026-12-19');
  await page.locator('#editor [name="to"]').fill('2026-12-23');
  await page.locator('#editor [name="start"]').fill('06:00');
  await page.locator('#editor [name="end"]').fill('15:45');
  await page.locator('#editor [name="pause"]').fill('30');
  await page.locator('#modal-form button[type=submit]').click();
  await page.locator('#period-count').waitFor();
  console.log('Datoer klar');
  assert.equal(await page.locator('.schedule-period-day').count(), 5);
  assert.equal(await overflows(), false);
  await page.locator('#editor [name="kind1"]').selectOption('weeklyOff');
  await page.locator('#editor [name="scheme2"]').selectOption('4');
  await page.locator('#modal-form button[type=submit]').click();
  await page.locator('#period-count').waitFor({ state: 'detached' });
  console.log('Periode gemt');
  await page.locator('#collection-file').setInputFiles({
    name: 'test.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({format:'collection-proposals-v1',title:'Fiktiv tømmeplan',rows:[
      {originalCollectionDate:'2028-03-06',date:'2028-03-04',weekday:6},
      {originalCollectionDate:'2028-03-07',date:'2027-03-05',weekday:7,suggestedDate:'2028-03-05'}
    ]}))
  });
  await page.locator('#modal-form button[type=submit]').click();
  assert.equal(await page.locator('#editor [name="kind0"]').inputValue(), 'skip');
  assert.equal(await page.locator('#editor [name="actual1"]').inputValue(), '');
  assert.equal(await page.locator('#editor input[type=time]').count(), 0);
  assert.equal(await overflows(), false);
  await page.locator('#editor [name="kind0"]').selectOption('notice');
  await page.locator('#editor [name="kind1"]').selectOption('notice');
  await page.locator('#modal-form button[type=submit]').click();
  await page.locator('#form-errors:not([hidden])').waitFor();
  await page.locator('#editor [name="actual1"]').fill('2028-03-05');
  await page.locator('#editor [name="confirm1"]').check();
  await page.locator('#modal-form button[type=submit]').click();
  await page.locator('#period-count').waitFor({ state: 'detached' });
  console.log('Afklaring af tømmedage kontrolleret');
  await page.reload({ waitUntil: 'commit' });
  await page.locator('[data-schedule-action=period]').waitFor();
  await page.evaluate(() => { location.hash = 'kalender'; });
  await page.locator('table strong').filter({ hasText: 'Prøvekørsel' }).first().waitFor();
  assert.equal(await page.locator('table strong').filter({ hasText: 'Prøvekørsel' }).count(), 5);
  assert.equal(await page.locator('table strong').filter({ hasText: 'Fiktiv tømmeplan' }).count(), 2);
  assert.deepEqual(external, []);
  console.log('Dansk OCR og weekendkolonner kontrolleret lokalt uden eksterne kald.');
} finally {
  await browser?.close();
  server.kill();
}
