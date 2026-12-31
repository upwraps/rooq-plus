import { B } from '../base';
/** You as a guest online: a stable local id, a secret key that holds your seat, and a name others see. Local only. */
import { cleanName } from '@rooq/online/protocol';

const KEY = 'rooq.guest.v1';
const hex = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');

class Guest {
  id = '';
  key = '';
  name = $state('');
  constructor() {
    let v: { id?: string; key?: string; name?: string } = {};
    try { v = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* new */ }
    this.id = typeof v.id === 'string' && /^[0-9a-f]{16}$/.test(v.id) ? v.id : hex(8);
    this.key = typeof v.key === 'string' && /^[0-9a-f]{32}$/.test(v.key) ? v.key : hex(16);
    this.name = cleanName(v.name, 'Guest ' + (1000 + Math.floor(Math.random() * 9000)));
    this.save();
  }
  setName(n: string) {
    this.name = cleanName(n, this.name);
    this.save();
  }
  private save() {
    try { localStorage.setItem(KEY, JSON.stringify({ id: this.id, key: this.key, name: this.name })); } catch { /* full */ }
  }
}

export const guest = new Guest();

/** the server's address for a path under /api/online */
export function wsUrl(path: string): string {
  return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + B + 'api/online/' + path;
}
