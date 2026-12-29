import { describe, expect, it } from 'vitest';
import { positionProblem } from '../src/lib/legalpos';

describe('positionProblem (nothing Stockfish cannot take reaches it)', () => {
  it('accepts the start and a normal position', () => {
    expect(positionProblem('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe('');
    expect(positionProblem('8/8/4k3/8/8/4K3/4P3/8 w - - 0 1')).toBe('');
  });
  it('says what is wrong, in one short line', () => {
    // Sayer's case: three rows of black pawns
    expect(positionProblem('4k3/pppppppp/pppppppp/pppppppp/8/8/8/4K3 w - - 0 1')).toBe('Black has 24 pawns (max 8).');
    expect(positionProblem('4k3/8/8/8/8/8/8/8 w - - 0 1')).toBe('White has no king (exactly one).');
    expect(positionProblem('4k3/8/8/8/8/8/8/K3K3 w - - 0 1')).toBe('White has 2 kings (exactly one).');
    expect(positionProblem('P3k3/8/8/8/8/8/8/4K3 w - - 0 1')).toBe('Pawns cannot stand on the first or last rank.');
    expect(positionProblem('4k3/8/8/8/8/8/8/QQQQKQQQ w - - 0 1')).toBe('');
    expect(positionProblem('qqqqkqqq/qqqqqqqq/qq6/8/8/8/8/4K3 w - - 0 1')).toBe('Black has 18 pieces (max 16).');
    // White to move, Black in check: impossible
    expect(positionProblem('4k3/8/8/8/8/8/8/4K2R w - - 0 1').length).toBe(0);
    expect(positionProblem('4k2R/8/8/8/8/8/8/4K3 w - - 0 1')).toBe('Black is in check, but it is not their move.');
  });
});
