import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { LABELS } from '../src/lib/labels';

function hsl(hex: string) {
  const n = parseInt(hex.replace('#', ''), 16);
  const [r, g, b] = [n >> 16 & 255, n >> 8 & 255, n & 255].map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return { h, s, l };
}
const blue = (hex: string) => { const c = hsl(hex); return c.s > 0.15 && c.h >= 185 && c.h <= 265; };

describe('colours', () => {
  // review label colours are functional (Sayer, 20 Nov: Great is blue, Brilliant teal), so the no-blue rule is for decor
  // only; the labels must still differ from each other
  it('the label colours all differ', () => {
    const cs = Object.values(LABELS).map((m) => m.color.toLowerCase());
    expect(new Set(cs).size).toBe(cs.length);
  });
  it('no arrow brush is blue or the gold accent', () => {
    const src = readFileSync(new URL('../src/lib/settings.svelte.ts', import.meta.url), 'utf8');
    const block = src.slice(src.indexOf('export const BRUSHES'));
    const hexes = [...block.matchAll(/color: '(#[0-9a-fA-F]{6})'/g)].map((m) => m[1]);
    expect(hexes.length).toBeGreaterThan(4);
    for (const h of hexes) {
      expect(blue(h), h).toBe(false);
      expect(h.toLowerCase()).not.toBe('#cfa84e');
      expect(h.toLowerCase()).not.toBe('#d6b260');
    }
  });
  it('the inaccuracy badge is not the accent gold', () => {
    const a = hsl('#cfa84e'), i = hsl(LABELS.inaccuracy.color);
    expect(Math.abs(a.h - i.h)).toBeGreaterThan(12);
  });
});
