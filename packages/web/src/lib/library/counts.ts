/**
 * The Library on the Learn page (which does not load the Library itself): one entry from each section to start with,
 * and how many entries each section has. test/library.test.ts checks these against the content, so they cannot drift.
 */
export const LIB_PICKS: { path: string; name: string; what: string }[] = [
  { path: 'openings/italian-game', name: 'Italian Game', what: 'Opening' },
  { path: 'endgames/lucena', name: 'Lucena position', what: 'Endgame' },
  { path: 'checkmates/back-rank', name: 'Back rank mate', what: 'Checkmate' },
  { path: 'tactics/fork', name: 'Fork', what: 'Tactic' },
  { path: 'glossary/outpost', name: 'Outpost', what: 'Glossary' },
  { path: 'rules/castling', name: 'Castling', what: 'Rule' },
  { path: 'games/immortal-game', name: 'The Immortal Game', what: 'Famous game' },
];

export const LIB_COUNTS: Record<string, string> = {
  openings: '3,177 lines',
  endgames: '23 positions',
  checkmates: '14 patterns',
  tactics: '20 themes',
  glossary: '88 words',
  rules: '16 topics',
  games: '1851 to 1925',
};
