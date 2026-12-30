/**
 * The Daily Session (docs/spec.md 3.3): due Mistake Deck cards (up to 15), 5 puzzles of your weakest theme at your
 * rating less 100, one lesson step (the lesson for your weakest skill, else the next on the path) and one short game.
 * The session shrinks when parts are already done today. The theme and the lesson are fixed for the day once chosen.
 */
import { dayOf } from './core';
import { deck, ROUND } from './deck.svelte';
import { loop } from './loop.svelte';
import { model, todayTheme, weakest, type SkillState } from './weak';
import { lessonSkills } from './skills';
import { learn, loadPack } from '../learn/progress.svelte';
import { progress as puzzles } from '../puzzles/progress.svelte';
import { dayNumber } from '../puzzles/data';
import { themeName } from '../puzzles/themes';
import { history } from '../history.svelte';
import type { Lesson, Pack } from '../learn/types';

export const PUZZLES = 5;
/** the short game the session suggests */
export const GAME_TC = '5+3';

export type PartKey = 'cards' | 'puzzles' | 'lesson' | 'game';
export interface Part { key: PartKey; name: string; line: string; left: number; done: boolean; mins: number }

class Today {
  pack = $state.raw<Pack | null>(null);
  constructor() { void loadPack().then((p) => (this.pack = p)).catch(() => {}); }

  /** the skill model, from everything on this device */
  skills(): SkillState[] {
    const p = this.pack;
    const lessons = p ? [...p.units.flatMap((u) => u.lessons.map((l) => ({ l, eg: false }))), ...p.endgames.map((l) => ({ l, eg: true }))].map(({ l, eg }) => ({ id: l.id, skills: lessonSkills(l, eg), done: learn.done(l.id), mastered: learn.mastered(l.id) })) : [];
    return model({ cards: deck.cards, themes: puzzles.doc.themes, lessons, used: loop.doc.used, drills: learn.doc.drills });
  }
  /** the weakest skills that have puzzles of their own: the one list Today, Progress and Puzzles all show */
  weakThemes(n = 3): string[] {
    return weakest(this.skills(), 8).filter((s) => s.theme).slice(0, n).map((s) => s.theme!);
  }
  /** the day's theme and lesson, kept once chosen */
  plan(): { theme: string; lesson?: Lesson; why?: string } {
    const day = dayOf(Date.now());
    const states = this.skills();
    const saved = loop.doc.plan?.day === day ? loop.doc.plan : undefined;
    const theme = saved?.theme ?? todayTheme(states, puzzles.weakest(1), dayNumber());
    const lesson = this.lessonFor(states, saved?.lesson);
    return { theme, lesson: lesson?.l, why: lesson?.why };
  }
  /** keep today's choices (called from an effect, never while deriving) */
  fix() {
    const day = dayOf(Date.now());
    // with nothing to go on yet the choice follows the first results of the day
    if (!this.pack || loop.doc.plan?.day === day || !weakest(this.skills()).length) return;
    const { theme, lesson } = this.plan();
    loop.setPlan({ day, theme, lesson: lesson?.id });
  }
  private lessonFor(states: SkillState[], keep?: string): { l: Lesson; why?: string } | undefined {
    const p = this.pack;
    if (!p) return undefined;
    const all = [...p.units.flatMap((u, i) => u.lessons.map((l, j) => ({ l, open: learn.lessonOpen(p.units, i, j), eg: false }))), ...p.endgames.map((l) => ({ l, open: true, eg: true }))];
    if (keep) { const k = all.find((x) => x.l.id === keep); if (k && !learn.mastered(k.l.id)) return { l: k.l }; }
    for (const w of weakest(states)) {
      const hit = all.find((x) => x.open && !learn.mastered(x.l.id) && !x.l.check && lessonSkills(x.l, x.eg).includes(w.key));
      if (hit) return { l: hit.l, why: w.name };
    }
    const nx = learn.next(p.units);
    return nx ? { l: nx.lesson } : undefined;
  }

  parts(): Part[] {
    const day = dayOf(Date.now());
    const acts = loop.todayActs;
    const due = Math.min(ROUND, deck.dueCount());
    const answered = deck.cards.filter((c) => c.log.some((x) => dayOf(x.at) === day)).length;
    const tried = puzzles.doc.log.filter((a) => a.mode === 'today' && dayOf(a.at) === day).length;
    const pz = Math.max(0, PUZZLES - tried);
    const { theme, lesson } = this.plan();
    const stepDone = (acts.step ?? 0) > 0;
    const gameDone = (acts.game ?? 0) > 0;
    const todays = deck.cards.filter((c) => c.log.some((x) => dayOf(x.at) === day));
    const cardsRight = todays.filter((c) => (c.log.filter((x) => dayOf(x.at) === day).at(-1)?.g ?? 1) > 1).length;
    const pzToday = puzzles.doc.log.filter((a) => a.mode === 'today' && dayOf(a.at) === day);
    const pzRight = pzToday.filter((a) => a.ok).length;
    const game = history.games.find((g) => dayOf(g.at) === day);
    const won = game ? (game.outcome === 'win' ? 'Won' : game.outcome === 'loss' ? 'Lost' : 'Drew') + ' against ' + game.oppName : 'Game played';
    const out: Part[] = [
      { key: 'cards', name: 'Mistake Deck', line: due ? due + (due === 1 ? ' card due' : ' cards due') : answered + (answered === 1 ? ' card' : ' cards') + ', ' + cardsRight + ' right', left: due, done: due === 0, mins: Math.ceil(due * 0.5) },
      { key: 'puzzles', name: 'Puzzles', line: pz ? puzzleText(pz, theme) : puzzleText(PUZZLES, theme) + ', ' + pzRight + ' right', left: pz, done: pz === 0, mins: pz },
      { key: 'lesson', name: 'Lesson step', line: stepDone ? (lesson ? lesson.title + ': step done' : 'Step done') : lesson ? lesson.title : 'Every lesson done', left: stepDone || !lesson ? 0 : 1, done: stepDone || !lesson, mins: stepDone || !lesson ? 0 : 2 },
      { key: 'game', name: 'One game', line: gameDone ? won : 'A ' + GAME_TC.replace('+', ' + ') + ' game, then review it', left: gameDone ? 0 : 1, done: gameDone, mins: 0 },
    ];
    // no cards due and none answered today: the deck is not part of today at all (no tick for nothing done)
    return due === 0 && answered === 0 ? out.slice(1) : out;
  }
  /** the session is done when the cards, the puzzles and the lesson step are (the game is a suggestion) */
  done(parts = this.parts()): boolean { return parts.filter((p) => p.key !== 'game').every((p) => p.done); }
  minutes(parts = this.parts()): number { return parts.reduce((s, p) => s + p.mins, 0); }
  /** counted once a day, when the session is done */
  settle() {
    if (this.done() && !(loop.todayActs.session ?? 0)) loop.act('session');
  }
  /** someone new: nothing played, solved or learnt here yet */
  get fresh(): boolean {
    return !Object.keys(loop.doc.acts).length && !puzzles.doc.log.length && !Object.keys(learn.doc.lessons).length && !deck.cards.length;
  }
}

const themeLabel = (t: string) => themeName(t).toLowerCase();
/** "5 puzzles: fork", "3 puzzles: mate in 2" (a theme name never reads as an adjective) */
export const puzzleText = (n: number, theme: string) => n + (n === 1 ? ' puzzle' : ' puzzles') + ': ' + themeLabel(theme);

export const today = new Today();
