<script lang="ts">
  import type { Roadmap } from "@/domain/roadmap/roadmap"

  import ProductDetails from "./product-details.svelte"

  const {
    roadmap,
    changed = false,
    withEditAction = false,
  }: {
    roadmap: Roadmap
    changed?: boolean | undefined
    withEditAction?: boolean | undefined
  } = $props()
</script>

{#snippet editAction()}
  <button type="button">Edit</button>
{/snippet}

<ProductDetails
  {roadmap}
  {changed}
  actions={withEditAction ? editAction : undefined}
/>
