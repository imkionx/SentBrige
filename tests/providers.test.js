import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { TranslatorClient, endpoint, validate, ReaderError } from '../src/providers.js';
import { baiduSign } from '../src/baidu.js';
import { TranslationQueue } from '../src/queue.js';
import { DEFAULTS } from '../src/panel.js';

function settings(service, item = {}, extra = {}) {
  return { ...DEFAULTS, service, accounts:{[service]:item}, ...extra };
}
const client = (config, signal = new AbortController().signal) => new TranslatorClient(config, signal, () => {});
function fixture(data, status = 200) {
  const calls = [];
  globalThis.GM_xmlhttpRequest = options => {
    calls.push(options);
    const timer = setTimeout(() => options.onload({ status,
      responseText: JSON.stringify(typeof data === 'function' ? data(options) : data) }), 1);
    return { abort:() => clearTimeout(timer) };
  };
  return calls;
}
afterEach(() => { delete globalThis.GM_xmlhttpRequest; });

test('allow TLS and loopback, validate required service and language settings', () => {
  for (const url of ['http://localhost:8000/t','http://[::1]/t','https://example.org/t'])
    assert.equal(endpoint(url), url);
  for (const url of ['http://example.org/t','https://a:b@example.org/','file:///tmp','invalid'])
    assert.throws(() => endpoint(url), ReaderError);
  assert.throws(() => validate(settings('baidu', {key:'demo'})), /APP ID/);
  assert.throws(() => validate(settings('ai', {url:'https://example.org/'})), /模型/);
  assert.throws(() => validate({ ...DEFAULTS, source:'zh-Hans' }), /相同/);
});

test('Baidu signature matches the platform digest on UTF-8 and multi-block input', () => {
  for (const text of ['国語 📚\n& +', 'a'.repeat(48), 'word'.repeat(180)]) {
    assert.equal(baiduSign('id', text, '123', 'demo'),
      createHash('md5').update('id' + text + '123demo').digest('hex'));
  }
});

test('Baidu uses a signed form batch, no plaintext secret', async () => {
  const calls = fixture({ from:'en',trans_result:[{dst:'你好'},{dst:'世界'}] });
  const rows = await client(settings('baidu', {appid:'app', key:'fixture-only'})).translate(['Hello','world'], 'en');
  const form = new URLSearchParams(calls[0].data);
  assert.equal(form.get('q'), 'Hello\nworld');
  assert.equal(form.get('to'), 'zh');
  assert.equal(form.get('sign'), baiduSign('app','Hello\nworld',form.get('salt'),'fixture-only'));
  assert.ok(!calls[0].data.includes('fixture-only'));
  assert.deepEqual(rows.map(r => r.text), ['你好','世界']);
});

test('Azure requests alignment and parses detected language and projection', async () => {
  const calls = fixture([{detectedLanguage:{language:'en'},translations:[{text:'海',alignment:{proj:'0:2-0:0'}}]}]);
  const [row] = await client(settings('azure',{key:'demo',region:'eastasia'})).translate(['Sea'], 'en');
  assert.equal(calls[0].headers['Ocp-Apim-Subscription-Region'], 'eastasia');
  assert.match(calls[0].url, /includeAlignment=true/);
  assert.equal(row.detected, 'en');
  assert.deepEqual(row.pairs, [{source:[0,3],target:[0,1]}]);
});

test('Google uses Basic v2 tags, and extra vocabulary requests require opt-in', async () => {
  const calls = fixture(options => {
    const {q} = JSON.parse(options.data);
    return {data:{translations:q.map(t => ({translatedText:t === 'Sea' ? '海' : '蓝海'}))}};
  });
  const config = settings('google', {key:'demo'});
  await client(config).translate(['Blue Sea'], 'en');
  assert.equal(calls.length, 1);
  assert.deepEqual(JSON.parse(calls[0].data), {q:['Blue Sea'],target:'zh-CN',format:'text'});
  const [row] = await client({...config,extra:true}).translate(['Blue Sea'], 'en');
  assert.equal(calls.length, 3);
  assert.equal(row.dictionary.get('Sea'), '海');
});

test('custom and Chat Completions parse structured rows', async () => {
  const item = {url:'https://example.org/translate',key:'demo',model:'model-1'};
  const translations = [{text:'蓝',pairs:[{source:'blue',target:'蓝'}]}];
  const calls = fixture({ translations });
  const expected = await client(settings('custom',item)).translate(['blue'], 'en');
  assert.equal(calls[0].headers.Authorization, 'Bearer demo');
  assert.equal(calls[0].anonymous, true);
  assert.deepEqual(JSON.parse(calls[0].data), {texts:['blue'],source:'auto',target:'zh-Hans'});
  const ai = fixture({choices:[{message:{content:JSON.stringify({translations})}}]});
  assert.deepEqual(await client(settings('ai',item)).translate(['blue'], 'en'), expected);
  const request = JSON.parse(ai[0].data);
  assert.equal(request.model,'model-1');
  assert.equal(request.stream, false);
  assert.equal(request.messages[1].content, calls[0].data);
});

test('reject wrong count and error responses without echoing server data', async () => {
  const api = client(settings('custom', {url:'https://example.org/'}));
  fixture({translations:[]});
  await assert.rejects(api.translate(['x'],'en'), /条数/);
  fixture({error:'private'},429);
  await assert.rejects(api.translate(['x'],'en'), error => /429/.test(error.message) && !error.message.includes('private'));
});

test('queue deduplicates in-flight and completed paragraphs, drops stale jobs', async () => {
  const calls = fixture({translations:['海']});
  const session = new AbortController(), sub = new AbortController(), stale = new AbortController();
  const queue = new TranslationQueue(settings('custom',{url:'https://example.org/'}),session.signal,()=>{},assert.fail);
  const get = () => queue.get('Sea','en',sub.signal);
  const dropped = queue.get('Gone','en',stale.signal);
  const skipped = assert.rejects(dropped,{name:'AbortError'});
  stale.abort();
  const [a,b] = await Promise.all([get(),get()]);
  await skipped;
  assert.equal(a,b);
  assert.equal(a,await get());
  assert.equal(calls.length,1);
  assert.deepEqual(JSON.parse(calls[0].data).texts,['Sea']);
  session.abort();
  assert.equal(queue.cache.size,0);
});

test('aborting a page cancels a pending GM request', async () => {
  const ctrl = new AbortController();
  let aborted = false;
  globalThis.GM_xmlhttpRequest = () => ({ abort() { aborted = true; } });
  const api = client(settings('custom',{url:'https://example.org/'}),ctrl.signal);
  const request = api.translate(['Sea'],'en');
  ctrl.abort();
  await assert.rejects(request,{name:'AbortError'});
  assert.ok(aborted);
});
test('local translator retries an UnknownError using a fresh session', async () => {
  let opens = 0, destroyed = 0;
  const calls = [];
  const api = client(settings('edge', {}, { underline: false, curves: false, source: 'zh-Hans', target: 'en' }));
  api.openSession = async () => { const id = ++opens; return { destroy() { destroyed++; }, async translate(value) { calls.push([id, value]); if (id === 1) throw new DOMException('temporary', 'UnknownError'); return 'translated ' + value; } }; };
  const rows = await api.local(['first', 'second'], 'zh-Hans');
  assert.deepEqual(rows.map(row => row.text), ['translated first', 'translated second']);
  assert.equal(opens, 2);
  assert.equal(destroyed, 1);
  assert.deepEqual(calls, [[1, 'first'], [2, 'first'], [2, 'second']]);
});
test('local retry is bounded and respects cancellation', async () => {
  let opens = 0;
  const api = client(settings('edge', {}, { underline: false, curves: false }));
  api.openSession = async () => { opens++; return { destroy() {}, async translate() { throw new DOMException('failed', 'UnknownError'); } }; };
  await assert.rejects(api.local(['first'], 'zh-Hans'), { name: 'UnknownError' });
  assert.equal(opens, 2);
  const ctrl = new AbortController();
  let abortOpens = 0;
  const other = client(settings('edge', {}, { underline: false, curves: false }), ctrl.signal);
  other.openSession = async () => { abortOpens++; return { async translate() { ctrl.abort(); throw new DOMException('aborted', 'AbortError'); } }; };
  await assert.rejects(other.local(['first'], 'zh-Hans'), { name: 'AbortError' });
  assert.equal(abortOpens, 1);
});

test('Edge queue isolates a failed text after retry', async () => {
  const ctrl = new AbortController();
  const notices = [], calls = [];
  const queue = new TranslationQueue(settings('edge', {}, { source: 'en', target: 'zh-Hans', underline: false, curves: false }), ctrl.signal, () => {}, (...args) => notices.push(args));
  queue.client.translate = async (texts, from) => { calls.push(texts[0]); if (texts[0] === 'bad' || (texts[0] === 'first' && calls.filter(x => x === 'first').length === 1)) throw new DOMException('failed', 'UnknownError'); return [{ text: '译文', detected: from, dictionary: new Map() }]; };
  const [first, bad, later] = await Promise.all(['first', 'bad', 'later'].map(value => queue.get(value, 'en', ctrl.signal)));
  assert.ok(first); assert.equal(bad, null); assert.ok(later);
  assert.equal(calls.filter(value => value === 'bad').length, 2); assert.equal(calls.filter(value => value === 'first').length, 2);
  assert.equal(notices.length, 1); assert.equal(notices[0][1], true); assert.ok(!queue.stopped);
});

test('Edge queue stops on repeated errors and cancels waiting jobs', async () => {
  const ctrl = new AbortController(), notices = [];
  const queue = new TranslationQueue(settings('edge', {}, { source: 'en', target: 'zh-Hans' }), ctrl.signal, () => {}, (...args) => notices.push(args));
  queue.client.translate = async () => { throw new DOMException('failed', 'UnknownError'); };
  const results = await Promise.allSettled(['one', 'two', 'three', 'four'].map(value => queue.get(value, 'en', ctrl.signal)));
  assert.deepEqual(results.map(result => result.status), ['fulfilled', 'fulfilled', 'rejected', 'rejected']);
  assert.equal(results[0].value, null); assert.equal(results[1].value, null);
  assert.equal(results[2].reason.name, 'UnknownError'); assert.equal(results[3].reason.name, 'AbortError');
  assert.equal(queue.stopped, true); assert.equal(notices.length, 3); assert.equal(notices[2][1], undefined);
});

test('Edge queue retry delay respects cancellation', async () => {
  const ctrl = new AbortController(), notices = []; let calls = 0;
  const queue = new TranslationQueue(settings('edge', {}, { source: 'en', target: 'zh-Hans' }), ctrl.signal, () => {}, (...args) => notices.push(args));
  queue.client.translate = async () => { calls++; setTimeout(() => ctrl.abort(), 10); throw new DOMException('failed', 'UnknownError'); };
  await assert.rejects(queue.get('one', 'en', ctrl.signal), { name: 'AbortError' });
  assert.equal(calls, 1); assert.equal(notices.length, 0);
});

test('local splits a sentence after bounded UnknownError retries', async () => {
  const ctrl = new AbortController(), calls = [];
  const api = client(settings('edge', {}, { underline: false, curves: false }), ctrl.signal);
  api.openSession = async () => ({ destroy() {}, async translate(value) { calls.push(value); if (value === 'alpha beta gamma delta') throw new DOMException('failed', 'UnknownError'); return '[' + value + ']'; } });
  const rows = await api.local(['alpha beta gamma delta'], 'en');
  assert.equal(rows[0].text, '[alpha beta] [gamma delta]');
  assert.deepEqual(calls, ['alpha beta gamma delta', 'alpha beta gamma delta', 'alpha beta', 'gamma delta']);
});

test('local retries at most two split levels', async () => {
  const ctrl = new AbortController(), calls = [];
  const api = client(settings('edge', {}, { underline: false, curves: false }), ctrl.signal);
  api.openSession = async () => ({ destroy() {}, async translate(value) { calls.push(value); if (value === 'alpha beta gamma delta' || value === 'alpha beta') throw new DOMException('failed', 'UnknownError'); return '[' + value + ']'; } });
  const rows = await api.local(['alpha beta gamma delta'], 'en');
  assert.equal(rows[0].text, '[alpha] [beta] [gamma delta]');
  assert.deepEqual(calls, ['alpha beta gamma delta', 'alpha beta gamma delta', 'alpha beta', 'alpha beta', 'alpha', 'beta', 'gamma delta']);
  const failed = client(settings('edge', {}, { underline: false, curves: false }), ctrl.signal), attempts = [];
  failed.openSession = async () => ({ destroy() {}, async translate(value) { attempts.push(value); throw new DOMException('failed', 'UnknownError'); } });
  await assert.rejects(failed.local(['one two three four five six seven eight'], 'en'), { name: 'UnknownError' });
  assert.equal(attempts.length, 6);
})

test('short hinted text avoids unreliable detector overrides', async () => {
  let calls = 0;
  globalThis.LanguageDetector = { availability: async () => 'available', create: async () => ({ detect: async () => { calls++; return [{ detectedLanguage: 'fr', confidence: .99 }]; } }) };
  try {
    const api = client(settings('edge'));
    assert.equal(await api.detect('Assert: partition["', 'en'), 'en');
    assert.equal(calls, 0);
    assert.equal(await api.detect('A longer sentence with enough context to be identified by the detector.', 'en'), 'fr');
    assert.equal(calls, 1);
    assert.equal(await api.detect('Un court texte français.', 'fr'), 'fr');
  } finally { delete globalThis.LanguageDetector; }
});
