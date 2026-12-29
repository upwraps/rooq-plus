/**
 * Colour themes: the one source of every colour token in app.css.
 *
 * A theme is five source colours (page, panel, raised, border, text) and an accent; themeVars() derives every token
 * from them. Black + gold is app.css's own hand-set palette, so its tokens are fixed to those exact values (and a test,
 * packages/web/test/theme.test.ts, checks that app.css's :root equals themeVars(Black, Gold) token for token).
 * Not themed, on purpose: review label colours (labels.ts), the danger and result colours (--wine, --good ...), board
 * squares, highlights and arrows, piece sets, bot avatars and the White / draw / Black bars.
 */
export interface Theme {
  id: string;
  name: string;
  base: string;
  panel: string;
  raised: string;
  border: string;
  text: string;
  /** tokens set by hand where the derivation would not give them */
  fixed?: Partial<Record<Token, string>>;
}
export interface Accent { id: string; name: string; hex: string; fixed?: Partial<Record<Token, string>> }

/** every colour token a theme sets, in app.css order */
export const TOKENS = [
  '--c0', '--c1', '--c2', '--c3', '--hov', '--hov0', '--hl', '--hl2', '--menu',
  '--t1', '--t2', '--t3',
  '--acc', '--accH', '--accP', '--accT', '--accR', '--accOn', '--acc-halo',
  '--ring', '--sel-bg', '--sel-fg',
  '--glow', '--graph', '--graph-ring', '--graph-mid', '--av', '--thumb', '--thumb2', '--wash', '--dim', '--veil',
] as const;
export type Token = (typeof TOKENS)[number];

export const THEMES: Theme[] = [
  {
    id: 'black-gold', name: 'Black', base: '#0C0B0A', panel: '#1A1816', raised: '#24211D', border: '#2E2A26', text: '#F5EFE6',
    fixed: { '--c3': '#312d28', '--hov': '#201d1a', '--hl2': '#45403a', '--menu': '#11100e', '--t2': '#ebe3d6', '--t3': '#ddd2c2', '--sel-bg': '#ece4d6', '--sel-fg': '#15110c', '--graph': '#12100e', '--graph-ring': '#151312', '--av': '#3a342d', '--dim': 'rgba(8, 7, 6, 0.6)' },
  },
  // OLED: page and panels pure black, told apart by hairlines; raised controls only just lifted; text and selection as Black
  {
    id: 'oled', name: 'OLED', base: '#000000', panel: '#000000', raised: '#121110', border: '#2E2A26', text: '#F5EFE6',
    fixed: { '--c3': '#1d1b18', '--hov': '#0f0e0d', '--hov0': '#121110', '--hl2': '#45403a', '--menu': '#000000', '--t2': '#ebe3d6', '--t3': '#ddd2c2', '--sel-bg': '#ece4d6', '--sel-fg': '#15110c', '--graph': '#000000', '--graph-ring': '#000000', '--av': '#24211d', '--glow': '0 0 0 1px var(--hl)' },
  },
  { id: 'claude-wine-gold', name: 'Warm brown', base: '#1F1A1A', panel: '#272122', raised: '#302829', border: '#3B3133', text: '#F4ECE3' },
  { id: 'wine-champagne', name: 'Wine', base: '#1D1316', panel: '#27191D', raised: '#321F25', border: '#452B33', text: '#F6ECE5' },
  { id: 'graphite-gold', name: 'Graphite', base: '#1B1B1C', panel: '#232324', raised: '#2C2C2E', border: '#38383A', text: '#F2EFEA' },
];
export const ACCENTS: Accent[] = [
  { id: 'gold', name: 'Gold', hex: '#CFA84E', fixed: { '--accH': '#d9b664', '--accP': '#b8923a', '--accOn': '#17120a', '--acc-halo': 'rgba(224, 182, 74, 0.25)' } },
  { id: 'champagne', name: 'Champagne', hex: '#E4CF9F' },
  { id: 'bronze', name: 'Bronze', hex: '#B8854F' },
  { id: 'ivory', name: 'Ivory', hex: '#EEE4CF' },
  { id: 'wine', name: 'Wine red', hex: '#B5485C' },
];
export const DEFAULT_THEME = 'black-gold';
export const DEFAULT_ACCENT = 'gold';

const h2r = (h: string) => { const n = parseInt(h.replace('#', ''), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const r2h = (r: number[]) => '#' + r.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
/** a + (b - a) * t, per channel */
export const mix = (a: string, b: string, t: number) => { const x = h2r(a), y = h2r(b); return r2h(x.map((v, i) => v + (y[i] - v) * t)); };
export const rgba = (h: string, a: number) => { const [r, g, b] = h2r(h); return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + a + ')'; };
/** relative luminance (sRGB) */
export const lum = (h: string) => { const f = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; const [r, g, b] = h2r(h); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

/** Every colour token for a theme and an accent. */
export function themeVars(t: Theme, a: Accent): Record<Token, string> {
  const base = t.base.toLowerCase(), panel = t.panel.toLowerCase(), raised = t.raised.toLowerCase(), border = t.border.toLowerCase(), text = t.text.toLowerCase();
  const acc = a.hex.toLowerCase();
  const accH = mix(acc, '#ffffff', 0.08), accP = mix(acc, '#000000', 0.1);
  // words on an accent fill: the darkest page colour on light accents, near white on dark ones (whichever reads better)
  const darkOn = mix(base, '#000000', 0.35);
  const accOn = contrast(acc, darkOn) >= contrast(acc, '#fff7ee') ? darkOn : '#fff7ee';
  const v: Record<Token, string> = {
    '--c0': base, '--c1': panel, '--c2': raised, '--c3': mix(raised, text, 0.06), '--hov': mix(panel, text, 0.03), '--hov0': panel,
    '--hl': border, '--hl2': mix(border, text, 0.12), '--menu': mix(base, panel, 0.4),
    '--t1': text, '--t2': mix(text, base, 0.04), '--t3': mix(text, base, 0.1),
    '--acc': acc, '--accH': accH, '--accP': accP, '--accT': rgba(acc, 0.14), '--accR': rgba(acc, 0.5), '--accOn': accOn, '--acc-halo': rgba(acc, 0.25),
    '--ring': rgba(text, 0.6), '--sel-bg': mix(text, base, 0.04), '--sel-fg': mix(base, text, 0.035),
    '--glow': '0 0 0 1px var(--hl2)', '--graph': mix(base, panel, 0.43), '--graph-ring': mix(base, panel, 0.64), '--graph-mid': rgba(acc, 0.55),
    '--av': mix(raised, text, 0.1), '--thumb': rgba(text, 0.14), '--thumb2': rgba(text, 0.16), '--wash': rgba(text, 0.1),
    '--dim': rgba(mix(base, '#000000', 0.33), 0.6), '--veil': rgba(base, 0.45),
  };
  return { ...v, ...t.fixed, ...a.fixed };
}

export const themeOf = (id: string) => THEMES.find((x) => x.id === id) ?? THEMES[0];
export const accentOf = (id: string) => ACCENTS.find((x) => x.id === id) ?? ACCENTS[0];

/** localStorage key with the inline style for the root element, read by index.html before the first paint */
export const PAINT_KEY = 'rooq.theme.v1';
