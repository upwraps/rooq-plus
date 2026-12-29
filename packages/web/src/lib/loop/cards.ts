/** Cards from a missed puzzle and a missed lesson exercise. */
import type { Puzzle } from '../puzzles/data';
import type { Lesson, Step } from '../learn/types';
import { deck } from './deck.svelte';
import { SKILL, lessonSkills } from './skills';

const MODE: Record<string, string> = { rated: 'Rated puzzle', theme: 'Theme puzzle', daily: 'Daily puzzle', set: 'Custom set', today: 'Today', streak: 'Streak', survival: 'Survival' };

export function missedPuzzle(p: Puzzle, mode: string, th?: string) {
  const themes = [...new Set([...(th ? [th] : []), ...p.themes])].filter((k) => SKILL.has(k));
  deck.add([{ id: 'p' + p.id, src: 'puzzle', fen: p.fen, moves: p.moves, start: p.start ? 1 : 0, ok: [], bad: [], themes, from: MODE[mode] ?? 'Puzzle', ref: p.id, rating: p.rating || undefined }]);
}

/** a find exercise with a real position (a puzzle, an opening move, a full board) missed in a lesson */
export function missedStep(l: Lesson, s: Step, endgame = false) {
  if (s.t !== 'find' || s.goal) return;
  const themes = [...new Set([...lessonSkills(l, endgame), ...(s.idea ? [s.idea === 'disc' ? 'discoveredAttack' : s.idea] : [])])].filter((k) => SKILL.has(k));
  deck.add([{ id: 'l' + s.id, src: 'lesson', fen: s.fen, moves: s.moves, start: s.start, ok: s.alts ?? [], bad: [], themes, from: 'Lesson: ' + l.title, ref: s.id }]);
}
