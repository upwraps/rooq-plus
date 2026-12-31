import { B } from './base';
/** Import games by username: chess.com PubAPI and the lichess game export API, both public and CORS-open. */

export interface GameItem {
  id: string;
  site: 'chess.com' | 'lichess';
  white: string;
  black: string;
  whiteRating?: number;
  blackRating?: number;
  /** "1-0", "0-1", "1/2-1/2" */
  result: string;
  speed: string;
  date: number;
  pgn: string;
  /** colour of the searched player */
  you?: 'white' | 'black';
}

export class ImportError extends Error {}

/** Remove clock and eval commands (and comments left empty) from imported PGN. */
export function cleanPgn(pgn: string): string {
  return pgn
    .replace(/\{([^}]*)\}/g, (_, body: string) => {
      const t = body.replace(/\[%[^\]]*\]/g, '').trim();
      return t ? '{ ' + t + ' }' : '';
    })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/ {2,}/g, ' ');
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

async function get(url: string, init?: RequestInit): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(url, init);
  } catch {
    throw new ImportError('Could not connect. Check the connection and try again.');
  }
  return r;
}

export type ImportSite = 'chess.com' | 'lichess';
const IMPORT_KEY = 'rooq.import.v1';
type Saved = { tab?: string; chesscom?: string; lichess?: string; last?: { site: ImportSite; user: string; games: GameItem[] } };
function readSaved(): Saved {
  try { return JSON.parse(localStorage.getItem(IMPORT_KEY) ?? '{}') ?? {}; } catch { return {}; }
}
/** The username last searched on a site. */
export function savedImportUser(site: ImportSite): string {
  const s = readSaved();
  return (site === 'lichess' ? s.lichess : s.chesscom) ?? '';
}
export function saveImportUser(site: ImportSite, user: string) {
  const s = readSaved();
  if (site === 'lichess') s.lichess = user; else s.chesscom = user;
  s.tab = site;
  try { localStorage.setItem(IMPORT_KEY, JSON.stringify(s)); } catch { /* ignore */ }
}
/** Keep the newest games of the last search, for the home page. */
export function rememberImports(site: ImportSite, user: string, games: GameItem[]) {
  const s = readSaved();
  s.last = { site, user, games: games.slice(0, 6) };
  try { localStorage.setItem(IMPORT_KEY, JSON.stringify(s)); } catch { /* full */ }
}
export function lastImports(site: ImportSite): GameItem[] {
  const l = readSaved().last;
  return l && l.site === site && l.user.toLowerCase() === savedImportUser(site).toLowerCase() ? l.games : [];
}

export async function chesscomGames(user: string, max = 40): Promise<GameItem[]> {
  const u = user.trim().toLowerCase();
  if (!/^[a-z0-9_-]{2,30}$/.test(u)) throw new ImportError('That is not a chess.com username.');
  const r = await get(`https://api.chess.com/pub/player/${encodeURIComponent(u)}/games/archives`);
  if (r.status === 404) throw new ImportError(`No chess.com player called ${user.trim()}.`);
  if (!r.ok) throw new ImportError(`chess.com answered ${r.status}. Try again in a minute.`);
  const { archives = [] } = (await r.json()) as { archives?: string[] };
  const out: GameItem[] = [];
  for (const url of archives.slice().reverse().slice(0, 3)) {
    const a = await get(url);
    if (!a.ok) break;
    const { games = [] } = (await a.json()) as { games?: ChesscomGame[] };
    for (const g of games.slice().reverse()) {
      if (!g.pgn || (g.rules !== 'chess' && g.rules !== 'chess960')) continue;
      out.push({
        id: g.uuid ?? g.url ?? String(g.end_time),
        site: 'chess.com',
        white: g.white.username,
        black: g.black.username,
        whiteRating: g.white.rating,
        blackRating: g.black.rating,
        result: g.white.result === 'win' ? '1-0' : g.black.result === 'win' ? '0-1' : '1/2-1/2',
        speed: g.time_class ?? '',
        date: (g.end_time ?? 0) * 1000,
        pgn: g.pgn,
        you: same(g.white.username, u) ? 'white' : same(g.black.username, u) ? 'black' : undefined,
      });
      if (out.length >= max) return out;
    }
  }
  return out;
}

interface ChesscomGame {
  url?: string;
  uuid?: string;
  pgn?: string;
  rules?: string;
  time_class?: string;
  end_time?: number;
  white: { username: string; rating?: number; result?: string };
  black: { username: string; rating?: number; result?: string };
}

interface LichessGame {
  id: string;
  variant?: string;
  speed?: string;
  createdAt?: number;
  lastMoveAt?: number;
  winner?: 'white' | 'black';
  status?: string;
  players: { white: LichessPlayer; black: LichessPlayer };
  pgn?: string;
}
interface LichessPlayer { user?: { name: string }; rating?: number; aiLevel?: number }

const lname = (p: LichessPlayer) => p.user?.name ?? (p.aiLevel ? `Stockfish level ${p.aiLevel}` : 'Anonymous');

/** Whether a lichess account exists: true, false, 'closed', or undefined when lichess could not say. */
async function lichessUser(u: string): Promise<boolean | 'closed' | undefined> {
  try {
    const r = await fetch(`https://lichess.org/api/user/${encodeURIComponent(u)}`, { headers: { Accept: 'application/json' } });
    if (r.status === 404) return false;
    if (!r.ok) return undefined;
    const j = (await r.json()) as { disabled?: boolean; tosViolation?: boolean };
    return j.disabled ? 'closed' : true;
  } catch { return undefined; }
}

export async function lichessGames(user: string, max = 40): Promise<GameItem[]> {
  const u = user.trim();
  if (!/^[A-Za-z0-9_-]{2,30}$/.test(u)) throw new ImportError('That is not a lichess username.');
  const url = `https://lichess.org/api/games/user/${encodeURIComponent(u)}?max=${max}&pgnInJson=true&clocks=false&evals=false&opening=false&literate=false`;
  // lichess's games export answers 404 to some browsers (headless ones) even for real players, so a 404 there does
  // not say the player is missing: the user endpoint says that, and Rooq's own fetch (functions/api/lichess) gets the games
  let r: Response | undefined;
  try { r = await fetch(url, { headers: { Accept: 'application/x-ndjson' } }); } catch { r = undefined; }
  if (!r || r.status === 404) {
    const exists = await lichessUser(u);
    if (exists === false) throw new ImportError(`No lichess player called ${u}.`);
    if (exists === 'closed') throw new ImportError(`The lichess account ${u} is closed.`);
    r = await get(`${B}api/lichess/games?user=${encodeURIComponent(u)}&max=${max}`);
    if (r.status === 404 && exists === undefined) throw new ImportError(`No lichess player called ${u}.`);
  }
  if (r.status === 429) throw new ImportError('lichess is limiting requests. Try again in a minute.');
  if (!r.ok) throw new ImportError(`lichess did not send the games of ${u} (it answered ${r.status}). Try again in a minute.`);
  const text = await r.text();
  const out: GameItem[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let g: LichessGame;
    try { g = JSON.parse(line); } catch { continue; }
    if (!g.pgn || !['standard', 'chess960', 'fromPosition', undefined].includes(g.variant)) continue;
    const w = lname(g.players.white), b = lname(g.players.black);
    out.push({
      id: g.id,
      site: 'lichess',
      white: w,
      black: b,
      whiteRating: g.players.white.rating,
      blackRating: g.players.black.rating,
      result: g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : g.status === 'started' ? '*' : '1/2-1/2',
      speed: g.speed ?? '',
      date: g.lastMoveAt ?? g.createdAt ?? 0,
      pgn: g.pgn,
      you: same(w, u) ? 'white' : same(b, u) ? 'black' : undefined,
    });
  }
  return out;
}

/** A lichess game link (lichess.org/abcdEFGH) to its PGN. */
export async function lichessById(text: string): Promise<string | undefined> {
  const m = /lichess\.org\/([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4})?(?:\/|\b|$)/.exec(text.trim());
  if (!m) return undefined;
  const r = await get(`https://lichess.org/game/export/${m[1]}?clocks=false&evals=false&literate=false`, { headers: { Accept: 'application/x-chess-pgn' } });
  if (!r.ok) throw new ImportError(`lichess answered ${r.status} for that game.`);
  return r.text();
}
