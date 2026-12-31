import { B } from './base';
/** The files behind each sound (src/lib/sound.ts plays them), and where the recordings come from. No imports, so tests can read it. */
export type Sound =
  | 'move' | 'capture' | 'castle' | 'check' | 'promote' | 'premove' | 'illegal'
  | 'start' | 'win' | 'lose' | 'draw' | 'end' | 'lowtime' | 'notify'
  | 'good' | 'bad' | 'solved' | 'lesson' | 'combo' | 'tick' | 'go' | 'over';
export type Recorded = 'wood' | 'crisp';

/** Where every recording comes from: Freesound, all CC0 1.0 (docs/sounds/SOURCES.md has the files each one made). */
export const SOUND_SOURCES: { id: number; title: string; author: string; url: string }[] = [
  { id: 733927, title: "Chess Pieces Move (Close)", author: 'JJTaynos', url: 'https://freesound.org/people/JJTaynos/sounds/733927/' },
  { id: 733932, title: "Chess Pieces Move (Far)", author: 'JJTaynos', url: 'https://freesound.org/people/JJTaynos/sounds/733932/' },
  { id: 733931, title: "CLOCK PRESS Far-T002", author: 'JJTaynos', url: 'https://freesound.org/people/JJTaynos/sounds/733931/' },
  { id: 366065, title: "chess pieces.wav", author: 'simone_ds', url: 'https://freesound.org/people/simone_ds/sounds/366065/' },
  { id: 629181, title: "Chess_foley.mp3", author: 'Amatsuuu', url: 'https://freesound.org/people/Amatsuuu/sounds/629181/' },
  { id: 475437, title: "Chess clock_1(mechanical).wav", author: 'o_ciz', url: 'https://freesound.org/people/o_ciz/sounds/475437/' },
  { id: 331047, title: "Kalimba (C-note)", author: 'foochie_foochie', url: 'https://freesound.org/people/foochie_foochie/sounds/331047/' },
  { id: 648960, title: "Handheld Bell", author: 'IENBA', url: 'https://freesound.org/people/IENBA/sounds/648960/' },
  { id: 255762, title: "bell-bowl G-ish.wav", author: 'Squidocto', url: 'https://freesound.org/people/Squidocto/sounds/255762/' },
];

export const BASE = B + 'sounds/v1/';
/** board sounds: in each set's own folder */
const BOARD: Partial<Record<Sound, string[]>> = {
  move: ['move-1', 'move-2', 'move-3'],
  capture: ['capture-1', 'capture-2', 'capture-3'],
  castle: ['castle'],
  check: ['check'],
  promote: ['promote'],
  premove: ['premove'],
};
/** the rest: shared by the recorded sets, in ui/ */
const UI: Partial<Record<Sound, string>> = {
  illegal: 'illegal', start: 'start', go: 'start', win: 'win', lose: 'lose', draw: 'draw', end: 'draw', over: 'draw',
  lowtime: 'lowtime', tick: 'tick', notify: 'notify', good: 'good', bad: 'bad', solved: 'solved', lesson: 'lesson', combo: 'combo',
};
export const ALL_SOUNDS = [...Object.keys(BOARD), ...Object.keys(UI)] as Sound[];
export const isRecorded = (t: string): t is Recorded => t === 'wood' || t === 'crisp';

/** the files (under /sounds/v1, without the extension) a sound picks from in a recorded set */
export function filesOf(theme: Recorded, kind: Sound): string[] {
  const b = BOARD[kind];
  if (b) return b.map((f) => theme + '/' + f);
  const u = UI[kind];
  return u ? ['ui/' + u] : [];
}
/** every file of a recorded set */
export function themeFiles(theme: Recorded): string[] {
  return [...new Set(ALL_SOUNDS.flatMap((k) => filesOf(theme, k)))];
}

/** The sound for a move in SAN. */
export function soundForSan(san: string): Sound {
  if (san.includes('#')) return 'end';
  if (san.includes('+')) return 'check';
  if (san.includes('=')) return 'promote';
  if (san.startsWith('O-O')) return 'castle';
  return san.includes('x') ? 'capture' : 'move';
}
