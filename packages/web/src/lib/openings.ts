/** Opening names for any position, loaded once on first use. */
import { OpeningBook, type OpeningRow } from '@rooq/review';

let book: OpeningBook | null = null;
/** British spelling for the opening names */
export const britishName = (s: string) => s.replace(/Defense/g, 'Defence').replace(/defense/g, 'defence');
let loading: Promise<OpeningBook | null> | null = null;

export function loadOpenings(): Promise<OpeningBook | null> {
  if (book) return Promise.resolve(book);
  loading ??= Promise.all([import('../data/openings.json'), import('../data/opening-keys.json')])
    // the names are lichess's (American); the site is British: Defence, not Defense
    .then(([m, k]) => (book = new OpeningBook((m.default as unknown as OpeningRow[]).map(([eco, name, san]) => [eco, britishName(name), san] as OpeningRow), k.default as unknown as string[])))
    .catch(() => null);
  return loading;
}

/** The name of the last named position along a line of FENs, or ''. */
export function openingName(b: OpeningBook | null, fens: string[]): string {
  if (!b) return '';
  for (let i = fens.length - 1; i >= 0; i--) {
    const hit = b.get(fens[i]);
    if (hit) return hit.name;
  }
  return '';
}
