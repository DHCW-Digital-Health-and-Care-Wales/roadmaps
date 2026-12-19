import { act, cleanup, screen, waitFor, within } from "@testing-library/react"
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

describe("SnapshotHistoryPanel (STY-188 S1, S6, S7, S8)", () => {
  it("opens Snapshots from the draft header for read-only and unpublished roadmaps, shows save times with collision precision, authors, notes and markers, paginates with Load older snapshots and focuses the first appended date (S1, D2, D12, D15)", async () => {
    const user = userEvent.setup()
    const calls: ListSnapshotsOptions[] = []
    // Two snapshots in the same local minute must disambiguate with seconds, never fake version numbers.
    const page1Snapshots: RoadmapSnapshotMetadata[] = [
      makeMetadata({
        id: SNAP_DEC_14,
        revision: 15,
        createdAt: new Date(2026, 11, 14, 9, 35, 42).toISOString(),
        author: { kind: "person", displayName: "Carys Evans" },
        note: "Clarified outpatient reminders",
        isLatestDraft: true,
        isPublished: false,
      }),
      makeMetadata({
        id: "019b0000-0000-7000-8000-000000001014",
        revision: 14,
        createdAt: new Date(2026, 11, 14, 9, 35, 11).toISOString(),
        author: { kind: "system", displayName: null },
        note: null,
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
        if (opts.beforeRevision === undefined) {
          return Promise.resolve({
            status: "loaded",
            page: { snapshots: page1Snapshots, nextBeforeRevision: 11 },
          })
        }
        return Promise.resolve({
          status: "loaded",
          page: { snapshots: page2Snapshots, nextBeforeRevision: null },
        })
      },
    })

    // Viewer (read-only) on published roadmap opens Snapshots cleanly.
    await renderWithProviders({
      path: "/dhcw/roadmaps/nhs-wales-app",
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [makeRoadmap({ canEdit: false, canPublish: false })],
      roadmapItems: { "nhs-wales-app": [DRAFT_ITEM] },
      snapshotsRepositoryFor: () => repo,
    })

    const trigger = await main().findByRole("button", { name: "Snapshots" })
    await user.click(trigger)

    const dialog = await screen.findByRole("dialog", { name: "Snapshots" })
    const list = await within(dialog).findByRole("list", { name: "Snapshots" })
    expect(within(list).getAllByRole("listitem")).toHaveLength(4)

    // Colliding minute timestamps expand to seconds; distinct timestamps stay minute precision.
    expect(
      within(list).getByRole("link", { name: /^14 December 2026, 09:35:42/ }),
    ).toBeInTheDocument()
    expect(
      within(list).getByRole("link", { name: /^14 December 2026, 09:35:11/ }),
    ).toBeInTheDocument()
    expect(
      within(list).getByRole("link", { name: /^10 December 2026, 11:05\b/ }),
    ).toBeInTheDocument()
    // Never fabricates contiguous "Version 1, 2, 3" numbers.
    expect(list.textContent).not.toMatch(/version\s+\d/i)

    // Localised authors, save notes, last published date, and active markers.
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

    // Pagination appends using beforeRevision = nextBeforeRevision and focuses first appended date.
    const loadOlder = within(dialog).getByRole("button", {
      name: "Load older snapshots",
    })
    await user.click(loadOlder)

    await waitFor(() => {
      expect(within(list).getAllByRole("listitem")).toHaveLength(6)
    })
    expect(calls).toEqual([
      expect.objectContaining({
        filter: "all",
        limit: 10,
        beforeRevision: undefined,
      }),
      expect.objectContaining({
        filter: "all",
        limit: 10,
        beforeRevision: 11,
      }),
    ])
    const firstAppendedLink = within(list).getByRole("link", {
      name: /^18 November 2026, 14:20/,
    })
    await waitFor(() => {
      expect(firstAppendedLink).toHaveFocus()
    })
    expect(
      within(dialog).getByText("Loaded 2 older snapshots."),
    ).toBeInTheDocument()
    expect(
      within(dialog).queryByRole("button", { name: "Load older snapshots" }),
    ).toBeNull()

    // Closing the panel returns focus to the Snapshots trigger.
    await user.click(within(dialog).getByRole("button", { name: "Done" }))
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Snapshots" })).toBeNull()
    })
    await expectOpeningFocus(() =>
      main().getByRole("button", { name: "Snapshots" }),
    )
  })

  it("shows zero snapshot UI in Google Sheets mode on both published and unpublished roadmaps (S1)", async () => {
    const sheetsPublished = createTestRoadmap("producta", "Product A", {
      published: true,
      canEdit: true,
      canPublish: true,
    })
    const sheetsUnpublished = createTestRoadmap("productb", "Product B", {
      published: false,
      canEdit: true,
      canPublish: true,
    })

    await renderWithProviders({
      path: "/roadmaps/producta",
      authMode: "sheets",
      authState: connected,
      roadmaps: [sheetsPublished, sheetsUnpublished],
      roadmapItems: { producta: [DRAFT_ITEM], productb: [DRAFT_ITEM] },
    })
    await main().findByRole("heading", { level: 1, name: "Product A" })
    expect(main().queryByRole("button", { name: "Snapshots" })).toBeNull()
    expect(
      main().queryByRole("link", { name: "View published version" }),
    ).toBeNull()

    cleanup()
    await renderWithProviders({
      path: "/roadmaps/productb",
      authMode: "sheets",
      authState: connected,
      roadmaps: [sheetsPublished, sheetsUnpublished],
      roadmapItems: { producta: [DRAFT_ITEM], productb: [DRAFT_ITEM] },
    })
    expect(
      await screen.findByRole("button", { name: "Publish roadmap" }),
    ).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Snapshots" })).toBeNull()
  })

  it("handles Published versions server filter, never-published selection notice, never-published roadmap empty state, and D13 off-page linked viewing cue without auto-fetching (S7, D13)", async () => {
    const user = userEvent.setup()
    const calls: ListSnapshotsOptions[] = []
    // November was republished after December, so November appears once ahead of December.
    const novMeta = makeMetadata({
      id: SNAP_NOV_18,
      revision: 2,
      createdAt: new Date(2026, 10, 18, 14, 20, 0).toISOString(),
      note: "November release republished",
      isPublished: true,
      lastPublishedAt: "2026-12-15T10:00:00Z",
    })
    const decMeta = makeMetadata({
      id: SNAP_DEC_10,
      revision: 5,
      createdAt: new Date(2026, 11, 10, 11, 5, 0).toISOString(),
      note: "December release",
      isPublished: false,
      lastPublishedAt: "2026-12-10T11:10:00Z",
    })
    const neverPublishedMeta = makeMetadata({
      id: SNAP_DEC_14,
      revision: 6,
      createdAt: new Date(2026, 11, 14, 9, 35, 0).toISOString(),
      note: "Interim draft never published",
      isLatestDraft: true,
      isPublished: false,
      lastPublishedAt: null,
    })
    const olderMeta = makeMetadata({
      id: SNAP_OCT_14,
      revision: 1,
      createdAt: new Date(2026, 9, 14, 10, 15, 0).toISOString(),
      note: "October original version",
      isPublished: false,
      lastPublishedAt: "2026-10-14T10:20:00Z",
    })

    const roadmap = makeRoadmap({
      draftStatus: {
        latestSnapshotId: SNAP_DEC_14,
        publication: {
          snapshotId: SNAP_NOV_18,
          publishedAt: "2026-12-15T10:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    })

    const repo = makeRepo({
      details: new Map<string, ReadSnapshotOutcome>([
        [
          SNAP_DEC_14,
          { status: "loaded", snapshot: makeDetail(neverPublishedMeta) },
        ],
        [SNAP_OCT_14, { status: "loaded", snapshot: makeDetail(olderMeta) }],
      ]),
      list: (opts = {}) => {
        calls.push(opts)
        if (opts.filter === "published") {
          if (opts.beforeRevision === undefined) {
            return Promise.resolve({
              status: "loaded",
              page: { snapshots: [novMeta, decMeta], nextBeforeRevision: 9 },
            })
          }
          return Promise.resolve({
            status: "loaded",
            page: { snapshots: [olderMeta], nextBeforeRevision: null },
          })
        }
        if (opts.beforeRevision === undefined) {
          return Promise.resolve({
            status: "loaded",
            page: {
              snapshots: [neverPublishedMeta, decMeta, novMeta],
              nextBeforeRevision: 2,
            },
          })
        }
        return Promise.resolve({
          status: "loaded",
          page: { snapshots: [olderMeta], nextBeforeRevision: null },
        })
      },
    })

    // 1) Viewing never-published latest draft -> open Snapshots -> switch to Published versions.
    await renderWithProviders({
      path: `/dhcw/roadmaps/nhs-wales-app/snapshots/${SNAP_DEC_14}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [roadmap],
      snapshotsRepositoryFor: () => repo,
    })

    await main().findByRole("region", { name: "Latest draft" })
    await user.click(main().getByRole("button", { name: "Snapshots" }))
    const dialog = await screen.findByRole("dialog", { name: "Snapshots" })

    // Reopening focuses the Viewing row when present on the loaded page.
    await expectOpeningFocus(() =>
      requireElement(
        within(dialog).getByText("14 December 2026, 09:35").closest("strong"),
        "viewing row strong",
      ),
    )

    // Switch to Published versions.
    await user.click(
      within(dialog).getByRole("button", { name: "Published versions" }),
    )
    const list = await within(dialog).findByRole("list", { name: "Snapshots" })
    const items = within(list).getAllByRole("listitem")
    expect(items).toHaveLength(2)
    // November appears first (republished more recently than December) and ONLY November has Published badge.
    const firstItem = requireElement(items[0] ?? null, "first published row")
    const secondItem = requireElement(items[1] ?? null, "second published row")
    expect(firstItem).toHaveTextContent("18 November 2026, 14:20")
    expect(firstItem).toHaveTextContent("Published")
    expect(firstItem).toHaveTextContent("Last published 15 December 2026")
    expect(secondItem).toHaveTextContent("10 December 2026, 11:05")
    expect(within(secondItem).queryByText("Published")).toBeNull()
    expect(secondItem).toHaveTextContent("Last published 10 December 2026")

    // Never-published selection stays open behind the panel, explained with Show all snapshots.
    expect(
      within(dialog).getByText(
        "The version saved on 14 December 2026, 09:35 hasn't been published, so it isn't listed here.",
      ),
    ).toBeInTheDocument()
    expect(
      main().getByRole("region", { name: "Latest draft" }),
    ).toBeInTheDocument()

    // Clicking Show all snapshots switches back to All snapshots without losing focus inside panel.
    await user.click(
      within(dialog).getByRole("button", { name: "Show all snapshots" }),
    )
    await waitFor(() => {
      expect(
        within(dialog).getByRole("button", { name: "All snapshots" }),
      ).toHaveAttribute("aria-pressed", "true")
    })
    expect(dialog.contains(document.activeElement)).toBe(true)

    // 2) Cold visit to an older matching version beyond page 1 (D13): heading names it, zero auto-fetch!
    await user.click(within(dialog).getByRole("button", { name: "Done" }))
    cleanup()
    const callsBeforeCold = calls.length
    const coldRender = await renderWithProviders({
      path: `/dhcw/roadmaps/nhs-wales-app/snapshots/${SNAP_OCT_14}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [roadmap],
      snapshotsRepositoryFor: () => repo,
    })
    await within(coldRender.container).findByRole("region", {
      name: "Earlier version",
    })
    await user.click(
      within(coldRender.container).getByRole("button", { name: "Snapshots" }),
    )
    const coldDialog = await screen.findByRole("dialog", { name: "Snapshots" })
    expect(
      await within(coldDialog).findByText(
        "Viewing 14 October 2026, 10:15 — load older snapshots to reach it in this list.",
      ),
    ).toBeInTheDocument()
    // Exactly one page requested (never auto-fetches page 2 to locate the linked row).
    expect(calls.length).toBe(callsBeforeCold + 1)

    // Once the user loads older snapshots and reaches October, heading cue clears and row shows Viewing.
    await user.click(
      within(coldDialog).getByRole("button", { name: "Load older snapshots" }),
    )
    await waitFor(() => {
      expect(
        within(coldDialog).queryByText(/load older snapshots to reach it/),
      ).toBeNull()
    })
    const viewingRow = coldDialog.querySelector(
      '[data-slot="snapshot-row-viewing"]',
    )
    expect(viewingRow).not.toBeNull()
    expect(viewingRow).toHaveTextContent("14 October 2026, 10:15")
    expect(viewingRow).toHaveTextContent("Viewing")
  })

  it("explains when nothing has ever been published in Published versions and offers Show all snapshots (S7)", async () => {
    const user = userEvent.setup()
    const unpublishedRoadmap = makeRoadmap({
      id: "ndr",
      title: { en: "National Data Resource", cy: "" },
      published: false,
      draftStatus: {
        latestSnapshotId: SNAP_OCT_14,
        publication: null,
        hasUnpublishedChanges: false,
      },
    })
    const onlyDraft = makeMetadata({
      id: SNAP_OCT_14,
      revision: 1,
      isLatestDraft: true,
      isPublished: false,
      lastPublishedAt: null,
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

    // Open from unpublished 3A4 draft header, then also test from the never-published snapshot itself.
    await renderWithProviders({
      path: `/dhcw/roadmaps/ndr/snapshots/${SNAP_OCT_14}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [unpublishedRoadmap],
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
    // Should NOT show the duplicate never-published-selection alert when nothing was ever published.
    expect(
      within(dialog).queryByText(/hasn't been published, so it isn't listed/),
    ).toBeNull()

    await user.click(
      within(dialog).getByRole("button", { name: "Show all snapshots" }),
    )
    expect(
      await within(dialog).findByRole("list", { name: "Snapshots" }),
    ).toBeInTheDocument()
  })

  it("covers 3L1 loading, 3L2 initial failure Retry, 3L3 older-page Retry keeping loaded rows, non-disclosing not-found, and 3R3 expired-session retention (S6)", async () => {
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
    let page2Calls = 0
    let failPage1 = false
    let failPage2 = true

    const repo = makeRepo({
      list: (opts = {}) => {
        if (opts.filter === "published") {
          return Promise.resolve({ status: "not-found" })
        }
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
        page2Calls += 1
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

    // 3L1 loading announcement.
    expect(
      await within(dialog).findByText("Loading snapshots…"),
    ).toBeInTheDocument()

    // 3L2 initial failure -> Retry loads page 1.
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

    // 3L3 older page failure keeps page 1 visible and Retry only repeats page 2.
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
    const appendedLink = await within(dialog).findByRole("link", {
      name: /^18 November 2026, 14:20/,
    })
    await waitFor(() => {
      expect(appendedLink).toHaveFocus()
    })
    expect(page1Calls).toBe(page1CallsBeforeMore)
    expect(page2Calls).toBeGreaterThanOrEqual(2)

    // Non-disclosing 404/403 not-found shows calm message with zero Retry.
    await user.click(
      within(dialog).getByRole("button", { name: "Published versions" }),
    )
    expect(
      await within(dialog).findByText(
        "Snapshot history isn't available for this roadmap.",
      ),
    ).toBeInTheDocument()
    expect(within(dialog).queryByRole("button", { name: "Retry" })).toBeNull()

    // 3R3 expired session keeps already-loaded rows visible with Sign in again.
    await user.click(
      within(dialog).getByRole("button", { name: "All snapshots" }),
    )
    expect(
      await within(dialog).findByRole("link", {
        name: /^14 December 2026, 09:35/,
      }),
    ).toBeInTheDocument()
    act(() => {
      rendered.authClient.reportUnauthenticated()
    })
    expect(
      await within(dialog).findByText("Your session has expired"),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByText("Sign in again to load snapshot history."),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole("link", { name: /^14 December 2026, 09:35/ }),
    ).toBeInTheDocument()
  })

  it("wires 3R2 unreadable Choose another version to open the history panel directly and uses cached date only when already known (D15, S6)", async () => {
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

    // Cold visit to unreadable snapshot: does NOT fetch list just to learn a date.
    await renderWithProviders({
      path: `/dhcw/roadmaps/nhs-wales-app/snapshots/${SNAP_UNREADABLE}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [makeRoadmap()],
      snapshotsRepositoryFor: () => repo,
    })
    expect(
      await main().findByRole("heading", {
        level: 1,
        name: "This saved version can't be read",
      }),
    ).toBeInTheDocument()
    expect(
      main().getByText(
        "This saved version can't be opened in its current format. Choose another version or return to the shared draft.",
      ),
    ).toBeInTheDocument()
    expect(listCalls).toBe(0)

    // Choose another version opens the history panel directly and lets the user pick a valid snapshot.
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

    // Now that history IS cached, reopening the unreadable snapshot from history shows its known date!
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

  it("renders complete natural Welsh (cy) copy while preserving original English save notes (S6, D12)", async () => {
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
    const repo = makeRepo({
      list: () =>
        Promise.resolve({
          status: "loaded",
          page: { snapshots: [row], nextBeforeRevision: null },
        }),
    })

    await renderWithProviders({
      path: "/dhcw/roadmaps/nhs-wales-app",
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [makeRoadmap()],
      roadmapItems: { "nhs-wales-app": [DRAFT_ITEM] },
      language: "cy",
      snapshotsRepositoryFor: () => repo,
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
    expect(
      within(dialog).getByRole("button", { name: "Wedi gorffen" }),
    ).toBeInTheDocument()
  })

  it("preserves Carys's private edits, save note, date choice, filter, selection, scroll and return focus across draft -> history -> co-lead republish -> reopen -> return, and resets filter on roadmap change (S8, D13, D14)", async () => {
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
        note: "Rhys November version",
        isPublished: activePublishedId === SNAP_NOV_18,
        lastPublishedAt: "2026-11-18T14:25:00Z",
      })

    const roadmap = makeRoadmap()
    const otherRoadmap = createTestRoadmap("other-app", "Other App", {
      itemsLocation: "c0ffee00-0000-4000-8000-000000000011",
      published: false,
      draftStatus: {
        latestSnapshotId: SNAP_OCT_14,
        publication: null,
        hasUnpublishedChanges: false,
      },
    })
    const scratchDouble = createControlledScratchRepository()
    const repository = createInMemoryRoadmapRepository(
      [roadmap, otherRoadmap],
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

    // Carys makes a private edit, enters a save note and ticks Mark as updated today.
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
    await waitFor(() => {
      expect(
        main().getByText(/Saved privately · \d{2}:\d{2}/),
      ).toBeInTheDocument()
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
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Save to shared draft?" }),
      ).toBeNull()
    })

    // Open Snapshots from draft, switch to Published versions, scroll body, and pick November.
    await user.click(main().getByRole("button", { name: "Snapshots" }))
    const firstPanel = await screen.findByRole("dialog", { name: "Snapshots" })
    await user.click(
      within(firstPanel).getByRole("button", { name: "Published versions" }),
    )
    const novLink = await within(firstPanel).findByRole("link", {
      name: /^18 November 2026, 14:20/,
    })
    const body = requireElement(
      firstPanel.querySelector('[data-slot="dialog-body"]'),
      "first history panel body",
    )
    body.scrollTop = 140
    await user.click(novLink)

    await main().findByRole("region", { name: "Earlier version" })
    expect(main().getByText("November saved item")).toBeInTheDocument()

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

    // Carys reopens Snapshots: filter stays Published versions, selection stays November,
    // scroll position is restored, and 14 December now carries the Published marker!
    await user.click(main().getByRole("button", { name: "Snapshots" }))
    const reopenedPanel = await screen.findByRole("dialog", {
      name: "Snapshots",
    })
    expect(
      within(reopenedPanel).getByRole("button", { name: "Published versions" }),
    ).toHaveAttribute("aria-pressed", "true")
    const reopenedBody = requireElement(
      reopenedPanel.querySelector('[data-slot="dialog-body"]'),
      "reopened history panel body",
    )
    await waitFor(() => {
      expect(reopenedBody.scrollTop).toBe(140)
    })
    await waitFor(() => {
      const items = within(reopenedPanel).getAllByRole("listitem")
      expect(items[0]).toHaveTextContent("14 December 2026, 09:35")
      expect(items[0]).toHaveTextContent("Published")
      expect(items[2]).toHaveTextContent("18 November 2026, 14:20")
      expect(items[2]).toHaveTextContent("Viewing")
    })

    // Draft cache was never overwritten by snapshot history queries.
    expect(
      queryClient.getQueryData(roadmapKeysFor("dhcw").items("nhs-wales-app")),
    ).toEqual([DRAFT_ITEM])
    expect(
      queryClient.getQueryData(
        snapshotKeysFor(session.personId, "dhcw").list(
          "nhs-wales-app",
          "published",
        ),
      ),
    ).toBeDefined()

    // Close panel and return to shared draft: edits, note, date, scroll and Snapshots focus restored!
    await user.click(
      within(reopenedPanel).getByRole("button", { name: "Done" }),
    )
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Snapshots" })).toBeNull()
    })
    scrollToSpy.mockClear()
    await user.click(main().getByRole("link", { name: "Back to shared draft" }))

    expect(
      await (
        await findMain()
      ).findByRole("heading", { level: 3, name: "Carys unfinished edit" }),
    ).toBeInTheDocument()
    expect(scrollToSpy).toHaveBeenCalledWith({
      top: 215,
      behavior: "instant",
    })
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

    // Navigating away to another roadmap resets the previous roadmap's remembered filter (D13).
    expect(
      heldState.draftSession.readHistoryFilter("dhcw", "nhs-wales-app"),
    ).toBe("published")
    await user.click(screen.getByRole("button", { name: /^Menu\b/ }))
    await user.click(await screen.findByRole("link", { name: /Other App/ }))
    await (
      await findMain()
    ).findByRole("heading", { level: 1, name: "Other App" })
    expect(
      heldState.draftSession.readHistoryFilter("dhcw", "nhs-wales-app"),
    ).toBe("all")
  })

  it("reconciles cached snapshot history on More -> Refresh without touching draft items cache (S8, D14)", async () => {
    const user = userEvent.setup()
    let listReads = 0
    const repo = makeRepo({
      list: () => {
        listReads += 1
        return Promise.resolve({
          status: "loaded",
          page: {
            snapshots: [
              makeMetadata({
                id: SNAP_DEC_14,
                revision: 6,
                createdAt: new Date(2026, 11, 14, 9, 35, 0).toISOString(),
                note: `Refresh read ${String(listReads)}`,
                isLatestDraft: true,
              }),
            ],
            nextBeforeRevision: null,
          },
        })
      },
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
    expect(
      await within(dialog).findByText("Refresh read 1"),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole("button", { name: "Done" }))
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Snapshots" })).toBeNull()
    })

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
