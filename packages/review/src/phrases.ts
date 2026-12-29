/**
 * Every line the coach can say. All written for Rooq; no line is copied from another site.
 * DOES: what a move does, as a verb phrase whose subject is the move ("forks the king and the rook").
 * Frames put those phrases into sentences, in two registers: P speaks to you about your own move,
 * N describes a move neutrally (the opponent's, or both sides when you are not playing).
 * Slots: {move} played move, {best} engine move, {reply} the answer, {Side} the mover's colour,
 * {Them} / {them} whoever gains from the move (you, your opponent, or a colour), {mine} "your" or "the".
 */
import type { FlawKey, IdeaKey } from './ideas';

export type Reg = 'P' | 'N';
export type Lines = Record<Reg, string[]>;

export const DOES: Record<IdeaKey, string[]> = {
  checkmate: ['is checkmate', 'ends the game on the spot', 'delivers mate'],
  mateThreat: ['threatens mate with {threat}', 'sets up {threat}, which would be mate', 'brings a mate threat: {threat} next'],
  stopsMate: ['stops the mate on {sq}', 'covers the threat of {threat}', 'takes care of the mate threat on {sq}'],
  sacrificeMate: ['offers the {role} to break open the king', 'gives up the {role}, and the attack ends in mate', 'throws in the {role} for a mating attack'],
  sacrifice: ['offers the {role}, and the follow-up wins more back', 'gives up the {role} for a line that comes out ahead', 'hands over the {role} on purpose: taking it costs more'],
  fork: ['forks the {t1} and the {t2}', 'attacks the {t1} and the {t2} at once', 'hits the {t1} and the {t2} together'],
  pinKing: ['pins the {pinned} to the king', 'pins the {pinned} so it cannot move without exposing the king', 'nails the {pinned} in front of its king'],
  pin: ['pins the {pinned} to the {behind}', 'pins the {pinned}: if it moves, the {behind} goes', 'ties the {pinned} down in front of the {behind}'],
  skewer: ['skewers the {front} and the {back}', 'hits the {front}, and once it steps aside the {back} falls', 'lines up the {front} and the {back} behind it'],
  discCheck: ['steps aside for a discovered check from the {piece}', 'unmasks a check from the {piece}', 'moves out of the way so the {piece} gives check'],
  disc: ['opens a discovered attack: the {piece} now hits the {target}', 'gets out of the way so the {piece} attacks the {target}', 'uncovers the {piece} against the {target}'],
  doubleCheck: ['gives double check, so only a king move helps', 'checks with two pieces at once', 'is double check, and the king has to move'],
  trapped: ['traps the {target}', 'leaves the {target} with no safe square', 'cuts off every escape for the {target}'],
  freePiece: ['takes the undefended {target}', 'picks up the loose {target}', 'grabs the {target} for free'],
  winsExchange: ['wins the exchange, a rook for a minor piece', 'takes the {target} and wins the exchange', 'comes out a rook for a minor piece ahead'],
  wins: ['wins the {target}', 'takes the {target} and comes out ahead', 'wins material by taking the {target}'],
  checkWins: ['gives check, and the line that follows wins {won}', 'starts a forcing line with check that wins {won}', 'checks, and the follow-up wins {won}'],
  lineWins: ['starts a line that wins {won}', 'leads by force to winning {won}', 'sets up a sequence that wins {won}'],
  promotes: ['promotes to a {role}', 'makes a new {role}', 'turns the pawn into a {role}'],
  kick: ['kicks the {target} with a pawn', 'attacks the {target} with a pawn, so it has to move', 'chases the {target} away with a pawn'],
  threat: ['threatens to take the {target}', 'goes after the {target}', 'puts the {target} under fire'],
  recapture: ['takes back the {role}', 'recaptures the {role}', 'wins the {role} back'],
  removesAttacker: ['takes the piece that was attacking the {piece}', 'removes the attacker of {mine} {piece}', 'gets rid of the piece hitting {mine} {piece}'],
  savesPiece: ['gets {mine} {piece} out of danger', 'moves {mine} {piece} to safety', 'pulls {mine} {piece} out of the attack'],
  defends: ['defends {mine} {piece}', 'protects {mine} {piece}', 'covers {mine} {piece}'],
  escapesCheck: ['steps out of check', 'moves the king out of check', 'walks out of the check'],
  blocksCheck: ['blocks the check', 'puts a piece in the way of the check', 'closes the line of the check'],
  takesChecker: ['takes the checking piece', 'captures the piece giving check', 'removes the checking piece'],
  castlesOpposite: ['castles {wing}, opposite the enemy king', 'puts the king on the {wing}, away from where the other king sits', 'castles {wing}, so the kings sit on different wings'],
  castles: ['castles {wing}', 'tucks the king away on the {wing}', 'castles and brings a rook toward the centre'],
  tradeAhead: ['trades {trade} while ahead in material', 'simplifies by trading {trade}', 'heads for a simpler game by trading {trade}'],
  trade: ['trades {trade}', 'swaps off {trade}', 'goes for an even trade: {trade}'],
  develops: ['develops the {piece}', 'brings the {piece} into the game', 'gets the {piece} off the back rank'],
  preparesCastle: ['clears the way to castle {wing}', 'gets ready to castle {wing}', 'makes room to castle {wing}'],
  centre: ['puts a pawn in the centre on {sq}', 'claims the centre with a pawn on {sq}', 'takes space in the middle with a pawn on {sq}'],
  fightsCentre: ['fights for the {sq} square', 'puts pressure on the centre at {sq}', 'hits the central square {sq}'],
  fianchetto: ['fianchettoes the bishop on the {wing}', 'puts the bishop on the long diagonal', 'sets the bishop on the long diagonal behind its pawn'],
  outpost: ['puts the {piece} on an outpost on {sq}', 'plants the {piece} on {sq}, where no pawn can chase it', 'settles the {piece} on a strong square, {sq}'],
  doublesRooks: ['doubles the rooks on the {file}-file', 'stacks both rooks on the {file}-file', 'lines up the rooks on the {file}-file'],
  openFile: ['takes the open {file}-file', 'puts the rook on the open {file}-file', 'grabs the open {file}-file with the rook'],
  halfOpen: ['puts the rook on the half-open {file}-file', 'lines the rook up on the {file}-file, where none of its own pawns block it', 'brings the rook to the {file}-file to press on it'],
  rookSeventh: ['puts a rook on the seventh rank', 'lands the rook on the seventh rank', 'gets a rook to the seventh'],
  connectsRooks: ['connects the rooks', 'links the rooks along the back rank', 'clears the back rank so the rooks guard each other'],
  makesPassed: ['makes a passed pawn on {sq}', 'creates a passed pawn on {sq}', 'leaves {mine} pawn on {sq} with no enemy pawn to stop it'],
  pushesPassedNear: ['pushes the passed pawn close to promotion', 'brings the passed pawn within reach of promoting', 'moves the passed pawn to {sq}, near the last rank'],
  pushesPassed: ['pushes the passed pawn', 'moves the passed pawn up the board', 'advances the passed pawn to {sq}'],
  opposition: ['takes the opposition', 'faces the other king with one square between them', 'grabs the opposition'],
  kingActive: ['brings the king toward the centre', 'activates the king', 'walks the king into the game'],
  luft: ['makes luft for the king', 'gives the king a square to breathe', 'opens an escape square for the king'],
  check: ['gives check', 'checks the king', 'puts the king in check'],
  takes: ['takes the {target}', 'captures the {target}', 'picks off the {target}'],
  retreat: ['pulls the {piece} back to {sq}', 'regroups the {piece} on {sq}', 'brings the {piece} back to {sq}'],
  activates: ['puts the {piece} on a more active square', 'gives the {piece} more room', 'improves the {piece}'],
  space: ['gains space with the pawn', 'grabs space on the board', 'pushes the pawn forward to claim space'],
};

/** Optional reason after a positional idea. Empty entries keep it from appearing every time. */
export const WHY: Partial<Record<IdeaKey, string[]>> = {
  castles: ['The king is safer and a rook joins the game.', '', 'That gets the king out of the centre.'],
  castlesOpposite: ['With kings on opposite wings, both sides can throw pawns at the other king.', '', 'Races on opposite wings are fast, so every move counts.'],
  develops: ['', 'Every piece in play counts in the opening.', ''],
  centre: ['Pawns in the middle give the pieces room behind them.', '', ''],
  fightsCentre: ['', 'The centre is where the pieces want to be.', ''],
  openFile: ['Rooks belong on open files.', '', 'From there it can reach deep into the position.'],
  halfOpen: ['', 'It puts pressure on whatever stands on that file.', ''],
  doublesRooks: ['Two rooks on one file hit twice as hard.', '', ''],
  rookSeventh: ['A rook on the seventh attacks pawns from the side and boxes in the king.', '', ''],
  connectsRooks: ['', 'Connected rooks defend each other and can swing to any file.', ''],
  outpost: ['', 'A piece there is hard to dislodge.', ''],
  pushesPassed: ['Passed pawns must be pushed.', '', ''],
  pushesPassedNear: ['', 'The closer it gets, the more the other side has to give up to stop it.', ''],
  kingActive: ['In the endgame the king is a strong piece.', '', ''],
  tradeAhead: ['When you are ahead, fewer pieces make the extra material count.', '', 'Each trade makes the extra material more decisive.'],
  luft: ['', 'That takes the sting out of back-rank checks.', ''],
  fianchetto: ['', 'The bishop now looks down the long diagonal.', ''],
};

/** A one-line definition, said the first time a review uses the term. */
export const TERM: Partial<Record<IdeaKey, string>> = {
  fork: 'fork', pinKing: 'pin', pin: 'pin', skewer: 'skewer', disc: 'discovered', discCheck: 'discovered', outpost: 'outpost',
  makesPassed: 'passed', pushesPassed: 'passed', pushesPassedNear: 'passed', opposition: 'opposition', fianchetto: 'fianchetto',
  luft: 'luft', winsExchange: 'exchange', trapped: 'trapped', doubleCheck: 'doubleCheck',
};
export const DEF: Record<string, string> = {
  fork: 'A fork is one piece attacking two at the same time.',
  pin: 'A pinned piece cannot move without exposing something more valuable behind it.',
  skewer: 'A skewer is a pin in reverse: the bigger piece is in front and has to move.',
  discovered: 'In a discovered attack one piece moves and opens the line for another.',
  outpost: 'An outpost is a square that enemy pawns can never attack.',
  passed: 'A passed pawn has no enemy pawn in front of it or on the files next to it.',
  opposition: 'Having the opposition means the other king must give way.',
  fianchetto: 'A fianchetto puts the bishop on the long diagonal next to the king.',
  luft: 'Luft is an escape square for the king, so a back-rank check is not mate.',
  exchange: 'Winning the exchange means trading a minor piece for a rook.',
  trapped: 'A trapped piece has no safe square left to go to.',
  doubleCheck: 'In a double check two pieces give check at once, so nothing can block or capture both.',
};

export const FLAW: Record<FlawKey, string[]> = {
  givesUpCastling: ['gives up the right to castle', 'loses the right to castle', 'means {mine} king can no longer castle'],
  givesUpCastlingSide: ['gives up castling on the {wing}', 'loses the right to castle {wing}', 'rules out castling {wing}'],
  weakensKing: ['pushes a pawn in front of {mine} king', 'loosens the pawns around {mine} king', 'weakens the cover in front of {mine} king'],
};

/** Short opener per label. Empty strings make the opener optional. */
export const REACT: Record<string, Lines> = {
  brilliant: { P: ['Brilliant!', 'What a find!', 'Wow!', 'Superb!'], N: ['A brilliant move.', 'Brilliant play by {Side}.', 'A superb find.'] },
  great: { P: ['Great find!', 'Well spotted!', 'Sharp!', 'Great move!'], N: ['A strong find.', 'Sharp play by {Side}.', ''] },
  best: { P: ['Nice.', 'Good.', '', 'Spot on.', 'Yes.', ''], N: ['', '', '', ''] },
  excellent: { P: ['Good move.', '', 'Solid.', 'Well played.', ''], N: ['', 'A solid move.', ''] },
  good: { P: ['Fine.', '', 'Okay.', ''], N: ['', ''] },
  inaccuracy: { P: ['Not quite.', 'Hmm.', 'Close, but not best.', ''], N: ['', 'Not the best.', ''] },
  mistake: { P: ['Careful.', 'Oops.', 'That one hurts.', 'Hmm, not this.'], N: ['A mistake.', '{Side} slips.', 'An error.'] },
  blunder: { P: ['Oh no.', 'Ouch.', 'Uh-oh.', 'That is a big one.'], N: ['A big error.', '{Side} blunders.', 'A serious mistake.'] },
  miss: { P: ['So close.', 'A chance slipped by.', 'Look again.', 'You had more here.'], N: ['A missed chance.', '{Side} lets it go.', ''] },
};

/** The idea of the played move (good moves). */
export const GOOD: Lines = {
  P: ['{move} {does}.', 'This {does}.', '{move} {does}.'],
  // one voice: the move is the subject ("Qxf3 takes back the bishop", "Rd8 takes the open d-file")
  N: ['{move} {does}.'],
};

/** Great: why the move matters, by how the position stands for the mover. */
export const ONLY: Record<'ahead' | 'level' | 'behind', Lines> = {
  ahead: { P: ['Every other move gives a lot of that edge back.', 'It is the one move that keeps your advantage.', 'Nothing else keeps the pressure.'], N: ['Every other move gives a lot of that edge back.', 'It is the one move that keeps {Side} on top.'] },
  level: { P: ['Anything else would have left you worse.', 'It is the only move that holds the balance.', 'Other moves lose ground.'], N: ['Anything else would have left {Side} worse.', 'It is the only move that holds the balance.'] },
  behind: { P: ['It is the only move that keeps you in the game.', 'Everything else loses more.', 'That was the one way to hang on.'], N: ['It is the only move that keeps {Side} in the game.', 'Everything else loses more.'] },
};

/** Great or Brilliant for a sacrifice that holds: the material goes (taken), or the best answer leaves it (offered). */
export const SAC: Record<'taken' | 'offered', Lines> = {
  taken: {
    P: ['You gave up the {piece} on {sq}, and the engine backs it.', 'A real sacrifice: the {piece} on {sq} goes, and your position holds.'],
    N: ['{Side} gives up the {piece} on {sq}, and the engine backs it.', 'A real sacrifice: the {piece} on {sq} goes, and the position holds.'],
  },
  offered: {
    P: ['You offered the {piece} on {sq}, and the engine backs it: the best answer is not to take it.', 'The {piece} on {sq} is there for the taking, and taking it is not the best answer.'],
    N: ['{Side} offers the {piece} on {sq}, and the engine backs it: the best answer is not to take it.', 'The {piece} on {sq} is there for the taking, and taking it is not the best answer.'],
  },
};

/** Good or excellent moves where the best move had a clearer idea. */
export const BETTER: Lines = {
  P: ['{best} was a bit stronger: it {does}.', 'Even better was {best}, which {does}.', '{best} was the top move: it {does}.'],
  N: ['{best} was a bit stronger: it {does}.', 'The top move was {best}, which {does}.'],
};

/** Bad moves: the best move had this idea and the played move did not. */
export const MISSED: Lines = {
  P: ['You missed {best}, which {does}.', '{best} was the move: it {does}.', 'Better was {best}, which {does}.', 'Look at {best}: it {does}.'],
  N: ['{Side} missed {best}, which {does}.', 'Stronger was {best}: it {does}.', 'This misses {best}, which {does}.'],
};

/** Bad moves where the played move had the same idea as the best move, done worse. */
export const SAME: Lines = {
  P: ['Right idea, but {best} does it better: it {does}.', 'Good thought, but {best} was the cleaner way: it {does}.'],
  N: ['Right idea, but {best} does it better: it {does}.', '{best} was the cleaner way: it {does}.'],
};

/** The answer the move allows, said as what the reply does. */
export const ALLOWS: Lines = {
  P: ['After {move}, {reply} {does}.', 'This lets {reply} in, and it {does}.', '{move} allows {reply}, which {does}.'],
  N: ['Now {reply} {does}.', '{Them} can answer with {reply}, which {does}.', 'This allows {reply}, which {does}.'],
};

/** The moved piece can be taken for free. */
export const HANGS_MOVED: Lines = {
  P: ['{move} puts {mine} {role} on {sq} with no defender, and {reply} takes it.', '{Mine} {role} on {sq} is unprotected after {move}: {reply} wins it.', 'Your {role} on {sq} hangs: {reply} just takes it.'],
  N: ['{move} leaves the {role} on {sq} undefended, and {reply} takes it.', 'The {role} on {sq} hangs: {reply} wins it.', '{Them} can take the {role} on {sq} for free with {reply}.'],
};
/** Another piece is left with no defender. */
export const HANGS: Lines = {
  P: ['{move} leaves {mine} {piece} hanging, and {reply} takes it.', 'After {move}, {reply} picks off {mine} {piece}.', 'This drops {mine} {piece}: {reply} takes it for free.'],
  N: ['{move} leaves the {piece} hanging, and {reply} takes it.', 'After this, {reply} picks off the {piece}.', '{Them} can grab the {piece} for free with {reply}.'],
};
/** The piece was already attacked before the move and the move did nothing about it. */
export const IGNORED: Lines = {
  P: ['{Mine} {piece} was under attack, and {move} does nothing about it: {reply} takes it.', '{move} ignores the threat to {mine} {piece}, and {reply} wins it.', 'The {piece} needed help, but after {move}, {reply} takes it.'],
  N: ['The {piece} was under attack, and {move} leaves it there: {reply} takes it.', '{move} ignores the threat to the {piece}, and {reply} wins it.'],
};
/** A defended piece that still falls: attacked by a cheaper piece, or not defended well enough. */
export const UNDERDEFENDED: Lines = {
  P: ['After {move}, {reply} wins {mine} {piece}: it is not defended well enough.', '{move} lets {reply} win {mine} {piece}.', 'This loses {mine} {piece} to {reply}.'],
  N: ['After {move}, {reply} wins the {piece}.', '{move} lets {reply} win the {piece}.', '{Them} can win the {piece} with {reply}.'],
};
/** A capture that gives more than it takes. */
export const BAD_TRADE: Lines = {
  P: ['{move} gives up {mine} {role} for a {got}.', 'This trades {mine} {role} for a {got}, which costs material.', 'Taking with the {role} loses it for a {got}.'],
  N: ['{move} gives up the {role} for a {got}.', 'This trades the {role} for a {got}, which costs material.'],
};
/** Material lost along the reply line, with no single named idea. */
export const LOSES: Lines = {
  P: ['After {move}, {reply} starts a line that wins {lost}.', '{move} costs {lost}: {reply} is the start.', 'This loses {lost} once {reply} comes.'],
  N: ['After {move}, {reply} starts a line that wins {lost}.', 'This costs {lost}: {reply} is the start.', '{Them} can win {lost}, starting with {reply}.'],
};
/** The best line won material and the played move gave that up. */
export const BEST_WINS: Lines = {
  P: ['{best} would have won {won}.', 'You could have won {won} with {best}.', '{best} was there, winning {won}.'],
  N: ['{best} would have won {won}.', '{Side} could have won {won} with {best}.'],
};
/** Positional costs. */
export const FLAWED: Lines = {
  P: ['{move} {does}.', 'This {does}.'],
  N: ['{move} {does}.', 'This {does}.'],
};

/** Mate. */
export const MATE = {
  allows1: { P: ['{move} allows mate in one: {reply}.', 'After {move}, {reply} is mate.', 'This walks into mate: {reply}.'], N: ['{move} allows mate in one: {reply}.', 'Now {reply} is mate.', '{Them} can mate at once with {reply}.'] },
  allows: { P: ['{move} allows a forced mate, starting with {reply}.', 'After {move}, {reply} begins a mating attack you cannot stop.', 'This lets your opponent force mate, starting with {reply}.'], N: ['{move} allows a forced mate, starting with {reply}.', '{Them} can now force mate, starting with {reply}.', 'This runs into a forced mate: {reply} starts it.'] },
  missed1: { P: ['{best} was mate in one.', 'You had mate in one: {best}.', 'Look again: {best} is mate.'], N: ['{best} was mate in one.', '{Side} missed mate in one: {best}.'] },
  missed: { P: ['You had a forced mate starting with {best}.', '{best} would have forced mate.', 'There was mate on the board: {best} starts it.'], N: ['{Side} had a forced mate starting with {best}.', '{best} would have forced mate.', 'This misses a forced mate: {best}.'] },
  checkmate: { P: ['Well played: game over.', 'Game over, and a clean finish.', 'Nicely finished.'], N: ['{Side} wins.', 'Game over: {Side} wins.', 'That ends it. {Side} wins.'] },
  faster: { P: ['Mate was coming anyway, but this makes it quicker.', 'This shortens the way to mate.'], N: ['Mate was coming anyway; this makes it quicker.', 'This shortens the way to mate for {Them}.'] },
  /** mating side: one list per kind of move so long mating runs do not repeat */
  onCheck: { P: ['{move} keeps the checks coming, and mate is forced.', 'Another check, and the net gets tighter.', 'Check again. The king has nowhere to hide.', '{move} drives the king further, and mate cannot be stopped.'], N: ['{move} keeps the checks coming, and mate is forced.', 'Another check from {Side}. The net gets tighter.', '{Side} keeps checking, and mate cannot be stopped.'] },
  onQuiet: { P: ['A quiet move, but mate still cannot be stopped.', '{move} takes away squares, and the mate stays on.', 'No check needed: {move} keeps the forced mate.', '{move} closes the net. Mate is coming.'], N: ['A quiet move, but mate still cannot be stopped.', '{move} closes the net. Mate is coming.', '{Side} keeps the forced mate with {move}.'] },
  onCapture: { P: ['{move} takes material, and the mate is still forced.', 'You grab material and keep the mating attack.', '{move} picks something up on the way to mate.'], N: ['{move} takes material, and the mate is still forced.', '{Side} picks something up on the way to mate.'] },
  onIdea: { P: ['{move} {does}, and mate is forced.', '{move} {does}. Mate is now forced.'], N: ['{move} {does}, and mate is forced.', '{move} {does}. Mate is now forced for {Side}.'] },
  next: { P: ['Whatever your opponent does, mate comes next move.', 'Mate is now one move away.', '{move} sets up mate next move.'], N: ['Mate comes next move, whatever happens.', '{Side} now mates next move.', 'Mate is one move away.'] },
  /** the side being mated, playing on */
  doomed: { P: ['Mate is coming whatever you play.', 'There is no defence left here.', 'Nothing saves the king now; the game is lost.'], N: ['{Side} is getting mated whatever happens.', 'No defence is left for {Side}.', 'Nothing saves {Side} now.'] },
  doomedBest: { P: ['There is no defence left, but {move} makes it take the longest.', 'Mate is coming, and {move} is the toughest try.'], N: ['{Side} has no defence left; {move} at least makes it take longest.', 'Mate is coming; {move} is the toughest try.'] },
};

export const FORCED: Lines = {
  P: ['Your only legal move.', 'Only one move was possible here.', 'Forced: there was nothing else.'],
  N: ['{Side} had only one legal move.', 'Forced.', 'The only legal move.'],
};

export const BOOK = {
  idea: { P: ['{move} is book: it {does}.', 'A book move. {move} {does}.', '{move} is theory: it {does}.'], N: ['{move} is book: it {does}.', 'A book move. {move} {does}.', '{move} is theory: it {does}.'] },
  plain: { P: ['{move} is a book move.', 'Still in the book with {move}.', '{move} is known theory.'], N: ['{move} is a book move.', 'Still in the book.', '{move} is known theory.'] },
  named: { P: ['This is the {opening}.', 'You are in the {opening}.'], N: ['This is the {opening}.', 'The game is in the {opening}.'] },
  last: { P: ['That is the last book move.', 'The game leaves the book after this.'], N: ['That is the last book move.', 'The game leaves the book after this.'] },
};

export const STALEMATE = {
  bad: { P: ['{move} is stalemate, and the win is gone.', 'Stalemate: the king has no moves, so it is a draw.'], N: ['{move} is stalemate, and the win is gone.', 'Stalemate. {Side} lets the win slip.'] },
  ok: { P: ['{move} is stalemate: the game is drawn.', 'Stalemate, so the game ends in a draw.'], N: ['{move} is stalemate: the game is drawn.', 'Stalemate. A draw.'] },
};

/** Where the position went, in words, when no concrete fact was found. */
export const SWING: Record<string, Lines> = {
  winToLevel: { P: ['You had a winning position, and this lets most of it go.', 'The win slips away with this.'], N: ['{Side} was winning, and this lets most of it go.', 'The win slips away for {Side}.'] },
  winToBetter: { P: ['You are still better, but the win is harder now.', 'Still good for you, but less clear than before.'], N: ['{Side} is still better, but the win is harder now.', 'Still good for {Side}, but less clear.'] },
  betterToLevel: { P: ['Your edge is gone; the game is level again.', 'This gives back your advantage.'], N: ['{Side}\'s edge is gone; the game is level again.', 'This gives back the advantage.'] },
  toWorse: { P: ['The game was level; now your opponent is better.', 'This hands your opponent the better game.'], N: ['The game was level; now it favours {them}.', 'This hands over the better game.'] },
  toLosing: { P: ['This tips the game into a losing position.', 'From here the position is lost.'], N: ['This tips the game into a lost position for {Side}.', 'From here {Side} is losing.'] },
  worse: { P: ['This makes a hard position harder.', 'Your position gets worse.'], N: ['This makes a hard position harder for {Side}.', '{Side}\'s position gets worse.'] },
};

/** Last resort per label, used only when no fact about either move could be found. */
export const PLAIN: Record<string, Lines> = {
  brilliant: { P: ['A deep move that the engine backs all the way.'], N: ['A deep move, and the engine backs it.'] },
  great: { P: ['You found the one move that works.', 'The only move that keeps things together, and you found it.'], N: ['The only move that keeps things together.'] },
  best: { P: ['That is the engine move.', 'Exactly what the position needs.', 'The top move.'], N: ['The top engine move.', 'The move the engine wants.', 'The best move here.'] },
  excellent: { P: ['Nearly as good as the top move.', 'Close to the best.'], N: ['Nearly as good as the top move.', 'Close to the best.'] },
  good: { P: ['A reasonable move, though not the most precise.', 'Playable, but not the most precise.'], N: ['A reasonable move.', 'Playable.'] },
  inaccuracy: { P: ['There was something more precise.', 'Not the most useful move here.'], N: ['There was something more precise.'] },
  mistake: { P: ['This makes your position worse.', 'That costs you.'], N: ['This makes the position worse.'] },
  blunder: { P: ['This changes the game a lot.', 'This is a serious error.'], N: ['A serious error.'] },
  miss: { P: ['Your opponent had just slipped, and this lets them off.', 'There was a chance to punish the last move.'], N: ['This lets the last mistake go unpunished.'] },
};

/** After an opponent's mistake: your chance, said to you. */
export const CHANCE: Lines = {
  P: ['Now {reply} {does}.', 'You can answer with {reply}, which {does}.', 'Look for {reply}: it {does}.'],
  N: ['Now {reply} {does}.', '{Them} can answer with {reply}, which {does}.'],
};

/** Retry. */
export const RETRY = {
  found: ['Found it.', 'That is it.', 'Yes, that works.', 'Correct.'],
  foundIdea: ['Found it: {move} {does}.', 'That is it. {move} {does}.', 'Yes. {move} {does}.'],
  again: ['Not this one.', 'Not quite. Try again.', 'Still not it.'],
  againIdea: ['Not this one: after {move}, {reply} {does}.', 'Not quite. After {move}, {reply} {does}.'],
};

/** Short tags for the key-moment list. */
export const TAG_TEXT: Record<string, string> = {
  'allowed-mate': 'Allowed mate', 'missed-mate': 'Missed mate', 'hung-piece': 'Hung a piece', 'lost-material': 'Lost material',
  'bad-trade': 'Bad trade', 'missed-win': 'Missed a win', mate: 'Checkmate', 'only-move': 'Only move', 'missed-material': 'Missed material',
  'allowed-fork': 'Allowed a fork', 'allowed-pin': 'Allowed a pin', 'allowed-skewer': 'Allowed a skewer', 'allowed-discovered': 'Allowed a discovered attack',
  'allowed-trap': 'Piece got trapped', 'allowed-promotion': 'Allowed promotion', 'missed-fork': 'Missed a fork', 'missed-pin': 'Missed a pin',
  'missed-skewer': 'Missed a skewer', 'missed-discovered': 'Missed a discovered attack', 'missed-free-piece': 'Missed a free piece',
  'missed-threat': 'Missed a threat', 'king-safety': 'King safety', 'swing': 'Let it slip', fork: 'Fork', pin: 'Pin', skewer: 'Skewer',
  sacrifice: 'Sacrifice', 'free-piece': 'Won a piece', 'stops-mate': 'Stopped mate', material: 'Won material', threat: 'Threat',
  trap: 'Trapped a piece', promotion: 'Promotion', discovered: 'Discovered attack', 'allowed-sacrifice': 'Allowed a sacrifice',
  'allowed-threat': 'Allowed a mate threat', 'missed-trap': 'Missed a trap', 'missed-promotion': 'Missed a promotion', 'missed-sacrifice': 'Missed a sacrifice',
};
