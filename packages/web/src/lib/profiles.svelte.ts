/**
 * Profile pictures, titles and countries of players in imported games: Chess.com's public API
 * (/pub/player/{name}: avatar, title, country) and Lichess's (/api/user/{name}: title, flair, flag; Lichess has no
 * profile pictures, so its flair emoji stands in). Fetched once per name and kept for a week; initials otherwise.
 */
export type Site = 'chess.com' | 'lichess';
export interface Profile { avatar?: string; flair?: string; title?: string; country?: string; at: number; /** the site did not answer: asked again sooner */ failed?: boolean }

const KEY = 'rooq.profiles.v1';
const WEEK = 7 * 86_400_000;
/** a failed lookup (offline, a block, a rate limit) is tried again after this, not a week later */
const RETRY = 10 * 60_000;
const MAX = 300;

function load(): Record<string, Profile> {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}

/** the site a game came from, from its PGN headers (Site, Link) */
export function siteOf(headers: { get(k: string): string | undefined } | Map<string, string>): Site | undefined {
  const s = ((headers.get('Site') ?? '') + ' ' + (headers.get('Link') ?? '')).toLowerCase();
  if (s.includes('chess.com')) return 'chess.com';
  if (s.includes('lichess')) return 'lichess';
  return undefined;
}

/** "US" -> the flag emoji */
export function flagOf(cc: string | undefined): string {
  if (!cc || !/^[A-Za-z]{2}$/.test(cc)) return '';
  return String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

class Profiles {
  map = $state<Record<string, Profile>>(load());
  private pending = new Set<string>();

  /** what is known now (reactive); asks the site once when it is missing or a week old */
  get(site: Site | undefined, name: string | undefined): Profile | undefined {
    if (!site || !name || name === '?' || !/^[A-Za-z0-9_-]{2,30}$/.test(name)) return undefined;
    const k = site + ':' + name.toLowerCase();
    const p = this.map[k];
    if (!p || Date.now() - p.at > (p.failed ? RETRY : WEEK)) void this.fetch(site, name, k);
    return p;
  }

  private async fetch(site: Site, name: string, k: string) {
    if (this.pending.has(k)) return;
    this.pending.add(k);
    let p: Profile = { at: Date.now(), failed: true };
    try {
      if (site === 'chess.com') {
        const r = await fetch('https://api.chess.com/pub/player/' + encodeURIComponent(name.toLowerCase()));
        if (r.status === 404) p = { at: Date.now() };
        if (r.ok) {
          const j = (await r.json()) as { avatar?: string; title?: string; country?: string };
          p = { at: Date.now(), avatar: typeof j.avatar === 'string' && j.avatar.startsWith('https://') ? j.avatar : undefined, title: j.title, country: j.country?.split('/').pop() };
        }
      } else {
        const r = await fetch('https://lichess.org/api/user/' + encodeURIComponent(name));
        if (r.status === 404) p = { at: Date.now() };
        if (r.ok) {
          const j = (await r.json()) as { title?: string; flair?: string; profile?: { flag?: string } };
          const flair = typeof j.flair === 'string' && /^[a-z0-9.-]+$/.test(j.flair) ? 'https://lichess1.org/assets/flair/img/' + j.flair + '.webp' : undefined;
          p = { at: Date.now(), flair, title: j.title, country: j.profile?.flag && /^[A-Z]{2}$/.test(j.profile.flag) ? j.profile.flag : undefined };
        }
      }
    } catch { /* offline or blocked: initials, and try again next week */ }
    this.pending.delete(k);
    const next = { ...this.map, [k]: p };
    const keys = Object.keys(next);
    if (keys.length > MAX) for (const x of keys.sort((a, b) => next[a].at - next[b].at).slice(0, keys.length - MAX)) delete next[x];
    this.map = next;
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* full */ }
  }
}

export const profiles = new Profiles();
