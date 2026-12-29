/** Opening books per rating band, built from CC0 lichess rapid and classical games (scripts/bots). */
import type { Rng } from './choose';

/** prefix of SAN moves (space separated) -> "san count,san count" */
export type BookData = Record<string, string>;

export class Book {
  constructor(private data: BookData) {}
  /** A move people at this band played here, picked by how often, or undefined when out of book. */
  pick(sans: string[], rng: Rng): string | undefined {
    const row = this.data[sans.join(' ')];
    if (!row) return undefined;
    const opts = row.split(',').map((x) => { const [s, n] = x.split(' '); return [s, +n] as [string, number]; });
    const total = opts.reduce((a, [, n]) => a + n, 0);
    let r = rng() * total;
    for (const [s, n] of opts) { r -= n; if (r <= 0) return s; }
    return opts[0]?.[0];
  }
  has(sans: string[]): boolean {
    return sans.join(' ') in this.data;
  }
}
