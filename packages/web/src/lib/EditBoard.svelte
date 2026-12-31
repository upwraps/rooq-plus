<script lang="ts">
  import { B } from './base';
  /**
   * The analysis board in edit mode, in the board's own place and size: drag a piece to move it, drag it off the board
   * to take it off, right-click to take one off, click a square to place the piece chosen in the spare pieces.
   */
  import { editor as ed } from './editor.svelte';
  import { settings } from './settings.svelte';

  const order = $derived(ed.orient === 'white'
    ? Array.from({ length: 64 }, (_, i) => (7 - Math.floor(i / 8)) * 8 + (i % 8))
    : Array.from({ length: 64 }, (_, i) => Math.floor(i / 8) * 8 + (7 - (i % 8))));
  const img = (code: string) => B + 'pieces/' + settings.pieces + '/' + code + '.svg';
  const fileOf = (sq: number) => 'abcdefgh'[sq % 8];
  const rankOf = (sq: number) => String(Math.floor(sq / 8) + 1);
  let x0 = 0, y0 = 0;
  /** a paint stroke: the square it started on, the squares done, and whether the start held the armed piece already */
  let stroke: { start: number; seen: Set<number>; had: boolean } | null = null;

  function down(e: PointerEvent, sq: number) {
    e.preventDefault();
    // right-click: disarms an armed tool, else takes the piece off
    if (e.button === 2) { if (ed.tool !== null) ed.disarm(); else ed.set(sq, ''); return; }
    if (e.button !== 0) return;
    x0 = e.clientX; y0 = e.clientY;
    const here = ed.board[sq];
    // a piece armed and pressed on another piece: a drag still moves that piece (a click without moving paints)
    if (ed.tool && here && here !== ed.tool) { ed.drag = { code: here, from: sq, x: e.clientX, y: e.clientY, moved: false }; return; }
    if (ed.tool !== null) {
      // a stroke: paint (or erase) this square and every square the pointer passes while held
      const had = !!ed.tool && here === ed.tool;
      stroke = { start: sq, seen: new Set([sq]), had };
      ed.painting = true;
      if (!had) ed.paint(sq);
      return;
    }
    if (here) ed.drag = { code: here, from: sq, x: e.clientX, y: e.clientY, moved: false };
  }
  /** the square under the pointer, if it is one of this board's */
  const squareAt = (x: number, y: number) => { const el = document.elementFromPoint(x, y)?.closest('[data-edit-sq]') as HTMLElement | null; return el ? +el.dataset.editSq! : null; };
  function move(e: PointerEvent) {
    if (stroke) {
      if (!e.buttons) { endStroke(); return; }
      const s = squareAt(e.clientX, e.clientY);
      if (s !== null && !stroke.seen.has(s)) { stroke.seen.add(s); ed.paint(s); }
      return;
    }
    const d = ed.drag;
    if (!d) return;
    const moved = d.moved || Math.hypot(e.clientX - x0, e.clientY - y0) > 4 || d.from === null;
    ed.drag = { ...d, x: e.clientX, y: e.clientY, moved };
  }
  function endStroke() {
    const s = stroke;
    stroke = null;
    ed.painting = false;
    // a plain click on a square that already held the armed piece takes it off
    if (s && s.had && s.seen.size === 1) ed.set(s.start, '');
  }
  function up(e: PointerEvent) {
    if (stroke) { endStroke(); return; }
    const d = ed.drag;
    if (!d) return;
    ed.drag = null;
    const to = squareAt(e.clientX, e.clientY);
    if (d.from === null) { if (to !== null && d.moved) ed.set(to, d.code); return; }
    if (!d.moved || !d.code) { if (to === d.from) ed.click(d.from); return; }
    if (to === null) ed.set(d.from, '');
    else ed.move(d.from, to);
  }
</script>

<svelte:window onpointermove={move} onpointerup={up} />

<div class="eb" class:armed={ed.tool !== null} class:erase={ed.tool === ''} style="--l: {settings.theme.light}; --d: {settings.theme.dark}" role="group" aria-label="Board" data-testid="edit-board-grid" oncontextmenu={(e) => e.preventDefault()}>
  {#each order as sq, i (sq)}
    {@const light = (Math.floor(sq / 8) + (sq % 8)) % 2 === 1}
    <button class="sq" class:light class:unsure={ed.check.has(sq)} class:lifted={ed.drag?.from === sq && ed.drag.moved} aria-label="{fileOf(sq)}{rankOf(sq)}{ed.board[sq] ? ' ' + ed.board[sq] : ''}" data-sq="{fileOf(sq)}{rankOf(sq)}" data-edit-sq={sq} onpointerdown={(e) => down(e, sq)}>
      {#if ed.board[sq]}<img src={img(ed.board[sq])} alt="" draggable="false" />{/if}
      {#if i % 8 === 7}<span class="rk">{rankOf(sq)}</span>{/if}
      {#if i >= 56}<span class="fl">{fileOf(sq)}</span>{/if}
    </button>
  {/each}
</div>
{#if ed.drag?.moved && ed.drag.code}<img class="ghost" src={img(ed.drag.code)} alt="" style="left: {ed.drag.x}px; top: {ed.drag.y}px" />{/if}

<style>
  .eb { width: 100%; height: 100%; display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); grid-template-rows: repeat(8, minmax(0, 1fr)); touch-action: none; user-select: none; }
  .sq { appearance: none; border: 0; padding: 0; background: var(--d); position: relative; cursor: pointer; min-width: 0; min-height: 0; overflow: hidden; }
  .sq.light { background: var(--l); }
  .sq img { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .sq.lifted img { opacity: 0.3; }
  .sq.unsure::after { content: ''; position: absolute; inset: 0; background: rgba(181, 72, 92, 0.42); box-shadow: inset 0 0 0 3px #b5485c; }
  /* coordinates sized to the square, as on the play board */
  .sq { container-type: size; }
  .eb.armed .sq { cursor: copy; }
  .eb.erase .sq { cursor: not-allowed; }
  .rk, .fl { position: absolute; font-size: max(11px, 19cqw); font-weight: 700; line-height: 1; color: rgba(20, 14, 8, 0.72); pointer-events: none; }
  .sq:not(.light) .rk, .sq:not(.light) .fl { color: rgba(250, 242, 230, 0.9); }
  .rk { top: 4cqw; right: 5cqw; }
  .fl { bottom: 3.5cqw; left: 5cqw; }
  .ghost { position: fixed; width: 72px; height: 72px; translate: -50% -50%; pointer-events: none; z-index: 50; }
</style>
