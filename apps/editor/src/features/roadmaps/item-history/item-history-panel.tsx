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
import { historyEntries, type ViewedVersion } from "./history-entries"
import { ItemChangeDetails } from "./item-change-details"
import { useItemHistory } from "./use-item-history"
import type { HistoryItem } from "./use-item-history-panel"
import { useOlderSaves } from "./use-older-saves"

interface ItemHistoryPanelProps {
  tenantSlug: string
  roadmap: Roadmap
  roadmapUpdatedAt: number
  item: HistoryItem
  /** The version the page behind shows, marked **Viewing** (S3). */
  viewing: ViewedVersion
  onClose: () => void
  /** A version was chosen, so the page behind is about to change. */
  onNavigateAway: () => void
  finalFocus: () => HTMLElement | boolean
}

/** **Item history**: the saves that changed an item, newest first (STY-282). */
export function ItemHistoryPanel({
  tenantSlug,
  roadmap,
  roadmapUpdatedAt,
  item,
  viewing,
  onClose,
  onNavigateAway,
  finalFocus,
}: ItemHistoryPanelProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const { query, problem, connected } = useItemHistory(roadmap, item.id)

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
          viewing,
          { data: roadmap, dataUpdatedAt: roadmapUpdatedAt },
        )
      : []
  const precisions = snapshotTimePrecisions(
    entries.map(({ snapshot }) => snapshot),
  )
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

  const chooseVersion = (event: MouseEvent) => {
    if (!event.defaultPrevented && isPlainClick(event)) onNavigateAway()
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
          {t("roadmaps.itemHistory.title")}
        </DialogTitle>
        <DialogDescription className="wrap-anywhere">
          <ContentText value={item.title} />
        </DialogDescription>
      </DialogHeader>
      {/* A stop for the keyboard while it scrolls, since its one save may hold no link. */}
      <DialogTextBody ref={bodyRef} aria-labelledby={titleId}>
        <p role="status" className="sr-only">
          {announcement}
        </p>
        {state.refreshError && problem !== null && (
          <RoadmapsErrorState
            variant="alert"
            subject="itemHistory"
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
            {t("roadmaps.itemHistory.unavailable")}
          </HistoryUnavailable>
        ) : state.initialError && problem !== null ? (
          <RoadmapsErrorState
            variant="panel"
            titleAs="div"
            subject="itemHistory"
            error={problem}
            onRetry={() => {
              focusHeading()
              void query.refetch()
            }}
            retrying={query.isFetching}
          />
        ) : state.initialLoading ? (
          <HistoryLoading>{t("roadmaps.itemHistory.loading")}</HistoryLoading>
        ) : (
          <div className="flex flex-col gap-4">
            <ul
              aria-label={t("roadmaps.snapshots.history.listLabel")}
              className="flex flex-col border-t border-border"
            >
              {entries.map(({ snapshot, change, kind, isViewing }) => (
                <SavedVersionEntry
                  key={snapshot.id}
                  version={snapshot}
                  precision={precisions.get(snapshot.id) ?? "minute"}
                  kind={kind}
                  mark={
                    isViewing
                      ? t("roadmaps.snapshots.history.markers.viewing")
                      : undefined
                  }
                  link={
                    isViewing
                      ? null
                      : {
                          to: tenantLinks(tenantSlug).snapshot(
                            roadmap.id,
                            snapshot.id,
                          ),
                          suffix: t(
                            "roadmaps.snapshots.history.openVersionSuffix",
                          ),
                        }
                  }
                  dateRef={(node) => {
                    attachDate(snapshot.id, node)
                  }}
                  onSelect={chooseVersion}
                >
                  <ItemChangeDetails change={change} />
                </SavedVersionEntry>
              ))}
            </ul>
            <div
              ref={attachFoot}
              // Takes focus where a failure offers nothing to press.
              tabIndex={-1}
              className="empty:hidden focus-visible:focus-ring"
            >
              {state.olderPageError && problem !== null ? (
                <RoadmapsErrorState
                  variant="alert"
                  subject="itemHistory"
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
