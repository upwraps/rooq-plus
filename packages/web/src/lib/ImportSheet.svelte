<script lang="ts">
  import { onMount } from 'svelte';
  import Sheet from './Sheet.svelte';
  import { analysis as an } from './analysis.svelte';

  let { onclose, initial = '' }: { onclose: () => void; initial?: string } = $props();
  // svelte-ignore state_referenced_locally
  let text = $state(initial);
  let error = $state('');
  let area: HTMLTextAreaElement;

  onMount(() => area.focus());

  function open() {
    const r = an.load(text);
    if (!r.ok) {
      error = r.error ?? 'Cannot read that';
      return;
    }
    error = '';
    if (r.error) error = r.error;
    if (!an.games.length && !r.error) onclose();
  }

  async function fromClipboard() {
    try {
      text = await navigator.clipboard.readText();
      open();
    } catch {
      area.focus();
    }
  }

  const gameName = (g: (typeof an.games)[number]) => {
    const h = g.headers;
    const w = h.get('White') ?? '?', b = h.get('Black') ?? '?';
    return `${w} – ${b}`;
  };
</script>

<Sheet title="Paste PGN or FEN" {onclose}>
  <textarea
    bind:this={area}
    bind:value={text}
    spellcheck="false"
    autocapitalize="off"
    autocomplete="off"
    aria-label="PGN or FEN"
    data-testid="import-text"
    onkeydown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) open(); }}
  ></textarea>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if an.games.length > 1}
    <div class="games">
      {#each an.games as g, i (i)}
        <button class="game" class:on={g === an.game} onclick={() => { an.setGame(g); }}>
          <span>{gameName(g)}</span><span class="tabular">{g.headers.get('Result') ?? '*'}</span>
        </button>
      {/each}
    </div>
  {/if}
  <div class="actions">
    <button class="btn" onclick={fromClipboard}>From clipboard</button>
    <span class="grow"></span>
    {#if an.games.length > 1}<button class="btn" onclick={onclose}>Done</button>{/if}
    <button class="btn primary" onclick={open} disabled={!text.trim()} data-testid="import-open">Open</button>
  </div>
</Sheet>

<style>
  textarea {
    width: 100%;
    height: 180px;
    resize: none;
    background: var(--c0);
    border: 1px solid var(--hl);
    border-radius: var(--rc);
    color: var(--text);
    font: 13px/1.5 var(--mono);
    padding: 12px 14px;
    outline: none;
  }
  textarea:focus { border-color: var(--hl2); }
  .error { color: #e48a95; font-weight: 600; margin: 10px 2px 0; font-size: 14px; }
  .actions { display: flex; gap: 10px; margin-top: 16px; align-items: center; }
  .grow { flex: 1; }
  .games { margin-top: 14px; display: grid; gap: 2px; max-height: 220px; overflow-y: auto; }
  .game {
    appearance: none; border: 0; background: transparent; text-align: left; cursor: pointer;
    display: flex; justify-content: space-between; gap: 12px; padding: 9px 12px; border-radius: 10px; font-weight: 600;
  }
  .game:hover { background: var(--c2); }
  .game.on { background: var(--sel-bg); box-shadow: var(--sel-ring); }
</style>
