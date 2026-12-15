<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down"
  import { useStrings } from "../i18n"
  import { filterItems, placementHeadingId } from "../lib/roadmap-helpers"
  import { HORIZON_IDS, type OrgFilter, type Roadmap } from "../lib/types"
  import HorizonPhase from "./horizon-phase.svelte"

  const headingId = "roadmap-heading"
  const lastIndex = HORIZON_IDS.length - 1

  /**
   * The roadmap itself: a heading, followed by the three horizons stacked as a
   * single top-to-bottom journey (Now, then Next, then Later). This stacked
   * chronological layout is the canonical roadmap presentation pattern. Horizons
   * are never rendered as side-by-side columns. A decorative connector between
   * phases signals progression without relying on colour to carry meaning.
   */
  interface Props {
    roadmap: Roadmap
    filter: OrgFilter
  }

  const { roadmap, filter }: Props = $props()
  const strings = useStrings()
</script>

<section aria-labelledby={headingId}>
  <h2 id={headingId} class="text-2xl font-bold text-heading">
    {strings.roadmap.heading}
  </h2>

  <p class="mt-4 max-w-3xl leading-relaxed text-ink-900">
    {strings.roadmap.description}
  </p>

  <ol class="mt-8 space-y-3">
    {#each HORIZON_IDS as id, index (id)}
      <li>
        <HorizonPhase
          label={strings.horizons[id].label}
          items={filterItems(roadmap.items[id], filter)}
          total={roadmap.items[id].length}
          {filter}
          headingId={placementHeadingId(id)}
        />
        {#if index < lastIndex}
          <div
            aria-hidden="true"
            class="flex flex-col items-center pt-3 text-ink-300"
          >
            <ChevronDown class="h-6 w-6" strokeWidth={2.5} />
          </div>
        {/if}
      </li>
    {/each}
  </ol>
</section>
