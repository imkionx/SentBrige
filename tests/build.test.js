import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, cpSync, readFileSync, writeFileSync, appendFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve, join, dirname } from 'node:path';

test('regular builds keep the version; release increments once', t => {
    const work = resolve('.work');
  mkdirSync(work, { recursive:true });
  const cwd = mkdtempSync(join(work, 'build-test-'));
  t.after(() => {
    if (dirname(cwd) === work && cwd.startsWith(join(work, 'build-test-'))) rmSync(cwd, { recursive:true });
  });
  cpSync('src', join(cwd,'src'), { recursive:true });
  cpSync('scripts', join(cwd,'scripts'), { recursive:true });
  const manifest = join(cwd,'package.json');
  const dist = join(cwd,'dist','SentBrige.user.js');
  const version = () => JSON.parse(readFileSync(manifest,'utf8')).version;
  const build = (...args) => execFileSync(process.execPath, ['scripts/build.mjs', ...args],
    { cwd, encoding:'utf8', stdio:'pipe' });
  writeFileSync(manifest, JSON.stringify({version:'1.0.9',type:'module'}));
  build();
  const original = readFileSync(dist,'utf8');
  const names = [...original.matchAll(/^\/\/ @name(?::\S+)?[ \t]+(.*)$/gm)];
  assert.deepEqual(names.map(match => match[1]), ['句桥 SentBrige']);
  assert.match(original, /@version\s+1\.0\.9\n/);
  appendFileSync(join(cwd,'src','main.js'), '\n// changed source\n');
  assert.throws(() => build('--check'), /Run node scripts\/build/);
  const preview = build('--stdout');
  assert.equal(version(),'1.0.9');
  assert.equal(readFileSync(dist,'utf8'),original);
  assert.match(preview, /@version\s+1\.0\.9\n/);
  assert.match(preview, /双语对照阅读 · v1\.0\.9/);
  build();
  assert.equal(version(),'1.0.9');
  assert.equal(readFileSync(dist,'utf8'),preview);
  build('--check');
  appendFileSync(join(cwd,'src','reader.js'), '\n// another change\n');
  build();
  assert.equal(version(),'1.0.9');
  assert.throws(() => build('--release','--check'), /Use --release/);
  build('--release');
  assert.equal(version(),'1.0.10');
  assert.match(readFileSync(dist,'utf8'), /@version\s+1\.0\.10\n/);
  build('--check');
  build();
  assert.equal(version(),'1.0.10');
});
