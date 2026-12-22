import { BRAND, DEFAULTS, Panel } from './panel.js';
import { Reader } from './reader.js';
import { ReaderError, validate } from './providers.js';
import { hasChineseTitle } from './text.js';

function startSentBrige() {
  if (!document.body || window.top !== window || !document.documentElement.matches('html')) return;
  // Keep the installer's temporary navigation tab free of reader UI and requests.
  if (location.hostname === '127.0.0.1' && /^\/[a-f0-9]{32}\/permissions$/.test(location.pathname)) return;
  console.info('[' + BRAND + '] v{{version}}');
  // Keep the original per-site keys when upgrading an existing script in place.
  const storageKey = 'juqiao:v1:' + location.origin;
  const isChinese = () => hasChineseTitle(document.title, document.documentElement.lang);
  const settings = chinese => {
    const { enabled, chineseEnabled, ...preferences } = GM_getValue(storageKey, {});
    return { ...DEFAULTS, ...preferences, enabled: chinese ? chineseEnabled === true : enabled ?? DEFAULTS.enabled };
  };
  let chinese = isChinese();
  const initial = settings(chinese);
  let reader;
  const panel = new Panel(initial, apply);
  panel.chineseTitle = chinese;
  function apply(config, persist = true, allowRestyle = false) {
    if (persist) {
      // Share language and style choices, but keep both switches independent.
      // Read the other switch again in case another tab has changed it.
      const { enabled, ...preferences } = config;
      GM_setValue(storageKey, { ...GM_getValue(storageKey, {}), ...preferences,
        [chinese ? 'chineseEnabled' : 'enabled']: enabled });
    }
    panel.config = config;
    if (allowRestyle && reader?.restyle(config)) return;
    reader?.stop();
    reader = null;
    panel.show();
    if (!config.enabled) return;
    try {
      validate(config);
      reader = new Reader(config, panel.svg, state => panel.show(state));
    } catch (error) {
      panel.show({ error: error instanceof ReaderError ? error.message : '启动失败，请检查浏览器版本和油猴权限。' });
    }
  }
  GM_registerMenuCommand(BRAND + ' · 翻译与显示设置', () => panel.open());
  GM_registerMenuCommand(BRAND + ' · 切换双语', () => {
    panel.close();
    apply({ ...panel.config, enabled: !panel.config.enabled });
  });
  apply(initial, false);
  // Single-page sites can replace the title element or update its text in place.
  const monitor = new MutationObserver(() => {
    const next = isChinese();
    if (next === chinese) return;
    chinese = next;
    panel.chineseTitle = next;
    apply(settings(next), false);
    if (!panel.panel.hidden) panel.open();
  });
  if (document.head) monitor.observe(document.head, { childList: true, subtree: true, characterData: true });
  monitor.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
}

startSentBrige();
