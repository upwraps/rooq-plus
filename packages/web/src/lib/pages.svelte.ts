import type { Component } from 'svelte';
import type { Mode } from './route.svelte';

/**
 * A page or panel loaded on first use, so the first load only carries the shell and the page it opens on.
 * main.ts waits for what the first page needs before mounting (nothing pops in), and every other part is fetched
 * after the first paint in idle time, so moving between pages never waits on the network.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export class Lazy<T = Component<any>> {
  c = $state.raw<T | null>(null);
  private p: Promise<T> | null = null;
  constructor(private f: () => Promise<{ default: T }>) {}
  load(): Promise<T> {
    return (this.p ??= this.f().then((m) => (this.c = m.default), (e) => { this.p = null; throw e; }));
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lz = <T = Component<any>>(f: () => Promise<{ default: T }>) => new Lazy<T>(f);

export const pages = {
  play: lz(() => import('./Play.svelte')),
  online: lz(() => import('./online/Online.svelte')),
  bots: lz(() => import('./Bots.svelte')),
  puzzles: lz(() => import('./puzzles/Puzzles.svelte')),
  sandbox: lz(() => import('./sandbox/Sandbox.svelte')),
  learn: lz(() => import('./learn/Learn.svelte')),
  today: lz(() => import('./loop/Today.svelte')),
  progress: lz(() => import('./loop/Progress.svelte')),
  settings: lz(() => import('./SettingsPage.svelte')),
  credits: lz(() => import('./Credits.svelte')),
};

/** the analysis and review screen's panels, and the sheets */
export const parts = {
  library: lz(() => import('./library/Library.svelte')),
  reviewImport: lz(() => import('./ReviewImport.svelte')),
  importSheet: lz(() => import('./ImportSheet.svelte')),
  looksSheet: lz(() => import('./LooksSheet.svelte')),
  reviewHead: lz(() => import('./ReviewHead.svelte')),
  evalGraph: lz(() => import('./EvalGraph.svelte')),
  coach: lz(() => import('./CoachCard.svelte')),
  engineLines: lz(() => import('./EngineLines.svelte')),
  nextMoves: lz(() => import('./library/NextMoves.svelte')),
  editBoard: lz(() => import('./EditBoard.svelte')),
  editSpares: lz(() => import('./EditSpares.svelte')),
  editPanel: lz(() => import('./EditPanel.svelte')),
};

/** what a page needs before it can show (the board editor's parts load when it opens, or with the rest after the first paint) */
export function needs(mode: Mode, sub = '', editing = false): Lazy[] {
  const edit = editing ? [parts.editBoard, parts.editSpares, parts.editPanel] : [];
  if (mode === 'review') return [parts.reviewHead, parts.evalGraph, parts.coach, parts.reviewImport, ...edit];
  if (mode === 'analysis') return [parts.engineLines, parts.nextMoves, ...edit];
  if (mode === 'learn' && /^library(\/|$)/.test(sub)) return [pages.learn, parts.library];
  return mode in pages ? [pages[mode as keyof typeof pages]] : [];
}

/** load what a page needs; a part that cannot load (an old tab after a new deploy) reloads the page once */
export function ready(mode: Mode, sub = '', editing = false): Promise<unknown> {
  return Promise.all(needs(mode, sub, editing).map((l) => l.load())).then(() => {
    try { sessionStorage.removeItem('rooq.reloaded'); } catch { /* storage blocked */ }
  }, () => staleReload());
}

function staleReload() {
  try {
    if (sessionStorage.getItem('rooq.reloaded') === location.pathname) return;
    sessionStorage.setItem('rooq.reloaded', location.pathname);
  } catch { return; }
  location.reload();
}

/** after the first paint: everything else, one part per idle slot, so no long task and no network wait later */
export function prefetchAll() {
  const all: Lazy[] = [...Object.values(pages), ...Object.values(parts)];
  const idle = (f: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 200));
  const next = () => {
    const l = all.shift();
    if (!l) return;
    void l.load().catch(() => undefined).then(() => idle(next));
  };
  idle(next);
}
