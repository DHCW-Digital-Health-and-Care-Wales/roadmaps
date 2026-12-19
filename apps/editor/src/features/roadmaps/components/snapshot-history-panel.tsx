import { Link } from "@tanstack/react-router"
import { InfoIcon, LoaderCircleIcon } from "lucide-react"
import { type MouseEvent, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { actionLinkClasses } from "@/components/layout/text-link-classes"
import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  flattenSnapshotPages,
  reconcileSnapshotRow,
  type RoadmapSnapshotMetadata,
  type SnapshotHistoryFilter,
  snapshotTimePrecisions,
} from "@/domain/roadmap/roadmap-snapshot"
import { useAuth } from "@/features/auth/use-auth"
import { cn } from "@/lib/utils"

import { useHeldState } from "../editing/held-state-context"
import { isPrimaryPlainClick } from "../editing/use-snapshot-return"
import { formatPublishedDate } from "../format-published-date"
import { formatSnapshotAuthor } from "../format-snapshot-author"
import { formatSnapshotTime } from "../format-snapshot-time"
import { JOIN_READ } from "../hooks/roadmap-queries"
import { useRoadmapSnapshots } from "../hooks/use-roadmap-snapshots"
import { useRoadmapsProblem } from "../hooks/use-roadmaps-problem"
import { tenantLinks } from "../navigation/workspace-links"
import { ContentText } from "./content-text"
import { RoadmapsErrorState } from "./roadmaps-error-state"
import { SegmentedSwitch } from "./segmented-switch"

export interface SnapshotHistoryPanelProps {
  tenantSlug: string
  roadmap: Roadmap
  roadmapTitle: LocalisedText
  roadmapUpdatedAt: number
  filter: SnapshotHistoryFilter
  onChangeFilter: (filter: SnapshotHistoryFilter) => void
  /**
   * Snapshot currently open behind the panel, if any (`STY-188` S7, D13, `1B5`).
   * Used to mark **Viewing**, focus the current row on reopen, explain a
   * never-published selection in **Published versions**, or show its date in the
   * heading when it lies beyond the loaded pages.
   */
  currentSnapshot?:
    | Pick<
        RoadmapSnapshotMetadata,
        "id" | "createdAt" | "isPublished" | "lastPublishedAt"
      >
    | undefined
  /** Called right before navigating to a chosen snapshot (closes panel & records return focus). */
  onSelectSnapshot: () => void
  onClose: () => void
  /** Optional hook to reconcile current roadmap/snapshot status when reopening history (`S8`, `D14`). */
  onReopenRefresh?: (() => void) | undefined
  finalFocus: () => HTMLElement | boolean
}

/**
 * `1B` snapshot history panel (`STY-188` S1, S6–S8, D2, D6, D12–D15): a right-hand
 * side panel on desktop and a bottom sheet on phones (`DialogContent position="right"`).
 *
 * - Switches between **All snapshots** (save order, newest first) and **Published
 *   versions** (`publishedOnly=true`, distinct published versions by most recent
 *   publication), each with its own cursor stream under `snapshotKeysFor`.
 * - Requests ten snapshots per page and appends via **Load older snapshots** while
 *   `nextBeforeRevision` is non-null, focusing the first newly appended date (`D15`).
 * - Preserves filter, loaded pages and reading position across reopens on the same
 *   roadmap while reconciling fresh publication markers in place (`S8`, `D14`).
 */
export function SnapshotHistoryPanel({
  tenantSlug,
  roadmap,
  roadmapTitle,
  roadmapUpdatedAt,
  filter,
  onChangeFilter,
  currentSnapshot,
  onSelectSnapshot,
  onClose,
  onReopenRefresh,
  finalFocus,
}: SnapshotHistoryPanelProps) {
  const { t } = useTranslation()
  const { state } = useAuth()
  const connected = state.status === "connected"
  const { draftSession } = useHeldState()
  const links = tenantLinks(tenantSlug)

  const history = useRoadmapSnapshots(roadmap, filter, true)
  const problem = useRoadmapsProblem(history.error)

  const bodyRef = useRef<HTMLDivElement>(null)
  const [bodyMounted, setBodyMounted] = useState(false)
  const allFilterRef = useRef<HTMLButtonElement>(null)
  const viewingRowRef = useRef<HTMLElement | null>(null)
  const rowFocusRef = useRef(new Map<string, HTMLElement>())
  const userInteractedRef = useRef(false)
  const reopenedRef = useRef(false)
  const reconciledFiltersRef = useRef(new Set<SnapshotHistoryFilter>())
  const restoredScrollRef = useRef(new Set<SnapshotHistoryFilter>())
  const focusedViewingOnArrivalRef = useRef(false)
  const pendingShowAllFocusRef = useRef(false)
  const pendingAppendIdsRef = useRef<ReadonlySet<string> | null>(null)
  const [announcement, setAnnouncement] = useState("")

  const bindBodyRef = (node: HTMLDivElement | null) => {
    bodyRef.current = node
    setBodyMounted(node !== null)
  }

  const pages = history.data?.pages ?? []
  const notFound = pages.some((page) => page.status === "not-found")
  const loadedPages = pages
    .filter((page) => page.status === "loaded")
    .map((page) => page.page)
  const hasLoadedData = loadedPages.length > 0
  const rows = flattenSnapshotPages(loadedPages)
  const precisions = snapshotTimePrecisions(rows)

  const currentSnapshotId = currentSnapshot?.id
  const isViewingLoaded =
    currentSnapshotId !== undefined &&
    rows.some((row) => row.id === currentSnapshotId)
  const isViewingNeverPublished =
    currentSnapshot?.lastPublishedAt === null && !currentSnapshot.isPublished

  const showNeverPublishedNotice =
    filter === "published" &&
    hasLoadedData &&
    rows.length > 0 &&
    isViewingNeverPublished

  // D13: show the linked version's date in the heading when it matches the active
  // filter and lies beyond the currently loaded pages (never auto-fetching intervening pages).
  const showViewingBeyondLoaded =
    currentSnapshot !== undefined &&
    hasLoadedData &&
    !isViewingLoaded &&
    !(filter === "published" && (rows.length === 0 || isViewingNeverPublished))

  const viewingDate = currentSnapshot
    ? formatSnapshotTime(currentSnapshot.createdAt, t)
    : undefined

  // Reconcile cached pages in place when reopening the panel or switching to a filter
  // that was cached before a co-lead's change (`S8`, `D14`), without double-fetching
  // uncached first opens.
  const hasCachedPages = history.data !== undefined
  const refetchHistory = history.refetch
  useEffect(() => {
    if (!connected) return
    if (!reopenedRef.current) {
      reopenedRef.current = true
      onReopenRefresh?.()
    }
    if (reconciledFiltersRef.current.has(filter)) return
    reconciledFiltersRef.current.add(filter)
    if (hasCachedPages) {
      void refetchHistory(JOIN_READ)
    }
  }, [connected, filter, hasCachedPages, onReopenRefresh, refetchHistory])

  // Restore saved reading position for this roadmap and filter once the portal body
  // and rows are mounted, or bring a cold-linked viewing row into view if already loaded.
  useEffect(() => {
    if (!bodyMounted || !hasLoadedData || rows.length === 0) return
    const body = bodyRef.current
    if (!body) return
    if (restoredScrollRef.current.has(filter)) return
    restoredScrollRef.current.add(filter)
    const savedScrollTop = draftSession.readHistoryScrollTop(
      tenantSlug,
      roadmap.id,
      filter,
    )
    if (savedScrollTop !== null) {
      body.scrollTop = savedScrollTop
      return
    }
    if (isViewingLoaded && viewingRowRef.current) {
      viewingRowRef.current.scrollIntoView({ block: "nearest" })
    }
  }, [
    bodyMounted,
    draftSession,
    filter,
    hasLoadedData,
    isViewingLoaded,
    roadmap.id,
    rows.length,
    tenantSlug,
  ])

  // If the panel opened uncached from a snapshot route and the viewing row arrives
  // asynchronously, move focus to it once unless the user already interacted inside the panel.
  useEffect(() => {
    if (focusedViewingOnArrivalRef.current || !bodyMounted || !isViewingLoaded)
      return
    const target = viewingRowRef.current
    if (!target) return
    focusedViewingOnArrivalRef.current = true
    if (userInteractedRef.current) return
    if (document.activeElement !== target) {
      target.focus({ preventScroll: true })
    }
  }, [bodyMounted, isViewingLoaded])

  // D15: after Load older snapshots (or Retry of a failed older page) resolves, move
  // keyboard focus to the first newly appended date and announce the loaded count.
  useEffect(() => {
    const previousIds = pendingAppendIdsRef.current
    if (previousIds === null || history.isFetchingNextPage) return
    pendingAppendIdsRef.current = null
    if (history.isFetchNextPageError) return
    const added = rows.filter((row) => !previousIds.has(row.id))
    if (added.length === 0) return
    const firstNew = added[0]
    if (firstNew) {
      rowFocusRef.current.get(firstNew.id)?.focus()
    }
    setAnnouncement(
      t("roadmaps.snapshots.history.loadedOlder", { count: added.length }),
    )
  }, [history.isFetchingNextPage, history.isFetchNextPageError, rows, t])

  // After switching to "All snapshots" via the in-body "Show all snapshots" button
  // (which unmounts on switch), land focus cleanly on the viewing row or filter button.
  useEffect(() => {
    if (!pendingShowAllFocusRef.current || filter !== "all") return
    pendingShowAllFocusRef.current = false
    if (viewingRowRef.current?.isConnected) {
      viewingRowRef.current.focus({ preventScroll: true })
    } else {
      allFilterRef.current?.focus()
    }
  }, [filter, isViewingLoaded])

  const saveScrollPosition = () => {
    if (bodyRef.current) {
      draftSession.writeHistoryScrollTop(
        tenantSlug,
        roadmap.id,
        filter,
        bodyRef.current.scrollTop,
      )
    }
  }

  const handleSwitchFilter = (next: SnapshotHistoryFilter) => {
    if (next === filter) return
    saveScrollPosition()
    pendingAppendIdsRef.current = null
    setAnnouncement("")
    onChangeFilter(next)
  }

  const handleShowAll = () => {
    pendingShowAllFocusRef.current = true
    handleSwitchFilter("all")
  }

  const handleLoadOlder = () => {
    pendingAppendIdsRef.current = new Set(rows.map((row) => row.id))
    void history.fetchNextPage()
  }

  const handleClose = () => {
    saveScrollPosition()
    onClose()
  }

  const handleSelectRow = (event: MouseEvent) => {
    if (!isPrimaryPlainClick(event)) return
    saveScrollPosition()
    onSelectSnapshot()
  }

  const initialError = !hasLoadedData && !notFound && problem !== null
  const refreshError =
    hasLoadedData && !history.isFetchNextPageError && problem !== null
  const olderPageError =
    hasLoadedData && history.isFetchNextPageError && problem !== null
  const initialLoading = !hasLoadedData && !notFound && !initialError

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) handleClose()
      }}
    >
      <DialogContent
        position="right"
        initialFocus={() => viewingRowRef.current ?? true}
        finalFocus={finalFocus}
        closeLabel={t("common.close")}
        onKeyDown={() => {
          userInteractedRef.current = true
        }}
        onPointerDown={() => {
          userInteractedRef.current = true
        }}
      >
        <DialogHeader>
          <DialogTitle>{t("roadmaps.snapshots.history.title")}</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            <ContentText value={roadmapTitle} />
          </DialogDescription>
          {showViewingBeyondLoaded && viewingDate !== undefined && (
            <p
              data-slot="viewing-beyond-loaded"
              className="text-body-xs text-muted-foreground"
            >
              {t("roadmaps.snapshots.history.viewingHeading", {
                date: viewingDate,
              })}
            </p>
          )}
        </DialogHeader>
        <DialogBody
          ref={bindBodyRef}
          onScroll={(event) => {
            draftSession.writeHistoryScrollTop(
              tenantSlug,
              roadmap.id,
              filter,
              event.currentTarget.scrollTop,
            )
          }}
        >
          <SegmentedSwitch
            label={t("roadmaps.snapshots.history.filterLabel")}
            value={filter}
            onChoose={handleSwitchFilter}
            size="sm"
            choices={[
              {
                value: "all",
                label: t("roadmaps.snapshots.history.filterAll"),
                ref: allFilterRef,
              },
              {
                value: "published",
                label: t("roadmaps.snapshots.history.filterPublished"),
              },
            ]}
          />

          <p role="status" aria-live="polite" className="sr-only">
            {history.isFetchingNextPage
              ? t("roadmaps.snapshots.history.loadingOlder")
              : announcement}
          </p>

          {refreshError && (
            <RoadmapsErrorState
              variant="alert"
              subject="snapshotHistory"
              error={problem}
              onRetry={() => {
                void history.refetch(JOIN_READ)
              }}
              retrying={history.isFetching}
            />
          )}

          {showNeverPublishedNotice && (
            <Alert variant="info" role="status">
              <InfoIcon aria-hidden="true" />
              <AlertContent>
                <div className="flex flex-col items-start gap-2.5">
                  <AlertDescription>
                    {viewingDate !== undefined
                      ? t(
                          "roadmaps.snapshots.history.neverPublishedSelectionDated",
                          { date: viewingDate },
                        )
                      : t("roadmaps.snapshots.history.neverPublishedSelection")}
                  </AlertDescription>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleShowAll}
                  >
                    {t("roadmaps.snapshots.history.showAll")}
                  </Button>
                </div>
              </AlertContent>
            </Alert>
          )}

          {notFound ? (
            <Alert variant="info" role="status">
              <InfoIcon aria-hidden="true" />
              <AlertContent>
                <AlertDescription>
                  {t("roadmaps.snapshots.history.unavailable")}
                </AlertDescription>
              </AlertContent>
            </Alert>
          ) : initialError ? (
            <RoadmapsErrorState
              variant="panel"
              titleAs="div"
              subject="snapshotHistory"
              error={problem}
              onRetry={() => {
                void history.refetch()
              }}
              retrying={history.isFetching}
            />
          ) : initialLoading ? (
            <div role="status" className="flex flex-col gap-3">
              <div className="flex items-center gap-2 text-body-xs text-muted-foreground">
                <LoaderCircleIcon
                  aria-hidden="true"
                  className="size-4 shrink-0 animate-spin"
                />
                <span>{t("roadmaps.snapshots.history.loading")}</span>
              </div>
              <div aria-hidden="true" className="flex flex-col gap-3">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            </div>
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-start gap-3 py-2">
              <p className="text-body-xs text-muted-foreground">
                {t(
                  filter === "published"
                    ? "roadmaps.snapshots.history.nonePublished"
                    : "roadmaps.snapshots.history.noneSaved",
                )}
              </p>
              {filter === "published" && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleShowAll}
                >
                  {t("roadmaps.snapshots.history.showAll")}
                </Button>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <ul
                aria-label={t("roadmaps.snapshots.history.listLabel")}
                className="flex flex-col border-t border-border"
              >
                {rows.map((row) => {
                  const isViewing = row.id === currentSnapshotId
                  const precision = precisions.get(row.id) ?? "minute"
                  const savedTime =
                    formatSnapshotTime(row.createdAt, t, precision) ??
                    row.createdAt
                  const author = formatSnapshotAuthor(row.author, t)
                  const effective = reconcileSnapshotRow(row, {
                    currentDraftStatus: roadmap.draftStatus,
                    listUpdatedAt: history.dataUpdatedAt,
                    roadmapUpdatedAt,
                  })
                  const lastPublishedDate = effective.lastPublishedAt
                    ? formatPublishedDate(effective.lastPublishedAt, t)
                    : undefined
                  const note = row.note?.trim() ? row.note : null

                  const bindRef = (node: HTMLElement | null) => {
                    if (isViewing) viewingRowRef.current = node
                    if (node) {
                      rowFocusRef.current.set(row.id, node)
                    } else {
                      rowFocusRef.current.delete(row.id)
                    }
                  }

                  return (
                    <li
                      key={row.id}
                      data-slot={
                        isViewing ? "snapshot-row-viewing" : "snapshot-row"
                      }
                      className={cn(
                        "flex flex-col gap-1.5 border-b border-border py-3",
                        isViewing &&
                          "-mx-2 border-l-4 border-l-input bg-muted px-3",
                      )}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          {isViewing ? (
                            <strong
                              ref={bindRef}
                              tabIndex={-1}
                              aria-current="true"
                              className="inline-flex min-h-8 w-fit items-center font-mono text-body-xs font-bold text-foreground tabular-nums outline-none focus-visible:focus-ring"
                            >
                              <time dateTime={row.createdAt}>{savedTime}</time>
                            </strong>
                          ) : (
                            <Link
                              ref={bindRef}
                              {...links.snapshot(roadmap.id, row.id)}
                              onClick={handleSelectRow}
                              className={cn(
                                actionLinkClasses,
                                "w-fit font-mono text-link tabular-nums hover:text-link-hover",
                              )}
                            >
                              <time dateTime={row.createdAt}>{savedTime}</time>{" "}
                              <span className="sr-only">
                                {t(
                                  "roadmaps.snapshots.history.openVersionSuffix",
                                )}
                              </span>
                            </Link>
                          )}
                          <span className="text-body-xs text-muted-foreground">
                            {author}
                          </span>
                        </div>
                        {(effective.isLatestDraft ||
                          effective.isPublished ||
                          isViewing) && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            {effective.isLatestDraft && (
                              <Badge variant="info">
                                {t(
                                  "roadmaps.snapshots.history.markers.latestDraft",
                                )}
                              </Badge>
                            )}
                            {effective.isPublished && (
                              <Badge variant="success">
                                {t(
                                  "roadmaps.snapshots.history.markers.published",
                                )}
                              </Badge>
                            )}
                            {isViewing && (
                              <Badge variant="neutral">
                                {t(
                                  "roadmaps.snapshots.history.markers.viewing",
                                )}
                              </Badge>
                            )}
                          </div>
                        )}
                      </div>

                      {lastPublishedDate !== undefined && (
                        <p className="text-body-xs text-muted-foreground">
                          {t("roadmaps.snapshots.lastPublished", {
                            date: lastPublishedDate,
                          })}
                        </p>
                      )}

                      {note !== null && (
                        <p className="text-body-xs wrap-anywhere whitespace-pre-line text-foreground">
                          {note}
                        </p>
                      )}
                    </li>
                  )
                })}
              </ul>

              {olderPageError ? (
                <RoadmapsErrorState
                  variant="alert"
                  subject="snapshotHistoryMore"
                  error={problem}
                  onRetry={handleLoadOlder}
                  retrying={history.isFetchingNextPage}
                />
              ) : (
                history.hasNextPage && (
                  <div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={history.isFetchingNextPage || !connected}
                      focusableWhenDisabled
                      aria-busy={history.isFetchingNextPage}
                      onClick={handleLoadOlder}
                    >
                      {history.isFetchingNextPage && (
                        <LoaderCircleIcon
                          data-icon="inline-start"
                          aria-hidden="true"
                          className="animate-spin"
                        />
                      )}
                      {history.isFetchingNextPage
                        ? t("roadmaps.snapshots.history.loadingOlder")
                        : t("roadmaps.snapshots.history.loadOlder")}
                    </Button>
                  </div>
                )
              )}
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          <DialogClose variant="default">
            {t("roadmaps.snapshots.history.done")}
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
