import { LANGUAGES } from './text.js';
import { ink } from './markers.js';
import { SERVICES, ReaderError, validate } from './providers.js';

export const BRAND = '句桥 SentBrige';
export const DEFAULTS = {
  enabled: true, source: 'auto', target: 'zh-Hans', service: 'edge', accounts: {},
  size: 91, gap: 7, line: 'solid', palette: 'iris', underline: true, curves: true, extra: false, launcher: true
};

const panelCSS = `
:host { all:initial!important; position:fixed!important; inset:auto 0 0 auto!important; width:0!important;
  height:0!important; z-index:2147483646!important; display:block!important; color-scheme:light dark!important; }
* { box-sizing:border-box; }
[hidden] { display:none!important }
.shell { --bg:#fff; --ink:#202137; --muted:#696d80; --border:#e5e6ee; --fill:#f5f5fa; --accent:#594bd2;
  --tint:#f0eefe; --good:#158069; --error:#b64b24;
  font:14px/1.55 "Segoe UI","Microsoft YaHei UI",system-ui,sans-serif; color:var(--ink); direction:ltr; text-align:left; }
@media(prefers-color-scheme:dark) {
  .shell{--bg:#222432;--ink:#f3f3ff;--muted:#b3b6cc;--border:#414353;--fill:#2e3040;--accent:#9f96ff;
    --tint:#343150;--good:#65d9b4;--error:#ffae7e;}
}
button,select,input { font:inherit; color:inherit; border:0; min-width:0; }
button,select,input[type=checkbox],input[type=range] { cursor:pointer; }
button { display:inline-flex; align-items:center; justify-content:center; gap:7px; border-radius:9px; background:none; padding:7px 11px; }
button:hover { filter:brightness(1.06); background-color:var(--fill); }
button:focus-visible,input:focus-visible,select:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
button:active { transform:scale(.98) }
svg { flex:none; display:block; }
.overlay { position:fixed; inset:0; pointer-events:none; overflow:visible; width:100vw; height:100vh; z-index:0; }
.panel,.badge,.toast { position:fixed; right:max(18px,env(safe-area-inset-right)); bottom:max(22px,env(safe-area-inset-bottom));
  box-shadow:0 12px 48px #15193926, 0 2px 7px #1519390f; border:1px solid var(--border); background:var(--bg); }
.badge,.badge:hover { padding:0; width:44px; height:44px; border-radius:15px; background:#5245c3; border:1px solid #ffffff35;
  box-shadow:0 5px 18px #33299442; }
.badge:hover { background:#4739b5; }
.badge::after { content:""; display:none; position:absolute; right:-2px; top:-2px; width:10px; height:10px;
  border:2px solid var(--bg); border-radius:12px; background:#20c697; }
.badge[data-state=on]::after,.badge[data-state=error]::after {display:block;}
.badge[data-state=error]::after {background:#fa9450}
.panel { display:flex; flex-direction:column; width:min(366px,calc(100vw - 36px)); max-height:calc(100dvh - 44px);
  overflow:auto; overscroll-behavior:contain; border-radius:20px; scrollbar-width:thin; }
.header,.bar,.row,.tabs,.foot,.toast,.identity { display:flex; align-items:center; justify-content:space-between; gap:10px; }
.header {padding:19px 20px 15px;}
.logo {display:grid;place-items:center;background:#584acb;border-radius:12px;width:38px;height:38px;}
.title {font-size:18px;font-weight:700;line-height:1.3;letter-spacing:.1px;}
.sub,.hint,.status {font-size:12px;color:var(--muted);overflow-wrap:anywhere;line-height:1.55;}
.sub {font-size:11.5px;letter-spacing:.7px}
.quiet {color:var(--muted);padding:7px;}
.bar {margin:0 19px; padding:13px 14px; border-radius:13px; background:var(--fill);}
.bar strong {font-size:14px;font-weight:600;}
.status {margin-top:3px;max-width:232px;}
.status.on {color:var(--good);}
.status.err,.err {color:var(--error);}
.toggle {width:39px;height:23px;background:#a4a7b6;padding:3px; border-radius:16px;display:block;flex:none;}
.toggle:hover {background:#9397aa;}
.toggle::before {content:"";display:block;border-radius:50%;width:17px;height:17px;background:white;
  box-shadow:0 1px 3px #0002;transition:transform .15s;}
.toggle[aria-checked=true] {background:#594bd2;}
.toggle[aria-checked=true]::before {transform:translateX(16px);}
.tabs {margin:12px 20px 0;border-bottom:1px solid var(--border);gap:20px;justify-content:flex-start;}
.tabs button {padding:9px 1px 10px;border-radius:0;font-weight:600;font-size:13px;color:var(--muted);border-bottom:2px solid transparent;}
.tabs button[aria-pressed=true] {color:var(--accent);border-color:var(--accent);}
.body {padding:15px 20px 0;display:grid;gap:14px;}
.field {display:grid;gap:6px;font-size:12.5px;font-weight:500;flex:1;min-width:0;}
.field select,.field input:not([type=range]) {width:100%;height:37px;padding:0 10px;border:1px solid var(--border);
  background:var(--bg);border-radius:9px;font-size:13px;font-weight:400;}
.arrow {margin-top:24px;color:var(--muted);}
.details {display:grid;gap:12px;}
.details:empty {display:none}
.check {display:flex;align-items:center;font-size:13px;gap:7px;cursor:pointer;}
input[type=checkbox] {margin:0;accent-color:#5c4ecf;width:15px;height:15px;}
input[type=range] {width:100%;margin:3px 0;accent-color:#5c4ecf;}
.hint {background:var(--fill);border-radius:10px;padding:10px 12px;}
.sample {border:1px solid var(--border);background:var(--fill);padding:10px 14px;border-radius:10px;font-size:15px;line-height:1.65;}
.foot {padding:15px 20px 19px;gap:8px;}
.primary,.primary:hover {background:#574acf;color:#fff;font-weight:600;min-height:39px;flex:1;font-size:13.5px;}
.secondary {background:var(--fill);font-size:13px;min-height:39px;}
.toast {bottom:80px;max-width:min(330px,calc(100vw - 36px));border-radius:14px;padding:12px 14px;font-size:13px;}
.toast button {font-size:12px;background:var(--tint);color:var(--accent);white-space:nowrap;}
@media(prefers-reduced-motion:reduce){.toggle::before{transition:none}}
`;

function element(tag, className, value) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (value != null) el.textContent = value;
  return el;
}

function icon(type) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', type === 'brand' ? 26 : 18);
  svg.setAttribute('height', type === 'brand' ? 26 : 18);
  const paths = {
    brand: [['M3 6h11a4 4 0 0 1 0 8h-3', '#fff'], ['M21 18H10a4 4 0 0 1 0-8h3', '#84f1d4']],
    close: [['M5 5l14 14M19 5 5 19']], arrow: [['M3 12h18m-7-7 7 7-7 7']]
  };
  for (const [d, stroke] of paths[type]) {
    const path = document.createElementNS(svg.namespaceURI, 'path');
    for (const [k, v] of Object.entries({ d, fill: 'none', stroke: stroke || 'currentColor',
      'stroke-linecap': 'round', 'stroke-width': type === 'brand' ? 2.6 : 1.8 })) path.setAttribute(k, v);
    svg.append(path);
  }
  return svg;
}

function action(label, cls, run, image) {
  const button = element('button', cls, image ? '' : label);
  button.type = 'button';
  if (image) {
    button.append(icon(image));
    button.title = label;
    button.setAttribute('aria-label', label);
  }
  button.addEventListener('click', run);
  return button;
}

function field(label, control) {
  const container = element('label', 'field', label);
  container.append(control);
  return container;
}

function select(options, value) {
  const control = element('select');
  for (const [key, text] of Object.entries(options)) control.add(new Option(Array.isArray(text) ? text[0] : text, key));
  control.value = value;
  return control;
}

function check(text, checked) {
  const node = element('label', 'check');
  const input = element('input');
  input.type = 'checkbox';
  input.checked = checked;
  node.append(input, text);
  return node;
}

const notes = {
  edge: '在本机翻译。首次使用时，浏览器会下载语言模型。若识别有误，请手动选择原文语言。',
  azure: '向微软发送待译句子，并请求词语对齐。部分语言对和常见短句可能只返回译文。',
  google: '向 Google Cloud 发送待译句子，使用 Basic v2 接口。请留意账户配额和费用。',
  baidu: '向百度通用文本翻译服务发送待译句子。请使用该服务的 APP ID 与密钥。',
  custom: '向指定地址发送句子和语言代码，接收 JSON 译文与可选词组。请仅使用可信服务。',
  ai: '向兼容 Chat Completions 的接口提交原文，请求结构化译文和词组。模型调用可能计费。'
};

export class Panel {
  constructor(config, apply) {
    this.apply = apply;
    this.config = config;
    const host = element('jq-reader-ui');
    if (location.hostname === '127.0.0.1' && /^\/[a-f0-9]{32}\/check$/.test(location.pathname)) {
      host.dataset.version = '{{version}}';
    }
    host.setAttribute('translate', 'no');
    document.documentElement.append(host);
    this.root = host.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(panelCSS);
    this.root.adoptedStyleSheets = [sheet];
    const shell = element('div', 'shell');
    shell.lang = 'zh-CN';
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('class', 'overlay');
    this.svg.setAttribute('aria-hidden', 'true');
    this.badge = action(BRAND + ' · 双语设置', 'badge', () => this.open(), 'brand');
    this.panel = element('section', 'panel');
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-label', BRAND + ' · 双语阅读设置');
    this.toast = element('div', 'toast');
    this.toast.setAttribute('role', 'status');
    this.panel.hidden = this.toast.hidden = true;
    this.badge.hidden = !config.launcher;
    shell.append(this.svg, this.badge, this.panel, this.toast);
    this.root.append(shell);
    this.root.addEventListener('keydown', event => {
      if (event.key === 'Escape') this.close();
      event.stopPropagation();
    });
    for (const type of ['keyup', 'keypress', 'input', 'click']) this.root.addEventListener(type, e => e.stopPropagation());
  }

  close() {
    this.panel.hidden = true;
    this.panel.replaceChildren();
    this.badge.hidden = !this.config.launcher;
    this.badge.focus({ preventScroll: true });
  }

  open() {
    const c = this.config;
    this.panel.hidden = false;
    this.toast.hidden = this.badge.hidden = true;
    const header = element('div', 'header');
    const logo = element('div', 'logo');
    logo.append(icon('brand'));
    const name = element('div');
    name.append(element('div', 'title', BRAND), element('div', 'sub', '双语对照阅读 · v{{version}}'));
    const identity = element('div', 'identity');
    identity.append(logo, name);
    header.append(identity, action('关闭设置', 'quiet', () => this.close(), 'close'));
    const bar = element('div', 'bar');
    const info = element('div');
    this.status = element('div', 'status');
    this.status.setAttribute('aria-live', 'polite');
    const scope = this.chineseTitle ? '本站中文页双语' : '本站双语';
    info.append(element('strong', '', scope), this.status);
    const toggle = action('', 'toggle', () => {
      if (c.enabled) { this.apply({ ...c, enabled: false }); this.open(); }
      else save();
    });
    toggle.setAttribute('role', 'switch');
    toggle.setAttribute('aria-label', scope);
    toggle.setAttribute('aria-checked', String(c.enabled));
    bar.append(info, toggle);
    const tabs = element('div', 'tabs');
    const general = element('div', 'body'), styles = element('div', 'body'), models = modelManager();
    const tab = which => { general.hidden = which !== false; styles.hidden = which !== true; models.hidden = which !== 'models'; basic.setAttribute('aria-pressed', String(which === false)); look.setAttribute('aria-pressed', String(which === true)); manage.setAttribute('aria-pressed', String(which === 'models')); if (which === 'models') models.load(); };
    const basic = action('翻译设置', '', () => tab(false));
    const look = action('显示样式', '', () => tab(true));
    const manage = action('模型管理', '', () => tab('models'));
    tabs.append(basic, look, manage);
    tab(false);

    const langs = element('div', 'row');
    const source = select({ auto: '自动识别', ...LANGUAGES }, c.source), target = select(LANGUAGES, c.target);
    const arrow = element('span', 'arrow');
    arrow.append(icon('arrow'));
    langs.append(field('原文语言', source), arrow, field('目标语言', target));
    const service = select(SERVICES, c.service), details = element('div', 'details'), hint = element('div', 'hint');
    const extra = check('额外查词辅助对齐（可能增加费用）', c.extra);
    const fields = new Map();
    const fill = () => {
      details.replaceChildren();
      fields.clear();
      const key = service.value, item = c.accounts[key] || {};
      const add = (id, title, placeholder, secret = false) => {
        const input = element('input');
        input.type = secret ? 'password' : 'text';
        input.autocomplete = 'off';
        input.spellcheck = false;
        input.value = secret ? '' : item[id] || '';
        input.placeholder = secret && item[id] ? '已保存，留空保留' : placeholder;
        fields.set(id, input);
        details.append(field(title, input));
      };
      if (key === 'custom' || key === 'ai') add('url', '完整接口地址', 'https://…');
      if (key === 'ai') add('model', '模型名称', '模型 ID');
      if (key === 'baidu') add('appid', 'APP ID', '百度翻译 APP ID');
      if (key === 'azure') add('region', '区域（按资源填写）', '如 eastasia');
      if (key !== 'edge') {
        add('key', '接口密钥', ['custom', 'ai'].includes(key) ? '可选的 Bearer Token' : '请输入密钥', true);
        if (item.key) details.append(action('清除已保存的密钥', 'secondary', () => {
          const accounts = { ...c.accounts, [key]: { ...item, key: '' } };
          this.apply({ ...c, accounts, enabled: c.enabled && key !== c.service });
          this.open();
        }));
      }
      extra.hidden = !['google', 'baidu'].includes(key);
      hint.textContent = notes[key];
    };
    service.onchange = fill;
    fill();
    general.append(langs, field('翻译接口', service), details, extra, hint);

    const sample = element('div', 'sample');
    const size = element('input'), gap = element('input');
    Object.assign(size, { type: 'range', min: 70, max: 125, value: c.size });
    Object.assign(gap, { type: 'range', min: 2, max: 18, value: c.gap });
    const sizes = element('div', 'row');
    const sizeLabel = field('译文字号', size), gapLabel = field('行间距', gap);
    sizes.append(sizeLabel, gapLabel);
    const palette = select({ iris: '鸢尾', vivid: '明亮', soft: '柔和' }, c.palette);
    const line = select({ solid: '实线', dashed: '虚线', dotted: '点线' }, c.line);
    const options = element('div', 'row');
    options.append(field('配色', palette), field('下划线', line));
    const underline = check('同色下划线', c.underline), curves = check('悬停连线', c.curves);
    const launcher = check('显示右下角入口', c.launcher);
    const switches = element('div', 'row');
    switches.append(underline, curves);
    styles.append(sample, sizes, options, switches, launcher);
    const preview = () => {
      sizeLabel.firstChild.data = '译文字号 ' + size.value + '%';
      gapLabel.firstChild.data = '行间距 ' + gap.value + ' px';
      sample.replaceChildren();
      for (const [i, labels] of [['Read', ' together.'], ['一起', '阅读。']].entries()) {
        const row = element('div');
        if (i) { row.style.fontSize = size.value + '%'; row.style.paddingTop = gap.value + 'px'; }
        labels.forEach((label, j) => {
          const span = element('span', '', label);
          if (underline.firstChild.checked) span.style.textDecoration = 'underline ' + line.value + ' 2px ' + ink(palette.value, i ^ j);
          row.append(span);
        });
        sample.append(row);
      }
    };
    styles.oninput = preview;
    preview();

    const foot = element('div', 'foot');
    const save = () => {
      const key = service.value, item = { ...c.accounts[key] };
      for (const [id, input] of fields) {
        if (id !== 'key' || input.value.trim()) item[id] = input.value.trim();
      }
      if (item.url !== c.accounts[key]?.url && !fields.get('key')?.value.trim()) item.key = '';
      const next = { ...c, enabled: true, service: key, accounts: { ...c.accounts, [key]: item },
        source: source.value, target: target.value, size: +size.value, gap: +gap.value, line: line.value,
        palette: palette.value, curves: curves.firstChild.checked, underline: underline.firstChild.checked,
        launcher: launcher.firstChild.checked, extra: extra.firstChild.checked };
      try {
        validate(next);
        this.apply(next, true, true);
        this.close();
      } catch (error) {
        this.status.textContent = error instanceof ReaderError ? error.message : '设置未保存，请检查油猴权限。';
        this.status.className = 'status err';
        tab(false);
        this.panel.scrollTop = 0;
      }
    };
    if (c.enabled) foot.append(action('重试', 'secondary', () => { this.close(); this.apply(c); }));
    foot.append(action(c.enabled ? '保存并应用' : '开启' + scope, 'primary', save));
    this.panel.replaceChildren(header, bar, tabs, general, styles, models, foot);
    this.show(this.state || {});
    toggle.focus({ preventScroll: true });
  }

  show(state = {}) {
    this.state = state;
    const { error, count = 0, pending, message } = state;
    const enabled = this.config.enabled;
    const text = !enabled ? (this.chineseTitle ? '中文标题 · 可手动开启' : '本网站尚未开启') : error || message ||
      ('已翻译 ' + count + ' 句' + (pending ? ' · 正在翻译' : ''));
    this.badge.dataset.state = !enabled ? 'off' : error ? 'error' : 'on';
    this.badge.title = BRAND + ' · ' + text;
    if (!this.panel.hidden) {
      this.status.textContent = text;
      this.status.className = 'status' + (error ? ' err' : enabled ? ' on' : '');
    }
    if (!enabled || !this.panel.hidden || !(error || message)) { this.toast.hidden = true; return; }
    this.toast.hidden = false;
    this.toast.replaceChildren(element('span', error ? 'err' : '', text));
    if (error) this.toast.append(action('设置', '', () => this.open()));
  }
}
function modelManager() {
  const root = element('div', 'body'), info = element('div', 'hint'), list = element('div', 'details');
  const keys = Object.keys(LANGUAGES), source = select(LANGUAGES, keys[0]);
  const entries = keys.flatMap(from => keys.filter(to => to !== from).map(to => ({ from, to, status: 'checking', error: '', progress: 0 })));
  let loaded = false, checking = true, busy = false, last = null;
  source.addEventListener('change', () => render());
  root.append(info, field('源语言', source), list);
  const ready = e => e.status === 'downloadable' || e.status === 'downloading';
  const render = () => {
    const unavailable = entries.filter(e => e.status === 'unavailable').length, errors = entries.filter(e => e.status === 'error').length;
    const current = busy ? entries.find(e => e.status === 'loading') : last, failed = entries.find(e => e.error); info.textContent = '按源语言查看翻译方向。状态仅代表本站，启用不一定需要重新下载。' + (current ? (busy ? ' 正在处理：' : ' 本站已启用：') + LANGUAGES[current.from][0] + ' → ' + LANGUAGES[current.to][0] + '。' : '') + (unavailable ? ' 有方向不可用。' : '') + (failed ? ' 失败：' + LANGUAGES[failed.from][0] + ' → ' + LANGUAGES[failed.to][0] + '：' + failed.error : (errors ? ' 有方向检查失败。' : ''));
    list.replaceChildren();
    for (const e of entries.filter(item => item.from === source.value)) { const row = element('div', 'row'); const label = e.status === 'loading' ? '加载 ' + e.progress + '%' : ({ checking: '检查中', available: '本网站可用', downloadable: '启用/下载', downloading: '下载中', unavailable: '不可用', error: '检查失败' })[e.status] || e.status; const button = action(label, 'secondary', () => start(e)); button.disabled = checking || busy || !ready(e); row.append(element('span', '', LANGUAGES[e.to][0]), button); if (e.error) row.append(element('span', 'err', e.error)); list.append(row); }

  };
  const start = e => {
    if (!e || busy || checking || !ready(e)) return;
    const prior = e.status; busy = true; e.status = 'loading'; e.error = ''; e.progress = 0; render();
    try { const promise = globalThis.Translator.create({ sourceLanguage: e.from, targetLanguage: e.to, monitor: m => m.addEventListener('downloadprogress', event => { e.progress = Math.round(100 * event.loaded / (event.total || 1)); render(); }) }); Promise.resolve(promise).then(session => { session.destroy(); e.status = 'available'; last = e; }).catch(error => { e.status = prior; e.error = error.message || String(error); }).finally(() => { busy = false; render(); }); } catch (error) { e.status = prior; e.error = error.message || String(error); busy = false; render(); }

  };
  root.load = () => {
    if (loaded) return; loaded = true;
    if (!globalThis.Translator?.availability || !globalThis.Translator?.create) { entries.forEach(e => { e.status = 'unavailable'; }); checking = false; render(); return; }
    Promise.all(entries.map(async e => { try { e.status = await globalThis.Translator.availability({ sourceLanguage: e.from, targetLanguage: e.to }); } catch (error) { e.status = 'error'; e.error = error.message || String(error); } })).finally(() => { checking = false; render(); });
    render();

  };
  render();
  return root;
}