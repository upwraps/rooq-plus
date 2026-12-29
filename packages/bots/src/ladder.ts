/** The bot ladder: one named personality per 100 points, 400 to 2200 (lichess rapid scale). */
import CALIB from './data/calib.json';
import type { ModelId } from './config';
import type { Style, Temperament } from './types';

export interface Persona {
  id: string;
  band: number;
  name: string;
  line: string;
  temperament: Temperament;
}

export const LADDER: Persona[] = [
  { band: 400, name: 'Nell', temperament: 'steady', line: 'Knows how the pieces move.' },
  { band: 500, name: 'Otto', temperament: 'aggressive', line: 'Takes anything it can.' },
  { band: 600, name: 'Ruth', temperament: 'steady', line: 'Plays the first idea.' },
  { band: 700, name: 'Wes', temperament: 'trappy', line: 'Attacks and hopes.' },
  { band: 800, name: 'Ivy', temperament: 'aggressive', line: 'Goes after the king.' },
  { band: 900, name: 'Sam', temperament: 'solid', line: 'Careful, still slips.' },
  { band: 1000, name: 'Mara', temperament: 'steady', line: 'Sees one-move threats.' },
  { band: 1100, name: 'Theo', temperament: 'solid', line: 'Prefers quiet moves.' },
  { band: 1200, name: 'June', temperament: 'trappy', line: 'Leaves bait out.' },
  { band: 1300, name: 'Hugo', temperament: 'aggressive', line: 'Likes checks and captures.' },
  { band: 1400, name: 'Lena', temperament: 'solid', line: 'Builds slowly and waits.' },
  { band: 1500, name: 'Felix', temperament: 'steady', line: 'A typical club player.' },
  { band: 1600, name: 'Rosa', temperament: 'trappy', line: 'Sets small problems.' },
  { band: 1700, name: 'Abe', temperament: 'aggressive', line: 'Plays for the attack.' },
  { band: 1800, name: 'Kit', temperament: 'solid', line: 'Hard to rattle.' },
  { band: 1900, name: 'Vera', temperament: 'steady', line: 'Few mistakes, no hurry.' },
  { band: 2000, name: 'Omar', temperament: 'aggressive', line: 'Sharp and quick.' },
  { band: 2100, name: 'Iris', temperament: 'trappy', line: 'Waits for the slip.' },
  { band: 2200, name: 'Max', temperament: 'solid', line: 'Takes no risks.' },
].map((p) => ({ ...p, id: p.name.toLowerCase() }) as Persona);

export const MIN_BAND = 400, MAX_BAND = 2200;

export function personaAt(band: number): Persona {
  const b = Math.max(MIN_BAND, Math.min(MAX_BAND, Math.round(band / 100) * 100));
  return LADDER.find((p) => p.band === b)!;
}

export const TEMPERAMENT_NAME: Record<Temperament, string> = { aggressive: 'Aggressive', solid: 'Solid', trappy: 'Trappy', steady: 'Steady' };

type Calib = { models: Record<ModelId, Record<string, { T: number; slip: number }>> };

/** Calibrated play settings for a band and model (temperature, slip rate). */
export function styleOf(p: Persona, model: ModelId): Style {
  const c = (CALIB as unknown as Calib).models[model]?.[String(p.band)] ?? { T: 1, slip: 0 };
  return { temperature: c.T, slip: c.slip, temperament: p.temperament };
}
