/**
 * Logging for bug hunts: every room and lobby event as one JSON line (Workers Logs keeps them), and the same events
 * kept per game in the room's own SQLite storage, read back with GET /api/online/trace/CODE and the trace token.
 * Players appear only as g + 8 hex digits, a hash of their secret key (never the key, a name or an IP).
 */

/** a short stable id for a player key (FNV-1a, 32 bits): enough to tell two players apart in one game */
export function gid(key: string | null | undefined): string | undefined {
  if (!key) return undefined;
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return 'g' + h.toString(16).padStart(8, '0');
}

export type Fields = Record<string, unknown>;

/** one log line; errors carry their stack */
export function line(scope: 'room' | 'lobby' | 'worker' | 'sandbox', code: string | undefined, ev: string, data: Fields = {}): string {
  return JSON.stringify({ at: Date.now(), scope, ...(code ? { code } : {}), ev, ...data });
}

export function errFields(e: unknown): Fields {
  const x = e as { message?: string; stack?: string; name?: string };
  return { error: x?.name ?? 'Error', msg: String(x?.message ?? e).slice(0, 500), stack: String(x?.stack ?? '').slice(0, 2000) };
}

/** constant-time compare for the trace token */
export function sameToken(a: string | null, b: string | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
