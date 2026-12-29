import { describe, expect, it } from 'vitest';
import { errFields, gid, line, sameToken } from '../src/trace';

describe('trace', () => {
  it('a player is a short stable hash of the key, never the key', () => {
    const k = 'k'.repeat(10) + 'abcdef0123456789';
    expect(gid(k)).toMatch(/^g[0-9a-f]{8}$/);
    expect(gid(k)).toBe(gid(k));
    expect(gid(k)).not.toBe(gid(k + 'x'));
    expect(gid(null)).toBeUndefined();
  });
  it('one JSON line per event, with the room code', () => {
    const j = JSON.parse(line('room', 'K7QF2M', 'move', { ply: 3 }));
    expect(j).toMatchObject({ scope: 'room', code: 'K7QF2M', ev: 'move', ply: 3 });
    expect(typeof j.at).toBe('number');
  });
  it('errors keep their message and stack', () => {
    const f = errFields(new TypeError('boom'));
    expect(f.error).toBe('TypeError');
    expect(f.msg).toBe('boom');
    expect(String(f.stack)).toContain('boom');
  });
  it('the trace token must match exactly', () => {
    expect(sameToken('abc', 'abc')).toBe(true);
    expect(sameToken('abd', 'abc')).toBe(false);
    expect(sameToken(null, 'abc')).toBe(false);
    expect(sameToken('abc', undefined)).toBe(false);
  });
});
