import { B } from '../base';
/** The socket to an online Sandbox game: reconnects by itself, and hands every message to the game. */
import type { Offer, SandboxView } from '@rooq/online/sandbox';
import type { Rules } from './engine';
import { logEv } from '../log';
import { guest, wsUrl } from '../online/guest.svelte';

export class Net {
  conn = $state<'connecting' | 'open' | 'lost' | 'gone' | 'full'>('connecting');
  v = $state.raw<SandboxView | null>(null);
  error = $state('');
  now = $state(0);
  private got = 0;
  private ws: WebSocket | null = null;
  private tries = 0;
  private timer = 0;
  private beat = 0;
  private errs = 0;
  private done = false;
  constructor(readonly code: string, private onview: (v: SandboxView) => void, private onbad: () => void) {}

  start() { this.connect(); this.beat = window.setInterval(() => { this.now = performance.now(); if (this.ws?.readyState === 1 && Math.floor(this.now / 1000) % 20 === 0) this.ws.send('ping'); }, 1000); }
  stop() { this.done = true; clearTimeout(this.timer); clearInterval(this.beat); try { this.ws?.close(1000); } catch { /* closed */ } this.ws = null; }

  private connect() {
    if (this.done) return;
    const ws = new WebSocket(wsUrl('sandbox/room/' + this.code));
    this.ws = ws;
    ws.onopen = () => { this.tries = 0; ws.send(JSON.stringify({ t: 'hello', key: guest.key, name: guest.name })); };
    ws.onmessage = (e) => {
      if (e.data === 'pong') return;
      let m: SandboxView | { t: 'err'; msg: string } | { t: 'gone' } | { t: 'full' };
      try { m = JSON.parse(String(e.data)); } catch { return; }
      if (m.t === 'sandbox') { this.conn = 'open'; this.got = this.now = performance.now(); this.v = m; this.onview(m); }
      else if (m.t === 'err') { this.error = m.msg; clearTimeout(this.errs); this.errs = window.setTimeout(() => (this.error = ''), 4000); this.onbad(); }
      else this.conn = m.t;
    };
    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      logEv('sandbox-ws-close', { code: this.code, closeCode: ev.code });
      this.ws = null;
      if (this.done || this.conn === 'gone' || this.conn === 'full') return;
      this.conn = this.v ? 'lost' : 'connecting';
      this.timer = window.setTimeout(() => this.connect(), Math.min(5000, 400 * 2 ** this.tries++));
    };
  }
  send(m: object): boolean { if (this.ws?.readyState !== 1) return false; this.ws.send(JSON.stringify(m)); return true; }
  offer(k: Offer, a: 'offer' | 'accept' | 'decline' = 'offer') { this.send({ t: 'offer', k, a }); }
  /** seconds until you may take the win from someone who left; null while they are here */
  get claimIn(): number | null { const c = this.v?.claimIn; return c === null || c === undefined ? null : Math.max(0, Math.ceil((c - (this.now - this.got)) / 1000)); }
}

/** make an online game: its code, or what went wrong */
export async function createNet(variant: string, rules: Rules, color: string): Promise<{ code?: string; error?: string }> {
  try {
    const res = await fetch(B + 'api/online/sandbox/new', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ variant, color, key: guest.key, name: guest.name, ...(variant === 'mix' ? { rules } : {}) }) });
    const j = (await res.json().catch(() => ({}))) as { code?: string; error?: string };
    return res.ok && j.code ? { code: j.code } : { error: j.error ?? 'Could not make a game. Try again.' };
  } catch { return { error: 'Could not reach the game server. Check the connection and try again.' }; }
}
