/** Model runners: one interface over Maia-3 (maia3-js, MIT) and Maia-2 (own encoder). */
import type { ModelId } from './config';
import type { HumanModel, Policy, PolicyInput } from './types';
import { predictMaia2 } from './maia2';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ort = any;

export async function createRunner(id: ModelId, ort: Ort, bytes: Uint8Array): Promise<HumanModel> {
  if (id === 'maia2') {
    const session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    return { id, predict: (inputs) => predictMaia2(ort, session, inputs) };
  }
  const { Maia3 } = await import('maia3-js/web');
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const maia = new Maia3({ modelBytes: ab, numThreads: 1 });
  await maia.load();
  return {
    id,
    async predict(inputs: PolicyInput[]): Promise<Policy[]> {
      if (!inputs.length) return [];
      const res = await maia.predictBatch(
        inputs.map((i) => ({ fen: i.fen, priorFens: i.history.slice(-8), selfElo: i.selfElo, oppoElo: i.oppoElo })),
        { topK: 0 },
      );
      return res.map((r) => ({
        moves: [...r.moves.entries()].sort((a, b) => b[1] - a[1]),
        win: r.winProbability,
      }));
    },
  };
}
