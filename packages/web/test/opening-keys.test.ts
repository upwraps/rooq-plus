import { describe, expect, it } from 'vitest';
import rows from '../src/data/openings.json';
import keys from '../src/data/opening-keys.json';
import { OpeningBook, type OpeningRow } from '@rooq/review';

// src/data/opening-keys.json is made from openings.json by scripts/opt/opening-keys.ts; run it again when the table changes
describe('opening keys', () => {
  it('has one key per row, and the book built from them is the book built by playing every line', () => {
    const R = rows as unknown as OpeningRow[];
    expect(keys.length).toBe(R.length);
    const played = new OpeningBook(R);
    const fast = new OpeningBook(R, keys as string[]);
    expect(fast.size).toBe(played.size);
    for (const k of keys as string[]) expect(fast.get(k + ' 0 1')).toEqual(played.get(k + ' 0 1'));
  });
});
