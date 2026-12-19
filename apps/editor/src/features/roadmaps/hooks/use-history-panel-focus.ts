import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import type {
  RoadmapSnapshotMetadata,
  SnapshotHistoryFilter,
} from "@/domain/roadmap/roadmap-snapshot"

import { useHeldState } from "../editing/held-state-context"

function isScrollableContainer(element: HTMLElement): boolean {
  if (element.scrollHeight <= element.clientHeight) return false
  const { overflowY } = window.getComputedStyle(element)
  return overflowY === "auto" || overflowY === "scroll"
}

function readActiveScrollTop(
  body: HTMLElement | null,
  content: HTMLElement | null,
): number {
  if (body && isScrollableContainer(body)) return body.scrollTop
  if (content && isScrollableContainer(content)) return content.scrollTop
  return Math.max(body?.scrollTop ?? 0, content?.scrollTop ?? 0)
}

function applyActiveScrollTop(
  body: HTMLElement | null,
  content: HTMLElement | null,
  scrollTop: number,
): void {
  if (body && isScrollableContainer(body)) {
    body.scrollTop = scrollTop
    return
  }
  if (content && isScrollableContainer(content)) {
    content.scrollTop = scrollTop
    return
  }
  if (body) body.scrollTop = scrollTop
  if (content) content.scrollTop = scrollTop
}

export interface HistoryPanelFocusOptions {
  readonly tenantSlug: string
  readonly roadmapId: string
  readonly filter: SnapshotHistoryFilter
  readonly hasLoadedData: boolean
  readonly rows: readonly RoadmapSnapshotMetadata[]
  readonly isViewingLoaded: boolean
  readonly isFetchingNextPage: boolean
  readonly isFetchNextPageError: boolean
}

/**
 * Coordinates keyboard focus and per-filter scroll restoration for `SnapshotHistoryPanel`
 * (`STY-188` S6–S8, D13–D15):
 *
 * - Reads and restores the active scroll container across responsive layouts: `DialogBody`
 *   when `pinned` (`>= 40rem` and `>= 500px`) and `DialogContent` on phones and short
 *   desktop windows.
 * - Restores per-filter scroll on panel reopen AND when switching back and forth between
 *   **All snapshots** and **Published versions** in one open panel, saving explicitly on
 *   switch/close/select so loading skeletons never clamp and overwrite a saved offset.
 * - Moves focus to the `Viewing` row when an uncached first page resolves unless the user
 *   already interacted inside the panel.
 * - Moves focus to the first newly appended date after **Load older snapshots** (or retry)
 *   and announces the loaded count.
 * - Lands focus cleanly after clicking **Show all snapshots**.
 */
export function useHistoryPanelFocus({
  tenantSlug,
  roadmapId,
  filter,
  hasLoadedData,
  rows,
  isViewingLoaded,
  isFetchingNextPage,
  isFetchNextPageError,
}: HistoryPanelFocusOptions) {
  const { t } = useTranslation()
  const { draftSession } = useHeldState()

  const contentRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const [bodyMounted, setBodyMounted] = useState(false)
  const allFilterRef = useRef<HTMLButtonElement>(null)
  const viewingRowRef = useRef<HTMLElement | null>(null)
  const rowFocusRef = useRef(new Map<string, HTMLElement>())
  const userInteractedRef = useRef(false)
  const restoredForFilterRef = useRef<SnapshotHistoryFilter | null>(null)
  const focusedViewingOnArrivalRef = useRef(false)
  const pendingShowAllFocusRef = useRef(false)
  const pendingAppendIdsRef = useRef<ReadonlySet<string> | null>(null)
  const [announcement, setAnnouncement] = useState("")

  const attachAllFilter = (node: HTMLButtonElement | null) => {
    allFilterRef.current = node
  }

  const attachContent = (node: HTMLDivElement | null) => {
    contentRef.current = node
  }

  const attachBody = (node: HTMLDivElement | null) => {
    bodyRef.current = node
    setBodyMounted(node !== null)
  }

  const attachRow = (
    rowId: string,
    isViewing: boolean,
    node: HTMLElement | null,
  ) => {
    if (isViewing) viewingRowRef.current = node
    if (node) {
      rowFocusRef.current.set(rowId, node)
    } else {
      rowFocusRef.current.delete(rowId)
    }
  }

  const saveScrollPosition = () => {
    if (!bodyRef.current && !contentRef.current) return
    draftSession.writeHistoryScrollTop(
      tenantSlug,
      roadmapId,
      filter,
      readActiveScrollTop(bodyRef.current, contentRef.current),
    )
  }

  // Restore saved reading position for the active filter once the portal body and rows
  // are mounted, or reset to the top / scroll the viewing row into view if unvisited.
  useEffect(() => {
    if (!bodyMounted || !hasLoadedData || rows.length === 0) return
    if (restoredForFilterRef.current === filter) return
    restoredForFilterRef.current = filter
    const savedScrollTop = draftSession.readHistoryScrollTop(
      tenantSlug,
      roadmapId,
      filter,
    )
    if (savedScrollTop !== null) {
      applyActiveScrollTop(bodyRef.current, contentRef.current, savedScrollTop)
      return
    }
    applyActiveScrollTop(bodyRef.current, contentRef.current, 0)
    if (isViewingLoaded && viewingRowRef.current) {
      viewingRowRef.current.scrollIntoView({ block: "nearest" })
    }
  }, [
    bodyMounted,
    draftSession,
    filter,
    hasLoadedData,
    isViewingLoaded,
    roadmapId,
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
    if (previousIds === null || isFetchingNextPage) return
    pendingAppendIdsRef.current = null
    if (isFetchNextPageError) return
    const added = rows.filter((row) => !previousIds.has(row.id))
    if (added.length === 0) return
    const firstNew = added[0]
    if (firstNew) {
      rowFocusRef.current.get(firstNew.id)?.focus()
    }
    setAnnouncement(
      t("roadmaps.snapshots.history.loadedOlder", { count: added.length }),
    )
  }, [isFetchingNextPage, isFetchNextPageError, rows, t])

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

  return {
    announcement,
    attachAllFilter,
    attachContent,
    attachBody,
    attachRow,
    initialFocus: () => {
      const saved = draftSession.readHistoryScrollTop(
        tenantSlug,
        roadmapId,
        filter,
      )
      if (viewingRowRef.current) {
        if (saved !== null) {
          viewingRowRef.current.focus({ preventScroll: true })
          return false
        }
        return viewingRowRef.current
      }
      if (saved !== null && saved > 0) {
        const target = allFilterRef.current ?? contentRef.current
        if (target) {
          target.focus({ preventScroll: true })
          return false
        }
      }
      return true
    },
    markUserInteracted: () => {
      userInteractedRef.current = true
    },
    saveScrollPosition,
    prepareFilterSwitch: () => {
      if (hasLoadedData) saveScrollPosition()
      restoredForFilterRef.current = null
      pendingAppendIdsRef.current = null
      setAnnouncement("")
    },
    prepareShowAll: () => {
      pendingShowAllFocusRef.current = true
    },
    prepareLoadOlder: () => {
      pendingAppendIdsRef.current = new Set(rows.map((row) => row.id))
    },
  }
}
