/** The quick pair lobby and the room-making limits, as plain code the server and the tests share. */

/** At most this many new rooms per address per minute and per hour. */
export const LIMITS = { minute: 8, hour: 40 };

export class RateLimit {
  private hits = new Map<string, number[]>();
  constructor(private perMinute = LIMITS.minute, private perHour = LIMITS.hour) {}
  /** true when this address may make one more room now (and counts it) */
  hit(ip: string, now: number): boolean {
    const list = (this.hits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
    const lastMinute = list.filter((t) => now - t < 60_000).length;
    if (lastMinute >= this.perMinute || list.length >= this.perHour) { this.hits.set(ip, list); return false; }
    list.push(now);
    this.hits.set(ip, list);
    if (this.hits.size > 5000) for (const [k, v] of this.hits) if (!v.some((t) => now - t < 3_600_000)) this.hits.delete(k);
    return true;
  }
}

export interface Seeker { id: number; key: string; name: string; seek: string | null }

/** Someone asks for a game at this clock: the first other person already waiting for it, if any. */
export function partner(seekers: Seeker[], me: Seeker, tc: string): Seeker | null {
  return seekers.find((s) => s.id !== me.id && s.key !== me.key && s.seek === tc) ?? null;
}

/** People here now: everyone with the lobby open (one per key) plus two per live game. */
export function counts(seekers: Seeker[], games: number, me: Seeker | null) {
  const keys = new Set(seekers.map((s) => s.key));
  const seeks: Record<string, number> = {};
  const seen = new Set<string>();
  for (const s of seekers) {
    if (!s.seek || (me && s.key === me.key)) continue;
    const k = s.seek + '|' + s.key;
    if (seen.has(k)) continue;
    seen.add(k);
    seeks[s.seek] = (seeks[s.seek] ?? 0) + 1;
  }
  return { online: keys.size + games * 2, games, seeks };
}
