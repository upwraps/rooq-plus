/** Every Sandbox variant: its switches, its words and its little picture. In order, from nearly normal to chaos. */
import type { Rules } from './engine';
import { FAIRY_RULES as F } from './pieces';
import { ARROW, BOOM, CRATE, DIE, DUCK, METEOR, PORTAL, RING, TEXT, CROSS, FILL, BADGE, FOG } from './art';

export interface Variant {
  id: string;
  name: string;
  /** one line for the list */
  line: string;
  /** the rules that differ from chess, shown before the game and behind the (i) during it */
  how: string[];
  rules: Rules;
  group: string;
  /** a 3 x 3 corner of a board, top row first, and what is drawn over it (a 300 x 300 box) */
  art: string[];
  over?: string;
  /** letters in the picture that are drawn another way: a look, as in pieces.ts */
  looks?: Record<string, string>;
  /** only against the bot: two players on one screen would see each other's pieces */
  solo?: boolean;
}

export const GROUPS = ['Calm', 'New goals', 'Strange pieces', 'Fairy chess', 'Chaos'];

const chess: Rules = { start: 'normal', royal: 'check', castle: true };
const v = (group: string, id: string, name: string, line: string, how: string[], rules: Partial<Rules>, art: string[], over?: string, solo?: boolean): Variant =>
  ({ id, name, line, how, rules: { ...chess, ...rules }, group, art, over, solo });

const fv = (id: string, name: string, line: string, how: string[], rules: Partial<Rules>, art: string[], looks: Record<string, string>, over?: string): Variant =>
  ({ ...v('Fairy chess', id, name, line, how, rules, art, over), looks });

export const VARIANTS: Variant[] = [
  // ---- Calm ----
  v('Calm', 'no-castling', 'No castling', 'Kings stay in the middle', ['Nobody can castle. Everything else is normal chess.'],
    { castle: false }, ['...', 'PPP', 'K.R'], CROSS(150, 250)),
  v('Calm', 'chess960', 'Chess960', 'The back rank is shuffled', ['The back rank is shuffled, the same for both sides.', 'You can still castle: drag the king onto the rook. Both end up where they would in normal chess.'],
    { start: '960' }, ['nrk', 'ppp', '...']),
  v('Calm', 'pocket-knight', 'Pocket knight', 'A spare knight each, to drop once', ['Each side has one extra knight beside the board.', 'On any turn you can place it on an empty square instead of moving.'],
    { pocket: [0, 1, 0, 0, 0] }, ['...', '.N.', '...'], RING(150, 150)),
  v('Calm', 'torpedo', 'Torpedo pawns', 'Pawns can always move two squares', ['A pawn can move two squares from anywhere, not only from its first square.', 'En passant works against every double step.'],
    { torpedo: true }, ['...', '...', '.P.'], ARROW(150, 215, 150, 50)),
  v('Calm', 'pawn-race', 'Pawn race', 'Only kings and pawns', ['Each side has a king and eight pawns.', 'The first to promote a pawn wins. Checkmate wins too.'],
    { start: 'pawns', castle: false, promoWins: true }, ['p.p', '...', 'P.P']),
  v('Calm', 'random-armies', 'Random armies', 'Both sides get the same odd army', ['The back rank is seven random pieces and a king, the same for both sides.', 'There is no castling.'],
    { start: 'armies', castle: false }, ['...', 'PPP', 'RNQ']),
  v('Calm', 'all-queens', 'All queens', 'Seven queens each', ['Every piece on the back rank is a queen, apart from the king.', 'There is no castling.'],
    { start: 'queens', castle: false }, ['...', 'PPP', 'QQQ']),

  // ---- New goals ----
  v('New goals', 'three-check', 'Three-check', 'Give check three times to win', ['The third check you give wins the game.', 'Checkmate wins too.'],
    { checks: 3 }, ['..k', '...', 'Q..'], TEXT('3', 60, 72)),
  v('New goals', 'king-of-the-hill', 'King of the Hill', 'Get your king to the middle', ['Move your king to d4, e4, d5 or e5 and you win at once.', 'Checkmate wins too.'],
    { hill: true }, ['...', '.K.', '...'], RING(150, 150)),
  v('New goals', 'racing-kings', 'Racing Kings', 'First king to the last rank', ['Both kings race to the eighth rank. The first one there wins.', 'Nobody may give check, and nobody may move into it.', 'If White gets there first, Black has one move to get there too and draw.'],
    { start: 'racing', castle: false, race: true }, ['...', '.K.', 'k..'], FILL(0, 0, 300, 100)),
  v('New goals', 'horde', 'Horde', '36 pawns against an army', ['White has 36 pawns and no king. Black has a normal army.', 'White wins by checkmate. Black wins by taking every pawn.', 'Pawns on the first rank can also move two squares.'],
    { start: 'horde' }, ['PPP', 'PPP', 'PPP']),
  v('New goals', 'antichess', 'Antichess', 'Lose all your pieces to win', ['The first side with no pieces left, or no moves, wins.', 'If you can take something, you must.', 'The king is an ordinary piece. There is no check, and a pawn can become a king.'],
    { royal: 'none', castle: false, give: true }, ['p.p', '.P.', '...'], ARROW(150, 150, 60, 60)),
  v('New goals', 'extinction', 'Extinction', 'Wipe out one kind of piece', ['You win when the other side has none left of a kind it started with: its last knight, its queen, its king, or every pawn.', 'There is no check, so watch your king and queen yourself.'],
    { royal: 'none', extinct: true }, ['n..', '...', '..n'], CROSS(50, 50) + CROSS(250, 250)),
  v('New goals', 'light-brigade', 'Light Brigade', 'Three queens against seven knights', ['White has three queens. Black has seven knights.', 'There is no castling. Checkmate wins.'],
    { start: 'light', castle: false }, ['nnn', 'ppp', '...']),
  v('New goals', 'monster', 'Monster', 'A king and four pawns, moving twice', ['White has only a king and four pawns, but makes two moves every turn.', 'Black has a normal army and one move.', 'There is no check. Take the king to win.'],
    { start: 'monster', royal: 'capture', moves: [2, 1] }, ['...', 'PPP', '.K.'], TEXT('×2', 235, 72)),

  // ---- Strange pieces ----
  v('Strange pieces', 'amazons', 'Amazons', 'Queens also jump like knights', ['Queens can also move like a knight.'],
    { amazon: true }, ['...', '...', '.Q.'], ARROW(150, 250, 70, 70) + ARROW(150, 250, 230, 70)),
  v('Strange pieces', 'berolina', 'Berolina pawns', 'Pawns move diagonally, take forwards', ['Pawns move diagonally and take straight ahead, the other way round from normal.', 'The first move can be two squares diagonally. There is no en passant.'],
    { berolina: true }, ['...', '...', '.P.'], ARROW(150, 250, 60, 160) + ARROW(150, 250, 240, 160)),
  v('Strange pieces', 'cylinder', 'Cylinder', 'The left and right edges join up', ['The a-file and the h-file touch, as if the board were rolled into a tube.', 'A rook can leave on the left and come back on the right.'],
    { cylinder: true }, ['...', 'R..', '...'], ARROW(300, 150, 205, 150) + '<path d="M30 190v60M270 190v60" stroke="#e0b64a" stroke-width="10" stroke-linecap="round"/>'),
  v('Strange pieces', 'crazyhouse', 'Crazyhouse', 'Pieces you take join your side', ['A piece you take goes into your hand, in your colour.', 'On any turn you can place one on an empty square instead of moving. Pawns cannot go on the first or last rank.', 'A promoted piece goes back to being a pawn when it is taken.'],
    { drops: true }, ['p.p', '.N.', '...'], RING(150, 150)),
  v('Strange pieces', 'absorb', 'Absorb', 'Take a piece, gain how it moves', ['A piece that takes another also moves like it from then on.', 'A rook that takes a knight moves like both. The small badge shows what it picked up.', 'Pawns and kings give nothing.'],
    { absorb: true }, ['...', '.R.', '...'], BADGE(2, 150, 150)),
  v('Strange pieces', 'turncoat', 'Turncoat', 'A piece that takes changes sides', ['When a piece takes something, it turns into the other side’s colour.', 'Kings can take without changing.'],
    { turncoat: true }, ['..n', '...', 'N..'], ARROW(60, 240, 225, 75)),
  v('Strange pieces', 'rifle', 'Rifle', 'Take from a distance', ['A piece takes without moving. The target comes off and your piece stays where it is.'],
    { rifle: true }, ['..p', '...', 'B..'], '<g fill="none" stroke="#c24a5e" stroke-width="12"><circle cx="250" cy="50" r="38"/></g>'),
  v('Strange pieces', 'kamikaze', 'Kamikaze', 'The piece that takes goes too', ['When a piece takes something, both come off the board.', 'Kings cannot take.'],
    { kamikaze: true }, ['...', 'r.R', '...'], BOOM(150, 150, 0.8)),
  v('Strange pieces', 'mind-control', 'Mind control', 'Attack a piece and it joins you', ['Nothing is ever taken.', 'After you move a piece, every enemy piece it attacks changes to your side.', 'Win over the king and you win the game.'],
    { royal: 'capture', convert: true }, ['p..', '...', 'P.Q'], RING(50, 50) + ARROW(225, 225, 100, 100)),
  v('Strange pieces', 'disguise', 'Disguise', 'Every piece looks like a pawn', ['Normal chess, but every piece looks like a pawn.', 'Remember which is which. Click a piece of yours to see where it can go.'],
    { disguise: true }, ['ppp', '...', 'PPP'], TEXT('?', 150, 150)),

  // ---- Fairy chess ----
  fv('almost-chess', 'Almost chess', 'A rook and knight in one for a queen', ['Each queen is replaced by a chancellor. Everything else is normal chess.'], F.almost, ['...', 'PPP', 'BCK'], { C: 'r0+n' }),
  fv('shatranj', 'Shatranj', 'Chess as it was 1,000 years ago', ['The old Persian and Arabic game. The queen is a ferz and the bishops are alfils, both far weaker.', 'Pawns move one square and only become a ferz. There is no castling.', 'Leaving the other side with only a king wins. So does leaving it with no moves.'], F.shatranj, ['...', 'PPP', 'EKF'], { E: 'b180', F: 'q180' }),
  fv('makruk', 'Makruk', 'Chess as played in Thailand', ['Pawns start on the third rank, move one square, and become a met on the sixth.', 'The met moves one square diagonally. A khon moves one square diagonally or straight ahead.', 'There is no castling. The Thai counting rules are left out; the 50-move rule is used instead.'], F.makruk, ['PPP', '...', 'SKM'], { S: 'b180', M: 'q180' }),
  fv('nightriders', 'Nightriders', 'Knights that keep going', ['Knights are replaced by nightriders, which repeat the same knight jump as far as they like.'], F.nightriders, ['...', '...', 'H..'], { H: 'n180' }, ARROW(60, 230, 110, 130) + ARROW(110, 130, 160, 30)),
  fv('hoppel-poppel', 'Hoppel-Poppel', 'Knights and bishops swap how they take', ['Knights move like knights but take like bishops.', 'Bishops move like bishops but take like knights.'], F.hoppel, ['p..', '...', '..H'], { H: 'n0+b' }, ARROW(210, 210, 80, 80)),
  fv('new-zealand', 'New Zealand', 'Knights and rooks swap how they take', ['Knights move like knights but take like rooks.', 'Rooks move like rooks but take like knights. There is no castling.'], F.zealand, ['.p.', '...', 'O..'], { O: 'r0+n' }, ARROW(60, 220, 135, 80)),
  fv('knightmate', 'Knightmate', 'The king jumps like a knight', ['Each king moves only like a knight. Checkmate it to win.', 'The knights are replaced by guards, which move like kings but can be taken.'], F.knightmate, ['...', '...', '.K.'], { K: 'k0+n' }, ARROW(140, 220, 75, 75) + ARROW(160, 220, 225, 75)),
  fv('camels-and-zebras', 'Camels and zebras', 'Two longer knights', ['Knights are replaced by camels, which jump three squares and one.', 'Bishops are replaced by zebras, which jump three squares and two.'], F.zoo, ['...', '...', 'LZ.'], { L: 'n90', Z: 'n270' }),
  fv('grasshoppers', 'Grasshoppers', 'Eight hoppers behind your pawns', ['Each side has an extra rank of grasshoppers.', 'A grasshopper slides along a queen’s lines to the first piece, jumps it and lands right behind, taking what is there.', 'Pawns move one square only.'], F.grasshoppers, ['...', 'PPP', 'GGG'], { G: 'q180' }, ARROW(150, 240, 150, 40)),
  fv('cannons', 'Cannons', 'Pieces that take by jumping', ['Knights are replaced by cannons and bishops by vaos.', 'They move like rooks and bishops, but to take they have to jump over exactly one piece.', 'There is no castling.'], F.cannons, ['p..', 'P..', 'C..'], { C: 'r180' }, ARROW(50, 235, 50, 55)),
  fv('power-pieces', 'Power pieces', 'Everything also jumps like a knight', ['Rooks, bishops and queens can all jump like a knight as well.', 'There is no castling.'], F.power, ['...', 'PPP', 'CAM'], { C: 'r0+n', A: 'b0+n', M: 'q0+n' }),
  fv('orda', 'Orda', 'A kingdom against a horde of riders', ['White has a normal army. Black has lancers, archers, kheshigs and a yurt.', 'A king that reaches the far rank wins, for either side. Checkmate wins too.', 'Pawns become a queen or a kheshig.'], F.orda, ['lha', '...', 'PPP'], { l: 'r0+n', h: 'n0+k', a: 'b0+n' }),
  fv('different-armies', 'Different armies', 'Each side gets its own set of pieces', ['Both sides are dealt one of four armies, never the same one. They are about equally strong.', 'There is no castling.'], F.different, ['gih', '...', 'DWF'], { g: 'r180', i: 'n90', h: 'b90', D: 'r0+b', W: 'n180', F: 'b180' }),
  fv('fairy-lottery', 'Fairy lottery', 'Seven random fairy pieces each', ['The back rank is seven random fairy pieces and a king, the same for both sides.', 'There is no castling.'], F.lottery, ['...', 'PPP', 'GLC'], { G: 'q180', L: 'n90', C: 'r0+n' }, TEXT('?', 150, 55)),

  // ---- Chaos ----
  v('Chaos', 'atomic', 'Atomic', 'Every capture is an explosion', ['When something is taken, both pieces blow up, and so does everything next to them except pawns.', 'Blow up the king to win. You cannot blow up your own.', 'Kings cannot take.'],
    { explode: true }, ['n..', '...', '..R'], BOOM(150, 150, 1.6)),
  v('Chaos', 'fog-of-war', 'Fog of War', 'You only see where you can go', ['You see your own pieces and the squares they can move to. The rest is fog.', 'There is no check. Take the king to win.', 'The bot plays through the fog too.'],
    { royal: 'capture', fog: true }, ['...', '.P.', 'PNP'], FOG, true),
  v('Chaos', 'duck', 'Duck', 'A duck gets in the way', ['After every move you put the duck on an empty square.', 'Nothing can land on the duck or move through it. Knights can jump over it.', 'The duck has to move every turn.', 'There is no check. Take the king to win.'],
    { royal: 'capture', duck: true }, ['...', '...', '...'], DUCK(150, 150, 1.9)),
  v('Chaos', 'double-move', 'Double move', 'Two moves every turn', ['Everyone makes two moves a turn. White’s first turn is one move.', 'There is no check. Take the king to win.'],
    { royal: 'capture', moves: [2, 2], first: 1 }, ['...', '...', 'N..'], ARROW(60, 230, 140, 70) + ARROW(150, 60, 255, 215)),
  v('Chaos', 'dice', 'Dice', 'A roll says what you can move', ['Each turn the dice pick one or two kinds of piece. You have to move one of those.', 'There is no check. Take the king to win.'],
    { royal: 'capture', dice: true }, ['...', '...', '...'], DIE(150, 150, 1.9)),
  v('Chaos', 'ice', 'Ice', 'Bishops, rooks and queens cannot stop', ['Bishops, rooks and queens slide until something stops them: a piece, or the edge.', 'Knights, kings and pawns move as normal.'],
    { ice: true }, ['...', '...', 'R..'], '<rect width="300" height="300" fill="#cfe3ea" opacity=".38"/>' + ARROW(100, 250, 275, 250)),
  v('Chaos', 'portals', 'Portals', 'Two squares lead to each other', ['Step onto one portal and you come out of the other.', 'If an enemy piece is standing there, you take it. If your own is, the way is blocked.', 'Pieces can pass over a portal without going in.', 'The portals are somewhere new each game.'],
    { portals: true }, ['...', '...', '...'], PORTAL(60, 240, 1.1) + PORTAL(240, 60, 1.1)),
  v('Chaos', 'crates', 'Loot crates', 'Crates upgrade whoever lands on them', ['Crates keep landing in the middle of the board.', 'A pawn that reaches one becomes a knight, bishop or rook.', 'Any other piece learns an extra way to move. The small badge shows what.'],
    { crates: true }, ['...', '...', '...'], CRATE(150, 150, 1.9)),
  v('Chaos', 'meteors', 'Meteors', 'Meteors hit marked squares', ['A red mark shows where the next meteor lands. Each side gets a move first.', 'It destroys what is on that square and on the four squares next to it.', 'There is no check. A king that is taken or hit loses.'],
    { royal: 'capture', meteors: true }, ['...', '...', '...'], METEOR(150, 150, 1.9)),
  v('Chaos', 'battle-royale', 'Battle royale', 'The edge of the board falls away', ['After 12 moves each, the outside squares fall off with everything on them. Two more rings go later.', 'Squares about to fall are marked.', 'There is no check. A king that is taken or falls loses.'],
    { royal: 'capture', castle: false, shrink: true }, ['...', '.K.', '...'], '<path d="M0 0h300v300H0zM100 100v100h100V100z" fill="#14100c" opacity=".78" fill-rule="evenodd"/>'),
  v('Chaos', 'total-chaos', 'Total chaos', 'Explosions, crates, portals and meteors', ['Every capture explodes, as in Atomic.', 'Crates land in the middle and upgrade whoever reaches them.', 'Two portals lead to each other.', 'Meteors hit the squares marked in red.', 'There is no check. The last king standing wins.'],
    { royal: 'capture', explode: true, crates: true, portals: true, meteors: true }, ['...', '...', '...'], BOOM(95, 95, 0.95) + CRATE(225, 85, 0.85) + METEOR(85, 225, 0.85) + PORTAL(225, 225, 0.85)),
];

/** the ones on the page */
export const LISTED = VARIANTS.filter((x) => GROUPS.includes(x.group));
export const variantOf = (id: string): Variant | undefined => (id === 'mix' ? MIX : VARIANTS.find((x) => x.id === id));

// ---- mix your own ----
export interface Switch { key: string; name: string; line: string; group: string; set: Partial<Rules>; /** only one of these at a time */ one?: string }
export const SWITCHES: Switch[] = [
  { key: 'amazon', name: 'Amazons', line: 'Queens also jump like knights', group: 'Pieces', set: { amazon: true } },
  { key: 'torpedo', name: 'Torpedo pawns', line: 'Pawns can always move two squares', group: 'Pieces', set: { torpedo: true }, one: 'pawn' },
  { key: 'berolina', name: 'Berolina pawns', line: 'Pawns move diagonally, take forwards', group: 'Pieces', set: { berolina: true }, one: 'pawn' },
  { key: 'disguise', name: 'Disguise', line: 'Every piece looks like a pawn', group: 'Pieces', set: { disguise: true } },
  { key: 'explode', name: 'Explosions', line: 'Every capture blows up', group: 'Taking', set: { explode: true }, one: 'take' },
  { key: 'kamikaze', name: 'Kamikaze', line: 'The piece that takes goes too', group: 'Taking', set: { kamikaze: true }, one: 'take' },
  { key: 'rifle', name: 'Rifle', line: 'Take from a distance', group: 'Taking', set: { rifle: true }, one: 'take' },
  { key: 'turncoat', name: 'Turncoat', line: 'A piece that takes changes sides', group: 'Taking', set: { turncoat: true }, one: 'take' },
  { key: 'convert', name: 'Mind control', line: 'Attack a piece and it joins you', group: 'Taking', set: { convert: true }, one: 'take' },
  { key: 'drops', name: 'Crazyhouse', line: 'Pieces you take join your hand', group: 'Taking', set: { drops: true } },
  { key: 'absorb', name: 'Absorb', line: 'Take a piece, gain how it moves', group: 'Taking', set: { absorb: true } },
  { key: 'cylinder', name: 'Cylinder', line: 'The left and right edges join up', group: 'Board', set: { cylinder: true } },
  { key: 'ice', name: 'Ice', line: 'Bishops, rooks and queens cannot stop', group: 'Board', set: { ice: true } },
  { key: 'portals', name: 'Portals', line: 'Two squares lead to each other', group: 'Board', set: { portals: true } },
  { key: 'crates', name: 'Loot crates', line: 'Crates upgrade whoever lands on them', group: 'Board', set: { crates: true } },
  { key: 'meteors', name: 'Meteors', line: 'Meteors hit marked squares', group: 'Board', set: { meteors: true } },
  { key: 'shrink', name: 'Battle royale', line: 'The edge of the board falls away', group: 'Board', set: { shrink: true } },
  { key: 'duck', name: 'Duck', line: 'A duck gets in the way', group: 'Turns', set: { duck: true } },
  { key: 'double', name: 'Double move', line: 'Two moves every turn', group: 'Turns', set: { moves: [2, 2], first: 1 } },
  { key: 'dice', name: 'Dice', line: 'A roll says what you can move', group: 'Turns', set: { dice: true } },
  { key: 'fog', name: 'Fog of War', line: 'You only see where you can go', group: 'Turns', set: { fog: true } },
  { key: 'checks', name: 'Three-check', line: 'The third check wins', group: 'Goals', set: { checks: 3 } },
  { key: 'hill', name: 'King of the Hill', line: 'A king in the middle wins', group: 'Goals', set: { hill: true } },
];
export const SWITCH_GROUPS = ['Pieces', 'Taking', 'Board', 'Turns', 'Goals'];
export const MIX_STARTS: [Rules['start'], string][] = [['normal', 'Normal'], ['960', 'Shuffled'], ['armies', 'Random'], ['queens', 'Queens'], ['pawns', 'Pawns']];

/** the rules of a mix; with rules a player cannot look ahead through, kings are taken instead of mated */
export function mixRules(start: Rules['start'], keys: string[], pieces = false): Rules {
  const r: Rules = { start, royal: 'check', castle: start === 'normal' || start === '960' };
  for (const s of SWITCHES) if (keys.includes(s.key)) Object.assign(r, s.set);
  if (r.duck || r.fog || r.dice || r.moves || r.convert || r.meteors || r.shrink || (r.portals && (r.ice || pieces))) r.royal = 'capture';
  return r;
}
/** a mix in words, read off its rules (a game you left keeps the rules it began with) */
export function mixHow(r: Rules): string[] {
  const on = SWITCHES.filter((s) => Object.keys(s.set).every((k) => r[k as keyof Rules]));
  return [...on.map((s) => s.name + ': ' + s.line.charAt(0).toLowerCase() + s.line.slice(1) + '.'), r.royal === 'check' ? 'Checkmate wins.' : 'There is no check. Take the king to win.'];
}
export function toggle(keys: string[], key: string): string[] {
  if (keys.includes(key)) return keys.filter((k) => k !== key);
  const one = SWITCHES.find((s) => s.key === key)?.one;
  return [...keys.filter((k) => !one || SWITCHES.find((s) => s.key === k)?.one !== one), key];
}
export const MIX: Variant = { id: 'mix', name: 'Your mix', line: 'Switch on any rules and pieces together', how: [], rules: chess, group: '', art: ['...', '...', '...'], over: BOOM(150, 60, 0.95) + DUCK(70, 200, 1.1) + PORTAL(225, 210, 1.05) };
