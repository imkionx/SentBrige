const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { readFileSync, mkdtempSync, mkdirSync, rmSync } = require('node:fs');
const { resolve, join, dirname } = require('node:path');
const { execFileSync } = require('node:child_process');

const script = process.argv.includes('--preview')
  ? execFileSync(process.execPath, ['scripts/build.mjs', '--stdout'], { encoding: 'utf8' })
  : readFileSync('dist/SentBrige.user.js', 'utf8');

(async () => {
  const work = resolve('.work');
  mkdirSync(work, {recursive:true});
  const profile = mkdtempSync(join(work, 'switch-test-'));
  const launch = () => chromium.launchPersistentContext(profile, {
    channel: process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
    headless: true
  });
  let context;
  try {
    context = await launch();
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      const title = url.pathname === '/zh' ? '繁體文章 | English News' : url.pathname === '/en' ? 'Today' : '';
      route.fulfill({ contentType: 'text/html;charset=utf-8', body: '<html lang="en"><title>' + title +
        '</title><body><p>Software still starts with you.</p></body></html>' });
    });
    await page.addInitScript(() => {
      const attach = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function () { return attach.call(this, {mode:'open'}); };
      window.commands = [];
      window.calls = [];
      window.GM_registerMenuCommand = (_, fn) => commands.push(fn);
      window.GM_getValue = key => JSON.parse(localStorage.getItem(key)) ||
        { service: 'custom', accounts: { custom: { url: 'https://example.invalid/', key:'test' } } };
      window.GM_setValue = (key, v) => localStorage.setItem(key, JSON.stringify(v));
      window.GM_xmlhttpRequest = req => {
        const {texts} = JSON.parse(req.data);
        calls.push(...texts);
        const responseText = JSON.stringify({translations: texts.map(() => '软件仍然从你开始。')});
        const timer = setTimeout(() => req.onload({status:200, responseText}), 15);
        return {abort:() => clearTimeout(timer)};
      };
    });
    const visit = async path => {
      await page.goto(path.startsWith('http') ? path : 'https://test.invalid' + path);
      await page.addScriptTag({content:script});
    };
    const enabled = async () => {
      await page.waitForSelector('p jq-translation');
      assert.equal(await page.locator('p jq-translation').count(), 1);
      assert.equal(await page.locator('.badge').getAttribute('data-state'),'on');
    };
    const disabled = async (count = 0) => {
      await page.waitForSelector('.badge[data-state=off]');
      await page.waitForTimeout(230);
      assert.equal(await page.locator('jq-translation').count(), 0);
      assert.equal(await page.evaluate(() => calls.length), count);
    };
    const toggle = () => page.evaluate(() => commands[1]());
    await visit('/en');
    await enabled();
    await page.evaluate(() => { document.title = '首页'; });
    await disabled(1);
    await page.locator('.badge').click();
    await page.getByRole('switch',{name:'本站中文页双语'}).click();
    await enabled();
    await page.evaluate(() => { history.pushState({}, '', '/zh'); document.title = '另一页'; });
    await enabled();
    await page.reload();
    await page.addScriptTag({content:script});
    await enabled();
    await page.evaluate(() => { document.querySelector('title').firstChild.data = 'A new article'; });
    await enabled();
    await toggle();
    await disabled(2);
    await visit('/zh');
    await enabled();
    await toggle();
    await disabled(1);
    await visit('/zh');
    await disabled();
    await visit('/en');
    await disabled();
    await toggle();
    await enabled();
    await visit('/zh');
    await disabled();
    await visit('/en');
    await enabled();
    assert.equal(await page.evaluate(() => GM_getValue('juqiao:v1:' + location.origin).accounts.custom.key), 'test');
    await visit('/zh');
    await toggle();
    await enabled();
    const checkSavedState = async () => {
      const tab = await context.newPage();
      tab.on('pageerror', error => errors.push(error.message));
      await tab.route('**/*', route => route.fulfill({contentType:'text/html;charset=utf-8',
        body:'<html lang="en"><title>新标签</title><p>Test page.</p></html>'}));
      await tab.addInitScript(() => {
        window.GM_getValue = key => JSON.parse(localStorage.getItem(key));
        window.GM_registerMenuCommand = () => {};
        window.GM_xmlhttpRequest = req => {
          setTimeout(() => req.onload({status:200, responseText:'{"translations":["测试页面。"]}'}), 10);
          return { abort() {} };
        };
      });
      await tab.goto('https://test.invalid/second');
      await tab.addScriptTag({content:script});
      await tab.waitForSelector('p jq-translation', {timeout:6000});
      assert.equal(await tab.locator('p jq-translation').innerText(), '测试页面。');
      await tab.close();
    };
    await checkSavedState();
    await visit('https://different.invalid/zh');
    await disabled();
    await visit('http://test.invalid/');
    await enabled();
    await context.close();
    context = await launch();
    await checkSavedState();
    assert.deepEqual(errors, []);
    console.log('Defaults, Chinese opt-in, reload, tabs, sites, SPA changes and full browser restart passed.');
  } finally {
    await context?.close();
    if (dirname(profile) === work && profile.startsWith(join(work,'switch-test-')))
      rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
