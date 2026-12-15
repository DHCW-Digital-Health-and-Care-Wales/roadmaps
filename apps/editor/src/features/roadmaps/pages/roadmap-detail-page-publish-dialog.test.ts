import { fireEvent, screen, waitFor, within } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { tick } from "svelte"
import { describe, expect, it, vi } from "vitest"

import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { connected } from "@/test/connected-state"
import { renderWithProviders } from "@/test/render-with-providers"

import RoadmapDetailPage from "./roadmap-detail-page.svelte"

import { holdCall } from "../testing/held-call"
import { holdRefresh } from "../testing/held-refresh"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import {
  confirmItemEdit,
  editItemText,
  openEditItemDialog,
} from "../testing/item-dialog"
import {
  confirmRoadmapEdit,
  openEditRoadmapDialog,
} from "../testing/roadmap-dialog"
import { main, openMore } from "../testing/roadmap-page"

// A dialog that publishes shows what it asked until it has gone (DEF-010).

const roadmaps = [
  createTestRoadmap("producta", "Product A roadmap"),
  createTestRoadmap("productb", "Product B roadmap"),
  createTestRoadmap("productc", "Product C roadmap", { published: false }),
]
const items = {
  producta: [createTestRoadmapItem("First item", { id: "item-1" })],
  productb: [createTestRoadmapItem("B item", { id: "item-3" })],
  productc: [createTestRoadmapItem("Draft item", { id: "item-2" })],
}

type User = ReturnType<typeof userEvent.setup>

function detailLocation(roadmapId: string) {
  return {
    url: `/roadmaps/${roadmapId}`,
    routeId: "/roadmaps/[roadmapId]",
    params: { roadmapId },
  }
}

async function renderPage(roadmapId: string) {
  const user = userEvent.setup()
  const repository = createInMemoryRoadmapRepository(roadmaps, items)
  const rendered = renderWithProviders(RoadmapDetailPage, {
    ...detailLocation(roadmapId),
    authState: connected,
    repository,
  })
  await main().findByRole("heading", { level: 3 })
  return { user, repository, visit: rendered.visit }
}

/**
 * What the open dialog holds each time the page changes: its text, and whether it
 * offers "Mark as updated today". Stops, and gives them, with `stop`.
 */
function watchDialog() {
  const seen: { text: string; offersMarkUpdated: boolean }[] = []
  const observer = new MutationObserver(() => {
    const dialog = screen.queryByRole("alertdialog")
    if (!dialog) return
    seen.push({
      text: dialog.textContent,
      offersMarkUpdated:
        within(dialog).queryByRole("checkbox", {
          name: "Mark as updated today",
        }) !== null,
    })
  })
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
  })
  return () => {
    observer.disconnect()
    return seen
  }
}

async function confirmIn(user: User, name: string) {
  await user.click(
    within(screen.getByRole("alertdialog")).getByRole("button", { name }),
  )
}

describe("A dialog that publishes closes showing what it asked (DEF-010 S1)", () => {
  it("keeps the publish dialog's list while it closes", async () => {
    const { user } = await renderPage("producta")
    const item = await openEditItemDialog(user, "First item")
    await user.type(item.getByRole("textbox", { name: "Phase" }), "Beta")
    await confirmItemEdit(user)
    await user.click(main().getByRole("button", { name: "Publish changes" }))
    const stop = watchDialog()

    await confirmIn(user, "Publish changes")
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull()
    })

    const seen = stop()
    expect(seen.length).toBeGreaterThan(0)
    for (const { text } of seen) {
      expect(text).toContain("What changes")
      expect(text).toContain("First item")
    }
  })

  it("does not offer 'Mark as updated today' as it closes after a pending date", async () => {
    const { user } = await renderPage("producta")
    const form = await openEditRoadmapDialog(user)
    await fireEvent.input(form.getByLabelText("Roadmap last updated"), {
      target: { value: "2026-11-10" },
    })
    await confirmRoadmapEdit(user)
    await user.click(main().getByRole("button", { name: "Publish changes" }))
    const stop = watchDialog()

    await confirmIn(user, "Publish changes")
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull()
    })

    const seen = stop()
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.filter(({ offersMarkUpdated }) => offersMarkUpdated)).toEqual(
      [],
    )
  })

  it("does not offer 'Mark as updated today' as 'Publish roadmap' closes after a pending date", async () => {
    const { user } = await renderPage("productc")
    const form = await openEditRoadmapDialog(user)
    await fireEvent.input(form.getByLabelText("Roadmap last updated"), {
      target: { value: "2026-11-10" },
    })
    await confirmRoadmapEdit(user)
    await user.click(main().getByRole("button", { name: "Publish roadmap" }))
    const stop = watchDialog()

    await confirmIn(user, "Save and publish")
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull()
    })

    const seen = stop()
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.filter(({ offersMarkUpdated }) => offersMarkUpdated)).toEqual(
      [],
    )
  })
})

describe("The publish dialog never asks to publish nothing (DEF-010 S2, D1)", () => {
  it("closes when a read finds every pending change already written", async () => {
    const { user, repository } = await renderPage("producta")
    await editItemText(user, "First item", "Phase", "Beta")
    repository.coLead((_list, itemsOf) => {
      const [item] = itemsOf("producta")
      if (!item) throw new Error("No item")
      item.phase = { en: "Beta", cy: "" }
    })
    const land = await holdRefresh(user, repository)
    await user.click(main().getByRole("button", { name: "Publish changes" }))
    expect(screen.getByRole("alertdialog")).toBeInTheDocument()

    await land()

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull()
    })
    expect(main().queryByText(/unpublished change/)).toBeNull()
  })
})

describe("A confirmed dialog belongs to its roadmap (DEF-010 review)", () => {
  it("is gone on another roadmap's page, which it cannot publish", async () => {
    const { user, repository, visit } = await renderPage("producta")
    await editItemText(user, "First item", "Phase", "Beta")
    await visit(RoadmapDetailPage, detailLocation("productb"))
    await main().findByRole("heading", { level: 3, name: "B item" })
    await editItemText(user, "B item", "Phase", "Alpha")
    await visit(RoadmapDetailPage, detailLocation("producta"))
    await main().findByRole("heading", { level: 3, name: "First item" })
    const { held, release, released } = holdCall(
      repository.publishRoadmapChanges.bind(repository),
    )
    const write = vi
      .spyOn(repository, "publishRoadmapChanges")
      .mockImplementation(held)
    await user.click(main().getByRole("button", { name: "Publish changes" }))
    await confirmIn(user, "Publish changes")

    await visit(RoadmapDetailPage, detailLocation("productb"))
    await screen.findByRole("heading", {
      level: 3,
      name: "B item",
      hidden: true,
    })

    expect(screen.queryByRole("alertdialog")).toBeNull()
    expect(write).toHaveBeenCalledTimes(1)
    release()
    await released
    await tick()
  })
})

describe("A publish roadmap's dialog and outcome belong to its roadmap (DEF-014)", () => {
  const unpublished = [
    createTestRoadmap("producta", "Product A roadmap", { published: false }),
    createTestRoadmap("productb", "Product B roadmap", { published: false }),
  ]

  async function renderUnpublished() {
    const user = userEvent.setup()
    const repository = createInMemoryRoadmapRepository(unpublished, items)
    const rendered = renderWithProviders(RoadmapDetailPage, {
      ...detailLocation("producta"),
      authState: connected,
      repository,
    })
    await main().findByRole("heading", { level: 3 })
    const { visit } = rendered
    const { held, release, released } = holdCall(
      repository.setRoadmapPublished.bind(repository),
    )
    vi.spyOn(repository, "setRoadmapPublished").mockImplementation(held)
    return { user, repository, visit, release, released }
  }

  it("shows another roadmap's page neither A's dialog nor A's outcome", async () => {
    const { user, visit, release, released } = await renderUnpublished()
    await user.click(main().getByRole("button", { name: "Publish roadmap" }))
    await confirmIn(user, "Publish roadmap")

    await visit(RoadmapDetailPage, detailLocation("productb"))
    await screen.findByRole("heading", {
      level: 3,
      name: "B item",
      hidden: true,
    })
    expect(screen.queryByRole("alertdialog")).toBeNull()
    release()
    await released
    await tick()

    await waitFor(() => {
      expect(main().queryByText(/is published/)).toBeNull()
    })
    expect(main().getByText("Not published")).toBeVisible()
    expect(
      main().getByRole("button", { name: "Publish roadmap" }),
    ).toHaveAttribute("aria-disabled", "false")
  })

  it("keeps Publish roadmap unavailable on A until its write ends (S2)", async () => {
    const { user, visit, release, released } = await renderUnpublished()
    await user.click(main().getByRole("button", { name: "Publish roadmap" }))
    await confirmIn(user, "Publish roadmap")

    await visit(RoadmapDetailPage, detailLocation("productb"))
    await screen.findByRole("heading", {
      level: 3,
      name: "B item",
      hidden: true,
    })
    await visit(RoadmapDetailPage, detailLocation("producta"))
    await screen.findByRole("heading", {
      level: 3,
      name: "First item",
      hidden: true,
    })

    const action = main().getByRole("button", { name: "Publish roadmap" })
    expect(action).toHaveAttribute("aria-disabled", "true")
    release()
    await released
    await tick()
    const menu = await openMore(user)
    expect(
      within(menu).getByRole("menuitem", { name: "Unpublish roadmap" }),
    ).not.toHaveAttribute("aria-disabled", "true")
    expect(main().queryByText(/is published/)).toBeNull()
  })
})
