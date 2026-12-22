import { words } from './text.js';

export function projection(proj) {
  if (typeof proj !== 'string') return [];
  return Array.from(proj.matchAll(/(?:^|\s)(\d+):(\d+)-(\d+):(\d+)(?=\s|$)/g),
    ([, a, b, c, d]) => ({ source: [+a, +b + 1], target: [+c, +d + 1] }));
}

function valid(text, [a, b]) {
  return Number.isInteger(a) && Number.isInteger(b) && a >= 0 && a < b && b <= text.length &&
    !/[\uDC00-\uDFFF]/.test(text[a]) && !/[\uDC00-\uDFFF]/.test(text[b] || '') &&
    /[\p{L}\p{N}]/u.test(text.slice(a, b));
}

function ranges(text, input, cursor) {
  if (Array.isArray(input) && typeof input[0] === 'number') input = [input];
  const result = [];
  for (const part of (Array.isArray(input) ? input : [input]).slice(0, 128)) {
    if (Array.isArray(part) && part.length === 2 && valid(text, part)) result.push([...part]);
    if (typeof part !== 'string' || !part.trim()) continue;
    let pos = text.indexOf(part, cursor.get(part) || 0);
    if (pos === -1) pos = text.indexOf(part);
    const span = [pos, pos + part.length];
    if (valid(text, span)) {
      result.push(span);
      cursor.set(part, span[1]);
    }
  }
  return result;
}

function compact(spans, text) {
  const out = [];
  for (const [a, b] of spans.sort((x, y) => x[0] - y[0])) {
    const prev = out.at(-1);
    if (prev && (a <= prev[1] || !text.slice(prev[1], a).trim())) prev[1] = Math.max(b, prev[1]);
    else out.push([a, b]);
  }
  return out;
}

// Shared spans on either side define a connected component, even across a reordering.
export function mergePairs(source, target, pairs) {
  const srcCursor = new Map(), dstCursor = new Map();
  const links = (Array.isArray(pairs) ? pairs : []).slice(0, 1500).map(pair => ({
    s: ranges(source, pair?.source, srcCursor), t: ranges(target, pair?.target, dstCursor)
  })).filter(pair => pair.s.length && pair.t.length);
  const parents = links.map((_, i) => i);
  function find(i) {
    while (parents[i] !== i) i = parents[i] = parents[parents[i]];
    return i;
  }
  for (const key of ['s', 't']) {
    const spans = links.flatMap((link, i) => link[key].map(([a, b]) => ({ a, b, i })));
    let right = -1, owner;
    for (const { a, b, i } of spans.sort((x, y) => x.a - y.a)) {
      if (a < right) parents[find(i)] = find(owner);
      if (b > right) { owner = i; right = b; }
    }
  }
  const grouped = new Map();
  links.forEach((link, i) => {
    const root = find(i);
    if (!grouped.has(root)) grouped.set(root, { s: [], t: [] });
    const group = grouped.get(root);
    group.s.push(...link.s);
    group.t.push(...link.t);
  });
  return Array.from(grouped.values(), group => ({
    s: compact(group.s, source), t: compact(group.t, target)
  }));
}

const hints = {
  i: '我', you: '你|您|你们', we: '我们|咱们', he: '他', she: '她', they: '他们|她们',
  my: '我的', your: '你的|您的', our: '我们的', it: '它', this: '这|这个', that: '那|那个',
  is: '是', are: '是', and: '和|与|并且', in: '在', on: '在', through: '通过', to: '到|向',
  from: '从|来自', of: '的', can: '可以|能', not: '不|没有', very: '非常|很', new: '新',
  read: '阅读|读', books: '书籍|书', book: '书籍|书', learn: '学习|学会', like: '喜欢|像',
  love: '爱|喜欢', world: '世界', hello: '你好|您好', language: '语言', languages: '语言'
};

function anchors(source, target, from, to, dictionary) {
  const candidates = [];
  const lower = target.toLowerCase();
  for (const word of words(source, from)) {
    const key = word.text.toLowerCase();
    const synonyms = to === 'zh-Hans' && from === 'en' && Object.hasOwn(hints, key) ? hints[key].split('|') : [];
    const options = new Set([dictionary?.get(word.text), word.text, ...synonyms]);
    for (const option of options) {
      if (!option) continue;
      const needle = option.toLowerCase().trim();
      if (!needle || !/[\p{L}\p{N}]/u.test(needle)) continue;
      let index = -1;
      for (let n = 0; n < 24; n++) {
        index = lower.indexOf(needle, index + 1);
        if (index < 0) break;
        const end = index + needle.length;
        if (/[\p{Script=Latin}\p{Script=Cyrillic}0-9]/u.test(needle) &&
            /[\p{Script=Latin}\p{Script=Cyrillic}0-9]/u.test((lower[index - 1] || '') + (lower[end] || ''))) continue;
        if (target.slice(index, end).toLowerCase() !== needle) continue;
        candidates.push({ source: [word.start, word.end], target: [index, end],
          score: needle.length - Math.abs(word.start / source.length - index / target.length) * .5 });
      }
    }
  }
  const used = new Set(), selected = [], taken = new Uint8Array(target.length);
  for (const pair of candidates.sort((a, b) => b.score - a.score)) {
    const [start, end] = pair.target;
    if (used.has(pair.source[0]) || taken.subarray(start, end).some(Boolean)) continue;
    selected.push(pair);
    used.add(pair.source[0]);
    taken.fill(1, start, end);
  }
  return selected;
}

function gaps(text, groups, key) {
  const occupied = groups.flatMap((g, id) => g[key].map(([a, b]) => ({ a, b, id })))
    .sort((x, y) => x.a - y.a);
  const open = [];
  let start = 0, left = -1;
  for (const { a, b, id } of [...occupied, { a: text.length, b: text.length, id: -2 }]) {
    const part = text.slice(start, a);
    const content = part.match(/[\p{L}\p{N}][\s\S]*/u);
    if (content) {
      const end = a - (part.match(/[^\p{L}\p{N}\p{M}]*$/u)[0].length);
      open.push({ left, right: id, span: [start + content.index, end] });
    }
    start = b;
    left = id;
  }
  return open;
}

// Prefer phrase-level links when evidence for an individual word is missing.
export function align(source, result, from, to) {
  const target = result.text;
  let groups = mergePairs(source, target, result.pairs);
  if (!groups.length) groups = mergePairs(source, target, anchors(source, target, from, to, result.dictionary));
  const src = gaps(source, groups, 's'), dst = gaps(target, groups, 't');
  for (let i = src.length - 1; i >= 0; i--) {
    const match = dst.findIndex(g => g.left === src[i].left && g.right === src[i].right);
    if (match >= 0) groups.push({ s: [src.splice(i, 1)[0].span], t: [dst.splice(match, 1)[0].span] });
  }
  if (src.length && dst.length) {
    groups.push({ s: src.map(g => g.span), t: dst.map(g => g.span) });
  } else {
    for (const [side, parts] of [['s', src], ['t', dst]]) {
      for (const part of parts) {
        const text = side === 's' ? source : target;
        const suffix = /^[的地得了着过们]$/u.test(text.slice(...part.span));
        const owner = part.right < 0 || (suffix && part.left >= 0) ? part.left : part.right;
        groups[owner]?.[side].push(part.span);
      }
    }
  }
  for (const group of groups) {
    group.s = compact(group.s, source);
    group.t = compact(group.t, target);
  }
  return groups.sort((a, b) => a.s[0][0] - b.s[0][0]);
}
