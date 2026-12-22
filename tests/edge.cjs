const { chromium } = require('playwright');
const http = require('node:http');
const path = require('node:path');
const assert = require('node:assert/strict');
const { mkdirSync, readFileSync } = require('node:fs');

// Opt-in integration test. Edge downloads the real en → zh-Hans model into this test profile.
(async () => {
  mkdirSync('.work', { recursive: true });
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html;charset=utf-8');
    res.end('<html lang="en"><style>body{font:26px/1.65 Georgia;max-width:660px;margin:80px auto}p{margin:30px 0}</style>' +
      '<p>We discover new worlds through <em>books</em>. Reading helps us understand each other.</p>' +
      '<p>In the morning, the <a href="#garden">garden</a> is full of light.</p></html>');
  }).listen(0, '127.0.0.1');
  let context;
  try {
    context = await chromium.launchPersistentContext(path.resolve('.work/edge-test'), {
      channel: 'msedge', headless: true,
      ignoreDefaultArgs: ['--disable-component-update', '--disable-background-networking']
    });
    const page = context.pages()[0];
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.on('console', m => console.log(m.text()));
    await page.goto('http://127.0.0.1:' + server.address().port);
    function mockManager() {
      window.GM_getValue = () => ({});
      window.GM_setValue = () => {};
      window.GM_registerMenuCommand = () => {};
      window.GM_xmlhttpRequest = () => { throw Error('Unexpected network request'); };
      // Test instrumentation exposes only the test page's settings panel to Playwright.
      const attach = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function () { return attach.call(this, { mode: 'open' }); };
    }
    await page.waitForFunction(async () => await Translator.availability({sourceLanguage:'en',targetLanguage:'zh-Hans'}) !== 'unavailable',
      null, { timeout: 35000 });
    // Exercise the distribution inside an isolated execution context on our own test page.
    const cdp = await context.newCDPSession(page);
    const { frameTree } = await cdp.send('Page.getFrameTree');
    const { executionContextId } = await cdp.send('Page.createIsolatedWorld', {
      frameId: frameTree.frame.id, worldName: 'sentbrige-test'
    });
    const evaluation = await cdp.send('Runtime.evaluate', {
      contextId: executionContextId,
      expression: '(' + mockManager + ')();\n' + readFileSync('dist/SentBrige.user.js','utf8')
    });
    if (evaluation.exceptionDetails) throw Error(evaluation.exceptionDetails.exception?.description || 'Evaluation failed');
    await page.locator('.badge').click();
    await page.screenshot({ path: '.work/edge-settings.png' });
    await page.locator('.primary').click();
    await page.waitForFunction(() => document.querySelectorAll('jq-translation').length === 3 ||
      document.querySelector('jq-reader-ui').shadowRoot.querySelector('.badge').dataset.state === 'error',
      null, { timeout: 240000 });
    console.log(await page.locator('.badge').getAttribute('title'));
    console.log(await page.locator('p').allTextContents());
    assert.equal(await page.locator('jq-translation').count(), 3);
    assert.match((await page.locator('jq-translation').first().innerText()), /\p{Script=Han}/u);
    await page.locator('em').hover();
    await page.waitForTimeout(200);
    await page.screenshot({ path: '.work/edge-result.png' });
    assert.ok(await page.locator('.overlay path').count() > 0);
    await page.locator('.badge').click();
    if (process.argv.includes('--preview')) await page.locator('.panel').screenshot({ path: 'docs/panel.png' });
    await page.getByRole('button', { name: '显示样式' }).click();
    await page.screenshot({ path: '.work/edge-style.png' });
    await page.getByRole('switch').click();
    assert.equal(await page.locator('p').first().textContent(), 'We discover new worlds through books. Reading helps us understand each other.');
    assert.deepEqual(errors, []);
    console.log('Real Edge translation, highlighting, hover and restoration passed.');
  } finally {
    await context?.close();
    server.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
