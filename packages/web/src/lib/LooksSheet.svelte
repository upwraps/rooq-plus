<script lang="ts">
  import Sheet from './Sheet.svelte';
  import Looks from './Looks.svelte';
  let { onclose }: { onclose: () => void } = $props();
</script>

<!-- the same layout as Settings: the preview board flush with the sheet's left edge and bottom, the settings beside it -->
<Sheet title="Board and pieces" {onclose} flush xl><Looks wide /></Sheet>
