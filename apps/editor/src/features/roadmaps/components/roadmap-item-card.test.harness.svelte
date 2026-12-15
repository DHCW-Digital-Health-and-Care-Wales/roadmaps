<script lang="ts">
  import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

  import RoadmapItemCard from "./roadmap-item-card.svelte"

  const { items }: { items: readonly RoadmapItem[] } = $props()
</script>

<ul>
  {#each items as item (item.title.en)}
    <RoadmapItemCard {item} organisations={[]} />
  {/each}
</ul>
