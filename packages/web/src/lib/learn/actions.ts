/** Leaving a lesson for the analysis board or a game, and coming back to the same step. */
import { Position } from '@rooq/rules';
import { lineSan, playLine } from '@rooq/review';
import { analysis } from '../analysis.svelte';
import { play } from '../play-state.svelte';
import { route } from '../route.svelte';
import type { Lesson, Step } from './types';

/** lesson id (or "review") -> where you were */
export const resumes = new Map<string, { k: number; results: Record<string, boolean> }>();

export function analyseStep(step: Step, fen: string, lesson: Lesson, at: { k: number; results: Record<string, boolean> }, review = false) {
  const key = review ? 'review' : lesson.id;
  resumes.set(key, at);
  let pgn: string;
  if (step.t === 'find') {
    const steps = playLine(step.fen, step.moves, false, 40);
    const f = step.fen.split(' ');
    const startPly = (Math.max(1, +f[5] || 1) - 1) * 2 + (f[1] === 'w' ? 1 : 2);
    pgn = '[Event "' + lesson.title + '"]\n[SetUp "1"]\n[FEN "' + step.fen + '"]\n\n' + lineSan(steps, startPly).replace(/\u2026/g, '...') + ' *\n';
  } else {
    pgn = '[Event "' + lesson.title + '"]\n[SetUp "1"]\n[FEN "' + fen + '"]\n\n*\n';
  }
  const r = analysis.load(pgn);
  if (!r.ok) return;
  analysis.orientation = step.flip ? 'black' : 'white';
  if (step.t === 'find') { analysis.orientation = (step.start ? Position.fromFen(step.fen).toMove === 'white' ? 'black' : 'white' : Position.fromFen(step.fen).toMove); if (step.start) analysis.next(); }
  analysis.backTo = { label: review ? 'Back to practice' : 'Back to the lesson', key: review ? 'review' : 'lesson/' + lesson.id, mode: 'learn' };
  route.go('analysis');
}

/** max: an endgame lesson's position, played straight away against the CPU at Max (the best defence) */
export function playOut(fen: string, max = false) {
  if (max) play.practiseMax(fen, Position.fromFen(fen).toMove);
  else play.fromPosition(fen, Position.fromFen(fen).toMove);
  route.go('play');
}
