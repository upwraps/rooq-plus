/**
 * The coach: turns engine lines plus the rules engine into plain sentences. Every claim comes from a
 * detector in ideas.ts that checked it on the board; the words come from phrases.ts. No language
 * model, no numbers in the speech (evals stay in the UI).
 *
 * Structure (one move): a short reaction for the label, then the idea. Your own moves use the "you"
 * register (P), the opponent's and spectated moves the neutral one (N). Priority: mate, then
 * material, then tactics and threats, then defence, then positional ideas. Bad moves say first what
 * the move allows or loses; the best move's idea goes in explain (and, for the opponent's errors,
 * the sentence before your chance).
 */
import { ROLE_OF, boardOf, colorOf, lower, other, seeMove, seeSquare, sqIdx } from './board';
import { flawsOf, ideasOf, lostText, mateInOne, type Idea } from './ideas';
import { lineMaterial, playLine } from './line';
import * as PH from './phrases';
import type { Lines, Reg } from './phrases';
import type { Color, Label, MoveReview, PlyMove, PosEval } from './types';
import { flip, formatScore, type Score } from './winmodel';
import { settle } from './classify';

export interface CoachLine {
  /** 'before': an alternative from the position before the move; 'after': what follows the move */
  from: 'before' | 'after';
  uci: string[];
}

export interface Coach {
  /** the speech for this move */
  text: string;
  /** what the best move does, for moves that were not best ("Explain") */
  explain?: string;
  /** short tag for the key-moment list ("Allowed a fork") */
  headline: string;
  /** main idea key, such as "fork" or "openFile" */
  idea?: string;
  mood: 'happy' | 'neutral' | 'concerned';
  /** fact tags for the training loop, such as "allowed-fork" or "missed-mate" */
  tags: string[];
  /** the line the speech talks about */
  line?: CoachLine;
  /** the engine's best line from the position before the move */
  bestLine?: CoachLine;
  /** White's view */
  evalBest: string;
  evalAfter: string;
  bestSan?: string;
}

/**
 * Picks variants in turn so the same fact is not said the same way twice in a row, and remembers
 * each pick so a move keeps its wording when it is shown again. Also tracks which terms have been
 * defined already in this review.
 */
export class Voice {
  private count = new Map<string, number>();
  private memo = new Map<string, string>();
  private terms = new Map<string, string>();
  constructor(readonly seed = 0) {}
  pick(list: string[], key: string, at: string): string {
    if (!list.length) return '';
    const id = at + '|' + key;
    const hit = this.memo.get(id);
    if (hit !== undefined) return hit;
    const n = this.count.get(key) ?? 0;
    this.count.set(key, n + 1);
    const s = list[(this.seed + n) % list.length];
    this.memo.set(id, s);
    return s;
  }
  /** true the first time a term comes up (and again for that same spot) */
  first(term: string, at: string): boolean {
    const t = this.terms.get(term);
    if (t === undefined) { this.terms.set(term, at); return true; }
    return t === at;
  }
}

export interface CoachInput {
  move: PlyMove;
  review: MoveReview;
  before: PosEval;
  after: PosEval;
  chess960?: boolean;
  /** opening name, for book moves */
  opening?: string;
  /** the opening name is new at this move */
  newOpening?: boolean;
  /** the next move is out of the book */
  lastBook?: boolean;
  /** the player's colour; their moves get the "you" register */
  you?: Color;
  voice?: Voice;
}

const BAD: Label[] = ['inaccuracy', 'mistake', 'blunder', 'miss'];
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const colorName = (c: Color) => (c === 'white' ? 'White' : 'Black');
const NAME: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };

function fill(tpl: string, slots: Record<string, string | undefined>): string {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => slots[k] ?? '').replace(/\s+/g, ' ').trim();
}

function white(s: Score, mover: Color): Score {
  return mover === 'white' ? s : flip(s);
}

type Bucket = 'win' | 'better' | 'level' | 'worse' | 'lost';
const bucket = (ep: number): Bucket => (ep >= 0.8 ? 'win' : ep >= 0.6 ? 'better' : ep > 0.4 ? 'level' : ep > 0.2 ? 'worse' : 'lost');

function swingKey(from: Bucket, to: Bucket): string | undefined {
  if (from === to) return from === 'worse' || from === 'lost' ? 'worse' : undefined;
  if (from === 'win' && to === 'better') return 'winToBetter';
  if (to === 'lost') return 'toLosing';
  if (from === 'win') return 'winToLevel';
  if (from === 'better' && to === 'level') return 'betterToLevel';
  if (to === 'worse') return 'toWorse';
  return undefined;
}

const TACTIC_TAG: Record<string, string> = {
  fork: 'fork', pinKing: 'pin', pin: 'pin', skewer: 'skewer', discCheck: 'discovered', disc: 'discovered', doubleCheck: 'discovered',
  trapped: 'trap', promotes: 'promotion', freePiece: 'free-piece', wins: 'material', winsExchange: 'material', sacrifice: 'sacrifice',
  sacrificeMate: 'sacrifice', mateThreat: 'threat', threat: 'threat', kick: 'threat', checkWins: 'material', lineWins: 'material',
};
/** moves that need no praise */
const OBVIOUS = ['recapture', 'escapesCheck', 'blocksCheck', 'takesChecker'];
const LINE_CLAIMS = ['lineWins', 'checkWins', 'sacrifice'];
const LABEL_HEAD: Record<string, string> = { inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder', miss: 'Missed chance' };

export function coach(input: CoachInput): Coach {
  const { move: m, review: r, after } = input;
  // the same lines the label came from (a mate found after the move overrides the line before it)
  const before = settle(input.before, after, m.uci);
  const c960 = !!input.chess960;
  const voice = input.voice ?? new Voice(m.ply);
  const personal = !!input.you && input.you === m.color;
  const reg: Reg = personal ? 'P' : 'N';
  const mover = m.color, opp = other(mover);
  const top = before.lines[0];
  const reply = after.lines[0];
  const evalBest = formatScore(white(top?.score ?? { cp: 0 }, mover));
  const afterScoreWhite = after.terminal === 'checkmate' ? { mate: mover === 'white' ? 1 : -1 } : white(flip(reply?.score ?? { cp: 0 }), mover);
  const evalAfter = after.terminal === 'checkmate' ? '#' : after.terminal ? '0.0' : formatScore(afterScoreWhite);
  const bestUci = top?.pv[0];
  const bestSteps = top?.pv.length ? playLine(m.fenBefore, top.pv, c960, 12) : [];
  const replySteps = reply?.pv.length ? playLine(m.fenAfter, reply.pv, c960, 12) : [];
  const bestSan = bestSteps[0]?.san;
  const replySan = replySteps[0]?.san;
  // a move as good as the top line (label Best) is not followed by another "best line"
  const isBest = !bestUci || bestUci === m.uci || r.label === 'best';
  const them = personal ? 'your opponent' : input.you ? 'you' : colorName(opp);
  const base: Record<string, string | undefined> = {
    move: m.san, best: bestSan, reply: replySan, Side: colorName(mover), Them: cap(them), them,
    mine: personal ? 'your' : 'the', Mine: personal ? 'Your' : 'The', opening: input.opening,
  };
  const afterLine: CoachLine | undefined = reply?.pv.length ? { from: 'after', uci: reply.pv } : undefined;
  const bestLine: CoachLine | undefined = top?.pv.length ? { from: 'before', uci: top.pv } : undefined;
  const at = String(m.ply);
  let part = 0;
  const say = (lines: Lines | string[], key: string, extra: Record<string, string | undefined> = {}): string => {
    const list = Array.isArray(lines) ? lines : lines[reg];
    const tpl = voice.pick(list, key + (Array.isArray(lines) ? '' : ':' + reg), at + ':' + part++);
    return fill(tpl, { ...base, ...extra });
  };
  /** verb phrase for an idea, with a second positional idea joined on when there is one */
  const does = (i: Idea, all: Idea[] = [], mine = base.mine): string => {
    const one = (x: Idea) => fill(voice.pick(PH.DOES[x.key], 'does:' + x.key, at + ':' + part++), { ...base, mine, ...x.slots });
    let s = one(i);
    if (i.tier === 4) {
      const second = all.find((x) => x !== i && x.tier === 4 && x.key !== i.key);
      if (second) s += ' and ' + one(second);
    }
    return s;
  };
  const extras = (i: Idea): string[] => {
    const out: string[] = [];
    const term = PH.TERM[i.key];
    if (term && voice.first(term, at)) out.push(PH.DEF[term]);
    else if (i.tier === 4 && PH.WHY[i.key]) out.push(say(PH.WHY[i.key]!, 'why:' + i.key));
    return out;
  };
  const done = (text: string[], o: Partial<Coach>): Coach => ({
    text: text.filter(Boolean).join(' '), headline: '', mood: 'neutral', tags: [], evalBest, evalAfter, bestSan, bestLine: isBest ? undefined : bestLine, ...o,
  });
  const tagText = (t: string) => PH.TAG_TEXT[t] ?? '';

  if (r.label === 'forced') return done([say(PH.FORCED, 'forced')], { headline: 'Forced', line: afterLine });
  if (after.terminal === 'checkmate') {
    return done([say(PH.MATE.checkmate, 'checkmate')], { headline: tagText('mate'), tags: ['mate'], mood: personal ? 'happy' : 'neutral', idea: 'checkmate' });
  }
  if (after.terminal === 'stalemate') {
    return done([say(r.epBest > 0.6 ? PH.STALEMATE.bad : PH.STALEMATE.ok, 'stalemate')], { headline: 'Stalemate', mood: r.epBest > 0.6 && personal ? 'concerned' : 'neutral' });
  }

  // material claims from a long line must agree with the evaluation: a side that "wins material" should stand better
  const sane = (list: Idea[], ep: number) => list.filter((i) => !LINE_CLAIMS.includes(i.key) || ep >= 0.55);
  const played = sane(ideasOf(m.fenBefore, m.uci, reply?.pv ?? [], { chess960: c960, recapture: m.recapture }), r.epAfter);

  if (r.label === 'book') {
    const idea = played.find((i) => i.tier >= 3 && i.tier <= 4) ?? played.find((i) => i.tier <= 2);
    const text = [idea ? say(PH.BOOK.idea, 'book', { does: does(idea, played) }) : say(PH.BOOK.plain, 'bookPlain')];
    if (idea && PH.TERM[idea.key] && voice.first(PH.TERM[idea.key]!, at)) text.push(PH.DEF[PH.TERM[idea.key]!]);
    if (input.newOpening && input.opening) text.push(say(PH.BOOK.named, 'bookNamed'));
    if (input.lastBook) text.push(say(PH.BOOK.last, 'bookLast'));
    return done(text, { headline: 'Book', tags: ['book'], idea: idea?.key, line: afterLine });
  }

  const bestIdeas = !isBest && bestUci ? sane(ideasOf(m.fenBefore, bestUci, top!.pv.slice(1), { chess960: c960, recapture: m.recapture && bestUci.slice(2, 4) === m.uci.slice(2, 4) }), r.epBest) : [];
  const bTop = bestIdeas[0];
  /**
   * Why the best move was best. With threat, the text before it named the opponent's reply (the threat the move
   * allowed); say what the best move does about that reply, but only what the board shows: the reply is no longer
   * legal after it, or the engine's answer to it is something else.
   */
  const explainOf = (threat = false): string | undefined => {
    let why: string;
    if (!bTop || bTop.key === 'check' || bTop.key === 'activates') {
      const mat = bestSteps.length ? lineMaterial(bestSteps, mover, 10) : undefined;
      if (!mat || mat.net < 1 || !mat.won.length) return undefined;
      why = 'wins ' + lostText(mat.won, mat.lost);
    } else why = does(bTop, bestIdeas);
    let tie = '';
    if (threat && replySan && reply?.pv.length && bestUci) {
      const two = playLine(m.fenBefore, [bestUci, reply.pv[0]], c960, 2);
      if (two.length < 2) tie = fill(', and {them} {has} no time for {reply}', { ...base, has: them === 'you' ? 'have' : 'has' });
      else if (top?.pv[1] && top.pv[1] !== reply.pv[0]) tie = fill(', and {reply} no longer works', base);
    }
    const extra = bTop && bTop.key !== 'check' && bTop.key !== 'activates' ? extras(bTop) : [];
    return [fill('{best} was the best move. It {why}{tie}.', { ...base, why, tie }), ...extra].join(' ');
  };
  const bad = BAD.includes(r.label);
  const react = say(PH.REACT[r.label] ?? { P: [''], N: [''] }, 'react:' + r.label);

  if (!bad) {
    const oppMate = reply?.score.mate;
    if (oppMate !== undefined && oppMate < 0) {
      // mating: say something about this move so long runs do not repeat
      const strong = played.find((i) => i.tier <= 2 && i.key !== 'mateThreat');
      let text: string;
      if (oppMate === -1) text = say(PH.MATE.next, 'mateNext');
      else if (strong) text = say(PH.MATE.onIdea, 'mateIdea', { does: does(strong) });
      else if (played.some((i) => i.key === 'check')) text = say(PH.MATE.onCheck, 'mateCheck');
      else if (replySteps.length && playLine(m.fenBefore, [m.uci], c960, 1)[0]?.captured) text = say(PH.MATE.onCapture, 'mateCapture');
      else text = say(PH.MATE.onQuiet, 'mateQuiet');
      const lead = r.label === 'great' || r.label === 'brilliant' ? react : '';
      return done([lead, text], { headline: tagText('mate'), tags: ['mate'], idea: strong?.key ?? 'mate', mood: personal ? 'happy' : 'neutral', line: afterLine });
    }
    const topMate = top?.score.mate;
    if (topMate !== undefined && topMate < 0) {
      return done([say(r.label === 'best' ? PH.MATE.doomedBest : PH.MATE.doomed, 'doomed')], { headline: '', idea: 'doomed', line: afterLine });
    }
    const primary = played[0];
    const text: string[] = [];
    const tags: string[] = [];
    if (primary) {
      text.push(OBVIOUS.includes(primary.key) ? '' : react, say(PH.GOOD, 'good', { does: does(primary, played) }), ...extras(primary));
      if (TACTIC_TAG[primary.key]) tags.push(TACTIC_TAG[primary.key]);
    } else if (!r.sac) text.push(say(PH.PLAIN[r.label] ?? PH.PLAIN.best, 'plain:' + r.label));
    const praised = r.label === 'great' || r.label === 'brilliant';
    if (praised && r.sac) {
      // a sacrifice that holds: say what was given up, unless the move's own idea already said it
      if (!primary || (primary.key !== 'sacrifice' && primary.key !== 'sacrificeMate')) {
        const to = m.uci.slice(2, 4);
        const piece = ROLE_OF[lower(boardOf(m.fenBefore)[sqIdx(m.uci.slice(0, 2))] ?? '')] ?? 'piece';
        const taken = reply?.pv[0]?.slice(2, 4) === to;
        text.push(say(taken ? PH.SAC.taken : PH.SAC.offered, 'sac', { piece, sq: to }));
      }
      if (!tags.includes('sacrifice')) tags.push('sacrifice');
    } else if (r.label === 'great') {
      const b = bucket(r.epBest);
      text.push(say(PH.ONLY[b === 'win' || b === 'better' ? 'ahead' : b === 'level' ? 'level' : 'behind'], 'only'));
      tags.push('only-move');
    }
    let explain: string | undefined;
    // a praised move is never followed by "X was stronger"; Explain still shows the top move
    if (!praised && !isBest && bTop && bTop.tier <= 4 && bTop.key !== primary?.key && (r.label === 'good' || bTop.tier < (primary?.tier ?? 9))) {
      text.push(say(PH.BETTER, 'better', { does: does(bTop, bestIdeas) }));
    } else if (!isBest) explain = explainOf();
    const head = primary && TACTIC_TAG[primary.key] && primary.tier <= 1 ? tagText(TACTIC_TAG[primary.key]) || cap(TACTIC_TAG[primary.key]) : praised && r.sac ? tagText('sacrifice') : r.label === 'great' ? tagText('only-move') : '';
    return done(text, { explain, headline: head, idea: primary?.key, tags, mood: personal ? 'happy' : 'neutral', line: afterLine });
  }

  // ---------- bad moves ----------
  const mood = personal ? 'concerned' : 'neutral';
  const replyMate = reply?.score.mate;
  const topMate = top?.score.mate;
  if (replyMate !== undefined && replyMate > 0) {
    const wasLost = topMate !== undefined && topMate < 0;
    const m1 = replyMate === 1 ? mateInOne(m.fenAfter, c960) : undefined;
    const text = m1 ? say(PH.MATE.allows1, 'allows1', { reply: m1.san }) : wasLost ? say(PH.MATE.faster, 'faster') : say(PH.MATE.allows, 'allowsMate');
    const shock = personal ? say(PH.REACT.blunder, 'react:blunder') : '';
    return done([shock, text], { explain: explainOf(true), headline: tagText('allowed-mate'), tags: ['allowed-mate'], idea: 'allowsMate', mood, line: afterLine });
  }
  if (topMate !== undefined && topMate > 0 && !(replyMate !== undefined && replyMate < 0)) {
    const m1 = topMate === 1 ? mateInOne(m.fenBefore, c960) : undefined;
    const text = m1 ? say(PH.MATE.missed1, 'missed1', { best: m1.san }) : say(PH.MATE.missed, 'missedMate');
    return done([react, text], { explain: explainOf(), headline: tagText('missed-mate'), tags: ['missed-mate'], idea: 'missedMate', mood, line: bestLine });
  }

  const rIdeas = reply?.pv.length ? sane(ideasOf(m.fenAfter, reply.pv[0], reply.pv.slice(1), { chess960: c960 }), 1 - r.epAfter) : [];
  const rTop = rIdeas.find((i) => i.tier === 1) ?? rIdeas.find((i) => i.key === 'mateThreat');
  const b0 = boardOf(m.fenBefore);
  const from = sqIdx(m.uci.slice(0, 2)), to = sqIdx(m.uci.slice(2, 4));

  type Part = { text: string; tag: string; line?: CoachLine; idea: string; usesBest?: boolean };
  const allowed = (): Part | undefined => {
    if (!rTop || !replySan) return undefined;
    if ((rTop.key === 'freePiece' || rTop.key === 'wins' || rTop.key === 'winsExchange') && rTop.target) {
      const t = rTop.target;
      const sq = sqIdx(t.sq);
      const slots = { piece: t.role === 'king' ? 'king' : t.role + ' on ' + t.sq, role: t.role, sq: t.sq };
      const castled = lower(b0[from]) === 'k' && Math.abs((to & 7) - (from & 7)) > 1;
      const free = rTop.key === 'freePiece';
      let lines: Lines;
      if (t.sq === m.uci.slice(2, 4) && !castled) lines = free ? PH.HANGS_MOVED : PH.UNDERDEFENDED;
      else {
        const letter = t.role === 'knight' ? 'n' : t.role[0];
        const wasThere = !!b0[sq] && lower(b0[sq]) === letter && colorOf(b0[sq]) === mover;
        lines = wasThere && seeSquare(b0, sq, opp) > 0 ? PH.IGNORED : free ? PH.HANGS : PH.UNDERDEFENDED;
      }
      // "Hung a piece" only for a real piece lost in a mistake or a blunder; a pawn, or an inaccuracy, is lost material
      const minor = t.role === 'pawn' || r.label === 'inaccuracy' || r.label === 'good' || r.label === 'excellent';
      return { text: say(lines, 'hang', slots), tag: minor ? 'lost-material' : 'hung-piece', line: afterLine, idea: 'hangs' };
    }
    const tag = 'allowed-' + (TACTIC_TAG[rTop.key] === 'free-piece' || TACTIC_TAG[rTop.key] === 'material' ? 'material' : TACTIC_TAG[rTop.key] ?? 'material');
    return { text: say(PH.ALLOWS, 'allows', { does: does(rTop, rIdeas, 'the') }), tag: tag === 'allowed-material' ? 'lost-material' : tag, line: afterLine, idea: 'allows:' + rTop.key };
  };
  const badTrade = (): Part | undefined => {
    const st = playLine(m.fenBefore, [m.uci], c960, 1)[0];
    if (!st?.captured || !reply?.pv.length) return undefined;
    if (seeMove(b0, from, to) > -2) return undefined;
    const mat = lineMaterial(playLine(m.fenBefore, [m.uci, ...reply.pv], c960, 10), mover, 10);
    if (mat.net > -2) return undefined;
    return { text: say(PH.BAD_TRADE, 'badTrade', { role: NAME[lower(b0[from])], got: NAME[st.captured.toLowerCase()] }), tag: 'bad-trade', line: afterLine, idea: 'badTrade' };
  };
  const loses = (): Part | undefined => {
    if (!replySteps.length) return undefined;
    const mat = lineMaterial(replySteps, mover, 8);
    if (mat.net > -1 || !mat.lost.length) return undefined;
    return { text: say(PH.LOSES, 'loses', { lost: lostText(mat.lost, mat.won) }), tag: 'lost-material', line: afterLine, idea: 'losesMaterial' };
  };
  const missed = (maxTier: number): Part | undefined => {
    if (!bTop || bTop.tier > maxTier || !bestSan) return undefined;
    const same = played.some((i) => i.key === bTop.key && i.tier <= 2);
    const g = TACTIC_TAG[bTop.key];
    // a free pawn is material, not a free piece
    // a threat the best move made that would have kept a won game won is a missed win, not a "missed threat"
    const threw = bucket(r.epBest) === 'win' && bucket(r.epAfter) !== 'win';
    const tag = bTop.tier <= 1 ? (g === 'free-piece' && bTop.target?.role !== 'pawn' ? 'missed-free-piece' : g === 'material' || !g ? 'missed-material' : 'missed-' + g) : bTop.tier === 2 ? (threw ? 'missed-win' : 'missed-threat') : 'missed-' + bTop.key;
    return { text: [say(same ? PH.SAME : PH.MISSED, same ? 'same' : 'missed', { does: does(bTop, bestIdeas) }), ...extras(bTop)].join(' '), tag, line: bestLine, idea: 'missed:' + bTop.key, usesBest: true };
  };
  const flaw = (): Part | undefined => {
    if (r.label === 'blunder') return undefined;
    const f = flawsOf(m.fenBefore, m.uci, c960)[0];
    if (!f) return undefined;
    const d = fill(voice.pick(PH.FLAW[f.key], 'flaw:' + f.key, at + ':' + part++), { ...base, ...f.slots });
    return { text: say(PH.FLAWED, 'flawed', { does: d }), tag: 'king-safety', idea: f.key };
  };
  const bestWins = (): Part | undefined => {
    if (!bestSteps.length) return undefined;
    const mat = lineMaterial(bestSteps, mover, 10);
    if (mat.net < 1 || !mat.won.length) return undefined;
    return { text: say(PH.BEST_WINS, 'bestWins', { won: lostText(mat.won, mat.lost) }), tag: 'missed-material', line: bestLine, idea: 'bestWins', usesBest: true };
  };
  const swing = (): Part | undefined => {
    const k = swingKey(bucket(r.epBest), bucket(r.epAfter));
    return k ? { text: say(PH.SWING[k], 'swing:' + k), tag: 'swing', idea: 'swing:' + k } : undefined;
  };
  const plain = (): Part => ({ text: say(PH.PLAIN[r.label], 'plain:' + r.label), tag: '', idea: 'plain' });

  const order: (() => Part | undefined)[] = r.label === 'miss'
    ? [() => missed(2), bestWins, allowed, badTrade, loses, () => missed(3), flaw, () => missed(5), swing]
    : [allowed, badTrade, loses, () => missed(3), flaw, () => missed(5), bestWins, swing];
  let main: Part | undefined;
  for (const f of order) { main = f(); if (main) break; }
  main ??= plain();
  const text: string[] = [];
  if (personal || r.label !== 'inaccuracy') text.push(react);
  // opponent errors: their better idea first, then your chance
  let saidBest = !!main.usesBest;
  if (!personal && !main.usesBest) {
    const m2 = missed(3);
    if (m2) { text.push(m2.text); saidBest = true; }
  }
  text.push(main.text);
  // a blunder explained by a small loss (a pawn or so) undersells it: also say how far the game turns
  if (r.label === 'blunder' && main.idea !== 'plain' && !main.idea.startsWith('swing')) {
    const mat = replySteps.length ? lineMaterial(replySteps, mover, 12) : undefined;
    if (!mat || mat.net >= -2) { const s = swing(); if (s) text.push(s.text); }
  }
  if (!personal && main.usesBest && rTop && replySan) text.push(say(PH.CHANCE, 'chance', { does: does(rTop, rIdeas, 'the') }));
  // a pawn or two lost while the game turns (a win let go, an edge gone): the turn is the headline, not "Lost material"
  let headTag = main.tag;
  if (main.tag === 'lost-material' && (r.label === 'mistake' || r.label === 'blunder' || r.label === 'miss')) {
    // what goes at once (the reply and the answer to it), not trades further down the line
    const mat = replySteps.length ? lineMaterial(replySteps, mover, 2) : undefined;
    const k = swingKey(bucket(r.epBest), bucket(r.epAfter));
    if (k && k !== 'worse' && (!mat || mat.lost.every((x) => x === 'p'))) headTag = 'swing';
  }
  const threat = !!main.idea && (main.idea.startsWith('allows') || ['hangs', 'losesMaterial', 'badTrade'].includes(main.idea));
  const explain = saidBest ? undefined : explainOf(threat);
  return done(text, { explain, headline: tagText(headTag) || LABEL_HEAD[r.label] || '', tags: main.tag ? [main.tag] : [], idea: main.idea, mood, line: main.line ?? bestLine });
}

/** What to say after a try in Retry. */
export function retryText(o: { fenBefore: string; uci: string; san: string; cont?: string[]; found: boolean; chess960?: boolean; voice?: Voice; at?: string }): string {
  const voice = o.voice ?? new Voice(0);
  const at = 'retry:' + (o.at ?? o.uci);
  const c960 = !!o.chess960;
  if (o.found) {
    const i = ideasOf(o.fenBefore, o.uci, o.cont ?? [], { chess960: c960 }).find((x) => x.tier <= 4);
    if (!i) return voice.pick(PH.RETRY.found, 'retryFound', at);
    const d = fill(voice.pick(PH.DOES[i.key], 'does:' + i.key, at + ':d'), { mine: 'your', ...i.slots });
    return fill(voice.pick(PH.RETRY.foundIdea, 'retryFoundIdea', at), { move: o.san, does: d });
  }
  const step = playLine(o.fenBefore, [o.uci, ...(o.cont ?? []).slice(0, 1)], c960, 2);
  if (step.length === 2) {
    const r = ideasOf(step[0].fen, step[1].uci, (o.cont ?? []).slice(1), { chess960: c960 }).find((x) => x.tier <= 1);
    if (r) {
      const d = fill(voice.pick(PH.DOES[r.key], 'does:' + r.key, at + ':d'), { mine: 'the', ...r.slots });
      return fill(voice.pick(PH.RETRY.againIdea, 'retryAgainIdea', at), { move: o.san, reply: step[1].san, does: d });
    }
  }
  return voice.pick(PH.RETRY.again, 'retryAgain', at);
}

