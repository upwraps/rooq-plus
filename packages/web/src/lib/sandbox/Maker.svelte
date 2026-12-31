<script lang="ts">
  import { B } from '../base';
  /** The piece maker: click the squares a piece can go to. Every change is kept as you make it. */
  import { route } from '../route.svelte';
  import { icons } from '../icons';
  import PieceImg from './PieceImg.svelte';
  import { mine, SLOTS, type Slot } from './mix.svelte';
  import { FAIRIES, around, lookOf } from './pieces';
  import { strength, type Fairy, type Step } from './engine';

  let { id }: { id: string } = $props();
  type Tool = 'jump' | 'slide' | 'over' | 'cannon' | 'erase';
  const TOOLS: [Tool, string, string][] = [
    ['jump', 'Jump', 'Goes straight to that square, over anything'],
    ['slide', 'Slide', 'Goes that way until something is there. Click how far; the outside edge means all the way'],
    ['over', 'Hop', 'Slides that way to the first piece, jumps it and lands right behind'],
    ['cannon', 'Cannon', 'Slides that way, and takes by jumping exactly one piece'],
    ['erase', 'Rub out', 'Takes away whatever reaches that square'],
  ];
  const FOR: [1 | 2 | 3, string][] = [[3, 'Move and take'], [1, 'Only move'], [2, 'Only take']];
  type Mirror = 'all' | 'sides' | 'off';
  const MIRRORS: [Mirror, string][] = [['all', 'Every way'], ['sides', 'Left and right'], ['off', 'One square']];

  const blank = (): Fairy => ({ id: 'my-' + Math.random().toString(36).slice(2, 9), name: 'My piece', l: 'a', look: 'n180', steps: [] });
  // svelte-ignore state_referenced_locally
  let d = $state.raw<Fairy>(mine.pieces.find((p) => p.id === id) ?? blank());
  let tool = $state<Tool>('jump');
  let what = $state<1 | 2 | 3>(3);
  let mirror = $state<Mirror>('all');
  let slot = $state<Slot>('n');

  function change(p: Partial<Fairy>) {
    d = { ...d, ...p };
    if (d.steps.length) { mine.put({ ...d, name: d.name.trim() || 'My piece' }); if (route.sub !== 'pieces/' + d.id) history.replaceState(null, '', B + 'sandbox/pieces/' + d.id); }
  }
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
  function spread(x: number, y: number): [number, number][] {
    if (mirror === 'off') return [[x, y]];
    if (mirror === 'sides') return x ? [[x, y], [-x, y]] : [[x, y]];
    return around(x, y).map((s) => [s.x, s.y]);
  }
  const reaches = (s: Step, x: number, y: number) => { for (let i = 1; i <= s.n; i++) if (s.x * i === x && s.y * i === y) return true; return false; };
  const kind = (s: Step): Tool => s.hop ?? (s.n > 1 ? 'slide' : 'jump');
  const same = (a: Step, b: Step) => a.x === b.x && a.y === b.y && a.n === b.n && a.on === b.on && a.hop === b.hop;

  function click(x: number, y: number) {
    if (!x && !y) return;
    const cells = spread(x, y);
    if (tool === 'erase') { change({ steps: d.steps.filter((s) => !cells.some(([a, b]) => reaches(s, a, b))) }); if (!d.steps.length) d = { ...d }; return; }
    const made = cells.map(([a, b]): Step => {
      if (tool === 'jump') return { x: a, y: b, n: 1, on: what };
      const g = gcd(a, b), far = Math.max(Math.abs(a), Math.abs(b)) >= 4 || tool !== 'slide';
      // a slide of one square is a step, the same as a jump of one
      return { x: a / g, y: b / g, n: far ? 7 : g, on: tool === 'cannon' ? 3 : what, ...(tool === 'slide' ? {} : { hop: tool as 'over' | 'cannon' }) };
    });
    // the same thing again takes it off
    if (made.every((m) => d.steps.some((s) => same(s, m)))) { change({ steps: d.steps.filter((s) => !made.some((m) => same(s, m))) }); return; }
    change({ steps: [...d.steps.filter((s) => !made.some((m) => m.x === s.x && m.y === s.y && (kind(s) === kind(m) || (s.n === 1 && m.n > 1 && !m.hop) || (m.n === 1 && s.n > 1 && !s.hop)))), ...made] });
  }

  interface Cell { on: number; hop: boolean; cannon: boolean; slide: boolean }
  const cells = $derived.by(() => {
    const m = new Map<string, Cell>();
    for (const s of d.steps) for (let i = 1; i <= s.n; i++) {
      const x = s.x * i, y = s.y * i;
      if (Math.abs(x) > 4 || Math.abs(y) > 4) break;
      const k = x + ',' + y, c = m.get(k) ?? { on: 0, hop: false, cannon: false, slide: false };
      m.set(k, { on: c.on | (s.hop ? 0 : s.on), hop: c.hop || s.hop === 'over', cannon: c.cannon || s.hop === 'cannon', slide: c.slide || s.n > 1 });
    }
    return m;
  });
  const look = $derived(lookOf(d.look));
  const setLook = (p: Partial<{ base: string; turn: number; badge: string }>) => { const n = { ...look, ...p }; change({ look: n.base + n.turn + (n.badge ? '+' + n.badge : '') }); };

  const KNOWN: [number, string][] = [[100, 'a pawn'], [320, 'a knight or a bishop'], [500, 'a rook'], [850, 'a queen'], [1200, 'more than a queen']];
  const worth = $derived.by(() => {
    if (!d.steps.length) return 'Click a square to say where it can go.';
    const v = strength(d);
    const near = KNOWN.reduce((a, b) => (Math.abs(b[0] - v) < Math.abs(a[0] - v) ? b : a));
    return v > 1050 ? 'Worth more than a queen.' : 'Worth about as much as ' + near[1] + '.';
  });
  const named = (l: string, name: string, steps: Step[]) => ({ id: 'base-' + l, look: l + '0', name, steps });
  const BASES = [
    named('n', 'Knight', around(1, 2)), named('b', 'Bishop', around(1, 1, 7)), named('r', 'Rook', around(1, 0, 7)),
    named('q', 'Queen', [...around(1, 0, 7), ...around(1, 1, 7)]), named('k', 'King', [...around(1, 0), ...around(1, 1)]),
    named('p', 'Pawn', [{ x: 0, y: 1, n: 1, on: 1 }, { x: 1, y: 1, n: 1, on: 2 }, { x: -1, y: 1, n: 1, on: 2 }]),
    ...FAIRIES,
  ];
  function playIt() { mine.setSlot(slot, d.id); route.sandbox('mix'); }
  function remove() { mine.remove(d.id); route.sandbox(''); }
</script>

<div class="gs maker" data-testid="maker">
  <div class="gs-col">
    <div class="mrow">
      <PieceImg look={d.look} size={40} />
      <input value={d.name} maxlength="18" aria-label="Name" oninput={(e) => change({ name: (e.target as HTMLInputElement).value })} data-testid="maker-name" />
      <span class="worth" data-testid="maker-worth">{worth}</span>
    </div>
    <div class="gs-board">
      <div class="grid" role="group" aria-label="Where it goes, forwards is up">
        {#each Array(81) as _, i (i)}
          {@const x = (i % 9) - 4}{@const y = 4 - Math.floor(i / 9)}{@const c = cells.get(x + ',' + y)}
          {#if !x && !y}
            <span class="c me"><PieceImg look={d.look} size={64} /></span>
          {:else}
            <button class="c" class:dk={i % 2 === 1} aria-label="{Math.abs(x)} {x < 0 ? 'left' : 'right'}, {Math.abs(y)} {y < 0 ? 'back' : 'forward'}" aria-pressed={!!c} onclick={() => click(x, y)} data-testid="cell-{x},{y}">
              {#if c}
                {#if c.on === 3}<i class="both" class:sl={c.slide}></i>{:else if c.on === 1}<i class="go"></i>{:else if c.on === 2}<i class="hit">×</i>
                {:else if c.cannon}<i class="can"></i>{:else}<i class="hop"></i>{/if}
              {/if}
            </button>
          {/if}
        {/each}
      </div>
    </div>
    <div class="mrow key">
      <span><i class="both"></i>Moves and takes</span><span><i class="go"></i>Only moves</span><span><i class="hit">×</i>Only takes</span><span><i class="hop"></i>Hop</span><span><i class="can"></i>Cannon</span>
    </div>
  </div>
  <aside class="gs-side panel" aria-label="Piece maker">
    <div class="ph"><button class="bk" onclick={() => route.sandbox('')} aria-label="Sandbox" title="Sandbox">{@html icons.back}</button><h2>Piece maker</h2></div>
    <div class="scroll">
      <section>
        <h3>How it goes</h3>
        <div class="seg" role="radiogroup" aria-label="How it goes">{#each TOOLS as [k, l, t] (k)}<button role="radio" aria-checked={tool === k} class:on={tool === k} title={t} onclick={() => (tool = k)} data-testid="tool-{k}">{l}</button>{/each}</div>
        <p class="say">{TOOLS.find(([k]) => k === tool)![2]}.</p>
        {#if tool !== 'cannon' && tool !== 'erase'}
          <div class="seg" role="radiogroup" aria-label="What for">{#each FOR as [k, l] (k)}<button role="radio" aria-checked={what === k} class:on={what === k} onclick={() => (what = k)} data-testid="for-{k}">{l}</button>{/each}</div>
        {/if}
        <div class="seg" role="radiogroup" aria-label="Repeat">{#each MIRRORS as [k, l] (k)}<button role="radio" aria-checked={mirror === k} class:on={mirror === k} onclick={() => (mirror = k)} data-testid="mirror-{k}">{l}</button>{/each}</div>
      </section>
      <section>
        <h3>Start from a piece</h3>
        <div class="tiles">{#each BASES as b (b.id)}<button title={b.name} aria-label={b.name} onclick={() => change({ steps: b.steps.map((s) => ({ ...s })), ...(d.steps.length ? {} : { look: b.look }) })} data-testid="from-{b.id}"><PieceImg look={b.look} size={34} /></button>{/each}</div>
      </section>
      <section>
        <h3>How it looks</h3>
        <div class="tiles six">{#each 'pnbrqk' as b (b)}<button class:on={look.base === b} aria-pressed={look.base === b} aria-label={b} onclick={() => setLook({ base: b })} data-testid="look-{b}"><PieceImg look={b + look.turn} size={34} /></button>{/each}</div>
        <div class="tiles six">
          <button class="wide" onclick={() => setLook({ turn: (look.turn + 90) % 360 })} data-testid="look-turn">{@html icons.retry}Turn</button>
          {#each ['', 'n', 'b', 'r', 'q'] as b (b)}<button class:on={look.badge === b} aria-pressed={look.badge === b} aria-label={b ? 'Badge ' + b : 'No badge'} onclick={() => setLook({ badge: b })}>{#if b}<PieceImg look={look.base + look.turn + '+' + b} size={34} />{:else}<PieceImg look={look.base + look.turn} size={34} />{/if}</button>{/each}
        </div>
      </section>
      <section>
        <h3>On the last rank</h3>
        <div class="seg" role="radiogroup" aria-label="On the last rank">
          <button role="radio" aria-checked={!d.pawn} class:on={!d.pawn} onclick={() => change({ pawn: false })}>Stays itself</button>
          <button role="radio" aria-checked={!!d.pawn} class:on={!!d.pawn} onclick={() => change({ pawn: true })} data-testid="maker-promotes">Promotes like a pawn</button>
        </div>
      </section>
    </div>
    <div class="foot">
      <div class="field"><span class="label" id="mk-slot">In place of</span>
        <div class="seg" role="radiogroup" aria-labelledby="mk-slot">{#each SLOTS as [k, l] (k)}<button role="radio" aria-checked={slot === k} aria-label={l} title={l} class:on={slot === k} onclick={() => (slot = k)} data-testid="maker-slot-{k}"><PieceImg look={k + '0'} size={26} /></button>{/each}</div>
      </div>
      <div class="acts">
        <button class="btn" disabled={!d.steps.length} onclick={remove} data-testid="maker-delete">{@html icons.clear}Delete</button>
        <button class="btn primary" disabled={!d.steps.length} onclick={playIt} data-testid="maker-play">{@html icons.play}Play with it</button>
      </div>
    </div>
  </aside>
</div>

<style>
  .mrow { height: 56px; flex: none; display: flex; align-items: center; gap: 12px; padding: 0 16px 0 10px; min-width: 0; }
  .key { gap: 8px 20px; padding-left: 16px; font-size: 13.5px; font-weight: 550; }
  .key span { display: inline-flex; align-items: center; gap: 8px; white-space: nowrap; }
  .key i { width: 12px !important; }
  .key .hit { font-size: 18px; }
  input { width: 190px; height: 38px; border-radius: var(--rc); border: 1px solid var(--div); background: var(--c2); color: var(--t1); font: 650 15px/1 var(--font); padding: 0 12px; }
  input:focus { border-color: var(--accR); }
  .worth { margin-left: auto; font-size: 14px; font-weight: 550; text-align: right; }
  .grid { width: 100%; height: 100%; display: grid; grid-template-columns: repeat(9, minmax(0, 1fr)); grid-template-rows: repeat(9, minmax(0, 1fr)); }
  .c { appearance: none; border: 0; padding: 0; background: var(--c2); display: grid; place-items: center; cursor: pointer; min-width: 0; min-height: 0; }
  .c.dk { background: var(--c3); }
  .c:hover:not(.me) { box-shadow: inset 0 0 0 2px var(--acc); }
  .c:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  .me { background: var(--acc); cursor: default; }
  i { width: 34%; aspect-ratio: 1; border-radius: 50%; font-style: normal; display: block; }
  .both { background: var(--acc); }
  .go { border: 3px solid var(--t1); }
  .hit { color: #e0707f; font-weight: 800; font-size: 44px; line-height: 0.7; display: grid; place-items: center; }
  .hop { border: 3px dashed var(--acc); }
  .can { background: radial-gradient(circle, #e0707f 0 34%, transparent 38%); border: 3px solid var(--t1); }
  .key .go, .key .hop, .key .can { border-width: 2px; }
  .scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 16px 18px 20px; display: grid; gap: 20px; align-content: start; }
  section { display: grid; gap: 10px; }
  h3 { font-size: 14.5px; font-weight: 650; }
  .say { font-size: 14px; font-weight: 500; line-height: 1.4; min-height: 2.8em; }
  .seg button { padding: 0 5px; font-size: 13.5px; }
  .tiles { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 1px; background: var(--c2); border: 1px solid var(--div); border-radius: var(--rc); overflow: hidden; }
  .tiles.six { grid-template-columns: repeat(6, minmax(0, 1fr)); }
  .tiles button { appearance: none; border: 0; background: transparent; box-shadow: 1px 0 0 var(--div), 0 1px 0 var(--div); color: var(--t1); height: 46px; display: grid; place-items: center; cursor: pointer; padding: 0; }
  .tiles button:hover { background: var(--c3); }
  .tiles button.on { background: var(--sel-bg); }
  .tiles .wide { font-size: 12.5px; font-weight: 600; gap: 1px; align-content: center; }
  .tiles .wide :global(svg) { width: 16px; height: 16px; }
  .foot { padding: 14px 18px 18px; border-top: 1px solid var(--hl); display: grid; gap: 12px; flex: none; }
  .field { display: grid; grid-template-columns: 84px minmax(0, 1fr); align-items: center; gap: 12px; }
  .label { font-size: 14px; font-weight: 650; }
  .acts { display: flex; gap: 12px; }
  .acts .primary { flex: 1; }
  .bk { appearance: none; border: 0; background: transparent; width: 32px; height: 32px; margin-left: -8px; border-radius: 6px; display: grid; place-items: center; cursor: pointer; color: var(--t1); flex: none; }
  .bk:hover { background: var(--c2); }
  .bk :global(svg) { width: 19px; height: 19px; }
</style>
