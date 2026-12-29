/** Drawings for the Sandbox, in our own hand: used on the board (a 100 x 100 square) and in the little pictures of the list. */
const at = (x: number, y: number, k: number, body: string) => '<g transform="translate(' + x + ' ' + y + ') scale(' + k + ') translate(-50 -50)">' + body + '</g>';

const duck = '<path d="M16 62c0-9 6-15 15-15 9 0 13 5 22 5 3 0 5-2 5-5-5-4-8-9-8-15 0-11 8-18 18-18s18 8 18 18c0 8-4 13-8 17 4 5 6 11 6 17 0 14-12 22-32 22S16 80 16 62z" fill="#f2c53d" stroke="#3a2a10" stroke-width="5" stroke-linejoin="round"/><path d="M84 28c7 0 13 2 13 6s-7 7-14 6z" fill="#e8852c" stroke="#3a2a10" stroke-width="4" stroke-linejoin="round"/><circle cx="71" cy="28" r="4.2" fill="#2a1d0c"/><path d="M31 62c7 9 22 10 31 1" fill="none" stroke="#3a2a10" stroke-width="5" stroke-linecap="round"/>';
const crate = '<g stroke="#2e1f10" stroke-width="5" stroke-linejoin="round"><rect x="22" y="24" width="56" height="54" rx="5" fill="#b8854f"/><path d="M22 42h56M22 60h56" /><path d="M41 24v54M59 24v54" stroke-width="3" opacity=".45"/><rect x="42" y="40" width="16" height="20" rx="3" fill="#e0b64a"/></g>';
const meteor = '<path d="M92 8 62 50 48 38z" fill="#e8852c"/><path d="M80 6 54 44 44 34z" fill="#f2c53d"/><circle cx="40" cy="62" r="25" fill="#6d5a4c" stroke="#241a12" stroke-width="5"/><circle cx="32" cy="55" r="6" fill="#4b3c31"/><circle cx="49" cy="67" r="7.5" fill="#4b3c31"/><circle cx="34" cy="74" r="4" fill="#4b3c31"/>';
const portal = '<ellipse cx="50" cy="50" rx="36" ry="42" fill="#2a1710" stroke="#e0b64a" stroke-width="7"/><path d="M50 22c15 0 22 12 22 27 0 14-9 24-21 24-11 0-18-9-18-20 0-10 7-17 15-17 7 0 12 5 12 12 0 6-4 10-9 10" fill="none" stroke="#e0b64a" stroke-width="5" stroke-linecap="round"/>';
const die = '<rect x="18" y="18" width="64" height="64" rx="13" fill="#f5efe6" stroke="#2a2018" stroke-width="5"/><g fill="#2a2018"><circle cx="35" cy="35" r="6.5"/><circle cx="65" cy="35" r="6.5"/><circle cx="50" cy="50" r="6.5"/><circle cx="35" cy="65" r="6.5"/><circle cx="65" cy="65" r="6.5"/></g>';
const boom = '<path d="M50 2l10 22 20-14-5 24 23 4-19 14 15 19-24-2 1 25-18-16-14 21-6-24-23 9 12-22-21-9 22-9-10-22 22 7z" fill="#e8852c" stroke="#5a1f14" stroke-width="4" stroke-linejoin="round"/><path d="M50 24l6 13 13-6-4 13 12 6-12 6 4 13-13-5-7 13-6-13-13 4 5-13-12-6 13-5-4-12 12 5z" fill="#f7d65a"/>';

export const DUCK = (x = 50, y = 50, k = 1) => at(x, y, k, duck);
export const CRATE = (x = 50, y = 50, k = 1) => at(x, y, k, crate);
export const METEOR = (x = 50, y = 50, k = 1) => at(x, y, k, meteor);
export const PORTAL = (x = 50, y = 50, k = 1) => at(x, y, k, portal);
export const DIE = (x = 50, y = 50, k = 1) => at(x, y, k, die);
export const BOOM = (x = 50, y = 50, k = 1) => at(x, y, k, boom);

/** small solid knight, bishop and rook (22 x 22), for the badge on a piece that learned to move like one */
const SMALL: Record<number, string> = {
  2: '<path d="M7 19h10l-.5-4c0-5-2-9-6-10l-1 1.5L7 8l-2 4.5L6 14l3-1.500L6.500 16.500z"/><rect x="6" y="16" width="11" height="3" rx="1"/>',
  3: '<circle cx="11" cy="3.500" r="1.500"/><path d="M11 4.500c2.500 1.500 3.500 3.500 3.500 5.500 0 1.500-1 2.500-1.500 3l1 3H8l1-3c-.5-.5-1.500-1.500-1.500-3 0-2 1-4 3.500-5.500z"/><rect x="6" y="16" width="10" height="3" rx="1"/>',
  1: '<circle cx="11" cy="7" r="3.500"/><path d="M8 11h6l1.500 6h-9z"/><rect x="6" y="16" width="10" height="3" rx="1"/>',
  5: '<circle cx="4.500" cy="6" r="1.500"/><circle cx="11" cy="3.500" r="1.500"/><circle cx="17.500" cy="6" r="1.500"/><path d="M5 7l3.500 4L11 5l2.500 6L17 7l-1.500 9h-9z"/><rect x="5" y="16" width="12" height="3" rx="1"/>',
  6: '<rect x="10" y="1" width="2" height="6"/><rect x="8" y="3" width="6" height="2"/><path d="M6 9h10l-1.500 7h-7z"/><rect x="5" y="16" width="12" height="3" rx="1"/>',
  4: '<path d="M6 4h2.500v2H10V4h2v2h1.500V4H16v5h-1.500v7h-7V9H6z"/><rect x="5" y="16" width="12" height="3" rx="1"/>',
};
/** badge centred at x, y: role 2 knight, 3 bishop, 4 rook */
export const BADGE = (role: number, x: number, y: number, k = 1) =>
  '<g transform="translate(' + (x + 30 * k) + ' ' + (y + 28 * k) + ') scale(' + k + ')"><circle r="19" fill="#e0b64a" stroke="#1a1208" stroke-width="3"/><g transform="scale(1.35) translate(-11 -11)" fill="#1a1208">' + SMALL[role] + '</g></g>';

// ---- marks for the little pictures (a 300 x 300 box) ----
const GOLD = '#e0b64a', RED = '#c24a5e';
export function ARROW(x1: number, y1: number, x2: number, y2: number): string {
  const l = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / l, uy = (y2 - y1) / l;
  const bx = x2 - ux * 40, by = y2 - uy * 40;
  return '<path d="M' + x1 + ' ' + y1 + 'L' + bx + ' ' + by + '" stroke="' + GOLD + '" stroke-width="20" stroke-linecap="round"/><path d="M' + x2 + ' ' + y2 + 'L' + (bx - uy * 32) + ' ' + (by + ux * 32) + 'L' + (bx + uy * 32) + ' ' + (by - ux * 32) + 'z" fill="' + GOLD + '"/>';
}
export const RING = (x: number, y: number) => '<circle cx="' + x + '" cy="' + y + '" r="46" fill="none" stroke="' + GOLD + '" stroke-width="11"/>';
export const CROSS = (x: number, y: number) => '<path d="M' + (x - 30) + ' ' + (y - 30) + 'l60 60m0-60l-60 60" stroke="' + RED + '" stroke-width="20" stroke-linecap="round"/>';
export const FILL = (x: number, y: number, w: number, h: number) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + GOLD + '" opacity=".6"/>';
export const TEXT = (t: string, x: number, y: number) => '<circle cx="' + x + '" cy="' + y + '" r="56" fill="#1a1208"/><text x="' + x + '" y="' + (y + 4) + '" text-anchor="middle" dominant-baseline="central" font-size="' + (t.length > 1 ? 62 : 80) + '" font-weight="750" fill="' + GOLD + '" font-family="Instrument Sans Variable, sans-serif">' + t + '</text>';
export const FOG = '<rect width="300" height="100" fill="#14100c" opacity=".86"/><rect y="100" width="100" height="100" fill="#14100c" opacity=".86"/><rect x="200" y="100" width="100" height="100" fill="#14100c" opacity=".86"/>';
