import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type {
  RoadmapSnapshotDetail,
  RoadmapSnapshotMetadata,
} from "@/domain/roadmap/roadmap-snapshot"
import type {
  ListSnapshotsOptions,
  ListSnapshotsOutcome,
  ReadSnapshotOutcome,
  RoadmapSnapshotsRepository,
} from "@/domain/roadmap/roadmap-snapshots-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { AppError } from "@/lib/errors"
import { TABLET_WIDTH } from "@/lib/use-media-query"
import { connected } from "@/test/connected-state"
import { matchMediaQueries } from "@/test/media-query"
import { renderWithProviders } from "@/test/render-with-providers"

import {
  createControlledScratchRepository,
  SCRATCH_TEST_TIME_1,
  SCRATCH_TEST_VERSION_1,
  written,
} from "../editing/testing/controlled-scratch-repository"
import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { snapshotKeysFor } from "../hooks/snapshot-queries"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { expectOpeningFocus } from "../testing/opening-focus"
import { createInMemorySnapshotsRepository } from "../testing/in-memory-snapshots-repository"

const ROADMAP_UUID = "c0ffee00-0000-4000-8000-000000000010"
const SNAP_DEC_14 = "019b0000-0000-7000-8000-000000001006"
const SNAP_DEC_10 = "019b0000-0000-7000-8000-000000001004"
const SNAP_NOV_18 = "019b0000-0000-7000-8000-000000001002"
const SNAP_UNREADABLE = "019b0000-0000-7000-8000-000000001099"

const DRAFT_ITEM = createTestRoadmapItem("Current draft item", {
  id: "019b0000-0000-7000-8000-000000002001",
  placement: "now",
})

function makeRoadmap(overrides: Partial<Roadmap> = {}): Roadmap {
  return createTestRoadmap("nhs-wales-app", "NHS Wales App", {
    itemsLocation: ROADMAP_UUID,
    published: true,
    canEdit: true,
    canPublish: true,
    draftStatus: {
      latestSnapshotId: SNAP_DEC_14,
      publication: {
        snapshotId: SNAP_DEC_10,
        publishedAt: "2026-12-10T11:10:00Z",
      },
      hasUnpublishedChanges: true,
    },
    ...overrides,
  })
}

function makeMetadata(
  overrides: Partial<RoadmapSnapshotMetadata> & { id: string },
): RoadmapSnapshotMetadata {
  return {
    revision: 1,
    kind: "save",
    createdAt: new Date(2026, 10, 18, 14, 20, 0).toISOString(),
    author: { kind: "person", displayName: "Rhys Pritchard" },
    note: null,
    isPublished: false,
    isLatestDraft: false,
    lastPublishedAt: null,
    ...overrides,
  }
}

function makeDetail(
  metadata: RoadmapSnapshotMetadata,
  itemTitle = `Saved item for rev ${String(metadata.revision)}`,
): RoadmapSnapshotDetail {
  return {
    ...metadata,
    roadmap: {
      id: "nhs-wales-app",
      shortName: "NHS Wales App",
      title: { en: "NHS Wales App", cy: "Ap GIG Cymru" },
      statusLabel: { en: "Live", cy: "Byw" },
      productLead: "Citizen Services team",
      lastUpdated: "2026-11-18",
      vision: null,
      serviceDescription: null,
      family: null,
      familyId: null,
      colour: null,
      category: null,
      categoryId: null,
    },
    items: [
      createTestRoadmapItem(itemTitle, {
        id: "019b0000-0000-7000-8000-000000002001",
        placement: "now",
      }),
    ],
    organisations: [],
  }
}

function main() {
  return within(screen.getByRole("main"))
}

async function findMain() {
  return within(await screen.findByRole("main"))
}

function makeRepo(options: {
  details?: ReadonlyMap<string, ReadSnapshotOutcome>
  list?: (options?: ListSnapshotsOptions) => Promise<ListSnapshotsOutcome>
}): RoadmapSnapshotsRepository {
  const details = options.details ?? new Map<string, ReadSnapshotOutcome>()
  return {
    ...createInMemorySnapshotsRepository({ snapshots: [] }),
    getSnapshot: (_roadmap, snapshotId) =>
      Promise.resolve(details.get(snapshotId) ?? { status: "not-found" }),
    listSnapshots: (_roadmap, listOptions) =>
      options.list
        ? options.list(listOptions)
        : Promise.resolve({
            status: "loaded",
            page: { snapshots: [], nextBeforeRevision: null },
          }),
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe("SnapshotHistoryPanel wiring (STY-188 S1, S6–S8)", () => {
  // Where the header has its own History button; a phone's is in Manage (STY-316 S13).
  beforeEach(() => {
    matchMediaQueries(TABLET_WIDTH)
  })

  it("opens from the draft header, paginates with keyset cursors, navigates to a snapshot and returns focus to History", async () => {
    const user = userEvent.setup()
    const calls: ListSnapshotsOptions[] = []
    const dec14 = makeMetadata({
      id: SNAP_DEC_14,
      revision: 15,
      createdAt: new Date(2026, 11, 14, 9, 35, 0).toISOString(),
      isLatestDraft: true,
    })
    const nov18 = makeMetadata({
      id: SNAP_NOV_18,
      revision: 7,
      createdAt: new Date(2026, 10, 18, 14, 20, 0).toISOString(),
    })

    const repo = makeRepo({
      details: new Map([
        [SNAP_NOV_18, { status: "loaded", snapshot: makeDetail(nov18) }],
      ]),
      list: (options) => {
        calls.push(options ?? {})
        if (options?.beforeRevision === 15) {
          return Promise.resolve({
            status: "loaded",
            page: { snapshots: [nov18], nextBeforeRevision: null },
          })
        }
        return Promise.resolve({
          status: "loaded",
          page: { snapshots: [dec14], nextBeforeRevision: 15 },
        })
      },
    })

    await renderWithProviders({
      path: "/dhcw/roadmaps/nhs-wales-app",
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [makeRoadmap()],
      roadmapItems: { "nhs-wales-app": [DRAFT_ITEM] },
      snapshotsRepositoryFor: () => repo,
    })

    await user.click(await main().findByRole("button", { name: "History" }))
    const dialog = await screen.findByRole("dialog", {
      name: "Version history",
    })
    await within(dialog).findByRole("button", { name: "Load older versions" })
    expect(calls[0]).toMatchObject({ filter: "all", limit: 10 })

    await user.click(
      within(dialog).getByRole("button", { name: "Load older versions" }),
    )
    const novLink = await within(dialog).findByRole("link", {
      name: /^18 November 2026, 14:20/,
    })
    expect(calls[1]).toMatchObject({
      filter: "all",
      limit: 10,
      beforeRevision: 15,
    })
    expect(novLink).toHaveFocus()
    expect(
      within(dialog).queryByRole("button", { name: "Load older versions" }),
    ).toBeNull()

    await user.click(novLink)
    expect(
      await (
        await findMain()
      ).findByRole("region", { name: "Earlier version" }),
    ).toBeInTheDocument()
    expect(screen.queryByRole("dialog", { name: "Version history" })).toBeNull()

    await user.click(main().getByRole("link", { name: "Back to shared draft" }))
    await waitFor(() => {
      expect(main().getByRole("button", { name: "History" })).toHaveFocus()
    })
  })

  it("omits snapshot controls in Google Sheets mode", async () => {
    await renderWithProviders({
      path: "/roadmaps/nhs-wales-app",
      authMode: "sheets",
      authState: connected,
      roadmaps: [
        createTestRoadmap("nhs-wales-app", "NHS Wales App", {
          published: false,
        }),
      ],
      roadmapItems: { "nhs-wales-app": [DRAFT_ITEM] },
    })

    expect(
      await main().findByText("Not published", { exact: true }),
    ).toBeInTheDocument()
    expect(main().queryByRole("button", { name: "History" })).toBeNull()
  })

  it("switches to server-filtered Published versions and returns via Show all versions without closing the open snapshot", async () => {
    const user = userEvent.setup()
    const calls: ListSnapshotsOptions[] = []
    const dec14 = makeMetadata({
      id: SNAP_DEC_14,
      revision: 6,
      createdAt: new Date(2026, 11, 14, 9, 35, 0).toISOString(),
      isLatestDraft: true,
    })
    const dec10 = makeMetadata({
      id: SNAP_DEC_10,
      revision: 4,
      createdAt: new Date(2026, 11, 10, 11, 5, 0).toISOString(),
      isPublished: true,
      lastPublishedAt: "2026-12-10T11:10:00Z",
    })

    const repo = makeRepo({
      details: new Map([
        [SNAP_DEC_14, { status: "loaded", snapshot: makeDetail(dec14) }],
      ]),
      list: (options) => {
        calls.push(options ?? {})
        return Promise.resolve({
          status: "loaded",
          page: {
            snapshots:
              options?.filter === "published" ? [dec10] : [dec14, dec10],
            nextBeforeRevision: null,
          },
        })
      },
    })

    await renderWithProviders({
      path: `/dhcw/roadmaps/nhs-wales-app/snapshots/${SNAP_DEC_14}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [makeRoadmap()],
      roadmapItems: { "nhs-wales-app": [DRAFT_ITEM] },
      snapshotsRepositoryFor: () => repo,
    })

    await (await findMain()).findByRole("region", { name: "Latest draft" })
    await user.click(main().getByRole("button", { name: "History" }))
    const dialog = await screen.findByRole("dialog", {
      name: "Version history",
    })
    await within(dialog).findByText("Viewing")

    await user.click(
      within(dialog).getByRole("button", { name: "Published versions" }),
    )
    expect(
      await within(dialog).findByText(
        "The version saved on 14 December 2026, 09:35 hasn't been published, so it isn't listed here.",
      ),
    ).toBeInTheDocument()
    expect(calls.some((call) => call.filter === "published")).toBe(true)
    expect(main().getByText("Saved item for rev 6")).toBeInTheDocument()

    await user.click(
      within(dialog).getByRole("button", { name: "Show all versions" }),
    )
    expect(
      within(dialog).getByRole("button", { name: "All versions" }),
    ).toHaveAttribute("aria-pressed", "true")
    expect(await within(dialog).findByText("Viewing")).toBeInTheDocument()
  })

  it("retries failed initial and older-page reads and keeps loaded rows visible when the session expires", async () => {
    const user = userEvent.setup()
    let failInitial = true
    let failPage2 = true
    const dec14 = makeMetadata({
      id: SNAP_DEC_14,
      revision: 6,
      createdAt: new Date(2026, 11, 14, 9, 35, 0).toISOString(),
      isLatestDraft: true,
    })
    const nov18 = makeMetadata({
      id: SNAP_NOV_18,
      revision: 2,
      createdAt: new Date(2026, 10, 18, 14, 20, 0).toISOString(),
    })

    const repo = makeRepo({
      list: (options) => {
        if (options?.beforeRevision === 6) {
          if (failPage2) {
            return Promise.reject(new AppError("network", { retryable: true }))
          }
          return Promise.resolve({
            status: "loaded",
            page: { snapshots: [nov18], nextBeforeRevision: null },
          })
        }
        if (failInitial) {
          return Promise.reject(new AppError("network", { retryable: true }))
        }
        return Promise.resolve({
          status: "loaded",
          page: { snapshots: [dec14], nextBeforeRevision: 6 },
        })
      },
    })

    const session = createTestApiSession()
    const rendered = await renderWithProviders({
      path: "/dhcw/roadmaps/nhs-wales-app",
      authMode: "api",
      authState: apiConnected(session),
      roadmaps: [makeRoadmap()],
      roadmapItems: { "nhs-wales-app": [DRAFT_ITEM] },
      snapshotsRepositoryFor: () => repo,
    })

    await user.click(await main().findByRole("button", { name: "History" }))
    const dialog = await screen.findByRole("dialog", {
      name: "Version history",
    })
    expect(
      await within(dialog).findByText("Couldn't load version history"),
    ).toBeInTheDocument()

    failInitial = false
    await user.click(within(dialog).getByRole("button", { name: "Retry" }))
    await within(dialog).findByRole("button", { name: "Load older versions" })

    await user.click(
      within(dialog).getByRole("button", { name: "Load older versions" }),
    )
    expect(
      await within(dialog).findByText("Couldn't load older versions"),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole("link", { name: /^14 December 2026, 09:35/ }),
    ).toBeInTheDocument()

    failPage2 = false
    await user.click(within(dialog).getByRole("button", { name: "Retry" }))
    expect(
      await within(dialog).findByRole("link", {
        name: /^18 November 2026, 14:20/,
      }),
    ).toBeInTheDocument()

    act(() => {
      rendered.authClient.setState({ status: "expired", session })
    })
    expect(
      within(dialog).getByRole("link", { name: /^14 December 2026, 09:35/ }),
    ).toBeInTheDocument()

    // Switching to an uncached filter while expired renders the 3R3 snapshot-history copy.
    await user.click(
      within(dialog).getByRole("button", { name: "Published versions" }),
    )
    expect(
      await within(dialog).findByText("Sign in again to load version history."),
    ).toBeInTheDocument()
  })

  it("rechecks the session and drops the sibling filter's cached rows when a history read answers not-found", async () => {
    const user = userEvent.setup()
    let accessRevoked = false
    const dec14 = makeMetadata({
      id: SNAP_DEC_14,
      revision: 6,
      createdAt: new Date(2026, 11, 14, 9, 35, 0).toISOString(),
      isLatestDraft: true,
    })

    const repo = makeRepo({
      list: (options) => {
        if (options?.filter === "published" || accessRevoked) {
          accessRevoked = true
          return Promise.resolve({ status: "not-found" })
        }
        return Promise.resolve({
          status: "loaded",
          page: { snapshots: [dec14], nextBeforeRevision: null },
        })
      },
    })

    const rendered = await renderWithProviders({
      path: "/dhcw/roadmaps/nhs-wales-app",
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [makeRoadmap()],
      roadmapItems: { "nhs-wales-app": [DRAFT_ITEM] },
      snapshotsRepositoryFor: () => repo,
    })

    await user.click(await main().findByRole("button", { name: "History" }))
    const dialog = await screen.findByRole("dialog", {
      name: "Version history",
    })
    await within(dialog).findByRole("link", {
      name: /^14 December 2026, 09:35/,
    })

    await user.click(
      within(dialog).getByRole("button", { name: "Published versions" }),
    )
    expect(
      await within(dialog).findByText(
        "Version history isn't available for this roadmap.",
      ),
    ).toBeInTheDocument()
    expect(rendered.authClient.mode).toBe("api")
    if (rendered.authClient.mode === "api") {
      expect(rendered.authClient.refreshSession).toHaveBeenCalled()
    }

    await user.click(
      within(dialog).getByRole("button", { name: "All versions" }),
    )
    expect(
      await within(dialog).findByText(
        "Version history isn't available for this roadmap.",
      ),
    ).toBeInTheDocument()
    expect(
      within(dialog).queryByRole("link", { name: /^14 December 2026, 09:35/ }),
    ).toBeNull()
  })

  it("opens the history panel from Choose another version on an unreadable snapshot and uses cached dates only when known", async () => {
    const user = userEvent.setup()
    const unreadableMeta = makeMetadata({
      id: SNAP_UNREADABLE,
      revision: 3,
      createdAt: new Date(2026, 10, 12, 8, 45, 0).toISOString(),
    })
    const dec10 = makeMetadata({
      id: SNAP_DEC_10,
      revision: 4,
      createdAt: new Date(2026, 11, 10, 11, 5, 0).toISOString(),
      isPublished: true,
    })

    const repo = makeRepo({
      details: new Map<string, ReadSnapshotOutcome>([
        [SNAP_UNREADABLE, { status: "unreadable" }],
        [SNAP_DEC_10, { status: "loaded", snapshot: makeDetail(dec10) }],
      ]),
      list: () =>
        Promise.resolve({
          status: "loaded",
          page: {
            snapshots: [dec10, unreadableMeta],
            nextBeforeRevision: null,
          },
        }),
    })

    await renderWithProviders({
      path: `/dhcw/roadmaps/nhs-wales-app/snapshots/${SNAP_UNREADABLE}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [makeRoadmap()],
      roadmapItems: { "nhs-wales-app": [DRAFT_ITEM] },
      snapshotsRepositoryFor: () => repo,
    })

    expect(
      await (
        await findMain()
      ).findByText(
        "This saved version can't be opened in its current format. Choose another version or return to the shared draft.",
      ),
    ).toBeInTheDocument()

    await user.click(
      main().getByRole("button", { name: "Choose another version" }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Version history",
    })
    const validLink = await within(dialog).findByRole("link", {
      name: /^10 December 2026, 11:05/,
    })
    await user.click(within(dialog).getByRole("button", { name: "Done" }))
    expect(
      await main().findByText(
        "The version saved on 12 November 2026, 08:45 can't be opened in its current format. Choose another version or return to the shared draft.",
      ),
    ).toBeInTheDocument()

    await user.click(
      main().getByRole("button", { name: "Choose another version" }),
    )
    await user.click(
      await within(
        await screen.findByRole("dialog", { name: "Version history" }),
      ).findByRole("link", { name: /^10 December 2026, 11:05/ }),
    )
    expect(validLink).not.toBeInTheDocument()
    expect(
      await (
        await findMain()
      ).findByRole("region", {
        name: "Published version",
      }),
    ).toBeInTheDocument()
  })

  it("preserves private edits, save inputs and chosen filter across a history round trip and resets filter on roadmap change", async () => {
    const user = userEvent.setup()
    const dec10 = makeMetadata({
      id: SNAP_DEC_10,
      revision: 4,
      createdAt: new Date(2026, 11, 10, 11, 5, 0).toISOString(),
      isPublished: true,
      lastPublishedAt: "2026-12-10T11:10:00Z",
    })

    const scratchDouble = createControlledScratchRepository()
    const repository = createInMemoryRoadmapRepository(
      [
        makeRoadmap(),
        createTestRoadmap("other-app", "Other App", {
          itemsLocation: "c0ffee00-0000-4000-8000-000000000011",
          published: false,
        }),
      ],
      { "nhs-wales-app": [DRAFT_ITEM], "other-app": [] },
    )
    const repo = makeRepo({
      details: new Map([
        [SNAP_DEC_10, { status: "loaded", snapshot: makeDetail(dec10) }],
      ]),
      list: () =>
        Promise.resolve({
          status: "loaded",
          page: { snapshots: [dec10], nextBeforeRevision: null },
        }),
    })

    const rendered = await renderWithProviders({
      path: "/dhcw/roadmaps/nhs-wales-app",
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      repository,
      scratchRepositoryFor: () => scratchDouble.repository,
      snapshotsRepositoryFor: () => repo,
    })

    await main().findByRole("heading", { name: "Current draft item" })
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(1)
    })
    act(() => {
      scratchDouble.reads[0]?.control.resolve({ status: "absent" })
    })
    await user.click(main().getByRole("button", { name: /Edit / }))
    const editDialog = await screen.findByRole("dialog")
    const titleInput = within(editDialog).getByRole("textbox", {
      name: /Title/i,
    })
    await user.clear(titleInput)
    await user.type(titleInput, "Carys draft")
    await user.click(within(editDialog).getByRole("button", { name: "Done" }))
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(1)
    })
    act(() => {
      scratchDouble.writes[0]?.control.resolve(
        written(SCRATCH_TEST_VERSION_1, SCRATCH_TEST_TIME_1),
      )
    })
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Save to shared draft" }),
      ).toBeEnabled()
    })

    await user.click(
      screen.getByRole("button", { name: "Save to shared draft" }),
    )
    const saveDialog = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    await user.type(
      within(saveDialog).getByRole("textbox", {
        name: "Note for version history (optional)",
      }),
      "Hold note for board",
    )
    await user.click(
      within(saveDialog).getByRole("checkbox", {
        name: "Mark as updated today",
      }),
    )
    await user.click(within(saveDialog).getByRole("button", { name: "Cancel" }))

    await user.click(main().getByRole("button", { name: "History" }))
    const panel = await screen.findByRole("dialog", {
      name: "Version history",
    })
    await user.click(
      within(panel).getByRole("button", { name: "Published versions" }),
    )
    await user.click(
      await within(panel).findByRole("link", {
        name: /^10 December 2026, 11:05/,
      }),
    )
    await (await findMain()).findByRole("region", { name: "Published version" })

    // Reopening on the same roadmap keeps Published versions and focuses Viewing row.
    await user.click(main().getByRole("button", { name: "History" }))
    const reopened = await screen.findByRole("dialog", {
      name: "Version history",
    })
    expect(
      within(reopened).getByRole("button", { name: "Published versions" }),
    ).toHaveAttribute("aria-pressed", "true")
    await expectOpeningFocus(() => {
      const node = within(reopened)
        .getByText("10 December 2026, 11:05")
        .closest("strong")
      if (!node) throw new Error("Expected Viewing row <strong> to be rendered")
      return node
    })
    await user.click(within(reopened).getByRole("button", { name: "Done" }))

    // Back to shared draft retains private edit and save inputs.
    await user.click(main().getByRole("link", { name: "Back to shared draft" }))
    expect(
      await main().findByRole("heading", { name: "Carys draft" }),
    ).toBeInTheDocument()
    await user.click(
      screen.getByRole("button", { name: "Save to shared draft" }),
    )
    const reopenedSave = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    expect(
      within(reopenedSave).getByRole("textbox", {
        name: "Note for version history (optional)",
      }),
    ).toHaveValue("Hold note for board")
    expect(
      within(reopenedSave).getByRole("checkbox", {
        name: "Mark as updated today",
      }),
    ).toBeChecked()
    await user.click(
      within(reopenedSave).getByRole("button", { name: "Cancel" }),
    )

    // Leaving for another roadmap resets the filter to All versions.
    await act(async () => {
      await rendered.router.navigate({
        to: "/$tenantSlug/roadmaps/$roadmapId",
        params: { tenantSlug: "dhcw", roadmapId: "other-app" },
      })
    })
    await user.click(await main().findByRole("button", { name: "History" }))
    const otherPanel = await screen.findByRole("dialog", {
      name: "Version history",
    })
    expect(
      within(otherPanel).getByRole("button", { name: "All versions" }),
    ).toHaveAttribute("aria-pressed", "true")
  })

  it("reconciles snapshot history on Manage -> Refresh without touching draft items cache", async () => {
    const user = userEvent.setup()
    let listCalls = 0
    const initial = makeMetadata({
      id: SNAP_DEC_10,
      revision: 4,
      createdAt: new Date(2026, 11, 10, 11, 5, 0).toISOString(),
      note: "Initial saved note",
    })
    const afterRefresh = makeMetadata({
      id: SNAP_DEC_14,
      revision: 6,
      createdAt: new Date(2026, 11, 14, 9, 35, 0).toISOString(),
      note: "Freshly saved by co-lead",
      isLatestDraft: true,
    })

    const repo = makeRepo({
      list: () => {
        listCalls += 1
        return Promise.resolve({
          status: "loaded",
          page: {
            snapshots: listCalls === 1 ? [initial] : [afterRefresh, initial],
            nextBeforeRevision: null,
          },
        })
      },
    })

    const session = createTestApiSession()
    const rendered = await renderWithProviders({
      path: "/dhcw/roadmaps/nhs-wales-app",
      authMode: "api",
      authState: apiConnected(session),
      roadmaps: [makeRoadmap()],
      roadmapItems: { "nhs-wales-app": [DRAFT_ITEM] },
      snapshotsRepositoryFor: () => repo,
    })

    await user.click(await main().findByRole("button", { name: "History" }))
    const dialog = await screen.findByRole("dialog", {
      name: "Version history",
    })
    await within(dialog).findByText("Initial saved note")
    await user.click(within(dialog).getByRole("button", { name: "Done" }))

    const snapshotListKey = snapshotKeysFor(session.personId, "dhcw").list(
      "nhs-wales-app",
      "all",
    )
    expect(
      rendered.queryClient.getQueryState(snapshotListKey)?.isInvalidated,
    ).toBe(false)

    const draftItemsBefore = rendered.queryClient.getQueryData(
      roadmapKeysFor("dhcw").items("nhs-wales-app"),
    )

    await user.click(main().getByRole("button", { name: "Manage" }))
    await user.click(await screen.findByRole("menuitem", { name: "Refresh" }))

    // Refresh itself marks the inactive snapshot history stale without touching draft items.
    await waitFor(() => {
      expect(
        rendered.queryClient.getQueryState(snapshotListKey)?.isInvalidated,
      ).toBe(true)
    })
    expect(
      rendered.queryClient.getQueryData(
        roadmapKeysFor("dhcw").items("nhs-wales-app"),
      ),
    ).toEqual(draftItemsBefore)

    await user.click(main().getByRole("button", { name: "History" }))
    const refreshed = await screen.findByRole("dialog", {
      name: "Version history",
    })
    expect(
      await within(refreshed).findByText("Freshly saved by co-lead"),
    ).toBeInTheDocument()
    expect(listCalls).toBeGreaterThanOrEqual(2)
  })

  it("omits Latest draft on a published latest snapshot across both All versions and Published versions filters (STY-250 S1, D3)", async () => {
    const user = userEvent.setup()
    const publishedLatest = makeMetadata({
      id: SNAP_DEC_14,
      revision: 6,
      createdAt: new Date(2026, 11, 14, 9, 35, 0).toISOString(),
      note: "Active published latest draft",
      isPublished: true,
      isLatestDraft: true,
      lastPublishedAt: "2026-12-14T09:40:00Z",
    })
    const publishedLatestRoadmap = makeRoadmap({
      draftStatus: {
        latestSnapshotId: SNAP_DEC_14,
        publication: {
          snapshotId: SNAP_DEC_14,
          publishedAt: "2026-12-14T09:40:00Z",
        },
        hasUnpublishedChanges: false,
      },
    })
    const repo = makeRepo({
      list: () =>
        Promise.resolve({
          status: "loaded",
          page: { snapshots: [publishedLatest], nextBeforeRevision: null },
        }),
    })

    await renderWithProviders({
      path: "/dhcw/roadmaps/nhs-wales-app",
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [publishedLatestRoadmap],
      roadmapItems: { "nhs-wales-app": [DRAFT_ITEM] },
      snapshotsRepositoryFor: () => repo,
    })

    await user.click(await main().findByRole("button", { name: "History" }))
    const dialog = await screen.findByRole("dialog", {
      name: "Version history",
    })
    const allRow = await within(dialog).findByRole("listitem")
    expect(within(allRow).getByText("Published")).toBeInTheDocument()
    expect(within(allRow).queryByText("Latest draft")).toBeNull()

    await user.click(
      within(dialog).getByRole("button", { name: "Published versions" }),
    )
    const publishedRow = await within(dialog).findByRole("listitem")
    expect(within(publishedRow).getByText("Published")).toBeInTheDocument()
    expect(within(publishedRow).queryByText("Latest draft")).toBeNull()
  })
})
