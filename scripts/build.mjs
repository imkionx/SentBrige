import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { Script } from 'node:vm';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const read = path => readFileSync(path, 'utf8').replace(/\r\n/g, '\n').trimEnd();
const manifest = readFileSync('package.json', 'utf8');
const { version: declared } = JSON.parse(manifest);
const header = read('src/header.txt');
// All imports are named, local and on one line. Keep the release readable and dependency-free.
const names = ['text', 'align', 'baidu', 'providers', 'queue', 'markers', 'reader', 'panel', 'main'];
const code = names.map(name => {
  const module = read('src/' + name + '.js')
    .replace(/^import \{[^\n]+\} from '\.\/[\w-]+\.js';\n/gm, '')
    .replace(/^export (?=(?:async )?(?:function|class|const) )/gm, '');
  return '// src/' + name + '.js\n' + module.trim();
}).join('\n\n');
const template = header + "\n\n(() => {\n'use strict';\n\n" + code + '\n})();\n';
const compose = version => template.replaceAll('{{version}}', version);
const path = 'dist/SentBrige.user.js';
const previous = existsSync(path) ? read(path) : null;
const saved = previous?.match(/^\/\/ @version\s+(\d+\.\d+\.\d+)$/m)?.[1];
if (previous !== null && !saved) throw Error('Cannot determine the installed script version in ' + path);
const release = process.argv.includes('--release');
if (release && (process.argv.includes('--stdout') || process.argv.includes('--check'))) throw Error('Use --release only for final builds');
const version = release ? declared.replace(/\d+$/, patch => String(BigInt(patch) + 1n)) : declared;
const changed = previous !== null && previous !== compose(version).trimEnd();
const output = compose(version);
new Script(output);
if (process.argv.includes('--stdout')) {
  process.stdout.write(output);
} else {
  if (process.argv.includes('--check')) {
    if (changed || !previous || declared !== version) throw Error('Run node scripts/build.mjs to update ' + path);
  } else if (changed || !previous || release) {
    mkdirSync('dist', { recursive: true });
    if (declared !== version) {
      writeFileSync('package.json', manifest.replace(/("version"\s*:\s*")[^"]+"/, (_, prefix) => prefix + version + '"'));
    }
    writeFileSync(path, output);
  }
  console.log(path, version, Buffer.byteLength(output), 'bytes');
}
