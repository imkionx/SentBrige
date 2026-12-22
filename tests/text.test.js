import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRun, sentences, guessLanguage, languageTag, hasChineseTitle } from '../src/text.js';
import { align, mergePairs, projection } from '../src/align.js';
import { ink } from '../src/markers.js';

test('Chinese titles use Han characters, even with long brand names', () => {
  for (const title of ['中文教程', '繁體網站', 'SentBrige Bilingual Reader | 帮助']) assert.ok(hasChineseTitle(title, 'en'));
  for (const title of ['', 'Software still starts with you', '日本語の本', '地圖 보기']) {
    assert.equal(hasChineseTitle(title, 'zh-CN'), false);
  }
  assert.equal(hasChineseTitle('東京新聞', 'ja-JP'), false);
});

test('whitespace normalization keeps exact offsets through a sentence boundary', () => {
  const raw = '  Travel\n  far. \t Go home!  今天好。明天呢？';
  const { text, boundaries } = normalizeRun(raw);
  assert.equal(text, ' Travel far. Go home! 今天好。明天呢？');
  const parts = sentences(text, 'en').map(({ start, end }) => raw.slice(boundaries[start], boundaries[end]));
  assert.deepEqual(parts, ['Travel\n  far.', 'Go home!', '今天好。', '明天呢？']);
  assert.equal(normalizeRun('a   b\nc', true).text, 'a b\nc');
});

test('skip standalone addresses and numbers, keep long chunks valid UTF-16', () => {
  for (const raw of ['123.', 'a@example.org', 'https://example.org/test']) assert.deepEqual(sentences(raw, 'en'), []);
  const raw = 'A'.repeat(1099) + '📖' + 'B'.repeat(1105);
  const parts = sentences(raw, 'en');
  assert.ok(parts.every(c => c.text.length <= 1100 && c.text.isWellFormed()));
  assert.equal(parts.map(c => c.text).join(''), raw);
});

test('language tags and mixed-page hints', () => {
  assert.equal(languageTag('zh_Hant_TW'), 'zh-Hant');
  assert.equal(guessLanguage('読みます', 'en'), 'ja');
  assert.equal(guessLanguage('Good morning', 'zh-CN'), 'en');
  assert.equal(guessLanguage('今天学习', 'en'), 'zh-Hans');
  assert.equal(guessLanguage('晚安', 'zh-TW'), 'zh-Hant');
  assert.equal(guessLanguage('Hallo Welt', 'de-DE'), 'de');
});

test('projection offsets are inclusive, malformed ranges and split surrogates are dropped', () => {
  const pairs = projection('0:1-2:3 bad 3:6-0:1');
  assert.deepEqual(pairs, [{source:[0,2],target:[2,4]}, {source:[3,7],target:[0,2]}]);
  assert.deepEqual(mergePairs('A📖B', '书', [
    null, { source:[0,2], target:'书' }, { source:[2,4], target:'书' },
    { source:[3,6], target:'书' }, { source:'missing', target:'书' }
  ]), []);
});

test('merge overlapping many-to-many links transitively, allow reordered phrases', () => {
  const src = 'Turn the light off.', dst = '把灯关掉。';
  const pairs = [
    { source:'Turn',target:'关' }, { source:'off',target:'关掉' },
    { source:[15,18],target:'掉' }, { source:'the light',target:['把','灯'] }
  ];
  assert.deepEqual(align(src, {text:dst, pairs}, 'en', 'zh-Hans'), [
    { s:[[0,4],[15,18]], t:[[2,4]] }, { s:[[5,14]], t:[[0,2]] }
  ]);
  assert.deepEqual(mergePairs('circles', '在灯塔上空盘旋', [
    {source:[0,7],target:[[0,1],[3,7]]}
  ]), [{s:[[0,7]], t:[[0,1],[3,7]]}]);
});

test('repeated substrings consume successive occurrences', () => {
  const pair = { source:'go', target:'去' };
  assert.deepEqual(mergePairs('go, go', '去，去', [pair,pair]), [
    { s:[[0,2]], t:[[0,1]] }, { s:[[4,6]], t:[[2,3]] }
  ]);
});

test('anchor dictionary respects order changes and common particles', () => {
  const result = { text:'新的世界，我喜欢。', dictionary: new Map([['worlds','世界']]) };
  const groups = align('I like new worlds.', result, 'en', 'zh-Hans');
  assert.deepEqual(groups.map(g => result.text.slice(...g.t[0])), ['我', '喜欢', '新的', '世界']);
  assert.deepEqual(align('Une rose.', {text:'一朵玫瑰。'}, 'fr', 'zh-Hans'),
    [{ s:[[0,8]], t:[[0,4]] }]);
});

test('long sentences do not wrap around to a repeated palette entry', () => {
  const colors = Array.from({length:100}, (_, i) => ink('iris', i));
  assert.equal(new Set(colors).size, colors.length);
});
