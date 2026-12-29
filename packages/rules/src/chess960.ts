/** Chess960 start position from its number 0..959 (518 is the standard setup). */
export function chess960Fen(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 959) throw new RangeError('Chess960 number must be 0..959');
  const rank: string[] = Array(8).fill('');
  let x = n;
  rank[(x % 4) * 2 + 1] = 'b'; x = Math.floor(x / 4);
  rank[(x % 4) * 2] = 'b'; x = Math.floor(x / 4);
  const free = () => rank.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  rank[free()[x % 6]] = 'q'; x = Math.floor(x / 6);
  const KN: [number, number][] = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]];
  const [a, b] = KN[x];
  const f1 = free();
  rank[f1[a]] = 'n'; rank[f1[b]] = 'n';
  const [r1, k, r2] = free();
  rank[r1] = 'r'; rank[k] = 'k'; rank[r2] = 'r';
  const black = rank.join('');
  return `${black}/pppppppp/8/8/8/8/PPPPPPPP/${black.toUpperCase()} w KQkq - 0 1`;
}

export function randomChess960(): { n: number; fen: string } {
  const n = Math.floor(Math.random() * 960);
  return { n, fen: chess960Fen(n) };
}
