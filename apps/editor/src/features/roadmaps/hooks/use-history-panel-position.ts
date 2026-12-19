import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import type {
  RoadmapSnapshotMetadata,
  SnapshotHistoryFilter,
} from "@/domain/roadmap/roadmap-snapshot"

import { useHeldState } from "../editing/held-state-context"

interface PositionDom {
  content: HTMLDivElement | null
  body: HTMLDivElement | null
  allFilter: HTMLButtonElement | null
  viewingRow: HTMLElement | null
  readonly rowFocus: Map<string, HTMLElement>
}

function isScrollableContainer(element: HTMLElement): boolean {
  if (element.scrollHeight <= element.clientHeight) return false
  const { overflowY } = window.getComputedStyle(element)
  return overflowY === "auto" || overflowY === "scroll"
}

function activeScrollContainer(dom: PositionDom): HTMLElement | null {
  if (dom.body && isScrollableContainer(dom.body)) return dom.body
  if (dom.content && isScrollableContainer(dom.content)) return dom.content
  return null
}

function readActiveScrollTop(dom: PositionDom): number {
  const owner = activeScrollContainer(dom)
  if (owner) return owner.scrollTop
  return Math.max(dom.body?.scrollTop ?? 0, dom.content?.scrollTop ?? 0)
}

function applyActiveScrollTop(dom: PositionDom, scrollTop: number): void {
  const owner = activeScrollContainer(dom)
  if (owner) {
    owner.scrollTop = scrollTop
    return
  }
  if (dom.body) dom.body.scrollTop = scrollTop
  if (dom.content) dom.content.scrollTop = scrollTop
}

/**
 * Checks whether `element` is visible inside the active scroll container's viewport
 * (or the browser viewport when the element sits in a pinned bar outside the scroll
 * container). Treats zero-sized boxes with no layout geometry as visible so callers
 * do not discard connected targets before layout runs.
 */
function isVisibleInViewport(
  element: HTMLElement,
  container: HTMLElement | null,
  mode: "full" | "any",
): boolean {
  if (!element.isConnected) return false
  if (!container) return true
  const elemRect = element.getBoundingClientRect()
  const contRect = container.getBoundingClientRect()
  if (contRect.height === 0 && elemRect.height === 0) return true
  const insideContainer = container.contains(element)
  const boundsTop = insideContainer ? contRect.top : 0
  const boundsBottom = insideContainer
    ? contRect.bottom
    : window.innerHeight || contRect.bottom
  return mode === "full"
    ? elemRect.top >= boundsTop && elemRect.bottom <= boundsBottom
    : elemRect.bottom > boundsTop && elemRect.top < boundsBottom
}

function pickVisibleFocusTarget(
  dom: PositionDom,
  rows: readonly RoadmapSnapshotMetadata[],
): HTMLElement | null {
  const container = activeScrollContainer(dom) ?? dom.body ?? dom.content
  if (dom.viewingRow && isVisibleInViewport(dom.viewingRow, container, "any")) {
    return dom.viewingRow
  }
  for (const mode of ["full", "any"] as const) {
    for (const row of rows) {
      const node = dom.rowFocus.get(row.id)
      if (node && isVisibleInViewport(node, container, mode)) {
        return node
      }
    }
  }
  if (dom.allFilter && isVisibleInViewport(dom.allFilter, container, "any")) {
    return dom.allFilter
  }
  return dom.content
}

function restoreSavedOffset(
  dom: PositionDom,
  restoredForFilterRef: { current: SnapshotHistoryFilter | null },
  options: {
    readonly filter: SnapshotHistoryFilter
    readonly hasLoadedData: boolean
    readonly rowCount: number
    readonly saved: number
  },
): boolean {
  if (
    !options.hasLoadedData ||
    options.rowCount === 0 ||
    restoredForFilterRef.current === options.filter
  ) {
    return false
  }
  restoredForFilterRef.current = options.filter
  applyActiveScrollTop(dom, options.saved)
  return true
}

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

/**
 * Coordinates per-filter scroll position, accessible keyboard focus and pagination
 * announcements for `SnapshotHistoryPanel` (`STY-188` S6–S8, D13–D15):
 *
 * - Reads and restores the active scroll container across responsive layouts: `DialogBody`
 *   when `pinned` (`>= 40rem` and `>= 500px`) and `DialogContent` on phones and short
 *   desktop windows.
 * - Restores per-filter scroll on reopen and when switching between **All snapshots** and
 *   **Published versions**, saving explicitly on switch/close/select so loading skeletons
 *   never clamp and overwrite a saved offset.
 * - Keeps keyboard focus on a visible target inside the restored viewport (`Viewing` row
 *   when visible, otherwise the first visible snapshot row, falling back to the visible
 *   filter button or dialog container) for every saved offset — including `0` when the
 *   `Viewing` row lies below the viewport — so reopening never scrolls away from the
 *   saved reading position or leaves focus out of view.
 * - Moves focus to the first newly appended date after **Load older snapshots** (or retry)
 *   and announces the loaded count (`D15`).
 * - Lands focus cleanly after clicking **Show all snapshots**.
 */
export function useHistoryPanelPosition({
  tenantSlug,
  roadmapId,
  filter,
  hasLoadedData,
  rows,
  isViewingLoaded,
  isFetchingNextPage,
  isFetchNextPageError,
}: HistoryPanelPositionOptions) {
  const { t } = useTranslation()
  const { draftSession } = useHeldState()

  const domRef = useRef<PositionDom>({
    content: null,
    body: null,
    allFilter: null,
    viewingRow: null,
    rowFocus: new Map(),
  })
  const [bodyMounted, setBodyMounted] = useState(false)
  const userInteractedRef = useRef(false)
  const restoredForFilterRef = useRef<SnapshotHistoryFilter | null>(null)
  const focusedOnArrivalRef = useRef(false)
  const pendingShowAllFocusRef = useRef(false)
  const pendingAppendIdsRef = useRef<ReadonlySet<string> | null>(null)
  const [announcement, setAnnouncement] = useState("")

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
    if (saved !== null) {
      restoreSavedOffset(dom, restoredForFilterRef, {
        filter,
        hasLoadedData,
        rowCount: rows.length,
        saved,
      })
      if (!userInteractedRef.current) {
        const container = activeScrollContainer(dom) ?? dom.body ?? dom.content
        const active =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null
        if (!active || !isVisibleInViewport(active, container, "any")) {
          const target = pickVisibleFocusTarget(dom, rows)
          if (target) {
            focusedOnArrivalRef.current = true
            target.focus({ preventScroll: true })
          }
        }
      }
      return
    }
    restoredForFilterRef.current = filter
    applyActiveScrollTop(dom, 0)
    if (isViewingLoaded && dom.viewingRow) {
      dom.viewingRow.scrollIntoView({ block: "nearest" })
    }
  }, [
    bodyMounted,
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
  }, [bodyMounted, isViewingLoaded, rows])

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
      domRef.current.rowFocus.get(firstNew.id)?.focus()
    }
    setAnnouncement(
      t("roadmaps.snapshots.history.loadedOlder", { count: added.length }),
    )
  }, [isFetchingNextPage, isFetchNextPageError, rows, t])

  // After switching to "All snapshots" via the in-body "Show all snapshots" button
  // (which unmounts on switch), land focus cleanly on a visible target.
  useEffect(() => {
    if (!pendingShowAllFocusRef.current || filter !== "all") return
    pendingShowAllFocusRef.current = false
    pickVisibleFocusTarget(domRef.current, rows)?.focus({ preventScroll: true })
  }, [filter, isViewingLoaded, rows])

  return {
    announcement,
    attachAllFilter,
    attachContent,
    attachBody,
    attachRow,
    initialFocus: () => {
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
      if (dom.viewingRow) {
        return dom.viewingRow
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
