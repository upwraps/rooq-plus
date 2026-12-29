/** the opening explorer's data on its own (the analysis board loads it without the rest of the Library) */
import type { Next } from './lib';
let p: Promise<Record<string, Next[]>> | null = null;
export function loadExplorer(): Promise<Record<string, Next[]>> {
  p ??= import('../../data/opening-moves.json').then((m) => (m.default as unknown as { p: Record<string, Next[]> }).p);
  p.catch(() => (p = null));
  return p;
}
