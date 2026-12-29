import { fileIdx, rankIdx } from './placement';
import type { Brush, Color, Key, Shape } from './types';

export const DEFAULT_BRUSHES: Record<string, Brush> = {
  green: { color: '#30D158', opacity: 1, width: 10 },
  red: { color: '#FF453A', opacity: 1, width: 10 },
  blue: { color: '#0A84FF', opacity: 1, width: 10 },
  yellow: { color: '#FFD60A', opacity: 1, width: 10 },
  paleBlue: { color: '#0A84FF', opacity: 0.4, width: 15 },
  paleGreen: { color: '#30D158', opacity: 0.4, width: 15 },
  paleRed: { color: '#FF453A', opacity: 0.4, width: 15 },
  paleGrey: { color: '#4a4a4a', opacity: 0.35, width: 15 },
  purple: { color: '#BF5AF2', opacity: 0.65, width: 10 },
  pink: { color: '#FF375F', opacity: 0.5, width: 10 },
  white: { color: '#ffffff', opacity: 1, width: 10 },
  paleWhite: { color: '#ffffff', opacity: 0.6, width: 10 },
  variation: { color: '#ffffff', opacity: 0.5, width: 12 },
};

const NS = 'http://www.w3.org/2000/svg';
export const svgEl = <K extends keyof SVGElementTagNameMap>(tag: K) => document.createElementNS(NS, tag);

/** Square centre in ink space: board centre is (0,0), squares are 1 unit, y grows down. */
export function centre(k: Key, side: Color): [number, number] {
  const f = fileIdx(k), r = rankIdx(k);
  return side === 'white' ? [f - 3.5, 3.5 - r] : [3.5 - f, r - 3.5];
}

/** Incoming angle slot (0..15, 22.5 degrees each). */
export function slotOf(orig: Key, dest: Key): number {
  const df = fileIdx(dest) - fileIdx(orig), dr = rankIdx(dest) - rankIdx(orig);
  const a = Math.atan2(dr, df);
  return ((Math.round(a / (Math.PI / 8)) % 16) + 16) % 16;
}

const slotGap = (a: number, b: number) => {
  const d = Math.abs(a - b) % 16;
  return Math.min(d, 16 - d);
};

export interface InkItem {
  shape: Shape;
  live?: boolean;
  erasing?: boolean;
  shortened?: boolean;
  /** label pushed back to avoid a crossing arrow */
  labelBack?: boolean;
  meeting: number;
}

/** Decide shortening and label offsets for a set of shapes (the live one counts but is never shortened). */
export function layoutInk(shapes: Shape[], live?: Shape): InkItem[] {
  const all = live ? [...shapes, live] : shapes;
  const byDest = new Map<Key, { i: number; slot: number }[]>();
  all.forEach((s, i) => {
    if (!s.dest || s.dest === s.orig || !s.brush) return;
    const list = byDest.get(s.dest) ?? [];
    list.push({ i, slot: slotOf(s.orig, s.dest) });
    byDest.set(s.dest, list);
  });
  const items: InkItem[] = all.map((shape, i) => ({ shape, live: live !== undefined && i === all.length - 1, meeting: 0 }));
  for (const list of byDest.values()) {
    let crowded = false;
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) if (slotGap(list[a].slot, list[b].slot) <= 3) crowded = true;
    for (const { i, slot } of list) {
      const it = items[i];
      it.meeting = list.length;
      if (crowded && !it.live) it.shortened = true;
      if (slot % 2 === 1 && list.some((o) => o.i !== i && slotGap(o.slot, slot) <= 1)) it.labelBack = true;
    }
  }
  return items;
}

export function fingerprint(it: InkItem, size: number, side: Color): string {
  const s = it.shape;
  return [
    size, side, it.live ? 1 : 0, it.erasing ? 1 : 0, it.meeting, s.orig, s.dest ?? '', s.brush ?? '', it.shortened ? 1 : 0,
    s.width ?? '', s.halo ?? '', s.piece ? s.piece.color + s.piece.role + (s.piece.scale ?? '') : '',
    s.label ? s.label.text + '/' + (s.label.fill ?? '') : '', s.svg ? hash(s.svg.html) + (s.svg.at ?? '') : '', s.below ? 1 : 0, s.bend ? 1 : 0,
    it.labelBack ? 1 : 0, s.start ?? '',
  ].join('|');
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h >>> 0;
}

/** Build the SVG group for one item. */
export function drawItem(it: InkItem, side: Color, brushes: Record<string, Brush>, markerFor: (b: string, c: string) => string): { main?: SVGGElement; over?: SVGGElement } {
  const s = it.shape;
  const brush = s.brush ? brushes[s.brush] : undefined;
  const out: { main?: SVGGElement; over?: SVGGElement } = {};
  const [ox, oy] = centre(s.orig, side);
  const isArrow = !!s.dest && s.dest !== s.orig;
  let labelAt: [number, number] | undefined;
  if (brush) {
    const g = svgEl('g');
    let opacity = s.halo ? 1 : brush.opacity;
    if (it.live) opacity *= 0.9;
    if (it.erasing) opacity *= 0.6;
    g.setAttribute('opacity', String(opacity));
    if (isArrow) {
      const [dx, dy] = centre(s.dest!, side);
      const len = Math.hypot(dx - ox, dy - oy);
      const ux = (dx - ox) / len, uy = (dy - oy) / len;
      const margin = (it.shortened ? 20 : 10) / 64;
      const ex = dx - ux * margin, ey = dy - uy * margin;
      let w = (s.width ?? brush.width) / 64;
      const st = Math.min((s.start ?? 0) / 64, Math.max(0, len - 0.6));
      if (it.live) w *= 0.85;
      const fx = Math.abs(dx - ox), fy = Math.abs(dy - oy);
      if (s.bend && Math.abs(fx - fy) > 0.5 && Math.min(fx, fy) > 0.5 && Math.min(fx, fy) < 1.5 && Math.max(fx, fy) < 2.5) {
        // a knight's jump as an L: the long leg first, then the short one, so the line never crosses the board
        const [cx, cy] = fx > fy ? [dx, oy] : [ox, dy];
        const lx = (dx - cx) / Math.hypot(dx - cx, dy - cy), ly = (dy - cy) / Math.hypot(dx - cx, dy - cy);
        const kx = dx - lx * margin, ky = dy - ly * margin;
        const l0 = Math.hypot(cx - ox, cy - oy), bx = ox + ((cx - ox) / l0) * st, by = oy + ((cy - oy) / l0) * st;
        if (s.halo) g.appendChild(bent(bx, by, cx, cy, kx, ky, s.halo, w * 1.14, undefined, true));
        g.appendChild(bent(bx, by, cx, cy, kx, ky, brush.color, w, markerFor(s.brush!, brush.color)));
      } else {
        const sx = ox + ux * st, sy = oy + uy * st;
        if (s.halo) g.appendChild(line(sx, sy, ex, ey, s.halo, w * 1.14, undefined, true));
        g.appendChild(line(sx, sy, ex, ey, brush.color, w, markerFor(s.brush!, brush.color)));
      }
      const back = 33 / 64 + (it.shortened ? 10 / 64 : 0) + (it.labelBack ? 0.4 : 0);
      const at = Math.max(0, len - back);
      labelAt = [ox + ux * at, oy + uy * at];
    } else {
      const r = 0.5 - 2 / 64;
      const sw = (it.live ? 3 : 4) / 64;
      if (s.halo) g.appendChild(circle(ox, oy, r, s.halo, sw * 2, true));
      g.appendChild(circle(ox, oy, r, brush.color, sw));
      labelAt = [ox, oy];
    }
    out.main = g;
  }
  if (s.label || s.svg) {
    const over = svgEl('g');
    if (s.label) {
      const at: [number, number] = brush ? labelAt! : [ox + 0.4, oy - 0.4];
      const fill = s.label.fill ?? brush?.color ?? '#666';
      const disc = svgEl('circle');
      disc.setAttribute('cx', String(at[0]));
      disc.setAttribute('cy', String(at[1]));
      disc.setAttribute('r', '0.2');
      disc.setAttribute('fill', fill);
      disc.setAttribute('stroke', '#fff');
      disc.setAttribute('stroke-width', '0.03');
      disc.setAttribute('fill-opacity', brush ? '0.8' : '1');
      disc.setAttribute('stroke-opacity', brush ? '0.7' : '1');
      const t = svgEl('text');
      t.setAttribute('x', String(at[0]));
      t.setAttribute('y', String(at[1]));
      t.setAttribute('text-anchor', 'middle');
      t.setAttribute('dominant-baseline', 'central');
      t.setAttribute('fill', '#fff');
      t.setAttribute('font-size', String(0.4 * 0.75 ** s.label.text.length));
      t.setAttribute('font-weight', '600');
      t.textContent = s.label.text;
      over.append(disc, t);
    }
    if (s.svg) {
      const where = s.svg.at === 'dest' && s.dest ? centre(s.dest, side) : s.svg.at === 'label' && labelAt ? labelAt : [ox, oy];
      const box = svgEl('svg');
      box.setAttribute('x', String(where[0] - 0.5));
      box.setAttribute('y', String(where[1] - 0.5));
      box.setAttribute('width', '1');
      box.setAttribute('height', '1');
      box.setAttribute('viewBox', '0 0 100 100');
      box.setAttribute('overflow', 'visible');
      box.innerHTML = s.svg.html;
      over.appendChild(box);
    }
    out.over = over;
  }
  return out;
}

function bent(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, color: string, w: number, marker?: string, blur = false) {
  const p = svgEl('path');
  p.setAttribute('d', `M${x1},${y1} L${x2},${y2} L${x3},${y3}`);
  p.setAttribute('fill', 'none');
  p.setAttribute('stroke', color);
  p.setAttribute('stroke-width', String(w));
  p.setAttribute('stroke-linecap', 'round');
  p.setAttribute('stroke-linejoin', 'round');
  if (marker) p.setAttribute('marker-end', `url(#${marker})`);
  if (blur) p.setAttribute('filter', 'url(#rq-halo)');
  return p;
}

function line(x1: number, y1: number, x2: number, y2: number, color: string, w: number, marker?: string, blur = false) {
  const l = svgEl('line');
  l.setAttribute('x1', String(x1));
  l.setAttribute('y1', String(y1));
  l.setAttribute('x2', String(x2));
  l.setAttribute('y2', String(y2));
  l.setAttribute('stroke', color);
  l.setAttribute('stroke-width', String(w));
  l.setAttribute('stroke-linecap', 'round');
  if (marker) l.setAttribute('marker-end', `url(#${marker})`);
  if (blur) l.setAttribute('filter', 'url(#rq-halo)');
  return l;
}

function circle(x: number, y: number, r: number, color: string, w: number, blur = false) {
  const c = svgEl('circle');
  c.setAttribute('cx', String(x));
  c.setAttribute('cy', String(y));
  c.setAttribute('r', String(r));
  c.setAttribute('stroke', color);
  c.setAttribute('stroke-width', String(w));
  c.setAttribute('fill', 'none');
  if (blur) c.setAttribute('filter', 'url(#rq-halo)');
  return c;
}

/** Square the pointer aims at while drawing: nearest centre among origin, queen lines and knight jumps. */
export function snapTarget(orig: Key, px: number, py: number): Key {
  // px, py in board files/ranks units (0..8 from a1 corner, y up)
  const f0 = fileIdx(orig), r0 = rankIdx(orig);
  let best = orig, bestD = Infinity;
  const consider = (f: number, r: number) => {
    if (f < 0 || f > 7 || r < 0 || r > 7) return;
    const d = (f + 0.5 - px) ** 2 + (r + 0.5 - py) ** 2;
    if (d < bestD) { bestD = d; best = 'abcdefgh'[f] + (r + 1); }
  };
  consider(f0, r0);
  for (const [df, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) for (let i = 1; i < 8; i++) consider(f0 + df * i, r0 + dr * i);
  for (const [df, dr] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) consider(f0 + df, r0 + dr);
  return best;
}
