/**
 * Content QA, part two: every claim a step makes about its position is checked against the position itself.
 *   claims    fork/pin/skewer/disc on a move (the idea detectors of packages/review on the move and the engine line
 *             after it), static pins and forks, mate in exactly n, counts of attackers and defenders, guards,
 *             moves that lose to a reply, best moves, mate threats, knight jumps, the rule of the square, tablebase
 *             verdicts (see content/learn/path.ts for the syntax)
 *   text      what the words name must be backed: a text that says fork, pin, skewer, discovered, mate in N, a count
 *             of pieces, "X is light", "nothing defends X" or "a knight's jump" needs the matching fact; "only move"
 *             style claims are not allowed at all
 *   arrows    every arrow is a legal move (that loses nothing unless a claim says so) or a real attack line (a knight's
 *             arrow is drawn as an L on the Learn board); rings and zones are real squares
 *   labels    a puzzle picked for a tactic (find step idea) shows it, a prompt that names a tactic has it, a "mate in
 *             N" prompt is mate in exactly N, an opening step's extra condition (guard:e4) holds for every move it
 *             accepts
 *   legal     every position is legal: one king each, no pawn on the first or last rank, the side not to move is
 *             not in check
 *   cuts      "cuts the king off" is computed: the rook's rank or file covers the three squares the king would cross
 *   square    the rule of the square is computed: the zone, the corners a text names, and whether the king catches
 *             the pawn (a pawn on its start square counts from one rank up) against the answer marked right
 *   openings  every accepted move meets what the prompt asks (develop, centre, guard, attack, castle, a named
 *             opening's own move only)
 *   play      the intro line says the other side attacks when you hold a draw and defends when you win
 *   pack      unit 1 only asks for pieces and notation it has taught, nobody starts in check before check is taught,
 *             no position appears in two lessons (openings and the start position aside), no idea line or about
 *             line is repeated word for word in another lesson
 *   sides     find and play steps face the side you play (no flip); an idea whose arrows are Black's moves, and a
 *             choose step between Black's moves, are turned for Black; "Black to move" and "As White" match the
 *             position; an opening lesson that changes sides says so in the prompt
 */
import { Position } from '@rooq/rules';
import { tacticOf } from '@rooq/review';
import { boardOf, seeMove, sqIdx } from '../../packages/review/src/board';
import { attackers, grid, sqIndex, VALUE } from '../../packages/web/src/lib/learn/attacks';
import { play, sanIn, tablebase, tacticAt, needMoves, lineNeeds, meets, pieceCount, TOL, GAP, type Search } from './lib';
import { playLine } from '../../packages/web/src/lib/learn/words';
import type { Lesson, Pack, Step } from '../../packages/web/src/lib/learn/types';

export interface Ctx { search: (fen: string, nodes: number, mpv: number) => Promise<Search>; nodes: number; flag: (w: string, m: string) => void; sane: number }

const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
const fileN = (s: string) => s.charCodeAt(0) - 96;
const colourOf = (s: string) => ((fileN(s) + +s[1]) % 2 === 0 ? 'dark' : 'light');
const isSq = (s: string) => /^[a-h][1-8]$/.test(s);
const legalMoves = (fen: string) => { const p = Position.fromFen(fen); return p.legalCodes().map((c) => p.uci(c)); };
/** the legal move an arrow stands for (a promotion arrow has no piece letter) */
const legalFor = (fen: string, a: string) => { const ms = legalMoves(fen).filter((u) => u.slice(0, 4) === a.slice(0, 4) && (a.length === 4 || u === a)); return ms.find((u) => u.length === 4 || u[4] === 'q') ?? ms[0]; };
/** "f6@red": the square or arrow, and the colour it is drawn in */
const bare = (sh: string) => sh.split('@')[0];
const pieceAt = (fen: string, sq: string) => grid(fen)[sqIndex(sq)];
const isWhite = (p: string) => p !== '' && p === p.toUpperCase();
const passTurn = (fen: string) => { const f = fen.split(' '); f[1] = f[1] === 'w' ? 'b' : 'w'; f[3] = '-'; return f.join(' '); };

/** expected points for the side to move, by the tablebase (7 pieces or fewer) or Stockfish */
async function epOf(fen: string, ctx: Ctx): Promise<number> {
  const pos = Position.fromFen(fen);
  if (pos.isCheckmate()) return 0;
  if (pos.isStalemate() || pos.isInsufficientMaterial()) return 0.5;
  if (pieceCount(fen) <= 7) { const c = (await tablebase(fen)).category; return c === 'win' ? 1 : c === 'loss' ? 0 : 0.5; }
  const s = await ctx.search(fen, Math.round(ctx.nodes / 4), 1);
  return s.lines.length ? s.lines[0].ep : 0.5;
}
/** how much a move gives away: best EP minus the EP after the move (for the side that moves) */
async function dropOf(fen: string, uci: string, ctx: Ctx): Promise<number> {
  const mine = 1 - (await epOf(play(fen, uci), ctx));
  // the best move judged the same way (a search of the position after it), so shallow and deep scores never mix
  let best: number;
  if (pieceCount(fen) <= 7) best = await epOf(fen, ctx);
  else { const r = await ctx.search(fen, ctx.nodes, 1); const bu = r.lines[0]?.move; best = bu ? 1 - (await epOf(play(fen, bu), ctx)) : mine; }
  return Math.max(0, best - mine);
}
/** the piece on from attacks to (its own attack, not one behind it) */
function hits(g: string[], from: number, to: number): boolean {
  const w = isWhite(g[from]);
  const n = attackers(g, to, w).length;
  if (!n) return false;
  const one = g.slice(); one[from] = '';
  return attackers(one, to, w).length < n;
}
/** the line after a move: the tablebase's best moves (7 pieces or fewer) or Stockfish's PV */
async function lineAfter(fen: string, uci: string, ctx: Ctx): Promise<string[]> {
  let f = play(fen, uci);
  const out: string[] = [];
  if (pieceCount(f) <= 7) {
    for (let i = 0; i < 6; i++) { const t = await tablebase(f); if (!t.moves.length) break; out.push(t.moves[0].uci); f = play(f, t.moves[0].uci); }
    return out;
  }
  const s = await ctx.search(f, Math.round(ctx.nodes / 4), 1);
  return s.lines[0]?.pv.slice(0, 8) ?? [];
}
/** the enemy slider that pins the piece on sq to a bigger piece (or the king) behind it */
function pinnedBy(fen: string, sq: string): string | null {
  const g = grid(fen), i = sqIndex(sq), p = g[i];
  if (!p) return null;
  const w = isWhite(p);
  const f0 = i & 7, r0 = i >> 3;
  for (const [df, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const ray = (sx: number, sy: number) => { let f = f0 + sx, r = r0 + sy; while (f >= 0 && f < 8 && r >= 0 && r < 8) { if (g[r * 8 + f]) return r * 8 + f; f += sx; r += sy; } return -1; };
    const a = ray(df, dr), b = ray(-df, -dr);
    if (a < 0 || b < 0) continue;
    const pa = g[a], pb = g[b];
    const slider = df && dr ? 'bq' : 'rq';
    if (isWhite(pa) !== w && slider.includes(pa.toLowerCase()) && isWhite(pb) === w && (pb.toLowerCase() === 'k' || VALUE[pb.toLowerCase()] > VALUE[p.toLowerCase()])) return 'abcdefgh'[a & 7] + ((a >> 3) + 1);
  }
  return null;
}

async function claim(w: string, s: Step, c: string, ctx: Ctx) {
  const fen = s.fen;
  const [k, a, b, d] = c.split(':');
  const bad = (m: string) => ctx.flag(w, 'claim ' + c + ': ' + m);
  switch (k) {
    case 'fork': case 'pin': case 'skewer': case 'disc': {
      if (!legalFor(fen, a)) return bad('not a legal move');
      const line = [a, ...(await lineAfter(fen, a, ctx))];
      const t = tacticOf(fen, line);
      const want = k === 'disc' ? 'discovered' : k;
      if (t?.kind !== want) return bad('the idea detectors see ' + (t?.kind ?? 'nothing') + ' after ' + sanIn(fen, a) + ' (line ' + line.join(' ') + ')');
      const dr = await dropOf(fen, a, ctx);
      if (dr > TOL) bad(sanIn(fen, a) + ' gives away ' + dr.toFixed(3) + ' EP against the best move');
      return;
    }
    case 'forkat': {
      const g = grid(fen), i = sqIndex(a), p = g[i];
      if (!p) return bad('no piece on ' + a);
      const w0 = isWhite(p);
      // targets: the king, a bigger piece, or an undefended one
      const n = g.filter((t, q) => t && isWhite(t) !== w0 && hits(g, i, q) && (t.toLowerCase() === 'k' || VALUE[t.toLowerCase()] > VALUE[p.toLowerCase()] || !attackers(g, q, !w0).length)).length;
      if (n < 2) bad('the piece on ' + a + ' hits ' + n + ' target(s)');
      if (attackers(g, i, !w0).length) bad('the piece on ' + a + ' can be taken');
      return;
    }
    case 'pinned': { if (!pinnedBy(fen, a)) bad('nothing pins the piece on ' + a); return; }
    case 'nomove': {
      const p = pieceAt(fen, a);
      const f = (isWhite(p) ? 'w' : 'b') === fen.split(' ')[1] ? fen : passTurn(fen);
      if (legalMoves(f).some((u) => u.startsWith(a))) bad('the piece on ' + a + ' has legal moves');
      return;
    }
    case 'checkmate': { if (!Position.fromFen(fen).isCheckmate()) bad('the position is not checkmate'); return; }
    case 'mate': {
      const n = +a;
      const m1 = legalMoves(fen).filter((u) => Position.fromFen(play(fen, u)).isCheckmate());
      if (n === 1) { if (!m1.length) bad('no mate in 1'); return; }
      if (m1.length) return bad('there is a mate in 1: ' + sanIn(fen, m1[0]));
      const r = await ctx.search(fen, ctx.nodes, 1);
      if (r.lines[0]?.score.mate !== n) bad('Stockfish: ' + JSON.stringify(r.lines[0]?.score));
      return;
    }
    case 'count': {
      const g = grid(fen), i = sqIndex(a), p = g[i];
      if (!p) return bad('no piece on ' + a);
      const att = attackers(g, i, !isWhite(p)).length, def = attackers(g, i, isWhite(p)).length;
      if (att !== +b || def !== +d) bad('the position has ' + att + ' attackers and ' + def + ' defenders');
      const sh = ('shapes' in s ? s.shapes ?? [] : []).map(bare);
      // the pieces counted are marked: an arrow from each, or a ring on it
      const arrows = [...new Set([...sh.filter((x) => x.length >= 4 && x.slice(2, 4) === a).map((x) => x.slice(0, 2)), ...sh.filter((x) => x.length === 2 && x !== a && g[sqIndex(x)])])].sort();
      if (arrows.length && s.t === 'idea' && !s.seq) {
        const all: string[] = [];
        for (let q = 0; q < 64; q++) if (g[q] && q !== i && hits(g, q, i)) all.push('abcdefgh'[q & 7] + ((q >> 3) + 1));
        if (all.sort().join() !== arrows.join()) bad('arrows to ' + a + ' come from ' + arrows.join(' ') + ', the pieces that attack or defend it are on ' + all.join(' '));
      }
      return;
    }
    case 'guards': {
      const g = grid(fen), i = sqIndex(a), p = g[i];
      if (!p) return bad('no piece on ' + a);
      const got = attackers(g, i, isWhite(p)).map((x) => x.toLowerCase()).sort().join('');
      if (got !== b.split('').sort().join('')) bad('the defenders of ' + a + ' are ' + (got || 'none'));
      return;
    }
    case 'allows': {
      if (!legalFor(fen, a)) return bad('not a legal move');
      const f1 = play(fen, a);
      if (!legalFor(f1, b)) return bad(b + ' is not legal after it');
      const dr = await dropOf(fen, a, ctx);
      if (dr < GAP) bad(sanIn(fen, a) + ' only gives away ' + dr.toFixed(3) + ' EP');
      const r = await dropOf(f1, b, ctx);
      if (r > TOL) bad('after ' + sanIn(fen, a) + ', ' + sanIn(f1, b) + ' is not the best reply (' + r.toFixed(3) + ' EP worse)');
      return;
    }
    case 'best': {
      if (!legalFor(fen, a)) return bad('not a legal move');
      const dr = await dropOf(fen, a, ctx);
      if (dr > TOL) bad(sanIn(fen, a) + ' is ' + dr.toFixed(3) + ' EP below the best move');
      return;
    }
    case 'threatmate': {
      const f = passTurn(fen);
      const u = legalFor(f, a);
      if (!u || !Position.fromFen(play(f, u)).isCheckmate()) bad(a + ' is not a mate threat');
      return;
    }
    case 'knightjump': { const dx = Math.abs(fileN(a) - fileN(b)), dy = Math.abs(+a[1] - +b[1]); if (!((dx === 1 && dy === 2) || (dx === 2 && dy === 1))) bad(a + ' and ' + b + ' are not a knight\'s jump apart'); return; }
    case 'cuts': {
      // the rook (or queen) covers the squares the king would step onto to cross its rank or file
      let f = fen, rsq = a;
      if (a.length === 4) { const u = legalFor(fen, a); if (!u) return bad('not a legal move'); f = play(fen, u); rsq = a.slice(2, 4); }
      const g = grid(f), ri = sqIndex(rsq), rp = g[ri];
      if (!rp || !'rq'.includes(rp.toLowerCase())) return bad('no rook or queen on ' + rsq);
      const ki = g.indexOf(isWhite(rp) ? 'k' : 'K');
      const kf = ki & 7, kr = ki >> 3, rf = ri & 7, rr = ri >> 3;
      const line = (fixed: number, byFile: boolean, around: number) => { const out: number[] = []; for (let x = around - 1; x <= around + 1; x++) if (x >= 0 && x < 8) out.push(byFile ? x * 8 + fixed : fixed * 8 + x); return out; };
      const fileCut = rf !== kf && Math.abs(rf - kf) <= 7 && line(rf, true, kr).every((q) => q === ri || hits(g, ri, q));
      const rankCut = rr !== kr && line(rr, false, kf).every((q) => q === ri || hits(g, ri, q));
      if (!fileCut && !rankCut) return bad('the piece on ' + rsq + ' does not cut the king on ' + 'abcdefgh'[kf] + (kr + 1) + ' off');
      if (Math.max(Math.abs(kf - rf), Math.abs(kr - rr)) === 1 && !attackers(g, ri, isWhite(rp)).length) bad('the king can take the piece on ' + rsq);
      return;
    }
    case 'square': {
      const p = pieceAt(fen, a);
      if (p.toLowerCase() !== 'p') return bad('no pawn on ' + a);
      const wp = isWhite(p);
      const r = +a[1], last = wp ? 8 : 1;
      const from = wp && r === 2 ? 3 : !wp && r === 7 ? 6 : r;
      const k = Math.abs(last - from);
      const g = grid(fen);
      const king = g.indexOf(wp ? 'k' : 'K');
      const right = (king & 7) >= fileN(a) - 1;
      const f0 = fileN(a) - 1;
      const files = right ? [f0, Math.min(7, f0 + k)] : [Math.max(0, f0 - k), f0];
      const ranks = [Math.min(from, last), Math.max(from, last)];
      const want: string[] = [];
      for (let f = files[0]; f <= files[1]; f++) for (let rr = ranks[0]; rr <= ranks[1]; rr++) want.push('abcdefgh'[f] + rr);
      if (s.t === 'choose') {
        // the rule itself: the king catches the pawn when it is no further from the queening square than the pawn's
        // moves to queen (a start-square pawn saves one), plus one when the king moves first
        const kq = Math.max(Math.abs((king & 7) - f0), Math.abs((king >> 3) + 1 - last));
        const n = Math.abs(last - from);
        const defMoves = fen.split(' ')[1] === (wp ? 'b' : 'w');
        const catches = kq <= n + (defMoves ? 1 : 0);
        const ok = s.options.find((o) => o.ok)?.text ?? '';
        if ((/^yes/i.test(ok)) !== catches) bad('by the rule of the square the king ' + (catches ? 'catches' : 'does not catch') + ' the pawn, the answer marked right is "' + ok + '"');
        return;
      }
      const zone = s.t === 'idea' ? s.zone ?? [] : [];
      if (want.sort().join() !== [...zone].sort().join()) bad('the square is ' + want[0] + ' to ' + want.at(-1) + ', the zone has ' + zone.length + ' squares');
      return;
    }
    case 'tb': {
      if (pieceCount(fen) > 7) return bad('too many pieces for the tablebase');
      const t = await tablebase(fen);
      if (t.category !== a) bad('the tablebase says ' + t.category + ' for the side to move');
      return;
    }
    default: bad('unknown claim');
  }
}

/** arrows, rings and zones on a step */
async function shapes(w: string, s: Step, ctx: Ctx) {
  const list = s.t === 'idea' || s.t === 'choose' || s.t === 'squares' ? s.shapes ?? [] : [];
  const zone = s.t === 'idea' ? s.zone ?? [] : [];
  for (const q of zone) if (!isSq(q)) ctx.flag(w, 'zone square ' + q + ' is not a square');
  let fen = s.fen;
  let lastCastle = '';
  for (const sh0 of list) {
    const sh = bare(sh0);
    if (sh.length === 2) { if (!isSq(sh)) ctx.flag(w, 'ring ' + sh + ' is not a square'); continue; }
    const from = sh.slice(0, 2), to = sh.slice(2, 4);
    if (!isSq(from) || !isSq(to)) { ctx.flag(w, 'arrow ' + sh + ' has a bad square'); continue; }
    const dx = Math.abs(fileN(from) - fileN(to)), dy = Math.abs(+from[1] - +to[1]);
    const p = pieceAt(fen, from);
    if (lastCastle && !p && sh === lastCastle) { lastCastle = ''; continue; }
    if (!p) { ctx.flag(w, 'arrow ' + sh + ' starts on an empty square'); continue; }
    const u = legalFor(fen, sh);
    const claims = s.claims ?? [];
    if (u) {
      const noted = claims.some((c) => c.startsWith('allows:' + sh) || c === 'sac:' + sh);
      const g0 = boardOf(fen);
      const see = seeMove(g0, sqIdx(from), sqIdx(to));
      const dr = await dropOf(fen, u, ctx);
      if (!noted && (see < 0 || dr > ctx.sane)) ctx.flag(w, 'arrow ' + sanIn(fen, u) + (see < 0 ? ' hangs material (exchange ' + see + ')' : ' gives away ' + dr.toFixed(3) + ' EP') + ' and the text does not say so');
      if (noted && dr < GAP) ctx.flag(w, 'arrow ' + sanIn(fen, u) + ' is marked as a mistake but gives away only ' + dr.toFixed(3) + ' EP');
      const mover = fen.split(' ')[1];
      if (s.t === 'idea' && mover === 'b' && !s.flip && fen === s.fen) ctx.flag(w, 'arrow ' + sanIn(fen, u) + ' is a Black move on a board that is not turned for Black');
      // castling: the rook's jump may follow as its own arrow
      const pc = Position.fromFen(fen).pieceAt(from);
      if (pc?.role === 'king' && dx === 2) lastCastle = (to[0] === 'g' ? 'h' : 'a') + from[1] + (to[0] === 'g' ? 'f' : 'd') + from[1];
      if (s.t === 'idea' && s.seq) fen = play(fen, u);
      continue;
    }
    // an attack line: the piece reaches the square by its own movement (a pawn's arrow may be a push)
    const reach = hits(grid(fen), sqIndex(from), sqIndex(to));
    const push = p.toLowerCase() === 'p' && from[0] === to[0] && !pieceAt(fen, to);
    if (!reach && !push) ctx.flag(w, 'arrow ' + sh + ' is neither a legal move nor a line the piece attacks');
  }
}

const TACTIC: [RegExp, string, string[]][] = [
  [/\bforks?\b/i, 'fork', ['fork:', 'forkat:']],
  [/\bpin(s|ned)?\b/i, 'pin', ['pin:', 'pinned:']],
  [/\bskewers?\b/i, 'skewer', ['skewer:']],
  [/\bdiscover/i, 'disc', ['disc:']],
];

/** what the words say, checked against the claims and the position */
async function words(w: string, s: Step, l: Lesson, ctx: Ctx) {
  const texts: string[] = [];
  if (s.t === 'idea') texts.push(...s.text);
  if (s.t === 'find' || s.t === 'squares' || s.t === 'choose' || s.t === 'play') texts.push(s.prompt);
  if ((s.t === 'find' && !s.src) || s.t === 'squares' || s.t === 'play') texts.push(...(s.why ?? []));
  if (s.t === 'choose') texts.push(...s.options.map((o) => o.why));
  const all = texts.join(' ');
  const claims = s.claims ?? [];
  for (const [re, label, keys] of TACTIC) {
    if (!re.test(all)) continue;
    const backed = claims.some((c) => keys.some((k) => c.startsWith(k))) || (s.t === 'find' && s.idea === label);
    if (!backed) ctx.flag(w, 'the text names a ' + label + ' but nothing proves one');
  }
  // an idea that says the king is mated (or has no square) must show a mate; a "Mate in N" lesson's ideas show one
  if (s.t === 'idea' && /\b(no square|no way out|is mate|mates|checkmate)\b/i.test(all) && !claims.some((c) => c === 'checkmate' || c.startsWith('mate:'))) ctx.flag(w, 'the text talks about mate but no claim shows one on the board');
  const lm = l.title.match(/\bmate in (one|two|three)\b/i);
  if (s.t === 'idea' && lm && (s.shapes ?? []).some((x) => x.length >= 4) && !claims.includes('mate:' + NUM[lm[1].toLowerCase()])) ctx.flag(w, 'an idea in "' + l.title + '" with no mate in ' + NUM[lm[1].toLowerCase()] + ' proved on its board');
  if (/\bonly (move|one|way|square)\b/i.test(all)) ctx.flag(w, 'an "only" claim in "' + all.match(/[^.]*\bonly (move|one|way|square)\b[^.]*/i)![0].trim() + '"');
  const mi = all.match(/\bmate in (one|two|three|four|\d)\b/i);
  if (mi) {
    const n = NUM[mi[1].toLowerCase()] ?? +mi[1];
    if (s.t === 'idea' && !claims.includes('mate:' + n)) ctx.flag(w, 'the text says mate in ' + n + ' but no claim proves it');
    if (s.t === 'find' && !s.goal && !s.line) {
      const mine = s.moves.slice(s.start).filter((_, i) => i % 2 === 0).length;
      let f = s.fen; for (const m of s.moves) f = play(f, m);
      if (!Position.fromFen(f).isCheckmate()) ctx.flag(w, 'says mate in ' + n + ' but the line does not end in mate');
      else if (mine !== n) ctx.flag(w, 'says mate in ' + n + ' but the line mates in ' + mine);
      else if (n > 1) {
        const f0 = s.start ? play(s.fen, s.moves[0]) : s.fen;
        const m1 = legalMoves(f0).find((u) => Position.fromFen(play(f0, u)).isCheckmate());
        if (m1) ctx.flag(w, 'says mate in ' + n + ' but ' + sanIn(f0, m1) + ' mates at once');
      }
    }
    if (s.t === 'find' && s.goal && s.goal !== 'mate' && n === 1) ctx.flag(w, 'says mate in 1 but the task is ' + s.goal);
  }
  if (/\b(one|two|three|four|\d) (white|black) (pieces?|ones?)\b|\b(one|two|three|four|\d) (attackers?|defenders?)\b/i.test(all) && !claims.some((c) => c.startsWith('count:'))) ctx.flag(w, 'the text counts pieces but no count claim checks it');
  for (const m of all.matchAll(/\b([a-h][1-8]) is (light|dark)\b/g)) if (colourOf(m[1]) !== m[2]) ctx.flag(w, m[1] + ' is ' + colourOf(m[1]) + ', the text says ' + m[2]);
  for (const m of all.matchAll(/(?:nothing defends (?:the \w+ on )?|the \w+ on )([a-h][1-8])(?: has no defender| is free)?/gi)) {
    if (!/nothing defends|has no defender|is free/i.test(m[0])) continue;
    const g = grid(s.fen), i = sqIndex(m[1]), p = g[i];
    if (p && attackers(g, i, isWhite(p)).length) ctx.flag(w, '"' + m[0] + '" but ' + m[1] + ' has ' + attackers(g, i, isWhite(p)).length + ' defender(s)');
  }
  if (s.t === 'choose') for (const o of s.options) {
    const m = o.why.match(/^After ([^,]+), (\S+) is mate\./);
    if (!m) continue;
    try {
      const f1 = play(s.fen, legalMoves(s.fen).find((u) => sanIn(s.fen, u).replace(/[+#]$/, '') === m[1].replace(/[+#]$/, ''))!);
      const u2 = legalMoves(f1).find((u) => sanIn(f1, u).replace(/[+#]$/, '') === m[2].replace(/[+#]$/, ''));
      if (!u2 || !Position.fromFen(play(f1, u2)).isCheckmate()) ctx.flag(w, '"' + o.why + '" is not mate');
    } catch { ctx.flag(w, '"' + o.why + '": the moves are not legal'); }
  }
  // "cuts the king off" is a fact about the board: a cuts claim computes it
  if (/\bcuts? (?:the |your |its |the black |the white )?king off\b|\bcut off\b/i.test(all) && !claims.some((c) => c.startsWith('cuts:'))) ctx.flag(w, 'the text says a king is cut off but no cuts claim computes it');
  // a square named by its corners ("the square a4-e4-e8-a8", "b4-f8") must be a real pawn square
  for (const m of all.matchAll(/\bsquare (?:is )?((?:[a-h][1-8]-){1,3}[a-h][1-8])\b|\bsquare (?:is )?now ((?:[a-h][1-8]-){1,3}[a-h][1-8])\b|\bnew square is ((?:[a-h][1-8]-){1,3}[a-h][1-8])\b/g)) {
    const cs = (m[1] ?? m[2] ?? m[3]).split('-');
    const fs = [...new Set(cs.map((c) => fileN(c)))], rs = [...new Set(cs.map((c) => +c[1]))];
    const why = (t: string) => ctx.flag(w, 'the square ' + cs.join('-') + ' ' + t);
    if (fs.length !== 2 || rs.length !== 2) { why('is not drawn by its corners'); continue; }
    const side = Math.abs(fs[0] - fs[1]);
    if (side !== Math.abs(rs[0] - rs[1])) { why('is not a square'); continue; }
    const promo = rs.includes(8) ? 8 : rs.includes(1) ? 1 : 0;
    if (!promo) { why('does not reach the queening rank'); continue; }
    const base = rs.find((x) => x !== promo)!;
    const g = grid(s.fen);
    const pawnOk = g.some((p, i) => p.toLowerCase() === 'p' && (isWhite(p) ? promo === 8 : promo === 1) && fs.includes((i & 7) + 1) && [0, 1, 2].some((d) => (i >> 3) + 1 + (isWhite(p) ? d : -d) === base));
    if (!pawnOk) why('does not start from a pawn on the board (now or after its next move)');
  }
  if (/knight's jump/.test(all) && !claims.some((c) => c.startsWith('knightjump:'))) ctx.flag(w, 'the text says a knight\'s jump but no claim checks it');
  // the side to move
  const side = s.fen.split(' ')[1] === 'w' ? 'White' : 'Black';
  const said = all.match(/\b(White|Black) to move\b/) ?? (s.t === 'find' || s.t === 'choose' ? all.match(/^As (White|Black)\b/) : null);
  const mover = s.t === 'find' && s.start ? (side === 'White' ? 'Black' : 'White') : side;
  if (said && said[1] !== mover) ctx.flag(w, 'the text says ' + said[0] + ' but ' + mover + ' moves');
  // a tactic named in the lesson title or the prompt must be the one the puzzle shows
  if (s.t === 'find' && s.src) {
    const named = /fork/i.test(s.prompt + ' ' + (l.id === 'u3-knight' || l.id === 'u3-forks' ? 'fork' : '')) ? 'fork' : /pin/i.test(s.prompt) || l.id === 'u3-pin' ? 'pin' : /skewer/i.test(s.prompt) || l.id === 'u3-skewer' ? 'skewer' : l.id === 'u3-disc' ? 'disc' : '';
    if (named && s.idea !== named) ctx.flag(w, 'the lesson teaches a ' + named + ' but the puzzle is labelled ' + (s.idea ?? 'nothing'));
    if (s.idea && tacticAt(s.fen, s.moves, s.start, s.idea) < 0) ctx.flag(w, 'labelled ' + s.idea + ' but the idea detectors do not find one in the line');
  }
}

function sides(w: string, s: Step, prev: Step | undefined) {
  if ((s.t === 'find' || s.t === 'play') && s.flip) { /* the flip used to turn the board away from the side you play */ return void flagSide(w, 'a ' + s.t + ' step is turned away from the side you play'); }
  if (s.t === 'choose' && s.options.some((o) => o.uci) && (s.fen.split(' ')[1] === 'b') !== !!s.flip) flagSide(w, 'a choice between ' + (s.fen.split(' ')[1] === 'b' ? 'Black' : 'White') + '\'s moves on a board turned for the other side');
  if (s.t === 'find' && s.line && prev?.t === 'find' && prev.line) {
    const me = (x: typeof s) => (x.start ? (x.fen.split(' ')[1] === 'w' ? 'b' : 'w') : x.fen.split(' ')[1]);
    if (me(s) !== me(prev) && !/^As (White|Black)|(White|Black) to move/.test(s.prompt)) flagSide(w, 'the side you play changes here but the prompt does not say so');
  }
}
let flagSide: (w: string, m: string) => void = () => {};

/** a legal position: one king each, no pawn on the first or last rank, the side not to move is not in check */
function legal(w: string, s: Step, ctx: Ctx) {
  const g = grid(s.fen);
  if (g.filter((p) => p === 'K').length !== 1 || g.filter((p) => p === 'k').length !== 1) ctx.flag(w, 'illegal position: not one king each');
  if (g.some((p, i) => p.toLowerCase() === 'p' && ((i >> 3) === 0 || (i >> 3) === 7))) ctx.flag(w, 'illegal position: a pawn on the first or last rank');
  try { if (Position.fromFen(passTurn(s.fen)).inCheck()) ctx.flag(w, 'illegal position: the side not to move is in check'); } catch { /* the move list check reports a bad FEN */ }
}

/** what each unit 1 lesson teaches: the piece letters, + (check), # (mate), O (castling), e (en passant), = (promotion) */
const TEACHES: Record<string, string> = { 'u0-rook': 'R', 'u0-bishop': 'B', 'u0-queen': 'Q', 'u0-knight': 'N', 'u0-king': 'K', 'u0-pawn': 'P=', 'u0-check': '+', 'u0-mate': '#', 'u0-special': 'Oe' };
const boardKey = (fen: string) => fen.split(' ').slice(0, 2).join(' ');
const COMMON = new Set([boardKey('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'), boardKey('4k3/8/8/8/8/8/8/4K3 w - - 0 1')]);

/**
 * Checks across lessons: teaching order in unit 1 (a move you must play uses only pieces and rules taught by then,
 * nobody starts in check before check is taught, the word check is not used before it), no position in two lessons
 * (the start position, the bare kings and opening lines aside: a repertoire repeats its moves on purpose), and no idea
 * line or about line repeated word for word in another lesson.
 */
export function checkPack(pack: Pack, flag: (w: string, m: string) => void) {
  const u1 = pack.units[0];
  let taught = '';
  for (const l of u1?.lessons ?? []) {
    taught += TEACHES[l.id] ?? '';
    for (const s of l.steps) {
      const w = l.id + '/' + s.id;
      if (!taught.includes('+') && Position.fromFen(s.fen).inCheck()) flag(w, 'the position starts in check, but check is taught later');
      const text = s.t === 'idea' ? s.text.join(' ') : 'prompt' in s ? s.prompt + ' ' + ('why' in s ? (s.why ?? []).join(' ') : '') : '';
      if (!taught.includes('+') && /\bcheck(mate)?\b/i.test(text)) flag(w, 'the text talks about check before check is taught');
      if (s.t !== 'find') continue;
      const f = s.start ? play(s.fen, s.moves[0]) : s.fen;
      const asked = s.goal?.startsWith('san:') ? [s.moves.at(-1)!] : [s.moves.at(-1)!, ...(s.alts ?? [])];
      for (const u of asked) {
        const san = sanIn(f, u);
        const need = [/^[KQRBN]/.test(san) ? san[0] : /^O-O/.test(san) ? 'O' : 'P', ...(san.includes('=') ? ['='] : []), ...(s.goal === 'ep' ? ['e'] : [])];
        if (s.goal === 'check' || /\+$/.test(s.goal ?? '')) need.push('+');
        for (const x of need) if (!taught.includes(x)) flag(w, 'asks for ' + san + ' before "' + x + '" is taught');
      }
    }
  }
  const seen = new Map<string, string>();
  const ideaLines = new Map<string, string>();
  const abouts = new Map<string, string>();
  const lessons = [...pack.units.filter((u) => u.id !== 'u4').flatMap((u) => u.lessons), ...pack.endgames];
  for (const l of [...pack.units.flatMap((u) => u.lessons), ...pack.endgames]) {
    if (abouts.has(l.about)) flag(l.id, 'the about line is word for word the one of ' + abouts.get(l.about));
    abouts.set(l.about, l.id);
    for (const s of l.steps) if (s.t === 'idea') for (const t of s.text) {
      const o = ideaLines.get(t);
      if (o && o !== l.id) flag(l.id + '/' + s.id, '"' + t + '" is word for word in ' + o);
      ideaLines.set(t, l.id);
    }
  }
  for (const l of lessons) {
    const mine = new Set<string>();
    for (const s of l.steps) {
      if (s.t === 'find' && s.line) continue;
      const key = boardKey(s.start ? play(s.fen, (s as { moves: string[] }).moves[0]) : s.fen);
      if (COMMON.has(key) || mine.has(key)) continue;
      mine.add(key);
      const o = seen.get(key);
      if (o) flag(l.id + '/' + s.id, 'the same position is used in ' + o);
      else seen.set(key, l.id);
    }
  }
}

export async function checkStep(w: string, s: Step, l: Lesson, prev: Step | undefined, ctx: Ctx) {
  flagSide = ctx.flag;
  for (const c of s.claims ?? []) await claim(w, s, c, ctx);
  await shapes(w, s, ctx);
  await words(w, s, l, ctx);
  sides(w, s, prev);
  legal(w, s, ctx);
  if (s.t === 'find' && s.line) {
    const f = s.start ? play(s.fen, s.moves[0]) : s.fen;
    const needs = lineNeeds(s.prompt, s.need);
    const acc = [s.moves.at(-1)!, ...(s.alts ?? [])];
    for (const n of needs) for (const u of acc) if (n !== 'only' && !meets(f, u, n)) ctx.flag(w, sanIn(f, u) + ' is accepted but the prompt "' + s.prompt + '" asks for ' + n);
    if (needs.includes('only') && s.alts?.length) ctx.flag(w, 'the prompt "' + s.prompt + '" names one move but ' + s.alts.map((u) => sanIn(f, u)).join(', ') + ' are accepted too');
    if (/\bguard it\b/i.test(s.prompt) && !needs.some((n) => n.startsWith('guard:'))) ctx.flag(w, 'the prompt asks to guard a square but no guard need says which');
  } else if (s.t === 'find' && s.need) {
    const f = s.start ? play(s.fen, s.moves[0]) : s.fen;
    const ok = new Set(needMoves(f, s.need));
    for (const u of [s.moves.at(-1)!, ...(s.alts ?? [])]) if (!ok.has(u)) ctx.flag(w, sanIn(f, u) + ' is accepted but does not meet ' + s.need);
  }
  if (s.t === 'play') {
    // who attacks and who defends: holding a draw, the other side attacks; going for a win, it defends
    const me = s.fen.split(' ')[1] === 'w' ? 'white' : 'black';
    const intro = playLine(s.goal, me);
    if (s.goal === 'draw' ? !/attacks/.test(intro) : !/defends/.test(intro)) ctx.flag(w, 'the play intro "' + intro + '" has the attacker and the defender the wrong way round');
    if (/\b(hold|draw)\b/i.test(s.prompt) !== (s.goal === 'draw')) ctx.flag(w, 'the prompt "' + s.prompt + '" does not match the goal ' + s.goal);
  }
}
