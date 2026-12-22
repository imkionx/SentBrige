const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

// Read-only replay of a locally saved GitHub homepage. Do not run page scripts,
// contact external sites or serve arbitrary files from the project.
async function replay(run) {
  const file = process.argv[2] || path.join('tests', fs.readdirSync('tests').find(n => /^GitHub.*\.html$/i.test(n)) || '');
  if (!fs.statSync(file).isFile()) throw Error('Pass the path of a locally saved GitHub homepage.');
  const folder = file.replace(/\.html$/i, '_files');
  const assets = new Map(fs.readdirSync(folder).filter(n => /\.(css|webp|png|jpg)$/i.test(n))
    .map(n => [n, path.join(folder, n)]));
  const html = fs.readFileSync(file, 'utf8');
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'none'; form-action 'none'; base-uri 'none'");
    if (req.url === '/') {
      res.setHeader('Content-Type','text/html;charset=utf-8');
      return res.end(html);
    }
    const asset = assets.get(decodeURIComponent(req.url.split('/').pop()));
    if (!asset) { res.writeHead(404); return res.end(); }
    res.setHeader('Content-Type', asset.endsWith('.css') ? 'text/css' : 'image/' + path.extname(asset).slice(1));
    res.end(fs.readFileSync(asset));
  }).listen(0, '127.0.0.1');
  let context;
  try {
    context = await chromium.launchPersistentContext(path.resolve('.work/edge-test'), {
      channel: 'msedge', headless: true, viewport: { width: 1440, height: 900 },
      ignoreDefaultArgs: ['--disable-component-update','--disable-background-networking']
    });
    const page = context.pages()[0];
    const base = 'http://127.0.0.1:' + server.address().port + '/';
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
    await page.goto(base);
    await run(page, context, errors);
  } finally {
    await context?.close();
    server.close();
  }
}

async function clean(page) {
  await page.evaluate(() => {
    document.querySelectorAll('jq-reader-ui,jq-translation[data-jq]').forEach(el => el.remove());
    document.querySelectorAll('jq-flex[data-jq]').forEach(el => el.replaceWith(...el.childNodes));
  });
}

async function install(page, context, script) {
  function mockManager() {
    window.GM_getValue = () => ({});
    window.GM_setValue = () => {};
    window.GM_registerMenuCommand = () => {};
    window.GM_xmlhttpRequest = () => { throw Error('Unexpected network request'); };
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function () { return attach.call(this, {mode:'open'}); };
  }
  const cdp = await context.newCDPSession(page);
  const { frameTree } = await cdp.send('Page.getFrameTree');
  const { executionContextId } = await cdp.send('Page.createIsolatedWorld', {
    frameId: frameTree.frame.id, worldName: 'sentbrige-github'
  });
  const evaluation = await cdp.send('Runtime.evaluate', {
    contextId: executionContextId,
    expression: '(' + mockManager + ')();\n' + script
  });
  if (evaluation.exceptionDetails) throw Error(evaluation.exceptionDetails.exception?.description || 'Evaluation failed');
}

async function settle(page) {
  await page.waitForTimeout(380);
  await page.waitForFunction(() => {
    const badge = document.querySelector('jq-reader-ui').shadowRoot.querySelector('.badge');
    return badge.dataset.state === 'error' || (badge.title.includes('已翻译') && !badge.title.includes('正在'));
  }, null, { timeout: 120000 });
  assert.equal(await page.locator('.badge').getAttribute('data-state'), 'on', await page.locator('.badge').getAttribute('title'));
}

async function accept(script, outputFolder) {
  const version = script.match(/^\/\/ @version\s+([\d.]+)/m)[1];
  await replay(async (page, context, errors) => {
    await clean(page);
    const heading = page.locator('h1');
    const original = await heading.innerHTML();
    const label = await heading.getAttribute('aria-label');
    const source = 'Software still starts with you';
    assert.equal(label.replace(/\s+/g, ' '), source);
    await install(page, context, script);
    await settle(page);
    const first = page.locator('h1 > jq-translation');
    assert.equal(await first.count(), 1);
    assert.equal(await heading.locator('jq-translation').count(), 1);
    assert.match(await first.innerText(), /软件/);
    assert.deepEqual(await heading.locator('.word').allTextContents(), source.split(' '));
    const line = await first.boundingBox();
    const lastWord = await heading.locator('.word').last().boundingBox();
    const cta = await page.getByText('Sign up for GitHub', {exact: false}).first().boundingBox();
    assert.ok(line.height && line.y >= lastWord.y + lastWord.height - 1 && line.y + line.height <= cta.y + 1,
      JSON.stringify({ line, lastWord, cta }));

    // Verify that the saved page's untouched word nodes and the new translation
    // both activate the overlay even though the original lines are aria-hidden.
    const pathCount = () => document.querySelector('jq-reader-ui').shadowRoot.querySelectorAll('.overlay path').length;
    const hover = async (loc, term) => {
      const xy = await loc.evaluate((el, term) => {
        const node = el.firstChild;
        const start = node.data.indexOf(term);
        const range = new Range();
        range.setStart(node, start);
        range.setEnd(node, start + term.length);
        const box = range.getBoundingClientRect();
        return [box.x + box.width / 2, box.y + box.height / 2];
      }, term);
      await page.mouse.move(...xy);
      await page.waitForFunction(pathCount, null, {timeout:3000});
    };
    for (const [i, word] of source.split(' ').entries()) {
      await hover(heading.locator('.word').nth(i), word);
      if (i === 0) {
        fs.mkdirSync(outputFolder, {recursive:true});
        await page.screenshot({path:path.join(outputFolder, 'github-v' + version + '.png')});
      }
      await page.mouse.move(15, 170);
      await page.waitForFunction(() => !document.querySelector('jq-reader-ui').shadowRoot.querySelector('.overlay path'));
    }
    await hover(first, '软件');
    await page.mouse.move(15, 170);
    for (let i = 1; i <= 40; i++) {
      await page.evaluate(y => scrollTo({top:y,behavior:'instant'}), i*770);
      await settle(page);
      if (await page.evaluate(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 1)) break;
      assert.ok(i < 40, 'Page did not reach the footer');
    }
    const pairs = await page.evaluate(() => Array.from(document.querySelectorAll('h1,h2,h3,[data-testid=TextCursorAnimation-text]'), el => {
      const copy = el.cloneNode(true);
      const translations = Array.from(copy.querySelectorAll('jq-translation'), t => {
        t.remove();
        return t.textContent;
      });
      const shown = node => node.checkVisibility({ checkOpacity:true, checkVisibilityCSS:true }) &&
        node.getBoundingClientRect().width > 1 && node.getBoundingClientRect().height > 1;
      return { source:copy.textContent.trim().replace(/\s+/g,' '), translations,
        visible:shown(el), rendered:Array.from(el.querySelectorAll('jq-translation')).filter(shown).length,
        width:el.getBoundingClientRect().width };
    }));
    for (const text of [source, 'Let Copilot handle the models', 'GitHub Platform',
      'More ways to use GitHub','Built with GitHub',"Join the world's largest developer community"]) {
      const pair = pairs.find(p => p.source === text);
      assert.equal(pair?.translations.length, 1, text);
      assert.equal(pair.rendered, 1, text);
      assert.match(pair.translations[0], /\p{Script=Han}/u);
      console.log(text, '→', pair.translations[0]);
    }
    assert.deepEqual(pairs.filter(p => p.width === 1 && p.translations.length), []);
    // The engine preserves the standalone brand "GitHub" verbatim.
    const titles = pairs.filter(p => p.visible && p.source !== 'GitHub');
    assert.deepEqual(titles.filter(p => !p.rendered), []);
    console.log(titles.length + ' visible headings and labels checked');
    await page.evaluate(() => scrollTo({top:0,behavior:'instant'}));
    await settle(page);
    assert.equal(await heading.locator('jq-translation').count(), 1);
    const count = await page.locator('jq-translation').count();
    assert.ok(count > 100, 'Unexpectedly low translation count ' + count);
    await page.locator('.badge').click();
    assert.ok((await page.locator('jq-reader-ui .sub').first().innerText()).includes('v' + version));
    await page.getByRole('switch', {name:'本站双语'}).click();
    assert.equal(await page.locator('jq-translation,jq-flex').count(), 0);
    assert.equal(await heading.innerHTML(), original);
    assert.equal(await heading.getAttribute('aria-label'), label);
    assert.deepEqual(errors, []);
    console.log('GitHub replay v' + version + ' passed | ' + count + ' lines | both hover directions | DOM restored');
  });
}
module.exports = { replay, clean, install, settle, accept };
if (require.main === module) {
  accept(fs.readFileSync('dist/SentBrige.user.js', 'utf8'), 'releases')
    .catch(e => { console.error(e); process.exitCode = 1; });
}
