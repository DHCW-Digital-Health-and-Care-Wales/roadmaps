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

function activeScrollContainer(
  body: HTMLElement | null,
  content: HTMLElement | null,
): HTMLElement | null {
  if (body && isScrollableContainer(body)) return body
  if (content && isScrollableContainer(content)) return content
  return body ?? content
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

/**
 * Checks whether `element` is visible inside the active scroll container's viewport
 * (or the browser viewport when the element sits in a pinned bar outside the scroll
 * container). In jsdom where layout rects are zero-sized, treats connected elements as
 * visible unless tests provide real layout rects.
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

function pickVisibleFocusTarget(options: {
  readonly body: HTMLElement | null
  readonly content: HTMLElement | null
  readonly viewingRow: HTMLElement | null
  readonly rows: readonly RoadmapSnapshotMetadata[]
  readonly rowFocus: ReadonlyMap<string, HTMLElement>
  readonly allFilter: HTMLButtonElement | null
}): HTMLElement | null {
  const container = activeScrollContainer(options.body, options.content)
  if (
    options.viewingRow &&
    isVisibleInViewport(options.viewingRow, container, "any")
  ) {
    return options.viewingRow
  }
  for (const mode of ["full", "any"] as const) {
    for (const row of options.rows) {
      const node = options.rowFocus.get(row.id)
      if (node && isVisibleInViewport(node, container, mode)) {
        return node
      }
    }
  }
  if (
    options.allFilter &&
    isVisibleInViewport(options.allFilter, container, "any")
  ) {
    return options.allFilter
  }
  return options.content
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
 *   filter button or dialog container) so reopening at a restored scroll offset never
 *   leaves the focus indicator scrolled out of view.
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

  const contentRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const [bodyMounted, setBodyMounted] = useState(false)
  const allFilterRef = useRef<HTMLButtonElement>(null)
  const viewingRowRef = useRef<HTMLElement | null>(null)
  const rowFocusRef = useRef(new Map<string, HTMLElement>())
  const userInteractedRef = useRef(false)
  const restoredForFilterRef = useRef<SnapshotHistoryFilter | null>(null)
  const focusedOnArrivalRef = useRef(false)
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
  // When restoring a non-zero offset after an uncached open, move focus off any element
  // that just scrolled out of view unless the user already interacted.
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
      if (savedScrollTop > 0 && !userInteractedRef.current) {
        const container = activeScrollContainer(
          bodyRef.current,
          contentRef.current,
        )
        const active =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null
        if (!active || !isVisibleInViewport(active, container, "any")) {
          const target = pickVisibleFocusTarget({
            body: bodyRef.current,
            content: contentRef.current,
            viewingRow: viewingRowRef.current,
            rows,
            rowFocus: rowFocusRef.current,
            allFilter: allFilterRef.current,
          })
          if (target) {
            focusedOnArrivalRef.current = true
            target.focus({ preventScroll: true })
          }
        }
      }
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
    rows,
    tenantSlug,
  ])

  // If the panel opened uncached from a snapshot route and the viewing row arrives
  // asynchronously, move focus to it once when it is visible inside the viewport
  // (never focusing an off-screen row after restoring a saved scroll offset).
  useEffect(() => {
    if (focusedOnArrivalRef.current || !bodyMounted || !isViewingLoaded) return
    const target = viewingRowRef.current
    if (!target) return
    focusedOnArrivalRef.current = true
    if (userInteractedRef.current) return
    const container = activeScrollContainer(bodyRef.current, contentRef.current)
    const visibleTarget = isVisibleInViewport(target, container, "any")
      ? target
      : pickVisibleFocusTarget({
          body: bodyRef.current,
          content: contentRef.current,
          viewingRow: viewingRowRef.current,
          rows,
          rowFocus: rowFocusRef.current,
          allFilter: allFilterRef.current,
        })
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
      rowFocusRef.current.get(firstNew.id)?.focus()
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
    const viewing = viewingRowRef.current
    const container = activeScrollContainer(bodyRef.current, contentRef.current)
    if (
      viewing?.isConnected &&
      isVisibleInViewport(viewing, container, "any")
    ) {
      viewing.focus({ preventScroll: true })
    } else {
      pickVisibleFocusTarget({
        body: bodyRef.current,
        content: contentRef.current,
        viewingRow: viewingRowRef.current,
        rows,
        rowFocus: rowFocusRef.current,
        allFilter: allFilterRef.current,
      })?.focus({ preventScroll: true })
    }
  }, [filter, isViewingLoaded, rows])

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
      if (saved !== null && saved > 0) {
        // Apply the saved offset before measuring visibility so opening focus lands
        // inside the restored viewport rather than on an off-screen row or filter button.
        if (
          hasLoadedData &&
          rows.length > 0 &&
          restoredForFilterRef.current !== filter
        ) {
          restoredForFilterRef.current = filter
          applyActiveScrollTop(bodyRef.current, contentRef.current, saved)
        }
        const target = pickVisibleFocusTarget({
          body: bodyRef.current,
          content: contentRef.current,
          viewingRow: viewingRowRef.current,
          rows,
          rowFocus: rowFocusRef.current,
          allFilter: allFilterRef.current,
        })
        if (target) {
          if (rows.length > 0) focusedOnArrivalRef.current = true
          target.focus({ preventScroll: true })
          return false
        }
      }
      if (viewingRowRef.current) {
        return viewingRowRef.current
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
