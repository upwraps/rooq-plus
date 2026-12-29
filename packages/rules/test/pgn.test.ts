import { describe, expect, it } from 'vitest';
import { makePgn, mainline, parsePgn, Position } from '../src';

const SAMPLE = `[Event "Casual"]
[Site "?"]
[Date "2026.11.17"]
[Round "-"]
[White "Ada"]
[Black "Bo"]
[Result "1-0"]

{Opening comment} 1. e4 e5 2. Nf3 {Develops} Nc6 (2... d6 3. d4 $1 (3. Bc4 Be7) exd4) 3. Bb5!? a6
4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 1-0
`;

describe('PGN', () => {
  it('reads tags, moves, comments, NAGs and variations', () => {
    const [g] = parsePgn(SAMPLE);
    expect(g.errors).toEqual([]);
    expect(g.headers.get('White')).toBe('Ada');
    const line = mainline(g);
    expect(line.length).toBe(20);
    expect(line[19].san).toBe('Nbd7');
    expect(g.root.comments).toEqual(['Opening comment']);
    expect(line[2].comments).toEqual(['Develops']);
    expect(line[4].nags).toEqual([5]);
    const alt = line[2].children[1];
    expect(alt.san).toBe('d6');
    expect(alt.children[0].san).toBe('d4');
    expect(alt.children[0].nags).toEqual([1]);
    expect(alt.children[1].san).toBe('Bc4');
    expect(alt.children[0].children[0].san).toBe('exd4');
  });

  it('writes PGN that reads back to the same tree', () => {
    const [g] = parsePgn(SAMPLE);
    const text = makePgn(g);
    expect(text.replace(/\s+/g, ' ')).toContain('2... d6 3. d4 $1 (3. Bc4 Be7) 3... exd4)');
    const [again] = parsePgn(text);
    expect(makePgn(again)).toBe(text);
  });

  it('reads several games, glued numbers, results and junk', () => {
    const text = '[White "a"]\n\n1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6 4.Qxf7# 1-0\n\n[White "b"]\n\n1. d4 1/2-1/2\n';
    const games = parsePgn(text);
    expect(games.length).toBe(2);
    const last = mainline(games[0]).at(-1)!;
    expect(last.san).toBe('Qxf7#');
    expect(Position.fromFen(last.fen).isCheckmate()).toBe(true);
    expect(games[1].headers.get('Result')).toBe('1/2-1/2');
  });

  it('reads bare movetext with no tags', () => {
    const [g] = parsePgn('1. e4 c5 2. Nf3 d6 *');
    expect(mainline(g).map((n) => n.san)).toEqual(['e4', 'c5', 'Nf3', 'd6']);
  });

  it('stops a line at an illegal move and reports it', () => {
    const [g] = parsePgn('1. e4 e5 2. Ke3 Nc6 *');
    expect(mainline(g).length).toBe(2);
    expect(g.errors[0]).toMatch(/2\. Ke3/);
  });

  it('reads FEN set-ups and Chess960 games', () => {
    const [g] = parsePgn(`[Variant "Chess960"]
[SetUp "1"]
[FEN "7k/8/8/8/8/8/8/RK2R3 w EA - 0 1"]

1. O-O Kg8 2. Rfe1 *`);
    expect(g.errors).toEqual([]);
    expect(g.chess960).toBe(true);
    const [m1, , m3] = mainline(g);
    expect(m1.san).toBe('O-O');
    expect(m1.uci).toBe('b1e1');
    expect(m1.fen.split(' ')[0]).toBe('7k/8/8/8/8/8/8/R4RK1');
    expect(m3.san).toBe('Rfe1');
  });

  it('standard castling UCI is the king step', () => {
    const [g] = parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O *');
    expect(mainline(g)[6].uci).toBe('e1g1');
  });
});
