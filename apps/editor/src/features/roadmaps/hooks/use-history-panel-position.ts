import { type RefObject, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import type {
  RoadmapSnapshotMetadata,
  SnapshotHistoryFilter,
} from "@/domain/roadmap/roadmap-snapshot"

import { useHeldState } from "../editing/held-state-context"
import {
  applyActiveScrollTop,
  createHistoryPanelDom,
  type HistoryPanelDom,
  isActiveFocusVisible,
  pickVisibleFocusTarget,
  readActiveScrollTop,
} from "./history-panel-geometry"

export interface HistoryPanelPositionOptions {
  readonly tenantSlug: string
  readonly roadmapId: string
  readonly filter: SnapshotHistoryFilter
  readonly hasLoadedData: boolean
  readonly rows: readonly RoadmapSnapshotMetadata[]
  readonly isViewingLoaded: boolean
  readonly isFetchingNextPage: boolean
  readonly isFetchNextPageError: boolean
}

function restoreSavedOffset(
  dom: HistoryPanelDom,
  restoredForFilterRef: { current: SnapshotHistoryFilter | null },
  options: {
    readonly filter: SnapshotHistoryFilter
    readonly hasLoadedData: boolean
    readonly rowCount: number
    readonly saved: number
  },
): void {
  if (
    !options.hasLoadedData ||
    options.rowCount === 0 ||
    restoredForFilterRef.current === options.filter
  ) {
    return
  }
  restoredForFilterRef.current = options.filter
  applyActiveScrollTop(dom, options.saved)
}

function useHistoryPanelDom() {
  const domRef = useRef<HistoryPanelDom>(createHistoryPanelDom())
  const [bodyMounted, setBodyMounted] = useState(false)

  const attachAllFilter = (node: HTMLButtonElement | null) => {
    domRef.current.allFilter = node
  }

  const attachContent = (node: HTMLDivElement | null) => {
    domRef.current.content = node
  }

  const attachBody = (node: HTMLDivElement | null) => {
    domRef.current.body = node
    setBodyMounted(node !== null)
  }

  const attachRow = (
    rowId: string,
    isViewing: boolean,
    node: HTMLElement | null,
  ) => {
    if (isViewing) domRef.current.viewingRow = node
    if (node) {
      domRef.current.rowFocus.set(rowId, node)
    } else {
      domRef.current.rowFocus.delete(rowId)
    }
  }

  return {
    domRef,
    bodyMounted,
    attachAllFilter,
    attachContent,
    attachBody,
    attachRow,
  }
}

/**
 * Owns per-filter scroll persistence (`draftSession` read/write), saved-offset
 * restoration, arrival/viewing focus, user-interaction tracking and **Show all versions**
 * focus landing for `SnapshotHistoryPanel`.
 */
function useHistoryReadingPosition(
  domRef: RefObject<HistoryPanelDom>,
  bodyMounted: boolean,
  {
    tenantSlug,
    roadmapId,
    filter,
    hasLoadedData,
    rows,
    isViewingLoaded,
  }: Pick<
    HistoryPanelPositionOptions,
    | "tenantSlug"
    | "roadmapId"
    | "filter"
    | "hasLoadedData"
    | "rows"
    | "isViewingLoaded"
  >,
) {
  const { draftSession } = useHeldState()
  const userInteractedRef = useRef(false)
  const restoredForFilterRef = useRef<SnapshotHistoryFilter | null>(null)
  const focusedOnArrivalRef = useRef(false)
  const pendingShowAllFocusRef = useRef(false)

  const saveScrollPosition = () => {
    const dom = domRef.current
    if (!dom.body && !dom.content) return
    draftSession.writeHistoryScrollTop(
      tenantSlug,
      roadmapId,
      filter,
      readActiveScrollTop(dom),
    )
  }

  // Restore saved reading position for the active filter once the portal body and rows
  // are mounted, or reset to the top / scroll the viewing row into view if unvisited.
  // When restoring a saved offset after an uncached open, move focus off any element
  // that sits outside the restored viewport unless the user already interacted.
  useEffect(() => {
    if (!bodyMounted || !hasLoadedData || rows.length === 0) return
    if (restoredForFilterRef.current === filter) return
    const dom = domRef.current
    const saved = draftSession.readHistoryScrollTop(
      tenantSlug,
      roadmapId,
      filter,
    )
    if (saved === null) {
      restoredForFilterRef.current = filter
      applyActiveScrollTop(dom, 0)
      if (isViewingLoaded) {
        dom.viewingRow?.scrollIntoView({ block: "nearest" })
      }
      return
    }
    restoreSavedOffset(dom, restoredForFilterRef, {
      filter,
      hasLoadedData,
      rowCount: rows.length,
      saved,
    })
    if (userInteractedRef.current || isActiveFocusVisible(dom)) return
    const target = pickVisibleFocusTarget(dom, rows)
    if (!target) return
    focusedOnArrivalRef.current = true
    target.focus({ preventScroll: true })
  }, [
    bodyMounted,
    domRef,
    draftSession,
    filter,
    hasLoadedData,
    isViewingLoaded,
    roadmapId,
    rows,
    tenantSlug,
  ])

  // If the panel opened uncached from a snapshot route and the viewing row arrives
  // asynchronously, move focus once to a visible target inside the viewport
  // (preferring the Viewing row when visible, never focusing an off-screen row).
  useEffect(() => {
    const dom = domRef.current
    if (focusedOnArrivalRef.current || !bodyMounted || !isViewingLoaded) return
    if (!dom.viewingRow) return
    focusedOnArrivalRef.current = true
    if (userInteractedRef.current) return
    const visibleTarget = pickVisibleFocusTarget(dom, rows)
    if (visibleTarget && document.activeElement !== visibleTarget) {
      visibleTarget.focus({ preventScroll: true })
    }
  }, [bodyMounted, domRef, isViewingLoaded, rows])

  // After switching to "All versions" via the in-body "Show all versions" button
  // (which unmounts on switch), land focus cleanly on a visible target.
  useEffect(() => {
    if (!pendingShowAllFocusRef.current || filter !== "all") return
    pendingShowAllFocusRef.current = false
    pickVisibleFocusTarget(domRef.current, rows)?.focus({ preventScroll: true })
  }, [domRef, filter, isViewingLoaded, rows])

  const initialFocus = () => {
    const dom = domRef.current
    const saved = draftSession.readHistoryScrollTop(
      tenantSlug,
      roadmapId,
      filter,
    )
    if (saved !== null) {
      // Apply every saved offset (including 0 when the Viewing row sits below the
      // viewport) before measuring visibility so opening focus lands inside the
      // restored viewport without Base UI scrolling away from the reading position.
      restoreSavedOffset(dom, restoredForFilterRef, {
        filter,
        hasLoadedData,
        rowCount: rows.length,
        saved,
      })
      const target = pickVisibleFocusTarget(dom, rows)
      if (target) {
        if (rows.length > 0) focusedOnArrivalRef.current = true
        target.focus({ preventScroll: true })
        return false
      }
    }
    return dom.viewingRow ?? true
  }

  return {
    initialFocus,
    saveScrollPosition,
    markUserInteracted: () => {
      userInteractedRef.current = true
    },
    prepareShowAll: () => {
      pendingShowAllFocusRef.current = true
    },
    prepareFilterSwitch: () => {
      if (hasLoadedData) saveScrollPosition()
      restoredForFilterRef.current = null
    },
  }
}

function useOlderVersionsFocus(
  domRef: RefObject<HistoryPanelDom>,
  {
    rows,
    isFetchingNextPage,
    isFetchNextPageError,
  }: Pick<
    HistoryPanelPositionOptions,
    "rows" | "isFetchingNextPage" | "isFetchNextPageError"
  >,
) {
  const { t } = useTranslation()
  const pendingAppendIdsRef = useRef<ReadonlySet<string> | null>(null)
  const [announcement, setAnnouncement] = useState("")

  // D15: after Load older versions (or Retry of a failed older page) resolves, move
  // keyboard focus to the first newly appended date and announce the loaded count.
  useEffect(() => {
    const previousIds = pendingAppendIdsRef.current
    if (previousIds === null || isFetchingNextPage) return
    pendingAppendIdsRef.current = null
    if (isFetchNextPageError) return
    const added = rows.filter((row) => !previousIds.has(row.id))
    const firstNew = added[0]
    if (!firstNew) return
    domRef.current.rowFocus.get(firstNew.id)?.focus()
    setAnnouncement(
      t("roadmaps.snapshots.history.loadedOlder", { count: added.length }),
    )
  }, [domRef, isFetchingNextPage, isFetchNextPageError, rows, t])

  return {
    announcement,
    prepareLoadOlder: () => {
      pendingAppendIdsRef.current = new Set(rows.map((row) => row.id))
    },
    reset: () => {
      pendingAppendIdsRef.current = null
      setAnnouncement("")
    },
  }
}

/**
 * Coordinates per-filter scroll position, accessible keyboard focus and pagination
 * announcements for `SnapshotHistoryPanel` (`STY-188` S6–S8, D13–D15):
 *
 * - Reads and restores the active scroll container across responsive layouts: `DialogBody`
 *   when `pinned` (`>= 40rem` and `>= 500px`) and `DialogContent` on phones and short
 *   desktop windows.
 * - Restores per-filter scroll on reopen and when switching between **All versions** and
 *   **Published versions**, saving explicitly on switch/close/select so loading skeletons
 *   never clamp and overwrite a saved offset.
 * - Keeps keyboard focus on a visible target inside the restored viewport (`Viewing` row
 *   when visible, otherwise the first visible snapshot row, falling back to the visible
 *   filter button or dialog container) for every saved offset — including `0` when the
 *   `Viewing` row lies below the viewport — so reopening never scrolls away from the
 *   saved reading position or leaves focus out of view.
 * - Moves focus to the first newly appended date after **Load older versions** (or retry)
 *   and announces the loaded count (`D15`).
 * - Lands focus cleanly after clicking **Show all versions**.
 */
export function useHistoryPanelPosition(options: HistoryPanelPositionOptions) {
  const dom = useHistoryPanelDom()
  const readingPosition = useHistoryReadingPosition(
    dom.domRef,
    dom.bodyMounted,
    options,
  )
  const pagination = useOlderVersionsFocus(dom.domRef, options)

  return {
    announcement: pagination.announcement,
    attachAllFilter: dom.attachAllFilter,
    attachContent: dom.attachContent,
    attachBody: dom.attachBody,
    attachRow: dom.attachRow,
    initialFocus: readingPosition.initialFocus,
    markUserInteracted: readingPosition.markUserInteracted,
    saveScrollPosition: readingPosition.saveScrollPosition,
    prepareFilterSwitch: () => {
      readingPosition.prepareFilterSwitch()
      pagination.reset()
    },
    prepareShowAll: readingPosition.prepareShowAll,
    prepareLoadOlder: pagination.prepareLoadOlder,
  }
}
