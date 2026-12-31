import { logEv } from './log';
import { B, appPath } from './base';
export type Mode = 'home' | 'play' | 'online' | 'bots' | 'puzzles' | 'sandbox' | 'learn' | 'today' | 'progress' | 'review' | 'analysis' | 'settings' | 'credits' | 'notfound';

export const PATH: Record<Mode, string> = {
  home: '/', play: '/play', online: '/online', bots: '/bots', puzzles: '/puzzles', sandbox: '/sandbox', learn: '/learn', today: '/today', progress: '/progress', review: '/review', analysis: '/analysis', settings: '/settings', credits: '/credits', notfound: '/404',
};

/** pages with their own sub-paths (/puzzles/storm) */
const NESTED = new Set<Mode>(['puzzles', 'learn', 'online', 'sandbox']);

function parse(path: string): { mode: Mode; sub: string } {
  const parts = path.split('/');
  const seg = parts[1] ?? '';
  if (!seg || seg === 'index.html') return { mode: 'home', sub: '' };
  const hit = (Object.keys(PATH) as Mode[]).find((m) => m !== 'home' && m !== 'notfound' && PATH[m] === '/' + seg);
  if (!hit) return { mode: 'notfound', sub: '' };
  const sub = parts.slice(2).filter(Boolean).join('/');
  return { mode: hit, sub: NESTED.has(hit) ? sub : '' };
}

class Route {
  mode = $state<Mode>('home');
  hash = $state('');
  /** the rest of the path on nested pages: 'storm', 'theme/fork' */
  sub = $state('');
  constructor() {
    // old shared links (/?fen=...) open the analysis board
    if (appPath() === '/' && new URLSearchParams(location.search).has('fen')) {
      history.replaceState(null, '', B + 'analysis' + location.search);
    }
    // the obvious address of the Library (/library, /library/openings/...) is where it lives, under Learn
    if (/^\/library(\/|$)/.test(appPath())) history.replaceState(null, '', B + 'learn' + appPath() + location.search + location.hash);
    this.read();
    addEventListener('popstate', () => this.read());
  }
  private read() {
    if (/^\/library(\/|$)/.test(appPath())) history.replaceState(null, '', B + 'learn' + appPath() + location.search + location.hash);
    const r = parse(appPath());
    this.mode = r.mode;
    this.sub = r.sub;
    this.hash = location.hash.slice(1);
  }
  go(mode: Mode, hash = '', sub = '') {
    if (mode === this.mode && hash === this.hash && sub === this.sub) return;
    history.pushState(null, '', B + PATH[mode].slice(1) + (sub ? '/' + sub : '') + (hash ? '#' + hash : ''));
    logEv('route', { to: PATH[mode] + (sub ? '/' + sub : '') + (hash ? '#' + hash : '') });
    this.mode = mode;
    this.hash = hash;
    this.sub = sub;
  }
  /** a puzzle page: puzzles('storm'), puzzles('theme/fork') */
  puzzles(sub = '') { this.go('puzzles', '', sub); }
  /** the Sandbox: sandbox('') the list, sandbox('atomic') a variant */
  sandbox(sub = '') { this.go('sandbox', '', sub); }
  /** a Learn page: learn('lesson/u1-back'), learn('drill/coords') */
  learn(sub = '') { this.go('learn', '', sub); }
  /** online play: online('') the lobby, online('K7QF2M') a game, online('K7QF2M/watch') watching one */
  online(sub = '', hash = '') { this.go('online', hash, sub); }
}

export const route = new Route();

/**
 * A link's click inside the app: a plain left click navigates without a page load; Ctrl, Cmd, Shift, Alt or the middle
 * button are left to the browser (a new tab or window), as on any site.
 */
export function linkClick(e: MouseEvent, go: () => void) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  go();
}
