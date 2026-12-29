/// <reference lib="webworker" />
import { choose, type Level } from './ai';
import { State, type Rules } from './engine';

type In = { id: number; state: State; rules: Rules; level: Level; past: [string, number][] };
const post = (m: unknown) => (self as unknown as Worker).postMessage(m);
self.onmessage = (e: MessageEvent<In>) => {
  const { id, state, rules, level, past } = e.data;
  try { post({ id, m: choose(State.from(state), rules, level, new Map(past)) }); } catch (err) { post({ id, error: String((err as Error)?.message ?? err) }); }
};
// Safari can drop a message sent before a module worker is up, so the page waits for this
post({ hello: true });
