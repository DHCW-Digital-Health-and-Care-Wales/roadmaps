import { act } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import type { RoadmapSnapshotMetadata } from "@/domain/roadmap/roadmap-snapshot"
import { renderHookWithProviders } from "@/test/render-with-providers"

import {
  type HistoryPanelFocusOptions,
  useHistoryPanelFocus,
} from "./use-history-panel-focus"

const V1 = "019b0000-0000-7000-8000-000000001001"
const V2 = "019b0000-0000-7000-8000-000000001002"
const V3 = "019b0000-0000-7000-8000-000000001003"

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

function makeScrollBox(
  scrollHeight: number,
  clientHeight: number,
  overflowY: "auto" | "visible" | "clip",
): HTMLDivElement {
  const div = document.createElement("div")
  div.style.overflowY = overflowY
  Object.defineProperty(div, "scrollHeight", {
    configurable: true,
    value: scrollHeight,
  })
  Object.defineProperty(div, "clientHeight", {
    configurable: true,
    value: clientHeight,
  })
  document.body.appendChild(div)
  return div
}

function renderFocusHook(initial: HistoryPanelFocusOptions) {
  let current = initial
  const rendered = renderHookWithProviders(
    () => useHistoryPanelFocus(current),
    { scope: () => "dhcw" },
  )
  return {
    ...rendered,
    update(next: Partial<HistoryPanelFocusOptions>) {
      current = { ...current, ...next }
      rendered.rerender()
    },
  }
}

describe("useHistoryPanelFocus (STY-188 S6–S8, D13–D15)", () => {
  it("saves and restores DialogContent scrollTop on phones/short windows where DialogContent owns scrolling", () => {
    const row = makeRow(V1, 1)
    const content = makeScrollBox(1200, 400, "auto")
    const body = makeScrollBox(1000, 1000, "visible")

    const first = renderFocusHook({
      tenantSlug: "dhcw",
      roadmapId: "app",
      filter: "all",
      hasLoadedData: true,
      rows: [row],
      isViewingLoaded: false,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
    })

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

    // Reopening on phone restores DialogContent.scrollTop while leaving non-scrolling body at 0.
    const reopenedContent = makeScrollBox(1200, 400, "auto")
    const reopenedBody = makeScrollBox(1000, 1000, "visible")
    const second = renderFocusHook({
      tenantSlug: "dhcw",
      roadmapId: "app",
      filter: "all",
      hasLoadedData: true,
      rows: [row],
      isViewingLoaded: false,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
    })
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
    content.remove()
    body.remove()
    reopenedContent.remove()
    reopenedBody.remove()
  })

  it("restores All snapshots scrollTop after switching to Published versions and back in one open panel", () => {
    const rowA = makeRow(V2, 2)
    const rowB = makeRow(V1, 1)
    const content = makeScrollBox(800, 800, "clip")
    const body = makeScrollBox(1400, 500, "auto")

    const hook = renderFocusHook({
      tenantSlug: "dhcw",
      roadmapId: "app",
      filter: "all",
      hasLoadedData: true,
      rows: [rowA, rowB],
      isViewingLoaded: false,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
    })

    act(() => {
      hook.result.current.attachContent(content)
      hook.result.current.attachBody(body)
    })

    // Scroll All snapshots to 500px, then switch to Published versions (loading -> loaded).
    body.scrollTop = 500
    act(() => {
      hook.result.current.prepareFilterSwitch()
    })
    act(() => {
      hook.update({ filter: "published", hasLoadedData: false, rows: [] })
    })
    act(() => {
      hook.update({ filter: "published", hasLoadedData: true, rows: [rowB] })
    })
    // Unvisited Published versions resets to top rather than inheriting All's 500px.
    expect(body.scrollTop).toBe(0)

    // Switch back to All snapshots: restores 500px!
    act(() => {
      hook.result.current.prepareFilterSwitch()
    })
    act(() => {
      hook.update({
        filter: "all",
        hasLoadedData: true,
        rows: [rowA, rowB],
      })
    })
    expect(body.scrollTop).toBe(500)

    content.remove()
    body.remove()
  })

  it("moves focus to an uncached viewing row on arrival only when the user has not yet interacted", () => {
    const body = makeScrollBox(400, 400, "auto")
    const rowNode = document.createElement("strong")
    rowNode.tabIndex = -1
    document.body.appendChild(rowNode)

    const untouched = renderFocusHook({
      tenantSlug: "dhcw",
      roadmapId: "app",
      filter: "all",
      hasLoadedData: false,
      rows: [],
      isViewingLoaded: false,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
    })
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

    // When the user interacted while loading, arrival must NOT hijack focus.
    const otherButton = document.createElement("button")
    document.body.appendChild(otherButton)
    otherButton.focus()

    const interacted = renderFocusHook({
      tenantSlug: "dhcw",
      roadmapId: "app",
      filter: "all",
      hasLoadedData: false,
      rows: [],
      isViewingLoaded: false,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
    })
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

    body.remove()
    rowNode.remove()
    otherButton.remove()
  })

  it("focuses the first newly appended row and announces the count after Load older snapshots (D15)", () => {
    const r3 = makeRow(V3, 3)
    const r2 = makeRow(V2, 2)
    const r1 = makeRow(V1, 1)
    const link2 = document.createElement("a")
    link2.href = "#v2"
    document.body.appendChild(link2)

    const hook = renderFocusHook({
      tenantSlug: "dhcw",
      roadmapId: "app",
      filter: "all",
      hasLoadedData: true,
      rows: [r3],
      isViewingLoaded: false,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
    })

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
    link2.remove()
  })

  it("scrolls an unvisited viewing row into view and restores focus cleanly after Show all snapshots", () => {
    const body = makeScrollBox(400, 400, "auto")
    const viewingNode = document.createElement("strong")
    viewingNode.tabIndex = -1
    const scrollIntoView = vi.spyOn(viewingNode, "scrollIntoView")
    document.body.appendChild(viewingNode)

    const hook = renderFocusHook({
      tenantSlug: "dhcw",
      roadmapId: "app",
      filter: "published",
      hasLoadedData: true,
      rows: [makeRow(V1, 1)],
      isViewingLoaded: false,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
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

    body.remove()
    viewingNode.remove()
  })
})
