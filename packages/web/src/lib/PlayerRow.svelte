<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Color } from '@rooq/rules';
  import Avatar from './Avatar.svelte';
  import { material } from './material';
  import CapPiece from './CapPiece.svelte';
  import { flagOf } from './profiles.svelte';

  let { name, rating, kind = 'player', tag, color, fen, base, botId, band, right, testid, thinking = false, side = false, avatar, flair, title, country }: {
    /** an imported player's picture, flair, title (GM, IM...) and country code */
    avatar?: string;
    flair?: string;
    title?: string;
    country?: string;
    /** the position the game began from, when it was not the standard start (captures count from it) */
    base?: string;
    /** no player behind this side (a bare analysis board): show the side's king, not a person */
    side?: boolean;
    name: string;
    rating?: number | string;
    kind?: 'bot' | 'engine' | 'me' | 'player';
    tag?: string;
    color: Color;
    fen?: string;
    botId?: string;
    band?: number;
    right?: Snippet;
    testid?: string;
    thinking?: boolean;
  } = $props();

  const m = $derived(fen ? material(fen, color, base) : null);
</script>

<div class="pl" data-testid={testid}>
  <Avatar {name} kind={side ? 'side' : kind} size={36} id={botId} {band} side={color} src={avatar} {flair} />
  <div class="line">
    {#if title}<span class="ttl" title="Title">{title}</span>{/if}
    <b>{name}</b>
    {#if country && flagOf(country)}<span class="flag" title={country}>{flagOf(country)}</span>{/if}
    {#if rating !== undefined && rating !== ''}<span class="r tabular">{rating}</span>{/if}
    {#if tag}<span class="tag">{tag}</span>{/if}
    {#if m && (m.taken.length || m.plus > 0)}
      <span class="caps" aria-label="Captured">
        {#each m.taken as p, i (i)}<span class="cap" class:grp={i > 0 && m.taken[i - 1] !== p}><CapPiece {p} /></span>{/each}
        {#if m.plus > 0}<span class="plus tabular">+{m.plus}</span>{/if}
      </span>
    {/if}
    {#if thinking}<span class="thinking" aria-label="Thinking"><i></i><i></i><i></i></span>{/if}
  </div>
  {#if right}{@render right()}{/if}
</div>

<style>
  .pl { display: flex; align-items: center; gap: 12px; height: var(--pl-h, 44px); min-width: 0; }
  .line { display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1; white-space: nowrap; }
  b { font-weight: 600; font-size: 15px; overflow: hidden; text-overflow: ellipsis; }
  .ttl { font-size: 12.5px; font-weight: 750; padding: 2px 5px; border-radius: 4px; background: var(--acc); color: var(--accOn); flex: none; }
  .flag { font-size: 15px; line-height: 1; flex: none; }
  .r { color: var(--t1); font-weight: 550; font-size: 14.5px; }
  /* captured pieces sit on the name line, large enough to read; a thin light edge keeps black pieces visible on the dark bar */
  /* captured pieces on a light chip, so black pieces read on the dark bar */
  .caps { display: flex; align-items: center; height: 26px; margin-left: 4px; padding: 0 6px; border-radius: 6px; background: var(--c3); }
  /* our own 22 px silhouettes on whole pixels (CapPiece), no filters: sharp at DPR 1 and 2; the same piece stacks 12 px apart */
  .cap { width: 22px; height: 22px; margin-left: -10px; }
  .cap:first-child { margin-left: 0; }
  .cap.grp { margin-left: 2px; }
  .plus { margin-left: 6px; font-size: 14px; font-weight: 650; color: var(--t1); }
  .thinking { display: inline-flex; gap: 3px; }
  .thinking i { width: 4px; height: 4px; border-radius: 50%; background: var(--t2); animation: blink 1.1s infinite ease-in-out; }
  .thinking i:nth-child(2) { animation-delay: 0.15s; }
  .thinking i:nth-child(3) { animation-delay: 0.3s; }
  @keyframes blink { 0%, 100% { opacity: 0.25; } 50% { opacity: 1; } }
</style>
