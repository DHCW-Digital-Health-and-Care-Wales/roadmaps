import { act } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { RoadmapSnapshotMetadata } from "@/domain/roadmap/roadmap-snapshot"
import { renderHookWithProviders } from "@/test/render-with-providers"

import {
  type HistoryPanelPositionOptions,
  useHistoryPanelPosition,
} from "./use-history-panel-position"

const V1 = "019b0000-0000-7000-8000-000000001001"
const V2 = "019b0000-0000-7000-8000-000000001002"
const V3 = "019b0000-0000-7000-8000-000000001003"

const mountedNodes: HTMLElement[] = []

afterEach(() => {
  for (const node of mountedNodes.splice(0)) {
    node.remove()
  }
  vi.restoreAllMocks()
})

function track<T extends HTMLElement>(node: T): T {
  document.body.appendChild(node)
  mountedNodes.push(node)
  return node
}

function makeRow(id: string, revision: number): RoadmapSnapshotMetadata {
  return {
    id,
    revision,
    kind: "save",
    createdAt: "2026-12-10T09:00:00Z",
    author: { kind: "person", displayName: "Carys Evans" },
    note: null,
    isPublished: false,
    isLatestDraft: false,
    lastPublishedAt: null,
  }
}

function rect(top: number, height: number): DOMRect {
  return {
    top,
    bottom: top + height,
    left: 0,
    right: 320,
    width: 320,
    height,
    x: 0,
    y: top,
    toJSON: () => ({}),
  }
}

function makeScrollBox(
  scrollHeight: number,
  clientHeight: number,
  overflowY: "auto" | "visible" | "clip",
  boxTop = 0,
): HTMLDivElement {
  const div = track(document.createElement("div"))
  div.style.overflowY = overflowY
  Object.defineProperty(div, "scrollHeight", {
    configurable: true,
    value: scrollHeight,
  })
  Object.defineProperty(div, "clientHeight", {
    configurable: true,
    value: clientHeight,
  })
  vi.spyOn(div, "getBoundingClientRect").mockImplementation(() =>
    rect(boxTop, clientHeight),
  )
  return div
}

function makePositionedElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  container: HTMLElement,
  offsetTop: number,
  height = 40,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  container.appendChild(el)
  const element: HTMLElement = el
  vi.spyOn(element, "getBoundingClientRect").mockImplementation(() =>
    rect(
      container.getBoundingClientRect().top + offsetTop - container.scrollTop,
      height,
    ),
  )
  return el
}

const DEFAULT_OPTIONS: HistoryPanelPositionOptions = {
  tenantSlug: "dhcw",
  roadmapId: "app",
  filter: "all",
  hasLoadedData: true,
  rows: [],
  isViewingLoaded: false,
  isFetchingNextPage: false,
  isFetchNextPageError: false,
}

function renderPositionHook(
  overrides: Partial<HistoryPanelPositionOptions> = {},
) {
  let current: HistoryPanelPositionOptions = {
    ...DEFAULT_OPTIONS,
    ...overrides,
  }
  const rendered = renderHookWithProviders(
    () => useHistoryPanelPosition(current),
    { scope: () => "dhcw" },
  )
  return {
    ...rendered,
    update(next: Partial<HistoryPanelPositionOptions>) {
      current = { ...current, ...next }
      rendered.rerender()
    },
  }
}

describe("useHistoryPanelPosition (STY-188 S6–S8, D13–D15)", () => {
  it("saves and restores DialogContent scrollTop on phones/short windows where DialogContent owns scrolling", () => {
    const row = makeRow(V1, 1)
    const content = makeScrollBox(1200, 400, "auto")
    const body = makeScrollBox(1000, 1000, "visible")

    const first = renderPositionHook({ rows: [row] })
    act(() => {
      first.result.current.attachContent(content)
      first.result.current.attachBody(body)
    })

    content.scrollTop = 240
    body.scrollTop = 0
    act(() => {
      first.result.current.saveScrollPosition()
    })
    expect(
      first.heldState.draftSession.readHistoryScrollTop("dhcw", "app", "all"),
    ).toBe(240)

    const reopenedContent = makeScrollBox(1200, 400, "auto")
    const reopenedBody = makeScrollBox(1000, 1000, "visible")
    const second = renderPositionHook({ rows: [row] })
    second.heldState.draftSession.writeHistoryScrollTop(
      "dhcw",
      "app",
      "all",
      240,
    )
    act(() => {
      second.result.current.attachContent(reopenedContent)
      second.result.current.attachBody(reopenedBody)
    })

    expect(reopenedContent.scrollTop).toBe(240)
    expect(reopenedBody.scrollTop).toBe(0)
  })

  it("restores All snapshots scrollTop after switching to Published versions (including empty) and back in one open panel", () => {
    const rowA = makeRow(V2, 2)
    const rowB = makeRow(V1, 1)
    const content = makeScrollBox(800, 800, "clip")
    const body = makeScrollBox(1400, 500, "auto")

    const hook = renderPositionHook({ rows: [rowA, rowB] })
    act(() => {
      hook.result.current.attachContent(content)
      hook.result.current.attachBody(body)
    })

    body.scrollTop = 500
    act(() => {
      hook.result.current.prepareFilterSwitch()
    })
    act(() => {
      hook.update({ filter: "published", hasLoadedData: false, rows: [] })
    })
    act(() => {
      hook.update({ filter: "published", hasLoadedData: true, rows: [] })
    })
    // Switch back to All snapshots after visiting an empty Published view: restores 500px!
    act(() => {
      hook.result.current.prepareFilterSwitch()
    })
    act(() => {
      hook.update({ filter: "all", hasLoadedData: true, rows: [rowA, rowB] })
    })
    expect(body.scrollTop).toBe(500)
  })

  it("focuses the first visible row instead of an off-screen Viewing row or filter button when reopening at a saved scroll offset", () => {
    const r3 = makeRow(V3, 3)
    const r2 = makeRow(V2, 2)
    const r1 = makeRow(V1, 1)
    const content = makeScrollBox(1200, 400, "auto")
    const body = makeScrollBox(1000, 1000, "visible")
    const allFilter = makePositionedElement("button", content, 40, 32)
    const viewingRow = makePositionedElement("strong", content, 100, 40)
    viewingRow.tabIndex = -1
    const visibleRow = makePositionedElement("a", content, 300, 40)
    visibleRow.href = "#v2"
    const lowerRow = makePositionedElement("a", content, 420, 40)
    lowerRow.href = "#v1"

    const hook = renderPositionHook({
      rows: [r3, r2, r1],
      isViewingLoaded: true,
    })
    hook.heldState.draftSession.writeHistoryScrollTop("dhcw", "app", "all", 260)
    act(() => {
      hook.result.current.attachContent(content)
      hook.result.current.attachBody(body)
      hook.result.current.attachAllFilter(allFilter)
      hook.result.current.attachRow(V3, true, viewingRow)
      hook.result.current.attachRow(V2, false, visibleRow)
      hook.result.current.attachRow(V1, false, lowerRow)
    })

    let focusResult: HTMLElement | boolean = true
    act(() => {
      focusResult = hook.result.current.initialFocus()
    })

    // Scroll offset stays at 260, off-screen Viewing row & filter button are skipped,
    // and the first visible row in the viewport receives focus.
    expect(focusResult).toBe(false)
    expect(content.scrollTop).toBe(260)
    expect(visibleRow).toHaveFocus()
  })

  it("preserves a saved scroll offset of 0 and focuses a visible top row when the Viewing row sits below the viewport", () => {
    const r3 = makeRow(V3, 3)
    const r2 = makeRow(V2, 2)
    const r1 = makeRow(V1, 1)
    const body = makeScrollBox(1200, 300, "auto")
    const topRow = makePositionedElement("a", body, 20, 40)
    topRow.href = "#v3"
    const secondRow = makePositionedElement("a", body, 80, 40)
    secondRow.href = "#v2"
    const offscreenViewingRow = makePositionedElement("strong", body, 600, 40)
    offscreenViewingRow.tabIndex = -1

    const hook = renderPositionHook({
      rows: [r3, r2, r1],
      isViewingLoaded: true,
    })
    hook.heldState.draftSession.writeHistoryScrollTop("dhcw", "app", "all", 0)
    act(() => {
      hook.result.current.attachBody(body)
      hook.result.current.attachRow(V3, false, topRow)
      hook.result.current.attachRow(V2, false, secondRow)
      hook.result.current.attachRow(V1, true, offscreenViewingRow)
    })

    let focusResult: HTMLElement | boolean = true
    act(() => {
      focusResult = hook.result.current.initialFocus()
    })

    expect(focusResult).toBe(false)
    expect(body.scrollTop).toBe(0)
    expect(topRow).toHaveFocus()
  })

  it("moves focus to an uncached viewing row on arrival only when visible and the user has not interacted", () => {
    const body = makeScrollBox(400, 400, "auto")
    const rowNode = makePositionedElement("strong", body, 20, 40)
    rowNode.tabIndex = -1

    const untouched = renderPositionHook({ hasLoadedData: false })
    act(() => {
      untouched.result.current.attachBody(body)
    })
    act(() => {
      untouched.result.current.attachRow(V1, true, rowNode)
      untouched.update({
        hasLoadedData: true,
        rows: [makeRow(V1, 1)],
        isViewingLoaded: true,
      })
    })
    expect(rowNode).toHaveFocus()

    const otherButton = track(document.createElement("button"))
    otherButton.focus()

    const interacted = renderPositionHook({ hasLoadedData: false })
    act(() => {
      interacted.result.current.attachBody(body)
      interacted.result.current.markUserInteracted()
    })
    act(() => {
      interacted.result.current.attachRow(V1, true, rowNode)
      interacted.update({
        hasLoadedData: true,
        rows: [makeRow(V1, 1)],
        isViewingLoaded: true,
      })
    })
    expect(otherButton).toHaveFocus()
  })

  it("focuses the first newly appended row and announces the count after Load older snapshots (D15)", () => {
    const r3 = makeRow(V3, 3)
    const r2 = makeRow(V2, 2)
    const r1 = makeRow(V1, 1)
    const link2 = track(document.createElement("a"))
    link2.href = "#v2"

    const hook = renderPositionHook({ rows: [r3] })
    act(() => {
      hook.result.current.prepareLoadOlder()
      hook.update({ isFetchingNextPage: true })
    })
    act(() => {
      hook.result.current.attachRow(V2, false, link2)
      hook.update({
        rows: [r3, r2, r1],
        isFetchingNextPage: false,
        isFetchNextPageError: false,
      })
    })

    expect(link2).toHaveFocus()
    expect(hook.result.current.announcement).toBe("Loaded 2 older snapshots.")
  })

  it("scrolls an unvisited viewing row into view and restores focus cleanly after Show all snapshots", () => {
    const body = makeScrollBox(400, 400, "auto")
    const viewingNode = makePositionedElement("strong", body, 20, 40)
    viewingNode.tabIndex = -1
    const scrollIntoView = vi.spyOn(viewingNode, "scrollIntoView")

    const hook = renderPositionHook({
      filter: "published",
      rows: [makeRow(V1, 1)],
    })
    act(() => {
      hook.result.current.attachBody(body)
    })

    act(() => {
      hook.result.current.prepareShowAll()
      hook.result.current.prepareFilterSwitch()
      hook.result.current.attachRow(V2, true, viewingNode)
      hook.update({
        filter: "all",
        rows: [makeRow(V2, 2), makeRow(V1, 1)],
        isViewingLoaded: true,
      })
    })

    expect(viewingNode).toHaveFocus()
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" })
  })
})
