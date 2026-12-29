/** FSRS scheduling for the Mistake Deck (ts-fsrs 5.4.2, MIT): 0.9 retention, whole days, no fuzz. */
import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card as FCard, type Grade } from 'ts-fsrs';

export const RETENTION = 0.9;
/** FSRS state, stored with short keys and times in ms */
export interface Sched { due: number; s: number; d: number; el: number; sch: number; ls: number; reps: number; lapses: number; st: number; last?: number }

export const scheduler = fsrs(generatorParameters({ request_retention: RETENTION, enable_short_term: false, enable_fuzz: false, maximum_interval: 365 }));

export function toSched(c: FCard): Sched {
  return { due: c.due.getTime(), s: c.stability, d: c.difficulty, el: c.elapsed_days, sch: c.scheduled_days, ls: c.learning_steps, reps: c.reps, lapses: c.lapses, st: c.state, ...(c.last_review ? { last: c.last_review.getTime() } : {}) };
}
export function fromSched(s: Sched): FCard {
  return { due: new Date(s.due), stability: s.s, difficulty: s.d, elapsed_days: s.el, scheduled_days: s.sch, learning_steps: s.ls, reps: s.reps, lapses: s.lapses, state: s.st as State, ...(s.last ? { last_review: new Date(s.last) } : {}) };
}
export const newSched = (now = Date.now()) => toSched(createEmptyCard(new Date(now)));
/** one answer: FSRS moves the card */
export function answer(s: Sched, g: Grade, now = Date.now()): Sched {
  return toSched(scheduler.next(fromSched(s), new Date(now), g).card);
}
export { Rating };
