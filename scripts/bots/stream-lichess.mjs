// Reads a lichess CC0 monthly PGN dump on stdin and writes bot data to OUT_DIR:
//   books.json      opening continuations per rating band and colour (rapid + classical games)
//   timing.json     think-time histograms per band, speed and phase, from %clk comments
//   positions.json  sampled positions per band (move list so far + the human's move), rapid + classical
// Usage: curl -s URL | zstdcat | node --max-old-space-size=12000 scripts/bots/stream-lichess.mjs OUT_DIR MAX_GAMES
import { createInterface } from 'node:readline';
import { writeFileSync, mkdirSync } from 'node:fs';

const [outDir, maxArg] = process.argv.slice(2);
const MAX = Number(maxArg ?? 3_000_000);
mkdirSync(outDir, { recursive: true });
const BANDS = []; for (let b = 400; b <= 2200; b += 100) BANDS.push(b);
const bandOf = (r) => { const b = Math.round(r / 100) * 100; return b >= 400 && b <= 2200 ? b : b < 400 && r >= 350 ? 400 : b > 2200 && r < 2300 ? 2200 : 0; };
const BOOK_PLIES = 16;
const books = new Map(); // band -> Map(prefix -> Map(san -> n))  (prefix = moves before, joined by ' '; side to move = the band's player)
for (const b of BANDS) books.set(b, new Map());
const HBINS = 100, HMIN = -9, HSTEP = 0.1; // log(spent / clock before)
const timing = {}; // band|speed|phase -> { n, hist[], spentHist[] }
const SAMPLE = 900;
const samples = new Map(BANDS.map((b) => [b, []]));
const seen = new Map(BANDS.map((b) => [b, 0]));
const gamesPerBand = new Map(BANDS.map((b) => [b, 0]));

function speedOf(tc) {
  const m = /^(\d+)\+(\d+)$/.exec(tc);
  if (!m) return null;
  const base = +m[1], inc = +m[2];
  const est = base + 40 * inc;
  return { base, inc, speed: est < 180 ? 'bullet' : est < 480 ? 'blitz' : est < 1500 ? 'rapid' : 'classical' };
}
function clkSec(s) { const p = s.split(':').map(Number); return p[0] * 3600 + p[1] * 60 + p[2]; }

function addBook(band, prefix, san) {
  const t = books.get(band);
  let m = t.get(prefix);
  if (!m) { m = new Map(); t.set(prefix, m); }
  m.set(san, (m.get(san) ?? 0) + 1);
}
function prune() {
  for (const t of books.values()) for (const [k, m] of t) {
    let tot = 0; for (const v of m.values()) tot += v;
    if (tot < 2 && k.split(' ').length > 4) t.delete(k);
  }
}
function addTime(band, speed, phase, logr) {
  const key = band + '|' + speed + '|' + phase;
  let t = timing[key];
  if (!t) t = timing[key] = { n: 0, hist: new Array(HBINS).fill(0) };
  t.n++;
  const i = Math.max(0, Math.min(HBINS - 1, Math.floor((logr - HMIN) / HSTEP)));
  t.hist[i]++;
}

let headers = {};
let games = 0, used = 0;
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
const t0 = Date.now();
for await (const line of rl) {
  if (line.startsWith('[')) {
    const m = /^\[(\w+) "(.*)"\]$/.exec(line);
    if (m) headers[m[1]] = m[2];
    continue;
  }
  if (!line.startsWith('1.')) continue;
  games++;
  const h = headers; headers = {};
  if (games % 200000 === 0) { prune(); process.stderr.write(games + ' games, ' + used + ' used, ' + ((Date.now() - t0) / 1000).toFixed(0) + 's\n'); }
  if (games > MAX) break;
  if (!/^Rated (Blitz|Rapid|Classical) game/.test(h.Event ?? '')) continue;
  if (h.Variant && h.Variant !== 'Standard') continue;
  const sp = speedOf(h.TimeControl ?? '');
  if (!sp || sp.speed === 'bullet') continue;
  const we = +h.WhiteElo, be = +h.BlackElo;
  if (!we || !be) continue;
  const wb = bandOf(we), bb = bandOf(be);
  if (!wb && !bb) continue;
  // movetext: "1. e4 { [%clk 0:10:00] } 1... e5 { [%clk 0:10:00] } 2. Nf3 ..."
  const sans = [], clks = [];
  const re = /(?:\d+\.(?:\.\.)?\s+)?([NBRQKa-hO][^\s{}]*?)[?!]*\s+(?:\{([^}]*)\})?/g;
  let mm;
  while ((mm = re.exec(line))) {
    const san = mm[1];
    if (/^(1-0|0-1|1\/2-1\/2)$/.test(san)) break;
    sans.push(san.replace(/[?!]+$/, ''));
    const c = mm[2] ? /%clk (\d+:\d+:\d+)/.exec(mm[2]) : null;
    clks.push(c ? clkSec(c[1]) : NaN);
  }
  if (sans.length < 2) continue;
  used++;
  const slowPool = sp.speed !== 'blitz';
  for (const [band, side] of [[wb, 0], [bb, 1]]) {
    if (!band) continue;
    if (slowPool) gamesPerBand.set(band, gamesPerBand.get(band) + 1);
    // books (rapid + classical)
    if (slowPool) for (let p = side; p < Math.min(BOOK_PLIES, sans.length); p += 2) addBook(band, sans.slice(0, p).join(' '), sans[p]);
    // timing (all speeds): spent = previous own clock - this clock + increment
    let prev = sp.base;
    for (let p = side; p < sans.length; p += 2) {
      const c = clks[p];
      if (!Number.isFinite(c)) break;
      const spent = prev - c + sp.inc;
      if (prev > 0 && spent >= 0 && p >= 2) addTime(band, sp.speed, p < 20 ? 'open' : 'mid', Math.log(Math.max(spent, 0.05) / prev));
      prev = c;
    }
    // sampled positions (rapid + classical), one per game per side, reservoir sampling
    if (slowPool && sans.length > 14) {
      const lo = 10 + side, hi = Math.min(sans.length - 1, 90);
      if (hi > lo) {
        let p = lo + 2 * Math.floor(Math.random() * ((hi - lo) / 2 + 1));
        if (p > hi) p -= 2;
        const s = { moves: sans.slice(0, p).join(' '), human: sans[p], ply: p, elo: side ? be : we, opp: side ? we : be, clk: clks[p - 2] ?? null, tc: h.TimeControl };
        const arr = samples.get(band); const k = seen.get(band) + 1; seen.set(band, k);
        if (arr.length < SAMPLE) arr.push(s); else { const j = Math.floor(Math.random() * k); if (j < SAMPLE) arr[j] = s; }
      }
    }
  }
}
prune();
// books: keep continuations played 3+ times and 1%+ of the node; nodes with 8+ games
const outBooks = {};
for (const [band, t] of books) {
  const o = {};
  for (const [k, m] of t) {
    let tot = 0; for (const v of m.values()) tot += v;
    if (tot < 8) continue;
    const kept = [...m].filter(([, v]) => v >= 3 && v / tot >= 0.01).sort((a, b) => b[1] - a[1]);
    if (kept.length) o[k] = kept.map(([s, v]) => s + ' ' + v).join(',');
  }
  outBooks[band] = o;
}
writeFileSync(outDir + '/books.json', JSON.stringify(outBooks));
writeFileSync(outDir + '/timing.json', JSON.stringify({ HMIN, HSTEP, timing }));
writeFileSync(outDir + '/positions.json', JSON.stringify(Object.fromEntries(samples)));
writeFileSync(outDir + '/meta.json', JSON.stringify({ games, used, gamesPerBand: Object.fromEntries(gamesPerBand), seen: Object.fromEntries(seen), source: process.env.SRC ?? '' }, null, 1));
console.log('done', games, used, JSON.stringify(Object.fromEntries(gamesPerBand)));
process.exit(0);
