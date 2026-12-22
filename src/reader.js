import { normalizeRun, sentences, languageTag } from './text.js';
import { Markers } from './markers.js';
import { TranslationQueue } from './queue.js';

const OMIT = 'script,style,template,noscript,svg,math,canvas,video,audio,iframe,object,embed,pre,code,kbd,samp,rt,rp,' +
  'input,textarea,select,option,datalist,[hidden],[inert],[role="textbox"],' +
  '[contenteditable]:not([contenteditable="false"]),[translate="no"],.notranslate,jq-translation,jq-flex,jq-reader-ui';
const isLayout = display => /^(?:inline-)?(?:flex|grid)$/.test(display);
const isInline = display => display === 'inline' || display === 'contents' || display === 'ruby';
const HEADING = 'h1,h2,h3,h4,h5,h6,[role="heading"]';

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

function visible(el) {
  if (!el?.isConnected || el.closest(OMIT) || el.isContentEditable) return false;
  // aria-hidden affects assistive technology, not the visual rendering of a node.
  const style = getComputedStyle(el);
  if (clipped(style)) return false;
  if (el.checkVisibility && style.display !== 'contents') {
    // IntersectionObserver will wake off-screen content-visibility:auto sections.
    return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  }
  for (let n = el; n; n = n.parentElement) {
    const style = getComputedStyle(n);
    if (style.display === 'none' || style.visibility !== 'visible' || style.opacity === '0') return false;
  }
  return true;
}

function collect(record) {
  const { root } = record;
  const runs = [];
  const layout = isLayout(getComputedStyle(root).display);
  const title = simpleTitle(root);
  const preserve = !title && /pre|break-spaces/.test(getComputedStyle(root).whiteSpace);
  let raw = '', nodes = [];
  function flush() {
    if (raw.trim()) {
      const hint = nodes[0].node.parentElement.closest('[lang]')?.lang || document.documentElement.lang;
      const { text, boundaries } = normalizeRun(raw, preserve);
      const chunks = sentences(text, languageTag(hint));
      if (chunks.length) runs.push({ nodes, chunks, boundaries, hint, layout });
    }
    raw = '';
    nodes = [];
  }
  function walk(parent) {
    for (const child of parent.childNodes) {
      if (child.nodeType === 3) {
        if (!child.data) continue;
        const start = raw.length;
        raw += child.data;
        nodes.push({ node: child, start, end: raw.length, snapshot: child.data });
        if (layout) flush();
      } else if (child.nodeType === 1) {
        if (title && child.localName === 'br') { raw += ' '; continue; }
        if (child.matches(OMIT + ',br,hr,img') || layout) { flush(); continue; }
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
        walk(child);
        if (block) raw += ' ';
      }
    }
  }
  walk(root);
  flush();
  if (title && runs.length === 1) runs[0].title = true;
  return runs;
}

function makeRange(node, a, b) {
  const range = new Range();
  range.setStart(node, a);
  range.setEnd(node, b);
  return range;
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
  if (run.layout) {
    const wrapper = document.createElement('jq-flex');
    wrapper.dataset.jq = '';
    nodes[0].node.before(wrapper);
    wrapper.append(nodes[0].node);
    record.wrappers.push(wrapper);
  }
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
    while (ref.parentElement !== record.root && ref.parentElement.localName !== 'jq-flex' &&
           !ref.nextSibling && ref.parentElement.parentElement) ref = ref.parentElement;
    const line = document.createElement('jq-translation');
    line.dataset.jq = '';
    line.setAttribute('translate', 'no');
    line.lang = config.target;
    line.dir = 'auto';
    const text = document.createTextNode(chunk.result.text);
    line.append(text);
    if (run.title && chunk.end === chunks.at(-1).end) record.root.append(line);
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
    this.queue = new TranslationQueue(config, signal, msg => this.update(msg), msg => {
      this.error = msg;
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
    this.observer.observe(document.documentElement, {
      subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: ['class', 'style', 'lang', 'hidden', 'open', 'aria-hidden', 'translate', 'inert', 'contenteditable']
    });
    // CSS can reveal text without mutating a DOM attribute. Revisit just the
    // affected subtree, including a partially collected parent sentence.
    const reveal = event => {
      if (event.type === 'transitionend' && !['opacity', 'visibility', 'display', 'content-visibility'].includes(event.propertyName)) return;
      const el = event.target;
      if (!(el instanceof Element) || !visible(el)) return;
      for (let n = el; n; n = n.parentElement) this.recheck(n);
      this.scan(el);
    };
    for (const type of ['animationend', 'animationcancel', 'transitionend', 'toggle', 'contentvisibilityautostatechange']) {
      document.addEventListener(type, reveal, { capture: true, signal });
    }
    window.addEventListener('resize', () => {
      clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => {
        for (const root of this.records.keys()) this.recheck(root);
        this.scan(document.body);
      }, 200);
    }, { signal });
    this.scan(document.body);
    this.update();
  }

  update(message = '') {
    if (!this.controller.signal.aborted) this.status({
      count: this.count, pending: this.pending, error: this.error, message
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

  scan(container) {
    if (!container?.isConnected || container.closest(OMIT)) return;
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

  step() {
    this.scanTimer = null;
    const deadline = performance.now() + 7;
    do {
      if (!this.walker) {
        const parent = this.scans.values().next().value;
        if (!parent) return;
        this.scans.delete(parent);
        if (!parent.isConnected || parent.closest(OMIT)) continue;
        this.walker = document.createTreeWalker(parent, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
          acceptNode(node) {
            if (node.nodeType === 1) {
              if (node.matches(OMIT)) return NodeFilter.FILTER_REJECT;
              const style = getComputedStyle(node);
              if (style.display === 'none' || clipped(style)) return NodeFilter.FILTER_REJECT;
              return NodeFilter.FILTER_SKIP;
            }
            return /\p{L}/u.test(node.data) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
          }
        });
      }
      const node = this.walker.nextNode();
      if (!node) { this.walker = null; continue; }
      const root = rootOf(node.parentElement);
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
    const runs = visible(root) ? collect(record) : [];
    if (!runs.length) { this.records.delete(root); return; }
    this.pending++;
    this.update();
    try {
      const results = await Promise.all(runs.map(run => Promise.all(run.chunks.map(chunk =>
        this.queue.get(chunk.text, run.hint, signal)))));
      this.changed(this.observer.takeRecords());
      if (signal.aborted || this.dirty.has(root)) return;
      if (!visible(root)) { this.records.delete(root); return; }
      if (!runs.every(run => run.nodes.every(n => root.contains(n.node) && n.snapshot === n.node.data))) return;
      try {
        const width = root.getBoundingClientRect().width;
        runs.forEach((run, i) => renderRun(record, run, results[i], this.config, this.markers));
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
              if (!parent.querySelector('jq-translation[data-jq]')) delete parent.dataset.jqFlowExpand;
            }, 0), { once: true });
          }
          child = parent;
        }

        this.count += record.lines.length;
      } finally { this.observer.takeRecords(); }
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
      const el = change.target.nodeType === 3 ? change.target.parentElement : change.target;
      if (!el || el.closest('jq-reader-ui,head')) continue;
      for (let n = el; n; n = n.parentElement) {
        if (this.records.has(n)) { this.dirty.add(n); break; }
      }
      if (change.type === 'attributes') {
        this.scan(el);
        if (change.attributeName !== 'class' && change.attributeName !== 'style') {
          for (const root of this.records.keys()) if (el.contains(root)) this.dirty.add(root);
        }
      } else if (change.type === 'characterData') {
        this.scan(el);
      } else {
        for (const node of change.addedNodes) {
          if (node.nodeType === 1) this.scan(node);
          if (node.nodeType === 3) this.scan(el);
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
      for (const root of this.records.keys()) if (!root.isConnected) this.dirty.add(root);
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
    clearTimeout(this.scanTimer);
    clearTimeout(this.flushTimer);
    clearTimeout(this.resizeTimer);
    for (const record of this.records.values()) undo(record, this.markers);
    this.records.clear();
    this.scans.clear();
  }
}
