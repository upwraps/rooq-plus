/** The visualisation ladder: each drill opens the next once you reach its target. */
export interface DrillDef { id: string; name: string; about: string; target: number; secs?: number; of?: number; rule: string; /** the target in words, for the list */ goal: string }

export const LADDER: DrillDef[] = [
  { id: 'coords', name: 'Coordinates', about: 'Find the named square, White at the bottom.', target: 15, secs: 60, goal: '15 in 60 s', rule: 'A square name shows at the top of the board. Click that square, then the next. 60 seconds; 15 right opens the next drill.' },
  { id: 'coords-black', name: 'Coordinates from Black', about: 'The same, with the board turned for Black.', target: 15, secs: 60, goal: '15 in 60 s', rule: 'As Coordinates, with Black at the bottom. 60 seconds; 15 right opens the next drill.' },
  { id: 'colours', name: 'Square colours', about: 'Light or dark, with the colours hidden. Count it out: file number plus rank.', target: 20, secs: 60, goal: '20 in 60 s', rule: 'A square is named and the colours are hidden. Answer light or dark (keys L and D). To work it out, count the file as a number (a 1, b 2 ... h 8) and add the rank: an even total is dark, an odd one light. e4 is 5 + 4 = 9, light. 60 seconds; 20 right opens the next drill.' },
  { id: 'knight', name: 'Knight routes', about: 'The fewest knight moves to a square.', target: 6, secs: 60, goal: '6 in 60 s', rule: 'Click each square the knight jumps to, until it reaches the ringed square, in as few jumps as possible. A longer route counts as a miss. 60 seconds; 6 right opens the next drill.' },
  { id: 'hang', name: 'Pieces in danger', about: 'Spot every piece that can be won.', target: 8, of: 10, goal: '8 of 10', rule: 'Click every piece in danger, of either colour, then Check. In danger means attacked and not defended, or attacked by a cheaper piece. Pins are not counted. 8 of 10 positions right opens the next drill.' },
  { id: 'mate', name: 'Mate in 1 sprint', about: 'As many mates in one as you can find.', target: 8, secs: 60, goal: '8 in 60 s', rule: 'Play the mate in 1. A wrong move skips to the next position. 60 seconds; 8 mates open Blind tactics.' },
];

/** fewest knight moves from a to b, and every square reachable at each step (breadth first) */
export function knightDistance(a: string, b: string): number {
  const f = (s: string) => [s.charCodeAt(0) - 97, +s[1] - 1];
  const seen = new Set([a]);
  let frontier = [a], d = 0;
  while (frontier.length) {
    if (frontier.includes(b)) return d;
    const next: string[] = [];
    for (const s of frontier) {
      const [x, y] = f(s);
      for (const [dx, dy] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx > 7 || ny < 0 || ny > 7) continue;
        const n = String.fromCharCode(97 + nx) + (ny + 1);
        if (!seen.has(n)) { seen.add(n); next.push(n); }
      }
    }
    frontier = next; d++;
  }
  return -1;
}
export const isKnightJump = (a: string, b: string) => {
  const dx = Math.abs(a.charCodeAt(0) - b.charCodeAt(0)), dy = Math.abs(+a[1] - +b[1]);
  return (dx === 1 && dy === 2) || (dx === 2 && dy === 1);
};
export const squareColour = (s: string) => ((s.charCodeAt(0) - 96 + +s[1]) % 2 === 0 ? 'dark' : 'light');
export const randomSquare = (not?: string) => { let s: string; do { s = String.fromCharCode(97 + Math.floor(Math.random() * 8)) + (1 + Math.floor(Math.random() * 8)); } while (s === not); return s; };
/** a FEN with one white knight on sq */
export function knightFen(sq: string): string {
  const rows: string[] = [];
  for (let r = 7; r >= 0; r--) {
    let row = '', e = 0;
    for (let f = 0; f < 8; f++) { const s = String.fromCharCode(97 + f) + (r + 1); if (s === sq) { if (e) row += e; e = 0; row += 'N'; } else e++; }
    if (e) row += e;
    rows.push(row);
  }
  return rows.join('/') + ' w - - 0 1';
}
