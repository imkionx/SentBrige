const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined) });
  try {
    const page = await browser.newPage({ viewport: { width: 1140, height: 800 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      const attach = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function () { return attach.call(this, { mode:'open' }); };
    });
    await page.goto(pathToFileURL(resolve('docs/demo.html')).href);
    assert.equal(await page.locator('.brand span').textContent(), '句桥 SentBrige');
    await page.waitForFunction(() => document.querySelectorAll('jq-translation').length === 4);
    await page.locator('em').hover();
    await page.waitForFunction(() => [...CSS.highlights].some(([k, v]) => k.endsWith('-on') && v.size === 3));
    if (process.argv.includes('--preview')) await page.screenshot({ path: 'docs/preview.png' });
    await page.locator('#append').click();
    await page.waitForFunction(() => document.querySelectorAll('jq-translation').length === 6);
    await page.locator('#append').click();
    await page.waitForFunction(() => document.querySelectorAll('jq-translation').length === 4);
    await page.setViewportSize({ width: 375, height: 800 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator('.badge').click();
    const title = page.locator('.panel .title');
    assert.equal(await title.textContent(), '句桥 SentBrige');
    assert.ok(await title.evaluate(el => el.scrollWidth <= el.clientWidth &&
      el.offsetHeight <= Math.ceil(parseFloat(getComputedStyle(el).lineHeight))));
    assert.deepEqual(errors, []);
    console.log('Offline demo passed.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
