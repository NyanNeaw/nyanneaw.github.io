// iPhone-size screenshots of the app (Playwright Chromium, iPhone 15 emulation).
//   node shoot.cjs PHOTO1 OUTDIR [PHOTO2]
// PHOTO1 is the attached photo 1000025151.jpg (real); its EXIF has no time
// or tilt, so the time given with it (16 Sep 2025 21:21, UTC+7) is typed in.
const { chromium, devices } = require('playwright');
const [photo, out = '.', photo2] = process.argv.slice(2);
const URL = 'http://localhost:8765/star-nav/';
async function page(b, { scheme = 'light', lang = 'th' } = {}) {
  const ctx = await b.newContext({ ...devices['iPhone 15'], colorScheme: scheme, timezoneId: 'Asia/Bangkok', locale: 'en-GB' });   // en-GB: 24-hour date fields; the app's language comes from its own setting
  await ctx.addInitScript(l => { localStorage.setItem('starnav.lang', l); sessionStorage.clear(); }, lang);
  const p = await ctx.newPage();
  p.on('pageerror', e => console.log('pageerror', e.message));
  await p.goto(URL);
  await p.waitForFunction(() => document.querySelector('#state span').dataset.t === 'stReady', null, { timeout: 60000 });
  await p.waitForTimeout(600);
  return p;
}
const snap = (p, name) => p.screenshot({ path: `${out}/${name}.png` }).then(() => console.log('saved', name));
async function photoSolved(p, file = photo, time = '2025-09-16T21:21:00') {
  await p.click('[data-mode=photo]');
  await p.setInputFiles('#fileIn', file);
  await p.waitForSelector('#photoForm:not([hidden])');
  await p.$eval('#photoTime', (e, v) => { e.value = v; }, time);
  await p.fill('#photoTz', '7');
  await p.click('#solvePhotoBtn');
  await p.waitForFunction(() => document.querySelectorAll('#overlay circle').length > 10, null, { timeout: 60000 });
  await p.waitForTimeout(1500);
}
(async () => {
  const b = await chromium.launch();
  // 1. first screen
  let p = await page(b); await snap(p, '01-find-camera-light'); await p.context().close();
  // 2. real photo, light + dark + English
  for (const [scheme, lang, name] of [['light', 'th', '02-photo-real-light'], ['dark', 'th', '03-photo-real-dark'], ['light', 'en', '04-photo-real-en']]) {
    p = await page(b, { scheme, lang }); await photoSolved(p);
    await snap(p, name);
    if (name === '02-photo-real-light') { await p.evaluate(() => document.querySelector('.answercol').scrollIntoView()); await p.waitForTimeout(400); await snap(p, '02b-photo-real-answer'); }
    await p.context().close();
  }
  // 3. star angles, SIMULATED altitudes (what Loei would have measured)
  p = await page(b);
  const ex = await p.evaluate(() => window.__starnav.call('example'));
  await p.click('[data-mode=angles]'); await p.waitForTimeout(300);
  const st = ex.stars;   // the two-star pair
  await p.evaluate(({ st }) => {
    const rows = [...document.querySelectorAll('#aRows .arow')];
    const pick = (sel, name) => { const o = [...sel.options].find(o => o.textContent.startsWith(name)); if (o) sel.value = o.value; };
    pick(rows[0].children[0], st[0].name); rows[0].children[1].value = st[0].hApp.toFixed(2);
    pick(rows[1].children[0], st[1].name); rows[1].children[1].value = st[1].hApp.toFixed(2);
  }, { st });
  await p.$eval('#aTime', e => { e.value = '2025-09-16T21:21:00'; });
  await p.click('#aSolve'); await p.waitForTimeout(1500);
  await snap(p, '05-angles-simulated-input');
  await p.evaluate(() => document.querySelector('.p-dest').scrollIntoView());
  await p.selectOption('#destSel', '0'); await p.waitForTimeout(900);
  await snap(p, '06-destination');
  // 4. by hand (worked example, simulated data)
  await p.click('[data-page=hand]'); await p.waitForTimeout(1200);
  await snap(p, '07-hand-two-star');
  await p.click('[data-m=polaris]'); await p.waitForTimeout(900); await snap(p, '08-hand-polaris');
  await p.context().close();
  p = await page(b, { scheme: 'dark' }); await p.click('[data-page=hand]'); await p.waitForTimeout(1200); await snap(p, '09-hand-dark'); await p.context().close();
  // 5. simulator
  p = await page(b);
  await p.click('[data-page=sim]'); await p.waitForTimeout(300);
  await p.click('[data-s=hand]'); await p.waitForTimeout(300);
  await p.click('#simRun');
  await p.waitForFunction(() => !document.querySelector('#simRun').disabled, null, { timeout: 300000 });
  await p.waitForTimeout(600);
  await snap(p, '10-simulator-handheld');
  await p.context().close();
  // 6. photo 2 (real, 21:28), if given
  if (photo2) { p = await page(b); await photoSolved(p, photo2, '2025-09-16T21:28:00'); await snap(p, '11-photo2-real'); await p.context().close(); }
  await b.close();
})();
