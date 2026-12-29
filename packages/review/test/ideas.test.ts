import { describe, expect, it } from 'vitest';
import { flawsOf, ideasOf, mateInOne, playLine } from '../src';

/** keys of the ideas found for a move */
const keys = (fen: string, uci: string, cont: string[] = [], recapture = false) => {
  // every test position and move must be legal, so a false case cannot pass by accident
  if (playLine(fen, [uci, ...cont]).length !== cont.length + 1) throw new Error('illegal test line: ' + fen + ' ' + uci);
  return ideasOf(fen, uci, cont, { recapture }).map((i) => i.key);
};
const has = (fen: string, uci: string, key: string, cont: string[] = []) => expect(keys(fen, uci, cont)).toContain(key);
const hasNot = (fen: string, uci: string, key: string, cont: string[] = []) => expect(keys(fen, uci, cont)).not.toContain(key);

describe('mate ideas', () => {
  it('checkmate', () => {
    expect(keys('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8')).toEqual(['checkmate']);
    hasNot('6k1/5pp1/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8', 'checkmate');
  });
  it('mate threat', () => {
    const i = ideasOf('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 2 3', 'd1h5').find((x) => x.key === 'mateThreat');
    expect(i?.slots.threat).toBe('Qxf7#');
    hasNot('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 2 3', 'd1h5', 'mateThreat');
  });
  it('stops a mate threat', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';
    has(fen, 'g7g6', 'stopsMate');
    has(fen, 'd8e7', 'stopsMate');
    hasNot(fen, 'a7a6', 'stopsMate');
  });
  it('mate in one helper', () => {
    expect(mateInOne('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1')?.san).toBe('Ra8#');
    expect(mateInOne('6k1/5pp1/8/8/8/8/8/R5K1 w - - 0 1')).toBeUndefined();
  });
});

describe('tactics, checked against the line', () => {
  it('fork', () => {
    has('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5c7', 'fork', ['e8d7', 'c7a8']);
    hasNot('r2k4/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5c7', 'fork', ['d8c7']);
  });
  it('pin to the king', () => {
    has('4k3/8/2n5/3P4/8/8/8/4KB2 w - - 0 1', 'f1b5', 'pinKing', ['e8e7', 'd5c6']);
    hasNot('5k2/8/2n5/3P4/8/8/8/4KB2 w - - 0 1', 'f1b5', 'pinKing', ['f8e7', 'd5c6']);
  });
  it('skewer', () => {
    has('q3k3/8/8/8/8/8/8/4K2R w - - 0 1', 'h1h8', 'skewer', ['e8d7', 'h8a8']);
    hasNot('4k3/8/8/8/8/8/8/4K2R w - - 0 1', 'h1h8', 'skewer', ['e8d7']);
  });
  it('discovered check and double check', () => {
    has('4k3/8/8/8/4N3/8/8/K3R3 w - - 0 1', 'e4c5', 'discCheck');
    hasNot('4k3/8/8/8/4N3/8/8/K2R4 w - - 0 1', 'e4c5', 'discCheck');
    has('4k3/8/8/8/4N3/8/8/K3R3 w - - 0 1', 'e4f6', 'doubleCheck');
    hasNot('4k3/8/8/8/4N3/8/8/K3R3 w - - 0 1', 'e4c5', 'doubleCheck');
  });
  it('trapped piece', () => {
    has('4k3/8/8/R7/8/8/4K2P/7n w - - 0 1', 'a5a1', 'trapped', ['e8d7', 'a1h1']);
    hasNot('4k3/8/8/R7/8/8/4K3/7n w - - 0 1', 'a5a1', 'trapped', ['h1g3']);
  });
  it('free piece, winning material, the exchange', () => {
    has('k7/8/8/3n4/8/8/8/K2R4 w - - 0 1', 'd1d5', 'freePiece', ['a8b7']);
    const k = keys('k7/8/4p3/3n4/8/8/8/K2R4 w - - 0 1', 'd1d5', ['e6d5']);
    expect(k).not.toContain('freePiece');
    expect(k).not.toContain('wins');
    has('k7/8/4p3/3n4/4P3/8/8/K7 w - - 0 1', 'e4d5', 'wins', ['e6d5']);
    hasNot('k7/8/4p3/3n4/4P3/8/8/K7 w - - 0 1', 'e4d5', 'freePiece', ['e6d5']);
    has('k7/8/4p3/3r4/8/4N3/8/K7 w - - 0 1', 'e3d5', 'winsExchange', ['e6d5']);
  });
  it('promotion', () => {
    has('k7/4P3/8/8/8/8/8/K7 w - - 0 1', 'e7e8q', 'promotes');
    hasNot('k7/8/4P3/8/8/8/8/K7 w - - 0 1', 'e6e7', 'promotes');
  });
  it('sacrifice that mates, and a queen that is simply lost', () => {
    has('r5k1/5ppp/8/8/8/8/4RPPP/3QR1K1 w - - 0 1', 'd1d8', 'sacrificeMate', ['a8d8', 'e2e8', 'd8e8', 'e1e8']);
    const k = keys('r5k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1', 'd1d8', ['a8d8']);
    expect(k).not.toContain('sacrificeMate');
    expect(k).not.toContain('sacrifice');
  });
});

describe('threats', () => {
  it('pawn kicks a piece', () => {
    has('k7/8/8/3n4/8/4P3/8/K7 w - - 0 1', 'e3e4', 'kick');
    hasNot('k3r3/8/8/3n4/8/4P3/8/K7 w - - 0 1', 'e3e4', 'kick');
  });
  it('threat to win a piece', () => {
    has('7k/8/8/8/6b1/8/8/R5K1 w - - 0 1', 'a1a4', 'threat');
    hasNot('7k/8/8/5p2/6b1/8/8/R5K1 w - - 0 1', 'a1a4', 'threat');
  });
});

describe('defence', () => {
  it('recapture', () => {
    expect(keys('rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2', 'd8d5', ['b1c3'], true)).toContain('recapture');
    expect(keys('rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2', 'd8d5', ['b1c3'], false)).not.toContain('recapture');
  });
  it('saves an attacked piece', () => {
    has('k7/8/8/8/3n4/4P3/8/K7 b - - 0 1', 'd4b5', 'savesPiece');
    hasNot('k7/8/8/8/3n4/8/8/K7 b - - 0 1', 'd4b5', 'savesPiece');
  });
  it('defends a piece', () => {
    has('k3r3/8/8/8/4N3/8/3P4/K7 w - - 0 1', 'd2d3', 'defends');
    hasNot('k3r3/8/8/8/4N3/8/P2P4/K7 w - - 0 1', 'a2a3', 'defends');
  });
  it('removes the attacker', () => {
    has('k7/8/3n4/1B6/8/8/8/K2R4 w - - 0 1', 'd1d6', 'removesAttacker');
    hasNot('k7/8/3n4/8/8/8/8/K2R4 w - - 0 1', 'd1d6', 'removesAttacker');
  });
  it('out of check: step, block, take', () => {
    has('k7/8/8/8/8/8/8/K6r w - - 0 1', 'a1b2', 'escapesCheck');
    has('k7/8/8/8/8/8/1R6/K6r w - - 0 1', 'b2b1', 'blocksCheck');
    has('k7/8/8/8/8/8/7R/K6r w - - 0 1', 'h2h1', 'takesChecker');
    hasNot('k7/8/8/8/8/8/7R/K7 w - - 0 1', 'h2h1', 'takesChecker');
  });
});

describe('positional ideas', () => {
  it('castles, and castles opposite', () => {
    has('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', 'e1g1', 'castles');
    has('2kr3r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQ - 0 1', 'e1g1', 'castlesOpposite');
    hasNot('2kr3r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQ - 0 1', 'e1c1', 'castlesOpposite');
  });
  it('develops', () => {
    has('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'g1f3', 'develops');
    hasNot('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'a2a3', 'develops');
  });
  it('prepares castling', () => {
    has('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 'f1c4', 'preparesCastle');
    hasNot('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 'd2d3', 'preparesCastle');
  });
  it('centre and the fight for it', () => {
    has('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e4', 'centre');
    hasNot('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'a2a4', 'centre');
    has('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'c2c4', 'fightsCentre');
    hasNot('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'h2h4', 'fightsCentre');
  });
  it('fianchetto', () => {
    has('rnbqkbnr/pppppppp/8/8/8/6P1/PPPPPP1P/RNBQKBNR w KQkq - 0 1', 'f1g2', 'fianchetto');
    hasNot('rnbqkbnr/pppppppp/8/8/8/6P1/PPPPPP1P/RNBQKBNR w KQkq - 0 1', 'f1h3', 'fianchetto');
  });
  it('outpost', () => {
    has('4k3/pp3ppp/8/8/4P3/2N5/PP3PPP/4K3 w - - 0 1', 'c3d5', 'outpost');
    hasNot('4k3/ppp2ppp/8/8/4P3/2N5/PP3PPP/4K3 w - - 0 1', 'c3d5', 'outpost');
  });
  it('open and half-open files, doubled rooks, seventh rank', () => {
    has('6k1/pp4pp/8/8/8/8/PP4PP/4RK2 w - - 0 1', 'e1d1', 'openFile');
    has('6k1/pp4pp/3p4/8/8/8/PP4PP/4RK2 w - - 0 1', 'e1d1', 'halfOpen');
    const k = keys('6k1/pp4pp/8/8/8/8/PP1P2PP/4RK2 w - - 0 1', 'e1d1');
    expect(k).not.toContain('openFile');
    expect(k).not.toContain('halfOpen');
    has('k7/8/8/8/8/8/3R4/K4R2 w - - 0 1', 'f1d1', 'doublesRooks');
    hasNot('k7/8/8/8/8/8/3R4/K4R2 w - - 0 1', 'f1e1', 'doublesRooks');
    has('6k1/pp3ppp/8/8/8/8/8/3RK3 w - - 0 1', 'd1d7', 'rookSeventh');
    hasNot('8/8/8/8/6k1/8/8/3RK3 w - - 0 1', 'd1d7', 'rookSeventh');
  });
  it('connects the rooks', () => {
    has('4k3/8/8/8/8/8/8/R2Q1RK1 w - - 0 1', 'd1d3', 'connectsRooks');
    hasNot('4k3/8/8/8/8/8/8/R2Q1RK1 w - - 0 1', 'd1c1', 'connectsRooks');
  });
  it('passed pawns', () => {
    has('k7/8/8/3p4/4P3/8/8/K7 w - - 0 20', 'e4d5', 'makesPassed');
    hasNot('k7/2p5/8/3p4/4P3/8/8/K7 w - - 0 20', 'e4d5', 'makesPassed');
    has('k7/8/8/8/3P4/8/8/K7 w - - 0 30', 'd4d5', 'pushesPassed');
    has('k7/8/8/3P4/8/8/8/K7 w - - 0 30', 'd5d6', 'pushesPassedNear');
    hasNot('k7/2p5/8/8/3P4/8/8/K7 w - - 0 30', 'd4d5', 'pushesPassed');
  });
  it('opposition and the active king', () => {
    has('8/8/3k4/8/8/3K4/3P4/8 w - - 0 1', 'd3d4', 'opposition');
    hasNot('8/8/3k4/8/8/3K4/3P4/8 w - - 0 1', 'd3c4', 'opposition');
    has('8/8/8/8/8/8/k7/6K1 w - - 0 1', 'g1f2', 'kingActive');
    hasNot('8/8/8/8/8/8/k7/6K1 w - - 0 1', 'g1h1', 'kingActive');
  });
  it('luft', () => {
    has('r5k1/5ppp/8/8/8/8/5PPP/6K1 w - - 0 20', 'h2h3', 'luft');
    hasNot('r5k1/5ppp/8/8/8/7P/5PP1/6K1 w - - 0 20', 'g2g3', 'luft');
  });
  it('trades, and trades when ahead', () => {
    has('1k6/8/4p3/3n4/8/4N3/8/K7 w - - 0 1', 'e3d5', 'trade', ['e6d5']);
    has('1k6/8/4p3/3n4/8/4N3/8/K6R w - - 0 1', 'e3d5', 'tradeAhead', ['e6d5']);
    hasNot('1k6/8/4p3/3n4/8/4N3/8/K7 w - - 0 1', 'e3d5', 'tradeAhead', ['e6d5']);
  });
  it('small facts: check, retreat, space', () => {
    has('k7/8/8/8/8/8/8/K6R w - - 0 1', 'h1h8', 'check');
    hasNot('k7/8/8/8/8/8/8/K6R w - - 0 1', 'h1h7', 'check');
    has('k7/8/8/4N3/8/8/8/K7 w - - 0 1', 'e5f3', 'retreat');
    has('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1', 'e4e5', 'space');
    hasNot('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e3', 'space');
  });
});

describe('flaws', () => {
  it('weakens the king', () => {
    expect(flawsOf('r2q2k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 20', 'g2g4').map((f) => f.key)).toContain('weakensKing');
    expect(flawsOf('r2q2k1/5ppp/8/8/8/8/P4PPP/3Q2K1 w - - 0 20', 'a2a3')).toEqual([]);
  });
  it('gives up castling', () => {
    expect(flawsOf('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1f1').map((f) => f.key)).toEqual(['givesUpCastling']);
    const side = flawsOf('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'h1g1');
    expect(side[0]?.key).toBe('givesUpCastlingSide');
    expect(side[0]?.slots.wing).toBe('kingside');
    expect(flawsOf('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1g1')).toEqual([]);
  });
});
