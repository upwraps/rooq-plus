import { describe, expect, it } from 'vitest';
import { gamesToPgn, pgnFileName } from '../src/lib/pgnfile';
import { parsePgn } from '@rooq/rules';

const g1 = '[Event "Rooq"]\n[Date "2026.12.29"]\n[White "Ana"]\n[Black "Bot 1200"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';
const g2 = '[Event "Rooq"]\n[White "?"]\n[Black "?"]\n[Result "*"]\n\n1. d4 *';

describe('PGN files', () => {
  it('puts every game in one file, oldest first, and it reads back', () => {
    const text = gamesToPgn([{ pgn: g2, at: 2 }, { pgn: g1, at: 1 }, { pgn: '  ', at: 3 }]);
    expect(text.indexOf('Ana')).toBeLessThan(text.indexOf('1. d4'));
    expect(text.endsWith('\n')).toBe(true);
    const games = parsePgn(text);
    expect(games).toHaveLength(2);
  });
  it('an empty history makes an empty file', () => {
    expect(gamesToPgn([])).toBe('\n');
  });
  it('names the file after the players and date', () => {
    expect(pgnFileName(g1)).toBe('Ana-vs-Bot-1200-2026-12-29.pgn');
    expect(pgnFileName(g2)).toBe('rooq-game.pgn');
    expect(pgnFileName('[White "a/b:c"]\n[Date "2026.??.??"]')).toBe('a-b-c.pgn');
  });
});
