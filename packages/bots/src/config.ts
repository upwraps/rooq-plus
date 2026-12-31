/**
 * The one model switch. Maia-3 (CSSLab) is Sayer's pick; its weights carry no stated licence, so if
 * CSSLab objects, set MODEL to 'maia2' (MIT) and redeploy. Nothing else changes: the ladder, Brilliant
 * and the credits read from here.
 */
export type ModelId = 'maia3' | 'maia2';
export const MODEL: ModelId = 'maia3';

export interface ModelInfo {
  id: ModelId;
  /** shown on every bot badge and in the credits */
  name: string;
  /** model files, fetched in order and joined (Pages caps one file at 25 MiB) */
  parts: string[];
  bytes: number;
}

/** the site's folder when built by Vite under a sub-path ('/' otherwise, and in Node) */
const B: string = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';

export const MODELS: Record<ModelId, ModelInfo> = {
  maia3: { id: 'maia3', name: 'Maia-3', parts: [B + 'models/maia3-5m.onnx'], bytes: 22550022 },
  maia2: {
    id: 'maia2',
    name: 'Maia-2',
    parts: [B + 'models/maia2-rapid-q8f16.part1.bin', B + 'models/maia2-rapid-q8f16.part2.bin'],
    bytes: 27467065,
  },
};

/** Test hook: ?model=maia2 picks the fallback for one page load. */
export function activeModel(search = typeof location !== 'undefined' ? location.search : ''): ModelInfo {
  const q = /[?&]model=(maia2|maia3)\b/.exec(search)?.[1] as ModelId | undefined;
  return MODELS[q ?? MODEL];
}
