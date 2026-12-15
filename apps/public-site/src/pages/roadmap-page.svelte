<script lang="ts">
  import FilterAnnouncer from "../components/filter-announcer.svelte"
  import FilterBanner from "../components/filter-banner.svelte"
  import HorizonExplainer from "../components/horizon-explainer.svelte"
  import OrgFilterDisclosure from "../components/org-filter-disclosure.svelte"
  import OurValue from "../components/our-value.svelte"
  import RoadmapHorizons from "../components/roadmap-horizons.svelte"
  import RoadmapIntro from "../components/roadmap-intro.svelte"
  import RoadmapList from "../components/roadmap-list.svelte"
  import RoadmapSection from "../components/roadmap-section.svelte"
  import { SECTIONS } from "../lib/content"
  import { filterItems, showsPlacement } from "../lib/roadmap-helpers"
  import type { View } from "../lib/router"
  import type { Organisation, OrgFilter, Roadmap } from "../lib/types"

  /**
   * A single product roadmap, built from one tab of the Google Sheet, showing
   * only the items that match the organisation filter.
   */
  interface Props {
    roadmap: Roadmap
    view: View
    filter: OrgFilter
    /** The organisations the filter offers. */
    organisations: readonly Organisation[]
  }

  const { roadmap, view, filter, organisations }: Props = $props()

  const beforeSections = $derived(
    SECTIONS.filter(
      (section) =>
        section.placement === "before" &&
        showsPlacement(section.id, roadmap.items[section.id].length),
    ),
  )
  const afterSections = $derived(
    SECTIONS.filter(
      (section) =>
        section.placement === "after" &&
        showsPlacement(section.id, roadmap.items[section.id].length),
    ),
  )
</script>

<FilterAnnouncer {roadmap} {filter} />
<RoadmapIntro meta={roadmap.meta} {filter}>
  {#snippet controls()}
    <OrgFilterDisclosure
      {filter}
      {organisations}
      align="end"
      class="max-w-full min-w-0"
    />
  {/snippet}
  <FilterBanner {roadmap} {filter} />
</RoadmapIntro>
<OurValue meta={roadmap.meta} />
<HorizonExplainer {view} />

{#if view === "list"}
  {#key roadmap.slug}
    <RoadmapList {roadmap} {filter} />
  {/key}
{:else}
  {#each beforeSections as section (section.id)}
    <RoadmapSection
      {section}
      items={filterItems(roadmap.items[section.id], filter)}
      total={roadmap.items[section.id].length}
      {filter}
    />
  {/each}

  <div
    id="roadmap"
    class="page-section scroll-mt-28 bg-surface short:scroll-mt-0"
  >
    <div class="mx-auto max-w-content">
      <RoadmapHorizons {roadmap} {filter} />
    </div>
  </div>

  {#each afterSections as section (section.id)}
    <RoadmapSection
      {section}
      items={filterItems(roadmap.items[section.id], filter)}
      total={roadmap.items[section.id].length}
      {filter}
    />
  {/each}
{/if}
