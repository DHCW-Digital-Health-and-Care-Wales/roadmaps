<script lang="ts">
  import { useStrings } from "../i18n"
  import type { SECTIONS } from "../lib/content"
  import {
    countInParentheses,
    placementHeadingId,
    type ShownItem,
  } from "../lib/roadmap-helpers"
  import type { OrgFilter } from "../lib/types"
  import EmptyItems from "./empty-items.svelte"
  import RoadmapCard from "./roadmap-card.svelte"

  /**
   * One of the fixed sections around the horizons: "Recently delivered", "Other
   * work we have delivered this year" or "Not doing right now".
   */
  interface Props {
    section: (typeof SECTIONS)[number]
    /** The items that match the organisation filter. */
    items: readonly ShownItem[]
    /** The number of items before filtering. */
    total: number
    filter: OrgFilter
  }

  const { section, items, total, filter }: Props = $props()
  const strings = useStrings()
  const headingId = $derived(placementHeadingId(section.id))
</script>

<section aria-labelledby={headingId} class="page-section bg-surface">
  <div class="mx-auto max-w-content">
    <h2 id={headingId} class="text-2xl font-bold text-heading">
      {strings.sections[section.id].heading}
      <span class="text-lg font-normal text-ink-700">
        {countInParentheses({ shown: items.length, total }, strings)}
      </span>
    </h2>

    <p class="mt-4 max-w-3xl leading-relaxed text-ink-900">
      {strings.sections[section.id].description}
    </p>

    {#if items.length > 0}
      <div class="card-grid mt-6">
        {#each items as { item, index } (index)}
          <!-- The place in the unfiltered list, so a card keeps its element
               as the filter changes. -->
          <RoadmapCard {item} headingLevel={3} />
        {/each}
      </div>
    {:else}
      <EmptyItems {filter} {total} {headingId} class="mt-6" />
    {/if}
  </div>
</section>
