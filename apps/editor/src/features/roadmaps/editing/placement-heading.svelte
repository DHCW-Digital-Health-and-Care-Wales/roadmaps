<script lang="ts">
  import { Undo2 } from "@lucide/svelte"
  import type { Snippet } from "svelte"

  import { Button } from "@/components/ui/button"
  import type { RoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
  import { useTranslation } from "@/i18n"

  import SectionHeadingRow from "../components/section-heading-row.svelte"
  import ChangedTag from "./changed-tag.svelte"
  import { travel } from "./item-travel"
  import {
    usePendingChanges,
    usePendingChangesStore,
  } from "./pending-changes-context.svelte.ts"
  import { discardable } from "./pending-changes-store"
  import { hasPendingOrder, undoOrder } from "./pending-orders"

  interface PlacementHeadingProps {
    roadmapId: string
    placement: RoadmapPlacement
    /** The heading's ID, which the placement's list of items is labelled by. */
    id: string
    /**
     * Whether the member may change the roadmap: without it a pending order keeps its tag
     * but has no "Undo order", as an item has no "Undo changes" (STY-139 S2).
     */
    canEdit: boolean
    /** Says a status message: that the placement's order was undone. */
    onAnnounce: (message: string) => void
    /** The placement's order was undone: an item marked as moved there loses its mark. */
    onUndone: (placement: RoadmapPlacement) => void
    /** What ends the heading's row, on the right while it fits: the first's view switch. */
    end?: Snippet | undefined
  }

  /**
   * A placement's heading on a roadmap's page and, while its order is pending, the
   * "Order changed" tag and "Undo order" beside it, as an item's card shows "Changed" and
   * "Undo changes" (STY-050 S3). "Undo order" goes with the order it undoes, so focus
   * goes to the heading, and a status message says so; its items travel to where it puts
   * them (`travel`, STY-073); it waits while the roadmap is being published (S15).
   */
  const {
    roadmapId,
    placement,
    id,
    canEdit,
    onAnnounce,
    onUndone,
    end,
  }: PlacementHeadingProps = $props()

  const translation = useTranslation()
  const store = usePendingChangesStore()
  const snapshot = usePendingChanges()
  let headingEl: HTMLHeadingElement | null = null

  const name = $derived(translation.t(`roadmaps.items.placements.${placement}`))
  const reordered = $derived(
    hasPendingOrder(snapshot.current.changes.get(roadmapId)?.orders, placement),
  )
  const held = $derived(!discardable(snapshot.current, roadmapId))

  function undo() {
    if (held) return
    const headingName = name
    // The items travel to where the undo puts them, as a move within a placement does
    // (STY-073); none is newly marked.
    travel("within", () => {
      store.current.update(roadmapId, (changes) =>
        undoOrder(changes, placement),
      )
      onUndone(placement)
      headingEl?.focus()
      onAnnounce(
        translation.t("roadmaps.edit.order.undone", { placement: headingName }),
      )
    })
  }
</script>

<SectionHeadingRow {end}>
  <h2
    {id}
    bind:this={headingEl}
    tabindex="-1"
    class="text-heading-m outline-none focus-visible:focus-ring"
  >
    {name}
  </h2>
  {#if reordered}
    <ChangedTag label={translation.t("roadmaps.edit.order.changed")} />
    {#if canEdit}
      <Button
        variant="secondary"
        size="sm"
        disabled={held}
        focusableWhenDisabled
        onclick={undo}
      >
        <Undo2 data-icon="inline-start" aria-hidden="true" />
        {translation.t("roadmaps.edit.order.undo")}
        <span class="sr-only">{name}</span>
      </Button>
    {/if}
  {/if}
</SectionHeadingRow>
