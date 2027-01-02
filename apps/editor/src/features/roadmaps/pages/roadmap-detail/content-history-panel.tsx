import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"

import type { PageItem } from "../../editing/page-items"
import {
  itemMenuId,
  PRODUCT_DETAILS_TRIGGER_ID,
} from "../../editing/return-controls"
import { HistoryPanel } from "../../history/history-panel"
import type {
  HistorySubject,
  useHistoryPanel,
} from "../../history/use-history-panel"

interface ContentHistoryPanelProps {
  tenantSlug: string
  roadmap: Roadmap
  roadmapUpdatedAt: number
  /** The roadmap's title as shown, pending edits applied. */
  roadmapTitle: LocalisedText
  pageItems: readonly PageItem[]
  /** The reader has private edits to the product details. */
  productChanged: boolean
  history: ReturnType<typeof useHistoryPanel>
  /** What the open panel is of. */
  subject: HistorySubject
  /** A version was chosen: back from it, focus goes to the control with the `id` given. */
  onVisitVersion: (returnTo: string | undefined) => void
}

/**
 * The history of an item or of the product details, over the roadmap's own page (STY-316 S2,
 * S9): by the title the item has there now, while it is there, and saying where the reader has
 * private edits that the saves lack (S14).
 */
export function ContentHistoryPanel({
  tenantSlug,
  roadmap,
  roadmapUpdatedAt,
  roadmapTitle,
  pageItems,
  productChanged,
  history,
  subject,
  onVisitVersion,
}: ContentHistoryPanelProps) {
  const item =
    subject.kind === "item"
      ? pageItems.find(({ shown }) => shown.id === subject.id)
      : undefined
  return (
    <HistoryPanel
      tenantSlug={tenantSlug}
      roadmap={roadmap}
      roadmapUpdatedAt={roadmapUpdatedAt}
      roadmapTitle={roadmapTitle}
      subject={
        subject.kind === "item" && item
          ? { ...subject, title: item.shown.title }
          : subject
      }
      // The live page is no saved version, so none is marked as on it.
      shown={[]}
      privateEdits={
        subject.kind === "item"
          ? Boolean(item?.entry ?? item?.removal)
          : productChanged
      }
      onClose={history.close}
      onNavigateAway={() => {
        onVisitVersion(
          subject.kind === "product"
            ? PRODUCT_DETAILS_TRIGGER_ID
            : item && itemMenuId(item.key),
        )
        history.navigateAway()
      }}
      finalFocus={history.finalFocus}
    />
  )
}
