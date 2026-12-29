<script lang="ts">
  import PlayerRow from '../PlayerRow.svelte';
  import Info from '../Info.svelte';
  import { untrack } from 'svelte';
  import { Position, sanOf } from '@rooq/rules';
  import PuzzleBoard from '../puzzles/PuzzleBoard.svelte';
  import { Solver } from '../puzzles/solver.svelte';
  import { codeOf } from '../puzzles/util';
  import LearnBoard from './LearnBoard.svelte';
  import { playLine } from './words';
  import { TbGame } from './tbplay.svelte';
  import { learn, PASS, starsOf } from './progress.svelte';
  import { loop } from '../loop/loop.svelte';
  import { analyseStep, playOut } from './actions';
  import { icons } from '../icons';
  import { playSound } from '../sound';
  import type { Lesson, Step, FindStep } from './types';

  /**
   * One lesson (or a practice session, or a checkpoint): the board on the left, the step on the right. No player bars:
   * a lesson is not a game. where: "Unit 1 · Lesson 3". review: the steps come from many lessons (sourceOf names
   * each one's lesson) and the answers move the practice cards.
   */
  let { lesson, where = '', review = false, onback, onnext, nextTitle, nextAbout, onmore, moreDue = 0, sourceOf, resume, backLabel = 'Back to Learn' }: {
    lesson: Lesson; where?: string; review?: boolean; onback: () => void; backLabel?: string; onnext?: () => void; nextTitle?: string; nextAbout?: string;
    onmore?: () => void; moreDue?: number; sourceOf?: Record<string, string>;
    resume?: { k: number; results: Record<string, boolean> };
  } = $props();

  // where you are in the lesson survives a trip to the analysis board and back
  let k = $state(untrack(() => resume?.k ?? 0));
  let results = $state<Record<string, boolean>>(untrack(() => ({ ...(resume?.results ?? {}) })));
  let finished = $state(false);
  /** a checkpoint starts with what it asks */
  let intro = $state(untrack(() => !!lesson.check && !resume));
  /** after a failed checkpoint: only the missed ones */
  let only = $state<string[] | null>(null);
  /** the steps done again after a failed checkpoint: they no longer count as first time */
  let retried = $state<string[]>([]);
  /** how each step went: right first time, right after a miss, with a hint, or the answer shown */
  let how = $state<Record<string, Mark>>({});
  let saved = false;
  const steps = $derived(only ? lesson.steps.filter((s) => only!.includes(s.id)) : lesson.steps);
  const step = $derived<Step | undefined>(intro || finished ? undefined : steps[k]);
  const total = $derived(steps.length);
  const graded = (s: Step) => s.t !== 'idea';
  const gradedSteps = $derived(lesson.steps.filter(graded));
  const right = $derived(gradedSteps.filter((s) => results[s.id]).length);

  // ---------- find ----------
  const s = new Solver();
  s.replyMs = 420;
  function mark(id: string, ok: boolean) { if (!(id in results)) results[id] = ok; }

  // ---------- squares ----------
  let found = $state<string[]>([]);
  let wrongSq = $state<string | null>(null);
  let lastWrong = $state<string | null>(null);
  let sqHint = $state<string | null>(null);
  let sqShown = $state(false);
  let wrong = $state(false);
  let hinted = $state(false);
  let chooseShown = $state(false);
  // ---------- choose ----------
  let picked = $state<number[]>([]);
  let hover = $state<number | null>(null);
  // ---------- play ----------
  let game = $state<TbGame | null>(null);
  let viewPly = $state<number | null>(null);

  const sideOf = (fen: string) => (fen.split(' ')[1] === 'w' ? 'white' : 'black');
  /** the position a step asks about (a puzzle starts after the other side's move) and the side it is seen from */
  function posOf(x: Step): string {
    if (x.t !== 'find' || !x.start) return x.fen;
    try { const p = Position.fromFen(x.fen); const c = codeOf(p, x.moves[0]); if (c !== undefined) { p.make(c); p.commit(); } return p.fen(); } catch { return x.fen; }
  }
  const sideFor = (x: Step): 'white' | 'black' => (x.t === 'find' || x.t === 'play' ? sideOf(posOf(x)) : x.flip ? 'black' : 'white');

  function load(st: Step | undefined) {
    game?.stop();
    game = null;
    s.stop();
    found = []; wrongSq = null; lastWrong = null; sqHint = null; sqShown = false; picked = []; hover = null; wrong = false; hinted = false; chooseShown = false; viewPly = null;
    if (!st) return;
    if (st.t === 'find') {
      s.load({ id: st.id, fen: st.fen, moves: st.moves, start: st.start, rating: 0, rd: 0, themes: [], plays: 0 });
      s.alts = st.alts ?? [];
      s.onfirst = (ok) => mark(st.id, ok);
    } else if (st.t === 'play') {
      game = new TbGame(st);
    }
  }
  $effect(() => { const st = step; untrack(() => load(st)); });
  $effect(() => () => { game?.stop(); s.stop(); });

  // ---------- state of the step ----------
  const done = $derived.by(() => {
    const st = step;
    if (!st) return true;
    switch (st.t) {
      case 'idea': return true;
      case 'find': return s.phase === 'solved' || s.phase === 'shown';
      case 'squares': return sqShown || st.squares.every((q) => found.includes(q));
      case 'choose': return chooseShown || picked.some((i) => st.options[i].ok);
      case 'play': return !!game && game.phase === 'passed';
    }
  });
  $effect(() => {
    const st = step;
    if (!st || !done) return;
    untrack(() => {
      if (st.t === 'squares') mark(st.id, !sqShown && !wrong && !hinted);
      if (st.t === 'choose') mark(st.id, picked.length === 1 && !chooseShown);
      if (st.t === 'play' && game) mark(st.id, game.misses === 0 && !game.hintUsed);
      if (st.t !== 'idea' && !(st.id in how)) how[st.id] = outcome(st);
      // the last step done: the lesson counts now, whether or not Continue is pressed (a mate in the endgame school,
      // then a click in the sidebar, still counts)
      if (k + 1 >= total) save();
    });
  });

  function clickSquare(sq: string) {
    const st = step;
    if (!st || st.t !== 'squares' || done) return;
    if (st.squares.includes(sq)) {
      if (!found.includes(sq)) { found = [...found, sq]; playSound(found.length === st.squares.length ? 'solved' : 'move'); }
      if (sqHint === sq) sqHint = null;
      lastWrong = null;
    } else {
      wrong = true;
      wrongSq = sq;
      lastWrong = sq;
      playSound('bad');
      setTimeout(() => { if (wrongSq === sq) wrongSq = null; }, 700);
    }
  }
  function choose(i: number) {
    const st = step;
    if (!st || st.t !== 'choose' || done || picked.includes(i)) return;
    picked = [...picked, i];
    playSound(st.options[i].ok ? 'solved' : 'bad');
  }

  /** how a finished step went */
  function outcome(st: Step): Mark {
    switch (st.t) {
      case 'find': return s.phase === 'shown' ? 'shown' : s.hintUsed ? 'help' : s.misses ? 'retry' : 'ok';
      case 'squares': return sqShown ? 'shown' : hinted ? 'help' : wrong ? 'retry' : 'ok';
      case 'choose': return chooseShown ? 'shown' : picked.length > 1 ? 'retry' : 'ok';
      case 'play': return game?.hintUsed ? 'help' : game?.misses ? 'retry' : 'ok';
      default: return 'ok';
    }
  }
  function next() {
    // a step done: practice answers are cards, the rest lesson steps (XP and the streak)
    if (step) loop.act(review ? 'card' : 'step');
    if (k + 1 < total) { k += 1; return; }
    finish();
  }
  function finish() {
    finished = true;
    playSound('lesson');
    save();
  }
  /** record the lesson (or the practice round) once */
  function save() {
    if (saved) return;
    saved = true;
    if (review) learn.reviewed(results);
    else { const rec = { ...results }; for (const id of retried) rec[id] = false; learn.finish(lesson, rec); }
  }
  function again() {
    k = 0; results = {}; how = {}; retried = []; finished = false; saved = false; only = null; intro = !!lesson.check;
    load(steps[0]);
  }
  function retryMissed() {
    const miss = gradedSteps.filter((x) => !results[x.id]).map((x) => x.id);
    for (const id of miss) { delete results[id]; delete how[id]; }
    retried = [...retried, ...miss];
    only = miss; k = 0; finished = false; saved = false;
  }
  // the tests read the step being shown from here
  (globalThis as { __rqLesson?: unknown }).__rqLesson = { get step() { return step; }, get done() { return done; }, get k() { return k; }, get game() { return game; } };
  export function snapshot() { return { k, results: { ...results } }; }

  // ---------- what the panel says ----------
  const sanOfUci = (fen: string, uci: string) => { try { const p = Position.fromFen(fen); const c = codeOf(p, uci); return c === undefined ? uci : sanOf(p, c); } catch { return uci; } };
  function lastFen(st: FindStep): string {
    let f = st.fen;
    for (let i = 0; i < st.moves.length - 1; i++) { const p = Position.fromFen(f); const c = codeOf(p, st.moves[i]); if (c === undefined) break; p.make(c); p.commit(); f = p.fen(); }
    return f;
  }
  const findInfo = $derived.by(() => {
    const st = step;
    if (!st || st.t !== 'find') return null;
    const lf = lastFen(st);
    return { want: sanOfUci(lf, st.moves[st.moves.length - 1]), also: (st.alts ?? []).map((u) => sanOfUci(lf, u)) };
  });
  const colorName = (c: string) => (c === 'white' ? 'White' : 'Black');
  const ROLE: Record<string, string> = { K: 'King', Q: 'Queen', R: 'Rook', B: 'Bishop', N: 'Knight' };
  /** a move in words, under its notation: "Rook takes on c8" */
  function inWords(san: string): string {
    if (san.startsWith('O-O-O')) return 'Castles queenside';
    if (san.startsWith('O-O')) return 'Castles kingside';
    const m = san.match(/^([KQRBN])?([a-h]?[1-8]?)(x?)([a-h][1-8])(=([QRBN]))?([+#]?)$/);
    if (!m) return '';
    const who = m[1] ? ROLE[m[1]] : 'Pawn';
    return who + (m[3] ? ' takes on ' : ' to ') + m[4] + (m[6] ? ', becomes a ' + ROLE[m[6]].toLowerCase() : '') + (m[7] === '#' ? ', mate' : m[7] === '+' ? ', check' : '');
  }
  type Mark = 'ok' | 'retry' | 'help' | 'bad' | 'shown';
  const RIGHT: Record<string, string> = { ok: 'Right', retry: 'Right, on another try', help: 'Right, with help', shown: 'The answer' };
  /** says who moves, unless the prompt already does (or simply names the move to play) */
  const moverLine = (prompt: string, c: string) => (/^(As (White|Black)|(White|Black) to move|Play )/.test(prompt) ? undefined : colorName(c) + ' to move.');
  const PIECE: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };
  /** "b1=N lets Bxh5 take your knight", or "Qd2 allows Qxd1" */
  function refuted(mine: string, reply: string): string {
    const to = (x: string) => x.replace(/[+#]$/, '').replace(/=[QRBN]$/, '').slice(-2);
    const promo = mine.match(/=([QRBN])/);
    const piece = promo ? PIECE[promo[1]] : /^[KQRBN]/.test(mine) ? PIECE[mine[0]] : 'pawn';
    if (reply.includes('x') && to(reply) === to(mine)) return mine + ' lets ' + reply + ' take your ' + piece + '.';
    return mine + ' allows ' + reply + '.';
  }

  const head = $derived.by((): { t: string; d?: string; mark?: Mark } => {
    const st = step;
    if (!st) return { t: '' };
    if (st.t === 'idea') return { t: '' };
    if (st.t === 'find') {
      const ph = s.phase;
      const helped = s.misses > 0 || s.hintUsed;
      const played = s.sans.at(-1) ?? '';
      if (ph === 'solved') {
        const m: Mark = s.hintUsed ? 'help' : s.misses ? 'retry' : 'ok';
        if (st.line && findInfo && played !== findInfo.want) return { t: 'Also good', d: played + ' is fine too, but here we play ' + findInfo.want + '.', mark: m };
        return { t: RIGHT[m], mark: m };
      }
      if (ph === 'shown') return { t: 'The answer', d: 'It was ' + (findInfo?.want ?? '') + '.', mark: 'shown' };
      if (ph === 'wrong') {
        const bi = s.kinds.lastIndexOf('bad');
        const mine = bi >= 0 ? s.sans[bi] : played;
        if (st.line) return { t: 'Not right', d: mine + ' is not this line.', mark: 'bad' };
        return { t: 'Not right', d: s.refutationSan ? refuted(mine, s.refutationSan) : mine + ' is not the move.', mark: 'bad' };
      }
      const yours = s.kinds.filter((x) => x === 'you').length;
      if (yours > 0) return { t: 'Right', d: 'Now ' + colorName(s.color) + "'s next move.", mark: 'ok' };
      return { t: st.prompt, d: s.hint === 1 ? 'The gold ring marks the piece to move.' : moverLine(st.prompt, s.color) };
    }
    if (st.t === 'squares') {
      if (done) { const m = outcome(st); return { t: RIGHT[m], mark: m }; }
      if (lastWrong) return { t: 'Not right', d: 'That is ' + lastWrong + '.' + (st.squares.length > 1 ? ' ' + found.length + ' of ' + st.squares.length + ' found.' : ''), mark: 'bad' };
      return { t: st.prompt, d: ((st.squares.length > 1 ? found.length + ' of ' + st.squares.length + ' found.' : '') + (sqHint ? ' The gold ring marks a square still to find.' : '')).trim() || undefined };
    }
    if (st.t === 'choose') {
      if (done) { const m = outcome(st); return { t: RIGHT[m], mark: m }; }
      if (picked.length) return { t: 'Not right', d: st.options[picked.at(-1)!].why, mark: 'bad' };
      return { t: st.prompt };
    }
    if (st.t === 'play' && game) {
      const ph = game.phase;
      if (ph === 'passed') return { t: game.note, d: st.best ? (game.moves <= st.best ? 'As fast as best play.' : 'Best play takes ' + st.best + '.') : undefined, mark: game.hintUsed ? 'help' : game.misses ? 'retry' : 'ok' };
      if (ph === 'failed') return { t: st.goal === 'draw' ? 'That loses' : 'That throws the win away', d: game.note, mark: 'bad' };
      if (ph === 'error') return { t: 'No answer', d: game.note, mark: 'bad' };
      if (game.hint === 1 && ph === 'yours') return { t: st.prompt, d: 'The gold ring marks the piece to move.' };
      if (game.hint === 2 && ph === 'yours') return { t: st.prompt, d: 'The arrow shows the best move.' };
      return { t: st.prompt, d: playLine(st.goal, game.me) };
    }
    return { t: '' };
  });

  // ---------- board ----------
  const orient = $derived.by((): 'white' | 'black' => {
    const st = step;
    if (!st) return 'white';
    if (st.t === 'find') return s.color;
    if (st.t === 'play') return sideOf(st.fen);
    return st.flip ? 'black' : 'white';
  });
  const marks = $derived.by(() => {
    const st = step;
    const m = new Map<string, string>();
    if (st?.t === 'squares') {
      const pos = Position.fromFen(st.fen);
      for (const q of found) m.set(q, pos.pieceAt(q) ? 'cap' : 'ok');
      if (sqShown) for (const q of st.squares) if (!found.includes(q)) m.set(q, 'miss');
      if (wrongSq) m.set(wrongSq, 'bad');
    }
    return m;
  });
  /** the rule of the square, drawn once a "does the king catch the pawn?" question is answered (claims "square:a4") */
  function squareZone(st: Step): string[] {
    const sq = (st.claims ?? []).find((c) => c.startsWith('square:'))?.slice(7);
    if (!sq || !('fen' in st)) return [];
    const pos = Position.fromFen(st.fen);
    const pc = pos.pieceAt(sq);
    if (!pc || pc.role !== 'pawn') return [];
    const up = pc.color === 'white' ? 1 : -1;
    let f = sq.charCodeAt(0) - 97, r = +sq[1] - 1;
    if (r === (pc.color === 'white' ? 1 : 6)) r += up;
    if (pos.toMove === pc.color) r += up;
    const last = pc.color === 'white' ? 7 : 0;
    const d = Math.abs(last - r);
    const f0 = f + d <= 7 ? f : f - d;
    const out: string[] = [];
    for (let x = f0; x <= f0 + d; x++) for (let y = Math.min(r, last); y <= Math.max(r, last); y++) out.push(String.fromCharCode(97 + x) + (y + 1));
    return out;
  }
  const shapes = $derived.by((): string[] => {
    const st = step;
    if (!st) return [];
    // a line of moves (the Lucena's Rd1+ then Rd4): the later arrows in gold, so they never read as one bent move
    if (st.t === 'idea') return st.seq ? (st.shapes ?? []).map((x, i) => (i > 0 && !x.includes('@') ? x + '@gold' : x)) : st.shapes ?? [];
    if (st.t === 'squares') return [...(st.shapes ?? []), ...(sqHint ? [sqHint + '@gold'] : [])];
    if (st.t === 'choose') {
      const okI = done ? st.options.findIndex((o) => o.ok) : -1;
      // a wrong pick shows its move and the answer that punishes it, in red
      const bad = !done && picked.length ? st.options[picked.at(-1)!] : null;
      if (bad?.uci && hover === null) return [...(st.shapes ?? []), bad.uci, ...(bad.reply ? [bad.reply + '@red'] : [])];
      const show = okI >= 0 ? okI : hover;
      return [...(st.shapes ?? []), ...(show !== null && show >= 0 && st.options[show].uci ? [st.options[show].uci! + (okI >= 0 ? '@green' : '')] : [])];
    }
    if (st.t === 'play' && game && game.best && game.phase === 'yours' && game.hint && viewPly === null) return [(game.hint === 1 ? game.best.uci.slice(0, 2) : game.best.uci.slice(0, 4)) + '@gold'];
    return [];
  });
  function sqHintNext() {
    const st = step;
    if (!st || st.t !== 'squares') return;
    hinted = true;
    sqHint = st.squares.find((q) => !found.includes(q)) ?? null;
  }
  function sqShow() { sqShown = true; sqHint = null; }

  // the position to analyse or play on from here
  const hereFen = $derived(step?.t === 'find' ? s.fen || step.fen : step?.t === 'play' && game ? game.fen : step?.fen ?? '');
  const live = (f: string) => { try { const p = Position.fromFen(f); return !p.isCheckmate() && !p.isStalemate() && p.legalCodes().length > 0; } catch { return false; } };
  /** where "Play this out" starts: here, or the puzzle's start when the line has ended in mate */
  const playFen = $derived(live(hereFen) ? hereFen : step?.t === 'find' ? posOf(step) : '');
  const canPlayOut = $derived(!!playFen && live(playFen));
  /** Analyse and Play this out only where there is a real position: a puzzle, an opening, a full board */
  const realPosition = $derived(!!step && step.t === 'find' && (!!step.src || !!step.line || step.fen.split(' ')[0].replace(/[^a-zA-Z]/g, '').length >= 10));

  function onKey(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if ((e.key === 'Enter' || e.key === 'ArrowRight') && done && !finished && !intro) { e.preventDefault(); next(); }
  }
  const firstRight0 = $derived(gradedSteps.filter((x) => results[x.id] && !retried.includes(x.id)).length);
  /** first-time answers only: a retry is practice, it never turns a miss into a pass */
  const score = $derived(gradedSteps.length ? firstRight0 / gradedSteps.length : 1);
  const need = $derived(Math.ceil(gradedSteps.length * PASS));
  const passed = $derived(score >= PASS);
  /** the latest idea screen before this step: it stays readable during the exercises, with its own board */
  const keyIdea = $derived.by(() => {
    if (review || !step || step.t === 'idea') return null;
    const at = lesson.steps.findIndex((x) => x.id === step!.id);
    for (let i = at - 1; i >= 0; i--) { const x = lesson.steps[i]; if (x.t === 'idea') return x; }
    return null;
  });
  /** the lesson map: every step of the lesson, named once ("The idea, 2", "Find the fork, 3") */
  const mapRows = $derived.by(() => {
    const all = lesson.steps;
    const ideas = all.filter((x) => x.t === 'idea').length;
    const count: Record<string, number> = {};
    const total: Record<string, number> = {};
    const baseOf = (p: string) => p.replace(/^(White|Black) to move\. |^As (White|Black): /, '').replace(/\.$/, '').replace(/^./, (c) => c.toUpperCase());
    for (const x of all) if (x.t !== 'idea') total[baseOf(x.prompt)] = (total[baseOf(x.prompt)] ?? 0) + 1;
    let ii = 0;
    return all.map((x) => {
      if (x.t === 'idea') { ii += 1; return { x, label: ideas > 1 ? 'The idea (' + ii + ')' : 'The idea' }; }
      // the side to move is on the board; the map keeps the task ("Which move is safe? (2)"), counted by the words shown
      const base = baseOf(x.prompt);
      count[base] = (count[base] ?? 0) + 1;
      return { x, label: total[base] > 1 ? base + ' (' + count[base] + ')' : base };
    });
  });
  const curId = $derived(intro || finished ? '' : step?.id ?? '');
  const seenIdea = (id: string) => { const i = lesson.steps.findIndex((x) => x.id === id), c = lesson.steps.findIndex((x) => x.id === curId); return finished || (c >= 0 && i < c); };
  /** a map row's state: where you are, what you got */
  const rowState = (x: Step): string => {
    if (x.id === curId && !(x.id in how)) return 'cur';
    if (x.t === 'idea') return seenIdea(x.id) ? 'seen' : 'todo';
    const m = how[x.id];
    return m ?? (results[x.id] === false ? 'shown' : 'todo');
  };
  const firstRight = $derived(gradedSteps.filter((x) => results[x.id] && !retried.includes(x.id)).length);
  const retryRight = $derived(retried.filter((id) => results[id]).length);
  const pctRing = $derived(Math.round(score * 100));
  const stars = $derived(review || lesson.check ? 0 : starsOf(score));
  const title = $derived(review ? 'Practice done' : lesson.check ? (passed ? 'Test passed' : 'Test not passed') : passed ? 'Lesson mastered' : 'Lesson done');
  /** the one line under the title: what the score means */
  const scoreLine = $derived(review ? (moreDue ? moreDue + ' more ' + (moreDue === 1 ? 'is' : 'are') + ' due.' : 'Nothing else is due today.')
    : retried.length ? firstRight + ' right first time, ' + retryRight + ' more on the retry.' + (lesson.check && !passed ? ' A pass needs ' + need + ' first time.' : '')
    : lesson.check ? (passed ? 'The next unit is open.' : 'You need ' + need + ' right first time. Retry the missed ones, or start over.')
    : passed ? 'Every exercise comes back in Practice.' : need + ' right first time masters it.');
  const moves = $derived(game ? game.sans.reduce<{ n: number; w?: string; b?: string; wi?: number; bi?: number }[]>((rows, san, i) => {
    const blackFirst = sideOf(game!.step.fen) === 'black';
    const ply = i + (blackFirst ? 1 : 0);
    const r = Math.floor(ply / 2);
    rows[r] ??= { n: r + 1 };
    if (ply % 2 === 0) { rows[r].w = san; rows[r].wi = i; } else { rows[r].b = san; rows[r].bi = i; }
    return rows;
  }, []) : []);
  const boardFen = $derived(game && viewPly !== null ? game.fens[viewPly] ?? game.fen : game?.fen ?? '');
</script>

<svelte:window onkeydown={onKey} />

{#snippet map()}
  <section class="map" aria-label={review ? 'This practice' : 'This lesson'} data-testid="lesson-map">
    <ol>
      {#each mapRows as r, i (r.x.id)}
        {@const st = rowState(r.x)}
        <li class={st} data-state={st}>
          <span class="mi" title={st === 'ok' ? 'Right first time' : st === 'retry' || st === 'help' || st === 'shown' ? 'Right with help' : st === 'bad' ? 'Missed' : undefined}>{#if st === 'ok'}{@html icons.check}{:else if st === 'retry' || st === 'help' || st === 'shown'}{@html icons.hint}{:else if st === 'bad'}{@html icons.cross}{:else}<span class="tabular">{i + 1}</span>{/if}</span>
          <span class="ml2">{r.label}</span>
        </li>
      {/each}
    </ol>
  </section>
{/snippet}

<div class="gs stage lsn" class:bars={!!where} data-testid="lesson" data-lesson={lesson.id} data-step={step?.id ?? ''} data-kind={intro ? 'intro' : finished ? 'summary' : step?.t ?? ''} data-done={done && !intro ? '1' : '0'}>
  <!-- in Today the lesson step has player bars like the cards and puzzles before it, so the board keeps its size and place -->
  <div class="gs-col">
    {#if where}<PlayerRow name={lesson.title} side color={orient === 'white' ? 'black' : 'white'} testid="lesson-top-row" />{/if}
    <div class="gs-board">
      {#if intro}
        {@const first = lesson.steps.find((x) => x.t !== 'idea') ?? lesson.steps[0]}
        <div class="dim" data-testid="lesson-intro"><LearnBoard fen={posOf(first)} orientation={sideFor(first)} readOnly testid="lesson-intro-board" /></div>
      {:else if finished}
        <div class="card sum" data-testid="lesson-summary">
          <div class="ring" style="--p: {pctRing}" class:fail={lesson.check && !passed}><span class="tabular">{firstRight0}<small>/{gradedSteps.length}</small></span></div>
          {#if stars}<span class="stars" aria-label="{stars} of 3 stars">{#each [1, 2, 3] as i (i)}<i class:on={i <= stars}>★</i>{/each}</span>{/if}
          <ol class="res">
            {#each gradedSteps as x, i (x.id)}
              {@const m = retried.includes(x.id) && results[x.id] ? 'retry' : !results[x.id] ? 'bad' : how[x.id] ?? 'ok'}
              <li class={m}>
                <button onclick={() => analyseStep(x, x.fen, lesson, snapshot(), review)} disabled={!(x.t === 'find' && (x.src || x.line))} data-testid="lesson-result">
                  <span class="tabular n">{i + 1}</span>
                  <span class="rt">{'prompt' in x ? x.prompt.replace(/\.$/, '') : ''}{retried.includes(x.id) ? ', retried' : ''}</span>
                  <i>{@html m === 'bad' ? icons.cross : m === 'ok' ? icons.check : icons.hint}</i>
                </button>
              </li>
            {/each}
          </ol>
        </div>
      {:else if step?.t === 'find'}
        <PuzzleBoard solver={s} quietLast={s.hint > 0} helped={s.misses > 0 || s.hintUsed} />
      {:else if step?.t === 'play' && game}
        <LearnBoard fen={boardFen} orientation={orient} lastMove={viewPly === null ? game.lastMove : game.ucis[viewPly]} movable={game.phase === 'yours' && viewPly === null} onmove={(u) => game!.move(u)} {shapes} />
      {:else if step}
        <LearnBoard fen={step.fen} orientation={orient} {shapes} zone={step.t === 'idea' ? step.zone ?? [] : step.t === 'choose' && done ? squareZone(step) : []} {marks} onsquare={step.t === 'squares' ? clickSquare : undefined} coords={step.coords === false ? false : undefined} />
      {/if}
    </div>
    {#if where}<PlayerRow name="You" kind="me" color={orient} testid="lesson-you-row" />{/if}
  </div>
  <aside class="gs-side panel" aria-label="Lesson">
    <div class="ph">
      <button class="icon-btn back" aria-label={backLabel} onclick={onback} data-testid="lesson-back">{@html icons.back}</button>
      <h2>{where || lesson.title}</h2>
      <Info label="How this works" testid="lesson-help">{#if review}<p>Exercises from lessons you have done come back here: a day later, then three days, a week, three weeks. A miss brings one back the next day. Lessons you did last come first.</p>
        {:else if lesson.check}<p>Get {Math.round(PASS * 100)}% right first time to pass. Passing opens the next unit. Missed ones can be retried.</p>
        {:else}<p>Right first time on {Math.round(PASS * 100)}% of the exercises masters a lesson. Hints and shown answers count as a miss. Every exercise comes back in Practice, spaced out over the coming weeks; a real position you miss goes into the Mistake Deck instead.</p>{/if}</Info>
    </div>
    {#if intro}
      <div class="st"><div class="stt"><b data-testid="lesson-head">{gradedSteps.length} steps. Get {need} right first time to pass.</b></div></div>
      <div class="body">{@render map()}</div>
      <div class="acts"><button class="btn primary" onclick={() => (intro = false)} data-testid="lesson-begin">{@html icons.play}Start</button></div>
    {:else if finished}
      <div class="st" data-testid="lesson-status">
        <span class="mk" class:ok={!lesson.check || passed} class:bad={lesson.check && !passed} aria-hidden="true">{@html lesson.check && !passed ? icons.cross : icons.check}</span>
        <div class="stt"><b data-testid="lesson-head">{title}</b><small class="tabular" data-testid="lesson-score-line">{scoreLine}</small></div>
      </div>
      <div class="body">
        {#if onnext && nextTitle && !(lesson.check && !passed)}
          <section class="nextup" data-testid="lesson-nextup"><h3>Next</h3><b>{nextTitle}</b>{#if nextAbout}<p>{nextAbout}</p>{/if}</section>
        {/if}
      </div>
      <div class="acts">
        {#if review && onmore && moreDue}<button class="btn primary" onclick={onmore} data-testid="lesson-more">{@html icons.next}Practise {Math.min(12, moreDue)} more</button>
        {:else if lesson.check && !passed && gradedSteps.some((x) => !results[x.id])}<button class="btn primary" onclick={retryMissed} data-testid="lesson-retry-missed">{@html icons.retry}Retry the {gradedSteps.filter((x) => !results[x.id]).length} missed</button>
        {:else if lesson.check && !passed}<button class="btn primary" onclick={again} data-testid="lesson-again-test">{@html icons.retry}Take the test again</button>
        {:else if onnext}<button class="btn primary" onclick={onnext} data-testid="lesson-next">{@html icons.next}Continue</button>{/if}
        <div class="group">
          {#if !review}<button onclick={again} data-testid="lesson-again">{@html icons.retry}Start over</button>{/if}
          <button onclick={onback} data-testid="lesson-done">{@html icons.learn}{backLabel}</button>
        </div>
      </div>
    {:else if step}
      {#if step.t === 'idea'}
        <div class="body">
          <section class="idea lead" data-testid="lesson-idea">{#each step.text as line (line)}<p>{line}</p>{/each}</section>
          {@render map()}
        </div>
      {:else}
        <div class="st" data-testid="lesson-status" aria-live="polite">
          {#if head.mark}<span class="mk {head.mark}" aria-hidden="true">{@html head.mark === 'bad' ? icons.cross : head.mark === 'ok' ? icons.check : icons.hint}</span>{/if}
          <div class="stt">
            {#if review && sourceOf?.[step.id]}<span class="src" data-testid="lesson-source">From “{sourceOf[step.id]}”</span>{/if}
            <b data-testid="lesson-head">{head.t}</b>
            {#if head.d}<small>{head.d}</small>{/if}
          </div>
        </div>
        <div class="body">
          {#if step.t === 'choose'}
            <div class="opts" role="group" aria-label="Answers" data-testid="lesson-options">
              {#each step.options as o, i (i)}
                {@const p = picked.includes(i)}
                {@const words = o.uci ? inWords(o.text) : ''}
                <button class="opt" class:ok={(p || chooseShown) && o.ok} class:tried={p && !o.ok && !done} disabled={done} onclick={() => choose(i)} onpointerenter={() => (hover = i)} onpointerleave={() => (hover = null)} onfocus={() => (hover = i)} onblur={() => (hover = null)} data-testid="lesson-option" data-ok={o.ok ? '1' : '0'}>
                  <span class="ot"><b>{o.text}</b>{#if words}<small>{words}</small>{/if}</span>{#if (p || chooseShown) && (o.ok || !done)}<i aria-hidden="true">{@html o.ok ? icons.check : icons.cross}</i>{/if}
                </button>
              {/each}
            </div>
            {#if done}
              {@const o = step.options.find((x) => x.ok)!}
              <section class="why" data-testid="lesson-why"><p>{o.why}</p></section>
            {/if}
          {:else if step.t === 'find'}
            {#if done && (step.why?.length || (findInfo?.also.length && !step.line))}
              <section class="why" data-testid="lesson-why">
                {#each step.why ?? [] as l (l)}<p>{l}</p>{/each}
                {#if findInfo?.also.length && !step.line}<p class="also">{findInfo.also.length <= 2 ? 'Also good: ' + findInfo.also.join(', ') + '.' : 'Other good moves count too.'}</p>{/if}
              </section>
            {/if}
          {:else if step.t === 'squares'}
            {#if done && step.why}<section class="why" data-testid="lesson-why">{#each step.why as l (l)}<p>{l}</p>{/each}</section>{/if}
          {:else if step.t === 'play' && game}
            <div class="pm tabular" data-testid="play-moves">{step.goal === 'draw' ? game.moves + ' of ' + step.limit + ' moves held' : game.moves + (game.moves === 1 ? ' move' : ' moves') + ' played · ' + step.limit + ' max'}</div>
            {#if moves.length}
              <div class="ml tabular" data-testid="play-movelist">
                {#each moves as r (r.n)}
                  <span class="n">{r.n}.</span>
                  <button class:on={viewPly === r.wi} disabled={r.wi === undefined} onclick={() => (viewPly = viewPly === r.wi || r.wi === game!.sans.length - 1 ? null : r.wi!)}>{r.w ?? '…'}</button>
                  <button class:on={viewPly === r.bi} disabled={r.bi === undefined} onclick={() => (viewPly = viewPly === r.bi || r.bi === game!.sans.length - 1 ? null : r.bi!)}>{r.b ?? ''}</button>
                {/each}
              </div>
              {#if viewPly !== null}<button class="btn" onclick={() => (viewPly = null)} data-testid="play-live">{@html icons.last}Back to the game</button>{/if}
            {/if}
            {#if game.phase === 'passed' && step.why}<section class="why" data-testid="lesson-why">{#each step.why as l (l)}<p>{l}</p>{/each}</section>{/if}
          {/if}
          {#if keyIdea}
            <section class="key" data-testid="lesson-key">
              <div><h3>The idea</h3>{#each keyIdea.text as line (line)}<p>{line}</p>{/each}</div>
            </section>
          {/if}
          {@render map()}
        </div>
      {/if}
      <div class="acts">
        {#if done}
          <button class="btn primary" onclick={next} data-testid="lesson-continue">{@html icons.next}Continue</button>
        {:else if step.t === 'find' && s.phase === 'wrong'}
          <button class="btn primary" onclick={() => s.retry()} data-testid="lesson-retry">{@html icons.retry}Try again</button>
        {:else if step.t === 'play' && game && game.phase === 'failed'}
          <button class="btn primary" onclick={() => game!.takeBack()} data-testid="lesson-takeback">{@html icons.undo}Take the move back</button>
        {:else if step.t === 'play' && game && game.phase === 'error'}
          <button class="btn primary" onclick={() => game!.retryLoad()} data-testid="lesson-retry">{@html icons.retry}Try again</button>
        {/if}
        {#if step.t === 'find' && !done && s.phase !== 'wrong'}
          <div class="group">
            {#if s.hint < 1}<button onclick={() => s.askHint()} disabled={s.phase !== 'yours'} data-testid="lesson-hint">{@html icons.hint}Hint</button>{/if}
            <button onclick={() => { mark(step.id, false); s.showSolution(); }} disabled={s.phase === 'setup'} data-testid="lesson-solution">{@html icons.eye}Show the answer</button>
          </div>
        {:else if step.t === 'squares' && !done}
          <div class="group">
            {#if step.squares.length > 1 && !sqHint}<button onclick={sqHintNext} data-testid="lesson-hint">{@html icons.hint}Hint</button>{/if}
            <button onclick={sqShow} data-testid="lesson-solution">{@html icons.eye}Show the answer</button>
          </div>
        {:else if step.t === 'choose' && !done}
          <div class="group"><button onclick={() => { mark(step.id, false); chooseShown = true; }} data-testid="lesson-solution">{@html icons.eye}Show the answer</button></div>
        {:else if step.t === 'play' && game && game.phase !== 'passed'}
          <div class="group">
            {#if game.hint < 2}<button onclick={() => game!.askHint()} disabled={game.phase !== 'yours'} data-testid="lesson-hint">{@html icons.hint}{game.hint === 1 ? 'Show the move' : 'Hint'}</button>{/if}
            <button onclick={() => game!.restart()} disabled={!game.moves} data-testid="lesson-restart">{@html icons.retry}Start over</button>
          </div>
        {:else if done && (realPosition || step.t === 'play')}
          <div class="group">
            <button onclick={() => analyseStep(step, hereFen, lesson, snapshot(), review)} data-testid="lesson-analyse">{@html icons.analysis}Analyse</button>
            {#if step.t !== 'play' && canPlayOut}<button onclick={() => playOut(playFen, lesson.id.startsWith('e-'))} data-testid="lesson-playout">{@html icons.play}Play this out</button>{/if}
          </div>
        {/if}
      </div>
    {/if}
  </aside>
</div>

<style>
  /* Learn stages: no player bars, so the board takes the height they would have had; the group sits centred */
  .lsn { --rows: 0px; --side: clamp(340px, 25vw, 460px); padding-left: 24px; --b: min(calc(100vh - var(--top) - 32px), calc(100vw - var(--sb) - var(--side) - 68px), 1040px); }
  @supports (width: round(down, 10px, 8px)) { .lsn { --b: round(down, min(calc(100vh - var(--top) - 32px), calc(100vw - var(--sb) - var(--side) - 68px), 1040px), 8px); } }
  /* in Today: the puzzle screen's sizes, player bars included */
  .lsn.bars { --rows: 114px; --side: clamp(360px, 26vw, 480px); padding-left: 52px; --b: min(calc(100vh - var(--top) - 40px - var(--rows)), calc(100vw - var(--sb) - var(--side) - 100px), 1040px); }
  @supports (width: round(down, 10px, 8px)) { .lsn { --side: round(down, clamp(340px, 25vw, 460px), 2px); } .lsn.bars { --side: round(down, clamp(360px, 26vw, 480px), 2px); --b: round(down, min(calc(100vh - var(--top) - 40px - var(--rows)), calc(100vw - var(--sb) - var(--side) - 100px), 1040px), 8px); } }
  /* the last move: one opaque tan, readable on light and dark squares, never the gold of a hint */
  /* a move solved with help: a green ring, not a grey disc */
  .lsn :global(.badge.helped) { background: #2a2622; box-shadow: 0 0 0 2px #8fb86a; }
  .lsn :global(.badge.helped svg) { stroke: #9cc77f; }
  .ph .back { margin-left: -8px; }
  .ph h2 { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 1; }
  .st { display: flex; gap: 14px; align-items: flex-start; padding: 20px 18px; border-bottom: 1px solid var(--hl); flex: none; }
  .mk { width: 30px; height: 30px; border-radius: 50%; flex: none; display: grid; place-items: center; background: var(--c3); color: var(--t1); margin-top: 1px; }
  .mk.ok { background: #6f9a52; color: #fff; }
  .mk.retry, .mk.help { background: var(--c3); color: var(--t1); }
  .mk.shown { background: var(--c3); color: var(--t1); }
  .mk.bad { background: var(--wine); color: #fff; }
  .mk :global(svg) { width: 18px; height: 18px; stroke-width: 2.4; display: block; }
  .stt { display: grid; gap: 6px; min-width: 0; flex: 1; }
  .stt b { font-size: 23px; line-height: 1.25; font-weight: 700; text-wrap: pretty; }
  .stt small { font-size: 16px; color: var(--t1); line-height: 1.45; text-wrap: pretty; }
  .src { font-size: 14px; font-weight: 650; }
  .body { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; }
  .idea { padding: 20px 18px; display: grid; gap: 14px; }
  .idea p { font-size: 17px; line-height: 1.5; font-weight: 500; text-wrap: pretty; }
  .idea.lead p { font-size: 21px; line-height: 1.45; font-weight: 600; }
  .why { border-bottom: 1px solid var(--hl); padding: 16px 18px; display: grid; gap: 8px; flex: none; }
  .why p { font-size: 16.5px; line-height: 1.5; text-wrap: pretty; }
  .why .also { font-weight: 600; }
  /* the lesson map: every step, named once, with how it went; it never leaves the panel */
  .map { padding: 12px 18px 16px; flex: none; }
  .map ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
  .map li { display: grid; grid-template-columns: 24px 1fr; gap: 10px; align-items: center; font-size: 14.5px; min-height: 28px; }
  .map li.cur { font-weight: 700; }
  .map .ml2 { min-width: 0; overflow-wrap: anywhere; }
  .map .mi { width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; font-size: 12px; font-weight: 700; background: var(--c2); }
  .map li.cur .mi { background: var(--t1); color: var(--c0); }
  .map li.ok .mi { background: #6f9a52; color: #fff; }
  .map li.seen .mi, .map li.retry .mi, .map li.help .mi, .map li.shown .mi { background: var(--c3); color: var(--t1); }
  .map li.bad .mi { background: var(--wine); color: #fff; }
  .map .mi :global(svg) { width: 13px; height: 13px; stroke-width: 2.6; display: block; }
  .key { padding: 16px 18px; border-bottom: 1px solid var(--hl); display: grid; gap: 4px; flex: none; }
  .key h3, .nextup h3 { font-size: 14px; font-weight: 700; margin-bottom: 4px; }
  .key p { font-size: 15px; line-height: 1.45; text-wrap: pretty; }
  .key :global(.mb) { border-radius: 6px; }
  .nextup { padding: 18px; display: grid; gap: 4px; }
  .nextup b { font-size: 19px; font-weight: 700; }
  .nextup p { font-size: 15.5px; line-height: 1.45; }
  /* answers: one group of filled rows, no frame of its own inside the panel */
  .opts { display: grid; gap: 8px; margin: 16px 18px; flex: none; }
  .opt { appearance: none; border: 0; border-radius: var(--rc); background: var(--c2); color: var(--t1); min-height: 56px; padding: 8px 16px; display: flex; align-items: center; justify-content: space-between; gap: 10px; font: inherit; cursor: pointer; text-align: left; }
  .opt:hover:not(:disabled) { background: var(--c3); }
  .opt:disabled { cursor: default; }
  .opt.ok { background: rgba(111, 154, 82, 0.28); }
  .opt.tried { background: var(--wineT); }
  .ot { display: grid; gap: 2px; }
  .ot b { font-size: 17px; font-weight: 650; }
  .ot small { font-size: 14px; }
  .opt i { display: grid; }
  .opt i :global(svg) { width: 18px; height: 18px; stroke-width: 2.4; }
  .opt:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  .pm { padding: 14px 18px; font-size: 15px; font-weight: 650; border-bottom: 1px solid var(--hl); flex: none; }
  .ml { display: grid; grid-template-columns: 40px 1fr 1fr; padding: 8px 10px; border-bottom: 1px solid var(--hl); flex: none; }
  .ml .n { font-size: 14px; font-weight: 600; align-self: center; padding-left: 8px; }
  .ml button { appearance: none; border: 0; background: transparent; color: var(--t1); font: inherit; font-size: 15px; font-weight: 600; text-align: left; padding: 6px 10px; border-radius: 6px; cursor: pointer; }
  .ml button:hover:not(:disabled) { background: var(--c3); }
  .ml button.on { background: var(--c3); }
  .ml button:disabled { cursor: default; }
  .body > .btn { margin: 10px 18px 0; }
  .acts { display: grid; gap: 8px; padding: 12px; border-top: 1px solid var(--hl); flex: none; }
  .acts .btn { width: 100%; }
  .dim { width: 100%; height: 100%; opacity: 0.45; pointer-events: none; }
  .card { width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: flex-start; gap: 16px; padding: 44px 40px 32px; text-align: center; background: var(--c1); overflow-y: auto; }
  .ring { --p: 0; width: 148px; height: 148px; border-radius: 50%; display: grid; place-items: center; background: conic-gradient(#6f9a52 calc(var(--p) * 1%), var(--c3) 0); flex: none; }
  .ring.fail { background: conic-gradient(var(--wine) calc(var(--p) * 1%), var(--c3) 0); }
  .ring span { width: 120px; height: 120px; border-radius: 50%; background: var(--c1); display: flex; align-items: center; justify-content: center; font-size: 40px; font-weight: 750; }
  .ring small { font-size: 20px; font-weight: 650; align-self: center; margin-top: 10px; }
  .stars { display: flex; gap: 8px; font-size: 30px; line-height: 1; }
  .stars i { font-style: normal; color: var(--c3); }
  .stars i.on { color: var(--acc); }
  .res { list-style: none; margin: 4px 0 0; padding: 0; width: min(560px, 100%); display: grid; text-align: left; }
  .res li { border-top: 1px solid var(--hl); }
  .res li:first-child { border-top: 0; }
  .res button { appearance: none; border: 0; background: transparent; color: var(--t1); font: inherit; width: 100%; display: grid; grid-template-columns: 24px 40px 1fr 22px; gap: 12px; align-items: center; padding: 8px 10px; border-radius: 8px; cursor: pointer; text-align: left; font-size: 15px; }
  .res button:hover:not(:disabled) { background: var(--c2); }
  .res button:disabled { cursor: default; }
  .res .rt { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .res i { display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; }
  .res li.ok i { background: #6f9a52; color: #fff; }
  .res li.retry i, .res li.help i { box-shadow: inset 0 0 0 2px #8fb86a; color: #9cc77f; }
  .res li.shown i { background: var(--c3); color: var(--t1); }
  .res li.bad i { background: var(--wine); color: #fff; }
  .res i :global(svg) { width: 14px; height: 14px; stroke-width: 2.6; display: block; }
</style>
