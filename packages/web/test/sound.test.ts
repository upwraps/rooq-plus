import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ALL_SOUNDS, filesOf, soundForSan, themeFiles, SOUND_SOURCES } from '../src/lib/soundfiles';

const dir = join(__dirname, '../public/sounds/v1');

describe('sounds', () => {
  it('every sound of every recorded set has its files, in WebM and MP3, small', () => {
    for (const theme of ['wood', 'crisp'] as const) {
      for (const k of ALL_SOUNDS) {
        const files = filesOf(theme, k);
        expect(files.length, theme + ' ' + k).toBeGreaterThan(0);
        for (const f of files) for (const e of ['webm', 'mp3']) {
          const p = join(dir, f + '.' + e);
          expect(existsSync(p), p).toBe(true);
          expect(statSync(p).size).toBeGreaterThan(500);
          expect(statSync(p).size).toBeLessThan(20_000);
        }
      }
    }
  });
  it('moves and captures have takes to pick from', () => {
    for (const theme of ['wood', 'crisp'] as const) {
      expect(filesOf(theme, 'move').length).toBeGreaterThanOrEqual(2);
      expect(filesOf(theme, 'capture').length).toBeGreaterThanOrEqual(2);
    }
  });
  it('no file is left over, and the default set stays small', () => {
    const used = new Set([...themeFiles('wood'), ...themeFiles('crisp')]);
    for (const sub of readdirSync(dir)) for (const f of readdirSync(join(dir, sub))) expect(used.has(sub + '/' + f.replace(/\.(webm|mp3)$/, '')), f).toBe(true);
    const bytes = themeFiles('wood').reduce((n, f) => n + statSync(join(dir, f + '.webm')).size, 0);
    expect(bytes).toBeLessThan(120_000);
  });
  it('a move in SAN picks its sound', () => {
    expect(soundForSan('e4')).toBe('move');
    expect(soundForSan('Nxe5')).toBe('capture');
    expect(soundForSan('O-O')).toBe('castle');
    expect(soundForSan('O-O-O+')).toBe('check');
    expect(soundForSan('e8=Q')).toBe('promote');
    expect(soundForSan('exd8=Q+')).toBe('check');
    expect(soundForSan('Qh7#')).toBe('end');
  });
  it('every recording is credited with a Freesound link', () => {
    for (const s of SOUND_SOURCES) expect(s.url).toMatch(/^https:\/\/freesound\.org\/people\/[^/]+\/sounds\/\d+\/$/);
  });
});
