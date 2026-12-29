/**
 * Who attacks a square, from a FEN, for the hang check drill: a piece hangs when the other side attacks it and either
 * nothing of its own colour defends it, or a cheaper piece attacks it. Pins are not looked at (the drill says so).
 */
export const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

export function grid(fen: string): string[] {
  const out: string[] = Array(64).fill('');
  const rows = fen.split(' ')[0].split('/');
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (/\d/.test(ch)) f += +ch;
      else { out[(7 - r) * 8 + f] = ch; f++; }
    }
  }
  return out;
}
const sqName = (i: number) => 'abcdefgh'[i & 7] + ((i >> 3) + 1);
const sqIndex = (s: string) => (s.charCodeAt(0) - 97) + (+s[1] - 1) * 8;
const isWhite = (p: string) => p !== '' && p === p.toUpperCase();

/** the pieces (letters) of colour white/black that attack square sq */
export function attackers(g: string[], sq: number, white: boolean): string[] {
  const out: string[] = [];
  const f0 = sq & 7, r0 = sq >> 3;
  const at = (f: number, r: number) => (f < 0 || f > 7 || r < 0 || r > 7 ? null : g[r * 8 + f]);
  const mine = (p: string | null) => !!p && isWhite(p) === white;
  for (const [df, dr] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) { const p = at(f0 + df, r0 + dr); if (mine(p) && p!.toLowerCase() === 'n') out.push(p!); }
  for (const [df, dr] of [[1, 1], [1, 0], [1, -1], [0, 1], [0, -1], [-1, 1], [-1, 0], [-1, -1]]) { const p = at(f0 + df, r0 + dr); if (mine(p) && p!.toLowerCase() === 'k') out.push(p!); }
  const pd = white ? -1 : 1; // a white pawn attacks upwards, so it sits one rank below
  for (const df of [-1, 1]) { const p = at(f0 + df, r0 + pd); if (mine(p) && p!.toLowerCase() === 'p') out.push(p!); }
  const rays: [number, number, string][] = [[1, 0, 'rq'], [-1, 0, 'rq'], [0, 1, 'rq'], [0, -1, 'rq'], [1, 1, 'bq'], [1, -1, 'bq'], [-1, 1, 'bq'], [-1, -1, 'bq']];
  for (const [df, dr, kinds] of rays) {
    let f = f0 + df, r = r0 + dr;
    while (f >= 0 && f <= 7 && r >= 0 && r <= 7) {
      const p = g[r * 8 + f];
      if (p) { if (mine(p) && kinds.includes(p.toLowerCase())) out.push(p); break; }
      f += df; r += dr;
    }
  }
  return out;
}

/** squares of the pieces (not kings) that hang, both colours */
export function hangingSquares(fen: string): string[] {
  const g = grid(fen);
  const out: string[] = [];
  for (let i = 0; i < 64; i++) {
    const p = g[i];
    if (!p || p.toLowerCase() === 'k') continue;
    const w = isWhite(p);
    const att = attackers(g, i, !w);
    if (!att.length) continue;
    const def = attackers(g, i, w);
    const cheap = Math.min(...att.map((a) => VALUE[a.toLowerCase()]));
    if (!def.length || cheap < VALUE[p.toLowerCase()]) out.push(sqName(i));
  }
  return out;
}
export { sqIndex, sqName };
