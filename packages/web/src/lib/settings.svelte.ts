import { B } from './base';
import { THEMES, ACCENTS, TOKENS, PAINT_KEY, themeVars, themeOf, accentOf, DEFAULT_THEME, DEFAULT_ACCENT } from './theme';

export interface BoardTheme { id: string; name: string; light: string; dark: string }

export const BOARD_THEMES: BoardTheme[] = [
  { id: 'walnut', name: 'Walnut', light: '#e3cfb0', dark: '#8f6447' },
  { id: 'stone', name: 'Warm stone', light: '#dad1c2', dark: '#9a8c7a' },
  { id: 'wine', name: 'Wine', light: '#efe3ce', dark: '#7b3342' },
  { id: 'slate', name: 'Slate', light: '#d4d2cd', dark: '#6e6c69' },
  { id: 'sand', name: 'Sand', light: '#efe5d1', dark: '#c4a57c' },
  { id: 'wood', name: 'Oak', light: '#ecd6b1', dark: '#b68962' },
  { id: 'green', name: 'Green', light: '#e9ecd2', dark: '#779a5a' },
  { id: 'graphite', name: 'Graphite', light: '#c4c4c9', dark: '#77777e' },
];

/**
 * Piece sets. Each set is a folder in public/pieces/<id>/ with wP.svg ... bK.svg, credited on the Credits page.
 * Licences checked against lila's COPYING.md: Apache, MIT, CC BY and CC BY-NC-SA (fine while Rooq is non-commercial);
 * cburnett under the BSD option of its Wikimedia Commons licence. To add a set: drop the folder in and add one line here.
 */
export interface PieceSet { id: string; name: string; author: string; authorUrl: string; licence: string; licenceUrl: string; source: string }
export const PIECE_SETS: PieceSet[] = [
  { id: 'staunty', name: 'Staunty', author: 'sadsnake1', authorUrl: 'https://lichess.org/@/sadsnake1', licence: 'CC BY-NC-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/', source: 'https://github.com/lichess-org/lila/tree/master/public/piece/staunty' },
  { id: 'cburnett', name: 'Cburnett', author: 'Colin M.L. Burnett', authorUrl: 'https://en.wikipedia.org/wiki/User:Cburnett', licence: 'BSD (Wikimedia Commons licence option)', licenceUrl: B + 'pieces/cburnett/LICENSE.md', source: 'https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces' },
  { id: 'california', name: 'California', author: 'Jerry S.', authorUrl: 'https://sites.google.com/view/jerrychess/home', licence: 'CC BY-NC-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/', source: 'https://github.com/lichess-org/lila/tree/master/public/piece/california' },
  { id: 'cardinal', name: 'Cardinal', author: 'sadsnake1', authorUrl: 'https://lichess.org/@/sadsnake1', licence: 'CC BY-NC-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/', source: 'https://github.com/lichess-org/lila/tree/master/public/piece/cardinal' },
  { id: 'maestro', name: 'Maestro', author: 'sadsnake1', authorUrl: 'https://lichess.org/@/sadsnake1', licence: 'CC BY-NC-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/', source: 'https://github.com/lichess-org/lila/tree/master/public/piece/maestro' },
  { id: 'fresca', name: 'Fresca', author: 'sadsnake1', authorUrl: 'https://lichess.org/@/sadsnake1', licence: 'CC BY-NC-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/', source: 'https://github.com/lichess-org/lila/tree/master/public/piece/fresca' },
  { id: 'tatiana', name: 'Tatiana', author: 'sadsnake1', authorUrl: 'https://lichess.org/@/sadsnake1', licence: 'CC BY-NC-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/', source: 'https://github.com/lichess-org/lila/tree/master/public/piece/tatiana' },
  { id: 'gioco', name: 'Gioco', author: 'sadsnake1', authorUrl: 'https://lichess.org/@/sadsnake1', licence: 'CC BY-NC-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/', source: 'https://github.com/lichess-org/lila/tree/master/public/piece/gioco' },
  { id: 'dubrovny', name: 'Dubrovny', author: 'sadsnake1', authorUrl: 'https://lichess.org/@/sadsnake1', licence: 'CC BY-NC-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/', source: 'https://github.com/lichess-org/lila/tree/master/public/piece/dubrovny' },
  { id: 'icpieces', name: 'IC Pieces', author: 'sadsnake1', authorUrl: 'https://lichess.org/@/sadsnake1', licence: 'CC BY-NC-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/', source: 'https://github.com/lichess-org/lila/tree/master/public/piece/icpieces' },
  { id: 'chessnut', name: 'Chessnut', author: 'Alexis Luengas', authorUrl: 'https://github.com/LexLuengas', licence: 'Apache 2.0', licenceUrl: B + 'pieces/chessnut/LICENSE.txt', source: 'https://github.com/LexLuengas/chessnut-pieces' },
  { id: 'fantasy', name: 'Fantasy', author: 'Maurizio Monge', authorUrl: 'https://github.com/maurimo', licence: 'MIT', licenceUrl: B + 'pieces/fantasy/LICENSE.txt', source: 'https://github.com/lichess-org/lila/tree/master/public/piece/fantasy' },
  { id: 'celtic', name: 'Celtic', author: 'Maurizio Monge', authorUrl: 'https://github.com/maurimo', licence: 'MIT', licenceUrl: B + 'pieces/celtic/LICENSE.txt', source: 'https://github.com/lichess-org/lila/tree/master/public/piece/celtic' },
  { id: 'spatial', name: 'Spatial', author: 'Maurizio Monge', authorUrl: 'https://github.com/maurimo', licence: 'MIT', licenceUrl: B + 'pieces/spatial/LICENSE.txt', source: 'https://github.com/lichess-org/lila/tree/master/public/piece/spatial' },
  { id: 'firi', name: 'Firi', author: 'James Faure', authorUrl: 'https://github.com/jfaure', licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/', source: 'https://github.com/lichess-org/lila/tree/master/public/piece/firi' },
  { id: 'cooke', name: 'Cooke', author: 'fejfar', authorUrl: 'https://github.com/fejfar', licence: 'CC BY-NC-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/', source: 'https://github.com/lichess-org/lila/tree/master/public/piece/cooke' },
  { id: 'anarcandy', name: 'Anarcandy', author: 'caderek', authorUrl: 'https://github.com/caderek', licence: 'CC BY-NC-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/', source: 'https://github.com/lichess-org/lila/tree/master/public/piece/anarcandy' },
  { id: 'caliente', name: 'Caliente', author: 'avi', authorUrl: 'https://github.com/avi-0', licence: 'CC BY-NC-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/', source: 'https://github.com/avi-0/caliente' },
];
export const DEFAULT_PIECES = 'staunty';

const CODES = ['wP', 'wN', 'wB', 'wR', 'wQ', 'wK', 'bP', 'bN', 'bB', 'bR', 'bQ', 'bK'];
/** CSS variables that point the board at a piece set (see pieces.css). */
export function pieceVars(set: string): string {
  return CODES.map((c) => `--pc-${c}: url('${B}pieces/${set}/${c}.svg')`).join('; ');
}

export const SPEEDS = [
  { ms: 0, name: 'Off' },
  { ms: 220, name: 'Slow' },
  { ms: 150, name: 'Normal' },
  { ms: 80, name: 'Fast' },
];

export type Coords = 'edge' | 'squares' | 'none';

/** sound sets (src/lib/sound.ts): two of real recordings, the first synthesised one, and none */
export type SoundTheme = 'wood' | 'crisp' | 'classic' | 'off';
export const SOUND_THEMES: { id: SoundTheme; name: string }[] = [
  { id: 'wood', name: 'Wood' },
  { id: 'crisp', name: 'Crisp' },
  { id: 'classic', name: 'Classic' },
  { id: 'off', name: 'Off' },
];
export const DEFAULT_VOLUME = 0.7;

export { THEMES, ACCENTS, themeVars } from './theme';
export type { Theme, Accent } from './theme';

const KEY = 'rooq.settings.v1';
const VER = 2;

class Settings {
  board = $state('walnut');
  pieces = $state(DEFAULT_PIECES);
  coords = $state<Coords>('edge');
  speed = $state(150);
  hints = $state(true);
  autoQueen = $state(false);
  name = $state('');
  volume = $state(DEFAULT_VOLUME);
  sound = $state<SoundTheme>('wood');
  theme_ = $state(DEFAULT_THEME);
  accent = $state(DEFAULT_ACCENT);

  constructor() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const s = JSON.parse(raw);
        // version 1 boards were cool greys and blues; v2 starts everyone on walnut
        if (s.ver === VER && BOARD_THEMES.some((t) => t.id === s.board)) this.board = s.board;
        if (PIECE_SETS.some((p) => p.id === s.pieces)) this.pieces = s.pieces;
        if (['edge', 'squares', 'none'].includes(s.coords)) this.coords = s.coords;
        if (SPEEDS.some((x) => x.ms === s.speed)) this.speed = s.speed;
        if (typeof s.hints === 'boolean') this.hints = s.hints;
        if (typeof s.autoQueen === 'boolean') this.autoQueen = s.autoQueen;
        // "Guest" was the old default name; you are "You" now unless you set a name
        if (typeof s.name === 'string' && s.name.trim() && s.name.trim() !== 'Guest') this.name = s.name.slice(0, 24);
        if (typeof s.volume === 'number' && s.volume >= 0 && s.volume <= 1) this.volume = s.volume;
        if (SOUND_THEMES.some((x) => x.id === s.sound)) this.sound = s.sound;
        // before sound sets, "Off" was a volume of 0
        else if (s.volume === 0) { this.sound = 'off'; this.volume = DEFAULT_VOLUME; }
        if (THEMES.some((x) => x.id === s.colours)) this.theme_ = s.colours;
        if (ACCENTS.some((x) => x.id === s.accent)) this.accent = s.accent;
      }
    } catch {
      /* storage blocked */
    }
    $effect.root(() => {
      $effect(() => {
        const s = { ver: VER, board: this.board, pieces: this.pieces, coords: this.coords, speed: this.speed, hints: this.hints, autoQueen: this.autoQueen, name: this.name, volume: this.volume, sound: this.sound, colours: this.theme_, accent: this.accent };
        try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
      });
      // colours: the default theme is app.css itself; any other choice sets every token on the root element, and the same
      // style is kept for index.html to put on the page before the first paint (no flash of Black + gold on load)
      $effect(() => {
        const root = document.documentElement.style;
        const t = themeOf(this.theme_), a = accentOf(this.accent);
        for (const k of TOKENS) root.removeProperty(k);
        let paint = '';
        if (t.id !== DEFAULT_THEME || a.id !== DEFAULT_ACCENT) {
          const vars = themeVars(t, a);
          for (const k of TOKENS) root.setProperty(k, vars[k]);
          paint = TOKENS.map((k) => k + ': ' + vars[k]).join('; ');
        }
        try { if (paint) localStorage.setItem(PAINT_KEY, paint); else localStorage.removeItem(PAINT_KEY); } catch { /* ignore */ }
      });
    });
  }

  get theme(): BoardTheme {
    return BOARD_THEMES.find((t) => t.id === this.board) ?? BOARD_THEMES[0];
  }

  /** Inline style for a board host: squares and pieces. */
  get boardStyle(): string {
    return `--rq-light: ${this.theme.light}; --rq-dark: ${this.theme.dark}; ${pieceVars(this.pieces)}`;
  }

  get displayName(): string {
    return this.name.trim() || 'You';
  }

  /** a player name that means you: your name, "You", or "Guest" from games saved before names changed */
  isMe(n: string | undefined): boolean {
    const v = (n ?? '').trim().toLowerCase();
    return !!v && (v === this.displayName.toLowerCase() || v === 'you' || v === 'guest');
  }
}

export const settings = new Settings();

/**
 * Arrow colours for the board. No gold (that is for primary buttons) and no blue.
 * green: the default arrow and the best move (the same green as the Best label); red: wine; blue: cream; yellow: bronze.
 */
export const BRUSHES = {
  green: { color: '#8fb86a', opacity: 0.85, width: 7 },
  red: { color: '#c24a5e', opacity: 0.95, width: 10 },
  blue: { color: '#efe3ce', opacity: 0.9, width: 10 },
  yellow: { color: '#b8854f', opacity: 0.95, width: 10 },
  paleBlue: { color: '#efe3ce', opacity: 0.45, width: 15 },
  paleGreen: { color: '#8fb86a', opacity: 0.5, width: 15 },
  paleRed: { color: '#c24a5e', opacity: 0.45, width: 15 },
  /** hints: the accent gold, so hints stay inside black and gold */
  gold: { color: '#e0b64a', opacity: 0.95, width: 10 },
};
