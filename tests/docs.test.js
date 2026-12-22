import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { align } from '../src/align.js';

test('published examples parse, preserve sentence order and locate the illustrated phrases', () => {
  const doc = readFileSync('docs/api.md', 'utf8');
  const [input, mapped, plain, chat] = Array.from(doc.matchAll(/```json\s+([\s\S]*?)```/g), m => JSON.parse(m[1]));
  assert.equal(input.texts.length, mapped.translations.length);
  assert.deepEqual(plain.translations, mapped.translations.map(t => t.text));
  for (const [i, entry] of mapped.translations.entries()) {
    const text = input.texts[i];
    const groups = align(text, entry, 'en', input.target);
    assert.equal(groups.length, entry.pairs.length);
    for (const [j, {source, target}] of entry.pairs.entries()) {
      assert.deepEqual(groups[j].s.map(span => text.slice(...span)), [source].flat());
      assert.deepEqual(groups[j].t.map(span => entry.text.slice(...span)), [target].flat());
    }
  }
  const offsets = JSON.parse(doc.match(/`(\[\[\d[\d, \[\]]*\]\])`/)[1]);
  assert.deepEqual(offsets.map(span => input.texts[0].slice(...span)), ['turn', 'off']);
  assert.equal(JSON.parse(chat.choices[0].message.content).translations[0].text, '阅读。');
});

test('local documentation links point to files included in the project', () => {
  for (const name of ['README.md', 'README.en.md', 'docs/api.md', 'docs/usage.md', 'docs/installer.md', 'CONTRIBUTING.md', 'CHANGELOG.md']) {
    const doc = readFileSync(name, 'utf8');
    for (const [, ref] of doc.matchAll(/\]\(([^)]+)\)/g)) {
      if (!ref.startsWith('https://')) assert.ok(existsSync(resolve(dirname(name), ref.split('#')[0])), name + ' → ' + ref);
    }
  }
});

test('both READMEs point to the same versioned release files', () => {
  const { version, repository } = JSON.parse(readFileSync('package.json', 'utf8'));
  const repo = repository.url.replace(/^git\+https:\/\/github\.com\//, '').replace(/\.git$/, '');
  const base = 'https://github.com/' + repo + '/releases/download/v' + version + '/';
  const files = [
    'https://raw.githubusercontent.com/' + repo + '/v' + version + '/dist/SentBrige.user.js',
    base + 'SentBrige-Setup-' + version + '.exe',
    base + 'SentBrige-' + version + '.zip',
    base + 'SHA256SUMS-' + version + '.txt'
  ];
  for (const name of ['README.md', 'README.en.md']) {
    const doc = readFileSync(name, 'utf8');
    for (const link of files) assert.ok(doc.includes('](' + link + ')'), name + ' → ' + link);
  }
});
