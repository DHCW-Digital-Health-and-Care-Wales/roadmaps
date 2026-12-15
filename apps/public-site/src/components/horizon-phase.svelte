<script lang="ts">
  import { useStrings } from "../i18n"
  import { countInParentheses, type ShownItem } from "../lib/roadmap-helpers"
  import type { OrgFilter } from "../lib/types"
  import EmptyItems from "./empty-items.svelte"
  import RoadmapCard from "./roadmap-card.svelte"

  /**
   * One horizon (Now, Next or Later) rendered as a full-width phase in the
   * sequential roadmap journey. A dark heading bar names the phase in text with
   * an item count, then the items follow in a responsive grid. From the sm
   * breakpoint the bar and grid share a bordered box; below it the cards sit
   * outside the box so they keep the full screen width. The grid keeps cards a
   * comfortable reading width while the phases themselves always stack
   * top-to-bottom. The horizon is always labelled in text, never by colour or
   * position alone.
   */
  interface Props {
    label: string
    /** The items that match the organisation filter. */
    items: readonly ShownItem[]
    /** The number of items before filtering. */
    total: number
    filter: OrgFilter
    headingId: string
  }

  const { label, items, total, filter, headingId }: Props = $props()
  const strings = useStrings()
</script>

<section
  aria-labelledby={headingId}
  class="scroll-mt-28 sm:overflow-hidden sm:rounded-card sm:border sm:border-border sm:bg-surface short:scroll-mt-0"
>
  <h3
    id={headingId}
    class="rounded-card bg-heading px-4 py-3 text-lg font-bold text-white sm:rounded-none"
  >
    <span>{label}</span>
    <span class="text-base font-normal text-white/80">
      {countInParentheses({ shown: items.length, total }, strings)}
    </span>
  </h3>
  <div class="mt-4 sm:mt-0 sm:p-4">
    {#if items.length > 0}
      <div class="card-grid">
        {#each items as { item, index } (index)}
          <!-- The place in the unfiltered list, so a card keeps its element
               as the filter changes. -->
          <RoadmapCard {item} />
        {/each}
      </div>
    {:else}
      <EmptyItems {filter} {total} {headingId} class="px-4 sm:px-0" />
    {/if}
  </div>
</section>
