import type { RoadmapSnapshotMetadata } from "@/domain/roadmap/roadmap-snapshot"

export interface HistoryPanelDom {
  content: HTMLDivElement | null
  body: HTMLDivElement | null
  allFilter: HTMLButtonElement | null
  viewingRow: HTMLElement | null
  readonly rowFocus: Map<string, HTMLElement>
}

export function createHistoryPanelDom(): HistoryPanelDom {
  return {
    content: null,
    body: null,
    allFilter: null,
    viewingRow: null,
    rowFocus: new Map(),
  }
}

function isScrollableContainer(element: HTMLElement): boolean {
  if (element.scrollHeight <= element.clientHeight) return false
  const { overflowY } = window.getComputedStyle(element)
  return overflowY === "auto" || overflowY === "scroll"
}

function activeScrollContainer(dom: HistoryPanelDom): HTMLElement | null {
  if (dom.body && isScrollableContainer(dom.body)) return dom.body
  if (dom.content && isScrollableContainer(dom.content)) return dom.content
  return null
}

function viewportContainerOf(dom: HistoryPanelDom): HTMLElement | null {
  return activeScrollContainer(dom) ?? dom.body ?? dom.content
}

/** Reads `scrollTop` from the responsive scroll owner (`DialogBody` when pinned, else `DialogContent`). */
export function readActiveScrollTop(dom: HistoryPanelDom): number {
  const owner = activeScrollContainer(dom)
  if (owner) return owner.scrollTop
  return Math.max(dom.body?.scrollTop ?? 0, dom.content?.scrollTop ?? 0)
}

/** Writes `scrollTop` to the responsive scroll owner, or both containers before layout settles. */
export function applyActiveScrollTop(
  dom: HistoryPanelDom,
  scrollTop: number,
): void {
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

/** Reports whether the currently focused element sits inside the panel's visible viewport. */
export function isActiveFocusVisible(dom: HistoryPanelDom): boolean {
  const active =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null
  if (!active) return false
  return isVisibleInViewport(active, viewportContainerOf(dom), "any")
}

function findVisibleRowNode(
  dom: HistoryPanelDom,
  rows: readonly RoadmapSnapshotMetadata[],
  container: HTMLElement | null,
  mode: "full" | "any",
): HTMLElement | null {
  for (const row of rows) {
    const node = dom.rowFocus.get(row.id)
    if (node && isVisibleInViewport(node, container, mode)) {
      return node
    }
  }
  return null
}

/**
 * Selects the best visible keyboard focus target inside the current scroll viewport:
 * the **Viewing** row when visible, then the first fully visible row, then the first
 * partially visible row, then the visible **All versions** filter button, falling back
 * to the dialog content container.
 */
export function pickVisibleFocusTarget(
  dom: HistoryPanelDom,
  rows: readonly RoadmapSnapshotMetadata[],
): HTMLElement | null {
  const container = viewportContainerOf(dom)
  if (dom.viewingRow && isVisibleInViewport(dom.viewingRow, container, "any")) {
    return dom.viewingRow
  }
  const fullRow = findVisibleRowNode(dom, rows, container, "full")
  if (fullRow) return fullRow
  const partialRow = findVisibleRowNode(dom, rows, container, "any")
  if (partialRow) return partialRow
  if (dom.allFilter && isVisibleInViewport(dom.allFilter, container, "any")) {
    return dom.allFilter
  }
  return dom.content
}
