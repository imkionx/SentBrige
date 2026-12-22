const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { mkdirSync } = require('node:fs');

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined) });
  const page = await browser.newPage({ viewport:{ width:1120,height:800 } });
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const waitLines = (selector, n = 1) => page.waitForFunction(([s,count]) =>
    document.querySelectorAll(s + ' jq-translation').length === count, [selector,n]);
  async function hover(selector, word) {
    const xy = await page.locator(selector).evaluate((el, value) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node; (node = walker.nextNode());) {
        const i = node.data.indexOf(value);
        if (i < 0) continue;
        const range = new Range();
        range.setStart(node,i);
        range.setEnd(node,i+value.length);
        const r = range.getBoundingClientRect();
        return [r.x + r.width/2, r.y + r.height/2];
      }
      throw Error('Missing word ' + value);
    },word);
    await page.mouse.move(...xy);
  }
  try {
    await page.setContent('<html lang="en"><style>body{font:20px/1.6 Georgia;margin:22px 90px}p{margin:12px 0}</style>' +
      '<p id="sample">Turn the <a href="#x">light</a> off. Go home!</p>' +
      '<p id="repeat">Go home!</p><p id="unsafe">Literal tags.</p>' +
      '<p id="hidden" hidden>Hidden until later.</p><div id="flex" style="display:flex">Flex item.</div>' +
      '<div id="skip"><code>Code.</code><span translate="no">Skip.</span>' +
      '<div contenteditable="true">Draft.</div><div style="display:none">Invisible.</div></div>' +
      '<div id="feed"></div><p id="far" style="margin-top:2000px">Far away.</p></html>');
    await page.evaluate(() => {
      window.original = document.querySelector('#sample').firstChild;
      window.link = document.querySelector('a');
      window.clicks = 0;
      link.addEventListener('click', e => { e.preventDefault(); window.clicks++; });
      window.calls = [];
      window.aborts = 0;
      window.commands = [];
      window.config = { enabled:false, service:'custom', accounts:{ custom:{ url:'https://fixture.invalid/',key:'example-key' } } };
      window.GM_getValue = () => window.config;
      window.GM_setValue = (key,v) => { window.config = v; };
      window.commandLabels = [];
      window.GM_registerMenuCommand = (label,fn) => {
        window.commandLabels.push(label);
        window.commands.push(fn);
      };
      window.GM_xmlhttpRequest = req => {
        const data = JSON.parse(req.data);
        window.calls.push(...data.texts);
        const translations = data.texts.map(s => {
          if (s === 'Turn the light off.') return { text:'关掉灯。', pairs:[
            {source:['Turn','off'],target:'关掉'}, {source:'the light',target:'灯'}
          ] };
          if (s === 'Literal tags.') return '<b>标签</b>';
          return data.target + ' ' + s;
        });
        const slow = data.texts.some(s => s.startsWith('Slow'));
        const timer = setTimeout(() => req.onload({
          status:window.simulateFailure ? 429 : 200, responseText:JSON.stringify({ translations })
        }),slow ? 480 : 8);
        return { abort:() => { clearTimeout(timer); window.aborts++; } };
      };
      const attach = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function () { return attach.call(this,{ mode:'open' }); };
    });
    const logs = [];
    page.on('console', message => logs.push(message.text()));
    await page.addScriptTag({ path:'dist/SentBrige.user.js' });
    assert.ok(logs.includes('[句桥 SentBrige] v' + require('../package.json').version));
    assert.deepEqual(await page.evaluate(() => window.commandLabels),
      ['句桥 SentBrige · 翻译与显示设置', '句桥 SentBrige · 切换双语']);
    assert.equal(await page.locator('jq-translation').count(),0);
    await page.locator('.badge').click();
    assert.equal(await page.locator('.panel .title').textContent(), '句桥 SentBrige');
    assert.equal(await page.locator('.panel').getAttribute('aria-label'), '句桥 SentBrige · 双语阅读设置');
    assert.equal(await page.locator('input[type=password]').inputValue(),'');
    await page.locator('.primary').click();
    await waitLines('#sample',2);
    await waitLines('#flex');
    await waitLines('#repeat');
    await waitLines('#unsafe');
    assert.equal(await page.locator('#unsafe b').count(),0);
    assert.equal(await page.locator('#unsafe jq-translation').textContent(),'<b>标签</b>');
    assert.equal(await page.locator('#skip jq-translation,#hidden jq-translation,#far jq-translation').count(),0);
    const calls = await page.evaluate(() => window.calls);
    assert.equal(calls.filter(t => t === 'Go home!').length,1);
    assert.equal(calls.length,4);
    assert.ok(await page.evaluate(() => document.querySelector('#sample').firstChild === original && document.querySelector('a') === link));
    await page.locator('a').click();
    assert.equal(await page.evaluate(() => window.clicks),1);

    for (const [selector,word] of [['#sample','off'], ['#sample jq-translation:first-of-type','关掉']]) {
      await hover(selector,word);
      await page.waitForFunction(() => document.querySelector('jq-reader-ui').shadowRoot.querySelectorAll('.overlay path').length === 2);
      const active = await page.evaluate(() => [...CSS.highlights].filter(([name,h]) => name.endsWith('-on') && h.size)
        .flatMap(([,h]) => [...h].map(r => r.toString())));
      assert.deepEqual(active,['Turn','off','关掉']);
      const colors = await page.locator('.overlay path').evaluateAll(paths => paths.map(p => p.getAttribute('stroke')));
      assert.equal(colors[0],colors[1]);
      await page.mouse.move(5,5);
      await page.waitForFunction(() => !document.querySelector('jq-reader-ui').shadowRoot.querySelector('.overlay path'));
    }

    await page.evaluate(() => {
      const demo = document.createElement('section');
      demo.id = 'visibility';
      demo.innerHTML = '<style>' +
        '#title .line{display:block} #title b{display:inline-block}' +
        '#fade,#partial span,#transition{opacity:0} #transition{transition:opacity .25s}' +
        '#visibility[data-show] #transition{opacity:1}' +
        '@keyframes reveal{from{opacity:0}to{opacity:1}}' +
        '#visibility[data-show] #fade,#visibility[data-show] #partial span{animation:reveal .3s forwards}' +
        '@media(min-width:1100px){#narrow{display:none}}' +
        '</style>' +
        '<h1 id="title" aria-label="Do not translate attributes"><span class="line" aria-hidden="true">' +
        '<b>Software</b> <b>still</b> <b>starts</b></span><span class="line" aria-hidden="true">' +
        '<b>with</b> <b>you</b></span></h1>' +
        '<h2 id="break">Build<br>together</h2>' +
        '<p id="aria" aria-hidden="true">Visually present.</p>' +
        '<div id="fade"><p>Fades into view.</p></div><p id="transition">Transitions into view.</p>' +
        '<h2 id="partial">First <span>and last</span></h2>' +
        '<p id="narrow">Small screen.</p>' +
        '<div id="excluded" aria-hidden="true"><span style="opacity:0">Transparent.</span>' +
        '<span style="visibility:hidden">Invisible.</span><i style="display:none">Hidden.</i>' +
        '<p style="position:absolute;clip-path:inset(50%)">Clipped.</p><p translate="no">Excluded.</p></div>';
      document.body.prepend(demo);
    });
    await waitLines('#title');
    await waitLines('#break');
    await waitLines('#aria');
    await waitLines('#partial');
    assert.equal(await page.locator('#title > jq-translation').textContent(),'zh-Hans Software still starts with you');
    assert.equal(await page.locator('#break > jq-translation').textContent(),'zh-Hans Build together');
    assert.equal(await page.locator('#fade jq-translation,#transition jq-translation,#narrow jq-translation').count(), 0);
    assert.equal(await page.locator('#partial jq-translation').textContent(),'zh-Hans First');
    await page.locator('#visibility').evaluate(el => el.dataset.show = '');
    await waitLines('#fade');
    await waitLines('#transition');
    await page.waitForFunction(() => document.querySelector('#partial jq-translation')?.textContent === 'zh-Hans First and last');
    await page.setViewportSize({width:1020,height:800});
    await waitLines('#narrow');
    assert.equal(await page.locator('#excluded jq-translation').count(), 0);
    const sent = await page.evaluate(() => window.calls);
    assert.deepEqual(sent.filter(t => /Software|^still$|^starts$|^with$|^you$/.test(t)), ['Software still starts with you']);
    assert.deepEqual(sent.filter(t => /Transparent|Invisible|Hidden|Clipped|Excluded|attributes/.test(t)), []);
    await page.setViewportSize({width:1120,height:800});
    await page.evaluate(() => {
      document.querySelector('#visibility').remove();
      document.querySelector('#hidden').hidden = false;
      document.querySelector('#feed').innerHTML = '<p>Slow original.</p>';
      document.body.classList.add('changed');
    });
    await waitLines('#hidden');
    await page.waitForFunction(() => calls.includes('Slow original.'));
    await page.evaluate(() => { document.querySelector('#feed p').firstChild.data = 'Fresh content. Another one.'; });
    await waitLines('#feed',2);
    await page.waitForTimeout(550);
    assert.ok(!(await page.locator('#feed').innerText()).includes('original'));
    assert.equal(await page.locator('jq-flex jq-flex').count(),0);
    assert.equal(await page.locator('#flex jq-translation').count(),1);
    await page.evaluate(() => { document.querySelector('#feed p').firstChild.data = 'Updated again.'; });
    await waitLines('#feed',1);
    assert.equal(await page.locator('#feed jq-translation').textContent(),'zh-Hans Updated again.');
    await page.locator('#far').scrollIntoViewIfNeeded();
    await waitLines('#far');
    await page.evaluate(() => window.scrollTo(0,0));
    await page.waitForFunction(() => !document.querySelector('jq-reader-ui').shadowRoot.querySelector('.badge').title.includes('正在翻译'));
    const beforeStyle = await page.evaluate(() => {
      window.savedLine = document.querySelector('#sample jq-translation');
      return calls.length;
    });
    await page.locator('.badge').click();
    await page.getByRole('button',{name:'显示样式'}).click();
    await page.getByLabel('悬停连线').uncheck();
    await page.getByLabel('配色').selectOption('soft');
    await page.locator('.primary').click();
    await page.waitForTimeout(140);
    assert.equal(await page.evaluate(() => calls.length),beforeStyle);
    assert.ok(await page.evaluate(() => window.savedLine === document.querySelector('#sample jq-translation')));
    await page.locator('.badge').click();
    await page.getByLabel('目标语言').selectOption('fr');
    await page.locator('.primary').click();
    await waitLines('#repeat');
    assert.equal(await page.locator('#repeat jq-translation').textContent(),'fr Go home!');
    assert.equal(await page.locator('#repeat jq-translation').getAttribute('lang'),'fr');
    await hover('#sample','Turn');
    await page.waitForFunction(() => [...CSS.highlights].some(([name,h]) => name.endsWith('-on') && h.size));
    assert.equal(await page.locator('.overlay path').count(),0);

    await page.evaluate(() => { document.querySelector('#feed').textContent = 'Slow pending.'; });
    await page.waitForFunction(() => calls.includes('Slow pending.'));
    await page.evaluate(() => window.commands[1]());
    assert.ok(await page.evaluate(() => window.aborts > 0 && CSS.highlights.size === 0));
    assert.equal(await page.locator('jq-translation,jq-flex').count(),0);
    assert.equal(await page.locator('#sample').innerHTML(),'Turn the <a href="#x">light</a> off. Go home!');
    assert.ok(await page.evaluate(() => link === document.querySelector('a') && original === document.querySelector('#sample').firstChild));

    await page.evaluate(() => {
      window.simulateFailure = true;
      document.querySelector('#feed').remove();
      window.commands[1]();
    });
    await page.locator('.toast').waitFor();
    assert.match(await page.locator('.toast').innerText(),/429/);
    await page.evaluate(() => { window.simulateFailure = false; });
    await page.locator('.toast button').click();
    await page.getByRole('button',{name:'重试'}).click();
    await waitLines('#sample',2);
    await page.locator('.badge').click();
    await page.getByLabel('完整接口地址').fill('https://new.invalid/');
    await page.locator('.primary').click();
    assert.equal(await page.evaluate(() => window.config.accounts.custom.key),'');
    await page.evaluate(() => window.commands[1]());
    assert.deepEqual(errors,[]);
    console.log('Browser passed. DOM, hover in both directions, lazy loading, changes, API errors, retry and cancellation.');
  } catch (error) {
    mkdirSync('.work',{recursive:true});
    await page.screenshot({ path:'.work/browser-failure.png' });
    console.error(errors, await page.evaluate(() => window.calls));
    throw error;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
