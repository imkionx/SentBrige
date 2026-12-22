const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createInterface } = require('node:readline');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { version } = require('../package.json');

// Build the helper first with ./scripts/build-installer.ps1 -Test.
(async () => {
  const helper = spawn(resolve('.work/setup/InstallerTests.exe'), ['--serve'], {
    windowsHide: true, stdio: ['pipe', 'pipe', 'inherit']
  });
  const exit = once(helper, 'exit');
  const lines = createInterface({input: helper.stdout})[Symbol.asyncIterator]();
  let browser;
  try {
    const scriptUrl = (await lines.next()).value;
    const checkUrl = (await lines.next()).value;
    const permissionsUrl = (await lines.next()).value;
    assert.ok(scriptUrl.endsWith('/SentBrige.user.js'));
    const response = await fetch(scriptUrl);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^application\/javascript/);
    const script = await response.text();
    assert.equal(script, readFileSync('dist/SentBrige.user.js', 'utf8')
      .replace('// ==/UserScript==', '// @downloadURL  none\n// ==/UserScript=='));

    browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
    const page = await browser.newPage({viewport:{width:1000,height:680}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(permissionsUrl);
    assert.match(await page.title(), /^句桥 SentBrige · 扩展详情 [a-f0-9]{12}$/);
    assert.equal(await page.locator('code').textContent(), 'edge://extensions/?id=iikmkjmpaadaobahmlepeloendndfphd');
    await page.evaluate(script);
    assert.equal(await page.locator('jq-reader-ui').count(), 0, 'no reader or requests on transient installer tab');
    await page.goto(checkUrl);
    assert.equal(await page.title(), '句桥 SentBrige 安装验证');
    await page.locator('h1').filter({hasText:'暂未检测到句桥'}).waitFor({timeout:11000});
    assert.equal(await page.locator('a').first().evaluate(a => a.href), scriptUrl);
    await page.reload();
    await page.evaluate(() => document.body.append(document.createElement('jq-reader-ui')));
    await page.locator('h1').filter({hasText:'请更新句桥'}).waitFor({timeout:11000});
    await page.reload();
    function manager() {
      window.GM_getValue = () => ({});
      window.GM_registerMenuCommand = () => {};
      window.GM_setValue = () => { throw Error('Unexpected settings change'); };
      window.GM_xmlhttpRequest = () => { throw Error('Unexpected translation request'); };
    }
    const cdp = await page.context().newCDPSession(page);
    const {frameTree} = await cdp.send('Page.getFrameTree');
    const {executionContextId} = await cdp.send('Page.createIsolatedWorld', {
      frameId:frameTree.frame.id, worldName:'sentbrige-setup-test'
    });
    const result = await cdp.send('Runtime.evaluate', {
      contextId:executionContextId, expression:'(' + manager + ')();\n' + script
    });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || 'Script failed');
    await page.locator('h1.ok').filter({hasText:'句桥已运行'}).waitFor({timeout:5000});
    assert.equal(await page.locator('jq-reader-ui').getAttribute('data-version'),version);
    assert.equal(await page.locator('jq-translation').count(),0);
    assert.deepEqual(errors,[]);
    await page.screenshot({path:'.work/setup/check.png'});
    helper.stdin.end('\n');
    assert.equal((await exit)[0],0);
    console.log('Installer verification passed for missing, outdated and current versions. Receipt confirmed.');
  } finally {
    if (helper.exitCode === null) helper.kill();
    await browser?.close();
  }
})().catch(err => {console.error(err); process.exitCode=1;});
