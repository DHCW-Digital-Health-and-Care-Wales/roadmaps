import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapSnapshotDetail } from "@/domain/roadmap/roadmap-snapshot"
import type {
  ListSnapshotsOptions,
  ListSnapshotsOutcome,
  ReadSnapshotOutcome,
  RoadmapSnapshotsRepository,
} from "@/domain/roadmap/roadmap-snapshots-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import {
  assignmentsOf,
  createTestAssignmentsRepository,
} from "@/features/assignments/testing/test-assignments"
import { AppError } from "@/lib/errors"
import { TABLET_WIDTH, WIDER_THAN_A_PHONE } from "@/lib/use-media-query"
import { deferred } from "@/test/deferred"
import { matchMediaQueries } from "@/test/media-query"
import { renderWithProviders } from "@/test/render-with-providers"

import { editRoadmap } from "../editing/pending-changes"
import {
  createControlledScratchRepository,
  saved,
  SCRATCH_TEST_TIME_1,
  SCRATCH_TEST_VERSION_1,
  written,
} from "../editing/testing/controlled-scratch-repository"
import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { snapshotKeysFor } from "../hooks/snapshot-queries"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { createInMemorySnapshotsRepository } from "../testing/in-memory-snapshots-repository"

const SNAP_V1 = "019b0000-0000-7000-8000-000000001001"
const SNAP_V2 = "019b0000-0000-7000-8000-000000001002"
const ROADMAP_UUID = "c0ffee00-0000-4000-8000-000000000010"

const SAVED_ITEM = createTestRoadmapItem("Old reminder wording", {
  id: "019b0000-0000-7000-8000-000000002001",
  placement: "now",
  phase: { en: "Beta", cy: "Beta" },
  organisationIds: ["019b0000-0000-7000-8000-000000004099"],
  tags: [
    {
      id: "019b0000-0000-7000-8000-000000003099",
      en: "Retired Tag",
      cy: "",
    },
  ],
})

const DRAFT_ITEM = createTestRoadmapItem("New reminder wording in draft", {
  id: "019b0000-0000-7000-8000-000000002001",
  placement: "now",
  phase: { en: "Live", cy: "Byw" },
})

const ROADMAP = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
  itemsLocation: ROADMAP_UUID,
  published: true,
  canEdit: true,
  canPublish: true,
  productLead: "Current Draft Lead",
  lastUpdated: "2026-12-14",
  draftStatus: {
    latestSnapshotId: SNAP_V2,
    publication: {
      snapshotId: SNAP_V1,
      publishedAt: "2026-12-10T09:00:00Z",
    },
    hasUnpublishedChanges: true,
  },
})

function makeSnapshotDetail(
  overrides: Partial<RoadmapSnapshotDetail> = {},
): RoadmapSnapshotDetail {
  return {
    id: SNAP_V1,
    revision: 2,
    kind: "save",
    createdAt: new Date(2026, 10, 18, 14, 20, 0).toISOString(),
    author: { kind: "person", displayName: "Rhys Pritchard" },
    note: "Added autumn prescription tracking items",
    isPublished: true,
    isLatestDraft: false,
    lastPublishedAt: "2026-12-10T09:00:00Z",
    roadmap: {
      id: "nhs-wales-app",
      shortName: "NHS Wales App",
      title: { en: "NHS Wales App", cy: "Ap GIG Cymru" },
      statusLabel: { en: "Beta", cy: "Beta" },
      productLead: "Saved Citizen Services team",
      lastUpdated: "2026-11-18",
      vision: { en: "Saved vision text", cy: "" },
      serviceDescription: null,
      family: { en: "Citizen Services", cy: "Gwasanaethau Dinasyddion" },
      familyId: "019b0000-0000-7000-8000-000000000101",
      colour: "#7c2855",
      category: { en: "Public facing", cy: "Ar gyfer y cyhoedd" },
      categoryId: "019b0000-0000-7000-8000-000000000201",
    },
    items: [SAVED_ITEM],
    organisations: [
      {
        id: "019b0000-0000-7000-8000-000000004099",
        abbreviation: { en: "OLDHB", cy: "" },
        shortName: { en: "Retired Board", cy: "" },
        name: { en: "Retired Health Board", cy: "Bwrdd Iechyd wedi Ymddeol" },
        national: false,
        retiredAt: "2026-12-01T09:00:00Z",
      },
    ],
    ...overrides,
  }
}

function makeSnapshotsRepo(
  handler: (snapshotId: string) => Promise<ReadSnapshotOutcome>,
  listHandler: (
    options?: ListSnapshotsOptions,
  ) => Promise<ListSnapshotsOutcome> = () =>
    Promise.resolve({
      status: "loaded",
      page: { snapshots: [], nextBeforeRevision: null },
    }),
): RoadmapSnapshotsRepository {
  return {
    ...createInMemorySnapshotsRepository({ snapshots: [] }),
    getSnapshot: (_roadmap, snapshotId) => handler(snapshotId),
    listSnapshots: (_roadmap, options) => listHandler(options),
  }
}

function main() {
  return within(screen.getByRole("main"))
}

async function findMain() {
  return within(await screen.findByRole("main"))
}

function pinnedHeader(): HTMLElement {
  const header = screen
    .getByRole("main")
    .querySelector<HTMLElement>('[data-slot="snapshot-sticky-header"]')
  expect(header).not.toBeNull()
  if (!header) throw new Error("Missing snapshot-sticky-header")
  return header
}

function expectOutsidePinnedHeader(element: Element) {
  expect(pinnedHeader().contains(element)).toBe(false)
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe("RoadmapSnapshotPage (STY-229 S2, S6, S8)", () => {
  it("renders F · Framed paper for an older published snapshot with zero edit or scratch controls even for an assigned lead with pending edits", async () => {
    const snap = makeSnapshotDetail()
    const repo = makeSnapshotsRepo(() =>
      Promise.resolve({ status: "loaded", snapshot: snap }),
    )
    const assignments = createTestAssignmentsRepository([
      assignmentsOf(ROADMAP, [
        { personId: "person-1", displayName: "Rhys Pritchard" },
      ]),
    ])
    const rendered = await renderWithProviders({
      path: `/dhcw/roadmaps/${ROADMAP.id}/snapshots/${SNAP_V1}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [ROADMAP],
      roadmapItems: { [ROADMAP.id]: [DRAFT_ITEM] },
      assignmentsRepositoryFor: () => assignments.repository,
      snapshotsRepositoryFor: () => repo,
    })

    // Seed pending draft edits and pending placement order to confirm zero pending overlays appear on the snapshot.
    act(() => {
      rendered.heldState.pendingChanges
        .storeFor("dhcw")
        .update(ROADMAP.id, () => ({
          ...editRoadmap(NO_CHANGES, ROADMAP, { title: "Private draft title" }),
          orders: [
            {
              placement: "now",
              base: [{ id: "item-draft" }],
              items: [{ id: "item-draft" }],
            },
          ],
        }))
    })

    const banner = await main().findByRole("region", {
      name: "Published version",
    })
    expect(banner).toBeInTheDocument()
    await waitFor(() => {
      expect(banner).toHaveFocus()
    })

    expect(
      screen
        .getByRole("main")
        .querySelector('[data-slot="framed-paper-snapshot"]'),
    ).not.toBeNull()
    expect(main().getByText("18 November 2026, 14:20")).toBeInTheDocument()
    expect(main().getByText("Saved by Rhys Pritchard")).toBeInTheDocument()
    expect(
      main().getByText("Added autumn prescription tracking items"),
    ).toBeInTheDocument()
    expect(
      main().getByText("Last published 10 December 2026"),
    ).toBeInTheDocument()
    expect(
      main().getByText("Public product lead: Saved Citizen Services team"),
    ).toBeInTheDocument()
    expect(main().getByText("Updated 18 November 2026")).toBeInTheDocument()
    expect(main().getByText("Old reminder wording")).toBeInTheDocument()
    expect(main().getByText("Retired Board")).toBeInTheDocument()
    expect(main().getByText("Retired Tag")).toBeInTheDocument()

    // Strictly read-only: zero draft content, zero edit/publish/scratch controls, zero pending overlays.
    expect(main().queryByText("New reminder wording in draft")).toBeNull()
    expect(main().queryByText("Private draft title")).toBeNull()
    expect(main().queryByText("Order changed")).toBeNull()
    expect(main().queryByRole("button", { name: "Add an item" })).toBeNull()
    expect(main().queryByRole("button", { name: /Edit / })).toBeNull()
    expect(main().queryByRole("button", { name: /Move / })).toBeNull()
    expect(main().queryByRole("button", { name: /Remove / })).toBeNull()
    expect(
      main().queryByRole("button", { name: "Save to shared draft" }),
    ).toBeNull()
    expect(main().queryByRole("button", { name: "Publish roadmap" })).toBeNull()
    expect(
      main().getByRole("link", { name: "Back to shared draft" }),
    ).toBeInTheDocument()
    expect(
      main().getByRole("button", { name: "Copy link to this saved version" }),
    ).toBeInTheDocument()

    // S4 (D5): title, Refresh, product details, assigned leads and jump controls sit outside snapshot-sticky-header.
    expect(pinnedHeader().contains(banner)).toBe(true)
    expectOutsidePinnedHeader(
      main().getByRole("heading", { level: 1, name: "NHS Wales App" }),
    )
    expectOutsidePinnedHeader(main().getByRole("button", { name: "Refresh" }))
    expectOutsidePinnedHeader(
      main().getByText("Public product lead: Saved Citizen Services team"),
    )
    expectOutsidePinnedHeader(
      await main().findByRole("group", { name: "Assigned leads" }),
    )
    expectOutsidePinnedHeader(main().getByRole("button", { name: /Jump to/ }))
    expectOutsidePinnedHeader(
      main().getByRole("button", { name: "Compact view" }),
    )
  })

  it("places tablet/desktop PlacementLinks outside snapshot-sticky-header with zero navigation menu button (STY-250 S4)", async () => {
    matchMediaQueries(TABLET_WIDTH)
    const snap = makeSnapshotDetail()
    await renderWithProviders({
      path: `/dhcw/roadmaps/${ROADMAP.id}/snapshots/${SNAP_V1}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [ROADMAP],
      snapshotsRepositoryFor: () =>
        makeSnapshotsRepo(() =>
          Promise.resolve({ status: "loaded", snapshot: snap }),
        ),
    })

    await main().findByRole("region", { name: "Published version" })
    const placementNav = main().getByRole("navigation", {
      name: "Horizons and sections",
    })
    expect(placementNav).toBeInTheDocument()
    expectOutsidePinnedHeader(placementNav)
    expect(
      within(pinnedHeader()).queryByRole("button", { name: /^Menu\b/ }),
    ).toBeNull()
  })

  it.each([
    {
      label: "published latest draft (isPublished && isLatestDraft)",
      snapshotOverrides: {
        id: SNAP_V2,
        isPublished: true,
        isLatestDraft: true,
        lastPublishedAt: "2026-12-14T09:00:00Z",
        note: null,
        author: { kind: "system" as const, displayName: null },
      },
      draftStatus: {
        latestSnapshotId: SNAP_V2,
        publication: {
          snapshotId: SNAP_V2,
          publishedAt: "2026-12-14T09:00:00Z",
        },
        hasUnpublishedChanges: false,
      },
      expectedHeading: "Published version",
      absentHeadings: ["Latest draft", "Earlier version"],
      expectViewPublishedLink: false,
      expectedAuthor: "Saved by System",
    },
    {
      label: "unpublished latest draft (!isPublished && isLatestDraft)",
      snapshotOverrides: {
        id: SNAP_V2,
        isPublished: false,
        isLatestDraft: true,
        lastPublishedAt: null,
        note: "Draft ready for review",
      },
      draftStatus: ROADMAP.draftStatus,
      expectedHeading: "Latest draft",
      absentHeadings: ["Published version", "Earlier version"],
      expectViewPublishedLink: true,
      expectedAuthor: "Saved by Rhys Pritchard",
    },
    {
      label:
        "previously published earlier version (!isPublished && !isLatestDraft)",
      snapshotOverrides: {
        id: "019b0000-0000-7000-8000-000000001000",
        isPublished: false,
        isLatestDraft: false,
        lastPublishedAt: "2026-11-18T14:25:00Z",
      },
      draftStatus: ROADMAP.draftStatus,
      expectedHeading: "Earlier version",
      absentHeadings: ["Published version", "Latest draft"],
      expectViewPublishedLink: true,
      expectedAuthor: "Saved by Rhys Pritchard",
    },
  ])(
    "renders FramedPaperSnapshot with mutually exclusive heading for $label (STY-250 S1–S3)",
    async ({
      snapshotOverrides,
      draftStatus,
      expectedHeading,
      absentHeadings,
      expectViewPublishedLink,
      expectedAuthor,
    }) => {
      const snap = makeSnapshotDetail(snapshotOverrides)
      const roadmapForState: Roadmap = { ...ROADMAP, draftStatus }
      await renderWithProviders({
        path: `/dhcw/roadmaps/${ROADMAP.id}/snapshots/${snap.id}`,
        authMode: "api",
        authState: apiConnected(createTestApiSession()),
        roadmaps: [roadmapForState],
        snapshotsRepositoryFor: () =>
          makeSnapshotsRepo(() =>
            Promise.resolve({ status: "loaded", snapshot: snap }),
          ),
      })

      const banner = await main().findByRole("region", {
        name: expectedHeading,
      })
      expect(banner).toBeInTheDocument()
      expect(
        screen
          .getByRole("main")
          .querySelector('[data-slot="framed-paper-snapshot"]'),
      ).not.toBeNull()
      expect(main().getByText("Read only")).toBeInTheDocument()
      expect(within(banner).queryByText("View only")).toBeNull()
      for (const absent of absentHeadings) {
        expect(within(banner).queryByText(absent)).toBeNull()
      }
      expect(within(banner).getAllByText(expectedAuthor)).toHaveLength(1)
      if (expectViewPublishedLink) {
        expect(
          within(banner).getByRole("link", { name: "View published version" }),
        ).toBeInTheDocument()
      } else {
        expect(
          within(banner).queryByRole("link", {
            name: "View published version",
          }),
        ).toBeNull()
      }
    },
  )

  it.each([
    {
      author: { kind: "platform_job" as const, displayName: null },
      expected: "Saved by Platform job",
    },
    {
      author: { kind: "person" as const, displayName: null },
      expected: "Saved by Name unavailable",
    },
  ])(
    "formats author fallback $expected and supports legal 0-item empty snapshots",
    async ({ author, expected }) => {
      const snap = makeSnapshotDetail({
        author,
        isPublished: false,
        items: [],
        organisations: [],
      })
      await renderWithProviders({
        path: `/dhcw/roadmaps/${ROADMAP.id}/snapshots/${SNAP_V1}`,
        authMode: "api",
        authState: apiConnected(createTestApiSession()),
        roadmaps: [ROADMAP],
        snapshotsRepositoryFor: () =>
          makeSnapshotsRepo(() =>
            Promise.resolve({ status: "loaded", snapshot: snap }),
          ),
      })

      await main().findByRole("region", { name: "Earlier version" })
      expect(main().getByText(expected)).toBeInTheDocument()
      expect(
        main().getByText("No items in this saved version"),
      ).toBeInTheDocument()
      expect(
        main().getByText("This saved version had no roadmap items."),
      ).toBeInTheDocument()
      expect(main().queryByRole("button", { name: "Compact view" })).toBeNull()
    },
  )

  it("copies the canonical shareable URL and announces success, or falls back to address-bar guidance on clipboard failure", async () => {
    const user = userEvent.setup()
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("clipboard denied"))

    await renderWithProviders({
      path: `/dhcw/roadmaps/${ROADMAP.id}/snapshots/${SNAP_V1}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [ROADMAP],
      snapshotsRepositoryFor: () =>
        makeSnapshotsRepo(() =>
          Promise.resolve({ status: "loaded", snapshot: makeSnapshotDetail() }),
        ),
    })

    await main().findByRole("region", { name: "Published version" })
    const copyButton = main().getByRole("button", {
      name: "Copy link to this saved version",
    })
    await user.click(copyButton)

    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}${window.location.pathname}#/dhcw/roadmaps/${ROADMAP.id}/snapshots/${SNAP_V1}`,
    )
    expect(
      await main().findByText("Link copied to clipboard."),
    ).toBeInTheDocument()

    await user.click(copyButton)
    expect(
      await main().findByText(
        "Couldn't copy the link automatically. Copy it from your browser's address bar instead.",
      ),
    ).toBeInTheDocument()
  })

  it("announces 3L1 loading while the snapshot read is in flight and focuses the banner on async arrival", async () => {
    const pending = deferred<ReadSnapshotOutcome>()
    await renderWithProviders({
      path: `/dhcw/roadmaps/${ROADMAP.id}/snapshots/${SNAP_V1}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [ROADMAP],
      snapshotsRepositoryFor: () => makeSnapshotsRepo(() => pending.promise),
    })

    expect(
      await main().findByText("Loading saved version…"),
    ).toBeInTheDocument()

    act(() => {
      pending.resolve({ status: "loaded", snapshot: makeSnapshotDetail() })
    })
    const banner = await main().findByRole("region", {
      name: "Published version",
    })
    await waitFor(() => {
      expect(banner).toHaveFocus()
    })
  })

  it.each([
    {
      label: "3R1 non-disclosing unavailable link",
      snapshotId: SNAP_V1,
      read: () => Promise.resolve<ReadSnapshotOutcome>({ status: "not-found" }),
      heading: "Saved version not available",
      offersPublishedAlternative: false,
    },
    {
      label:
        "3R2 unreadable published snapshot (no Retry, no duplicate published link)",
      snapshotId: SNAP_V1,
      read: () =>
        Promise.resolve<ReadSnapshotOutcome>({ status: "unreadable" }),
      heading: "This saved version can't be read",
      offersPublishedAlternative: false,
    },
    {
      label: "3R2 unreadable earlier snapshot offering View published version",
      snapshotId: "019b0000-0000-7000-8000-000000001000",
      read: () =>
        Promise.resolve<ReadSnapshotOutcome>({ status: "unreadable" }),
      heading: "This saved version can't be read",
      offersPublishedAlternative: true,
    },
    {
      label: "3L5 non-retryable load error",
      snapshotId: SNAP_V1,
      read: () =>
        Promise.reject<ReadSnapshotOutcome>(
          new AppError("network", { retryable: false }),
        ),
      heading: "Couldn't load this saved version",
      offersPublishedAlternative: false,
    },
  ])(
    "renders recovery panel for $label",
    async ({ snapshotId, read, heading, offersPublishedAlternative }) => {
      await renderWithProviders({
        path: `/dhcw/roadmaps/${ROADMAP.id}/snapshots/${snapshotId}`,
        authMode: "api",
        authState: apiConnected(createTestApiSession()),
        roadmaps: [ROADMAP],
        snapshotsRepositoryFor: () => makeSnapshotsRepo(read),
      })

      expect(
        await main().findByRole("heading", { level: 1, name: heading }),
      ).toBeInTheDocument()
      expect(
        main().getByRole("link", { name: "Back to shared draft" }),
      ).toBeInTheDocument()
      expect(main().queryByRole("button", { name: "Retry" })).toBeNull()
      if (offersPublishedAlternative) {
        expect(
          main().getByRole("link", { name: "View published version" }),
        ).toBeInTheDocument()
      } else {
        expect(
          main().queryByRole("link", { name: "View published version" }),
        ).toBeNull()
      }
    },
  )

  it("retries only the failed snapshot read on 3L5 Retry, both on initial load and after a loaded refresh failure", async () => {
    const user = userEvent.setup()
    let snapshotCalls = 0
    let failSnapshot = true
    const retryRepo = makeSnapshotsRepo(() => {
      snapshotCalls += 1
      if (failSnapshot) {
        return Promise.reject(new AppError("network", { retryable: true }))
      }
      return Promise.resolve({
        status: "loaded",
        snapshot: makeSnapshotDetail(),
      })
    })
    const repository = createInMemoryRoadmapRepository([ROADMAP], {
      [ROADMAP.id]: [DRAFT_ITEM],
    })
    const listRoadmaps = vi.spyOn(repository, "listRoadmaps")

    await renderWithProviders({
      path: `/dhcw/roadmaps/${ROADMAP.id}/snapshots/${SNAP_V1}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      repository,
      snapshotsRepositoryFor: () => retryRepo,
    })

    // Initial load failed: Retry repeats only the failed snapshot read.
    const retryButton = await main().findByRole("button", { name: "Retry" })
    const listCallsBeforeInitialRetry = listRoadmaps.mock.calls.length
    failSnapshot = false
    await user.click(retryButton)
    expect(await main().findByText("Old reminder wording")).toBeInTheDocument()
    expect(listRoadmaps).toHaveBeenCalledTimes(listCallsBeforeInitialRetry)

    // Loaded view refresh fails only on the snapshot read: Retry repeats only getSnapshot, not listRoadmaps.
    failSnapshot = true
    await user.click(main().getByRole("button", { name: "Refresh" }))
    const alert = await main().findByRole("alert")
    // S4 (D5): inline refresh error alert sits outside snapshot-sticky-header.
    expectOutsidePinnedHeader(alert)
    const listCallsAfterRefresh = listRoadmaps.mock.calls.length
    const snapshotCallsAfterRefresh = snapshotCalls
    failSnapshot = false
    await user.click(within(alert).getByRole("button", { name: "Retry" }))
    await waitFor(() => {
      expect(main().queryByRole("alert")).toBeNull()
    })
    expect(snapshotCalls).toBe(snapshotCallsAfterRefresh + 1)
    expect(listRoadmaps).toHaveBeenCalledTimes(listCallsAfterRefresh)
  })

  it("keeps a loaded snapshot on screen on 3R3 session expiry, and prompts to sign in for an uncached snapshot while expired", async () => {
    const user = userEvent.setup()
    const earlierId = "019b0000-0000-7000-8000-000000001000"
    const rendered = await renderWithProviders({
      path: `/dhcw/roadmaps/${ROADMAP.id}/snapshots/${earlierId}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [ROADMAP],
      snapshotsRepositoryFor: () =>
        makeSnapshotsRepo(() =>
          Promise.resolve({
            status: "loaded",
            snapshot: makeSnapshotDetail({
              id: earlierId,
              isPublished: false,
              isLatestDraft: false,
            }),
          }),
        ),
    })

    expect(await main().findByText("Old reminder wording")).toBeInTheDocument()

    act(() => {
      rendered.authClient.reportUnauthenticated()
    })
    await waitFor(() => {
      expect(rendered.authClient.getSnapshot().status).toBe("expired")
    })
    // Loaded snapshot stays visible with the expired-session alert outside snapshot-sticky-header (S4 D5).
    expect(main().getByText("Old reminder wording")).toBeInTheDocument()
    const expiredAlert = await main().findByRole("alert")
    expectOutsidePinnedHeader(expiredAlert)

    // Following a link to an uncached snapshot while expired shows 3R3 re-auth instead of spinning on 3L1.
    await user.click(
      main().getByRole("link", { name: "View published version" }),
    )
    expect(
      await main().findByRole("heading", {
        level: 1,
        name: "Your session has expired",
      }),
    ).toBeInTheDocument()
    expect(
      main().getByRole("link", { name: /Sign in again/ }),
    ).toBeInTheDocument()
    expect(
      main().getByRole("link", { name: "Back to shared draft" }),
    ).toBeInTheDocument()
    expect(main().queryByText("Loading saved version…")).toBeNull()
  })

  it.each([
    { width: "a phone", queries: [], inBanner: true },
    { width: "a wider screen", queries: [WIDER_THAN_A_PHONE], inBanner: false },
  ])(
    "says Read only once on $width, in the banner only on a phone (STY-305 S1–S3)",
    async ({ queries, inBanner }) => {
      matchMediaQueries(...queries)
      await renderWithProviders({
        path: `/dhcw/roadmaps/${ROADMAP.id}/snapshots/${SNAP_V1}`,
        authMode: "api",
        authState: apiConnected(createTestApiSession()),
        roadmaps: [ROADMAP],
        snapshotsRepositoryFor: () =>
          makeSnapshotsRepo(() =>
            Promise.resolve({
              status: "loaded",
              snapshot: makeSnapshotDetail(),
            }),
          ),
      })

      const banner = await main().findByRole("region", {
        name: "Published version",
      })
      const words = main().getByText("Read only")
      expect(banner.contains(words)).toBe(inBanner)
      expect(pinnedHeader()).toContainElement(words)
    },
  )

  it("renders natural Welsh (cy) copy on framed paper", async () => {
    await renderWithProviders({
      path: `/dhcw/roadmaps/${ROADMAP.id}/snapshots/${SNAP_V1}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [ROADMAP],
      language: "cy",
      snapshotsRepositoryFor: () =>
        makeSnapshotsRepo(() =>
          Promise.resolve({ status: "loaded", snapshot: makeSnapshotDetail() }),
        ),
    })

    expect(
      await main().findByRole("region", { name: "Fersiwn a gyhoeddwyd" }),
    ).toBeInTheDocument()
    expect(main().getByText("Darllen yn unig")).toBeInTheDocument()
    expect(
      main().getByRole("link", { name: "Yn ôl at y drafft a rennir" }),
    ).toBeInTheDocument()
    expect(
      main().getByRole("button", {
        name: "Copïo'r ddolen i'r fersiwn hon a gadwyd",
      }),
    ).toBeInTheDocument()
    expect(main().getByText("18 Tachwedd 2026, 14:20")).toBeInTheDocument()
  })

  it("renders feminine soft mutation for an earlier saved version in Welsh (DEF-094 S1)", async () => {
    const earlierId = "019b0000-0000-7000-8000-000000001000"
    await renderWithProviders({
      path: `/dhcw/roadmaps/${ROADMAP.id}/snapshots/${earlierId}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      roadmaps: [ROADMAP],
      language: "cy",
      snapshotsRepositoryFor: () =>
        makeSnapshotsRepo(() =>
          Promise.resolve({
            status: "loaded",
            snapshot: makeSnapshotDetail({
              id: earlierId,
              revision: 1,
              isPublished: false,
              isLatestDraft: false,
            }),
          }),
        ),
    })

    expect(
      await main().findByRole("region", { name: "Fersiwn gynharach" }),
    ).toBeInTheDocument()
  })

  it("waits for deferred draft items and organisations before restoring scroll position after returning from a snapshot", async () => {
    const user = userEvent.setup()
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => undefined)
    vi.spyOn(window, "scrollY", "get").mockReturnValue(310)

    const deferredItems = deferred<readonly (typeof DRAFT_ITEM)[]>()
    const deferredOrganisations = deferred<readonly Organisation[]>()
    const baseRepository = createInMemoryRoadmapRepository([ROADMAP], {
      [ROADMAP.id]: [DRAFT_ITEM],
    })
    let deferReads = false
    const repository = {
      ...baseRepository,
      listRoadmapItems: (id: string) =>
        deferReads
          ? deferredItems.promise.then((items) => [...items])
          : baseRepository.listRoadmapItems(id),
      listOrganisations: () =>
        deferReads
          ? deferredOrganisations.promise.then((orgs) => [...orgs])
          : baseRepository.listOrganisations(),
    }

    const { queryClient } = await renderWithProviders({
      path: `/dhcw/roadmaps/${ROADMAP.id}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      repository,
      snapshotsRepositoryFor: () =>
        makeSnapshotsRepo(() =>
          Promise.resolve({ status: "loaded", snapshot: makeSnapshotDetail() }),
        ),
    })

    await main().findByRole("heading", {
      level: 3,
      name: "New reminder wording in draft",
    })
    await user.click(
      main().getByRole("link", { name: "View published version" }),
    )
    await main().findByRole("region", { name: "Published version" })

    // Simulate draft items and organisations queries being garbage-collected during a long snapshot review.
    deferReads = true
    queryClient.removeQueries({
      queryKey: roadmapKeysFor("dhcw").items(ROADMAP.id),
    })
    queryClient.removeQueries({
      queryKey: roadmapKeysFor("dhcw").organisations(),
    })
    scrollToSpy.mockClear()

    await user.click(main().getByRole("link", { name: "Back to shared draft" }))
    await (
      await findMain()
    ).findByRole("link", {
      name: "View published version",
    })
    // Do not restore saved scroll prematurely while both reads are still loading.
    expect(scrollToSpy).not.toHaveBeenCalledWith({
      top: 310,
      behavior: "instant",
    })

    // Resolve items first while organisations are still pending: cards are not yet drawn, so do not scroll yet.
    act(() => {
      deferredItems.resolve([DRAFT_ITEM])
    })
    await waitFor(() => {
      expect(
        queryClient.getQueryData(roadmapKeysFor("dhcw").items(ROADMAP.id)),
      ).toEqual([DRAFT_ITEM])
    })
    expect(scrollToSpy).not.toHaveBeenCalledWith({
      top: 310,
      behavior: "instant",
    })

    // Once organisations also resolve, cards render and saved scroll is restored.
    act(() => {
      deferredOrganisations.resolve([])
    })
    await main().findByRole("heading", {
      level: 3,
      name: "New reminder wording in draft",
    })
    expect(scrollToSpy).toHaveBeenCalledWith({
      top: 310,
      behavior: "instant",
    })
  })

  it("preserves private edits, save note, date choice, scroll position and return focus across draft -> View published version -> Back to shared draft while clearing the save notice and isolating caches (STY-229 S8)", async () => {
    const user = userEvent.setup()
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => undefined)
    vi.spyOn(window, "scrollY", "get").mockReturnValue(240)

    const scratchDouble = createControlledScratchRepository()
    const repository = createInMemoryRoadmapRepository([ROADMAP], {
      [ROADMAP.id]: [DRAFT_ITEM],
    })
    const session = createTestApiSession()
    const { queryClient } = await renderWithProviders({
      path: `/dhcw/roadmaps/${ROADMAP.id}`,
      authMode: "api",
      authState: apiConnected(session),
      repository,
      scratchRepositoryFor: () => scratchDouble.repository,
      snapshotsRepositoryFor: () =>
        makeSnapshotsRepo(() =>
          Promise.resolve({ status: "loaded", snapshot: makeSnapshotDetail() }),
        ),
    })

    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(1)
    })
    act(() => {
      scratchDouble.reads[0]?.control.resolve({ status: "absent" })
    })

    // First make an edit and save to draft so the save notice is visible, then make a
    // second edit and type a save note + tick Mark as updated today before cancelling.
    await user.click(main().getByRole("button", { name: /Edit / }))
    const editDialog = await screen.findByRole("dialog")
    const titleInput = within(editDialog).getByRole("textbox", {
      name: /Title/i,
    })
    await user.clear(titleInput)
    await user.type(titleInput, "Draft v2 title")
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
    await user.click(
      within(saveDialog).getByRole("button", { name: "Save to shared draft" }),
    )
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    act(() => {
      scratchDouble.draftSaves[0]?.control.resolve(saved(ROADMAP))
    })
    expect(
      await (await findMain()).findByText("Saved to shared draft"),
    ).toBeInTheDocument()

    // Leaving the draft for a snapshot clears the save notice even without a new edit (STY-229 D1).
    await user.click(
      main().getByRole("link", { name: "View published version" }),
    )
    await main().findByRole("region", { name: "Published version" })
    await user.click(main().getByRole("link", { name: "Back to shared draft" }))
    await (
      await findMain()
    ).findByRole("link", {
      name: "View published version",
    })
    expect(main().queryByText("Saved to shared draft")).toBeNull()
    // Returning to the draft queues a background scratch refresh; settle it before the next edit.
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(2)
    })
    act(() => {
      scratchDouble.reads[1]?.control.resolve({ status: "absent" })
    })

    // Now make a private edit, open Save to shared draft, type a note + tick date, then Cancel.
    scrollToSpy.mockClear()
    await user.click(main().getByRole("button", { name: /Edit / }))
    const editDialog2 = await screen.findByRole("dialog")
    const titleInput2 = within(editDialog2).getByRole("textbox", {
      name: /Title/i,
    })
    await user.clear(titleInput2)
    await user.type(titleInput2, "Carys unfinished private edit")
    await user.click(within(editDialog2).getByRole("button", { name: "Done" }))

    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(2)
    })
    act(() => {
      scratchDouble.writes[1]?.control.resolve(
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
    const saveDialog2 = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    await user.type(
      within(saveDialog2).getByRole("textbox", {
        name: "Note for version history (optional)",
      }),
      "Carys in-progress note",
    )
    await user.click(
      within(saveDialog2).getByRole("checkbox", {
        name: "Mark as updated today",
      }),
    )
    await user.click(
      within(saveDialog2).getByRole("button", { name: "Cancel" }),
    )
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Save to shared draft?" }),
      ).toBeNull()
    })

    // Open View published version from the draft header.
    const viewPublished = (await findMain()).getByRole("link", {
      name: "View published version",
    })
    await user.click(viewPublished)

    const banner = await main().findByRole("region", {
      name: "Published version",
    })
    expect(banner).toBeInTheDocument()
    expect(main().getByText("Old reminder wording")).toBeInTheDocument()
    expect(main().queryByText("Carys unfinished private edit")).toBeNull()

    // Snapshot cache is isolated from draft queries.
    expect(
      queryClient.getQueryData(
        snapshotKeysFor(session.personId, "dhcw").detail(ROADMAP.id, SNAP_V1),
      ),
    ).toMatchObject({ status: "loaded" })
    expect(
      queryClient.getQueryData(roadmapKeysFor("dhcw").items(ROADMAP.id)),
    ).toEqual([DRAFT_ITEM])

    // Return to shared draft.
    await user.click(main().getByRole("link", { name: "Back to shared draft" }))

    // Private edit is still shown, scroll & focus restored.
    expect(
      await (
        await findMain()
      ).findByRole("heading", {
        level: 3,
        name: "Carys unfinished private edit",
      }),
    ).toBeInTheDocument()
    expect(scrollToSpy).toHaveBeenCalledWith({
      top: 240,
      behavior: "instant",
    })
    await waitFor(() => {
      expect(
        main().getByRole("link", { name: "View published version" }),
      ).toHaveFocus()
    })

    // Reopening Save to shared draft restores BOTH note and Mark as updated today tick!
    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const reopenedDialog = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    expect(
      within(reopenedDialog).getByRole("textbox", {
        name: "Note for version history (optional)",
      }),
    ).toHaveValue("Carys in-progress note")
    expect(
      within(reopenedDialog).getByRole("checkbox", {
        name: "Mark as updated today",
      }),
    ).toBeChecked()
    await user.click(
      within(reopenedDialog).getByRole("button", { name: "Cancel" }),
    )

    // Leaving the draft for another section clears persisted save inputs (STY-188 D11).
    await user.click(screen.getByRole("button", { name: /^Menu\b/ }))
    await user.click(await screen.findByRole("link", { name: "All roadmaps" }))
    await (
      await findMain()
    ).findByRole("heading", { level: 1, name: "Roadmaps" })
    await user.click(main().getByRole("link", { name: /NHS Wales App/ }))
    await (
      await findMain()
    ).findByRole("button", { name: "Save to shared draft" })
    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const freshDialog = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    expect(
      within(freshDialog).getByRole("textbox", {
        name: "Note for version history (optional)",
      }),
    ).toHaveValue("")
    expect(
      within(freshDialog).getByRole("checkbox", {
        name: "Mark as updated today",
      }),
    ).not.toBeChecked()
  })
})
