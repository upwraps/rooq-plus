/**
 * Board and app sounds.
 *
 * Wood and Crisp are real recordings, all CC0 (listed on the Credits page and in docs/sounds/SOURCES.md), cut to start
 * on the hit, levelled, faded and encoded by scripts/sounds/build.py: Opus in WebM, and MP3 for browsers that cannot
 * decode WebM Opus (older Safari). The files of the chosen set are fetched after the first paint (cached for a year:
 * the folder is versioned), decoded once into AudioBuffers when the page is first clicked or typed on (browsers only
 * start audio after that), and played through Web Audio, so a move sounds the moment it lands. Moves and captures have
 * three takes each, picked at random, never the same one twice in a row. Classic is the old synthesised set.
 */
import { settings, type SoundTheme } from './settings.svelte';
import { ALL_SOUNDS, BASE, filesOf, isRecorded, themeFiles, type Sound } from './soundfiles';

export { SOUND_SOURCES, soundForSan, type Sound } from './soundfiles';

let ctx: AudioContext | null = null;
function ac(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null;
  ctx ??= new AudioContext({ latencyHint: 'interactive' });
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

// ---- files ----

type Ext = 'webm' | 'mp3';
let ext: Ext | null = null;
function format(): Ext {
  if (!ext) {
    const a = typeof document === 'undefined' ? null : document.createElement('audio');
    ext = a?.canPlayType('audio/webm; codecs="opus"') ? 'webm' : 'mp3';
  }
  return ext;
}
interface Clip { buf: AudioBuffer; lead: number }
const bytes = new Map<string, Promise<ArrayBuffer | null>>();
const clips = new Map<string, Clip>();
const decoding = new Map<string, Promise<Clip | null>>();

function fetchBytes(path: string, e: Ext = format()): Promise<ArrayBuffer | null> {
  const key = path + '.' + e;
  let p = bytes.get(key);
  if (!p) {
    p = fetch(BASE + key).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    bytes.set(key, p);
  }
  return p;
}

/** where the hit starts in a decoded file (an encoder can put a few ms of silence first): played from there */
function leadIn(b: AudioBuffer): number {
  const d = b.getChannelData(0), n = Math.min(d.length, Math.round(b.sampleRate * 0.1));
  for (let i = 0; i < n; i++) if (Math.abs(d[i]) > 0.004) return Math.max(0, i - b.sampleRate * 0.001) / b.sampleRate;
  return 0;
}

async function decode(c: AudioContext, path: string): Promise<Clip | null> {
  // WebM first where the browser says it plays it; MP3 when it does not, or when decoding the WebM fails
  for (const e of format() === 'webm' ? (['webm', 'mp3'] as const) : (['mp3'] as const)) {
    const data = await fetchBytes(path, e);
    if (!data) continue;
    try {
      const buf = await c.decodeAudioData(data.slice(0));
      return { buf, lead: leadIn(buf) };
    } catch {
      if (e === 'webm') ext = 'mp3';
    }
  }
  return null;
}

function clip(c: AudioContext, path: string): Promise<Clip | null> {
  let p = decoding.get(path);
  if (!p) {
    p = decode(c, path).then((k) => {
      if (k) clips.set(path, k);
      else decoding.delete(path);
      return k;
    });
    decoding.set(path, p);
  }
  return p;
}

/** Fetch a set's files, and decode them once audio is allowed. Resolves when they are ready (or failed). */
export async function loadTheme(theme: SoundTheme): Promise<void> {
  if (!isRecorded(theme)) return;
  const files = themeFiles(theme);
  if (!ctx) { await Promise.all(files.map((f) => fetchBytes(f))); return; }
  const c = ctx;
  await Promise.all(files.map((f) => clip(c, f)));
}

const GESTURES = ['pointerdown', 'keydown', 'touchend'] as const;
function unlock() {
  const c = ac();
  if (!c) return;
  void loadTheme(settings.sound);
  if (c.state === 'running') for (const g of GESTURES) window.removeEventListener(g, unlock, true);
}

let started = false;
/**
 * Called once at start: the chosen set's files after the first paint; audio on the first click or key. Resolves once
 * the set has loaded (or failed), so other background loading can wait its turn.
 */
export function initSounds(): Promise<void> {
  if (started || typeof window === 'undefined') return Promise.resolve();
  started = true;
  for (const g of GESTURES) window.addEventListener(g, unlock, { capture: true, passive: true });
  const idle = (fn: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 2500 }) : setTimeout(fn, 800));
  return new Promise((done) => {
    const go = () => idle(() => void loadTheme(settings.sound).catch(() => undefined).finally(done));
    if (document.readyState === 'complete') go();
    else window.addEventListener('load', go, { once: true });
  });
}

// ---- playing ----

/** recent plays, for the tests and the latency check (not personal data) */
export const soundLog: { kind: Sound; file: string; at: number; when: number; ctxTime: number; lead: number; base: number; out: number }[] = [];
(globalThis as { __rqSound?: unknown }).__rqSound = {
  log: soundLog, clips, kinds: ALL_SOUNDS, filesOf, load: loadTheme, play: playSound,
  get ctx() { return ctx; }, get ext() { return ext; },
};

const last = new Map<string, number>();
/** a random take, never the one played last time */
function pick(key: string, n: number): number {
  if (n < 2) return 0;
  const prev = last.get(key) ?? -1;
  let i = Math.floor(Math.random() * (prev < 0 ? n : n - 1));
  if (prev >= 0 && i >= prev) i++;
  last.set(key, i);
  return i;
}

/** loudness: the slider is linear to the ear, so the gain is its square */
const gainOf = (v: number) => Math.max(0, Math.min(1, v)) ** 2;

function startClip(c: AudioContext, k: Clip, volume: number, kind: Sound, file: string, at: number) {
  const src = c.createBufferSource(), g = c.createGain();
  src.buffer = k.buf;
  g.gain.value = gainOf(volume);
  src.connect(g).connect(c.destination);
  src.start(0, k.lead);
  soundLog.push({ kind, file, at, when: performance.now(), ctxTime: c.currentTime, lead: k.lead, base: c.baseLatency ?? 0, out: (c as { outputLatency?: number }).outputLatency ?? 0 });
  if (soundLog.length > 50) soundLog.shift();
}

export function playSound(kind: Sound, theme: SoundTheme = settings.sound, volume: number = settings.volume) {
  if (theme === 'off' || !volume) return;
  const c = ac();
  if (!c) return;
  if (theme === 'classic') { classic(c, kind, gainOf(volume)); return; }
  const files = filesOf(theme, kind);
  if (!files.length) return;
  const file = files[pick(theme + kind, files.length)];
  const at = performance.now();
  const k = clips.get(file);
  if (k) { startClip(c, k, volume, kind, file, at); return; }
  // not decoded yet (the first sound after a reload): play it if it is ready soon, never late
  void clip(c, file).then((k2) => { if (k2 && performance.now() - at < 150) startClip(c, k2, volume, kind, file, at); });
}

/** A short sample of a set: a move, a capture and a check. */
export async function previewTheme(theme: SoundTheme) {
  if (theme === 'off') return;
  const c = ac();
  if (!c) return;
  await loadTheme(theme);
  (['move', 'capture', 'check'] as const).forEach((k, i) => setTimeout(() => playSound(k, theme), i * 380));
}

// ---- Classic: the first, synthesised set ----

function knock(c: AudioContext, t: number, freq: number, gain: number, len = 0.09) {
  const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
  o.type = 'triangle';
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(freq * 0.55, t + len);
  f.type = 'lowpass';
  f.frequency.value = 2400;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(f).connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + len + 0.02);
}
/** a soft bell: sine with a quiet octave */
function bell(c: AudioContext, t: number, freq: number, gain: number, len = 0.35) {
  for (const [mul, g0] of [[1, 1], [2, 0.18]] as const) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq * mul, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain * g0, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + len + 0.02);
  }
}
/** a low falling buzz */
function buzz(c: AudioContext, t: number, gain: number) {
  const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(190, t);
  o.frequency.exponentialRampToValueAtTime(110, t + 0.22);
  f.type = 'lowpass';
  f.frequency.value = 900;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
  o.connect(f).connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + 0.3);
}

function classic(c: AudioContext, kind: Sound, v: number) {
  const t = c.currentTime + 0.005;
  const g = 0.5 * v;
  if (kind === 'move') knock(c, t, 420, g);
  else if (kind === 'castle') { knock(c, t, 420, g); knock(c, t + 0.11, 380, g * 0.8); }
  else if (kind === 'premove') knock(c, t, 520, g * 0.35, 0.05);
  else if (kind === 'capture') { knock(c, t, 300, g * 1.2, 0.12); knock(c, t + 0.035, 520, g * 0.6); }
  else if (kind === 'check' || kind === 'promote') { knock(c, t, 660, g * 0.8, 0.12); knock(c, t + 0.09, 880, g * 0.7, 0.14); }
  else if (kind === 'good' || kind === 'notify') bell(c, t, 880, g * 0.32, 0.22);
  else if (kind === 'solved' || kind === 'lesson') { bell(c, t, 659, g * 0.36, 0.3); bell(c, t + 0.08, 880, g * 0.34, 0.32); bell(c, t + 0.16, 1319, g * 0.26, 0.5); }
  else if (kind === 'combo') { bell(c, t, 1047, g * 0.3, 0.2); bell(c, t + 0.06, 1568, g * 0.22, 0.3); }
  else if (kind === 'bad') buzz(c, t, g * 0.45);
  else if (kind === 'illegal') buzz(c, t, g * 0.25);
  else if (kind === 'tick') knock(c, t, 1200, g * 0.35, 0.05);
  else if (kind === 'lowtime') { knock(c, t, 1200, g * 0.35, 0.05); knock(c, t + 0.25, 1000, g * 0.35, 0.05); }
  else if (kind === 'go' || kind === 'start') { bell(c, t, 523, g * 0.3, 0.18); bell(c, t + 0.1, 784, g * 0.34, 0.4); }
  else if (kind === 'over' || kind === 'lose' || kind === 'draw') { bell(c, t, 784, g * 0.3, 0.3); bell(c, t + 0.14, 659, g * 0.3, 0.3); bell(c, t + 0.28, 523, g * 0.3, 0.6); }
  else { knock(c, t, 392, g * 0.7, 0.4); knock(c, t + 0.12, 523, g * 0.6, 0.45); knock(c, t + 0.24, 659, g * 0.55, 0.55); }
}
