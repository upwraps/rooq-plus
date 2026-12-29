/** Open a puzzle on the analysis board: its position, the move that set it up and the solution as the main line. */
import { lineSan, playLine } from '@rooq/review';
import { analysis } from '../analysis.svelte';
import { route } from '../route.svelte';
import type { Puzzle } from './data';
import { mainTheme, themeName } from './themes';

export function analyse(p: Puzzle, color: 'white' | 'black', back: string | { label: string; key: string; mode?: 'learn' | 'today' } = '') {
  const steps = playLine(p.fen, p.moves, false, 40);
  const f = p.fen.split(' ');
  const startPly = (Math.max(1, +f[5] || 1) - 1) * 2 + (f[1] === 'w' ? 1 : 2);
  const th = mainTheme(p.themes);
  const name = p.id.startsWith('g') ? 'Puzzle from your game' : p.id.startsWith('l') && !p.rating ? 'Lesson position' : (th ? themeName(th) + ' puzzle' : 'Puzzle') + (p.rating ? ', rated ' + p.rating : '');
  const pgn = '[Event "' + name + '"]\n[SetUp "1"]\n[FEN "' + p.fen + '"]\n\n' + lineSan(steps, startPly).replace(/\u2026/g, '...') + ' *\n';
  const r = analysis.load(pgn);
  if (!r.ok) return;
  analysis.orientation = color;
  analysis.backTo = typeof back === 'string' ? { label: 'Back to puzzles', key: back } : back;
  if (p.start) analysis.next();
  route.go('analysis');
}
