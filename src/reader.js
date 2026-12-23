import { normalizeRun, sentences, languageTag } from './text.js';
import { Markers } from './markers.js';
import { TranslationQueue } from './queue.js';

const OMIT = 'script,style,template,noscript,svg,math,canvas,video,audio,iframe,object,embed,pre,code,kbd,samp,rt,rp,' +
  'input,textarea,select,option,datalist,[hidden],[inert],[role="textbox"],' +
  '[contenteditable]:not([contenteditable="false"]),[translate="no"],.notranslate,jq-translation,jq-flex,jq-reader-ui';
const isLayout = display => /^(?:inline-)?(?:flex|grid)$/.test(display);
const isInline = display => display === 'inline' || display === 'contents' || display === 'ruby';
const HEADING = 'h1,h2,h3,h4,h5,h6,[role="heading"]';
const BAR = 'nav,header,footer,[role="navigation"],[role="menubar"],[role="toolbar"],[role="tablist"]';
const CONTROL = 'a,button,[role="button"],[role="menuitem"],[role="tab"]';
const SSR = '[data-server-rendered]:not([data-server-rendered="false"])';
const LIVE = '[role="comment"],[aria-live="polite"],[aria-live="assertive"]';
const REVEAL_EVENTS = ['animationend', 'animationcancel', 'transitionend', 'toggle', 'contentvisibilityautostatechange'];
const OBSERVE = {
  subtree: true, childList: true, characterData: true, attributes: true,
  attributeFilter: ['class', 'style', 'lang', 'hidden', 'open', 'role', 'aria-live', 'aria-hidden', 'translate', 'inert', 'contenteditable', 'data-server-rendered']
};

// Selectors and contains() stop at a shadow boundary. Inherit exclusions
// and language from hosts without combining sentences from different trees.
function hostOf(node) {
  const scope = node.getRootNode();
  return scope instanceof ShadowRoot ? scope.host : null;
}

function closestAcross(el, selector) {
  for (let n = el; n; n = hostOf(n)) {
    const match = n.closest(selector);
    if (match) return match;
  }
}

function containsAcross(el, node) {
  for (let n = node; n; n = hostOf(n)) if (el.contains(n)) return true;
  return false;
}

const asElement = node => node instanceof ShadowRoot ? node.host : node;
const outerParent = el => el.parentElement || hostOf(el);

// An animated title can consist of block lines containing inline-block words.
// Only combine presentation markup. Keep controls and separate layout items independent.
function simpleTitle(el) {
  return el?.matches(HEADING) && !isLayout(getComputedStyle(el).display) &&
    !el.querySelector('a,button,input,select,textarea,[role="button"],[contenteditable],ul,ol,table');
}

function rootOf(element) {
  const title = element?.closest(HEADING);
  if (simpleTitle(title)) return title;
  while (element && element !== document.body && isInline(getComputedStyle(element).display)) {
    if (!element.parentElement || isLayout(getComputedStyle(element.parentElement).display)) break;
    element = element.parentElement;
  }
  return element;
}

// Common off-screen reader labels are clipped to an empty rectangle while
// checkVisibility() still reports a rendered box.
function clipped(style) {
  return style.clipPath === 'inset(50%)' || style.clip === 'rect(0px, 0px, 0px, 0px)';
}

// Do not translate a visual mirror of an editable value, even when it is aria-hidden.
function inputMirror(el) {
  const mirror = closestAcross(el, '[aria-hidden="true"]');
  if (!mirror) return false;
  const source = mirror.textContent.replace(/\s+/g, ' ').trim();
  if (!source) return false;
  const a = mirror.getBoundingClientRect();
  for (let parent = mirror.parentElement, depth = 0; parent && depth < 2; parent = parent.parentElement, depth++) {
    for (const input of parent.querySelectorAll('input, textarea, [contenteditable]')) {
      if (mirror.contains(input)) continue;
      if (!('value' in input) && !input.isContentEditable) continue;
      const value = (input.value ?? input.textContent).replace(/\s+/g, ' ').trim();
      if (value !== source) continue;
      const b = input.getBoundingClientRect();
      if (a.width && a.height && b.width && b.height && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) return true;
    }
  }
  return false;
}
function visible(el) {
  if (!el?.isConnected || closestAcross(el, OMIT) || el.isContentEditable) return false;
  if (inputMirror(el)) return false;
  // aria-hidden affects assistive technology, not the visual rendering of a node.
  const style = getComputedStyle(el);
  if (clipped(style)) return false;
  if (el.checkVisibility && style.display !== 'contents') {
    // IntersectionObserver will wake off-screen content-visibility:auto sections.
    return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  }
  for (let n = el; n; n = outerParent(n)) {
    const style = getComputedStyle(n);
    if (style.display === 'none' || style.visibility !== 'visible' || style.opacity === '0') return false;
  }
  return true;
}

// Cosmetic class and style changes should not discard a valid translation.
function layoutState(root) { return JSON.stringify([root, ...root.querySelectorAll('*')].filter(el => !el.closest('jq-translation')).map(el => { const s = getComputedStyle(el); return [s.display, s.whiteSpace, visible(el)]; })); }
function collect(record, reader) {
  const { root } = record;
  const runs = [];
  const layout = isLayout(getComputedStyle(root).display);
  const title = simpleTitle(root);
  const preserve = !title && /pre|break-spaces/.test(getComputedStyle(root).whiteSpace);
  let raw = '', nodes = [];
  function flush() {
    if (raw.trim()) {
      const hint = closestAcross(nodes[0].node.parentElement || root, '[lang]')?.lang || document.documentElement.lang;
      const { text, boundaries } = normalizeRun(raw, preserve);
      let chunks = sentences(text, languageTag(hint));
      // Punctuation within a single menu label must not create extra rows.
      if (record.bar && chunks.length > 1 && text.length <= 1100) {
        const start = text.search(/\S/);
        chunks = [{ start, end: text.trimEnd().length, text: text.trim() }];
      }
      if (chunks.length) runs.push({ nodes, chunks, boundaries, hint, layout });
    }
    raw = '';
    nodes = [];
  }
  function walk(parent) {
    // A slot's fallback is hidden while it has assigned nodes.
    if (parent instanceof HTMLSlotElement && parent.assignedNodes().length) return;
    for (const child of parent.childNodes) {
      // Unassigned light DOM is not rendered.
      if (parent.shadowRoot && !child.assignedSlot) continue;
      if (child.nodeType === 3) {
        if (!child.data) continue;
        const start = raw.length;
        raw += child.data;
        nodes.push({ node: child, start, end: raw.length, snapshot: child.data });
        if (layout) flush();
      } else if (child.nodeType === 1 && parent instanceof ShadowRoot) {
        flush(); // Element children have their own records in this tree.
      } else if (child.nodeType === 1) {
        if (title && child.localName === 'br') { raw += ' '; continue; }
        if (child.matches(OMIT + ',br,hr,img') || layout || (child.matches(SSR) && reader.deferMount(child))) { flush(); continue; }
        const display = getComputedStyle(child).display;
        if (!title && !isInline(display)) { flush(); continue; }
        if (!visible(child)) {
          (record.missing ??= new Set()).add(child);
          if (!title) flush();
          continue;
        }
        // Virtual spaces never enter the DOM. Text offsets still point at the
        // original words so hover ranges survive line breaks and nested spans.
        const block = title && !display.startsWith('inline') && !isInline(display);
        if (block) raw += ' ';
        const control = record.bar && child.matches(CONTROL);
        if (control) flush();
        walk(child);
        if (control) flush();
        if (block) raw += ' ';
      }
    }
  }
  walk(root);
  flush();
  if (root.shadowRoot) {
    walk(root.shadowRoot);
    flush();
  }
  if (title && runs.length === 1) runs[0].title = true;
  return runs;
}

function makeRange(node, a, b) {
  const range = new Range();
  range.setStart(node, a);
  range.setEnd(node, b);
  return range;
}

// A toolbar that floats over the page cannot push the following content down.
// Detect groups of controls, not all fixed elements (dialogs and side panels
// need their own scrolling, and an isolated floating button can still widen).
function pinnedBar(root) {
  let group = false, navigation = false;
  for (let el = root; el && !el.matches('body,html'); el = outerParent(el)) {
    if (el.matches('dialog,[role="dialog"],[aria-modal="true"]')) return false;
    const style = getComputedStyle(el);
    if (el.matches(BAR)) navigation = true;
    if (el.childElementCount >= 2 && (isLayout(style.display) || el.matches('ul,ol') ||
        el.firstElementChild.matches(CONTROL))) group = true;
    const limit = parseFloat(style.maxHeight);
    if (navigation && Number.isFinite(limit) && limit > 0 && limit <= 96 && /^(hidden|clip)$/.test(style.overflowY) && el.getBoundingClientRect().width > Math.min(innerWidth / 2, 480)) return true;
    if (style.position !== 'fixed' && style.position !== 'sticky') continue;
    if (!group && !navigation) return false;
    const box = el.getBoundingClientRect();
    return box.width >= Math.min(innerWidth / 2, 480) &&
      (box.height < innerHeight * .75 || el.matches(BAR) ||
       !!el.querySelector('[data-jq-reflow]'));
  }
  return false;
}

// Measure the unmodified label. Both rows share its content box, even when
// the site's original line-height fills the whole button.
function barMetrics(root, inline = false) {
  const style = getComputedStyle(root);
  const box = root.getBoundingClientRect();
  let height = inline && parseFloat(style.lineHeight) ||
    (root.clientHeight || box.height) - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  const width = (root.clientWidth || box.width) - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const font = parseFloat(style.fontSize);
  const control = root.closest(CONTROL);
  if (control && control !== root) {
    let navigation = false;
    for (let n = root; n && !n.matches('body,html'); n = n.parentElement) {
      navigation ||= n.matches(BAR);
      const s = getComputedStyle(n), limit = parseFloat(s.maxHeight);
      if (navigation && Number.isFinite(limit) && limit > 0 && limit <= 96 && /^(hidden|clip)$/.test(s.overflowY) && n.getBoundingClientRect().width > Math.min(innerWidth / 2, 480)) {
        const cs = getComputedStyle(control);
        height = Math.max(height, Math.min(font * 2.4, control.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)));
        break;
      }
    }
  }
  const row = Math.min(font * 1.2, height > 0 ? height / 2 : font);
  return { row, font: Math.min(font, row), width: Math.max(0, width) };
}

// Keep inline formatting and listeners intact. A label can span several text
// nodes, or be one of several inline links sharing a single block.
function wrapLabel(record, nodes) {
  let first = nodes[0].node, last = nodes.at(-1).node;
  while (!first.parentNode.contains(last)) first = first.parentNode;
  while (last.parentNode !== first.parentNode) last = last.parentNode;
  const wrapper = document.createElement('jq-flex');
  wrapper.dataset.jq = '';
  if (record.bar) {
    const control = first.parentElement?.closest(CONTROL);
    const inline = control && record.root.contains(control) && isInline(getComputedStyle(control).display);
    const { row, font, width } = inline ? barMetrics(control, true) : record.bar;
    wrapper.dataset.jqBar = '';
    // A percentage max-width is ignored during intrinsic sizing of flex items.
    // Keep long translations from pushing neighbouring links out of the bar.
    wrapper.style.cssText = `line-height:${row}px;font-size:${font}px;max-width:${width}px`;
    if (inline) {
      wrapper.style.setProperty('display', 'inline-block', 'important');
      wrapper.style.verticalAlign = 'middle';
    }
  }
  first.before(wrapper);
  const stop = last.nextSibling;
  while (wrapper.nextSibling !== stop) wrapper.append(wrapper.nextSibling);
  record.wrappers.push(wrapper);
  return wrapper;
}

function compactRecord(record) {
  const { root, lines, controller } = record;
  for (const line of lines) line.dataset.jqCompact = '';
  let item = root.parentElement;
  for (let depth = 0; item && depth < 4 && !item.matches('body,html'); depth++, item = item.parentElement) {
    const display = getComputedStyle(item).display;
    if ((display === 'grid' || display === 'inline-grid') && item.children.length > 1 && Array.from(item.children).every(child => child.getBoundingClientRect().width <= 160)) {
      const container = item;
      container.dataset.jqReflow = 'grid';
      controller.signal.addEventListener('abort', () => setTimeout(() => {
        if (!container.querySelector('jq-translation[data-jq-compact]')) delete container.dataset.jqReflow;
      }, 0), { once: true });
      break;
    }
  }
  // Widen isolated narrow floating controls without disturbing normal layout.
  const control = root.closest('button,[role="button"]');
  if (control && control.getBoundingClientRect().width < 60 && getComputedStyle(control).translate === 'none') {
    let floating = control;
    while (floating && !floating.matches('body,html') && !['absolute','fixed'].includes(getComputedStyle(floating).position)) floating = floating.parentElement;
    if (floating && !floating.matches('body,html') && floating.getBoundingClientRect().width < 80) {
      const rect = control.getBoundingClientRect();
      control.dataset.jqFloatControl = '';
      control.style.setProperty('--jq-control-shift', Math.min(0, innerWidth - rect.left - 104) + 'px');
      controller.signal.addEventListener('abort', () => setTimeout(() => {
        if (!control.querySelector('jq-translation[data-jq-compact]')) {
          delete control.dataset.jqFloatControl;
          control.style.removeProperty('--jq-control-shift');
        }
      }, 0), { once: true });
    }
  }
  // Keep expanding lists in floating panels reachable.
  for (let list = root.parentElement, depth = 0; list && depth < 5 && !list.matches('body,html'); depth++, list = list.parentElement) {
    if (list.children.length < 3) continue;
    const rect = list.getBoundingClientRect();
    if (!rect.width || rect.width > innerWidth * 0.75 || rect.top >= innerHeight - 80 || Math.max(rect.bottom, rect.top + list.scrollHeight) <= innerHeight - 8) continue;
    let overlay = list;
    while (overlay && !overlay.matches('body,html') && !['absolute', 'fixed'].includes(getComputedStyle(overlay).position)) overlay = overlay.parentElement;
    if (!overlay || overlay.matches('body,html')) continue;
    list.dataset.jqOverlay = '';
    list.style.setProperty('--jq-overlay-top', Math.max(0, rect.top) + 'px');
    controller.signal.addEventListener('abort', () => setTimeout(() => {
      if (!list.querySelector('jq-translation[data-jq-compact]')) {
        delete list.dataset.jqOverlay;
        list.style.removeProperty('--jq-overlay-top');
      }
    }, 0), { once: true });
    break;
  }
}      
function renderRun(record, run, results, config, markers) {
  const { nodes, chunks, boundaries } = run;
  const translated = chunks.flatMap((chunk, index) => results[index] ? [{ ...chunk, result: results[index] }] : []);
  if (!translated.length) return;
  const wrapper = run.layout || record.bar ? wrapLabel(record, nodes) : null;
  // Split only at sentence ends. Keep existing Text objects for the left-hand fragments.
  const pieces = [];
  const cuts = translated.map(chunk => boundaries[chunk.end]);
  for (const entry of nodes) {
    const { node, start, end } = entry;
    const split = [];
    let right = end;
    for (let i = cuts.length - 1; i >= 0; i--) {
      const cut = cuts[i];
      if (cut <= start) break;
      if (cut >= end || !entry.snapshot.slice(cut - start).trim()) continue;
      const tail = node.splitText(cut - start);
      split.unshift({ node: tail, start: cut, end: right });
      right = cut;
    }
    pieces.push({ node, start, end: right }, ...split);
    if (split.length) record.splits.push({ head: node, initial: node.data, tails: split.map(p => p.node) });
  }
  const origins = (a, b) => {
    const out = [];
    for (const piece of pieces) {
      if (piece.start >= b) break;
      if (piece.end <= a) continue;
      const start = Math.max(piece.start, a) - piece.start;
      const end = Math.min(piece.end, b) - piece.start;
      if (piece.node.data.slice(start, end).trim()) out.push(makeRange(piece.node, start, end));
    }
    return out;
  };
  for (const chunk of translated) {
    const end = boundaries[chunk.end];
    const piece = pieces.find(p => p.start < end && end <= p.end);
    let ref = piece.node;
    while (ref.parentElement && ref.parentElement !== record.root && ref.parentElement.localName !== 'jq-flex' &&
           !ref.nextSibling && ref.parentElement.parentElement) ref = ref.parentElement;
    const line = document.createElement('jq-translation');
    line.dataset.jq = '';
    if (record.bar) line.dataset.jqBar = '';
    line.setAttribute('translate', 'no');
    line.lang = config.target;
    line.dir = 'auto';
    const text = document.createTextNode(chunk.result.text);
    line.append(text);
    if (record.bar) {
      wrapper.append(line);
      // Condense moderately long translations before falling back to ellipsis.
      const width = line.clientWidth;
      if (width && line.scrollWidth > width + 1) {
        const scale = Math.max(.75, width / (line.scrollWidth + 1));
        line.style.width = 100 / scale + '%';
        line.style.transformOrigin = getComputedStyle(wrapper).direction === 'rtl' ? 'right' : 'left';
        line.style.transform = `scaleX(${scale})`;
      }
    } else if (run.title && chunk.end === chunks.at(-1).end && record.root.contains(ref)) record.root.append(line);
    else ref.after(line);
    record.lines.push(line);
    chunk.result.groups.forEach((group, index) => {
      const source = group.s.flatMap(([a, b]) => origins(boundaries[chunk.start + a], boundaries[chunk.start + b]));
      const target = group.t.map(([a, b]) => makeRange(text, a, b));
      markers.add(index, source, target, record);
    });
  }
}

function undo(record, markers) {
  record.controller.abort();
  markers.remove(record);
  for (const line of record.lines) line.remove();
  for (const { head, initial, tails } of record.splits) {
    const unchanged = head.data === initial;
    for (const tail of tails) {
      if (unchanged && head.parentNode && head.nextSibling === tail) head.appendData(tail.data);
      if (!unchanged || head.nextSibling === tail || !head.parentNode) tail.remove();
    }
  }
  for (const wrapper of record.wrappers) wrapper.replaceWith(...wrapper.childNodes);
}

export class Reader {
  constructor(config, svg, status) {
    this.config = config;
    this.status = status;
    this.controller = new AbortController();
    const signal = this.controller.signal;
    this.records = new Map();
    this.dirty = new Set();
    this.scans = new Set();
    this.queue = new TranslationQueue(config, signal, msg => this.update(msg), (msg, partial = false) => {
      if (partial) this.partial = msg; else this.error = msg;
      this.update();
    });
    this.markers = new Markers(config, svg, signal);
    this.count = 0;
    this.pending = 0;
    this.viewport = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        this.viewport.unobserve(entry.target);
        const record = this.records.get(entry.target);
        if (record && !record.started) this.read(record);
      }
    }, { rootMargin: '260px 0px' });
    this.observer = new MutationObserver(changes => this.changed(changes));
    this.observer.observe(document.documentElement, OBSERVE);
    this.shadows = new Set();
    this.upgrading = new WeakSet();
    this.unresolved = new Map();
    this.mountTimers = new Map();
    this.staticRoots = new WeakSet();
    this.live = new Map();
    // CSS can reveal text without mutating a DOM attribute. Revisit just the
    // affected subtree, including a partially collected parent sentence.
    this.reveal = event => {
      if (event.type === 'transitionend' && !['opacity', 'visibility', 'display', 'content-visibility'].includes(event.propertyName)) return;
      const el = event.target;
      if (!(el instanceof Element) || !visible(el)) return;
      for (let n = el; n; n = n.parentElement) this.recheck(n);
      this.scan(el);
    };
    for (const type of REVEAL_EVENTS) {
      document.addEventListener(type, this.reveal, { capture: true, signal });
    }
    window.addEventListener('resize', () => {
      clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => {
        for (const [root, record] of this.records) {
          this.recheck(root);
          if (record.bar) this.dirty.add(root);
        }
        if (this.dirty.size) this.scheduleFlush();
        this.scan(document.body);
      }, 200);
    }, { signal });
    this.scan(document.body);
    this.update();
  }

  update(message = '') {
    if (!this.controller.signal.aborted) this.status({
      count: this.count, pending: this.pending, error: this.error || this.partial, message
    });
  }

  // Keep translated DOM, pending work and cached results when only presentation changes.
  restyle(config) {
    const current = this.config;
    if (this.error || !config.enabled ||
        ['service', 'source', 'target', 'extra'].some(k => config[k] !== current[k])) return false;
    const account = c => c.accounts[c.service] || {};
    if (['url', 'key', 'appid', 'model', 'region'].some(k => account(config)[k] !== account(current)[k])) return false;
    this.config = this.queue.config = this.queue.client.config = config;
    this.markers.restyle(config);
    this.update();
    return true;
  }

  clearLive(el) {
    const job = this.live.get(el);
    if (!job) return;
    job.controller.abort();
    this.live.delete(el);
    delete el.dataset.jqSource;
    delete el.dataset.jqTarget;
  }

  // Players measure and recycle these nodes. Never split their text, append
  // children or adjust the player's transforms. Start during hidden preroll.
  liveComment(el) {
    if (!el.matches(LIVE) || el.childElementCount || !el.isConnected ||
        closestAcross(el, OMIT) || this.deferMount(el)) {
      this.clearLive(el);
      return false;
    }
    const style = getComputedStyle(el);
    if (clipped(style) || !['absolute', 'fixed'].includes(style.position) || style.pointerEvents !== 'none' ||
        !['pre', 'nowrap'].includes(style.whiteSpace)) {
      this.clearLive(el);
      return false;
    }
    const text = el.textContent.trim();
    if (this.live.get(el)?.text === text) return true;
    this.clearLive(el);
    if (!/\p{L}/u.test(text) || text.length > 500 || this.error || style.display === 'none' ||
        (el.checkVisibility && !el.checkVisibility({ checkVisibilityCSS:true }))) return true;
    const scope = el.getRootNode();
    if (scope instanceof ShadowRoot && !scope.adoptedStyleSheets.includes(this.markers.sheet)) {
      scope.adoptedStyleSheets = [...scope.adoptedStyleSheets, this.markers.sheet];
    }
    const job = { text, controller:new AbortController() };
    this.live.set(el, job);
    el.dataset.jqSource = text;
    const hint = closestAcross(el, '[lang]')?.lang || document.documentElement.lang;
    this.queue.get(text, hint, job.controller.signal, true).then(result => {
      if (this.live.get(el) !== job || !el.isConnected || el.textContent.trim() !== text) return;
      if (result) el.dataset.jqTarget = result.text;
      else delete el.dataset.jqSource;
    }, () => {
      if (this.live.get(el) === job) this.clearLive(el);
    });
    return true;
  }

  // During hydration the site walks the original siblings to bind controls.
  // Even a single added node can break that walk, well after window.load.
  deferMount(el) {
    let root = closestAcross(el, SSR);
    while (root && this.staticRoots.has(root)) root = closestAcross(outerParent(root), SSR);
    if (!root) return false;
    if (!this.mountTimers.has(root)) {
      // Static exports can retain the server marker indefinitely.
      this.mountTimers.set(root, setTimeout(() => {
        this.mountTimers.delete(root);
        this.staticRoots.add(root);
        if (!root.isConnected) return;
        // An inline island may belong to an already translated sentence.
        const owner = rootOf(root);
        if (this.records.has(owner)) {
          this.dirty.add(owner);
          this.scheduleFlush();
        }
        this.scan(root);
      }, 10000));
    }
    return true;
  }

  awaitUpgrade(el) {
    if (this.upgrading.has(el)) return;
    this.upgrading.add(el);
    if (globalThis.customElements?.whenDefined) {
      const reader = new WeakRef(this), host = new WeakRef(el);
      customElements.whenDefined(el.localName).then(() => reader.deref()?.scan(host.deref()), () => {});
      return;
    }
    // Chromium isolated worlds can expose a null customElements registry.
    // Recheck only unresolved hosts in short batches during initial loading.
    this.unresolved.set(el, performance.now() + 5000);
    if (!this.upgradeTimer) this.upgradeTimer = setTimeout(() => this.checkUpgrades(), 250);
  }

  checkUpgrades() {
    this.upgradeTimer = null;
    const now = performance.now();
    for (const [el, deadline] of this.unresolved) {
      if (el.isConnected && el.shadowRoot) this.scan(el);
      else if (el.isConnected && now < deadline) continue;
      this.unresolved.delete(el);
    }
    if (this.unresolved.size) this.upgradeTimer = setTimeout(() => this.checkUpgrades(), 500);
  }

  discover(el) {
    const scope = el.shadowRoot;
    if (!scope) {
      // Upgrading a custom element can create a shadow tree without a DOM mutation.
      if (el.localName.includes('-') && !el.matches(':defined')) this.awaitUpgrade(el);
      return;
    }
    if (!this.shadows.has(scope)) {
      this.shadows.add(scope);
      this.observer.observe(scope, OBSERVE);
      for (const type of REVEAL_EVENTS) scope.addEventListener(type, this.reveal, true);
    }
    this.scan(scope);
  }

  release(scope) {
    this.shadows.delete(scope);
    for (const type of REVEAL_EVENTS) scope.removeEventListener(type, this.reveal, true);
    if (scope.adoptedStyleSheets.includes(this.markers.sheet)) {
      scope.adoptedStyleSheets = scope.adoptedStyleSheets.filter(s => s !== this.markers.sheet);
    }
  }

  scan(container) {
    if (!container?.isConnected || this.controller.signal.aborted || closestAcross(asElement(container), OMIT)) return;
    this.scans.add(container);
    if (!this.scanTimer) this.scanTimer = setTimeout(() => this.step(), 0);
  }

  recheck(root) {
    const missing = this.records.get(root)?.missing;
    if (missing && [...missing].some(visible)) {
      this.dirty.add(root);
      this.scheduleFlush();
    }
  }

  // Class and style changes already schedule a subtree scan. Reuse that
  // walk when a site pins or releases an existing menu during scrolling.
  recheckBar(el) {
    const record = this.records.get(el);
    if (record?.started && !this.dirty.has(el) && !!record.bar !== pinnedBar(el)) {
      this.dirty.add(el);
      this.scheduleFlush();
    }
  }

  step() {
    this.scanTimer = null;
    const deadline = performance.now() + 7;
    do {
      if (!this.walker) {
        const parent = this.scans.values().next().value;
        if (!parent) return;
        this.scans.delete(parent);
        if (!parent.isConnected || closestAcross(asElement(parent), OMIT)) continue;
        if (parent instanceof Element) {
          if (parent.matches(LIVE) && this.liveComment(parent)) continue;
          this.recheckBar(parent);
          this.discover(parent);
        }
        this.walker = document.createTreeWalker(parent, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
          acceptNode: node => {
            if (node.nodeType === 1) {
              if (node.matches(OMIT)) return NodeFilter.FILTER_REJECT;
              if (node.matches(LIVE) && this.liveComment(node)) return NodeFilter.FILTER_REJECT;
              this.recheckBar(node);
              const style = getComputedStyle(node);
              if (style.display === 'none' || clipped(style)) return NodeFilter.FILTER_REJECT;
              this.discover(node);
              return NodeFilter.FILTER_SKIP;
            }
            return /\p{L}/u.test(node.data) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
          }
        });
      }
      const node = this.walker.nextNode();
      if (!node) { this.walker = null; continue; }
      const root = node.parentElement ? rootOf(node.parentElement) : hostOf(node);
      if (!root || this.records.has(root) || !visible(root)) continue;
      this.records.set(root, { root, controller: new AbortController(), lines: [], splits: [],
        wrappers: [], groups: [], marked: new Set() });
      this.viewport.observe(root);
    } while (performance.now() < deadline);
    this.scanTimer = setTimeout(() => this.step(), 12);
  }

  async read(record) {
    record.started = true;
    const { root, controller } = record;
    const signal = controller.signal;
    if (signal.aborted || this.error) return;
    if (!visible(root) || this.deferMount(root)) { this.records.delete(root); return; }
    if (pinnedBar(root)) record.bar = barMetrics(root);
    const runs = collect(record, this);
    if (!runs.length) { this.records.delete(root); return; }
    record.layoutState = layoutState(root);
    this.pending++;
    this.update();
    try {
      const results = await Promise.all(runs.map(run => Promise.all(run.chunks.map(chunk =>
        this.queue.get(chunk.text, run.hint, signal)))));
      this.changed(this.observer.takeRecords());
      if (signal.aborted || this.dirty.has(root)) return;
      if (!visible(root)) { this.records.delete(root); return; }
      if (!runs.every(run => run.nodes.every(n => n.snapshot === n.node.data &&
          (root.contains(n.node) || (root.shadowRoot && n.node.parentNode === root.shadowRoot))))) return;
      try {
        this.recheckBar(root);
        if (this.dirty.has(root)) return;
        const width = root.getBoundingClientRect().width;
        runs.forEach((run, i) => {
          const scope = run.nodes[0].node.getRootNode();
          if (scope instanceof ShadowRoot && !scope.adoptedStyleSheets.includes(this.markers.sheet)) {
            scope.adoptedStyleSheets = [...scope.adoptedStyleSheets, this.markers.sheet];
          }
          renderRun(record, run, results[i], this.config, this.markers);
        });
        this.count += record.lines.length;
        if (record.bar || !record.lines.length) return;
        if (width > 0 && (width < 96 || (root.clientHeight > 0 && root.scrollHeight > root.clientHeight + 1))) compactRecord(record);
        // Expand in-flow flex/grid ancestors when translated content outgrows them.
        let child = root;
        for (let depth = 0; child.parentElement && depth < 6; depth++) {
          const parent = child.parentElement;
          if (parent.matches('body,html')) break;
          const style = getComputedStyle(parent);
          if (['absolute', 'fixed'].includes(style.position)) break;
          if (parent.hasAttribute('data-jq-flow-expand') || (['flex', 'inline-flex', 'grid', 'inline-grid'].includes(style.display) && style.overflowY === 'visible' && child.getBoundingClientRect().height > parent.getBoundingClientRect().height + 2)) {
            parent.dataset.jqFlowExpand = '';
            controller.signal.addEventListener('abort', () => setTimeout(() => {
              if (!parent.querySelector('jq-translation[data-jq]:not([data-jq-bar])')) delete parent.dataset.jqFlowExpand;
            }, 0), { once: true });
          }
          child = parent;
        }
      } finally { record.layoutState = layoutState(root); this.observer.takeRecords(); }
    } catch (error) {
      if (error.name !== 'AbortError' && !this.error && !signal.aborted) {
        this.error = '页面排版失败，请重试或关闭本站双语。';
      }
    } finally {
      this.pending--;
      this.update();
    }
  }

  changed(changes) {
    if (!changes.length || this.controller.signal.aborted) return;
    for (const change of changes) {
      const target = change.target.nodeType === 3 ? change.target.parentNode : change.target;
      const el = asElement(target);
      if (!el || el.closest('jq-reader-ui,head')) continue;
      if ((this.live.has(el) || el.matches(LIVE)) && this.liveComment(el)) continue;
      // Accessibility state alone does not invalidate text; rescan in case CSS reveals content.
      if (change.type === 'attributes' && change.attributeName === 'aria-hidden') { this.scan(el); continue; }
      for (let n = el; n; n = n.parentElement) {
        if (this.records.has(n)) { const r = this.records.get(n); if (change.type !== 'attributes' || !['class', 'style'].includes(change.attributeName) || !r.layoutState || r.layoutState !== layoutState(n)) this.dirty.add(n); break; }
      }
      if (change.type === 'attributes') {
        if (change.attributeName === 'data-server-rendered') {
          clearTimeout(this.mountTimers.get(el));
          this.mountTimers.delete(el);
          this.staticRoots.delete(el);
        }
        this.scan(el);
        if ((change.attributeName !== 'class' && change.attributeName !== 'style') || el.matches('.notranslate')) {
          for (const root of this.records.keys()) if (containsAcross(el, root)) this.dirty.add(root);
        }
      } else if (change.type === 'characterData') {
        this.scan(target);
      } else {
        for (const node of change.addedNodes) {
          if (node.nodeType === 1 && !(node.matches(LIVE) && this.liveComment(node))) this.scan(node);
          if (node.nodeType === 3) this.scan(target);
        }
        if (change.removedNodes.length) this.prune = true;
      }
    }
    this.scheduleFlush();
  }

  scheduleFlush() {
    if (!this.flushTimer) this.flushTimer = setTimeout(() => this.flush(), 80);
  }

  flush() {
    this.flushTimer = null;
    if (this.prune) {
      for (const el of this.live.keys()) if (!el.isConnected) this.clearLive(el);
      for (const root of this.records.keys()) if (!root.isConnected) this.dirty.add(root);
      const previous = this.shadows.size;
      for (const scope of this.shadows) if (!scope.isConnected) this.release(scope);
      // MutationObserver has no unobserve(target). Reconnect only after removal.
      if (previous !== this.shadows.size) {
        this.observer.disconnect();
        this.observer.observe(document.documentElement, OBSERVE);
        for (const scope of this.shadows) this.observer.observe(scope, OBSERVE);
      }
      this.prune = false;
    }
    for (const root of this.dirty) {
      const record = this.records.get(root);
      if (!record) continue;
      this.viewport.unobserve(root);
      this.records.delete(root);
      this.count -= record.lines.length;
      undo(record, this.markers);
      if (root.isConnected) this.scan(root);
    }
    this.observer.takeRecords();
    this.dirty.clear();
    this.update();
  }

  stop() {
    this.controller.abort();
    this.viewport.disconnect();
    this.observer.disconnect();
    for (const scope of this.shadows) this.release(scope);
    clearTimeout(this.scanTimer);
    clearTimeout(this.flushTimer);
    clearTimeout(this.resizeTimer);
    clearTimeout(this.upgradeTimer);
    for (const timer of this.mountTimers.values()) clearTimeout(timer);
    this.mountTimers.clear();
    for (const el of this.live.keys()) this.clearLive(el);
    this.unresolved.clear();
    for (const record of this.records.values()) undo(record, this.markers);
    this.records.clear();
    this.scans.clear();
  }
}
