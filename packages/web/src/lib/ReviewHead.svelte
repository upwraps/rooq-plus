<script lang="ts">
  import { review } from './review.svelte';
  import { analysis as an } from './analysis.svelte';
  import { settings } from './settings.svelte';
  import Avatar from './Avatar.svelte';
  import { profiles, siteOf } from './profiles.svelte';

  const h = $derived((an.tick, an.game.headers));
  const name = (c: 'White' | 'Black') => {
    const v = h.get(c);
    return v && v !== '?' ? v : c;
  };
  const fmt = (v: number | undefined) => (v === undefined ? '' : v.toFixed(1));
  const accW = $derived(review.accuracy('white'));
  const accB = $derived(review.accuracy('black'));
  const retried = $derived(Object.keys(review.found).length > 0);
  const isMe = (c: 'White' | 'Black') => review.you === c.toLowerCase() || settings.isMe(name(c));
  const isEngine = (c: 'White' | 'Black') => name(c) === 'CPU' || name(c).startsWith('Stockfish ');
  const shown = (c: 'White' | 'Black') => (isMe(c) ? 'You' : name(c));
  const bothShort = $derived(review.done && review.tooShort('white') && review.tooShort('black'));
</script>

<div class="acc">
  {#each ['White', 'Black'] as const as c (c)}
    {@const acc = c === 'White' ? accW : accB}
    {@const short = review.done && review.tooShort(c === 'White' ? 'white' : 'black')}
    {@const pro = isEngine(c) ? undefined : profiles.get(siteOf(h), h.get(c))}
    <button class="cell" onclick={() => an.first()} aria-label="Summary">
      <Avatar name={shown(c)} kind={isMe(c) ? 'me' : isEngine(c) ? 'engine' : 'player'} side={c === 'White' ? 'white' : 'black'} size={34} src={pro?.avatar} flair={pro?.flair} />
      <span class="t">
        <span class="nm" title={shown(c)}>{shown(c)}</span>
        <span class="v" title={short ? 'Too few moves out of the opening book to rate' : undefined}><b class="tabular" data-testid="acc-{c.toLowerCase()}">{#if short}–{:else if acc !== undefined}{fmt(acc)}{:else}<span class="wait"></span>{/if}</b>{#if !bothShort}<small>{short ? 'too short to rate' : 'accuracy'}</small>{/if}</span>
      </span>
    </button>
  {/each}
</div>
{#if bothShort}<p class="retries">Too few moves out of the opening book to rate accuracy.</p>{/if}
{#if retried}
  <p class="retries">
    With retries
    {#if review.you !== 'black'}<span class="tabular">{shown('White')} {fmt(review.accuracy('white', true))}</span>{/if}
    {#if review.you !== 'white'}<span class="tabular">{shown('Black')} {fmt(review.accuracy('black', true))}</span>{/if}
  </p>
{/if}

<style>
  .acc { display: grid; grid-template-columns: 1fr 1fr; border-bottom: 1px solid var(--hl); flex: none; }
  .cell { appearance: none; border: 0; background: transparent; display: flex; align-items: center; gap: 10px; padding: 12px 16px; cursor: pointer; text-align: left; color: var(--t1); min-width: 0; }
  .cell + .cell { border-left: 1px solid var(--hl); }
  .cell:hover { background: var(--hov); }
  .t { display: grid; gap: 2px; min-width: 0; }
  /* long names (consultation games) wrap to a second line, never cut */
  .nm { font-size: 13.5px; font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; }
  .v { display: flex; align-items: baseline; gap: 6px; }
  b { font-size: 21px; font-weight: 700; letter-spacing: -0.01em; line-height: 1.1; }
  small { color: var(--t1); font-size: 13px; font-weight: 550; }
  .wait { display: inline-block; width: 44px; height: 14px; border-radius: 4px; background: var(--c3); animation: pulse 1.2s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: 0.45; } }
  .retries { padding: 8px 16px; font-size: 13px; font-weight: 600; color: var(--t1); display: flex; gap: 12px; border-bottom: 1px solid var(--hl); }
</style>
