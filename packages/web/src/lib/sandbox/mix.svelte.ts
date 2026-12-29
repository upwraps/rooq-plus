/** Your own pieces, and your own mix of rules and pieces. Kept on this device. */
import { MIX_STARTS, SWITCHES, mixRules, toggle } from './variants';
import { FAIRIES } from './pieces';
import type { Fairy, Rules } from './engine';

export type Slot = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export const SLOTS: [Slot, string][] = [['p', 'Pawns'], ['n', 'Knights'], ['b', 'Bishops'], ['r', 'Rooks'], ['q', 'Queens'], ['k', 'Kings']];
export type Who = 'both' | 'white' | 'black';
const KEY = 'rooq.sandbox.mine.v1';

class Mine {
  pieces = $state.raw<Fairy[]>([]);
  start = $state<Rules['start']>('normal');
  keys = $state.raw<string[]>(['portals', 'explode']);
  slots = $state.raw<Partial<Record<Slot, string>>>({});
  who = $state<Who>('both');

  constructor() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      if (d?.v === 1) {
        this.pieces = (d.pieces as Fairy[]).filter((p) => p && p.id && Array.isArray(p.steps));
        if (MIX_STARTS.some(([s]) => s === d.start)) this.start = d.start;
        this.keys = (d.keys as string[]).filter((k) => SWITCHES.some((s) => s.key === k));
        this.slots = d.slots ?? {};
        if (['both', 'white', 'black'].includes(d.who)) this.who = d.who;
      }
    } catch { /* blocked or broken: start clean */ }
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify({ v: 1, pieces: this.pieces, start: this.start, keys: this.keys, slots: this.slots, who: this.who })); } catch { /* full or blocked */ } }

  piece(id: string | undefined): Fairy | undefined { return id ? this.pieces.find((p) => p.id === id) ?? FAIRIES.find((p) => p.id === id) : undefined; }
  put(p: Fairy) {
    this.pieces = this.pieces.some((x) => x.id === p.id) ? this.pieces.map((x) => (x.id === p.id ? p : x)) : [...this.pieces, p];
    this.save();
  }
  remove(id: string) {
    this.pieces = this.pieces.filter((p) => p.id !== id);
    this.slots = Object.fromEntries(Object.entries(this.slots).filter(([, v]) => v !== id));
    this.save();
  }
  flip(key: string) { this.keys = toggle(this.keys, key); this.save(); }
  setStart(s: Rules['start']) { this.start = s; this.save(); }
  setSlot(s: Slot, id: string) { const n = { ...this.slots }; if (id) n[s] = id; else delete n[s]; this.slots = n; this.save(); }
  setWho(w: Who) { this.who = w; this.save(); }
  clear() { this.keys = []; this.slots = {}; this.start = 'normal'; this.who = 'both'; this.save(); }
  /** three or four rules out of the hat */
  shuffle() {
    let keys: string[] = [];
    const n = 3 + Math.floor(Math.random() * 2);
    for (let i = 0; i < 60 && keys.length < n; i++) { const k = SWITCHES[Math.floor(Math.random() * SWITCHES.length)].key; if (!keys.includes(k)) keys = toggle(keys, k); }
    this.keys = keys;
    this.save();
  }

  get rules(): Rules {
    const used: Fairy[] = [], at = (s: Slot): number => {
      const p = this.piece(this.slots[s]);
      if (!p) return -1;
      let i = used.findIndex((u) => u.id === p.id);
      if (i < 0) { i = used.length; used.push(p); }
      return i;
    };
    const row = [-1, at('p'), at('n'), at('b'), at('r'), at('q')], king = at('k');
    const r = mixRules(this.start, this.keys, used.length > 0);
    if (!used.length) return r;
    // each piece gets a letter of its own for the move list: its first free one
    const taken = new Set('pnbrqk');
    r.pieces = used.map((p) => {
      const l = [...p.name.toLowerCase().replace(/[^a-z]/g, ''), ...'acdefghijlmostuvwxyz'].find((c) => !taken.has(c))!;
      taken.add(l);
      return { ...p, l };
    });
    const none = [-1, -1, -1, -1, -1, -1];
    r.swap = [this.who === 'black' ? none : row, this.who === 'white' ? none : row];
    if (king >= 0) r.kingAs = [this.who === 'black' ? -1 : king, this.who === 'white' ? -1 : king];
    return r;
  }
}
export const mine = new Mine();
