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
    await page.evaluate(() => { window.modelOriginal = Object.getOwnPropertyDescriptor(window, 'Translator'); window.modelCalls = []; Object.defineProperty(window, 'Translator', { configurable: true, value: { availability: async ({ sourceLanguage, targetLanguage }) => sourceLanguage === 'zh-Hans' && ['en', 'ja'].includes(targetLanguage) ? 'downloadable' : 'available', create: async ({ sourceLanguage, targetLanguage }) => { window.modelCalls.push([sourceLanguage, targetLanguage]); return { destroy() {} }; } } }); });
    await page.getByRole('button', { name: '模型管理', exact: true }).click();
  await page.getByRole('button', { name: '启用/下载', exact: true }).first().click();
  await page.getByText(/本站已启用：/).waitFor();
  assert.deepEqual(await page.evaluate(() => window.modelCalls), [['zh-Hans', 'en']]);
  await page.getByRole('button', { name: '启用/下载', exact: true }).first().click();
  await page.getByRole('button', { name: '启用/下载', exact: true }).waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(() => window.modelCalls), [['zh-Hans', 'en'], ['zh-Hans', 'ja']]);
  assert.equal(await page.getByRole('button', { name: '下载全部翻译模型', exact: true }).count(), 0);
    await page.evaluate(() => { if (window.modelOriginal) Object.defineProperty(window, 'Translator', window.modelOriginal); else delete window.Translator; });
    await page.getByRole('button', { name: '翻译设置', exact: true }).click();
    assert.equal(await page.locator('.panel .title').textContent(), '句桥 SentBrige');
    assert.equal(await page.locator('.panel').getAttribute('aria-label'), '句桥 SentBrige · 双语阅读设置');
    assert.equal(await page.locator('input[type=password]').inputValue(),'');
    await page.getByRole('button', { name: '开启本站双语', exact: true }).click();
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

    // No site selectors. Exercise roots present at insertion, a later upgrade,
    // replies added to an existing root and cleanup when a thread is recycled.
    await page.evaluate(() => {
      window.thread = document.createElement('section');
      thread.id = 'thread';
      thread.textContent = 'Excluded unassigned text.';
      const outer = thread.attachShadow({mode:'open'});
      outer.innerHTML = '<article></article><late-reply></late-reply>';
      window.inner = outer.querySelector('article').attachShadow({mode:'open'});
      window.siteSheet = new CSSStyleSheet();
      inner.adoptedStyleSheets = [siteSheet];
      inner.innerHTML = '<p id="message">Turn the <b>light</b> off.</p>' +
        '<pre>Excluded code.</pre><div contenteditable>Excluded draft.</div>';
      document.body.prepend(thread);
    });
    const message = page.locator('#message jq-translation');
    await message.waitFor();
    assert.ok(await message.evaluate(line => getComputedStyle(line).display === 'block' &&
      line.getBoundingClientRect().top >= line.parentElement.querySelector('b').getBoundingClientRect().bottom));
    for (const [selector, word] of [['#message','off'], ['#message jq-translation','关掉']]) {
      await hover(selector,word);
      await page.waitForFunction(() => document.querySelector('jq-reader-ui').shadowRoot.querySelectorAll('.overlay path').length === 2);
      await page.mouse.move(5,5);
      await page.waitForFunction(() => !document.querySelector('jq-reader-ui').shadowRoot.querySelector('.overlay path'));
    }
    await page.evaluate(() => {
      customElements.define('late-reply', class extends HTMLElement {
        constructor() {
          super();
          this.attachShadow({mode:'open'}).append('New reply.');
        }
      });
      const reply = document.createElement('section');
      inner.append(reply);
      reply.attachShadow({mode:'open'}).innerHTML = '<p id="reply">First draft.</p>';
    });
    await page.locator('late-reply jq-translation').waitFor();
    await page.locator('late-reply').evaluate(el => { el.shadowRoot.firstChild.data = 'Edited reply.'; });
    await page.locator('late-reply jq-translation').filter({hasText:'Edited reply.'}).waitFor();
    await page.locator('#reply jq-translation').waitFor();
    await page.locator('#reply').evaluate(p => { p.firstChild.data = 'Updated reply.'; });
    await page.locator('#reply jq-translation').filter({hasText:'Updated reply.'}).waitFor();
    assert.equal(await page.locator('#thread jq-translation').count(),3);
    await page.evaluate(() => { thread.translate = false; });
    await page.locator('#thread jq-translation').first().waitFor({ state:'detached' });
    await page.evaluate(() => { thread.translate = true; });
    await message.waitFor();
    await page.evaluate(() => thread.remove());
    await page.waitForFunction(() => !inner.querySelector('jq-translation') &&
      inner.adoptedStyleSheets.length === 1 && inner.adoptedStyleSheets[0] === siteSheet);
    await page.evaluate(() => document.body.prepend(thread));
    await message.waitFor();
    await page.locator('#reply jq-translation').waitFor();
    await page.locator('late-reply jq-translation').waitFor();
    assert.equal(await page.locator('#thread jq-translation').count(),3);
    await page.evaluate(() => thread.remove());

    // An isolated userscript world may have no custom element registry.
    await page.evaluate(() => {
      window.registryDescriptor = Object.getOwnPropertyDescriptor(window, 'customElements');
      Object.defineProperty(window, 'customElements', {configurable:true, value:null});
      const box = document.createElement('section');
      box.id = 'isolated';
      box.innerHTML = '<pending-item></pending-item><p>After unknown component.</p>';
      document.body.prepend(box);
    });
    await waitLines('#isolated p');
    await page.locator('pending-item').evaluate(host => {
      host.attachShadow({mode:'open'}).innerHTML = '<p>Late content.</p>';
    });
    await page.locator('pending-item jq-translation').waitFor();
    await page.evaluate(() => {
      Object.defineProperty(window, 'customElements', window.registryDescriptor);
      document.querySelector('#isolated').remove();
    });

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
        '#video-title,#clamp-control{position:fixed;top:0;right:0;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:1;overflow:hidden;width:160px}#clamp-control{right:200px}#video-title.ytd-video-renderer{max-height:32px}' +
        '.ytLockupMetadataViewModelTitle{position:fixed;top:100px;right:0;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;max-height:32px;overflow:hidden;width:160px;line-height:16px}#youtube-control{right:200px}' +
        '#generic-snippet,#generic-control {position:fixed;bottom:0;right:0}' +
        '</style>' +
        '<h1 id="title" aria-label="Do not translate attributes"><span class="line" aria-hidden="true">' +
        '<b>Software</b> <b>still</b> <b>starts</b></span><span class="line" aria-hidden="true">' +
        '<b>with</b> <b>you</b></span></h1>' +
        '<h3><a id="video-title" class="ytd-video-renderer" href="#"><yt-formatted-string>A long video title that should be fully visible after translation</yt-formatted-string></a></h3>' +
        '<h3><a id="youtube-title" class="ytLockupMetadataViewModelTitle" href="#">A long YouTube video title that should be fully visible after translation</a></h3>' +
        '<h3><a id="youtube-control" class="ytLockupMetadataViewModelTitle" translate="no" href="#">An untranslated YouTube title that should remain clamped to two lines</a></h3>' +
        '<h3 id="clamp-control" translate="no">An untranslated title that should remain clamped to one line</h3>' +
        '<div id="generic-snippet" style="display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;max-height:36px;overflow:hidden;width:160px">A long video description that should become fully visible after translation.</div>' +
        '<div id="generic-control" translate="no" style="display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;max-height:36px;overflow:hidden;width:160px">An untranslated description retains its original layout.</div>' +
        '<div style="display:flex"><a id="compact-link" href="#" style="display:block;width:60px;height:24px;overflow:hidden">Compact label</a><span translate="no">Neighbor</span></div>' +
        '<div><a id="wide-link" href="#" style="display:block;width:180px;height:32px;line-height:32px">Wide label</a><span id="after-wide" translate="no">Next</span></div>' +
        '<h3 id="fixed-title" style="width:160px;height:36px;overflow:hidden"><a href="#"><span>A longer card title to translate</span><span translate="no">!</span></a></h3>' +
        '<h3 id="fixed-control" translate="no" style="width:160px;height:36px;overflow:hidden">A control title</h3>' +
        '<h2 id="break">Build<br>together</h2>' +
        '<p id="aria" aria-hidden="true">Visually present.</p>' +
        '<div id="fade"><p>Fades into view.</p></div><p id="transition">Transitions into view.</p>' +
        '<h2 id="partial">First <span>and last</span></h2>' +
        '<p id="narrow">Small screen.</p>' +
        '<div id="nav-grid" style="display:grid;width:320px;height:48px;grid-template-columns:repeat(4,80px);grid-template-rows:repeat(2,24px);grid-auto-flow:column"><a id="nav-one" href="#">First item</a><a href="#">Second item</a><a href="#">Third item</a><a href="#">Fourth item</a><a href="#">Fifth item</a><a href="#">Sixth item</a><a href="#">Seventh item</a><a href="#">Eighth item</a></div><p id="after-grid">After grid</p>' +
        '<div id="excluded" aria-hidden="true"><span style="opacity:0">Transparent.</span>' +
        '<span style="visibility:hidden">Invisible.</span><i style="display:none">Hidden.</i>' +
        '<p style="position:absolute;clip-path:inset(50%)">Clipped.</p><p translate="no">Excluded.</p></div>';
      document.body.prepend(demo);
    });
    await waitLines('#generic-snippet');
    await page.locator('#nav-grid').scrollIntoViewIfNeeded();
    await waitLines('#nav-one');
    assert.equal(await page.locator('#nav-grid').getAttribute('data-jq-reflow'), 'grid');
    assert.ok(await page.locator('#nav-one').evaluate(el => el.getBoundingClientRect().width >= 130 && el.querySelector('jq-translation').getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom + 1));
    assert.ok(await page.locator('#nav-grid').evaluate(el => el.getBoundingClientRect().bottom <= document.querySelector('#after-grid').getBoundingClientRect().top + 1));
    await page.locator('#compact-link').scrollIntoViewIfNeeded();
    await waitLines('#compact-link');
    assert.equal(await page.locator('#compact-link jq-translation').evaluate(el => getComputedStyle(el).display), 'block');
    assert.ok(await page.locator('#compact-link').evaluate(el => el.querySelector('jq-translation').getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom + 1));
    assert.equal(await page.locator('jq-reader-ui[data-jq-tip]').count(), 0);
    await page.locator('#wide-link').scrollIntoViewIfNeeded();
    await waitLines('#wide-link');
    assert.ok(await page.locator('#wide-link').evaluate(el => el.querySelector('jq-translation').getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom + 1 && el.getBoundingClientRect().bottom <= document.querySelector('#after-wide').getBoundingClientRect().top + 1));
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div id="floating-test" style="position:fixed;top:100px;right:0;width:180px;z-index:1000"><div id="floating-list" style="display:grid;grid-template-columns:1fr">' + '<a href="#" style="display:block;height:32px;line-height:32px">Menu item</a>'.repeat(30) + '</div></div>'));
    await waitLines('#floating-list a:first-child');
    await page.waitForFunction(() => document.querySelector('#floating-list').hasAttribute('data-jq-overlay'));
    assert.ok(await page.locator('#floating-list').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight - 7 && el.scrollHeight > el.clientHeight && getComputedStyle(el).overflowY === 'auto'));
    assert.ok(await page.locator('#floating-list a:first-child').evaluate(el => el.querySelector('jq-translation').getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom + 1 && el.getBoundingClientRect().bottom <= el.nextElementSibling.getBoundingClientRect().top + 1));
    await page.locator('#floating-list a:last-child').scrollIntoViewIfNeeded();
    await waitLines('#floating-list a:last-child');
    await page.locator('#floating-test').evaluate(el => el.remove());
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div id="narrow-float" style="position:fixed;top:100px;right:0;width:40px;z-index:1000"><button id="narrow-control" style="width:40px;display:flex;flex-direction:column"><span>Refresh items</span></button></div><button id="normal-control" style="width:40px">Other action</button>'));
    await waitLines('#narrow-control');
    await page.waitForFunction(() => document.querySelector('#narrow-control').hasAttribute('data-jq-float-control'));
    assert.ok(await page.locator('#narrow-control').evaluate(el => el.getBoundingClientRect().width >= 96 && el.getBoundingClientRect().right <= innerWidth - 7 && el.querySelector('jq-translation').getBoundingClientRect().width >= 60));
    await page.locator('#normal-control').scrollIntoViewIfNeeded();
    await waitLines('#normal-control');
    assert.equal(await page.locator('#normal-control').getAttribute('data-jq-float-control'), null);
    await page.locator('#narrow-float').evaluate(el => el.remove());
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div id="flow-test"><div id="flow-header" style="display:flex;align-items:center;height:36px"><div><span id="flow-text">This is a longer test sentence. Here is another sentence.</span></div></div><div id="flow-after">Next item</div></div>'));
    await page.locator('#flow-text').scrollIntoViewIfNeeded();
    await waitLines('#flow-text');
    await page.waitForFunction(() => document.querySelector('#flow-header').hasAttribute('data-jq-flow-expand'));
    assert.ok(await page.locator('#flow-text').evaluate(el => el.getBoundingClientRect().bottom <= document.querySelector('#flow-after').getBoundingClientRect().top + 1));
    await page.evaluate(() => document.querySelector('#flow-test').remove());

    // An application can bind events by walking server-rendered siblings
    // after window.load. Leave that subtree intact until it signals readiness.
    const initial = await page.evaluate(() => {
      scrollTo(0, 0);
      document.body.insertAdjacentHTML('afterbegin', `
        <section id="mount-test">
          <div data-server-rendered="true">
            <nav style="position:fixed;top:0;left:0;display:flex;width:100%;height:48px;z-index:5000">
              <a href="#" style="display:flex;align-items:center">Go</a>
              <a href="#" style="display:flex;align-items:center">Explore</a>
            </nav>
          </div>
          <p>Ready outside the application.</p>
        </section>`);
      const nav = document.querySelector('#mount-test nav');
      return { html:nav.innerHTML, width:nav.firstElementChild.getBoundingClientRect().width };
    });
    await waitLines('#mount-test p');
    await page.waitForTimeout(200);
    const nav = page.locator('#mount-test nav');
    assert.equal(await nav.innerHTML(), initial.html);
    await nav.evaluate(el => {
      el.firstElementChild.addEventListener('click', event => {
        event.preventDefault();
        el.dataset.clicked = 'yes';
      });
      el.parentElement.removeAttribute('data-server-rendered');
    });
    await waitLines('#mount-test nav', 2);
    const firstLink = nav.locator('a').first();
    assert.ok((await firstLink.boundingBox()).width <= initial.width + 1);
    await firstLink.locator('jq-translation').click();
    assert.equal(await nav.getAttribute('data-clicked'), 'yes');
    await page.locator('#mount-test').evaluate(el => el.remove());

    // A player prepares hidden comments and then reuses the same node for
    // another message. Neither the translation nor motion should resize it.
    const original = await page.evaluate(() => {
      const el = document.createElement('div');
      el.id = 'live-test';
      el.setAttribute('role', 'comment');
      el.style.cssText = 'position:absolute;top:20px;left:200px;display:flex;white-space:pre;' +
        'pointer-events:none;opacity:0;font:24px/28px Arial';
      el.textContent = 'Slow message';
      document.body.append(el);
      return [el.offsetWidth, el.offsetHeight];
    });
    const live = page.locator('#live-test');
    await page.waitForFunction(() => window.calls.includes('Slow message'));
    assert.deepEqual(await live.evaluate(el => [el.offsetWidth, el.offsetHeight]), original);
    const nextSize = await live.evaluate(el => {
      el.firstChild.data = 'Next message';
      el.style.opacity = '1';
      return [el.offsetWidth, el.offsetHeight];
    });
    await page.waitForFunction(() => document.querySelector('#live-test').dataset.jqTarget?.endsWith('Next message'));
    await live.evaluate(async el => {
      for (let i = 0; i < 18; i++) {
        el.style.transform = 'translateX(-' + i * 5 + 'px)';
        await new Promise(resolve => requestAnimationFrame(resolve));
        if (!el.dataset.jqTarget?.endsWith('Next message')) throw Error('Lost live translation');
      }
    });
    await page.waitForTimeout(500);
    assert.deepEqual(await live.evaluate(el => [el.offsetWidth, el.offsetHeight]), nextSize);
    assert.ok(await live.evaluate(el => el.childElementCount === 0 && el.textContent === 'Next message' &&
      getComputedStyle(el, '::before').content.includes('Next message') &&
      getComputedStyle(el, '::after').content.includes(el.dataset.jqTarget) &&
      el.dataset.jqTarget.endsWith('Next message') && getComputedStyle(el, '::after').opacity === '1'));
    assert.equal(await page.evaluate(() => window.calls.filter(t => t === 'Next message').length), 1);
    await live.evaluate(el => {
      window.removedLive = el;
      el.remove();
    });
    await page.waitForFunction(() => !window.removedLive.hasAttribute('data-jq-source'));
    await page.evaluate(() => { delete window.removedLive; });

    // Generic scrolling page. Multiple grid rows are initially clipped by the
    // site, with a separate fixed toolbar and a clickable item below the bar.
    await page.evaluate(() => {
      scrollTo(0, 0);
      document.body.insertAdjacentHTML('afterbegin', `
        <style id="bar-css">
          #dock {position:fixed;top:0;left:0;width:100%;z-index:1001}
          #dock.flow {position:static}
          #dock.pinned {position:sticky}
          #clip {max-height:44px;overflow:hidden;display:flex;padding:0 8px}
          #clip.open {max-height:230px}
          #tabs {display:grid;grid-template-columns:repeat(8, 1fr);grid-auto-rows:32px;gap:12px;width:100%;padding:6px 0}
          #tabs a {display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:1;overflow:hidden;
            height:32px;line-height:32px;text-align:center;font-size:15px}
          #bottom-bar {position:fixed;bottom:0;left:0;display:flex;width:100%;height:34px;z-index:1001}
          #bottom-bar button {display:flex;justify-content:center;align-items:center;width:25%;height:34px;padding:0}
          #click-target {position:fixed;top:35%;left:46%;z-index:1000}
        </style>
        <section id="dock"><div id="clip"><div id="tabs">
          <a href="#"><span>Topics</span></a><a href="#">New! Today.</a><a href="#">Top <b>rated</b></a>
          ${'<a href="#">World</a>'.repeat(29)}
        </div></div></section>
        <div id="bottom-bar" role="toolbar">${'<button>Settings</button>'.repeat(4)}</div>
        <button id="click-target" translate="no">Under the menu</button>`);
      document.querySelector('#click-target').onclick = () => { window.targetClicked = true; };
      window.tabElement = document.querySelector('#tabs a span');
      window.tabElement.onclick = e => { e.preventDefault(); window.tabClicked = true; };
    });
    const barReady = () => page.waitForFunction(() => document.querySelectorAll('#tabs jq-translation[data-jq-bar]').length >= 8);
    const checkRows = async selector => {
      const bounds = await page.locator(selector).evaluate(el => {
        const line = el.querySelector('jq-translation');
        const range = document.createRange();
        range.selectNodeContents(el.querySelector('jq-flex').firstChild);
        const source = range.getBoundingClientRect(), target = line.getBoundingClientRect(), item = el.getBoundingClientRect();
        return { top: source.top - item.top, separation: target.top - source.top,
          height: target.height, bottom: item.bottom - target.bottom, width: item.width - target.width };
      });
      assert.ok(bounds.top >= -2 && bounds.separation > 6 && bounds.height > 6 &&
        bounds.bottom >= -1 && bounds.width >= -1, selector + ' ' + JSON.stringify(bounds));
    };
    await barReady();
    await waitLines('#bottom-bar', 4);
    const dockHeight = () => page.locator('#dock').evaluate(el => el.offsetHeight);
    assert.equal(await dockHeight(), 44);
    assert.equal(await page.locator('#dock [data-jq-reflow], #dock [data-jq-flow-expand]').count(), 0);
    for (const selector of ['#tabs a:first-child', '#tabs a:nth-child(2)', '#tabs a:nth-child(3)', '#bottom-bar button:first-child']) {
      await checkRows(selector);
    }
    await page.locator('#tabs a:first-child span').click();
    await page.locator('#click-target').click();
    assert.ok(await page.evaluate(() => window.tabClicked && window.targetClicked));
    await page.locator('#clip').evaluate(el => el.classList.add('open'));
    await waitLines('#tabs', 32);
    assert.equal(await dockHeight(), 176);
    await checkRows('#tabs a:last-child');
    await page.locator('#clip').evaluate(el => el.classList.remove('open'));
    await page.mouse.wheel(0, 480);
    await page.waitForFunction(() => scrollY > 200);
    assert.equal(await dockHeight(), 44);
    await page.evaluate(() => { scrollTo(0, 0); document.querySelector('#dock').className = 'flow'; });
    await page.waitForFunction(() => document.querySelector('#tabs[data-jq-reflow="grid"]'));
    await page.locator('#dock').evaluate(el => el.className = 'pinned');
    await barReady();
    await page.waitForFunction(() => !document.querySelector('#tabs[data-jq-reflow]'));
    await page.mouse.wheel(0, 350);
    await page.waitForFunction(() => scrollY > 200 && document.querySelector('#dock').getBoundingClientRect().top === 0);
    assert.equal(await dockHeight(), 44);
    await checkRows('#tabs a:first-child');
    await page.evaluate(() => { window.previousLabel = document.querySelector('#tabs jq-flex'); });
    await page.setViewportSize({ width:760, height:600 });
    await page.waitForFunction(() => !window.previousLabel.isConnected);
    await barReady();
    await checkRows('#tabs a:first-child');
    assert.equal(await dockHeight(), 44);
    assert.ok(await page.evaluate(() => window.tabElement === document.querySelector('#tabs a span')));
    await page.evaluate(() => { window.tabElement.querySelector('jq-flex').firstChild.data = 'Travel'; });
    await page.waitForFunction(() => document.querySelector('#tabs jq-translation')?.textContent === 'zh-Hans Travel');
    await checkRows('#tabs a:first-child');
    await page.locator('#bottom-bar').evaluate(el => {
      el.style.display = 'block';
      el.innerHTML = '<a href="#">Help</a> <a href="#"><span>Overview</span></a> <a href="#">Details</a>';
    });
    await waitLines('#bottom-bar', 3);
    assert.equal(await page.locator('#bottom-bar a jq-translation[data-jq-bar]').count(), 3);
    assert.ok(await page.locator('#bottom-bar a').evaluateAll(links =>
      links.every(link => link.querySelector('jq-translation').getBoundingClientRect().bottom <= innerHeight + 1)));
    assert.equal(await page.locator('jq-reader-ui[data-jq-tip], #dock jq-flex jq-flex').count(), 0);
    await page.evaluate(() => {
      for (const id of ['dock','bottom-bar','click-target','bar-css']) document.getElementById(id).remove();
    });
    await page.setViewportSize({ width:1120, height:800 });

    await page.locator('#fixed-title').scrollIntoViewIfNeeded();
    await waitLines('#fixed-title');
    assert.equal(await page.locator('#fixed-title').evaluate(el => el.querySelector('jq-translation').getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom + 1), true);
    assert.equal(await page.locator('#fixed-control').evaluate(el => getComputedStyle(el).height), '36px');
    assert.equal(await page.locator('#generic-snippet').evaluate(el => getComputedStyle(el).maxHeight), 'none');
    assert.equal(await page.locator('#generic-snippet').evaluate(el => getComputedStyle(el).webkitLineClamp), 'none');
    assert.equal(await page.locator('#generic-snippet').evaluate(el => el.querySelector('jq-translation').getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom + 1), true);
    assert.equal(await page.locator('#generic-control').evaluate(el => getComputedStyle(el).maxHeight), '36px');
    await waitLines('#title');
    await waitLines('#video-title');
    assert.equal(await page.locator('#video-title > jq-translation').textContent(), 'zh-Hans A long video title that should be fully visible after translation');
    assert.equal(await page.locator('#video-title').evaluate(el => getComputedStyle(el).webkitLineClamp), 'none');
    assert.equal(await page.locator('#video-title').evaluate(el => getComputedStyle(el).maxHeight), 'none');
    assert.equal(await page.locator('#video-title').evaluate(el => el.querySelector('jq-translation').getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom + 1), true);
    assert.equal(await page.locator('#clamp-control').evaluate(el => getComputedStyle(el).webkitLineClamp), '1');
    await waitLines('#youtube-title');
    assert.equal(await page.locator('#youtube-title').evaluate(el => getComputedStyle(el).webkitLineClamp), 'none');
    assert.equal(await page.locator('#youtube-title').evaluate(el => getComputedStyle(el).maxHeight), 'none');
    assert.equal(await page.locator('#youtube-title').evaluate(el => el.querySelector('jq-translation').getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom + 1), true);
    assert.equal(await page.locator('#youtube-control').evaluate(el => getComputedStyle(el).webkitLineClamp), '2');
    assert.equal(await page.locator('#youtube-control').evaluate(el => getComputedStyle(el).maxHeight), '32px');
    await waitLines('#break');
    await waitLines('#aria');
    await page.locator('#aria').evaluate(el => { window.ariaLine = el.querySelector('jq-translation'); el.parentElement.setAttribute('aria-hidden', 'true'); });
    await page.waitForTimeout(500);
    assert.equal(await page.locator('#aria').evaluate(el => el.querySelector('jq-translation') === window.ariaLine), true);
    await page.locator('#aria').evaluate(el => { el.classList.add('cosmetic'); el.style.color = 'red'; });
    await page.waitForTimeout(500);
    assert.equal(await page.locator('#aria').evaluate(el => el.querySelector('jq-translation') === window.ariaLine), true);
  await page.evaluate(() => { const wrap = document.createElement('div'); wrap.id = 'mirror-fixture'; wrap.style.cssText = 'position:fixed;top:0;left:0;width:300px;height:60px'; wrap.innerHTML = '<div id="query-mirror" aria-hidden="true" style="position:absolute;top:0;left:0;width:180px;height:30px">search issues</div><div><input id="query-input" value="search issues" style="position:absolute;top:0;left:0;width:180px;height:30px;background:transparent"></div><div id="nearby-hidden" aria-hidden="true" style="position:absolute;top:35px;left:0">Visible label</div>'; document.body.append(wrap); });
  await waitLines('#nearby-hidden');
  await page.waitForTimeout(500);
  assert.equal(await page.locator('#query-mirror jq-translation').count(), 0);
  assert.equal(await page.locator('#query-input').inputValue(), 'search issues');
  await page.locator('#mirror-fixture').evaluate(el => el.remove());
    await page.evaluate(() => {
      const style = document.createElement('style');
      style.textContent = '#aria-reveal[aria-hidden="true"] { display: none; }';
      document.head.append(style);
      const container = document.createElement('div');
      container.id = 'aria-reveal';
      container.setAttribute('aria-hidden', 'true');
      container.innerHTML = '<p id="aria-reveal-text">Revealed content.</p>';
      container.style.cssText = 'position:fixed;top:0;left:0';
      document.body.append(container);
    });
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#aria-reveal-text jq-translation').count(), 0);
    await page.locator('#aria-reveal').evaluate(el => el.setAttribute('aria-hidden', 'false'));
    await waitLines('#aria-reveal-text');
    await page.evaluate(() => { window.scrollTo(0, 0); const nav = document.createElement('nav'); nav.id = 'bounded-nav'; nav.style.cssText = 'display:flex;max-height:48px;overflow:hidden;width:100%;font:16px/20px sans-serif'; nav.innerHTML = '<a href="#" style="display:block;padding:12px">Overview</a><a href="#" style="display:block;padding:12px">Details</a><a href="#" style="display:block;padding:12px">Options</a>'; document.body.prepend(nav); });
    await waitLines('#bounded-nav', 3);
    assert.equal(await page.locator('#bounded-nav').evaluate(nav => nav.getBoundingClientRect().height <= 49 && [...nav.querySelectorAll('jq-translation')].every(line => line.getBoundingClientRect().bottom <= nav.getBoundingClientRect().bottom + 1)), true);
    await page.locator('#bounded-nav').evaluate(nav => nav.remove());
    await page.evaluate(() => { const nav = document.createElement('nav'); nav.id = 'roomy-nav'; nav.style.cssText = 'display:flex;max-height:48px;overflow:hidden;width:100%'; nav.innerHTML = '<a style="height:32px;display:flex;align-items:center"><span style="font-size:14px;line-height:21px">Home</span></a>'; document.body.prepend(nav); });
    await waitLines('#roomy-nav', 1);
    assert.equal(await page.locator('#roomy-nav jq-flex').evaluate(el => parseFloat(getComputedStyle(el).fontSize) >= 12), true);
    assert.equal(await page.locator('#roomy-nav').evaluate(nav => { const line = nav.querySelector('jq-translation'); return line.getBoundingClientRect().bottom <= nav.getBoundingClientRect().bottom + 1; }), true);
    await page.locator('#roomy-nav').evaluate(nav => nav.remove());
    await waitLines('#partial');
    assert.equal(await page.locator('#title > jq-translation').textContent(),'zh-Hans Software still starts with you');
    assert.equal(await page.locator('#break > jq-translation').textContent(),'zh-Hans Build together');
    assert.equal(await page.locator('#fade jq-translation,#transition jq-translation,#narrow jq-translation').count(), 0);
    assert.equal(await page.locator('#partial jq-translation').textContent(),'zh-Hans First');
    await page.locator('#partial').scrollIntoViewIfNeeded();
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
    await page.locator('#hidden').scrollIntoViewIfNeeded();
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
    await page.locator('.primary:visible').click();
    await page.waitForTimeout(140);
    assert.equal(await page.evaluate(() => calls.length),beforeStyle);
    assert.ok(await page.evaluate(() => window.savedLine === document.querySelector('#sample jq-translation')));
    await page.locator('.badge').click();
    await page.getByLabel('目标语言').selectOption('fr');
    await page.locator('.primary:visible').click();
    await waitLines('#repeat');
    assert.equal(await page.locator('#repeat jq-translation').textContent(),'fr Go home!');
    assert.equal(await page.locator('#repeat jq-translation').getAttribute('lang'),'fr');
    await hover('#sample','Turn');
    await page.waitForFunction(() => [...CSS.highlights].some(([name,h]) => name.endsWith('-on') && h.size));
    assert.equal(await page.locator('.overlay path').count(),0);

    await page.evaluate(() => document.body.prepend(thread));
    await message.waitFor();
    await page.evaluate(() => { document.querySelector('#feed').textContent = 'Slow pending.'; });
    await page.waitForFunction(() => calls.includes('Slow pending.'));
    await page.evaluate(() => window.commands[1]());
    assert.ok(await page.evaluate(() => window.aborts > 0 && CSS.highlights.size === 0));
    assert.equal(await page.locator('jq-translation,jq-flex').count(),0);
    assert.ok(await page.evaluate(() => inner.adoptedStyleSheets.length === 1 && inner.adoptedStyleSheets[0] === siteSheet));
    await page.evaluate(() => thread.remove());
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
    await page.locator('.primary:visible').click();
    assert.equal(await page.evaluate(() => window.config.accounts.custom.key),'');
    await page.evaluate(() => window.commands[1]());
    assert.deepEqual(errors,[]);
    console.log('Browser passed. DOM, nested shadow roots, fixed and sticky bars, hover in both directions, lazy loading, changes, API errors, retry and cancellation.');
  } catch (error) {
    mkdirSync('.work',{recursive:true});
    await page.screenshot({ path:'.work/browser-failure.png' });
    console.error(errors, await page.evaluate(() => window.calls));
    throw error;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
