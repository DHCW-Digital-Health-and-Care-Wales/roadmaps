import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { AppError } from "@/lib/errors"
import { renderWithProviders } from "@/test/render-with-providers"

import { editRoadmap } from "../editing/pending-changes"
import {
  createControlledScratchRepository,
  loaded,
  written,
} from "../editing/testing/controlled-scratch-repository"
import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"

const VERSION_1 = "0190f1c2-0000-7000-8000-0000000000b1"
const VERSION_2 = "0190f1c2-0000-7000-8000-0000000000b2"
const T1 = Date.parse("2026-12-18T10:15:00.000Z")
const ITEM_ID = "0190f1c2-0000-7000-8000-0000000000a1"

const SESSION = createTestApiSession()
const ROADMAP = createTestRoadmap("producta", "NHS Wales App", {
  itemsLocation: "0190f1c2-0000-7000-8000-000000000010",
  canEdit: true,
  canPublish: true,
  published: true,
})
const ITEM = createTestRoadmapItem("Book GP appointments", {
  id: ITEM_ID,
  placement: "now",
})

function main() {
  return within(screen.getByRole("main"))
}

async function openApiRoadmap({
  canEdit = true,
  language = "en",
  resolveInitialRead = true,
}: {
  canEdit?: boolean
  language?: "en" | "cy"
  resolveInitialRead?: boolean
} = {}) {
  const scratchDouble = createControlledScratchRepository()
  const roadmap = { ...ROADMAP, canEdit, canPublish: canEdit }
  const repository = createInMemoryRoadmapRepository([roadmap], {
    [roadmap.id]: [ITEM],
  })
  const rendered = await renderWithProviders({
    path: "/dhcw/roadmaps/producta",
    authMode: "api",
    authState: apiConnected(SESSION),
    repository,
    scratchRepositoryFor: (tenant) =>
      tenant === "dhcw" ? scratchDouble.repository : null,
    language,
  })
  await main().findByRole("heading", { level: 1, name: "NHS Wales App" })
  await main().findByRole("heading", { level: 3, name: "Book GP appointments" })
  if (canEdit && resolveInitialRead) {
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(1)
    })
    act(() => {
      scratchDouble.reads[0]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(
        main().getByRole("button", {
          name: language === "cy" ? "Ychwanegu eitem" : "Add an item",
        }),
      ).not.toHaveAttribute("aria-disabled", "true")
    })
  }
  return { ...rendered, scratchDouble, repository, roadmap }
}

describe("RoadmapDetailPage live private edits, recovery and discard (STY-186)", () => {
  it("hydrates existing server scratch quietly with 1A1 status and shows dismissible orphan notice (S1, D4, D8)", async () => {
    const user = userEvent.setup()
    const { scratchDouble } = await openApiRoadmap({
      resolveInitialRead: false,
    })

    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(1)
    })
    // Editing is held during initial GET .../scratch so a fresh tab cannot overwrite server state.
    expect(main().getByRole("button", { name: "Add an item" })).toHaveAttribute(
      "aria-disabled",
      "true",
    )
    expect(
      main().getByRole("button", { name: "Edit Book GP appointments" }),
    ).toHaveAttribute("aria-disabled", "true")

    act(() => {
      scratchDouble.reads[0]?.control.resolve(
        loaded({
          version: VERSION_1,
          updatedAt: T1,
          changes: editRoadmap(NO_CHANGES, ROADMAP, { title: "NHS App" }),
          reconciliation: { droppedOrphanCount: 2, changed: false },
        }),
      )
    })

    await main().findByRole("heading", { level: 1, name: "NHS App" })
    expect(main().getByText("1 private edit")).toBeInTheDocument()
    expect(
      main().getByText(/Saved privately · \d{2}:\d{2}/),
    ).toBeInTheDocument()
    // API-mode primary foot bar action is Save to shared draft (STY-187 S1), never "scratch".
    expect(
      main().getByRole("button", { name: "Save to shared draft" }),
    ).toHaveTextContent("Save to shared draft")
    expect(document.body.textContent).not.toMatch(/\bscratch\b/i)

    // Calm dismissible orphan notice (generic count, no deleted item title, D8).
    const orphanNotice = main().getByRole("note")
    expect(orphanNotice).toHaveTextContent("2 private edits were dropped")
    await user.click(
      within(orphanNotice).getByRole("button", { name: "Dismiss message" }),
    )
    expect(main().queryByRole("note")).not.toBeInTheDocument()
  })

  it("never calls GET .../scratch for a read-only (!canEdit) roadmap (S1, D14)", async () => {
    const { scratchDouble } = await openApiRoadmap({
      canEdit: false,
      resolveInitialRead: false,
    })

    await act(async () => {
      await Promise.resolve()
    })
    expect(scratchDouble.reads).toHaveLength(0)
    expect(scratchDouble.writes).toHaveLength(0)
    expect(scratchDouble.discards).toHaveLength(0)
  })

  it("holds editing on retryable initial GET failure and recovers on Retry (D4, D12)", async () => {
    const user = userEvent.setup()
    const { scratchDouble } = await openApiRoadmap({
      resolveInitialRead: false,
    })

    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(1)
    })
    act(() => {
      scratchDouble.reads[0]?.control.reject(new AppError("network"))
    })

    const alert = await main().findByRole("alert")
    expect(alert).toHaveTextContent("Couldn't load your private edits")
    expect(main().getByRole("button", { name: "Add an item" })).toHaveAttribute(
      "aria-disabled",
      "true",
    )

    await user.click(within(alert).getByRole("button", { name: "Retry" }))
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(2)
    })
    act(() => {
      scratchDouble.reads[1]?.control.resolve({ status: "absent" })
    })

    await waitFor(() => {
      expect(main().queryByRole("alert")).not.toBeInTheDocument()
      expect(
        main().getByRole("button", { name: "Add an item" }),
      ).not.toHaveAttribute("aria-disabled", "true")
    })
  })

  it("pauses on 1A2 sync failure, holds Publish, and recovers via explicit Retry (S2, D10)", async () => {
    const user = userEvent.setup()
    const { scratchDouble } = await openApiRoadmap()

    await user.click(
      main().getByRole("button", { name: "Edit Book GP appointments" }),
    )
    const dialog = await screen.findByRole("dialog")
    const titleField = within(dialog).getByLabelText("Title")
    await user.clear(titleField)
    await user.type(titleField, "Book GP visits")
    await user.click(within(dialog).getByRole("button", { name: "Done" }))

    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(1)
    })
    expect(main().getByText("Syncing…")).toBeInTheDocument()

    act(() => {
      scratchDouble.writes[0]?.control.reject(new AppError("network"))
    })

    const alert = await main().findByRole("alert")
    expect(alert).toHaveTextContent("Couldn't sync your private edits")
    expect(alert).toHaveTextContent("1 edit in this tab hasn't synced yet")
    // Save/Publish held while Discard remains available.
    expect(
      main().getByRole("button", { name: "Save to shared draft" }),
    ).toHaveAttribute("aria-disabled", "true")
    expect(
      main().getByRole("button", { name: "Discard private edits" }),
    ).not.toHaveAttribute("aria-disabled", "true")
    // Zero unattended retry loop (ADR-018).
    expect(scratchDouble.writes).toHaveLength(1)

    await user.click(within(alert).getByRole("button", { name: "Retry" }))
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(2)
    })
    act(() => {
      scratchDouble.writes[1]?.control.resolve(written(VERSION_1, T1))
    })

    await waitFor(() => {
      expect(main().queryByRole("alert")).not.toBeInTheDocument()
      expect(
        main().getByText(/Saved privately · \d{2}:\d{2}/),
      ).toBeInTheDocument()
    })
    expect(
      main().getByRole("button", { name: "Save to shared draft" }),
    ).not.toHaveAttribute("aria-disabled", "true")
  })

  it("shows a distinct non-retryable alert without Retry on 400/413/422 sync-invalid (D10)", async () => {
    const user = userEvent.setup()
    const { scratchDouble } = await openApiRoadmap()

    await user.click(
      main().getByRole("button", { name: "Edit Book GP appointments" }),
    )
    const dialog = await screen.findByRole("dialog")
    const titleField = within(dialog).getByLabelText("Title")
    await user.clear(titleField)
    await user.type(titleField, "Invalid payload edit")
    await user.click(within(dialog).getByRole("button", { name: "Done" }))

    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(1)
    })
    act(() => {
      scratchDouble.writes[0]?.control.resolve({ status: "invalid" })
    })

    const alert = await main().findByRole("alert")
    expect(alert).toHaveTextContent(
      "Your latest private edit couldn't be saved",
    )
    expect(
      within(alert).queryByRole("button", { name: "Retry" }),
    ).not.toBeInTheDocument()
    expect(
      main().getByRole("button", { name: "Save to shared draft" }),
    ).toHaveAttribute("aria-disabled", "true")
  })

  it("holds open ItemDialog Done on background 1A3 stale-tab 409, then recovers via Load latest (S3, D3, D12)", async () => {
    const user = userEvent.setup()
    const { scratchDouble } = await openApiRoadmap()

    // First edit syncs to V1.
    await user.click(
      main().getByRole("button", { name: "Edit Book GP appointments" }),
    )
    let dialog = await screen.findByRole("dialog")
    let titleField = within(dialog).getByLabelText("Title")
    await user.clear(titleField)
    await user.type(titleField, "First edit")
    await user.click(within(dialog).getByRole("button", { name: "Done" }))
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(1)
    })
    act(() => {
      scratchDouble.writes[0]?.control.resolve(written(VERSION_1, T1))
    })
    await main().findByText(/Saved privately · \d{2}:\d{2}/)

    // Second edit starts an in-flight PUT, and the user opens ItemDialog while it runs.
    await user.click(main().getByRole("button", { name: "Edit First edit" }))
    dialog = await screen.findByRole("dialog")
    titleField = within(dialog).getByLabelText("Title")
    await user.clear(titleField)
    await user.type(titleField, "Second edit")
    await user.click(within(dialog).getByRole("button", { name: "Done" }))
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(2)
    })

    // Reopen dialog before the 409 arrives.
    await user.click(main().getByRole("button", { name: "Edit Second edit" }))
    dialog = await screen.findByRole("dialog")

    act(() => {
      scratchDouble.writes[1]?.control.resolve({ status: "version-conflict" })
    })
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(2)
    })
    act(() => {
      scratchDouble.reads[1]?.control.resolve(
        loaded({
          version: VERSION_2,
          updatedAt: T1 + 60_000,
          changes: editRoadmap(NO_CHANGES, ROADMAP, { title: "Tab A Title" }),
        }),
      )
    })

    // Open dialog stays open with warning and Done held (aria-disabled), Cancel enabled (D12).
    await waitFor(() => {
      expect(within(dialog).getByRole("alert")).toHaveTextContent(
        "Your private edits changed in another tab",
      )
    })
    expect(
      within(dialog).getByRole("button", { name: "Done" }),
    ).toHaveAttribute("aria-disabled", "true")
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }))

    // Foot shows 1A3 inline warning with refresh-only Load latest and holds page controls + Discard.
    const alert = await main().findByRole("alert")
    expect(alert).toHaveTextContent(
      "You changed your private edits in another tab",
    )
    expect(alert).toHaveTextContent(
      "1 unsynced edit in this tab will be replaced",
    )
    expect(main().getByRole("button", { name: "Add an item" })).toHaveAttribute(
      "aria-disabled",
      "true",
    )
    expect(
      main().getByRole("button", { name: "Discard private edits" }),
    ).toHaveAttribute("aria-disabled", "true")
    expect(
      main().getByRole("button", { name: "Save to shared draft" }),
    ).toHaveAttribute("aria-disabled", "true")

    await user.click(within(alert).getByRole("button", { name: "Load latest" }))
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(3)
    })
    act(() => {
      scratchDouble.reads[2]?.control.resolve(
        loaded({
          version: VERSION_2,
          updatedAt: T1 + 60_000,
          changes: editRoadmap(NO_CHANGES, ROADMAP, { title: "Tab A Title" }),
        }),
      )
    })

    await main().findByRole("heading", { level: 1, name: "Tab A Title" })
    expect(main().queryByRole("alert")).not.toBeInTheDocument()
    expect(
      main().getByRole("button", { name: "Add an item" }),
    ).not.toHaveAttribute("aria-disabled", "true")
  })

  it("handles 1A5 confirmed Discard via versioned DELETE and clears the bar (S4, D6)", async () => {
    const user = userEvent.setup()
    const { scratchDouble } = await openApiRoadmap()

    await user.click(
      main().getByRole("button", { name: "Edit Book GP appointments" }),
    )
    const editDialog = await screen.findByRole("dialog")
    const titleField = within(editDialog).getByLabelText("Title")
    await user.clear(titleField)
    await user.type(titleField, "Temporary title")
    await user.click(within(editDialog).getByRole("button", { name: "Done" }))
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(1)
    })
    act(() => {
      scratchDouble.writes[0]?.control.resolve(written(VERSION_1, T1))
    })
    await main().findByText(/Saved privately · \d{2}:\d{2}/)

    await user.click(
      main().getByRole("button", { name: "Discard private edits" }),
    )
    const discardDialog = await screen.findByRole("alertdialog")
    expect(discardDialog).toHaveTextContent("Discard your private edits?")
    await user.click(
      within(discardDialog).getByRole("button", {
        name: "Discard private edits",
      }),
    )

    await waitFor(() => {
      expect(scratchDouble.discards).toHaveLength(1)
    })
    expect(scratchDouble.discards[0]?.guard).toEqual({
      mode: "versioned",
      expectedVersion: VERSION_1,
    })
    act(() => {
      scratchDouble.discards[0]?.control.resolve({ status: "discarded" })
    })

    await waitFor(() => {
      expect(main().queryByText(/private edit/)).not.toBeInTheDocument()
    })
    expect(
      main().getByRole("heading", { level: 3, name: "Book GP appointments" }),
    ).toBeInTheDocument()
  })

  it("handles 1A4 mid-edit 403 access loss truthfully, closes open edit dialog, and discards tab-only with zero DELETE (S5, D4)", async () => {
    const user = userEvent.setup()
    const { scratchDouble, repository } = await openApiRoadmap()

    await user.click(
      main().getByRole("button", { name: "Edit Book GP appointments" }),
    )
    const dialog = await screen.findByRole("dialog")
    const titleField = within(dialog).getByLabelText("Title")
    await user.clear(titleField)
    await user.type(titleField, "Lost access edit")
    await user.click(within(dialog).getByRole("button", { name: "Done" }))

    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(1)
    })
    // Reopen dialog before 403 arrives to verify close-on-!canEdit.
    await user.click(
      main().getByRole("button", { name: "Edit Lost access edit" }),
    )
    expect(await screen.findByRole("dialog")).toBeInTheDocument()

    // Access ended on server so roadmap list read-back returns canEdit: false.
    repository.coLead((roadmaps) => {
      const target = roadmaps.find((r) => r.id === ROADMAP.id)
      if (target) {
        target.canEdit = false
        target.canPublish = false
      }
    })
    act(() => {
      scratchDouble.writes[0]?.control.reject(new AppError("forbidden"))
    })

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    const alert = await main().findByRole("alert")
    expect(alert).toHaveTextContent("You can no longer edit this roadmap")
    expect(alert).toHaveTextContent(
      "Your saved private edits were deleted when your editing access ended",
    )
    expect(
      main().queryByRole("button", { name: "Save to shared draft" }),
    ).not.toBeInTheDocument()

    await user.click(
      main().getByRole("button", { name: "Discard private edits" }),
    )
    const discardDialog = await screen.findByRole("alertdialog")
    expect(discardDialog).toHaveTextContent("Discard edits from this tab?")
    await user.click(
      within(discardDialog).getByRole("button", { name: "Discard edits" }),
    )

    await waitFor(() => {
      expect(main().queryByText(/private edit/)).not.toBeInTheDocument()
    })
    expect(scratchDouble.discards).toHaveLength(0)
  })

  it("handles 1A6 409 scratch.unreadable with confirmed unconditional DELETE via DiscardDialog (D2, D11)", async () => {
    const user = userEvent.setup()
    const { scratchDouble } = await openApiRoadmap({
      resolveInitialRead: false,
    })

    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(1)
    })
    act(() => {
      scratchDouble.reads[0]?.control.resolve({ status: "unreadable" })
    })

    const alert = await main().findByRole("alert")
    expect(alert).toHaveTextContent("We couldn't read your saved private edits")
    expect(main().getByRole("button", { name: "Add an item" })).toHaveAttribute(
      "aria-disabled",
      "true",
    )

    await user.click(
      within(alert).getByRole("button", { name: "Discard private edits" }),
    )
    const discardDialog = await screen.findByRole("alertdialog")
    expect(discardDialog).toHaveTextContent("Discard unreadable private edits?")
    await user.click(
      within(discardDialog).getByRole("button", {
        name: "Discard private edits",
      }),
    )

    await waitFor(() => {
      expect(scratchDouble.discards).toHaveLength(1)
    })
    expect(scratchDouble.discards[0]?.guard).toEqual({ mode: "unconditional" })
    act(() => {
      scratchDouble.discards[0]?.control.resolve({ status: "discarded" })
    })

    await waitFor(() => {
      expect(main().queryByRole("alert")).not.toBeInTheDocument()
      expect(
        main().getByRole("button", { name: "Add an item" }),
      ).not.toHaveAttribute("aria-disabled", "true")
    })
  })

  it("renders complete Welsh copy in API mode without exposing scratch (S6)", async () => {
    const { scratchDouble } = await openApiRoadmap({
      language: "cy",
      resolveInitialRead: false,
    })

    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(1)
    })
    act(() => {
      scratchDouble.reads[0]?.control.resolve(
        loaded({
          version: VERSION_1,
          updatedAt: T1,
          changes: editRoadmap(NO_CHANGES, ROADMAP, { title: "Ap GIG" }),
        }),
      )
    })

    await main().findByRole("heading", { level: 1, name: "Ap GIG" })
    expect(main().getByText("1 golygiad preifat")).toBeInTheDocument()
    expect(
      main().getByText(/Wedi'u cadw'n breifat · \d{2}:\d{2}/),
    ).toBeInTheDocument()
    expect(
      main().getByRole("button", { name: "Gwaredu golygiadau preifat" }),
    ).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/\bscratch\b/i)
  })

  it("checks GET .../scratch on Manage -> Refresh and adopts a newer scratch when clean (D12)", async () => {
    const user = userEvent.setup()
    const { scratchDouble } = await openApiRoadmap()

    await user.click(main().getByRole("button", { name: "Manage" }))
    await user.click(await screen.findByRole("menuitem", { name: "Refresh" }))

    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(2)
    })
    act(() => {
      scratchDouble.reads[1]?.control.resolve(
        loaded({
          version: VERSION_1,
          updatedAt: T1,
          changes: editRoadmap(NO_CHANGES, ROADMAP, {
            title: "Refreshed Scratch Title",
          }),
        }),
      )
    })

    await main().findByRole("heading", {
      level: 1,
      name: "Refreshed Scratch Title",
    })
    expect(main().getByText("1 private edit")).toBeInTheDocument()
  })

  it("hydrates GET .../scratch when canEdit flips false -> true mid-session (D14)", async () => {
    const user = userEvent.setup()
    const { scratchDouble, repository } = await openApiRoadmap({
      canEdit: false,
      resolveInitialRead: false,
    })

    expect(scratchDouble.reads).toHaveLength(0)

    repository.coLead((roadmaps) => {
      const target = roadmaps.find((r) => r.id === ROADMAP.id)
      if (target) {
        target.canEdit = true
        target.canPublish = true
      }
    })
    // Read-only header shows Refresh directly rather than a Manage menu.
    await user.click(main().getByRole("button", { name: "Refresh" }))

    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(1)
    })
    act(() => {
      scratchDouble.reads[0]?.control.resolve(
        loaded({
          version: VERSION_1,
          updatedAt: T1,
          changes: editRoadmap(NO_CHANGES, ROADMAP, {
            title: "Granted Access Title",
          }),
        }),
      )
    })

    await main().findByRole("heading", {
      level: 1,
      name: "Granted Access Title",
    })
  })

  it("waits for fresh items on remount before hydrating so edits to newly saved items are never dropped as orphans (S1, D8)", async () => {
    const newItemId = "0190f1c2-0000-7000-8000-0000000000a9"
    const newItem = createTestRoadmapItem("Fresh item from Tab A", {
      id: newItemId,
      placement: "now",
    })
    const scratchDouble = createControlledScratchRepository()
    const repository = createInMemoryRoadmapRepository([ROADMAP], {
      [ROADMAP.id]: [ITEM],
    })

    // First visit hydrates and populates TanStack Query's items cache with only [ITEM].
    const rendered = await renderWithProviders({
      path: "/dhcw/roadmaps/producta",
      authMode: "api",
      authState: apiConnected(SESSION),
      repository,
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratchDouble.repository : null,
    })
    await main().findByRole("heading", {
      level: 3,
      name: "Book GP appointments",
    })
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(1)
    })
    act(() => {
      scratchDouble.reads[0]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(
        main().getByRole("button", { name: "Add an item" }),
      ).not.toHaveAttribute("aria-disabled", "true")
    })

    // Navigate away to the roadmap list, then Tab A saves `newItem` and syncs a private
    // edit to `newItem` while Tab B's cache still holds only `[ITEM]`.
    await act(async () => {
      await rendered.router.navigate({
        to: "/$tenantSlug",
        params: { tenantSlug: "dhcw" },
      })
    })
    repository.coLead((_roadmaps, itemsByRoadmap) => {
      itemsByRoadmap(ROADMAP.id).push(newItem)
    })

    // Hold the fresh GET /items read so we can prove hydration waits instead of
    // reconciling against stale cached `[ITEM]` and deleting the server scratch.
    let releaseItems!: () => void
    const heldItems = new Promise<void>((resolve) => {
      releaseItems = resolve
    })
    const originalListItems = repository.listRoadmapItems.bind(repository)
    repository.listRoadmapItems = async (id, options) => {
      await heldItems
      return originalListItems(id, options)
    }

    await act(async () => {
      await rendered.router.navigate({
        to: "/$tenantSlug/roadmaps/$roadmapId",
        params: { tenantSlug: "dhcw", roadmapId: "producta" },
      })
    })
    // Stale cached item renders immediately, editing is held, and zero scratch calls fire.
    await main().findByRole("heading", {
      level: 3,
      name: "Book GP appointments",
    })
    expect(main().getByRole("button", { name: "Add an item" })).toHaveAttribute(
      "aria-disabled",
      "true",
    )
    expect(scratchDouble.reads).toHaveLength(1)
    expect(scratchDouble.writes).toHaveLength(0)
    expect(scratchDouble.discards).toHaveLength(0)

    // Release the fresh items read; now remount checks GET .../scratch with `[ITEM, newItem]`.
    act(() => {
      releaseItems()
    })
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(2)
    })
    expect(scratchDouble.reads[1]?.items.map((each) => each.id)).toContain(
      newItemId,
    )
    act(() => {
      scratchDouble.reads[1]?.control.resolve(
        loaded({
          version: VERSION_1,
          updatedAt: T1,
          changes: {
            ...NO_CHANGES,
            items: [
              {
                item: newItem,
                position: 1,
                fields: {
                  title: {
                    base: "Fresh item from Tab A",
                    value: "Edited fresh item",
                  },
                },
              },
            ],
          },
        }),
      )
    })

    await main().findByRole("heading", { level: 3, name: "Edited fresh item" })
    expect(scratchDouble.writes).toHaveLength(0)
    expect(scratchDouble.discards).toHaveLength(0)
    expect(main().getByText("1 private edit")).toBeInTheDocument()
  })

  it("re-hydrates and unlocks editing after detach when canEdit stays true (Tenant Admin self-unassignment)", async () => {
    const { scratchDouble, heldState, queryClient } = await openApiRoadmap()

    // Simulate `useLeadWrite` detaching the controller on self-unassignment and
    // invalidating the roadmap list while a Tenant Admin retains `canEdit: true`.
    act(() => {
      heldState.scratchSync.detachRoadmap("dhcw", ROADMAP.id)
      void queryClient.invalidateQueries({
        queryKey: roadmapKeysFor("dhcw").list(),
      })
    })

    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(2)
    })
    act(() => {
      scratchDouble.reads[1]?.control.resolve({ status: "absent" })
    })

    await waitFor(() => {
      expect(
        main().getByRole("button", { name: "Add an item" }),
      ).not.toHaveAttribute("aria-disabled", "true")
    })
  })

  it("closes an unconfirmed Publish dialog when an in-flight PUT fails into 1A2 so Retry is uncovered", async () => {
    const user = userEvent.setup()
    const { scratchDouble } = await openApiRoadmap()

    await user.click(main().getByRole("button", { name: "Manage" }))
    await user.click(
      await screen.findByRole("menuitem", { name: "Edit product details" }),
    )
    const editDialog = await screen.findByRole("dialog", {
      name: "Edit product details",
    })
    const status = within(editDialog).getByRole("textbox", { name: "Status" })
    await user.clear(status)
    await user.type(status, "Beta")
    await user.click(within(editDialog).getByRole("button", { name: "Done" }))

    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(1)
    })

    // Open Save to shared draft while PUT is still syncing, then fail the PUT into 1A2.
    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    await screen.findByRole("dialog", { name: "Save to shared draft?" })

    act(() => {
      scratchDouble.writes[0]?.control.reject(new AppError("network"))
    })

    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Save to shared draft?" }),
      ).not.toBeInTheDocument()
    })
    const alert = await main().findByRole("alert")
    expect(within(alert).getByRole("button", { name: "Retry" })).toBeVisible()
  })

  it("issues bounded fresh reads and completes hydration when list and items resolve staggered on cached remount (S1, D14)", async () => {
    const scratchDouble = createControlledScratchRepository()
    const repository = createInMemoryRoadmapRepository([ROADMAP], {
      [ROADMAP.id]: [ITEM],
    })

    // First visit populates TanStack Query's cache for both list and items.
    const rendered = await renderWithProviders({
      path: "/dhcw/roadmaps/producta",
      authMode: "api",
      authState: apiConnected(SESSION),
      repository,
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratchDouble.repository : null,
    })
    await main().findByRole("heading", {
      level: 3,
      name: "Book GP appointments",
    })
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(1)
    })
    act(() => {
      scratchDouble.reads[0]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(
        main().getByRole("button", { name: "Add an item" }),
      ).not.toHaveAttribute("aria-disabled", "true")
    })

    // Navigate away, then instrument list and items to resolve in staggered order.
    await act(async () => {
      await rendered.router.navigate({
        to: "/$tenantSlug",
        params: { tenantSlug: "dhcw" },
      })
    })

    let listCalls = 0
    let itemsCalls = 0
    let releaseList!: () => void
    let releaseItems!: () => void
    const heldList = new Promise<void>((resolve) => {
      releaseList = resolve
    })
    const heldItems = new Promise<void>((resolve) => {
      releaseItems = resolve
    })
    const originalListRoadmaps = repository.listRoadmaps.bind(repository)
    const originalListItems = repository.listRoadmapItems.bind(repository)
    repository.listRoadmaps = async (options) => {
      listCalls += 1
      await heldList
      return originalListRoadmaps(options)
    }
    repository.listRoadmapItems = async (id, options) => {
      itemsCalls += 1
      await heldItems
      return originalListItems(id, options)
    }

    await act(async () => {
      await rendered.router.navigate({
        to: "/$tenantSlug/roadmaps/$roadmapId",
        params: { tenantSlug: "dhcw", roadmapId: "producta" },
      })
    })
    await waitFor(() => {
      expect(listCalls).toBe(1)
      expect(itemsCalls).toBe(1)
    })

    // Resolve list first while items is still pending; list must NOT be restarted.
    await act(async () => {
      releaseList()
      await Promise.resolve()
    })
    expect(listCalls).toBe(1)
    expect(itemsCalls).toBe(1)
    expect(scratchDouble.reads).toHaveLength(1)

    // Now resolve items; hydration runs once and unlocks editing.
    act(() => {
      releaseItems()
    })
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(2)
    })
    expect(listCalls).toBe(1)
    expect(itemsCalls).toBe(1)
    act(() => {
      scratchDouble.reads[1]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(
        main().getByRole("button", { name: "Add an item" }),
      ).not.toHaveAttribute("aria-disabled", "true")
    })
  })

  it("releases the remount hold and hydrates when edit access is granted after revisiting a cached read-only roadmap (D14)", async () => {
    const scratchDouble = createControlledScratchRepository()
    const readOnlyRoadmap = { ...ROADMAP, canEdit: false }
    const repository = createInMemoryRoadmapRepository([readOnlyRoadmap], {
      [readOnlyRoadmap.id]: [ITEM],
    })

    const rendered = await renderWithProviders({
      path: "/dhcw/roadmaps/producta",
      authMode: "api",
      authState: apiConnected(SESSION),
      repository,
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratchDouble.repository : null,
    })
    await main().findByRole("heading", {
      level: 3,
      name: "Book GP appointments",
    })
    expect(scratchDouble.reads).toHaveLength(0)

    // Navigate away and return while still read-only so `items` is cached on remount.
    await act(async () => {
      await rendered.router.navigate({
        to: "/$tenantSlug",
        params: { tenantSlug: "dhcw" },
      })
    })
    await act(async () => {
      await rendered.router.navigate({
        to: "/$tenantSlug/roadmaps/$roadmapId",
        params: { tenantSlug: "dhcw", roadmapId: "producta" },
      })
    })
    await main().findByRole("heading", {
      level: 3,
      name: "Book GP appointments",
    })
    expect(scratchDouble.reads).toHaveLength(0)

    // Grant edit access via a list update without calling Manage -> Refresh.
    repository.coLead((roadmaps) => {
      const target = roadmaps.find((each) => each.id === readOnlyRoadmap.id)
      if (target) {
        roadmaps.splice(roadmaps.indexOf(target), 1, {
          ...target,
          canEdit: true,
        })
      }
    })
    await act(async () => {
      await rendered.queryClient.invalidateQueries({
        queryKey: roadmapKeysFor("dhcw").list(),
      })
    })

    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(1)
    })
    act(() => {
      scratchDouble.reads[0]?.control.resolve({ status: "absent" })
    })

    await waitFor(() => {
      expect(
        main().getByRole("button", { name: "Add an item" }),
      ).not.toHaveAttribute("aria-disabled", "true")
    })
  })
})
