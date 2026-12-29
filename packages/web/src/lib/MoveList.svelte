<script lang="ts">
  /** comments as shown: PGN commands like [%clk 0:09:58] are data, not text */
  const shown = (n: { comments: string[] }) => n.comments.map((c) => c.replace(/\[%[^\]]*\]/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  import { GLYPH_OF, pathTo, type Node } from '@rooq/rules';
  import { analysis as an } from './analysis.svelte';
  import { review } from './review.svelte';
  import { route } from './route.svelte';
  import { badge } from './labels';
  import { icons } from './icons';

  const mark = (n: Node) => {
    if (route.mode !== 'review') return '';
    const l = review.labels.get(n.id);
    // book: only on the last book move, where the game leaves the opening
    if (l === 'book' && n.children[0] && review.labels.get(n.children[0].id) === 'book') return '';
    return l ? badge(l, 18) : '';
  };

  let { onimport, oncontext }: { onimport: () => void; oncontext: (e: MouseEvent, n: Node) => void } = $props();

  type Item =
    | { kind: 'move'; node: Node }
    | { kind: 'gap'; node: Node }
    | { kind: 'block'; vars: Node[]; comments: string[]; key: string };

  // main line laid out as rows; a block (variations or comments) breaks the row
  const items = $derived.by(() => {
    an.tick;
    const out: Item[] = [];
    let n = an.game.root;
    let needGap = an.game.root.ply % 2 === 1;
    while (n.children.length) {
      const [main, ...alts] = n.children;
      const white = main.ply % 2 === 1;
      if (!white && needGap) out.push({ kind: 'gap', node: main });
      out.push({ kind: 'move', node: main });
      needGap = false;
      if (alts.length || shown(main).length) {
        out.push({ kind: 'block', vars: alts, comments: shown(main), key: 'b' + main.id });
        needGap = white;
      }
      n = main;
    }
    return out;
  });

  let listEl = $state<HTMLDivElement>();
  $effect(() => {
    an.node;
    an.tick;
    queueMicrotask(() => {
      const el = listEl?.querySelector('.active') as HTMLElement | null;
      if (el) el.scrollIntoView({ block: 'nearest' });
      else if (an.node === an.game.root) listEl?.scrollTo({ top: 0 });
    });
  });

  const num = (n: Node) => Math.floor((n.ply - 1) / 2) + 1;
  const glyphs = (n: Node) => n.nags.map((g) => GLYPH_OF[g]).filter(Boolean).join('');
  const nagClass = (n: Node) => {
    if (n.nags.includes(4)) return 'blunder';
    if (n.nags.includes(2)) return 'mistake';
    if (n.nags.includes(6)) return 'dubious';
    if (n.nags.includes(5)) return 'interesting';
    if (n.nags.includes(1) || n.nags.includes(3)) return 'good';
    return '';
  };
  const result = $derived((an.tick, an.game.headers.get('Result') ?? '*'));
  const hasMoves = $derived((an.tick, an.game.root.children.length > 0));
  const rootComments = $derived((an.tick, shown(an.game.root)));
</script>

{#snippet token(n: Node, showNum: boolean)}
  {#each n.before as c}<span class="comment inline">{c}</span>{/each}
  <button
    class="vmove {nagClass(n)}"
    class:active={n === an.node}
    data-node={n.id}
    onclick={() => an.goto(n)}
    oncontextmenu={(e) => oncontext(e, n)}
  >{#if showNum}<span class="vnum tabular">{num(n)}{n.ply % 2 === 1 ? '.' : '…'}</span>{/if}{n.san}<span class="glyph">{glyphs(n)}</span></button>
  {#each shown(n) as c}<span class="comment inline">{c}</span>{/each}
{/snippet}

{#snippet line(start: Node)}
  {@render token(start, true)}
  {@render rest(start, shown(start).length > 0)}
{/snippet}

{#snippet rest(from: Node, forceNum: boolean)}
  {#if from.children.length}
    {@const main = from.children[0]}
    {@render token(main, main.ply % 2 === 1 || forceNum || from.children.length > 1)}
    {#each from.children.slice(1) as alt (alt.id)}
      <span class="nest">{@render line(alt)}</span>
    {/each}
    {@render rest(main, shown(main).length > 0 || from.children.length > 1)}
  {/if}
{/snippet}

<div class="moves" bind:this={listEl} data-testid="moves">
  {#if rootComments.length}
    <div class="block">{#each rootComments as c}<p class="comment">{c}</p>{/each}</div>
  {/if}
  {#if !hasMoves}
    <!-- nothing to list yet: no filler; the board, the engine lines and the toolbar say what to do -->
  {:else}
    <!-- a new game draws its list afresh: rows of the last game (same node ids) are never reused for this one -->
    {#key an.game}
    <div class="grid">
      {#each items as it, i (it.kind === 'block' ? it.key : it.kind + it.node.id)}
        {#if it.kind === 'move'}
          {#if it.node.ply % 2 === 1}<span class="num tabular">{num(it.node)}</span>{/if}
          <button
            class="move {nagClass(it.node)}"
            class:active={it.node === an.node}
            data-node={it.node.id}
            onclick={() => an.goto(it.node)}
            oncontextmenu={(e) => oncontext(e, it.node)}
          >{it.node.san}<span class="glyph">{glyphs(it.node)}</span>{#if mark(it.node)}<span class="mark">{@html mark(it.node)}</span>{/if}</button>
        {:else if it.kind === 'gap'}
          <span class="num tabular">{num(it.node)}</span><span class="move gap">…</span>
        {:else}
          {#if items[i - 1]?.kind === 'move' && (items[i - 1] as { node: Node }).node.ply % 2 === 1}<span class="move gap">…</span>{/if}
          <div class="block">
            {#each it.comments as c}<p class="comment">{c}</p>{/each}
            {#each it.vars as v (v.id)}
              <div class="variation">{@render line(v)}</div>
            {/each}
          </div>
        {/if}
      {/each}
    </div>
    {/key}
    {#if result !== '*'}<div class="result tabular">{result.replace(/1\/2/g, '½').replace('-', '–')}</div>{/if}
  {/if}
</div>

<style>
  .moves { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 6px 8px 12px; scrollbar-gutter: stable; }
  .grid { display: grid; grid-template-columns: 44px minmax(0, 1fr) minmax(0, 1fr); column-gap: 4px; align-items: stretch; row-gap: 2px; }
  .num { display: flex; align-items: center; padding-left: 8px; font-size: 14px; font-weight: 550; color: var(--t1); }
  .move { appearance: none; border: 0; background: transparent; text-align: left; height: 30px; padding: 0 8px; border-radius: 5px; font-size: 14.5px; font-weight: 600; cursor: pointer; display: flex; align-items: center; gap: 2px; min-width: 0; color: var(--t1); justify-self: stretch; }
  .move:hover { background: var(--c2); }
  .move.active, .vmove.active { background: var(--sel-bg); color: var(--sel-fg); }
  .move.gap { cursor: default; font-weight: 500; color: var(--t1); }
  .move.gap:hover { background: transparent; }
  .glyph { font-weight: 700; }
  .mark { display: inline-flex; margin-left: 6px; }
  .mark :global(svg) { display: block; }
  .good .glyph { color: var(--good); }
  .interesting .glyph { color: var(--interesting); }
  .dubious .glyph { color: var(--dubious); }
  .mistake .glyph { color: var(--mistake); }
  .blunder .glyph { color: var(--blunder); }
  .block { grid-column: 1 / -1; margin: 4px 0 6px 42px; padding: 4px 4px 4px 12px; border-left: 2px solid var(--hl2); font-size: 13.5px; line-height: 1.9; color: var(--t2); }
  .variation + .variation { margin-top: 2px; }
  .nest::before { content: '('; }
  .nest::after { content: ')'; }
  .nest { margin: 0 2px; }
  .vmove { appearance: none; border: 0; background: transparent; padding: 1px 5px; border-radius: 5px; font-size: 13.5px; font-weight: 550; cursor: pointer; color: var(--t1); }
  .vmove:hover { background: var(--c2); }
  .vnum { font-weight: 500; margin-right: 3px; color: var(--t1); }
  .comment { margin: 0; font-style: italic; font-weight: 400; overflow-wrap: anywhere; color: var(--t2); }
  .comment.inline { margin: 0 4px; }
  .empty { height: 100%; min-height: 160px; }
  .result { padding: 12px 10px 4px; font-weight: 600; font-size: 15px; }
</style>
