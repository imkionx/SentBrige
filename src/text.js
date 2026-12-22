export const LANGUAGES = {
  'zh-Hans': ['简体中文', 'zh-CN', 'zh'], 'zh-Hant': ['繁體中文', 'zh-TW', 'cht'],
  en: ['英语', 'en', 'en'], ja: ['日语', 'ja', 'jp'], ko: ['韩语', 'ko', 'kor'],
  fr: ['法语', 'fr', 'fra'], de: ['德语', 'de', 'de'], es: ['西班牙语', 'es', 'spa'],
  it: ['意大利语', 'it', 'it'], pt: ['葡萄牙语', 'pt', 'pt'], ru: ['俄语', 'ru', 'ru'],
  ar: ['阿拉伯语', 'ar', 'ara'], th: ['泰语', 'th', 'th'], vi: ['越南语', 'vi', 'vie'],
  nl: ['荷兰语', 'nl', 'nl'], tr: ['土耳其语', 'tr', 'tr']
};

export function languageTag(value) {
  const code = (value || '').toLowerCase().replaceAll('_', '-');
  if (/^zh\b/.test(code)) return /-(hant|hk|tw|mo)\b/.test(code) ? 'zh-Hant' : 'zh-Hans';
  return code.split('-')[0];
}

// Mixed titles often include a long Latin product name. Don't require a Han majority.
export function hasChineseTitle(title, hint = '') {
  return /\p{Script=Han}/u.test(title) &&
    !/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(title) &&
    !['ja', 'ko'].includes(languageTag(hint));
}

export function guessLanguage(text, hint = '') {
  const lang = languageTag(hint);
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return 'ja';
  if (/\p{Script=Hangul}/u.test(text)) return 'ko';
  if (/\p{Script=Thai}/u.test(text)) return 'th';
  if (/\p{Script=Arabic}/u.test(text)) return 'ar';
  if (/\p{Script=Cyrillic}/u.test(text)) return ['uk', 'bg', 'be'].includes(lang) ? lang : 'ru';
  const han = text.match(/\p{Script=Han}/gu)?.length || 0;
  if (han && han * 3 >= (text.match(/[a-z]/gi)?.length || 0)) {
    if (lang === 'ja' || lang === 'zh-Hant') return lang;
    return /[這們學書語網頁國讀與時開關體譯萬東為]/u.test(text) ? 'zh-Hant' : 'zh-Hans';
  }
  if (lang && !['zh-Hans', 'zh-Hant', 'ja', 'ko', 'th', 'ar', 'ru', 'und'].includes(lang)) return lang;
  return 'en';
}

const segmenters = new Map();
function segments(text, granularity, locale) {
  if (!Intl.Segmenter) return null;
  const lang = Object.hasOwn(LANGUAGES, locale) ? locale : 'en';
  const key = granularity + lang;
  if (!segmenters.has(key)) segmenters.set(key, new Intl.Segmenter(lang, { granularity }));
  return segmenters.get(key).segment(text);
}

export function words(text, lang) {
  const parts = segments(text, 'word', lang);
  if (parts) return Array.from(parts).filter(p => p.isWordLike)
    .map(p => ({ text: p.segment, start: p.index, end: p.index + p.segment.length }));
  return Array.from(text.matchAll(/\p{Script=Han}|[\p{L}\p{N}]+/gu),
    m => ({ text: m[0], start: m.index, end: m.index + m[0].length }));
}

// Return offsets in the original UTF-16 text, trimming whitespace without losing positions.
export function sentences(raw, lang, limit = 1100) {
  const chunks = [];
  const parts = segments(raw, 'sentence', lang) ||
    Array.from(raw.matchAll(/[^.!?。！？\n]+[.!?。！？]*|[.!?。！？]+/gu), m => ({ index: m.index, segment: m[0] }));
  for (const part of parts) {
    let start = part.index;
    const end = start + part.segment.trimEnd().length;
    while (start < end) {
      let stop = Math.min(end, start + limit);
      if (stop < end) {
        const split = raw.slice(start, stop).search(/[\s,，、;；][^\s,，、;；]*$/u);
        if (split > limit / 2) stop = start + split + 1;
        if (/[\uD800-\uDBFF]/.test(raw[stop - 1])) stop--;
      }
      const text = raw.slice(start, stop).trim();
      if (/\p{L}/u.test(text) && !/^(https?:\/\/|www\.)\S+$|^[^\s@]+@[^\s@]+$/i.test(text)) {
        const index = raw.indexOf(text, start);
        chunks.push({ start: index, end: index + text.length, text });
      }
      start = stop;
    }
  }
  return chunks;
}

// Collapse HTML formatting whitespace, remembering where every boundary came from.
export function normalizeRun(raw, preserveLines) {
  const boundaries = [0];
  let text = '', offset = 0;
  for (const m of raw.matchAll(preserveLines ? /[ \t\f]+|[^]/g : /[\t\n\r\f ]+|[^]/g)) {
    text += /[\t\f\n\r ]/.test(m[0]) && !(preserveLines && /[\r\n]/.test(m[0])) ? ' ' : m[0];
    boundaries.push(offset += m[0].length);
  }
  return { text, boundaries };
}
