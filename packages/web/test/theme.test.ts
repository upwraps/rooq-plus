import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { THEMES, ACCENTS, TOKENS, PAINT_KEY, themeVars, contrast } from '../src/lib/theme';

const css = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
/** the first value each custom property gets in app.css */
const cssVar = (k: string) => css.match(new RegExp('\\n\\s*' + k.replace(/[-]/g, '\\-') + ':\\s*([^;]+);'))?.[1].trim();
const solid = (v: string) => /^#[0-9a-f]{6}$/.test(v);

describe('themes', () => {
  it('app.css is Black + gold: every token there equals themeVars(Black, Gold)', () => {
    const v = themeVars(THEMES[0], ACCENTS[0]);
    for (const k of TOKENS) expect(cssVar(k), k).toBe(v[k]);
  });
  it('no colour token in app.css is left out of the themes', () => {
    const root = css.slice(0, css.indexOf('* { box-sizing'));
    const defined = [...root.matchAll(/\n\s*(--[a-zA-Z0-9-]+):\s*([^;]+);/g)].filter(([, , v]) => /#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(v)).map(([, k]) => k);
    // fixed on purpose: danger and result colours read the same in every theme
    const fixed = ['--wine', '--wineT', '--good', '--interesting', '--dubious', '--mistake', '--blunder'];
    for (const k of defined) if (!fixed.includes(k)) expect(TOKENS as readonly string[], k).toContain(k);
  });
  it('OLED: page and panels pure black, controls only just lifted, text and gold as Black', () => {
    const o = themeVars(THEMES.find((t) => t.id === 'oled')!, ACCENTS[0]);
    const b = themeVars(THEMES[0], ACCENTS[0]);
    expect(o['--c0']).toBe('#000000');
    expect(o['--c1']).toBe('#000000');
    expect(o['--menu']).toBe('#000000');
    expect(contrast(o['--c2'], '#000000')).toBeLessThan(1.25);
    expect(contrast(o['--hl'], '#000000')).toBeGreaterThan(1.3);
    for (const k of ['--t1', '--t2', '--t3', '--acc', '--accH', '--accP', '--accOn', '--sel-bg', '--sel-fg'] as const) expect(o[k], k).toBe(b[k]);
    expect(o['--glow']).not.toContain('--hl2');
  });
  for (const t of THEMES) for (const a of ACCENTS) {
    it(t.name + ' + ' + a.name + ': every token set, text readable', () => {
      const v = themeVars(t, a);
      for (const k of TOKENS) expect(v[k], k).toBeTruthy();
      for (const s of ['--c0', '--c1', '--c2', '--c3'] as const) {
        expect(contrast(v['--t1'], v[s]), 't1 on ' + s).toBeGreaterThan(10);
        expect(contrast(v['--t3'], v[s]), 't3 on ' + s).toBeGreaterThan(7);
      }
      expect(contrast(v['--sel-fg'], v['--sel-bg']), 'selected').toBeGreaterThan(10);
      expect(contrast(v['--accOn'], v['--acc']), 'words on the accent').toBeGreaterThan(4.5);
      expect(solid(v['--accOn'])).toBe(true);
      // the accent reads on the page and on panels (links, rings, the current move)
      expect(contrast(v['--acc'], v['--c1']), 'accent on a panel').toBeGreaterThan(2.5);
    });
  }
  it('index.html paints the stored theme before the app loads', () => {
    expect(html).toContain("localStorage.getItem('" + PAINT_KEY + "')");
    expect(html.indexOf(PAINT_KEY)).toBeLessThan(html.indexOf('src/main.ts'));
  });
});
