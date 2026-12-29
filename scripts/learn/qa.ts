/**
 * Content QA for the Learn pack (docs/spec.md 5.3 step 5): reads packages/web/public/learn/v1/pack.json as the site
 * serves it and checks it again from scratch, with its own engine cache (content/learn/qa-cache.json) and its own
 * tablebase cache, so nothing from the build is trusted.
 *   find     every move of yours is within 0.03 EP of Stockfish's best (or mates as fast); before the last move no
 *            other move is as good; on the last move every move within tolerance is accepted (no false only-move)
 *   rule     the accepted moves are exactly the moves that meet the goal, and none throws the game away
 *   choose   rules re-checked; move options re-searched (right ones within tolerance, wrong ones clearly worse)
 *   squares  re-derived from the rules
 *   play     tablebase verdict again; the limit leaves room for best play
 *   drills   every mate in 1 re-found by the rules and Stockfish; hanging pieces re-derived
 *   wording  banned phrases, length caps, two lines at most on an idea screen, SAN in the text is legal
 * Runs in chunks: BUDGET seconds a run (default 480); exit 3 means run it again to carry on.
 * Threadripper: npx vite-node scripts/learn/qa.ts      wording only (anywhere): WORDS=1 npx vite-node scripts/learn/qa.ts
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Position, parseSanCode, sanOf } from '@rooq/rules';
import { Pool, play, sanIn, tablebase, needMoves, lineNeeds, type Search, TOL, GAP } from './lib';
import { hangingSquares } from '../../packages/web/src/lib/learn/attacks';
import type { Pack, Step, Lesson } from '../../packages/web/src/lib/learn/types';
import { checkStep, checkPack, type Ctx } from './claims';

const NODES = +(process.env.NODES ?? 12_000_000);
const BUDGET = +(process.env.BUDGET ?? 480) * 1000;
const WORDS = !!process.env.WORDS;
const SANE = 0.1;
const LINE_TOL = 0.06;
const T0 = Date.now();
const pack: Pack = JSON.parse(readFileSync(process.env.PACK ?? 'packages/web/public/learn/v1/pack.json', 'utf8'));

// ---------- wording ----------
export const BANNED = ['great job', 'well done', 'good job', 'awesome', 'amazing', 'fantastic', 'excellent', 'delve', 'crucial', "let's", 'lets dive', 'dive in', 'dive into', 'journey', 'unlock your', 'unleash', 'elevate', 'empower', 'seamless', 'robust', 'leverage', 'tapestry', 'embark', 'realm', 'pivotal', 'vital', 'game-changer', 'game changer', 'master the', 'powerful', 'simply', 'obviously', 'of course', 'easy', 'easily', 'just ', 'basically', 'actually', 'really', 'super ', 'incredible', 'brilliant', 'ship', 'only move', 'the best move', 'perfect move', 'you got this', 'keep it up', 'nice!', 'boom', '—', '!', 'stockfish', 'tablebase', 'dtz', 'engine', 'the line wins', 'forcing line', 'king side', 'queen side'];
const CAPS = { title: 40, about: 72, prompt: 60, idea: 150, why: 180, option: 40, optionWhy: 180, unitAbout: 72 };
const words: string[] = [];
function lint(where: string, text: string, cap: number, fen?: string, line: string[] = []) {
  const low = text.toLowerCase();
  for (const b of BANNED) if (low.includes(b)) words.push(where + ': banned "' + b.trim() + '" in "' + text + '"');
  if (text.length > cap) words.push(where + ': ' + text.length + ' characters (cap ' + cap + '): "' + text + '"');
  if (/\s{2,}/.test(text) || text !== text.trim()) words.push(where + ': stray spaces in "' + text + '"');
  if (!/[.?:)]$/.test(text) && cap >= CAPS.idea) words.push(where + ': no full stop: "' + text + '"');
  // a SAN move in the text must be legal in the step's position or after it (checked loosely: piece letter + square)
  if (fen) for (const m of text.match(/\b(?:[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8]|O-O(?:-O)?)[+#]?/g) ?? []) {
    if (!sanSomewhere(fen, m, line)) words.push(where + ': "' + m + '" is not a legal move near this position');
  }
}
/** legal in the position, or after any one or two moves from it (lines in the why text run a little ahead) */
function sanSomewhere(fen: string, san: string, line: string[] = []): boolean {
  const ok = (f: string) => { try { const c = parseSanCode(Position.fromFen(f), san); return c !== undefined && c >= 0; } catch { return false; } };
  if (ok(fen)) return true;
  // or anywhere along the step's own solution line
  let f = fen;
  for (const u of line) { try { f = play(f, u); } catch { break; } if (ok(f)) return true; }
  const p = Position.fromFen(fen);
  for (const c of p.legalCodes()) {
    const f1 = play(fen, p.uci(c));
    if (ok(f1)) return true;
    const p1 = Position.fromFen(f1);
    for (const c1 of p1.legalCodes()) if (ok(play(f1, p1.uci(c1)))) return true;
  }
  return false;
}
function lintLesson(l: Lesson) {
  lint(l.id + ' title', l.title, CAPS.title);
  lint(l.id + ' about', l.about, CAPS.about);
  // "10 puzzles" in a checkpoint's line must be the number of exercises it has
  const n = l.about.match(/^(\d+) (puzzles|positions|steps)/);
  if (n && +n[1] !== l.steps.filter((s) => s.t !== 'idea').length) words.push(l.id + ' about: says ' + n[1] + ' but has ' + l.steps.filter((s) => s.t !== 'idea').length + ' exercises');
  for (const s of l.steps) {
    const w = l.id + '/' + s.id;
    if (s.t === 'idea') { if (s.text.length > 2) words.push(w + ': ' + s.text.length + ' lines on an idea screen (2 at most)'); s.text.forEach((t) => lint(w + ' idea', t, CAPS.idea, s.fen)); }
    if (s.t === 'find' || s.t === 'squares' || s.t === 'choose' || s.t === 'play') lint(w + ' prompt', s.prompt, CAPS.prompt);
    if ((s.t === 'find' || s.t === 'squares' || s.t === 'play') && s.why) { if (s.why.length > 2) words.push(w + ': ' + s.why.length + ' why lines (2 at most)'); s.why.forEach((t) => lint(w + ' why', t, CAPS.why, s.fen, s.t === 'find' ? s.moves : [])); }
    if (s.t === 'choose') for (const o of s.options) { lint(w + ' option', o.text, CAPS.option, s.fen); lint(w + ' option why', o.why, CAPS.optionWhy, s.fen); }
  }
}

// ---------- engine with its own cache ----------
const CACHE = 'content/learn/qa-cache.json';
const cache: Record<string, Search> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
class Budget extends Error {}
let pool: Pool | null = null;
let fresh = 0;
async function search(fen: string, nodes: number, mpv: number): Promise<Search> {
  const key = nodes + '|' + mpv + '|' + fen;
  if (cache[key]) return cache[key];
  if (Date.now() - T0 > BUDGET) throw new Budget();
  pool ??= new Pool(+(process.env.ENGINES ?? 3), +(process.env.THREADS ?? 4), 256);
  const s = await pool.search(fen, nodes, mpv);
  cache[key] = s;
  if (++fresh % 20 === 0) { writeFileSync(CACHE, JSON.stringify(cache)); console.log('qa searches', fresh, Math.round((Date.now() - T0) / 1000) + 's'); }
  return s;
}
const after = (fen: string, uci: string) => play(fen, uci);
const legal = (fen: string) => { const p = Position.fromFen(fen); return p.legalCodes().map((c) => ({ uci: p.uci(c), code: c, p })); };
const mateIn = (s: Search['lines'][0]) => (s.score.mate !== undefined && s.score.mate > 0 ? s.score.mate : 0);
const sqColor = (s: string) => ((s.charCodeAt(0) - 96 + +s[1]) % 2 === 0 ? 'dark' : 'light');

// ---------- checks ----------
const flags: string[] = [];
let checked = 0;
function flag(w: string, m: string) { flags.push(w + ': ' + m); }

async function checkFind(w: string, s: Extract<Step, { t: 'find' }>) {
  if (s.goal) {
    const want = goalSet(s.fen, s.goal).sort();
    const got = [...s.moves, ...(s.alts ?? [])].sort();
    if (want.join() !== got.join()) flag(w, 'rule ' + s.goal + ' gives ' + want.join(' ') + ', pack has ' + got.join(' '));
    if (s.fen.split(' ')[0].replace(/[^a-zA-Z]/g, '').length <= 7) {
      // few pieces: the tablebase says exactly whether a move keeps the result
      const r0 = (await tablebase(s.fen)).category;
      for (const u of got) {
        const c = (await tablebase(after(s.fen, u))).category;
        const keeps = r0 === 'win' ? c === 'loss' : r0 === 'draw' ? c === 'draw' || c === 'loss' : true;
        if (!keeps) flag(w, sanIn(s.fen, u) + ' meets the goal but turns a ' + r0 + ' into ' + c + ' for the other side');
      }
      return;
    }
    const root = await search(s.fen, NODES, 1);
    // every move judged the same way: a search of the position after it
    const all = [...new Set([root.lines[0].move, ...got])];
    const evs = await Promise.all(all.map((u) => search(after(s.fen, u), Math.round(NODES / 10), 1)));
    const eps = all.map((u, i) => (evs[i].lines.length ? 1 - evs[i].lines[0].ep : Position.fromFen(after(s.fen, u)).isCheckmate() ? 1 : 0.5));
    const top = Math.max(...eps);
    got.forEach((u) => { const ep = eps[all.indexOf(u)]; if (top - ep > SANE) flag(w, sanIn(s.fen, u) + ' meets the goal but drops ' + (top - ep).toFixed(3) + ' EP'); });
    return;
  }
  let fen = s.start ? after(s.fen, s.moves[0]) : s.fen;
  for (let i = s.start; i < s.moves.length; i += 2) {
    const final = i === s.moves.length - 1;
    const claim = s.moves[i];
    const accepted = final ? [claim, ...(s.alts ?? [])] : [claim];
    const next = after(fen, claim);
    if (final && Position.fromFen(next).isCheckmate()) {
      const allMates = legal(fen).filter((m) => Position.fromFen(after(fen, m.uci)).isCheckmate()).map((m) => m.uci).sort();
      if (allMates.join() !== [...accepted].sort().join()) flag(w, 'mating moves ' + allMates.map((u) => sanIn(fen, u)).join(' ') + ' but the pack accepts ' + accepted.map((u) => sanIn(fen, u)).join(' '));
      break;
    }
    const mpv = Math.min(s.line ? 16 : 6, legal(fen).length);
    const r = await search(fen, NODES, mpv);
    const best = r.lines[0];
    const cl = r.lines.find((l) => l.move === claim);
    const bm = mateIn(best);
    if (!cl) flag(w, 'ply ' + i + ': ' + sanIn(fen, claim) + ' is not in Stockfish\'s top ' + r.lines.length + ' (best ' + sanIn(fen, best.move) + ')');
    else if (bm ? !(mateIn(cl) && mateIn(cl) <= bm) : best.ep - cl.ep > (s.line ? LINE_TOL : TOL)) flag(w, 'ply ' + i + ': ' + sanIn(fen, claim) + ' is ' + (best.ep - cl.ep).toFixed(3) + ' EP below ' + sanIn(fen, best.move));
    // every move as good as the claim must be accepted (no false only-move claims)
    const ref = s.line ? best : cl ?? best;
    const needs = s.line ? lineNeeds(s.prompt, s.need) : s.need ? s.need.split(',') : [];
    const needOk = needs.length ? new Set(needMoves(fen, needs).filter((u) => !needs.includes('only') || u === claim)) : null;
    const asGood = r.lines.filter((l) => !needOk || needOk.has(l.move)).filter((l) => (bm ? mateIn(l) > 0 && mateIn(l) <= (mateIn(cl ?? best) || bm) : ref.ep - l.ep <= TOL && !mateIn(l) || mateIn(l) > 0 && !bm));
    for (const l of asGood) if (!accepted.includes(l.move)) flag(w, 'ply ' + i + ': ' + sanIn(fen, l.move) + ' is as good as ' + sanIn(fen, claim) + ' but is not accepted');
    if (asGood.length === r.lines.length && r.lines.length < legal(fen).length && !s.line) flag(w, 'ply ' + i + ': every line searched is within tolerance; the accepted list may be incomplete');
    // the last accepted moves must all be good
    for (const a of accepted) { const l = r.lines.find((x) => x.move === a); if (!l && a !== claim && !s.line) flag(w, 'ply ' + i + ': accepted ' + sanIn(fen, a) + ' is not in the top ' + r.lines.length); else if (l && best.ep - l.ep > (s.line ? LINE_TOL + TOL : TOL) && !bm) flag(w, 'ply ' + i + ': accepted ' + sanIn(fen, a) + ' is ' + (best.ep - l.ep).toFixed(3) + ' EP below the best'); }
    if (!final && GAP && cl && !s.line) { const nx = r.lines.find((l) => l.move !== claim); if (nx && !bm && cl.ep - nx.ep < TOL) flag(w, 'ply ' + i + ': ' + sanIn(fen, nx.move) + ' is as good before the end of the line'); }
    fen = next;
    if (i + 1 < s.moves.length) fen = after(fen, s.moves[i + 1]);
  }
}
function goalSet(fen: string, goal: string): string[] {
  const [kind, arg] = goal.split(':');
  return legal(fen).filter(({ uci, code, p }) => {
    const to = uci.slice(2, 4), piece = p.pieceAt(uci.slice(0, 2)), target = p.pieceAt(to), fl = (code >> 15) & 3;
    const n = Position.fromFen(after(fen, uci));
    switch (kind) {
      case 'capture': return (!!target && target.color !== piece?.color && to === arg) || (fl === 2 && to === arg);
      case 'to': return to === arg || (fl === 3 && ((arg === 'g1' || arg === 'g8') ? uci[2] > uci[0] : uci[2] < uci[0]));
      case 'check': return n.inCheck();
      case 'mate': return n.isCheckmate();
      case 'king': return piece?.role === 'king';
      case 'castle': return fl === 3;
      case 'promote': return uci.length === 5 && (!arg || uci[4] === arg);
      case 'ep': return fl === 2;
      case 'centre': return piece?.role === 'pawn' && ['d4', 'e4', 'd5', 'e5'].includes(to);
      case 'san': return sanOf(p, code) === arg;
      default: return false;
    }
  }).map((m) => m.uci);
}
async function checkChoose(w: string, s: Extract<Step, { t: 'choose' }>) {
  const pos = Position.fromFen(s.fen);
  const evs: { ok: boolean; ep: number; text: string }[] = [];
  for (const o of s.options) {
    if (o.rule) {
      const [k, a] = o.rule.split(':');
      let t: boolean;
      if (k === 'light' || k === 'dark') t = sqColor(a) === k;
      else if (k === 'same' || k === 'differ') t = (sqColor(a.slice(0, 2)) === sqColor(a.slice(2, 4))) === (k === 'same');
      else if (k === 'mate') t = pos.isCheckmate();
      else if (k === 'stalemate') t = pos.isStalemate();
      else if (k === 'none') t = !pos.isCheckmate() && !pos.isStalemate();
      else if (k === 'legal' || k === 'illegal') t = legal(s.fen).some((m) => m.uci === a) === (k === 'legal');
      else if (k === 'tb') t = (await tablebase(s.fen)).category === a;
      else { flag(w, 'unknown rule ' + o.rule); continue; }
      if (t !== o.ok) flag(w, 'option "' + o.text + '" is marked ' + o.ok + ' but ' + o.rule + ' is ' + t);
    } else if (o.uci) {
      const r = await search(after(s.fen, o.uci), NODES, 1);
      evs.push({ ok: o.ok, ep: r.lines.length ? 1 - r.lines[0].ep : 1, text: o.text });
    } else flag(w, 'option "' + o.text + '" has no rule and no move: nothing can check it');
  }
  if (evs.length) {
    const top = Math.max(...evs.map((e) => e.ep));
    const okBest = Math.max(...evs.filter((e) => e.ok).map((e) => e.ep));
    for (const e of evs) {
      if (e.ok && top - e.ep > TOL) flag(w, '"' + e.text + '" is marked right but is ' + (top - e.ep).toFixed(3) + ' EP below the best option');
      if (!e.ok && okBest - e.ep < GAP) flag(w, '"' + e.text + '" is marked wrong but is only ' + (okBest - e.ep).toFixed(3) + ' EP worse');
    }
  }
}
async function checkPlay(w: string, s: Extract<Step, { t: 'play' }>) {
  const t = await tablebase(s.fen);
  const want = s.goal === 'draw' ? 'draw' : 'win';
  if (t.category !== want) flag(w, 'tablebase says ' + t.category + ', the task needs ' + want);
  if (s.goal !== 'draw' && s.best !== undefined && s.limit < s.best) flag(w, 'limit ' + s.limit + ' is under best play (' + s.best + ')');
  if (s.goal === 'mate' && t.dtm !== null && s.limit < Math.ceil(Math.abs(t.dtm) / 2)) flag(w, 'limit ' + s.limit + ' is under the tablebase mate distance');
}

async function main() {
  for (const u of pack.units) { lint(u.id + ' title', u.title, CAPS.title); lint(u.id + ' about', u.about, CAPS.unitAbout); }
  for (const l of [...pack.units.flatMap((u) => u.lessons), ...pack.endgames]) lintLesson(l);
  if (!WORDS) {
    try { checkPack(pack, flag); } catch (e) { flag('pack', 'error: ' + (e as Error).message); }
    try {
      const jobs: Promise<void>[] = [];
      const ctx: Ctx = { search, nodes: NODES, flag, sane: SANE };
      for (const l of [...pack.units.flatMap((u) => u.lessons), ...pack.endgames]) {
        for (const [si, s] of l.steps.entries()) {
          const w = l.id + '/' + s.id;
          jobs.push((async () => {
            try {
              Position.fromFen(s.fen);
              await checkStep(w, s, l, l.steps[si - 1], ctx);
              if (s.t === 'find') await checkFind(w, s);
              else if (s.t === 'choose') await checkChoose(w, s);
              else if (s.t === 'play') await checkPlay(w, s);
              else if (s.t === 'squares' && s.of) { const d = [...new Set(Position.fromFen(s.fen).dests().get(s.of) ?? [])].sort(); if (d.join() !== [...s.squares].sort().join()) flag(w, 'the rules give ' + d.join(' ') + ', the pack has ' + s.squares.join(' ')); }
              else if (s.t === 'squares') { for (const q of s.squares) if (!/^[a-h][1-8]$/.test(q)) flag(w, 'bad square ' + q); }
              checked++;
            } catch (e) { if (e instanceof Budget) throw e; flag(w, 'error: ' + (e as Error).message); }
          })());
        }
      }
      for (const m of pack.drills.mate1) jobs.push((async () => {
        const all = legal(m.fen).filter((x) => Position.fromFen(after(m.fen, x.uci)).isCheckmate()).map((x) => x.uci).sort();
        if (all.join() !== [...m.mates].sort().join()) flag('sprint ' + m.src, 'mates ' + all.join(' ') + ' vs pack ' + m.mates.join(' '));
        const r = await search(m.fen, 300_000, 1);
        if (r.lines[0]?.score.mate !== 1) flag('sprint ' + m.src, 'Stockfish does not find mate in 1: ' + JSON.stringify(r.lines[0]?.score));
        checked++;
      })());
      for (const h of pack.drills.hang) { const hs = hangingSquares(h.fen).sort(); if (hs.join() !== [...h.hanging].sort().join()) flag('hang ' + h.src, 'rules give ' + hs.join(' ') + ', pack has ' + h.hanging.join(' ')); checked++; }
      const res = await Promise.allSettled(jobs);
      if (res.some((r) => r.status === 'rejected' && r.reason instanceof Budget)) throw new Budget();
    } catch (e) {
      writeFileSync(CACHE, JSON.stringify(cache));
      pool?.quit();
      if (e instanceof Budget) { console.log('budget reached after', fresh, 'searches; run again to carry on'); process.exit(3); }
      throw e;
    }
    writeFileSync(CACHE, JSON.stringify(cache));
    pool?.quit();
  }
  const report = { at: new Date().toISOString(), pack: pack.built, nodes: NODES, checked, flags, wording: words };
  if (!WORDS && !process.env.PACK) writeFileSync('content/learn/qa-report.json', JSON.stringify(report, null, 1));
  console.log('checked', checked, 'positions; engine flags', flags.length, '; wording flags', words.length);
  for (const f of [...flags, ...words]) console.log(' -', f);
  process.exit(flags.length || words.length ? 1 : 0);
}
void main();
