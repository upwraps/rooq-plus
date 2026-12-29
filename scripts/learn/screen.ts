/**
 * First pass over the mined candidates: a short search (3M nodes, MultiPV 4) on every move you would have to find,
 * the tactic the first move makes, and which piece moves. Picks for lessons come from what passes here; the
 * lessons are then verified again at full strength by verify.ts.
 * npx vite-node scripts/learn/screen.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { Position } from '@rooq/rules';
import { tacticOf } from '@rooq/review';
import { Pool, judge, play, sanIn } from './lib';

const mined = JSON.parse(readFileSync('content/learn/mined.json', 'utf8'));
const pool = new Pool(3, 6, 256);
const NODES = +(process.env.NODES ?? 3_000_000);
const out: Record<string, unknown[]> = {};
let done = 0;
const jobs: Promise<void>[] = [];
for (const [bucket, list] of Object.entries(mined.buckets) as [string, { id: string; fen: string; moves: string[]; rating: number; themes: string[]; game: string }[]][]) {
  out[bucket] = [];
  for (const p of list) {
    jobs.push((async () => {
      let fen = play(p.fen, p.moves[0]);
      const start = fen;
      const plies: { fen: string; claim: string; accepted: string[]; best: unknown; gap?: number }[] = [];
      let reason = '';
      for (let i = 1; i < p.moves.length; i += 2) {
        const final = i >= p.moves.length - 1;
        const s = await pool.search(fen, NODES, 4);
        const j = judge(s, p.moves[i], final);
        if (!j.ok) { reason = 'ply ' + i + ': ' + j.reason; break; }
        plies.push({ fen, claim: p.moves[i], accepted: j.accepted, best: j.best.score, gap: j.next ? +(j.claimLine!.ep - j.next.ep).toFixed(3) : undefined });
        fen = play(fen, p.moves[i]);
        if (i + 1 < p.moves.length) fen = play(fen, p.moves[i + 1]);
      }
      const first = p.moves[1];
      const pos = Position.fromFen(start);
      const role = pos.pieceAt(first.slice(0, 2))?.role;
      const target = pos.pieceAt(first.slice(2, 4))?.role;
      const t = tacticOf(start, p.moves.slice(1));
      (out[bucket] as unknown[]).push({ id: p.id, ok: !reason, reason, rating: p.rating, themes: p.themes, game: p.game, fen: p.fen, moves: p.moves, role, capture: target ?? null, san: sanIn(start, first), tactic: t ?? null, plies });
      if (++done % 100 === 0) console.log(done);
    })());
  }
}
await Promise.all(jobs);
pool.quit();
writeFileSync('content/learn/screen.json', JSON.stringify(out));
for (const [b, l] of Object.entries(out)) console.log(b, (l as { ok: boolean }[]).filter((x) => x.ok).length, 'of', l.length);
process.exit(0);
