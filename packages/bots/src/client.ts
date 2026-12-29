/** Main-thread side of the model worker. One shared instance per page. */
import { activeModel, type ModelInfo } from './config';
import type { Policy, PolicyInput } from './types';

export type BrainState = 'idle' | 'loading' | 'ready' | 'error';

export class Brain {
  readonly model: ModelInfo;
  state: BrainState = 'idle';
  progress = 0;
  error = '';
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private seq = 0;
  private pending = new Map<number, { ok: (p: Policy[]) => void; fail: (e: Error) => void }>();
  private listeners = new Set<() => void>();

  constructor(private makeWorker: () => Worker, model = activeModel()) {
    this.model = model;
  }

  subscribe(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private emit() { for (const f of this.listeners) f(); }

  load(): Promise<void> {
    if (this.ready) return this.ready;
    this.state = 'loading';
    this.emit();
    this.worker = this.makeWorker();
    this.ready = new Promise<void>((resolve, reject) => {
      this.worker!.onmessage = (e) => {
        const m = e.data;
        if (m.t === 'hello') this.worker!.postMessage({ t: 'load', model: this.model.id });
        else if (m.t === 'progress') { this.progress = m.total ? m.loaded / m.total : 0; this.emit(); }
        else if (m.t === 'ready') { this.state = 'ready'; this.progress = 1; this.emit(); resolve(); }
        else if (m.t === 'error') { this.state = 'error'; this.error = m.message; this.emit(); this.ready = null; this.worker?.terminate(); this.worker = null; reject(new Error(m.message)); }
        else if (m.t === 'result') {
          const p = this.pending.get(m.id);
          this.pending.delete(m.id);
          if (m.error) p?.fail(new Error(m.error)); else p?.ok(m.policies);
        }
      };
    });
    return this.ready;
  }

  async predict(inputs: PolicyInput[]): Promise<Policy[]> {
    await this.load();
    const id = ++this.seq;
    return new Promise((ok, fail) => {
      this.pending.set(id, { ok, fail });
      this.worker!.postMessage({ t: 'predict', id, inputs });
    });
  }
}
