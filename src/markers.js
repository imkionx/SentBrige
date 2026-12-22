const SWATCHES = {
  iris: ['#7764dc','#139888','#e07b3e','#3e8adc','#d85d8a','#95a234','#ab6bd0','#268da4'],
  vivid: ['#a855f7','#00ab8f','#fb681f','#3388ff','#f44878','#78aa02','#ea9c08','#0db0d0'],
  soft: ['#9685c9','#6ba99f','#d69073','#77a0c4','#ce8298','#9dad64','#bc88be','#5ca1b1']
};

export function ink(palette, index) {
  const scale = SWATCHES[palette] || SWATCHES.iris;
  return scale[index] || 'hsl(' + ((index * 137.508) % 360).toFixed(2) + ' 61% 53%)';
}

function rectangles(ranges) {
  const list = [];
  for (const range of ranges) {
    for (const rect of range.getClientRects()) {
      if (rect.width <= 0 || rect.height <= 0) continue;
      const prev = list.at(-1);
      if (prev && Math.abs(prev.bottom - rect.bottom) < 3 && Math.abs(prev.right - rect.left) < 7) {
        prev.right = rect.right;
        prev.top = Math.min(prev.top, rect.top);
      } else list.push({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom });
    }
  }
  return list;
}

function pathBetween(a, b) {
  const x1 = (a.left + a.right) / 2, x2 = (b.left + b.right) / 2;
  const y1 = a.bottom + 1, y2 = b.top - 1;
  const bend = Math.max(6, (y2 - y1) * .72);
  return 'M' + x1 + ' ' + y1 + ' C' + x1 + ' ' + (y1 + bend) + ',' +
    x2 + ' ' + (y2 - bend) + ',' + x2 + ' ' + y2;
}

// Only text ranges are registered. Original links, inline markup and handlers stay in place.
export class Markers {
  constructor(config, svg, signal) {
    this.config = config;
    this.svg = svg;
    this.byNode = new WeakMap();
    this.styles = new Map();
    this.prefix = 'jq' + Math.random().toString(36).slice(2) + '-';
    this.supported = !!globalThis.CSS?.highlights && typeof Highlight === 'function';
    this.sheet = new CSSStyleSheet();
    this.restyle(config);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, this.sheet];
    const listen = (target, type, fn) => target.addEventListener(type, fn, { capture: true, passive: true, signal });
    listen(document, 'pointermove', event => {
      if (event.pointerType === 'touch') return;
      this.point = [event.clientX, event.clientY];
      this.shadowRoots = event.composedPath().filter(node => node instanceof ShadowRoot);
      this.schedule();
    });
    listen(document, 'pointerout', e => { if (!e.relatedTarget) this.clear(); });
    listen(window, 'blur', () => this.clear());
    listen(window, 'resize', () => this.clear());
    listen(document, 'scroll', () => { if (this.active) this.clear(); });
    signal.addEventListener('abort', () => {
      this.clear();
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== this.sheet);
      if (this.supported) for (const style of this.styles.values()) {
        CSS.highlights.delete(style.name);
        CSS.highlights.delete(style.name + '-on');
      }
    }, { once: true });
  }

  restyle(config) {
    this.clear();
    this.config = config;
    this.sheet.replaceSync(
      // Both rows travel with the original glyph box. The player still owns
      // its dimensions, opacity, clipping, pause state and animation timeline.
      '[data-jq-source] { -webkit-text-fill-color:transparent!important; text-shadow:none!important; }' +
      '[data-jq-source]::before, [data-jq-source]::after { position:absolute!important; pointer-events:none!important;' +
      ' left:50%!important; transform:translateX(-50%)!important; width:max-content!important; max-width:calc(100% + 3em)!important;' +
      ' font:inherit!important; font-size:0.53em!important; line-height:1.05!important; white-space:nowrap!important;' +
      ' overflow:hidden!important; text-overflow:ellipsis!important; -webkit-text-fill-color:currentColor!important;' +
      ' text-shadow:0 1px 2px #000,0 0 2px #000!important; }' +
      '[data-jq-source]::before { content:attr(data-jq-source)!important; bottom:50%!important; }' +
      '[data-jq-source]::after { content:attr(data-jq-target)!important; top:50%!important;' +
      ' font-family:Arial,"Microsoft YaHei",sans-serif!important; letter-spacing:normal!important;' +
      ' opacity:0; transition:opacity 100ms linear; }' +
      '[data-jq-source][data-jq-target]::after { opacity:1; }' +
      'jq-translation[data-jq] { display:block!important; unicode-bidi:isolate!important; white-space:normal!important;' +
      ' text-decoration:none!important; text-transform:none!important; letter-spacing:normal!important;' +
      ' text-indent:0!important; line-height:1.65!important; overflow-wrap:anywhere!important;' +
      ' font-style:normal!important; font-weight:400!important; color:inherit!important;' +
      ' font-size:' + config.size + '%!important; padding:' + config.gap + 'px 0 ' +
      Math.round(config.gap * .85) + 'px!important; }' +
      'jq-flex[data-jq] { display:block!important; min-width:0!important; }' +
      ':has(> jq-flex[data-jq-bar]), :has(> * > jq-flex[data-jq-bar]) { -webkit-line-clamp:unset!important; }' +
      'jq-flex[data-jq-bar], jq-translation[data-jq-bar] { white-space:nowrap!important; overflow:hidden!important; text-overflow:ellipsis!important; letter-spacing:normal!important; }' +
      'jq-translation[data-jq-bar] { line-height:inherit!important; padding:0!important; font-size:min(100%,' + config.size + '%)!important; }' +
      ':is(h1,h2,h3,h4,h5,h6,[role="heading"],#video-title):has(jq-translation[data-jq]) { -webkit-line-clamp:unset!important; }' +
      ':has(> jq-translation[data-jq-compact]), :has(> * > jq-translation[data-jq-compact]) { height:auto!important; max-height:none!important; overflow:visible!important; -webkit-line-clamp:unset!important; }' +
      '[data-jq-reflow="grid"]:has(jq-translation[data-jq-compact]) { height:auto!important; max-height:none!important; grid-template-columns:repeat(auto-fit,minmax(min(100%,130px),1fr))!important; grid-template-rows:none!important; grid-auto-flow:row!important; grid-auto-rows:auto!important; }' +
      '[data-jq-reflow="grid"]:has(jq-translation[data-jq-compact]) > :has(jq-translation[data-jq-compact]) { height:auto!important; min-height:2em!important; }' +
      ':has(> [data-jq-reflow="grid"] jq-translation[data-jq-compact]), :has(> * > [data-jq-reflow="grid"] jq-translation[data-jq-compact]) { height:auto!important; max-height:none!important; }' +
      '[data-jq-overlay]:has(jq-translation[data-jq-compact]) { height:auto!important; max-height:max(80px,calc(100vh - var(--jq-overlay-top) - 8px))!important; overflow-y:auto!important; overflow-x:hidden!important; box-sizing:border-box!important; }' +
      '[data-jq-float-control]:has(jq-translation[data-jq-compact]) { min-width:min(96px,calc(100vw - 16px))!important; translate:var(--jq-control-shift,0px) 0!important; }' +
      '[data-jq-flow-expand]:has(jq-translation[data-jq]:not([data-jq-bar])) { height:auto!important; max-height:none!important; min-height:max-content!important; }' +
      ':is(h1,h2,h3,h4,h5,h6,[role="heading"]):has(jq-translation[data-jq]:not([data-jq-compact],[data-jq-bar])) { height:auto!important; max-height:none!important; overflow:visible!important; }' +
      ':has(> jq-translation[data-jq]:not([data-jq-compact],[data-jq-bar])), #video-title.ytd-video-renderer:has(jq-translation[data-jq]), a.ytLockupMetadataViewModelTitle:has(jq-translation[data-jq]) { -webkit-line-clamp:unset!important; max-height:none!important; }'
    );
    for (const [index, style] of this.styles) this.paint(index, style);
  }

  paint(index, style) {
    const color = style.color = ink(this.config.palette, index);
    if (!this.supported) return;
    const line = this.config.underline ? 'text-decoration:underline ' + this.config.line + ' ' + color + ' 2px;' : '';
    const background = 'background-color:color-mix(in srgb,' + color + ' 26%,transparent);';
    this.sheet.insertRule('::highlight(' + style.name + '){' + line + '}');
    this.sheet.insertRule('::highlight(' + style.name + '-on){' + background + line + '}');
  }

  style(index) {
    if (this.styles.has(index)) return this.styles.get(index);
    const name = this.prefix + index;
    const style = { name };
    this.paint(index, style);
    if (this.supported) {
      style.line = new Highlight();
      style.on = new Highlight();
      style.on.priority = 2;
      CSS.highlights.set(name, style.line);
      CSS.highlights.set(name + '-on', style.on);
    }
    this.styles.set(index, style);
    return style;
  }

  add(index, source, target, record) {
    if (!source.length || !target.length) return;
    const group = { source, target, style: this.style(index) };
    for (const range of [...source, ...target]) {
      const node = range.startContainer;
      if (!this.byNode.has(node)) this.byNode.set(node, []);
      this.byNode.get(node).push({ range, group });
      group.style.line?.add(range);
      record.marked.add(node);
    }
    record.groups.push(group);
  }

  remove(record) {
    for (const group of record.groups) {
      if (group === this.active) this.clear();
      for (const range of [...group.source, ...group.target]) group.style.line?.delete(range);
    }
    for (const node of record.marked) this.byNode.delete(node);
  }

  schedule() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      if (!this.point) return;
      const [x, y] = this.point;
      const caret = document.caretPositionFromPoint?.(x, y, { shadowRoots: this.shadowRoots });
      const node = caret?.offsetNode || document.caretRangeFromPoint?.(x, y)?.startContainer;
      const items = this.byNode.get(node);
      const offset = caret?.offset;
      const match = items?.find(({ range }) =>
        (offset == null || (offset >= range.startOffset && offset <= range.endOffset)) &&
        Array.from(range.getClientRects()).some(r => x >= r.left && x <= r.right && y >= r.top - 1 && y <= r.bottom + 2));
      if (match?.group === this.active) return;
      this.clear();
      if (!match) return;
      const group = this.active = match.group;
      for (const r of [...group.source, ...group.target]) group.style.on?.add(r);
      this.draw(group);
    });
  }

  draw(group) {
    const src = rectangles(group.source), dst = rectangles(group.target);
    if (!this.supported) {
      for (const r of [...src, ...dst]) {
        this.element('rect', { x: r.left, y: r.top, width: r.right - r.left,
          height: r.bottom - r.top, fill: group.style.color, opacity: .23 });
      }
    }
    if (!this.config.curves || !src.length || !dst.length) return;
    const count = Math.max(src.length, dst.length);
    for (let i = 0; i < count; i++) {
      const d = pathBetween(src[Math.floor(i * src.length / count)], dst[Math.floor(i * dst.length / count)]);
      this.element('path', { d, fill: 'none', stroke: group.style.color, 'stroke-width': 1.85, 'stroke-linecap': 'round' });
    }
  }

  element(tag, attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    this.svg.append(el);
  }

  clear() {
    this.active?.style.on?.clear();
    this.active = this.point = this.shadowRoots = null;
    this.svg.replaceChildren();
  }
}
