import { Position, STANDARD_FEN } from './position';
import { parseSanCode, sanOf } from './san';
import { FenError } from './types';

export interface Node {
  id: number;
  ply: number;
  fen: string;
  san?: string;
  uci?: string;
  /** comment written after this move (or at the start of the game, for the root) */
  comments: string[];
  /** comment written before this move, at the start of a variation */
  before: string[];
  nags: number[];
  children: Node[];
  parent?: Node;
  check?: boolean;
}

export interface Game {
  headers: Map<string, string>;
  root: Node;
  chess960: boolean;
  /** problems met while reading, such as an illegal move (reading stops on that line) */
  errors: string[];
}

let nextId = 1;

export function newNode(fen: string, ply: number, parent?: Node): Node {
  return { id: nextId++, ply, fen, comments: [], before: [], nags: [], children: [], parent };
}

export function newGame(fen = STANDARD_FEN, chess960 = false): Game {
  const pos = Position.fromFen(fen, chess960);
  const headers = new Map<string, string>();
  const root = newNode(pos.fen(), plyOf(pos));
  root.check = pos.inCheck();
  if (pos.fen() !== STANDARD_FEN || pos.chess960) {
    headers.set('SetUp', '1');
    headers.set('FEN', pos.fen());
  }
  if (pos.chess960) headers.set('Variant', 'Chess960');
  return { headers, root, chess960: pos.chess960, errors: [] };
}

function plyOf(pos: Position) {
  return (pos.fullmove - 1) * 2 + pos.turn;
}

/** Add a move (internal code, legal in node's position) as a child; reuse an existing child with the same move. */
export function addMove(game: Game, node: Node, pos: Position, code: number): Node {
  const uci = pos.uci(code);
  const found = node.children.find((c) => c.uci === uci);
  if (found) return found;
  const san = sanOf(pos, code);
  pos.make(code);
  pos.commit();
  const child = newNode(pos.fen(), node.ply + 1, node);
  child.san = san;
  child.uci = uci;
  child.check = pos.inCheck();
  node.children.push(child);
  return child;
}

export const NAG_GLYPHS: Record<string, number> = { '!': 1, '?': 2, '!!': 3, '??': 4, '!?': 5, '?!': 6 };
export const GLYPH_OF: Record<number, string> = { 1: '!', 2: '?', 3: '!!', 4: '??', 5: '!?', 6: '?!', 10: '=', 13: '∞', 14: '⩲', 15: '⩱', 16: '±', 17: '∓', 18: '+−', 19: '−+' };

// ---------- reading ----------

type Tok =
  | { t: 'comment'; v: string }
  | { t: 'open' }
  | { t: 'close' }
  | { t: 'nag'; v: number }
  | { t: 'result'; v: string }
  | { t: 'san'; v: string };

function tokenize(text: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '{') {
      const end = text.indexOf('}', i + 1);
      const body = text.slice(i + 1, end < 0 ? n : end);
      out.push({ t: 'comment', v: body.replace(/\s+/g, ' ').trim() });
      i = end < 0 ? n : end + 1;
      continue;
    }
    if (ch === ';') {
      const end = text.indexOf('\n', i);
      out.push({ t: 'comment', v: text.slice(i + 1, end < 0 ? n : end).trim() });
      i = end < 0 ? n : end + 1;
      continue;
    }
    if (ch === '%' && (i === 0 || text[i - 1] === '\n')) {
      const end = text.indexOf('\n', i);
      i = end < 0 ? n : end + 1;
      continue;
    }
    if (ch === '(') { out.push({ t: 'open' }); i++; continue; }
    if (ch === ')') { out.push({ t: 'close' }); i++; continue; }
    if (ch === '$') {
      const m = /^\$(\d+)/.exec(text.slice(i));
      if (m) { out.push({ t: 'nag', v: +m[1] }); i += m[0].length; continue; }
      i++; continue;
    }
    const m = /^[^\s{}();$]+/.exec(text.slice(i));
    if (!m) { i++; continue; }
    let word = m[0];
    i += word.length;
    // move numbers: "12." "12..." or glued "12.e4"
    word = word.replace(/^\d+\.+/, '');
    if (!word || /^\.+$/.test(word) || /^\d+$/.test(word)) continue;
    if (/^(1-0|0-1|1\/2-1\/2|½-½|\*)$/.test(word)) { out.push({ t: 'result', v: word === '½-½' ? '1/2-1/2' : word }); continue; }
    const glyph = /([!?]{1,2})$/.exec(word);
    const bare = glyph ? word.slice(0, -glyph[1].length) : word;
    if (bare) out.push({ t: 'san', v: bare });
    if (glyph && NAG_GLYPHS[glyph[1]]) out.push({ t: 'nag', v: NAG_GLYPHS[glyph[1]] });
  }
  return out;
}

function splitGames(text: string): { headerText: string; moveText: string }[] {
  const lines = text.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '').split('\n');
  const games: { headerText: string; moveText: string }[] = [];
  let head: string[] = [];
  let moves: string[] = [];
  let inMoves = false;
  const flush = () => {
    if (head.length || moves.join('').trim()) games.push({ headerText: head.join('\n'), moveText: moves.join('\n') });
    head = []; moves = []; inMoves = false;
  };
  for (const line of lines) {
    const t = line.trim();
    if (t.startsWith('[') && /^\[\s*\w+\s+"/.test(t)) {
      if (inMoves) flush();
      head.push(t);
    } else if (t) {
      inMoves = true;
      moves.push(line);
    } else if (inMoves) moves.push('');
  }
  flush();
  return games;
}

function readHeaders(text: string): Map<string, string> {
  const map = new Map<string, string>();
  const re = /\[\s*(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) map.set(m[1], m[2].replace(/\\(.)/g, '$1'));
  return map;
}

export function parsePgn(text: string): Game[] {
  return splitGames(text).map(({ headerText, moveText }) => readGame(readHeaders(headerText), moveText));
}

function readGame(headers: Map<string, string>, moveText: string): Game {
  const variant = (headers.get('Variant') ?? '').toLowerCase();
  const is960 = /960|fischer|frc/.test(variant);
  const fen = headers.get('FEN') ?? STANDARD_FEN;
  const errors: string[] = [];
  let game: Game;
  try {
    game = newGame(fen, is960);
  } catch (e) {
    errors.push(e instanceof FenError ? `FEN: ${e.message}` : String(e));
    game = newGame();
  }
  for (const [k, v] of headers) game.headers.set(k, v);
  game.errors = errors;

  let cur: Node = game.root;
  const stack: { cur: Node; dead: boolean }[] = [];
  let dead = false; // after an illegal move, skip the rest of this line
  let pendingBefore: string[] = [];
  let lastWasOpen = true;
  for (const tok of tokenize(moveText)) {
    if (tok.t === 'open') {
      stack.push({ cur, dead });
      if (cur.parent) cur = cur.parent; else dead = true;
      lastWasOpen = true;
      continue;
    }
    if (tok.t === 'close') {
      const top = stack.pop();
      if (top) { cur = top.cur; dead = top.dead; }
      pendingBefore = [];
      lastWasOpen = false;
      continue;
    }
    if (tok.t === 'result') {
      if (!game.headers.get('Result') || game.headers.get('Result') === '*') game.headers.set('Result', tok.v);
      continue;
    }
    if (dead) continue;
    if (tok.t === 'comment') {
      if (!tok.v) continue;
      if (lastWasOpen && cur !== game.root) pendingBefore.push(tok.v);
      else cur.comments.push(tok.v);
      continue;
    }
    if (tok.t === 'nag') {
      if (cur !== game.root && !cur.nags.includes(tok.v)) cur.nags.push(tok.v);
      continue;
    }
    // san
    const pos = Position.fromFen(cur.fen, game.chess960);
    try {
      const code = parseSanCode(pos, tok.v);
      const child = addMove(game, cur, pos, code);
      if (pendingBefore.length) { child.before.push(...pendingBefore); pendingBefore = []; }
      cur = child;
      lastWasOpen = false;
    } catch (e) {
      errors.push(`Move ${Math.floor(cur.ply / 2) + 1}${cur.ply % 2 ? '...' : '.'} ${tok.v}: ${(e as Error).message}`);
      dead = true;
    }
  }
  if (!game.headers.has('Result')) game.headers.set('Result', '*');
  return game;
}

// ---------- writing ----------

const ROSTER = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result'];

function esc(s: string) {
  return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function cleanComment(s: string) {
  return s.replace(/}/g, ')');
}

export function makePgn(game: Game): string {
  const lines: string[] = [];
  const h = new Map(game.headers);
  const defaults: Record<string, string> = { Event: '?', Site: '?', Date: '????.??.??', Round: '?', White: '?', Black: '?', Result: '*' };
  for (const k of ROSTER) lines.push(`[${k} "${esc(h.get(k) ?? defaults[k])}"]`);
  for (const [k, v] of h) if (!ROSTER.includes(k)) lines.push(`[${k} "${esc(v)}"]`);
  lines.push('');
  const words: string[] = [];
  for (const c of game.root.comments) words.push(`{ ${cleanComment(c)} }`);
  writeLine(game.root, words, true);
  words.push(h.get('Result') ?? '*');
  // wrap at 80 columns
  let line = '';
  const out: string[] = [];
  for (const w of words) {
    if (line && line.length + 1 + w.length > 80) { out.push(line); line = w; }
    else line = line ? line + ' ' + w : w;
  }
  if (line) out.push(line);
  return lines.join('\n') + '\n' + out.join('\n') + '\n';
}

function moveWords(node: Node, forceNumber: boolean): string[] {
  const w: string[] = [];
  for (const c of node.before) w.push(`{ ${cleanComment(c)} }`);
  const parentPly = node.ply - 1;
  const num = Math.floor(parentPly / 2) + 1;
  const white = parentPly % 2 === 0;
  let s = '';
  if (white) s = `${num}. `;
  else if (forceNumber) s = `${num}... `;
  w.push(s + node.san);
  for (const n of node.nags) w.push(`$${n}`);
  for (const c of node.comments) w.push(`{ ${cleanComment(c)} }`);
  return w;
}

/** Write the line continuing from parent: main child, then sibling variations in brackets, then on. */
function writeLine(parent: Node, words: string[], forceNumber: boolean) {
  let node = parent;
  let force = forceNumber;
  while (node.children.length) {
    const [main, ...alts] = node.children;
    words.push(...moveWords(main, force));
    force = main.comments.length > 0 || main.nags.length > 0;
    for (const alt of alts) {
      words.push('(' + moveWords(alt, true).join(' '));
      const before = words.length;
      writeLine(alt, words, alt.comments.length > 0);
      if (words.length > before) words[words.length - 1] += ')';
      else words[words.length - 1] += ')';
      force = true;
    }
    node = main;
  }
}

// ---------- tree helpers ----------

export function mainline(game: Game): Node[] {
  const out: Node[] = [];
  let n = game.root;
  while (n.children.length) { n = n.children[0]; out.push(n); }
  return out;
}

export function pathTo(node: Node): Node[] {
  const out: Node[] = [];
  for (let n: Node | undefined = node; n; n = n.parent) out.unshift(n);
  return out;
}

export function findNode(root: Node, id: number): Node | undefined {
  if (root.id === id) return root;
  for (const c of root.children) {
    const f = findNode(c, id);
    if (f) return f;
  }
  return undefined;
}

/** Move a variation one step up among its siblings (to the main line when first). */
export function promoteVariation(node: Node) {
  const p = node.parent;
  if (!p) return;
  const i = p.children.indexOf(node);
  if (i > 0) { p.children.splice(i, 1); p.children.splice(i - 1, 0, node); }
}

/** Promote every variation on the path so this node is on the main line. */
export function makeMainline(node: Node) {
  for (let n: Node | undefined = node; n?.parent; n = n.parent) {
    const p = n.parent;
    const i = p.children.indexOf(n);
    if (i > 0) { p.children.splice(i, 1); p.children.unshift(n); }
  }
}

export function deleteNode(node: Node) {
  const p = node.parent;
  if (!p) return;
  p.children = p.children.filter((c) => c !== node);
}

/** Is node on the main line (first child all the way from the root)? */
export function isMainline(node: Node): boolean {
  for (let n: Node | undefined = node; n?.parent; n = n.parent) if (n.parent.children[0] !== n) return false;
  return true;
}
