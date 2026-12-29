/**
 * The daily loop's record on this device: what you did each day (the streak and XP come from it), the skills the
 * review saw you use in real games, and the one optional reminder. One versioned document (rooq.loop.v1) that the
 * account sync in M4 can lift as it is: days merge by key, and the device id says where it came from.
 */
import { dayOf, qualifies, streakOf, xpOf, type Act } from './core';

type Acts = Partial<Record<Act, number>>;
interface Doc {
  v: 1;
  device: string;
  updated: number;
  /** YYYY-MM-DD (local) -> counts */
  acts: Record<string, Acts>;
  /** skill key -> times the review saw you play it in a real game, and when last */
  used: Record<string, { n: number; at: number }>;
  /** games already counted for real use and the deck (newest last) */
  games: string[];
  /** one reminder a day at most, only when nothing counted yet that day; off unless you turn it on */
  reminder: { on: boolean; at: string; last?: string };
  /** the Daily Session's choices for a day */
  plan?: { day: string; theme: string; lesson?: string };
}

const KEY = 'rooq.loop.v1';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const fresh = (): Doc => ({ v: 1, device: uid(), updated: Date.now(), acts: {}, used: {}, games: [], reminder: { on: false, at: '18:00' } });

class Loop {
  doc = $state<Doc>(fresh());
  /** days that counted before this record existed (Learn kept its own); set by Learn */
  extraDays: () => string[] = () => [];
  constructor() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) { const d = JSON.parse(raw) as Doc; if (d && d.v === 1) this.doc = { ...fresh(), ...d, reminder: { ...fresh().reminder, ...d.reminder } }; }
    } catch { /* private mode */ }
  }
  private save() {
    this.doc.updated = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(this.doc)); } catch { /* full */ }
  }
  /** something done: counted for today (XP and the streak follow from the counts); returns the XP it gave */
  act(k: Act, n = 1, now = Date.now()): number {
    const d = dayOf(now);
    const a = this.doc.acts[d] ?? {};
    const next = { ...a, [k]: (a[k] ?? 0) + n };
    this.doc.acts[d] = next;
    this.save();
    return xpOf(next) - xpOf(a);
  }
  actsOn(day: string): Acts { return this.doc.acts[day] ?? {}; }
  get todayActs(): Acts { return this.actsOn(dayOf(Date.now())); }
  xpOn(day: string) { return xpOf(this.actsOn(day)); }
  get xpToday() { return this.xpOn(dayOf(Date.now())); }
  get xpTotal() { return Object.values(this.doc.acts).reduce((s, a) => s + xpOf(a), 0); }
  /** the days that counted toward the streak */
  days(): string[] {
    const own = Object.entries(this.doc.acts).filter(([, a]) => qualifies(a)).map(([d]) => d);
    return [...new Set([...own, ...this.extraDays()])];
  }
  streak(now = Date.now()) { return streakOf(this.days(), now); }

  /** the review saw you play a skill in a real game (once per game) */
  useSkills(game: string, skills: string[], now = Date.now()) {
    if (this.doc.games.includes('u:' + game)) return;
    for (const k of skills) { const u = this.doc.used[k]; this.doc.used[k] = { n: (u?.n ?? 0) + 1, at: now }; }
    this.doc.games = [...this.doc.games.slice(-299), 'u:' + game];
    this.save();
  }
  /** first time this game's review finished here (cards and XP count once) */
  firstReview(game: string): boolean {
    if (this.doc.games.includes(game)) return false;
    this.doc.games = [...this.doc.games.slice(-299), game];
    this.save();
    return true;
  }
  setPlan(p: { day: string; theme: string; lesson?: string }) { this.doc.plan = p; this.save(); }
  setReminder(on: boolean, at = this.doc.reminder.at) { this.doc.reminder = { ...this.doc.reminder, on, at }; this.save(); }

  private timer = 0;
  /** checks once a minute while Rooq is open: one notification a day, after the time you chose, if nothing counted yet */
  startReminder() {
    if (this.timer || typeof window === 'undefined') return;
    const tick = () => {
      const r = this.doc.reminder;
      if (!r.on || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      const now = new Date();
      const today = dayOf(now.getTime());
      const [h, m] = r.at.split(':').map(Number);
      if (r.last === today || now.getHours() * 60 + now.getMinutes() < h * 60 + m || qualifies(this.todayActs)) return;
      this.doc.reminder = { ...r, last: today };
      this.save();
      try { new Notification('Rooq', { body: "Today's session is ready.", tag: 'rooq-today' }); } catch { /* not allowed */ }
    };
    this.timer = window.setInterval(tick, 60_000);
    tick();
  }
  reset() { this.doc = fresh(); this.save(); }
}

export const loop = new Loop();
