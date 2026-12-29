import { LineBook, parseInfo, type Line } from './uci';

export interface Job {
  /** start position of the game (FEN); undefined = standard start */
  startFen?: string;
  /** UCI moves from the start position to the position to analyse */
  moves: string[];
  nodes: number;
  multipv: number;
  chess960?: boolean;
  /**
   * Start from an empty hash (default). Fixed-node results are then the same whatever ran before; false keeps the hash
   * from the last search, for quick looks whose exact numbers do not matter (a later fresh search clears it anyway).
   */
  fresh?: boolean;
  /** search only these moves (UCI searchmoves): a played move the lines do not hold, searched at the same strength */
  searchmoves?: string[];
  /** UCI options to set before this search (only sent when they change) */
  options?: Record<string, string>;
  /** live updates while searching */
  onInfo?: (lines: Line[]) => void;
  signal?: AbortSignal;
}

export interface Result {
  lines: Line[];
  bestmove?: string;
  nodes: number;
}

export class AbortError extends Error {
  constructor() { super('aborted'); this.name = 'AbortError'; }
}

/** One engine program in one Web Worker, one search at a time. */
export class UciEngine {
  private worker: Worker;
  private handlers = new Set<(line: string) => void>();
  private chain: Promise<unknown> = Promise.resolve();
  private opts = { multipv: 0, chess960: false };
  private uciOpts: Record<string, string> = {};
  private dead?: Error;
  readonly ready: Promise<void>;
  name = '';

  constructor(url: string, private hashMb = 16) {
    this.worker = new Worker(url);
    this.worker.onmessage = (e: MessageEvent) => {
      const text = String(e.data);
      for (const line of text.split('\n')) if (line) for (const h of [...this.handlers]) h(line);
    };
    this.worker.onerror = (e) => {
      this.dead = new Error('Engine failed to start: ' + (e.message || 'worker error'));
      for (const h of [...this.handlers]) h('__error__');
    };
    this.ready = this.boot();
  }

  private send(cmd: string) { this.worker.postMessage(cmd); }

  private until(test: (line: string) => boolean, onLine?: (line: string) => void): Promise<string> {
    return new Promise((resolve, reject) => {
      if (this.dead) return reject(this.dead);
      const h = (line: string) => {
        if (line === '__error__') { this.handlers.delete(h); reject(this.dead); return; }
        onLine?.(line);
        if (test(line)) { this.handlers.delete(h); resolve(line); }
      };
      this.handlers.add(h);
    });
  }

  private async boot() {
    const ok = this.until((l) => l === 'uciok', (l) => { if (l.startsWith('id name ')) this.name = l.slice(8); });
    this.send('uci');
    await ok;
    this.send('setoption name Hash value ' + this.hashMb);
    const r = this.until((l) => l === 'readyok');
    this.send('isready');
    await r;
  }

  /** Queue a search; resolves when the engine reports bestmove. */
  analyse(job: Job): Promise<Result> {
    const run = this.chain.then(() => this.run(job));
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async run(job: Job): Promise<Result> {
    await this.ready;
    if (job.signal?.aborted) throw new AbortError();
    if (this.opts.chess960 !== !!job.chess960) {
      this.send('setoption name UCI_Chess960 value ' + (job.chess960 ? 'true' : 'false'));
      this.opts.chess960 = !!job.chess960;
    }
    for (const [k, v] of Object.entries(job.options ?? {})) {
      if (this.uciOpts[k] === v) continue;
      this.send('setoption name ' + k + ' value ' + v);
      this.uciOpts[k] = v;
    }
    if (this.opts.multipv !== job.multipv) {
      this.send('setoption name MultiPV value ' + job.multipv);
      this.opts.multipv = job.multipv;
    }
    // a fresh hash for every search keeps fixed-node results the same whatever ran before
    if (job.fresh !== false) this.send('ucinewgame');
    const pos = (job.startFen ? 'position fen ' + job.startFen : 'position startpos') + (job.moves.length ? ' moves ' + job.moves.join(' ') : '');
    this.send(pos);
    // no isready round trip: the engine reads its commands in order, and one wait per search adds up over a review
    if (job.signal?.aborted) throw new AbortError();
    const book = new LineBook();
    let nodes = 0;
    let lastPush = 0;
    const onAbort = () => this.send('stop');
    job.signal?.addEventListener('abort', onAbort, { once: true });
    const done = this.until(
      (l) => l.startsWith('bestmove'),
      (l) => {
        const info = parseInfo(l);
        if (!info) return;
        book.add(info);
        if (info.nodes) nodes = info.nodes;
        if (job.onInfo) {
          const now = Date.now();
          if (now - lastPush > 120) { lastPush = now; job.onInfo(book.result()); }
        }
      },
    );
    this.send('go nodes ' + job.nodes + (job.searchmoves?.length ? ' searchmoves ' + job.searchmoves.join(' ') : ''));
    const line = await done;
    job.signal?.removeEventListener('abort', onAbort);
    if (job.signal?.aborted) throw new AbortError();
    const bm = line.split(/\s+/)[1];
    return { lines: book.result(), bestmove: bm && bm !== '(none)' ? bm : undefined, nodes };
  }

  terminate() {
    this.worker.terminate();
    this.dead = new Error('terminated');
  }
}
