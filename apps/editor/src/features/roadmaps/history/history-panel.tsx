import type { LinkOptions } from "@tanstack/react-router"
import { InfoIcon } from "lucide-react"
import { type MouseEvent, useId, useRef } from "react"
import { useTranslation } from "react-i18next"

import { SidePanel } from "@/components/layout/side-panel"
import {
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTextBody,
  DialogTitle,
} from "@/components/ui/dialog"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { isPlainClick } from "@/lib/plain-click"

import { ContentText } from "../components/content-text"
import { historyReadState } from "../components/history-panel-view"
import {
  HistoryLoading,
  HistoryUnavailable,
  LoadOlderButton,
} from "../components/history-states"
import { RoadmapsErrorState } from "../components/roadmaps-error-state"
import { SavedVersionEntry } from "../components/saved-version-entry"
import { snapshotTimePrecisions } from "../format-snapshot-time"
import { JOIN_READ } from "../hooks/roadmap-queries"
import { tenantLinks } from "../navigation/workspace-links"
import {
  historyEntries,
  type HistoryEntry,
  type ShownVersion,
} from "./history-entries"
import { SaveChangeDetails } from "./save-change-details"
import { useHistory } from "./use-history"
import type { HistorySubject } from "./use-history-panel"
import { useOlderSaves } from "./use-older-saves"

interface HistoryPanelProps {
  tenantSlug: string
  roadmap: Roadmap
  roadmapUpdatedAt: number
  /** The roadmap's title on the page behind, under the product details' heading. */
  roadmapTitle: LocalisedText
  subject: HistorySubject
  /** The versions the page behind shows, each marked as which it is (S3). */
  shown: readonly ShownVersion[]
  /** The reader has private edits to what it is of, which a history of saves lacks (STY-316). */
  privateEdits?: boolean
  onClose: () => void
  /** A version was chosen, so the page behind is about to change. */
  onNavigateAway: () => void
  finalFocus: () => HTMLElement | boolean
}

/**
 * **Item history** or **Product details history**: the saves that changed one, newest first
 * (STY-282, STY-289).
 */
export function HistoryPanel({
  tenantSlug,
  roadmap,
  roadmapUpdatedAt,
  roadmapTitle,
  subject,
  shown,
  privateEdits = false,
  onClose,
  onNavigateAway,
  finalFocus,
}: HistoryPanelProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const { query, problem, connected } = useHistory(roadmap, subject)

  const pages = query.data?.pages ?? []
  const state = historyReadState({
    pages,
    problem,
    isFetchNextPageError: query.isFetchNextPageError,
  })
  const loaded = pages.flatMap((page) =>
    page.status === "loaded" ? [page.page] : [],
  )
  const entries =
    loaded.length > 0 && !state.notFound
      ? historyEntries(
          {
            saves: loaded.flatMap(({ saves }) => saves),
            complete: !query.hasNextPage,
            readAt: query.dataUpdatedAt,
          },
          shown,
          { data: roadmap, dataUpdatedAt: roadmapUpdatedAt },
        )
      : []
  const { announcement, attachFoot, attachFooter, attachDate, loadOlder } =
    useOlderSaves({
      ids: entries.map(({ snapshot }) => snapshot.id),
      loadingFirst: state.initialLoading,
      loading: query.isFetchingNextPage,
      headingRef: titleRef,
      onLoad: () => {
        void query.fetchNextPage()
      },
    })

  // Before a successful retry removes its button, and the focus on it.
  const focusHeading = () => {
    titleRef.current?.focus()
  }

  return (
    <SidePanel
      open
      onClose={onClose}
      initialFocus={titleRef}
      finalFocus={finalFocus}
    >
      <DialogHeader>
        <DialogTitle ref={titleRef} id={titleId} tabIndex={-1}>
          {t(`roadmaps.history.title.${subject.kind}`)}
        </DialogTitle>
        <DialogDescription className="wrap-anywhere">
          <ContentText value={titleUnder(subject, roadmapTitle)} />
        </DialogDescription>
      </DialogHeader>
      {/* A stop for the keyboard while it scrolls, since its one save may hold no link. */}
      <DialogTextBody ref={bodyRef} aria-labelledby={titleId}>
        <p role="status" className="sr-only">
          {announcement}
        </p>
        {privateEdits && (
          <p className="flex items-start gap-2 text-body-xs text-muted-foreground">
            <InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {t(`roadmaps.history.privateEdits.${subject.kind}`)}
          </p>
        )}
        {state.refreshError && problem !== null && (
          <RoadmapsErrorState
            variant="alert"
            subject="history"
            error={problem}
            onRetry={() => {
              focusHeading()
              void query.refetch(JOIN_READ)
            }}
            retrying={query.isFetching}
          />
        )}
        {state.notFound ? (
          <HistoryUnavailable>
            {t("roadmaps.history.unavailable")}
          </HistoryUnavailable>
        ) : state.initialError && problem !== null ? (
          <RoadmapsErrorState
            variant="panel"
            titleAs="div"
            subject="history"
            error={problem}
            onRetry={() => {
              focusHeading()
              void query.refetch()
            }}
            retrying={query.isFetching}
          />
        ) : state.initialLoading ? (
          <HistoryLoading>{t("roadmaps.history.loading")}</HistoryLoading>
        ) : (
          <div className="flex flex-col gap-4">
            <HistoryList
              entries={entries}
              of={subject.kind}
              versionLink={(id) =>
                tenantLinks(tenantSlug).snapshot(roadmap.id, id)
              }
              attachDate={attachDate}
              onNavigateAway={onNavigateAway}
            />
            <div
              ref={attachFoot}
              // Takes focus where a failure offers nothing to press.
              tabIndex={-1}
              className="empty:hidden focus-visible:focus-ring"
            >
              {state.olderPageError && problem !== null ? (
                <RoadmapsErrorState
                  variant="alert"
                  subject="history"
                  title={t("roadmaps.snapshots.history.loadOlderFailed")}
                  error={problem}
                  onRetry={loadOlder}
                  retrying={query.isFetchingNextPage}
                />
              ) : (
                query.hasNextPage && (
                  <LoadOlderButton
                    loading={query.isFetchingNextPage}
                    connected={connected}
                    onLoad={loadOlder}
                  />
                )
              )}
            </div>
          </div>
        )}
      </DialogTextBody>
      <DialogFooter ref={attachFooter}>
        <DialogClose variant="default">
          {t("roadmaps.snapshots.history.done")}
        </DialogClose>
      </DialogFooter>
    </SidePanel>
  )
}

/** Whose history it is: the item's title, or the roadmap's for its product details. */
function titleUnder(
  subject: HistorySubject,
  roadmapTitle: LocalisedText,
): LocalisedText {
  return subject.kind === "item" ? subject.title : roadmapTitle
}

function HistoryList({
  entries,
  of,
  versionLink,
  attachDate,
  onNavigateAway,
}: {
  entries: readonly HistoryEntry[]
  of: HistorySubject["kind"]
  versionLink: (id: string) => LinkOptions
  attachDate: (id: string, node: HTMLElement | null) => void
  onNavigateAway: () => void
}) {
  const { t } = useTranslation()
  const precisions = snapshotTimePrecisions(
    entries.map(({ snapshot }) => snapshot),
  )

  const chooseVersion = (event: MouseEvent) => {
    if (!event.defaultPrevented && isPlainClick(event)) onNavigateAway()
  }

  return (
    <ul
      aria-label={t("roadmaps.snapshots.history.listLabel")}
      className="flex flex-col border-t border-border"
    >
      {entries.map(({ snapshot, change, kind, mark }) => (
        <SavedVersionEntry
          key={snapshot.id}
          version={snapshot}
          precision={precisions.get(snapshot.id) ?? "minute"}
          kind={kind}
          mark={mark && t(`roadmaps.snapshots.history.markers.${mark}`)}
          link={
            mark === "viewing"
              ? null
              : {
                  to: versionLink(snapshot.id),
                  suffix: t("roadmaps.snapshots.history.openVersionSuffix"),
                }
          }
          dateRef={(node) => {
            attachDate(snapshot.id, node)
          }}
          onSelect={chooseVersion}
        >
          <SaveChangeDetails change={change} of={of} />
        </SavedVersionEntry>
      ))}
    </ul>
  )
}
