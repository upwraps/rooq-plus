/**
 * Board from a picture: fenshot (MIT, github.com/scoriiu/fenshot) finds the board in a screenshot and reads the 64
 * squares with its tile classifier (chess-tiles-v2.onnx, MIT) on ONNX Runtime Web (MIT), all in the browser.
 * Loaded only when someone pastes or drops an image.
 */
import modelUrl from '@scoriiu/fenshot/model/chess-tiles-v2.onnx?url';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import ortMjs from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import type { Recognizer } from '@scoriiu/fenshot';

export interface Scan {
  /** FEN piece placement, White at the bottom */
  placement: string;
  /** the picture had Black at the bottom */
  flipped: boolean;
  /** squares (0 = a1 ... 63 = h8) the reader was not sure about */
  unsure: number[];
  reliable: boolean;
}

let rec: Promise<Recognizer> | null = null;

function recognizer(): Promise<Recognizer> {
  rec ??= import('@scoriiu/fenshot').then((fs) => fs.createRecognizer({ modelUrl, wasmPaths: { mjs: ortMjs, wasm: ortWasm } }));
  return rec;
}

/** Start loading the reader (on intent: the image tab opened, a drag started). */
export function warmScan() {
  void recognizer().then((r) => r.warmUp()).catch(() => undefined);
}

/** Read a board from an image; null when no board was found. */
export async function scanImage(img: Blob): Promise<Scan | null> {
  const [fs, r] = await Promise.all([import('@scoriiu/fenshot'), recognizer()]);
  const res = await r.recognize(img);
  if (!res) return null;
  const { placement, orientation } = fs.resolveOrientation(res.placement);
  const flipped = orientation === 'black';
  const unsure: number[] = [];
  res.confidences.forEach((c, i) => { if (c < fs.CONFIDENCE_FLOOR) unsure.push(flipped ? 63 - i : i); });
  return { placement, flipped, unsure, reliable: res.reliable };
}

/** The first image in a paste or a drop, if any. */
export function imageFrom(data: DataTransfer | null): File | null {
  if (!data) return null;
  for (const f of Array.from(data.files ?? [])) if (f.type.startsWith('image/')) return f;
  for (const it of Array.from(data.items ?? [])) {
    if (it.kind === 'file' && it.type.startsWith('image/')) { const f = it.getAsFile(); if (f) return f; }
  }
  return null;
}
