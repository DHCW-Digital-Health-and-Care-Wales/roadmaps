<script lang="ts">
  import CardGrid from "./card-grid.svelte"
  import type { RoadmapGridProps } from "./roadmap-card-types"
  import RoadmapCard from "./roadmap-card.svelte"

  /**
   * The roadmaps as a list of cards in columns (`CardGrid`), each row of even height, each
   * card showing what `tagsAssigned` and `showsFamily` ask of it, and its leads from
   * `leadsOf`.
   */
  const {
    roadmaps,
    labelledBy,
    tagsAssigned,
    showsFamily,
    leadsOf,
  }: RoadmapGridProps = $props()
</script>

<CardGrid aria-labelledby={labelledBy} evenRows>
  {#each roadmaps as roadmap (roadmap.id)}
    <li>
      <RoadmapCard
        {roadmap}
        {tagsAssigned}
        {showsFamily}
        leads={leadsOf?.(roadmap)}
      />
    </li>
  {/each}
</CardGrid>
