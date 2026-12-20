const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 15'], deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  p.on('console', m => console.log('console', m.type(), m.text()));
  p.on('pageerror', e => console.log('pageerror', e.message));
  await p.goto('http://localhost:8765/star-nav/');
  await p.waitForFunction(() => document.querySelector('#state span').dataset.t === 'stReady', null, { timeout: 30000 }).catch(e => console.log('not ready'));
  console.log('state', await p.textContent('#state'));
  await p.screenshot({ path: process.argv[2] || 'smoke.png' });
  await b.close();
})();
