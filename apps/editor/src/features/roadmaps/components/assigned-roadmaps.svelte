<script lang="ts">
  import { UserCheck } from "@lucide/svelte"

  import { Button } from "@/components/ui/button"
  import type { Roadmap } from "@/domain/roadmap/roadmap"
  import { useLanguage, useTranslation } from "@/i18n"

  import { titleOrder } from "../title-order"
  import type { RoadmapGridProps } from "./roadmap-card-types"
  import RoadmapGrid from "./roadmap-grid.svelte"
  import StatusPanel from "./status-panel.svelte"

  interface AssignedRoadmapsProps extends Pick<RoadmapGridProps, "leadsOf"> {
    /** The roadmaps the reader may edit, in any order. */
    roadmaps: readonly Roadmap[]
    /** The id of the switch's button naming this view, which names the list. */
    labelledBy: string
    /** The reader may add a roadmap, which the empty panel then suggests. */
    mayAdd: boolean
    /** "Show all roadmaps" was pressed, in the empty panel. */
    onShowAll: () => void
  }

  /**
   * The roadmap list's `Assigned to you` view (STY-196 S1, S3): the roadmaps the reader
   * may edit, in one list in title order under a count, each naming its product family if
   * it has one (D10: a list whose roadmaps have no family, which isn't grouped by family,
   * names none either). With none, a calm panel says so, how to be assigned one, and
   * offers every roadmap again (D12, D13).
   */
  const {
    roadmaps,
    labelledBy,
    mayAdd,
    onShowAll,
    leadsOf,
  }: AssignedRoadmapsProps = $props()

  const translation = useTranslation()
  const language = useLanguage()

  const assigned = $derived(roadmaps.toSorted(titleOrder(language.current)))
  const unpublished = $derived(
    assigned.filter(({ published }) => !published).length,
  )
</script>

{#snippet emptyIcon()}
  <UserCheck />
{/snippet}

{#snippet emptyAction()}
  <Button variant="secondary" onclick={onShowAll}>
    {translation.t("roadmaps.assigned.empty.showAll")}
  </Button>
{/snippet}

{#if assigned.length === 0}
  <StatusPanel
    icon={emptyIcon}
    title={translation.t("roadmaps.assigned.empty.title")}
    description={translation.t(
      mayAdd
        ? "roadmaps.assigned.empty.descriptionAdd"
        : "roadmaps.assigned.empty.description",
    )}
    action={emptyAction}
  />
{:else}
  <div class="flex flex-col gap-3">
    <p class="text-body-xs text-muted-foreground tabular-nums">
      {unpublished > 0
        ? translation.t("roadmaps.assigned.countWithUnpublished", {
            total: assigned.length,
            unpublished,
          })
        : translation.t("roadmaps.assigned.count", {
            count: assigned.length,
          })}
    </p>
    <RoadmapGrid roadmaps={assigned} {labelledBy} showsFamily {leadsOf} />
  </div>
{/if}
