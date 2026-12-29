import type { Label } from '@rooq/review';

export interface LabelMeta {
  name: string;
  color: string;
  /** colour of the mark inside the disc */
  ink: string;
  /** SVG content in a 20x20 box, drawn over a disc of the label colour */
  mark: string;
}

const text = (t: string, size = t.length > 1 ? 10.5 : 13) =>
  `<text x="10" y="10.6" text-anchor="middle" dominant-baseline="central" font-family="Instrument Sans Variable,Instrument Sans,system-ui,sans-serif" font-weight="800" font-size="${size}" letter-spacing="-0.6" fill="currentColor">${t}</text>`;
const stroke = (d: string, w = 2.2) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

export const LABELS: Record<Label, LabelMeta> = {
  brilliant: { name: 'Brilliant', color: '#1fc7b6', ink: '#fff', mark: text('!!') },
  great: { name: 'Great', color: '#5c8bb0', ink: '#fff', mark: text('!') },
  best: { name: 'Best', color: '#79a85e', ink: '#fff', mark: '<path d="M10 4.2l1.75 3.7 4.05.5-2.98 2.8.76 4-3.58-1.98-3.58 1.98.76-4-2.98-2.8 4.05-.5z" fill="currentColor"/>' },
  excellent: { name: 'Excellent', color: '#8db46a', ink: '#fff', mark: stroke('M5.6 10.4l2.9 2.9 5.9-6.4') },
  good: { name: 'Good', color: '#9b927f', ink: '#fff', mark: stroke('M6.2 10.4l2.5 2.5 5.1-5.6', 1.9) },
  book: { name: 'Book', color: '#a9835f', ink: '#fff', mark: '<path d="M4.6 6.6c1.8-.7 3.6-.5 5.1.6v7.1c-1.5-1-3.3-1.3-5.1-.6zM15.4 6.6c-1.8-.7-3.6-.5-5.1.6v7.1c1.5-1 3.3-1.3 5.1-.6z" fill="currentColor"/>' },
  forced: { name: 'Forced', color: '#857c72', ink: '#fff', mark: stroke('M5.6 10h8.2M10.6 6.6L14 10l-3.4 3.4') },
  inaccuracy: { name: 'Inaccuracy', color: '#e3914a', ink: '#1a140a', mark: text('?!') },
  mistake: { name: 'Mistake', color: '#d0604c', ink: '#fff', mark: text('?') },
  miss: { name: 'Miss', color: '#c8607c', ink: '#fff', mark: stroke('M6.8 6.8l6.4 6.4M13.2 6.8l-6.4 6.4') },
  blunder: { name: 'Blunder', color: '#b8303f', ink: '#fff', mark: text('??') },
};

/** Disc with the label's mark, as an inline SVG string. */
export function badge(label: Label, size = 20): string {
  const m = LABELS[label];
  return `<svg viewBox="0 0 20 20" width="${size}" height="${size}" aria-hidden="true" style="color:${m.ink}"><circle cx="10" cy="10" r="10" fill="${m.color}"/>${m.mark}</svg>`;
}

/** Badge for the board: a disc at the top-right corner of a square (100x100 box). */
export function boardBadge(label: Label): string {
  const m = LABELS[label];
  return `<g transform="translate(61 3) scale(1.8)" style="color:${m.ink}"><circle cx="10" cy="10" r="10.6" fill="rgba(0,0,0,0.35)"/><circle cx="10" cy="10" r="10" fill="${m.color}"/>${m.mark}</g>`;
}

export const ORDER: Label[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'forced', 'inaccuracy', 'mistake', 'miss', 'blunder'];

/** Labels worth a dot on the graph. */
export const NOTABLE = new Set<Label>(['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder']);

const TITLE: Record<Label, string> = {
  brilliant: 'is brilliant', great: 'is a great move', best: 'is best', excellent: 'is excellent', good: 'is good',
  book: 'is a book move', forced: 'is forced', inaccuracy: 'is an inaccuracy', mistake: 'is a mistake', miss: 'is a miss', blunder: 'is a blunder',
};

/** "Nf3 is a mistake" */
export const titleFor = (san: string, l: Label) => `${san} ${TITLE[l]}`;
