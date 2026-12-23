import { TranslatorClient, ReaderError, aborted } from './providers.js';
import { languageTag } from './text.js';
import { align } from './align.js';

export class TranslationQueue {
  constructor(config, signal, report, fail) {
    this.client = new TranslatorClient(config, signal, report);
    this.config = config;
    this.signal = signal;
    this.waiting = [];
    this.entries = new Map();
    this.cache = new Map();
    this.fail = fail;
    this.active = 0;
    this.concurrency = ['azure', 'google', 'custom'].includes(config.service) ? 2 : 1;
    signal.addEventListener('abort', () => this.cancel(), { once: true });
  }

  cancel() {
    clearTimeout(this.timer);
    for (const job of this.waiting.splice(0)) job.reject(aborted());
    this.entries.clear();
    this.cache.clear();
  }

  async get(text, hint, signal, live = false) {
    const c = this.config;
    const from = c.source === 'auto' ? await this.client.detect(text, hint) : c.source;
    if (signal.aborted || this.signal.aborted || this.stopped) throw aborted();
    if (from === c.target && (c.service === 'edge' || c.target.startsWith('zh-'))) return null;
    const key = from + '\n' + text;
    if (this.cache.has(key)) {
      const value = this.cache.get(key);
      this.cache.delete(key);
      this.cache.set(key, value);
      return value;
    }
    let job = this.entries.get(key);
    if (!job) {
      job = { text, from, key, subscribers: new Set() };
      job.promise = new Promise((resolve, reject) => Object.assign(job, { resolve, reject }));
      this.entries.set(key, job);
      this.waiting.push(job);
      if (!this.timer) this.timer = setTimeout(() => this.pump(), 18);
    }
    job.subscribers.add(signal);
    // Moving comments have only a few seconds on screen. Keep their arrival
    // order and share the usual cache, rate limits and in-flight requests.
    if (live && !job.live) {
      job.live = true;
      const index = this.waiting.indexOf(job);
      const first = this.waiting.findIndex(item => !item.live);
      if (first >= 0 && index > first) {
        this.waiting.splice(index, 1);
        this.waiting.splice(first, 0, job);
      }
    }
    return job.promise;
  }

  pump() {
    clearTimeout(this.timer);
    this.timer = null;
    const max = { edge: 1, baidu: 16, ai: 3 }[this.config.service] || 16;
    while (!this.stopped && !this.signal.aborted && this.active < this.concurrency && this.waiting.length) {
      const batch = [];
      let size = 0;
      while (this.waiting.length && batch.length < max) {
        const next = this.waiting[0];
        if (batch.length && (batch[0].from !== next.from || size + next.text.length > 1450)) break;
        this.waiting.shift();
        if ([...next.subscribers].every(s => s.aborted)) {
          this.entries.delete(next.key);
          next.reject(aborted());
          continue;
        }
        batch.push(next);
        size += next.text.length;
      }
      if (batch.length) this.run(batch);
    }
  }

  async run(batch) {
    this.active++;
    try {
      const rows = await this.client.translate(batch.map(j => j.text), batch[0].from).catch(async error => {
        if (this.config.service !== 'edge' || error?.name !== 'UnknownError' || this.signal.aborted) throw error;
        await new Promise(resolve => setTimeout(resolve, 250));
        this.signal.throwIfAborted();
        return this.client.translate(batch.map(j => j.text), batch[0].from);
      });
      this.signal.throwIfAborted();
      this.edgeFailures = 0;
      rows.forEach((row, i) => {
        const job = batch[i];
        const from = languageTag(row.detected) || job.from;
        const result = job.text.trim() === row.text.trim() ? null :
          { text: row.text, groups: align(job.text, row, from, this.config.target) };
        this.cache.set(job.key, result);
        if (this.cache.size > 600) this.cache.delete(this.cache.keys().next().value);
        job.resolve(result);
      });
    } catch (error) {
      if (this.config.service === 'edge' && error?.name === 'UnknownError' && !this.signal.aborted && (this.edgeFailures = (this.edgeFailures || 0) + 1) < 3) {
        batch[0].resolve(null);
        this.fail('部分文字翻译失败，其余内容继续翻译；可重试或更换接口。', true);
      } else {

        for (const job of batch) job.reject(error);
        if (!this.signal.aborted && !this.stopped) {
          this.stopped = true;
          this.cancel();
          this.fail(error instanceof ReaderError ? error.message : '翻译未完成，请检查语言和接口后重试。');
        }
      }
    } finally {
      this.active--;
      for (const job of batch) this.entries.delete(job.key);
      this.pump();
    }
  }
}
