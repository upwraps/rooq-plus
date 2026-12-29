import { AbortError, UciEngine, type Job, type Result } from './engine';

interface Queued {
  job: Job;
  priority: number;
  seq: number;
  resolve: (r: Result) => void;
  reject: (e: unknown) => void;
}

/** A few single-threaded engines working through one queue. Lower priority number runs first. */
export class EnginePool {
  private engines: UciEngine[] = [];
  private busy = new Set<UciEngine>();
  private queue: Queued[] = [];
  private seq = 0;
  failed?: Error;

  constructor(private url: string, readonly size: number, private hashMb = 16) {}

  run(job: Job, priority = 10): Promise<Result> {
    return new Promise((resolve, reject) => {
      if (job.signal?.aborted) return reject(new AbortError());
      const q: Queued = { job, priority, seq: this.seq++, resolve, reject };
      this.queue.push(q);
      job.signal?.addEventListener('abort', () => {
        const i = this.queue.indexOf(q);
        if (i >= 0) { this.queue.splice(i, 1); reject(new AbortError()); }
      }, { once: true });
      this.pump();
    });
  }

  private idle(): UciEngine | undefined {
    const free = this.engines.find((e) => !this.busy.has(e));
    if (free) return free;
    if (this.engines.length < this.size) {
      const e = new UciEngine(this.url, this.hashMb);
      this.engines.push(e);
      return e;
    }
    return undefined;
  }

  private pump() {
    while (this.queue.length) {
      const eng = this.idle();
      if (!eng) return;
      this.queue.sort((a, b) => a.priority - b.priority || a.seq - b.seq);
      const q = this.queue.shift()!;
      this.busy.add(eng);
      // the engine takes its next job before the caller hears back, so it never waits on the page's own work
      eng.analyse(q.job).then((r) => {
        this.busy.delete(eng);
        this.pump();
        q.resolve(r);
      }, (e) => {
        if (!(e instanceof AbortError)) {
          this.failed = e instanceof Error ? e : new Error(String(e));
          this.engines = this.engines.filter((x) => x !== eng);
          eng.terminate();
        }
        this.busy.delete(eng);
        this.pump();
        q.reject(e);
      });
    }
  }

  /** Start every engine now so the first searches do not wait for them to boot. */
  warm(): Promise<void> {
    while (this.engines.length < this.size) this.engines.push(new UciEngine(this.url, this.hashMb));
    return Promise.all(this.engines.map((e) => e.ready)).then(() => undefined, () => undefined);
  }

  get pending() { return this.queue.length + this.busy.size; }

  terminate() {
    for (const e of this.engines) e.terminate();
    this.engines = [];
    for (const q of this.queue) q.reject(new AbortError());
    this.queue = [];
  }
}

/** How many engines this device should run at once. */
export function poolSize(): number {
  try {
    const o = +(globalThis.localStorage?.getItem('rooq.pool') ?? '');
    if (o >= 1 && o <= 16) return o;
  } catch { /* storage blocked */ }
  const hc = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 2;
  const ios = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent);
  const mem = (typeof navigator !== 'undefined' && (navigator as { deviceMemory?: number }).deviceMemory) || 8;
  let n = Math.max(1, Math.min(4, hc - 1));
  if (ios || mem <= 4) n = Math.min(n, 2);
  return n;
}
