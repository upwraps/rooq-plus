<script lang="ts">
  import { route } from '../route.svelte';
  import Hub from './Hub.svelte';
  import Table from './Table.svelte';
  import Maker from './Maker.svelte';
  import { variantOf } from './variants';
  import { game } from './game.svelte';
  import { sandboxTitle } from './title.svelte';
  const maker = $derived(/^pieces(\/|$)/.test(route.sub));
  const code = $derived(/^play\/([A-Za-z0-9]{6})$/.exec(route.sub)?.[1].toUpperCase() ?? '');
  const v = $derived(maker ? undefined : variantOf(route.sub));
  $effect.pre(() => { sandboxTitle.t = maker ? 'Piece maker' : code ? (game.net?.v ? game.variant.name + ' online' : 'Sandbox') : v ? v.name : 'Sandbox'; });
</script>

{#if maker}{#key route.sub}<Maker id={route.sub.split('/')[1] ?? ''} />{/key}{:else if code}{#key code}<Table {code} />{/key}{:else if v}{#key v.id}<Table {v} />{/key}{:else}<Hub />{/if}
