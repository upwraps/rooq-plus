/** UCI text handling. No engine code lives here: the engine is a separate program in a worker. */

/** Score from the side to move's point of view. */
export interface Score {
  cp?: number;
  /** mate in n moves; negative = being mated; 0 = side to move is mated */
  mate?: number;
}

export interface Line {
  multipv: number;
  depth: number;
  score: Score;
  /** UCI moves */
  pv: string[];
  nodes: number;
  bound?: 'lower' | 'upper';
}

export interface Info extends Partial<Line> {
  seldepth?: number;
  nps?: number;
  time?: number;
}

/** Read one "info ..." line. Returns undefined for lines that carry no search result (strings, currmove). */
export function parseInfo(text: string): Info | undefined {
  if (!text.startsWith('info ')) return undefined;
  const t = text.split(/\s+/);
  const out: Info = {};
  for (let i = 1; i < t.length; i++) {
    const k = t[i];
    switch (k) {
      case 'depth': out.depth = +t[++i]; break;
      case 'seldepth': out.seldepth = +t[++i]; break;
      case 'multipv': out.multipv = +t[++i]; break;
      case 'nodes': out.nodes = +t[++i]; break;
      case 'nps': out.nps = +t[++i]; break;
      case 'time': out.time = +t[++i]; break;
      case 'score': {
        const kind = t[++i];
        const v = +t[++i];
        out.score = kind === 'mate' ? { mate: v } : { cp: v };
        if (t[i + 1] === 'lowerbound') { out.bound = 'lower'; i++; }
        else if (t[i + 1] === 'upperbound') { out.bound = 'upper'; i++; }
        break;
      }
      case 'pv': out.pv = t.slice(i + 1).filter(Boolean); i = t.length; break;
      case 'string': return undefined;
      case 'currmove': case 'currmovenumber': return undefined;
      default: break;
    }
  }
  if (!out.score || !out.pv?.length) return undefined;
  out.multipv ??= 1;
  return out;
}

/** Keeps the newest exact line per multipv slot while a search runs. */
export class LineBook {
  private lines = new Map<number, Line>();
  add(info: Info) {
    if (!info.score || !info.pv?.length) return;
    const k = info.multipv ?? 1;
    const prev = this.lines.get(k);
    // a bound line only replaces a line of a shallower depth
    if (info.bound && prev && !prev.bound && (prev.depth ?? 0) >= (info.depth ?? 0)) return;
    this.lines.set(k, { multipv: k, depth: info.depth ?? 0, score: info.score, pv: info.pv, nodes: info.nodes ?? 0, bound: info.bound });
  }
  result(): Line[] {
    return [...this.lines.values()].sort((a, b) => a.multipv - b.multipv);
  }
}
