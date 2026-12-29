/** The Mistake Deck and the Daily Session's puzzles, as puzzle sources for the one solving screen. */
import { untrack } from 'svelte';
import type { Puzzle } from '../puzzles/data';
import { pick } from '../puzzles/data';
import { progress } from '../puzzles/progress.svelte';
import type { Source } from '../puzzles/sources';
import { THEMES, themeName } from '../puzzles/themes';
import { deck, ROUND, type DeckCard } from './deck.svelte';
import { asGood } from './judge';
import { loop } from './loop.svelte';

/** "today", "tomorrow", "on 24 Nov" */
export function whenText(t: number | undefined, now = Date.now()): string {
  if (!t) return 'later';
  const day = (x: number) => { const d = new Date(x); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const n = Math.round((day(t) - day(now)) / 86_400_000);
  if (n <= 0) return 'today';
  if (n === 1) return 'tomorrow';
  return 'on ' + new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** "You vs Ivy, move 3" -> "Ivy" */
export function opponentOf(from: string | undefined): string {
  const m = from?.match(/^You vs (.+?)(?:,|$)/);
  return m && m[1] !== 'Opponent' ? m[1] : 'Opponent';
}

export const cardPuzzle = (c: DeckCard): Puzzle & { alts: string[] } => ({
  id: c.id, fen: c.fen, moves: c.moves, start: c.start, rating: c.rating ?? 0, rd: 0, themes: c.themes.filter((t) => THEMES.has(t)), plays: 0, alts: c.ok,
});

interface More { /** the cards due soonest, before they are due (practice when nothing is due) */ early?: boolean; title?: string; key?: string; backLabel?: string; then?: Source['then']; doneText?: Source['doneText']; limit?: number; back?: Source['back'] }

/** the cards due now, fixed when the round starts (answering moves them), up to ROUND */
export function deckSource(o: More = {}): Source {
  // fixed when the round starts, and never a dependency of whoever makes the source
  const ids = untrack(() => (o.early ? deck.cards.slice().sort((a, b) => a.f.due - b.f.due) : deck.due()).slice(0, o.limit ?? ROUND).map((c) => c.id));
  const t0 = Date.now();
  let at = 0;
  /** answered in this round (read from the deck, so the progress row follows it) */
  const answered = () => ids.filter((id) => (deck.doc.cards[id]?.log.at(-1)?.at ?? 0) >= t0).length;
  return {
    key: o.key ?? 'deck',
    title: o.title ?? 'Mistake Deck',
    nextLabel: 'Next card',
    rated: false,
    timed: true,
    backLabel: o.backLabel,
    then: o.then,
    back: o.back,
    get doneText() {
      if (o.doneText) return o.doneText;
      if (!ids.length) return { t: 'Nothing due', d: deck.counts().all ? 'The next card is due ' + whenText(deck.counts().next) + '.' : 'Mistakes from your reviewed games, missed puzzles and missed lesson exercises come here.' };
      return { t: 'Deck done', d: deck.dueCount() ? 'More cards are due.' : 'No more cards are due today.' };
    },
    async next() {
      while (at < ids.length && !deck.has(ids[at])) at++;
      if (at >= ids.length) return null;
      return cardPuzzle(deck.doc.cards[ids[at++]]);
    },
    progress() { return ids.length ? { done: Math.min(answered(), ids.length), of: ids.length } : null; },
    opponent(p) { return opponentOf(deck.doc.cards[p.id]?.from); },
    facts(p) {
      const c = deck.doc.cards[p.id];
      if (!c) return '';
      const seen = c.log.length, missed = c.log.filter((x) => x.g === 1).length;
      const age = Math.max(0, Math.round((Date.now() - c.at) / 86_400_000));
      return ['Added ' + (age === 0 ? 'today' : age === 1 ? 'yesterday' : age + ' days ago'), seen ? 'answered ' + (seen === 1 ? 'once' : seen + ' times') + (missed ? ', missed ' + (missed === 1 ? 'once' : missed + ' times') : '') : 'first time'].join(' · ');
    },
    result(p, ok) { deck.grade(p.id, ok); loop.act('card'); },
    note(p) {
      const c = deck.doc.cards[p.id];
      if (!c) return '';
      return c.from + (c.played ? '. You played ' + c.played + (c.label ? ', a ' + c.label.toLowerCase() : '') + '.' : '.');
    },
    async judge(p, fen, uci) {
      const c = deck.doc.cards[p.id];
      if (c?.bad.includes(uci)) return false;
      const good = await asGood(fen, uci);
      if (c && good !== undefined) deck.learnMove(c.id, uci, good);
      return good;
    },
  };
}

/** n puzzles of one theme, 100 below your puzzle rating */
export function themeRound(theme: string, n: number, o: More = {}): Source {
  let done = 0;
  const t0 = Date.now();
  const target = () => progress.rating - 100;
  /** tried in this round (read from the puzzle log, so the progress row follows it) */
  const tried = () => progress.doc.log.filter((a) => a.mode === 'today' && a.at >= t0).length;
  return {
    key: o.key ?? 'today',
    title: o.title ?? themeName(theme),
    rated: false,
    timed: true,
    theme,
    backLabel: o.backLabel,
    then: o.then,
    back: o.back,
    doneText: o.doneText ?? { t: 'Puzzles done', d: n + ' ' + themeName(theme).toLowerCase() + ' puzzles.' },
    async next() {
      if (done >= n) return null;
      done++;
      const p = await pick({ rating: target(), theme, seen: progress.isSeen });
      progress.markSeen(p.id);
      return p;
    },
    progress() { return { done: Math.min(n, tried()), of: n }; },
    result(p, ok, ms) { progress.record(p, ok, 'today', ms, false, theme); },
  };
}
