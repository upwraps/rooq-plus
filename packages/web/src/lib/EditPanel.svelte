<script lang="ts">
  /** The right panel in edit mode: who moves, castling, start position or clear, flip, the FEN, and Done. */
  import Info from './Info.svelte';
  import { editor as ed } from './editor.svelte';
  import { icons } from './icons';
  const RIGHTS = [['K', 'White O-O'], ['Q', 'White O-O-O'], ['k', 'Black O-O'], ['q', 'Black O-O-O']] as const;
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && !(e.target as HTMLElement)?.closest?.('input, textarea, [role=dialog]')) { e.preventDefault(); if (ed.tool !== null) ed.disarm(); else ed.done(); } }} />

<div class="ep" data-testid="editor">
  <div class="ph"><h2>Edit position</h2><Info label="How to edit"><p>Drag a piece to move it; drag it off the board to take it off, or right-click it. Click a piece above or below the board (or the eraser) to arm it, then click or drag across squares to put it on each one. Right-click or Esc puts the tool down. Done (or Esc with nothing armed) analyses the position.</p></Info></div>
  <div class="eb">
    {#if ed.note}<p class="note">{ed.note}</p>{/if}
    {#if ed.check.size}<p class="note">Marked squares were hard to read: click one to set it, or leave it if it is right.</p>{/if}
    <div class="row">
      <span class="k" id="turn-l">Side to move</span>
      <div class="seg" role="radiogroup" aria-labelledby="turn-l" class:ask={ed.askTurn && !ed.turn}>
        <button role="radio" aria-checked={ed.turn === 'w'} class:on={ed.turn === 'w'} onclick={() => { ed.turn = 'w'; ed.error = ''; }} data-testid="turn-w">White</button>
        <button role="radio" aria-checked={ed.turn === 'b'} class:on={ed.turn === 'b'} onclick={() => { ed.turn = 'b'; ed.error = ''; }} data-testid="turn-b">Black</button>
      </div>
    </div>
    <div class="row">
      <span class="k">Castling</span>
      <div class="group castle">
        {#each RIGHTS as [k, name] (k)}
          <button role="checkbox" aria-checked={ed.castle[k] && ed.can[k]} class:on={ed.castle[k] && ed.can[k]} disabled={!ed.can[k]} onclick={() => (ed.castle[k] = !ed.castle[k])}>{name}</button>
        {/each}
      </div>
    </div>
    <div class="row">
      <span class="k">Board</span>
      <div class="group">
        <button onclick={() => ed.startPosition()} data-testid="start-board">Start position</button>
        <button onclick={() => ed.clear()} data-testid="clear-board">Clear</button>
      </div>
      <div class="group">
        <button class:on={ed.tool === ''} aria-pressed={ed.tool === ''} onclick={() => ed.arm('')} data-testid="pal-erase">{@html icons.clear}Eraser</button>
        <button onclick={() => (ed.orient = ed.orient === 'white' ? 'black' : 'white')} data-testid="editor-flip">{@html icons.flip}Flip</button>
      </div>
    </div>
    <div class="fenrow"><code class="fen selectable" data-testid="editor-fen">{ed.fen}</code><button class="icon-btn" aria-label="Copy FEN" title="Copy FEN" onclick={() => void navigator.clipboard?.writeText(ed.fen)} data-testid="editor-copy-fen">{@html icons.copy}</button></div>
  </div>
  {#if ed.error || ed.problem}<p class="error" role="alert" data-testid="editor-problem">{ed.error || ed.problem}</p>{/if}
  <div class="acts">
    <button onclick={() => ed.cancel()} data-testid="editor-cancel">Cancel</button>
    <button class="pri" disabled={!!ed.problem} onclick={() => ed.done()} data-testid="editor-open">{@html icons.check}Done</button>
  </div>
</div>

<style>
  .ep { display: flex; flex-direction: column; flex: 1; min-height: 0; }
  .eb { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 14px 16px; display: grid; gap: 14px; align-content: start; }
  .row { display: grid; gap: 8px; }
  .k { font-size: 14px; font-weight: 650; }
  .castle { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .castle button { border-left: 0; }
  .castle button:nth-child(even) { border-left: 1px solid var(--div); }
  .castle button:nth-child(n + 3) { border-top: 1px solid var(--div); }
  .castle button:disabled { opacity: 0.4; cursor: default; }
  .group button { white-space: nowrap; }
  .seg.ask { border-color: var(--wine); }
  .note { font-size: 13.5px; line-height: 1.45; }
  /* the whole FEN, monospace, breaking only at its spaces and slashes, with a copy button */
  .fenrow { display: flex; align-items: flex-start; gap: 4px; background: var(--c2); border: 1px solid var(--div); border-radius: var(--rc); padding: 4px 4px 4px 12px; }
  .fen { flex: 1; min-width: 0; display: block; font: 12.5px/1.5 var(--mono); color: var(--t1); padding: 5px 0; white-space: normal; overflow-wrap: anywhere; }
  .fenrow .icon-btn { flex: none; width: 32px; height: 32px; }
  .fenrow .icon-btn :global(svg) { width: 16px; height: 16px; }
  .error { color: #f0b3bc; font-weight: 600; font-size: 13.5px; padding: 0 16px 10px; }
  /* Cancel and Done: cells of the panel's bottom row, Done the gold one */
  .acts { display: flex; border-top: 1px solid var(--hl); min-height: 52px; flex: none; }
  .acts button { appearance: none; border: 0; background: transparent; color: var(--t1); flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer; font: 600 14.5px/1 var(--font); }
  .acts button + button { border-left: 1px solid var(--hl); }
  .acts button:hover { background: var(--c2); }
  .acts .pri { background: var(--acc); color: var(--accOn); }
  .acts .pri:hover:not(:disabled) { background: var(--accH); }
  .acts .pri:disabled { opacity: 0.45; cursor: not-allowed; }
  .acts :global(svg) { width: 17px; height: 17px; }
</style>
