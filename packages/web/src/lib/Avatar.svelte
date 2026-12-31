<script lang="ts">
  import { B } from './base';
  /**
   * Avatars: one round mark everywhere. Bots and people show their initial; a bot's circle takes the colour of its
   * strength group (cream for beginners through to wine for masters, gold for the engine). A bare side with no
   * player behind it (the analysis board) is a plain white or black disc.
   */
  import { groupOf, type Group } from './marks';
  import { settings } from './settings.svelte';
  import { icons } from './icons';
  let { name, size = 40, kind = 'bot', id, band, side, src, flair }: {
    name: string;
    /** a real profile picture (Chess.com); initials when it does not load */
    src?: string;
    /** a Lichess flair emoji, shown in the circle in place of the initial */
    flair?: string;
    size?: number;
    kind?: 'bot' | 'engine' | 'me' | 'player' | 'side';
    /** bot id; defaults to the name in lower case */
    id?: string;
    band?: number;
    side?: 'white' | 'black';
    /** kept for older callers; ignored */
    text?: string;
  } = $props();

  const GROUP: Record<Group, [string, string]> = {
    beginner: ['#e2d6c3', '#2a241d'],
    intermediate: ['#c9a87c', '#22190f'],
    club: ['#a97d52', '#fbf3e6'],
    advanced: ['#8a4b3c', '#fbf3e6'],
    master: ['#6e2b3a', '#fbf3e6'],
    engine: ['#cfa84e', '#17120a'],
  };
  const key = $derived(kind === 'engine' ? 'cpu' : (id ?? name.toLowerCase()));
  const colours = $derived.by((): [string, string] => {
    if (kind === 'engine') return GROUP.engine;
    if (kind === 'bot') return GROUP[groupOf(band ?? 1000)];
    if (kind === 'me') return ['var(--c3)', 'var(--t1)'];
    if (kind === 'side') return ['#cfc4b2', '#15110c'];
    return ['var(--av)', 'var(--t1)'];
  });
  const letter = $derived(kind === 'side' ? '' : (name.trim()[0] ?? '?').toUpperCase());
  let broken = $state('');
</script>

<span
  class="av"
  class:side={kind === 'side'}
  style="width: {size}px; height: {size}px; background: {colours[0]}; color: {colours[1]}; font-size: {Math.round(size * 0.46)}px;"
  aria-hidden="true"
  data-mark={key}
>{#if src && broken !== src}<img class="pic" {src} alt="" referrerpolicy="no-referrer" onerror={() => (broken = src ?? '')} />{:else if flair && broken !== flair}<img class="fl" src={flair} alt="" referrerpolicy="no-referrer" onerror={() => (broken = flair ?? '')} />{:else if kind === 'side'}<img src="{B}pieces/{settings.pieces}/{side === 'black' ? 'b' : 'w'}K.svg" alt="" />{:else if kind === 'me' && (!name.trim() || name.trim().toLowerCase() === 'you')}<span class="me">{@html icons.user}</span>{:else}{letter}{/if}</span>

<style>
  .av { display: inline-grid; place-items: center; flex: none; border-radius: 50%; font-weight: 700; line-height: 1; letter-spacing: -0.02em; user-select: none; }
  /* a bare side (no player): that side's king on one neutral disc, the same for both */
  .av.side img { width: 78%; height: 78%; display: block; }
  .av { overflow: hidden; }
  .pic { width: 100%; height: 100%; object-fit: cover; display: block; }
  .fl { width: 64%; height: 64%; display: block; }
  /* you, with no name set: a person mark, not a "Y" */
  .me { display: grid; width: 62%; height: 62%; }
  .me :global(svg) { width: 100%; height: 100%; }
</style>
