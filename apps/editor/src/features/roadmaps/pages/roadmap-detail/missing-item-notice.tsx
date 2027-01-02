import { MapPinOffIcon } from "lucide-react"
import { useEffect, useRef } from "react"
import { Trans, useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import { focusIsUntaken, focusPageTarget } from "@/components/layout/main-focus"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { formatDateAndTime } from "@/i18n/format-date-time"

import { ContentText } from "../../components/content-text"
import {
  formatSnapshotAuthor,
  snapshotAuthorName,
} from "../../format-snapshot-author"
import { HistoryButton } from "../../history/history-button"
import type { OpenHistory } from "../../history/use-history-panel"
import {
  type SavedRemoval,
  useSavedRemoval,
} from "../../history/use-saved-removal"

interface MissingItemNoticeProps {
  roadmap: Roadmap
  /** The item the page's address names, which the roadmap doesn't have. */
  itemId: string
  onOpenHistory: OpenHistory
  onDismiss: () => void
}

/**
 * In place of going to an item that isn't on the roadmap: who removed it and when, with its
 * history (STY-319), or only that it isn't there, where no removal can be found (STY-315 S6).
 * It says nothing until it knows which.
 */
export function MissingItemNotice({
  roadmap,
  itemId,
  onOpenHistory,
  onDismiss,
}: MissingItemNoticeProps) {
  const { t } = useTranslation()
  const removal = useSavedRemoval(roadmap, itemId)
  if (removal === undefined) return null
  if (removal !== null) {
    return (
      <RemovedItemNotice
        itemId={itemId}
        removal={removal}
        onOpenHistory={onOpenHistory}
        onDismiss={onDismiss}
      />
    )
  }
  return (
    <DismissibleNotice
      role="status"
      variant="info"
      Icon={MapPinOffIcon}
      onDismiss={onDismiss}
      className="max-w-2xl"
    >
      <p>{t("roadmaps.items.linkedMissing")}</p>
    </DismissibleNotice>
  )
}

/** It takes focus as it shows, unless the reader has gone to a control or scrolled on by then. */
function RemovedItemNotice({
  itemId,
  removal: { title, author, removedAt },
  onOpenHistory,
  onDismiss,
}: Omit<MissingItemNoticeProps, "roadmap"> & { removal: SavedRemoval }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focusIsUntaken() && window.scrollY <= 0) focusPageTarget(ref.current)
  }, [])
  return (
    <DismissibleNotice
      ref={ref}
      tabIndex={-1}
      role="status"
      variant="info"
      Icon={MapPinOffIcon}
      onDismiss={onDismiss}
      className="max-w-2xl"
    >
      <div className="wrap-anywhere">
        <Trans
          i18nKey={
            snapshotAuthorName(author)
              ? "roadmaps.items.linkedRemoved.by"
              : "roadmaps.items.linkedRemoved.unnamed"
          }
          components={{
            name: <>{formatSnapshotAuthor(author, t)}</>,
            title: <ContentText value={title} />,
            time: (
              <time dateTime={removedAt}>
                {formatDateAndTime(Date.parse(removedAt), t).date}
              </time>
            ),
          }}
        />
      </div>
      {/* Under the text at every width: beside it, a phone has no room for the dismiss button. */}
      <div className="mt-1 -ml-2.5">
        <HistoryButton
          subject={{ kind: "item", id: itemId, title }}
          onOpen={onOpenHistory}
          size="sm"
        />
      </div>
    </DismissibleNotice>
  )
}
