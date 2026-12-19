import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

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
import { connected } from "@/test/connected-state"
import { deferred } from "@/test/deferred"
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

const ROADMAP_UUID = "c0ffee00-0000-4000-8000-000000000010"
const SNAP_DEC_14 = "019b0000-0000-7000-8000-000000001006"
const SNAP_DEC_10 = "019b0000-0000-7000-8000-000000001004"
const SNAP_NOV_18 = "019b0000-0000-7000-8000-000000001002"
const SNAP_OCT_14 = "019b0000-0000-7000-8000-000000001001"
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

function requireElement(element: Element | null, label: string): HTMLElement {
  if (!(element instanceof HTMLElement)) {
    throw new Error(`Expected ${label} to be an HTMLElement`)
  }
  return element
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

describe("SnapshotHistoryPanel", () => {
  it("lists snapshots newest first with collision precision, authors, notes, markers, pagination and return focus", async () => {
    const user = userEvent.setup()
    const calls: ListSnapshotsOptions[] = []
    const page1Snapshots: RoadmapSnapshotMetadata[] = [
      makeMetadata({
        id: SNAP_DEC_14,
        revision: 15,
        createdAt: new Date(2026, 11, 14, 9, 35, 42).toISOString(),
        author: { kind: "person", displayName: "Carys Evans" },
        note: "Clarified outpatient reminders",
        isLatestDraft: true,
      }),
      makeMetadata({
        id: "019b0000-0000-7000-8000-000000001014",
        revision: 14,
        createdAt: new Date(2026, 11, 14, 9, 35, 11).toISOString(),
        author: { kind: "system", displayName: null },
      }),
      makeMetadata({
        id: SNAP_DEC_10,
        revision: 12,
        createdAt: new Date(2026, 11, 10, 11, 5, 0).toISOString(),
        author: { kind: "platform_job", displayName: null },
        note: "Board-approved winter release",
        isPublished: true,
        lastPublishedAt: "2026-12-10T11:10:00Z",
      }),
      makeMetadata({
        id: "019b0000-0000-7000-8000-000000001011",
        revision: 11,
        createdAt: new Date(2026, 11, 8, 16, 0, 0).toISOString(),
        author: { kind: "person", displayName: null },
      }),
    ]
    const page2Snapshots: RoadmapSnapshotMetadata[] = [
      makeMetadata({
        id: SNAP_NOV_18,
        revision: 7,
        createdAt: new Date(2026, 10, 18, 14, 20, 0).toISOString(),
        author: { kind: "person", displayName: "Rhys Pritchard" },
        note: "Added autumn prescription tracking items",
        lastPublishedAt: "2026-11-19T09:00:00Z",
      }),
      makeMetadata({
        id: SNAP_OCT_14,
        revision: 1,
        kind: "create",
        createdAt: new Date(2026, 9, 14, 10, 15, 0).toISOString(),
        author: { kind: "person", displayName: "Carys Evans" },
      }),
    ]
    const repo = makeRepo({
      list: (opts = {}) => {
        calls.push(opts)
        return Promise.resolve({
          status: "loaded",
          page:
            opts.beforeRevision === undefined
              ? { snapshots: page1Snapshots, nextBeforeRevision: 11 }
              : { snapshots: page2Snapshots, nextBeforeRevision: null },
        })
      },
    })

    await renderWithProviders({
      path: "/dhcw/roadmaps/nhs-wales-app",
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [makeRoadmap({ canEdit: false, canPublish: false })],
      roadmapItems: { "nhs-wales-app": [DRAFT_ITEM] },
      snapshotsRepositoryFor: () => repo,
    })

    await user.click(await main().findByRole("button", { name: "Snapshots" }))
    const dialog = await screen.findByRole("dialog", { name: "Snapshots" })
    const list = await within(dialog).findByRole("list", { name: "Snapshots" })

    expect(
      within(list).getByRole("link", { name: /^14 December 2026, 09:35:42/ }),
    ).toBeInTheDocument()
    expect(
      within(list).getByRole("link", { name: /^14 December 2026, 09:35:11/ }),
    ).toBeInTheDocument()
    expect(
      within(list).getByRole("link", { name: /^10 December 2026, 11:05\b/ }),
    ).toBeInTheDocument()
    expect(list.textContent).not.toMatch(/version\s+\d/i)
    expect(within(list).getByText("Carys Evans")).toBeInTheDocument()
    expect(within(list).getByText("System")).toBeInTheDocument()
    expect(within(list).getByText("Platform job")).toBeInTheDocument()
    expect(within(list).getByText("Name unavailable")).toBeInTheDocument()
    expect(
      within(list).getByText("Clarified outpatient reminders"),
    ).toBeInTheDocument()
    expect(
      within(list).getByText("Last published 10 December 2026"),
    ).toBeInTheDocument()
    expect(within(list).getByText("Latest draft")).toBeInTheDocument()
    expect(within(list).getByText("Published")).toBeInTheDocument()

    await user.click(
      within(dialog).getByRole("button", { name: "Load older snapshots" }),
    )
    await waitFor(() => {
      expect(within(list).getAllByRole("listitem")).toHaveLength(6)
    })
    expect(calls).toEqual([
      expect.objectContaining({ filter: "all", limit: 10 }),
      expect.objectContaining({
        filter: "all",
        limit: 10,
        beforeRevision: 11,
      }),
    ])
    await waitFor(() => {
      expect(
        within(list).getByRole("link", { name: /^18 November 2026, 14:20/ }),
      ).toHaveFocus()
    })

    await user.click(within(dialog).getByRole("button", { name: "Done" }))
    await expectOpeningFocus(() =>
      main().getByRole("button", { name: "Snapshots" }),
    )
  })

  it("omits snapshot controls in Google Sheets mode", async () => {
    const sheetsPublished = createTestRoadmap("producta", "Product A", {
      published: true,
      canEdit: true,
      canPublish: true,
    })
    await renderWithProviders({
      path: "/roadmaps/producta",
      authMode: "sheets",
      authState: connected,
      roadmaps: [sheetsPublished],
      roadmapItems: { producta: [DRAFT_ITEM] },
    })

    await main().findByRole("heading", { level: 1, name: "Product A" })
    expect(main().queryByRole("button", { name: "Snapshots" })).toBeNull()
  })

  it("shows server-filtered Published versions and explains a never-published open snapshot with Show all snapshots", async () => {
    const user = userEvent.setup()
    const novMeta = makeMetadata({
      id: SNAP_NOV_18,
      revision: 2,
      createdAt: new Date(2026, 10, 18, 14, 20, 0).toISOString(),
      isPublished: true,
      lastPublishedAt: "2026-12-15T10:00:00Z",
    })
    const decMeta = makeMetadata({
      id: SNAP_DEC_10,
      revision: 5,
      createdAt: new Date(2026, 11, 10, 11, 5, 0).toISOString(),
      lastPublishedAt: "2026-12-10T11:10:00Z",
    })
    const neverPublishedMeta = makeMetadata({
      id: SNAP_DEC_14,
      revision: 6,
      createdAt: new Date(2026, 11, 14, 9, 35, 0).toISOString(),
      isLatestDraft: true,
    })
    const repo = makeRepo({
      details: new Map([
        [
          SNAP_DEC_14,
          { status: "loaded", snapshot: makeDetail(neverPublishedMeta) },
        ],
      ]),
      list: (opts = {}) =>
        Promise.resolve({
          status: "loaded",
          page: {
            snapshots:
              opts.filter === "published"
                ? [novMeta, decMeta]
                : [neverPublishedMeta, decMeta, novMeta],
            nextBeforeRevision: null,
          },
        }),
    })

    await renderWithProviders({
      path: `/dhcw/roadmaps/nhs-wales-app/snapshots/${SNAP_DEC_14}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [
        makeRoadmap({
          draftStatus: {
            latestSnapshotId: SNAP_DEC_14,
            publication: {
              snapshotId: SNAP_NOV_18,
              publishedAt: "2026-12-15T10:00:00Z",
            },
            hasUnpublishedChanges: true,
          },
        }),
      ],
      snapshotsRepositoryFor: () => repo,
    })

    await main().findByRole("region", { name: "Latest draft" })
    await user.click(main().getByRole("button", { name: "Snapshots" }))
    const dialog = await screen.findByRole("dialog", { name: "Snapshots" })

    await expectOpeningFocus(() =>
      requireElement(
        within(dialog).getByText("14 December 2026, 09:35").closest("strong"),
        "viewing row strong",
      ),
    )

    await user.click(
      within(dialog).getByRole("button", { name: "Published versions" }),
    )
    const list = await within(dialog).findByRole("list", { name: "Snapshots" })
    const items = within(list).getAllByRole("listitem")
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent("18 November 2026, 14:20")
    expect(items[0]).toHaveTextContent("Published")
    expect(items[1]).toHaveTextContent("10 December 2026, 11:05")
    expect(
      within(requireElement(items[1] ?? null, "second row")).queryByText(
        "Published",
      ),
    ).toBeNull()
    expect(
      within(dialog).getByText(
        "The version saved on 14 December 2026, 09:35 hasn't been published, so it isn't listed here.",
      ),
    ).toBeInTheDocument()

    await user.click(
      within(dialog).getByRole("button", { name: "Show all snapshots" }),
    )
    await waitFor(() => {
      expect(
        within(dialog).getByRole("button", { name: "All snapshots" }),
      ).toHaveAttribute("aria-pressed", "true")
    })
    expect(dialog.contains(document.activeElement)).toBe(true)
  })

  it("shows an off-page linked snapshot date in the heading without auto-fetching intervening pages", async () => {
    const user = userEvent.setup()
    let calls = 0
    const newer = makeMetadata({
      id: SNAP_DEC_10,
      revision: 5,
      createdAt: new Date(2026, 11, 10, 11, 5, 0).toISOString(),
      isPublished: true,
      lastPublishedAt: "2026-12-10T11:10:00Z",
    })
    const older = makeMetadata({
      id: SNAP_OCT_14,
      revision: 1,
      createdAt: new Date(2026, 9, 14, 10, 15, 0).toISOString(),
      lastPublishedAt: "2026-10-14T10:20:00Z",
    })
    const repo = makeRepo({
      details: new Map([
        [SNAP_OCT_14, { status: "loaded", snapshot: makeDetail(older) }],
      ]),
      list: (opts = {}) => {
        calls += 1
        return Promise.resolve({
          status: "loaded",
          page:
            opts.beforeRevision === undefined
              ? { snapshots: [newer], nextBeforeRevision: 5 }
              : { snapshots: [older], nextBeforeRevision: null },
        })
      },
    })

    await renderWithProviders({
      path: `/dhcw/roadmaps/nhs-wales-app/snapshots/${SNAP_OCT_14}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [makeRoadmap()],
      snapshotsRepositoryFor: () => repo,
    })

    await main().findByRole("region", { name: "Earlier version" })
    await user.click(main().getByRole("button", { name: "Snapshots" }))
    const dialog = await screen.findByRole("dialog", { name: "Snapshots" })

    expect(
      await within(dialog).findByText(
        "Viewing 14 October 2026, 10:15 — load older snapshots to reach it in this list.",
      ),
    ).toBeInTheDocument()
    expect(calls).toBe(1)

    await user.click(
      within(dialog).getByRole("button", { name: "Load older snapshots" }),
    )
    await waitFor(() => {
      expect(
        within(dialog).queryByText(/load older snapshots to reach it/),
      ).toBeNull()
    })
    expect(
      dialog.querySelector('[data-slot="snapshot-row-viewing"]'),
    ).toHaveTextContent("Viewing")
  })

  it("explains when nothing has ever been published in Published versions and offers Show all snapshots", async () => {
    const user = userEvent.setup()
    const onlyDraft = makeMetadata({
      id: SNAP_OCT_14,
      revision: 1,
      isLatestDraft: true,
    })
    const repo = makeRepo({
      details: new Map([
        [SNAP_OCT_14, { status: "loaded", snapshot: makeDetail(onlyDraft) }],
      ]),
      list: (opts = {}) =>
        Promise.resolve({
          status: "loaded",
          page: {
            snapshots: opts.filter === "published" ? [] : [onlyDraft],
            nextBeforeRevision: null,
          },
        }),
    })

    await renderWithProviders({
      path: `/dhcw/roadmaps/ndr/snapshots/${SNAP_OCT_14}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [
        makeRoadmap({
          id: "ndr",
          title: { en: "National Data Resource", cy: "" },
          published: false,
          draftStatus: {
            latestSnapshotId: SNAP_OCT_14,
            publication: null,
            hasUnpublishedChanges: false,
          },
        }),
      ],
      snapshotsRepositoryFor: () => repo,
    })

    await main().findByRole("region", { name: "Latest draft" })
    await user.click(main().getByRole("button", { name: "Snapshots" }))
    const dialog = await screen.findByRole("dialog", { name: "Snapshots" })

    await user.click(
      within(dialog).getByRole("button", { name: "Published versions" }),
    )
    expect(
      await within(dialog).findByText(
        "No version of this roadmap has been published yet.",
      ),
    ).toBeInTheDocument()
    expect(
      within(dialog).queryByText(/hasn't been published, so it isn't listed/),
    ).toBeNull()
  })

  it("retries failed initial and older-page reads while keeping already-loaded rows and expired-session content", async () => {
    const user = userEvent.setup()
    const firstPending = deferred<ListSnapshotsOutcome>()
    const page1Row = makeMetadata({
      id: SNAP_DEC_14,
      revision: 5,
      createdAt: new Date(2026, 11, 14, 9, 35, 0).toISOString(),
      isLatestDraft: true,
    })
    const page2Row = makeMetadata({
      id: SNAP_NOV_18,
      revision: 2,
      createdAt: new Date(2026, 10, 18, 14, 20, 0).toISOString(),
    })

    let page1Calls = 0
    let failPage1 = false
    let failPage2 = true
    const repo = makeRepo({
      list: (opts = {}) => {
        if (opts.beforeRevision === undefined) {
          page1Calls += 1
          if (page1Calls === 1) return firstPending.promise
          if (failPage1) {
            return Promise.reject(new AppError("network", { retryable: true }))
          }
          return Promise.resolve({
            status: "loaded",
            page: { snapshots: [page1Row], nextBeforeRevision: 5 },
          })
        }
        if (failPage2) {
          return Promise.reject(new AppError("network", { retryable: true }))
        }
        return Promise.resolve({
          status: "loaded",
          page: { snapshots: [page2Row], nextBeforeRevision: null },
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

    await user.click(await main().findByRole("button", { name: "Snapshots" }))
    const dialog = await screen.findByRole("dialog", { name: "Snapshots" })
    expect(
      await within(dialog).findByText("Loading snapshots…"),
    ).toBeInTheDocument()

    failPage1 = true
    act(() => {
      firstPending.reject(new AppError("network", { retryable: true }))
    })
    expect(
      await within(dialog).findByText("Couldn't load snapshots"),
    ).toBeInTheDocument()

    failPage1 = false
    await user.click(within(dialog).getByRole("button", { name: "Retry" }))
    expect(
      await within(dialog).findByRole("link", {
        name: /^14 December 2026, 09:35/,
      }),
    ).toBeInTheDocument()

    const page1CallsBeforeMore = page1Calls
    await user.click(
      within(dialog).getByRole("button", { name: "Load older snapshots" }),
    )
    expect(
      await within(dialog).findByText("Couldn't load older snapshots"),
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
    expect(page1Calls).toBe(page1CallsBeforeMore)

    act(() => {
      rendered.authClient.reportUnauthenticated()
    })
    expect(
      await within(dialog).findByText(
        "Sign in again to load snapshot history.",
      ),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole("link", { name: /^14 December 2026, 09:35/ }),
    ).toBeInTheDocument()
  })

  it("rechecks the session and drops the sibling filter's cached rows when a history read answers not-found", async () => {
    const user = userEvent.setup()
    let accessRevoked = false
    const row = makeMetadata({
      id: SNAP_DEC_14,
      revision: 5,
      createdAt: new Date(2026, 11, 14, 9, 35, 0).toISOString(),
    })
    const repo = makeRepo({
      list: (opts = {}) => {
        if (accessRevoked || opts.filter === "published") {
          accessRevoked = true
          return Promise.resolve({ status: "not-found" })
        }
        return Promise.resolve({
          status: "loaded",
          page: { snapshots: [row], nextBeforeRevision: null },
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

    await user.click(await main().findByRole("button", { name: "Snapshots" }))
    const dialog = await screen.findByRole("dialog", { name: "Snapshots" })
    expect(
      await within(dialog).findByRole("link", {
        name: /^14 December 2026, 09:35/,
      }),
    ).toBeInTheDocument()

    // Switching to Published versions triggers 403/404 -> not-found: rechecks session & drops All cache.
    await user.click(
      within(dialog).getByRole("button", { name: "Published versions" }),
    )
    expect(
      await within(dialog).findByText(
        "Snapshot history isn't available for this roadmap.",
      ),
    ).toBeInTheDocument()
    expect(within(dialog).queryByRole("button", { name: "Retry" })).toBeNull()
    expect(rendered.authClient.mode).toBe("api")
    if (rendered.authClient.mode === "api") {
      expect(rendered.authClient.refreshSession).toHaveBeenCalled()
    }

    // Switching back to All snapshots does not resurface the earlier cached rows.
    await user.click(
      within(dialog).getByRole("button", { name: "All snapshots" }),
    )
    expect(
      await within(dialog).findByText(
        "Snapshot history isn't available for this roadmap.",
      ),
    ).toBeInTheDocument()
    expect(
      within(dialog).queryByRole("link", { name: /^14 December 2026, 09:35/ }),
    ).toBeNull()
  })

  it("opens the history panel directly from Choose another version on an unreadable snapshot and uses cached dates only when known", async () => {
    const user = userEvent.setup()
    const unreadableMeta = makeMetadata({
      id: SNAP_UNREADABLE,
      revision: 3,
      createdAt: new Date(2026, 9, 14, 10, 15, 0).toISOString(),
    })
    const validMeta = makeMetadata({
      id: SNAP_DEC_10,
      revision: 4,
      createdAt: new Date(2026, 11, 10, 11, 5, 0).toISOString(),
      isPublished: true,
    })
    let listCalls = 0
    const repo = makeRepo({
      details: new Map<string, ReadSnapshotOutcome>([
        [SNAP_UNREADABLE, { status: "unreadable" }],
        [
          SNAP_DEC_10,
          {
            status: "loaded",
            snapshot: makeDetail(validMeta, "Valid saved item"),
          },
        ],
      ]),
      list: () => {
        listCalls += 1
        return Promise.resolve({
          status: "loaded",
          page: {
            snapshots: [validMeta, unreadableMeta],
            nextBeforeRevision: null,
          },
        })
      },
    })

    await renderWithProviders({
      path: `/dhcw/roadmaps/nhs-wales-app/snapshots/${SNAP_UNREADABLE}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [makeRoadmap()],
      snapshotsRepositoryFor: () => repo,
    })
    expect(
      await main().findByText(
        "This saved version can't be opened in its current format. Choose another version or return to the shared draft.",
      ),
    ).toBeInTheDocument()
    expect(listCalls).toBe(0)

    await user.click(
      main().getByRole("button", { name: "Choose another version" }),
    )
    const dialog = await screen.findByRole("dialog", { name: "Snapshots" })
    await user.click(
      await within(dialog).findByRole("link", {
        name: /^10 December 2026, 11:05/,
      }),
    )
    expect(await main().findByText("Valid saved item")).toBeInTheDocument()

    // With history now cached, revisiting the unreadable snapshot names its known date.
    await user.click(main().getByRole("button", { name: "Snapshots" }))
    const reopened = await screen.findByRole("dialog", { name: "Snapshots" })
    await user.click(
      await within(reopened).findByRole("link", {
        name: /^14 October 2026, 10:15/,
      }),
    )
    expect(
      await main().findByText(
        "The version saved on 14 October 2026, 10:15 can't be opened in its current format. Choose another version or return to the shared draft.",
      ),
    ).toBeInTheDocument()
  })

  it("renders Welsh copy while keeping original English save notes verbatim", async () => {
    const user = userEvent.setup()
    const row = makeMetadata({
      id: SNAP_DEC_10,
      revision: 3,
      createdAt: new Date(2026, 11, 10, 11, 5, 0).toISOString(),
      author: { kind: "platform_job", displayName: null },
      note: "Original English note kept verbatim",
      isPublished: true,
      isLatestDraft: true,
      lastPublishedAt: "2026-12-10T11:10:00Z",
    })

    await renderWithProviders({
      path: "/dhcw/roadmaps/nhs-wales-app",
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [makeRoadmap()],
      roadmapItems: { "nhs-wales-app": [DRAFT_ITEM] },
      language: "cy",
      snapshotsRepositoryFor: () =>
        makeRepo({
          list: () =>
            Promise.resolve({
              status: "loaded",
              page: { snapshots: [row], nextBeforeRevision: null },
            }),
        }),
    })

    await user.click(await main().findByRole("button", { name: "Cipluniau" }))
    const dialog = await screen.findByRole("dialog", { name: "Cipluniau" })
    expect(
      within(dialog).getByRole("button", { name: "Pob ciplun" }),
    ).toHaveAttribute("aria-pressed", "true")
    expect(
      within(dialog).getByRole("button", { name: "Fersiynau a gyhoeddwyd" }),
    ).toBeInTheDocument()
    expect(
      await within(dialog).findByText("Original English note kept verbatim"),
    ).toBeInTheDocument()
    expect(within(dialog).getByText("Tasg y platfform")).toBeInTheDocument()
    expect(within(dialog).getByText("Cyhoeddwyd")).toBeInTheDocument()
    expect(within(dialog).getByText("Drafft diweddaraf")).toBeInTheDocument()
    expect(
      within(dialog).getByText("Cyhoeddwyd ddiwethaf ar 10 Rhagfyr 2026"),
    ).toBeInTheDocument()
  })

  it("preserves private edits, save inputs, filter, selection, scroll and return focus across a history round trip and resets filter on roadmap change", async () => {
    const user = userEvent.setup()
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => undefined)
    vi.spyOn(window, "scrollY", "get").mockReturnValue(215)

    let activePublishedId = SNAP_DEC_10
    const dec14Meta = (): RoadmapSnapshotMetadata =>
      makeMetadata({
        id: SNAP_DEC_14,
        revision: 6,
        createdAt: new Date(2026, 11, 14, 9, 35, 0).toISOString(),
        isLatestDraft: true,
        isPublished: activePublishedId === SNAP_DEC_14,
        lastPublishedAt:
          activePublishedId === SNAP_DEC_14 ? "2026-12-15T12:00:00Z" : null,
      })
    const dec10Meta = (): RoadmapSnapshotMetadata =>
      makeMetadata({
        id: SNAP_DEC_10,
        revision: 4,
        createdAt: new Date(2026, 11, 10, 11, 5, 0).toISOString(),
        isPublished: activePublishedId === SNAP_DEC_10,
        lastPublishedAt: "2026-12-10T11:10:00Z",
      })
    const nov18Meta = (): RoadmapSnapshotMetadata =>
      makeMetadata({
        id: SNAP_NOV_18,
        revision: 2,
        createdAt: new Date(2026, 10, 18, 14, 20, 0).toISOString(),
        isPublished: activePublishedId === SNAP_NOV_18,
        lastPublishedAt: "2026-11-18T14:25:00Z",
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
    const snapshotsRepo: RoadmapSnapshotsRepository = {
      getSnapshot: (_rm, id) => {
        const meta = [dec14Meta(), dec10Meta(), nov18Meta()].find(
          (each) => each.id === id,
        )
        return Promise.resolve(
          meta
            ? {
                status: "loaded",
                snapshot: makeDetail(meta, "November saved item"),
              }
            : { status: "not-found" },
        )
      },
      listSnapshots: (_rm, opts = {}) => {
        const all = [dec14Meta(), dec10Meta(), nov18Meta()]
        const published =
          activePublishedId === SNAP_DEC_14
            ? [dec14Meta(), dec10Meta(), nov18Meta()]
            : [dec10Meta(), nov18Meta()]
        return Promise.resolve({
          status: "loaded",
          page: {
            snapshots: opts.filter === "published" ? published : all,
            nextBeforeRevision: null,
          },
        })
      },
    }

    const session = createTestApiSession()
    const { queryClient, heldState } = await renderWithProviders({
      path: "/dhcw/roadmaps/nhs-wales-app",
      authMode: "api",
      authState: apiConnected(session),
      repository,
      scratchRepositoryFor: () => scratchDouble.repository,
      snapshotsRepositoryFor: () => snapshotsRepo,
    })

    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(1)
    })
    act(() => {
      scratchDouble.reads[0]?.control.resolve({ status: "absent" })
    })

    // Private edit + save dialog note/date choice before opening history.
    await user.click(main().getByRole("button", { name: /Edit / }))
    const editDialog = await screen.findByRole("dialog")
    const titleInput = within(editDialog).getByRole("textbox", {
      name: /Title/i,
    })
    await user.clear(titleInput)
    await user.type(titleInput, "Carys unfinished edit")
    await user.click(within(editDialog).getByRole("button", { name: "Done" }))
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(1)
    })
    act(() => {
      scratchDouble.writes[0]?.control.resolve(
        written(SCRATCH_TEST_VERSION_1, SCRATCH_TEST_TIME_1),
      )
    })
    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const saveDialog = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    await user.type(
      within(saveDialog).getByRole("textbox", {
        name: "Note for version history (optional)",
      }),
      "Carys note in progress",
    )
    await user.click(
      within(saveDialog).getByRole("checkbox", {
        name: "Mark as updated today",
      }),
    )
    await user.click(within(saveDialog).getByRole("button", { name: "Cancel" }))

    // Open Snapshots, switch to Published versions, scroll and pick November.
    await user.click(main().getByRole("button", { name: "Snapshots" }))
    const firstPanel = await screen.findByRole("dialog", { name: "Snapshots" })
    await user.click(
      within(firstPanel).getByRole("button", { name: "Published versions" }),
    )
    const novLink = await within(firstPanel).findByRole("link", {
      name: /^18 November 2026, 14:20/,
    })
    requireElement(
      firstPanel.querySelector('[data-slot="dialog-body"]'),
      "first panel body",
    ).scrollTop = 140
    await user.click(novLink)
    await main().findByRole("region", { name: "Earlier version" })

    // Co-lead republishes 14 December while Carys reads November.
    activePublishedId = SNAP_DEC_14
    repository.coLead((roadmaps) => {
      const target = roadmaps.find((each) => each.id === "nhs-wales-app")
      if (target) {
        target.draftStatus = {
          latestSnapshotId: SNAP_DEC_14,
          publication: {
            snapshotId: SNAP_DEC_14,
            publishedAt: "2026-12-15T12:00:00Z",
          },
          hasUnpublishedChanges: false,
        }
      }
    })

    // Reopen Snapshots: filter, scroll and selection stay while Published moves to 14 December.
    await user.click(main().getByRole("button", { name: "Snapshots" }))
    const reopened = await screen.findByRole("dialog", { name: "Snapshots" })
    expect(
      within(reopened).getByRole("button", { name: "Published versions" }),
    ).toHaveAttribute("aria-pressed", "true")
    await waitFor(() => {
      expect(
        requireElement(
          reopened.querySelector('[data-slot="dialog-body"]'),
          "reopened body",
        ).scrollTop,
      ).toBe(140)
    })
    await waitFor(() => {
      const items = within(reopened).getAllByRole("listitem")
      expect(items[0]).toHaveTextContent("14 December 2026, 09:35")
      expect(items[0]).toHaveTextContent("Published")
      expect(items[2]).toHaveTextContent("Viewing")
    })
    expect(
      queryClient.getQueryData(roadmapKeysFor("dhcw").items("nhs-wales-app")),
    ).toEqual([DRAFT_ITEM])

    // Return to shared draft restores private edit, save inputs, scroll and Snapshots focus.
    await user.click(within(reopened).getByRole("button", { name: "Done" }))
    scrollToSpy.mockClear()
    await user.click(main().getByRole("link", { name: "Back to shared draft" }))

    expect(
      await (
        await findMain()
      ).findByRole("heading", { level: 3, name: "Carys unfinished edit" }),
    ).toBeInTheDocument()
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 215, behavior: "instant" })
    await waitFor(() => {
      expect(main().getByRole("button", { name: "Snapshots" })).toHaveFocus()
    })
    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const restoredSave = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    expect(
      within(restoredSave).getByRole("textbox", {
        name: "Note for version history (optional)",
      }),
    ).toHaveValue("Carys note in progress")
    expect(
      within(restoredSave).getByRole("checkbox", {
        name: "Mark as updated today",
      }),
    ).toBeChecked()
    await user.click(
      within(restoredSave).getByRole("button", { name: "Cancel" }),
    )

    // Navigating to another roadmap clears the remembered filter.
    await user.click(screen.getByRole("button", { name: /^Menu\b/ }))
    await user.click(await screen.findByRole("link", { name: /Other App/ }))
    await (
      await findMain()
    ).findByRole("heading", { level: 1, name: "Other App" })
    expect(
      heldState.draftSession.readHistoryFilter("dhcw", "nhs-wales-app"),
    ).toBe("all")
  })

  it("reconciles cached snapshot history on More -> Refresh without touching draft items cache", async () => {
    const user = userEvent.setup()
    const repo = makeRepo({
      list: () =>
        Promise.resolve({
          status: "loaded",
          page: {
            snapshots: [
              makeMetadata({
                id: SNAP_DEC_14,
                revision: 6,
                createdAt: new Date(2026, 11, 14, 9, 35, 0).toISOString(),
                isLatestDraft: true,
              }),
            ],
            nextBeforeRevision: null,
          },
        }),
    })
    const session = createTestApiSession()
    const { queryClient } = await renderWithProviders({
      path: "/dhcw/roadmaps/nhs-wales-app",
      authMode: "api",
      authState: apiConnected(session),
      roadmaps: [makeRoadmap()],
      roadmapItems: { "nhs-wales-app": [DRAFT_ITEM] },
      snapshotsRepositoryFor: () => repo,
    })

    await user.click(await main().findByRole("button", { name: "Snapshots" }))
    const dialog = await screen.findByRole("dialog", { name: "Snapshots" })
    await within(dialog).findByRole("list", { name: "Snapshots" })
    await user.click(within(dialog).getByRole("button", { name: "Done" }))

    const listKey = snapshotKeysFor(session.personId, "dhcw").list(
      "nhs-wales-app",
      "all",
    )
    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(false)

    await user.click(main().getByRole("button", { name: "More" }))
    await user.click(await screen.findByRole("menuitem", { name: "Refresh" }))

    await waitFor(() => {
      expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true)
    })
    expect(
      queryClient.getQueryData(roadmapKeysFor("dhcw").items("nhs-wales-app")),
    ).toEqual([DRAFT_ITEM])
  })
})
