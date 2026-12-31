import { B } from '../base';
/** The quick pair lobby: who is here, who is waiting at which clock, and pairing. Open only while its page is. */
import type { ServerMsg } from '@rooq/online/protocol';
import { logEv } from '../log';
import { guest, wsUrl } from './guest.svelte';

class LobbyClient {
  conn = $state<'off' | 'connecting' | 'open' | 'failed'>('off');
  online = $state(0);
  games = $state(0);
  seeks = $state.raw<Record<string, number>>({});
  mine = $state<string | null>(null);
  /** a clock to seek as soon as the lobby is open (Home's Play online) */
  want: string | null = null;
  private ws: WebSocket | null = null;
  private tries = 0;
  private timer = 0;
  private users = 0;
  private onpair: ((code: string) => void) | null = null;

  open(onpair: (code: string) => void) {
    this.onpair = onpair;
    if (this.users++ === 0) this.connect();
  }
  close() {
    if (--this.users > 0) return;
    this.users = 0;
    clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = null;
    try { ws?.close(1000); } catch { /* closed */ }
    this.conn = 'off';
    this.mine = null;
  }
  retry() { this.tries = 0; this.connect(); }

  private connect() {
    this.conn = 'connecting';
    let ws: WebSocket;
    try { ws = new WebSocket(wsUrl('lobby')); } catch { this.conn = 'failed'; return; }
    this.ws = ws;
    logEv('lobby-connect', { tries: this.tries });
    ws.onopen = () => { logEv('lobby-open'); this.tries = 0; ws.send(JSON.stringify({ t: 'hello', key: guest.key, name: guest.name })); };
    ws.onmessage = (e) => {
      let m: ServerMsg;
      try { m = JSON.parse(String(e.data)); } catch { return; }
      if (m.t === 'lobby') {
        this.conn = 'open'; this.online = m.online; this.games = m.games; this.seeks = m.seeks; this.mine = m.mine;
        if (this.want && !this.mine) { const w = this.want; this.want = null; this.seek(w); }
      }
      else if (m.t === 'paired') { logEv('lobby-paired', { code: m.code }); this.mine = null; this.onpair?.(m.code); }
    };
    ws.onclose = (ev) => {
      logEv('lobby-close', { closeCode: ev.code, clean: ev.wasClean });
      if (this.ws !== ws) return;
      this.ws = null;
      this.mine = null;
      if (this.tries >= 4) { this.conn = 'failed'; return; }
      this.conn = 'connecting';
      this.timer = window.setTimeout(() => this.connect(), 600 * 2 ** this.tries++);
    };
  }

  seek(tc: string) {
    if (this.ws?.readyState !== 1) return;
    if (this.mine === tc) { this.cancel(); return; }
    logEv('lobby-seek', { tc });
    this.ws.send(JSON.stringify({ t: 'seek', tc }));
    this.mine = tc;
  }
  cancel() {
    this.ws?.readyState === 1 && this.ws.send(JSON.stringify({ t: 'cancel' }));
    this.mine = null;
  }
}

export const lobby = new LobbyClient();

/** Make a friend game: the code, or what went wrong. */
export async function createGame(tc: string, color: string): Promise<{ code?: string; error?: string }> {
  try {
    const res = await fetch(B + 'api/online/new', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tc, color, key: guest.key, name: guest.name }) });
    const j = (await res.json().catch(() => ({}))) as { code?: string; error?: string };
    if (res.ok && j.code) return { code: j.code };
    return { error: j.error ?? 'Could not make a game. Try again.' };
  } catch {
    return { error: 'Could not reach the game server. Check the connection and try again.' };
  }
}

/** Is there a game with this code? */
export async function peek(code: string): Promise<{ status: string } | null> {
  try {
    const res = await fetch(B + 'api/online/peek/' + code);
    return res.ok ? await res.json() : null;
  } catch { return null; }
}
