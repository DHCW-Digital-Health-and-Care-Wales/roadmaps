import { Undo2Icon } from "lucide-react"
import { type ReactElement, useRef } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import type { RoadmapPlacement } from "@/domain/roadmap/roadmap-placement"

import { SectionHeadingRow } from "../components/section-heading-row"
import { ChangedTag } from "./edit-controls"
import { useEditingHold } from "./editing-hold-context"
import { travel } from "./item-travel"
import {
  usePendingChanges,
  usePendingChangesStore,
} from "./pending-changes-context"
import { discardable } from "./pending-changes-store"
import { hasPendingOrder, undoOrder } from "./pending-orders"

export interface PlacementHeadingProps {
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
  end?: ReactElement | undefined
}

/**
 * A placement's heading on a roadmap's page and, while its order is pending, the
 * "Order changed" tag and "Undo order" beside it, as an item's card shows "Changed" and
 * "Undo changes" (STY-050 S3). "Undo order" goes with the order it undoes, so focus
 * goes to the heading, and a status message says so; its items travel to where it puts
 * them (`travel`, STY-073); it waits while the roadmap is being published (S15).
 */
export function PlacementHeading({
  roadmapId,
  placement,
  id,
  canEdit,
  onAnnounce,
  onUndone,
  end,
}: PlacementHeadingProps) {
  const { t } = useTranslation()
  const store = usePendingChangesStore()
  const snapshot = usePendingChanges()
  const { held: editingHeld } = useEditingHold()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const name = t(`roadmaps.items.placements.${placement}`)
  const reordered = hasPendingOrder(
    snapshot.changes.get(roadmapId)?.orders,
    placement,
  )
  const held = !discardable(snapshot, roadmapId) || editingHeld

  const undo = () => {
    if (held) return
    // The items travel to where the undo puts them, as a move within a placement does
    // (STY-073); none is newly marked.
    travel("within", () => {
      store.update(roadmapId, (changes) => undoOrder(changes, placement))
      onUndone(placement)
      headingRef.current?.focus()
      onAnnounce(t("roadmaps.edit.order.undone", { placement: name }))
    })
  }

  return (
    <SectionHeadingRow end={end}>
      <h2
        id={id}
        ref={headingRef}
        tabIndex={-1}
        className="text-heading-m outline-none focus-visible:focus-ring"
      >
        {name}
      </h2>
      {reordered && (
        <>
          <ChangedTag label={t("roadmaps.edit.order.changed")} />
          {canEdit && (
            <Button
              variant="secondary"
              size="sm"
              disabled={held}
              focusableWhenDisabled
              onClick={undo}
            >
              <Undo2Icon data-icon="inline-start" aria-hidden="true" />
              {t("roadmaps.edit.order.undo")}{" "}
              <span className="sr-only">{name}</span>
            </Button>
          )}
        </>
      )}
    </SectionHeadingRow>
  )
}
