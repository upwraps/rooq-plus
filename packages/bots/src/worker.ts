/// <reference lib="webworker" />
/** Web Worker: loads the human-move model once and answers policy requests. */
import * as ort from 'onnxruntime-web';
import { MODELS, type ModelId } from './config';
import { createRunner } from './runners';
import type { HumanModel, PolicyInput } from './types';

type In = { t: 'load'; model: ModelId } | { t: 'predict'; id: number; inputs: PolicyInput[] };
const post = (m: unknown) => (self as unknown as Worker).postMessage(m);
let runner: Promise<HumanModel> | null = null;

async function fetchParts(urls: string[], total: number): Promise<Uint8Array> {
  const cache = typeof caches !== 'undefined' ? await caches.open('rooq-models-v1').catch(() => null) : null;
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (const url of urls) {
    let res = cache ? await cache.match(url) : undefined;
    if (!res) {
      res = await fetch(url);
      if (!res.ok) throw new Error('model download failed (' + res.status + ')');
      if (cache) void cache.put(url, res.clone()).catch(() => {});
    }
    const reader = res.body!.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.byteLength;
      post({ t: 'progress', loaded, total });
    }
  }
  const out = new Uint8Array(loaded);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.byteLength; }
  return out;
}

// WebKit can deliver messages before a module worker has finished loading, so say when we are listening
queueMicrotask(() => post({ t: 'hello' }));

self.onmessage = async (e: MessageEvent<In>) => {
  const m = e.data;
  if (m.t === 'load') {
    if (!runner) {
      const info = MODELS[m.model];
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.simd = true;
      runner = fetchParts(info.parts, info.bytes).then((bytes) => createRunner(info.id, ort, bytes));
    }
    try { await runner; post({ t: 'ready' }); } catch (err) { runner = null; post({ t: 'error', message: String((err as Error)?.message ?? err) }); }
  } else if (m.t === 'predict') {
    try {
      if (!runner) throw new Error('model not loaded');
      const r = await runner;
      post({ t: 'result', id: m.id, policies: await r.predict(m.inputs) });
    } catch (err) {
      post({ t: 'result', id: m.id, error: String((err as Error)?.message ?? err) });
    }
  }
};
