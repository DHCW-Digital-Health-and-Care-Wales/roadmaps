<script lang="ts">
  import type { Roadmap } from "@/domain/roadmap/roadmap"
  import { useLanguage } from "@/i18n"

  import { groupRoadmaps, namesFamilies } from "../group-roadmaps"
  import { useGroupName } from "../hooks/use-group-name.svelte.ts"
  import type { RoadmapGridProps } from "./roadmap-card-types"
  import RoadmapGrid from "./roadmap-grid.svelte"

  interface RoadmapGroupsProps extends Pick<
    RoadmapGridProps,
    "tagsAssigned" | "leadsOf"
  > {
    roadmaps: readonly Roadmap[]
  }

  /**
   * The roadmaps grouped by product family under a heading each, in the current language's
   * order. When no roadmap has a family there is one list and no heading.
   */
  const { roadmaps, tagsAssigned, leadsOf }: RoadmapGroupsProps = $props()

  const language = useLanguage()
  const groupName = useGroupName()
  const headingId = $props.id()

  const groups = $derived(groupRoadmaps(roadmaps, language.current))
  // With no family to name, the one group's roadmaps, still in title order.
  const only = $derived(groups[0])
</script>

{#if only && !namesFamilies(groups)}
  <RoadmapGrid roadmaps={only.roadmaps} {tagsAssigned} {leadsOf} />
{:else}
  <div class="flex flex-col gap-8">
    {#each groups as group, index (group.key)}
      {@const id = `${headingId}-${String(index)}`}
      {@const name = groupName(group)}
      <div class="flex flex-col gap-3">
        <h2 {id} lang={name.lang} class="text-heading-s wrap-anywhere">
          {name.text}
        </h2>
        <RoadmapGrid
          roadmaps={group.roadmaps}
          labelledBy={id}
          {tagsAssigned}
          {leadsOf}
        />
      </div>
    {/each}
  </div>
{/if}
