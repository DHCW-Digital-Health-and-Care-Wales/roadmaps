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
import { renderWithProviders } from "@/test/render-with-providers"

import {
  createControlledScratchRepository,
  saved,
  SCRATCH_TEST_TIME_1,
  SCRATCH_TEST_VERSION_1,
  written,
} from "../editing/testing/controlled-scratch-repository"
import { snapshotKeysFor } from "../hooks/snapshot-queries"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"

const ROADMAP_UUID = "c0ffee00-0000-4000-8000-000000000010"
const SNAP_V1 = "019b0000-0000-7000-8000-000000001001"
const SNAP_V2 = "019b0000-0000-7000-8000-000000001002"
const SNAP_V3 = "019b0000-0000-7000-8000-000000001003"

const PUBLIC_ITEM = createTestRoadmapItem("Book GP appointments", {
  id: "019b0000-0000-7000-8000-000000002001",
  placement: "now",
  phase: { en: "Beta", cy: "Beta" },
})

const UNPLACED_ITEM = createTestRoadmapItem("Internal parking-lot item", {
  id: "019b0000-0000-7000-8000-000000002002",
  placement: null,
})

const DRAFT_AHEAD_ROADMAP = createTestRoadmap(
  "nhs-wales-app",
  "NHS Wales App",
  {
    itemsLocation: ROADMAP_UUID,
    published: true,
    canEdit: true,
    canPublish: true,
    draftStatus: {
      latestSnapshotId: SNAP_V3,
      publication: {
        snapshotId: SNAP_V2,
        publishedAt: "2026-12-10T09:00:00Z",
      },
      hasUnpublishedChanges: true,
    },
  },
)

const UNPUBLISHED_ROADMAP = createTestRoadmap("ndr", "National Data Resource", {
  itemsLocation: "c0ffee00-0000-4000-8000-000000000020",
  published: false,
  canEdit: true,
  canPublish: true,
  draftStatus: {
    latestSnapshotId: SNAP_V1,
    publication: null,
    hasUnpublishedChanges: true,
  },
})

function makeSnapshotDetail(
  overrides: Partial<RoadmapSnapshotDetail> = {},
): RoadmapSnapshotDetail {
  return {
    id: SNAP_V1,
    revision: 1,
    kind: "save",
    createdAt: new Date(2026, 10, 18, 14, 20, 0).toISOString(),
    author: { kind: "person", displayName: "Rhys Pritchard" },
    note: "Added autumn prescription tracking items",
    isPublished: false,
    isLatestDraft: false,
    lastPublishedAt: null,
    roadmap: {
      id: "nhs-wales-app",
      shortName: "NHS Wales App",
      title: { en: "NHS Wales App", cy: "Ap GIG Cymru" },
      statusLabel: { en: "Beta", cy: "Beta" },
      productLead: "Carys Evans",
      lastUpdated: "2026-11-18",
      vision: null,
      serviceDescription: null,
      family: null,
      familyId: null,
      colour: null,
      category: null,
      categoryId: null,
    },
    items: [PUBLIC_ITEM],
    organisations: [],
    ...overrides,
  }
}

function makeSnapshotsRepo(
  getHandler: (snapshotId: string) => Promise<ReadSnapshotOutcome>,
  listHandler: (
    options?: ListSnapshotsOptions,
  ) => Promise<ListSnapshotsOutcome> = () =>
    Promise.resolve({
      status: "loaded",
      page: { snapshots: [], nextBeforeRevision: null },
    }),
): RoadmapSnapshotsRepository {
  return {
    getSnapshot: (_roadmap, snapshotId) => getHandler(snapshotId),
    listSnapshots: (_roadmap, options) => listHandler(options),
  }
}

function main() {
  return within(screen.getByRole("main"))
}

async function findMain() {
  return within(await screen.findByRole("main"))
}

afterEach(() => {
  vi.useRealTimers()
})

describe("STY-218 exact-version publication and API-mode unpublish", () => {
  it("renders Publish this version in the scrollable framed-paper header and latest-draft banner for canPublish when unpublished, and omits it when already published, read-only, or on history rows (D2)", async () => {
    const user = userEvent.setup()
    const v1 = makeSnapshotDetail({
      id: SNAP_V1,
      revision: 1,
      isPublished: false,
      isLatestDraft: false,
    })
    const v2 = makeSnapshotDetail({
      id: SNAP_V2,
      revision: 2,
      createdAt: new Date(2026, 11, 10, 9, 0, 0).toISOString(),
      isPublished: true,
      isLatestDraft: false,
      lastPublishedAt: "2026-12-10T09:00:00Z",
    })
    const v3 = makeSnapshotDetail({
      id: SNAP_V3,
      revision: 3,
      createdAt: new Date(2026, 11, 14, 15, 45, 0).toISOString(),
      isPublished: false,
      isLatestDraft: true,
    })
    const details = new Map([
      [SNAP_V1, v1],
      [SNAP_V2, v2],
      [SNAP_V3, v3],
    ])
    const snapshotsRepo = makeSnapshotsRepo(
      (id) => {
        const snap = details.get(id)
        return Promise.resolve(
          snap ? { status: "loaded", snapshot: snap } : { status: "not-found" },
        )
      },
      () =>
        Promise.resolve({
          status: "loaded",
          page: {
            snapshots: [v3, v2, v1],
            nextBeforeRevision: null,
          },
        }),
    )

    // 1. Earlier unpublished framed-paper snapshot for canPublish: button present with
    //    dated WCAG 2.5.3 label, outside the pinned plum top bar, and absent from history rows.
    const earlier = await renderWithProviders({
      path: `/dhcw/roadmaps/${DRAFT_AHEAD_ROADMAP.id}/snapshots/${SNAP_V1}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      repository: createInMemoryRoadmapRepository([DRAFT_AHEAD_ROADMAP]),
      scratchRepositoryFor: () =>
        createControlledScratchRepository().repository,
      snapshotsRepositoryFor: () => snapshotsRepo,
    })
    const publishBtn = await (
      await findMain()
    ).findByRole("button", {
      name: /Publish this version — saved on 18 November 2026/,
    })
    expect(publishBtn).toHaveTextContent("Publish this version")
    // Verify the button sits inside the scrollable sheet header, not the plum top bar.
    expect(publishBtn.closest('[data-slot="framed-paper-plum-bar"]')).toBeNull()

    // Open Snapshots history panel: rows never carry Publish or Unpublish actions.
    await user.click(main().getByRole("button", { name: "Snapshots" }))
    const historyPanel = await screen.findByRole("dialog", {
      name: "Snapshots",
    })
    const historyList = await within(historyPanel).findByRole("list", {
      name: "Snapshots",
    })
    expect(
      within(historyList).queryByRole("button", { name: /Publish|Unpublish/i }),
    ).not.toBeInTheDocument()
    earlier.unmount()

    // 2. Latest draft snapshot (unpublished, canPublish): renders Publish this version.
    const latest = await renderWithProviders({
      path: `/dhcw/roadmaps/${DRAFT_AHEAD_ROADMAP.id}/snapshots/${SNAP_V3}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      repository: createInMemoryRoadmapRepository([DRAFT_AHEAD_ROADMAP]),
      scratchRepositoryFor: () =>
        createControlledScratchRepository().repository,
      snapshotsRepositoryFor: () => snapshotsRepo,
    })
    await (
      await findMain()
    ).findByRole("button", {
      name: /Publish this version — saved on 14 December 2026/,
    })
    latest.unmount()

    // 3. Already-published snapshot (SNAP_V2): omits Publish this version even for canPublish.
    const alreadyPublished = await renderWithProviders({
      path: `/dhcw/roadmaps/${DRAFT_AHEAD_ROADMAP.id}/snapshots/${SNAP_V2}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      repository: createInMemoryRoadmapRepository([DRAFT_AHEAD_ROADMAP]),
      scratchRepositoryFor: () =>
        createControlledScratchRepository().repository,
      snapshotsRepositoryFor: () => snapshotsRepo,
    })
    await (await findMain()).findByRole("region", { name: "Published version" })
    expect(
      main().queryByRole("button", { name: /Publish this version/i }),
    ).not.toBeInTheDocument()
    alreadyPublished.unmount()

    // 4. Viewer / unassigned lead (!canPublish): omits Publish this version on unpublished snapshot.
    const readOnlyRoadmap: Roadmap = {
      ...DRAFT_AHEAD_ROADMAP,
      canEdit: false,
      canPublish: false,
    }
    const readOnly = await renderWithProviders({
      path: `/dhcw/roadmaps/${readOnlyRoadmap.id}/snapshots/${SNAP_V1}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      repository: createInMemoryRoadmapRepository([readOnlyRoadmap]),
      scratchRepositoryFor: () =>
        createControlledScratchRepository().repository,
      snapshotsRepositoryFor: () => snapshotsRepo,
    })
    await (await findMain()).findByRole("region", { name: "Earlier version" })
    expect(
      main().queryByRole("button", { name: /Publish this version/i }),
    ).not.toBeInTheDocument()
    readOnly.unmount()
  })

  it("opens latest draft from 3A2 Publish latest, preserves draft state while clearing 2C2 Publish now…, and returns focus to Publish latest on Back to shared draft (D2, D8)", async () => {
    const user = userEvent.setup()
    const scratchDouble = createControlledScratchRepository()
    const v3 = makeSnapshotDetail({
      id: SNAP_V3,
      revision: 3,
      createdAt: new Date(2026, 11, 14, 15, 45, 0).toISOString(),
      isPublished: false,
      isLatestDraft: true,
    })
    const repository = createInMemoryRoadmapRepository([DRAFT_AHEAD_ROADMAP], {
      [DRAFT_AHEAD_ROADMAP.id]: [PUBLIC_ITEM],
    })
    const snapshotsRepo = makeSnapshotsRepo(() =>
      Promise.resolve({ status: "loaded", snapshot: v3 }),
    )

    await renderWithProviders({
      path: `/dhcw/roadmaps/${DRAFT_AHEAD_ROADMAP.id}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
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

    // Save once to produce a 2C2 Publish now… notice, then make a fresh private edit and
    // stash a save note + Mark as updated today before clicking Publish latest.
    await user.click(
      main().getByRole("button", { name: "Edit Book GP appointments" }),
    )
    const editDialog = await screen.findByRole("dialog", {
      name: "Edit this item",
    })
    const titleField = within(editDialog).getByLabelText("Title")
    await user.clear(titleField)
    await user.type(titleField, "Book GP appointments fast")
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
    await user.click(
      within(saveDialog).getByRole("button", { name: "Save to shared draft" }),
    )
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    act(() => {
      scratchDouble.draftSaves[0]?.control.resolve(saved(DRAFT_AHEAD_ROADMAP))
    })
    await waitFor(() => {
      expect(main().getByRole("button", { name: "Publish now…" })).toBeVisible()
    })

    // Click 3A2 Publish latest -> navigates to latest snapshot page, clearing 2C2 notice.
    const publishLatestLink = main().getByRole("link", {
      name: "Publish latest",
    })
    await user.click(publishLatestLink)
    await (
      await findMain()
    ).findByRole("button", {
      name: /Publish this version — saved on 14 December 2026/,
    })

    // Return via Back to shared draft -> restores focus to Publish latest and 2C2 is cleared.
    await user.click(main().getByRole("link", { name: "Back to shared draft" }))
    await waitFor(() => {
      expect(main().getByRole("link", { name: "Publish latest" })).toHaveFocus()
    })
    expect(
      main().queryByRole("button", { name: "Publish now…" }),
    ).not.toBeInTheDocument()
  })

  it("fetches off-page replaced-version metadata by ID, stacks zero-item + private-edits warnings, focuses Cancel on open and restores trigger focus on Cancel (S3, D3, D4)", async () => {
    const user = userEvent.setup()
    const scratchDouble = createControlledScratchRepository()
    const fetchedIds: string[] = []
    const v1ZeroPublic = makeSnapshotDetail({
      id: SNAP_V1,
      revision: 1,
      author: { kind: "system", displayName: null },
      note: "Line 1 of save note\nLine 2 with full context",
      isPublished: false,
      isLatestDraft: false,
      // Only an unplaced item -> 0 public items!
      items: [UNPLACED_ITEM],
    })
    const v2PublishedOffPage = makeSnapshotDetail({
      id: SNAP_V2,
      revision: 2,
      createdAt: new Date(2026, 11, 10, 9, 15, 0).toISOString(),
      isPublished: true,
      isLatestDraft: false,
    })
    const snapshotsRepo = makeSnapshotsRepo((id) => {
      fetchedIds.push(id)
      if (id === SNAP_V1) {
        return Promise.resolve({ status: "loaded", snapshot: v1ZeroPublic })
      }
      if (id === SNAP_V2) {
        return Promise.resolve({
          status: "loaded",
          snapshot: v2PublishedOffPage,
        })
      }
      return Promise.resolve({ status: "not-found" })
    })

    await renderWithProviders({
      path: `/dhcw/roadmaps/${DRAFT_AHEAD_ROADMAP.id}/snapshots/${SNAP_V1}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      repository: createInMemoryRoadmapRepository([DRAFT_AHEAD_ROADMAP]),
      scratchRepositoryFor: () => scratchDouble.repository,
      snapshotsRepositoryFor: () => snapshotsRepo,
    })

    const trigger = await (
      await findMain()
    ).findByRole("button", { name: /^Publish this version/ })
    await user.click(trigger)

    const dialog = await screen.findByRole("dialog", {
      name: "Publish an earlier version?",
    })
    // Initial focus lands on Cancel (Pass 2 §Focus, D3).
    const cancelBtn = within(dialog).getByRole("button", { name: "Cancel" })
    await waitFor(() => {
      expect(cancelBtn).toHaveFocus()
    })

    // Direct-visit check detects server private edits (S4).
    await waitFor(() => {
      expect(scratchDouble.privateChecks).toHaveLength(1)
    })
    act(() => {
      scratchDouble.privateChecks[0]?.control.resolve({ status: "present" })
    })

    // Off-page replaced version SNAP_V2 was fetched by ID and named in the confirmation (D3).
    await waitFor(() => {
      expect(fetchedIds).toContain(SNAP_V2)
    })
    expect(dialog).toHaveTextContent(
      /At its next update, the public site will replace the version saved on 10 December 2026/,
    )
    expect(dialog).toHaveTextContent("The shared draft stays unchanged.")
    expect(dialog).toHaveTextContent("System")
    expect(dialog).toHaveTextContent("Line 1 of save note")
    expect(dialog).toHaveTextContent("0 public items")
    // Both zero-item and private-edits warnings are shown together (D4).
    expect(dialog).toHaveTextContent("No public items")
    expect(dialog).toHaveTextContent(
      "The public site will show it with no items.",
    )
    expect(dialog).toHaveTextContent("Your private edits stay private")
    expect(
      within(dialog).getByRole("button", { name: "Return to draft to save" }),
    ).toBeVisible()
    // No publication note input (D3 — deferred to STY-192).
    expect(within(dialog).queryByRole("textbox")).not.toBeInTheDocument()

    // Cancel restores focus to Publish this version trigger.
    await user.click(cancelBtn)
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    expect(trigger).toHaveFocus()
  })

  it("handles S8 direct-visit private-edit read failure with Retry while still allowing publication, and refuses S8 bypass on 401/403 (S8, D4)", async () => {
    const user = userEvent.setup()
    const scratchDouble = createControlledScratchRepository()
    const v1 = makeSnapshotDetail({
      id: SNAP_V1,
      revision: 1,
      isPublished: false,
      isLatestDraft: true,
    })
    const snapshotsRepo = makeSnapshotsRepo((id) =>
      id === SNAP_V1
        ? Promise.resolve({ status: "loaded", snapshot: v1 })
        : Promise.reject(new AppError("network")),
    )

    await renderWithProviders({
      path: `/dhcw/roadmaps/${UNPUBLISHED_ROADMAP.id}/snapshots/${SNAP_V1}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      repository: createInMemoryRoadmapRepository([UNPUBLISHED_ROADMAP]),
      scratchRepositoryFor: () => scratchDouble.repository,
      snapshotsRepositoryFor: () => snapshotsRepo,
    })

    await user.click(
      await (
        await findMain()
      ).findByRole("button", { name: /^Publish this version/ }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Publish NHS Wales App?",
    })

    // First private check fails with transient network error -> S8 warning + Retry,
    // while Publish version stays enabled!
    await waitFor(() => {
      expect(scratchDouble.privateChecks).toHaveLength(1)
    })
    act(() => {
      scratchDouble.privateChecks[0]?.control.reject(new AppError("network"))
    })
    await waitFor(() => {
      expect(dialog).toHaveTextContent("Couldn't check your private edits")
    })
    const publishBtn = within(dialog).getByRole("button", {
      name: "Publish version",
    })
    expect(publishBtn).not.toHaveAttribute("aria-disabled", "true")

    // Retry retries ONLY the private-edits check.
    await user.click(within(dialog).getByRole("button", { name: "Retry" }))
    await waitFor(() => {
      expect(scratchDouble.privateChecks).toHaveLength(2)
    })
    // A 401 on the private check MUST enter 3R3 expired-session recovery, never S8!
    act(() => {
      scratchDouble.privateChecks[1]?.control.reject(
        new AppError("unauthenticated", { status: 401 }),
      )
    })
    await waitFor(() => {
      expect(dialog).toHaveTextContent("Your session has expired")
    })
    expect(publishBtn).toHaveAttribute("aria-disabled", "true")
    expect(dialog).not.toHaveTextContent("Couldn't check your private edits")
  })

  it("never calls checkPrivateEdits when canPublish is true but canEdit is false (D4)", async () => {
    const user = userEvent.setup()
    const scratchDouble = createControlledScratchRepository()
    const publishOnly: Roadmap = {
      ...UNPUBLISHED_ROADMAP,
      canEdit: false,
      canPublish: true,
    }
    const v1 = makeSnapshotDetail({
      id: SNAP_V1,
      revision: 1,
      isPublished: false,
      isLatestDraft: true,
    })

    await renderWithProviders({
      path: `/dhcw/roadmaps/${publishOnly.id}/snapshots/${SNAP_V1}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      repository: createInMemoryRoadmapRepository([publishOnly]),
      scratchRepositoryFor: () => scratchDouble.repository,
      snapshotsRepositoryFor: () =>
        makeSnapshotsRepo(() =>
          Promise.resolve({ status: "loaded", snapshot: v1 }),
        ),
    })

    await user.click(
      await (
        await findMain()
      ).findByRole("button", { name: /^Publish this version/ }),
    )
    const dialog = await screen.findByRole("dialog")
    expect(scratchDouble.privateChecks).toHaveLength(0)
    expect(
      within(dialog).getByRole("button", { name: "Publish version" }),
    ).not.toHaveAttribute("aria-disabled", "true")
  })

  it("sends explicit null on first publish, handles 409 co-lead conflicts in-place (3W1 with off-page lookup + stale latest wording, 3W4 unpublished, already-published), and reconciles both history filters (S7, D6, D9)", async () => {
    const user = userEvent.setup()
    const scratchDouble = createControlledScratchRepository()
    const listCalls: { publishedOnly: boolean }[] = []

    const v1 = makeSnapshotDetail({
      id: SNAP_V1,
      revision: 1,
      createdAt: new Date(2026, 11, 1, 10, 0, 0).toISOString(),
      isPublished: false,
      isLatestDraft: true,
    })
    const v2CoLead = makeSnapshotDetail({
      id: SNAP_V2,
      revision: 2,
      createdAt: new Date(2026, 11, 12, 16, 30, 0).toISOString(),
      isPublished: true,
      isLatestDraft: false,
      lastPublishedAt: "2026-12-12T16:31:00Z",
    })
    const v3NewerDraft: RoadmapSnapshotMetadata = {
      id: SNAP_V3,
      revision: 3,
      kind: "save",
      createdAt: new Date(2026, 11, 13, 11, 0, 0).toISOString(),
      author: { kind: "person", displayName: "Iwan Davies" },
      note: "Newer co-lead draft",
      isPublished: false,
      isLatestDraft: true,
      lastPublishedAt: null,
    }
    const repository = createInMemoryRoadmapRepository([UNPUBLISHED_ROADMAP])
    const snapshotsRepo = makeSnapshotsRepo(
      (id) => {
        if (id === SNAP_V1) {
          return Promise.resolve({ status: "loaded", snapshot: v1 })
        }
        if (id === SNAP_V2) {
          return Promise.resolve({ status: "loaded", snapshot: v2CoLead })
        }
        return Promise.resolve({ status: "not-found" })
      },
      (options) => {
        listCalls.push({ publishedOnly: options?.filter === "published" })
        return Promise.resolve({
          status: "loaded",
          page: { snapshots: [v3NewerDraft, v1], nextBeforeRevision: null },
        })
      },
    )

    const { queryClient } = await renderWithProviders({
      path: `/dhcw/roadmaps/${UNPUBLISHED_ROADMAP.id}/snapshots/${SNAP_V1}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      repository,
      scratchRepositoryFor: () => scratchDouble.repository,
      snapshotsRepositoryFor: () => snapshotsRepo,
    })

    // Pre-populate both history filter caches so we can assert both invalidate on publish (D9).
    const personId = createTestApiSession().personId
    const keys = snapshotKeysFor(personId, "dhcw")
    await queryClient.infiniteQuery({
      queryKey: keys.list(UNPUBLISHED_ROADMAP.id, "all"),
      queryFn: () =>
        snapshotsRepo.listSnapshots(UNPUBLISHED_ROADMAP, {
          filter: "all",
        }),
      initialPageParam: undefined as number | undefined,
      getNextPageParam: () => undefined,
    })
    await queryClient.infiniteQuery({
      queryKey: keys.list(UNPUBLISHED_ROADMAP.id, "published"),
      queryFn: () =>
        snapshotsRepo.listSnapshots(UNPUBLISHED_ROADMAP, {
          filter: "published",
        }),
      initialPageParam: undefined as number | undefined,
      getNextPageParam: () => undefined,
    })
    const callsBeforePublish = listCalls.length

    await user.click(
      await (
        await findMain()
      ).findByRole("button", { name: /^Publish this version/ }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Publish NHS Wales App?",
    })
    await waitFor(() => {
      expect(scratchDouble.privateChecks).toHaveLength(1)
    })
    act(() => {
      scratchDouble.privateChecks[0]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(
        within(dialog).getByRole("button", { name: "Publish version" }),
      ).not.toHaveAttribute("aria-disabled", "true")
    })

    // 1. First publish sends explicit expectedPublishedSnapshotId: null (D6).
    await user.click(
      within(dialog).getByRole("button", { name: "Publish version" }),
    )
    await waitFor(() => {
      expect(scratchDouble.publishSnapshots).toHaveLength(1)
    })
    expect(scratchDouble.publishSnapshots[0]?.input).toEqual({
      snapshotId: SNAP_V1,
      expectedPublishedSnapshotId: null,
    })

    // Co-lead published SNAP_V2 and saved a newer draft SNAP_V3 -> 409 changed (3W1 + stale latest wording).
    const coLeadPublished: Roadmap = {
      ...UNPUBLISHED_ROADMAP,
      published: true,
      draftStatus: {
        latestSnapshotId: SNAP_V3,
        publication: {
          snapshotId: SNAP_V2,
          publishedAt: "2026-12-12T16:31:00Z",
        },
        hasUnpublishedChanges: true,
      },
    }
    repository.coLead((list) => {
      Object.assign(list[0] ?? {}, coLeadPublished)
    })
    act(() => {
      scratchDouble.publishSnapshots[0]?.control.resolve({
        status: "changed",
        roadmap: coLeadPublished,
      })
    })

    await waitFor(() => {
      expect(dialog).toHaveTextContent(
        "Someone else changed the published version",
      )
    })
    // Stale "latest" wording corrected without retargeting SNAP_V1, and off-page SNAP_V2 fetched!
    await waitFor(() => {
      expect(dialog).toHaveTextContent(/12 December 2026/)
    })
    expect(dialog).toHaveTextContent("Publish an earlier version?")
    expect(dialog).toHaveTextContent(
      /A newer version of the shared draft has been saved since you opened this page/,
    )
    expect(
      within(dialog).getByRole("link", { name: "View published version" }),
    ).toBeVisible()

    // 2. Fresh confirmation sends SNAP_V1 with new expectedPublishedSnapshotId = SNAP_V2.
    await user.click(
      within(dialog).getByRole("button", { name: "Publish earlier version" }),
    )
    await waitFor(() => {
      expect(scratchDouble.publishSnapshots).toHaveLength(2)
    })
    expect(scratchDouble.publishSnapshots[1]?.input).toEqual({
      snapshotId: SNAP_V1,
      expectedPublishedSnapshotId: SNAP_V2,
    })

    // Co-lead unpublished before our retry -> 409 changed with publication: null (3W4).
    const coLeadUnpublished: Roadmap = {
      ...coLeadPublished,
      published: false,
      draftStatus: {
        latestSnapshotId: SNAP_V3,
        publication: null,
        hasUnpublishedChanges: true,
      },
    }
    repository.coLead((list) => {
      Object.assign(list[0] ?? {}, coLeadUnpublished)
    })
    act(() => {
      scratchDouble.publishSnapshots[1]?.control.resolve({
        status: "changed",
        roadmap: coLeadUnpublished,
      })
    })
    await waitFor(() => {
      expect(dialog).toHaveTextContent("Someone else unpublished this roadmap")
    })

    // 3. Fresh confirmation now sends expectedPublishedSnapshotId: null and succeeds!
    await user.click(
      within(dialog).getByRole("button", { name: "Publish earlier version" }),
    )
    await waitFor(() => {
      expect(scratchDouble.publishSnapshots).toHaveLength(3)
    })
    expect(scratchDouble.publishSnapshots[2]?.input).toEqual({
      snapshotId: SNAP_V1,
      expectedPublishedSnapshotId: null,
    })
    const finalPublished: Roadmap = {
      ...coLeadUnpublished,
      published: true,
      draftStatus: {
        latestSnapshotId: SNAP_V3,
        publication: {
          snapshotId: SNAP_V1,
          publishedAt: "2026-12-14T18:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    }
    repository.coLead((list) => {
      Object.assign(list[0] ?? {}, finalPublished)
    })
    act(() => {
      scratchDouble.publishSnapshots[2]?.control.resolve({
        status: "published",
        roadmap: finalPublished,
        replayed: false,
      })
    })

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    // Accessible status notice announced and both history filters invalidated (D9).
    await waitFor(() => {
      const statusAlerts = main()
        .getAllByRole("status")
        .filter((el) =>
          el.textContent.includes(
            "Published the version saved on 1 December 2026",
          ),
        )
      expect(statusAlerts).toHaveLength(1)
    })
    expect(
      queryClient.getQueryState(keys.list(UNPUBLISHED_ROADMAP.id, "all"))
        ?.isInvalidated,
    ).toBe(true)
    expect(
      queryClient.getQueryState(keys.list(UNPUBLISHED_ROADMAP.id, "published"))
        ?.isInvalidated,
    ).toBe(true)
    expect(callsBeforePublish).toBe(2)
  })

  it("shows calm already-published state when a 409 conflict reveals this exact version is already published (D6)", async () => {
    const user = userEvent.setup()
    const scratchDouble = createControlledScratchRepository()
    const v1 = makeSnapshotDetail({
      id: SNAP_V1,
      revision: 1,
      isPublished: false,
      isLatestDraft: true,
    })
    const repository = createInMemoryRoadmapRepository([UNPUBLISHED_ROADMAP])

    await renderWithProviders({
      path: `/dhcw/roadmaps/${UNPUBLISHED_ROADMAP.id}/snapshots/${SNAP_V1}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      repository,
      scratchRepositoryFor: () => scratchDouble.repository,
      snapshotsRepositoryFor: () =>
        makeSnapshotsRepo(() =>
          Promise.resolve({ status: "loaded", snapshot: v1 }),
        ),
    })

    await user.click(
      await (
        await findMain()
      ).findByRole("button", { name: /^Publish this version/ }),
    )
    const dialog = await screen.findByRole("dialog")
    await waitFor(() => {
      expect(scratchDouble.privateChecks).toHaveLength(1)
    })
    act(() => {
      scratchDouble.privateChecks[0]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(
        within(dialog).getByRole("button", { name: "Publish version" }),
      ).not.toHaveAttribute("aria-disabled", "true")
    })
    await user.click(
      within(dialog).getByRole("button", { name: "Publish version" }),
    )
    await waitFor(() => {
      expect(scratchDouble.publishSnapshots).toHaveLength(1)
    })

    const alreadySame: Roadmap = {
      ...UNPUBLISHED_ROADMAP,
      published: true,
      draftStatus: {
        latestSnapshotId: SNAP_V1,
        publication: {
          snapshotId: SNAP_V1,
          publishedAt: "2026-12-14T18:00:00Z",
        },
        hasUnpublishedChanges: false,
      },
    }
    repository.coLead((list) => {
      Object.assign(list[0] ?? {}, alreadySame)
    })
    act(() => {
      scratchDouble.publishSnapshots[0]?.control.resolve({
        status: "changed",
        roadmap: alreadySame,
      })
    })

    await waitFor(() => {
      expect(dialog).toHaveTextContent("This version is already published")
    })
    expect(dialog).toHaveTextContent("Nothing new was published.")
    expect(
      within(dialog).queryByRole("button", { name: /Publish/ }),
    ).not.toBeInTheDocument()
    expect(within(dialog).getByRole("button", { name: "Done" })).toBeVisible()
  })

  it("handles 3R2 unreadable snapshot (opening history panel), 3R3 expired session without auto-submit, and 3W3 lost canPublish-only without claiming private edits were deleted (D7)", async () => {
    const user = userEvent.setup()
    const scratchDouble = createControlledScratchRepository()
    const v1 = makeSnapshotDetail({
      id: SNAP_V1,
      revision: 1,
      isPublished: false,
      isLatestDraft: true,
    })
    const repository = createInMemoryRoadmapRepository([UNPUBLISHED_ROADMAP])
    const snapshotsRepo = makeSnapshotsRepo(
      () => Promise.resolve({ status: "loaded", snapshot: v1 }),
      () =>
        Promise.resolve({
          status: "loaded",
          page: { snapshots: [v1], nextBeforeRevision: null },
        }),
    )

    const { authClient } = await renderWithProviders({
      path: `/dhcw/roadmaps/${UNPUBLISHED_ROADMAP.id}/snapshots/${SNAP_V1}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      repository,
      scratchRepositoryFor: () => scratchDouble.repository,
      snapshotsRepositoryFor: () => snapshotsRepo,
    })

    await user.click(
      await (
        await findMain()
      ).findByRole("button", { name: /^Publish this version/ }),
    )
    const dialog = await screen.findByRole("dialog")
    await waitFor(() => {
      expect(scratchDouble.privateChecks).toHaveLength(1)
    })
    act(() => {
      scratchDouble.privateChecks[0]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(
        within(dialog).getByRole("button", { name: "Publish version" }),
      ).not.toHaveAttribute("aria-disabled", "true")
    })

    // 1. 401 during publish -> 3R3 keeps dialog open; same-person reconnect rechecks
    //    without auto-submitting!
    await user.click(
      within(dialog).getByRole("button", { name: "Publish version" }),
    )
    await waitFor(() => {
      expect(scratchDouble.publishSnapshots).toHaveLength(1)
    })
    act(() => {
      authClient.reportUnauthenticated()
      scratchDouble.publishSnapshots[0]?.control.reject(
        new AppError("unauthenticated", { status: 401 }),
      )
    })
    await waitFor(() => {
      expect(dialog).toHaveTextContent("Your session has expired")
    })

    // Same person signs back in -> rechecks automatically, never sends a second publish!
    act(() => {
      authClient.setState(apiConnected(createTestApiSession()))
    })
    await waitFor(() => {
      expect(scratchDouble.privateChecks).toHaveLength(2)
    })
    act(() => {
      scratchDouble.privateChecks[1]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(dialog).toHaveTextContent(
        "Your access and publication status have been rechecked.",
      )
    })
    expect(scratchDouble.publishSnapshots).toHaveLength(1)

    // 2. Confirm again -> 409 roadmap.snapshot_unreadable (3R2) -> Choose another version
    //    opens SnapshotHistoryPanel.
    await user.click(
      within(dialog).getByRole("button", { name: "Publish version" }),
    )
    await waitFor(() => {
      expect(scratchDouble.publishSnapshots).toHaveLength(2)
    })
    act(() => {
      scratchDouble.publishSnapshots[1]?.control.resolve({
        status: "snapshot-unreadable",
      })
    })
    const unreadableAlert = await (await findMain()).findByRole("alert")
    expect(unreadableAlert).toHaveTextContent(
      "This saved version can't be published",
    )
    await user.click(
      within(unreadableAlert).getByRole("button", {
        name: "Choose another version",
      }),
    )
    expect(
      await screen.findByRole("dialog", { name: "Snapshots" }),
    ).toBeVisible()
    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Snapshots" }),
      ).not.toBeInTheDocument()
    })

    // 3. 403 when only canPublish was lost (canEdit stays true) -> 3W3 removes publish
    //    actions WITHOUT claiming private edits were deleted!
    await user.click(
      main().getByRole("button", { name: /^Publish this version/ }),
    )
    const retryDialog = await screen.findByRole("dialog")
    await waitFor(() => {
      expect(scratchDouble.privateChecks).toHaveLength(3)
    })
    act(() => {
      scratchDouble.privateChecks[2]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(
        within(retryDialog).getByRole("button", { name: "Publish version" }),
      ).not.toHaveAttribute("aria-disabled", "true")
    })
    await user.click(
      within(retryDialog).getByRole("button", { name: "Publish version" }),
    )
    await waitFor(() => {
      expect(scratchDouble.publishSnapshots).toHaveLength(3)
    })
    repository.coLead((list) => {
      Object.assign(list[0] ?? {}, {
        ...UNPUBLISHED_ROADMAP,
        canEdit: true,
        canPublish: false,
      })
    })
    act(() => {
      scratchDouble.publishSnapshots[2]?.control.reject(
        new AppError("forbidden", { status: 403 }),
      )
    })
    await waitFor(() => {
      const alert = main().getByRole("alert")
      expect(alert).toHaveTextContent("You can no longer publish this roadmap.")
      expect(alert).not.toHaveTextContent(/private edits.*deleted/i)
    })
    expect(
      main().queryByRole("button", { name: /Publish this version/i }),
    ).not.toBeInTheDocument()
  })

  it("refreshes before API-mode More -> Unpublish roadmap, shows co-lead race warning, returns focus to More on Cancel, sends POST …/unpublish without Sheets toggle, and handles already-unpublished calmly (S3, S7, D5, D7)", async () => {
    const user = userEvent.setup()
    const scratchDouble = createControlledScratchRepository()
    const v2Published = makeSnapshotDetail({
      id: SNAP_V2,
      revision: 2,
      createdAt: new Date(2026, 11, 10, 9, 0, 0).toISOString(),
      isPublished: true,
      isLatestDraft: false,
    })
    const repository = createInMemoryRoadmapRepository([DRAFT_AHEAD_ROADMAP], {
      [DRAFT_AHEAD_ROADMAP.id]: [PUBLIC_ITEM],
    })
    const setPublishedSpy = vi.spyOn(repository, "setRoadmapPublished")

    const { queryClient } = await renderWithProviders({
      path: `/dhcw/roadmaps/${DRAFT_AHEAD_ROADMAP.id}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      repository,
      scratchRepositoryFor: () => scratchDouble.repository,
      snapshotsRepositoryFor: () =>
        makeSnapshotsRepo((id) =>
          id === SNAP_V2
            ? Promise.resolve({ status: "loaded", snapshot: v2Published })
            : Promise.resolve({ status: "not-found" }),
        ),
    })
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(1)
    })
    act(() => {
      scratchDouble.reads[0]?.control.resolve({ status: "absent" })
    })

    // 1. Open More -> Unpublish roadmap: fetches off-page SNAP_V2, warns explicitly about
    //    co-lead race, starts focus on Cancel, and Cancel restores focus to More (D5).
    const moreBtn = main().getByRole("button", { name: "More" })
    await user.click(moreBtn)
    await user.click(
      within(await screen.findByRole("menu")).getByRole("menuitem", {
        name: "Unpublish roadmap",
      }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Unpublish NHS Wales App?",
    })
    const cancelBtn = within(dialog).getByRole("button", { name: "Cancel" })
    await waitFor(() => {
      expect(cancelBtn).toHaveFocus()
    })
    await waitFor(() => {
      expect(dialog).toHaveTextContent(/Saved on 10 December 2026/)
    })
    expect(dialog).toHaveTextContent(
      "Unpublishing removes whichever version is published when processed, even if another lead has just published a different version.",
    )
    expect(dialog).toHaveTextContent(
      /The shared draft and all saved versions stay in the editor — it never falls back to an older version\./,
    )

    await user.click(cancelBtn)
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    expect(moreBtn).toHaveFocus()

    // 2. If a co-lead unpublishes before the member opens More -> Unpublish roadmap,
    //    refresh-before-ask detects it cleanly without opening confirmation (D5).
    const alreadyUnpublished: Roadmap = {
      ...DRAFT_AHEAD_ROADMAP,
      published: false,
      draftStatus: {
        latestSnapshotId: SNAP_V3,
        publication: null,
        hasUnpublishedChanges: true,
      },
    }
    repository.coLead((list) => {
      Object.assign(list[0] ?? {}, alreadyUnpublished)
    })
    await user.click(moreBtn)
    await user.click(
      within(await screen.findByRole("menu")).getByRole("menuitem", {
        name: "Unpublish roadmap",
      }),
    )
    await waitFor(() => {
      const status = main()
        .getAllByRole("status")
        .find((el) =>
          el.textContent.includes("NHS Wales App is already unpublished."),
        )
      expect(status).toBeDefined()
    })
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()

    // 3. Re-publish in repo and confirm unpublish through controller.unpublishRoadmap
    //    (zero Sheets setRoadmapPublished calls!).
    repository.coLead((list) => {
      Object.assign(list[0] ?? {}, DRAFT_AHEAD_ROADMAP)
    })
    await queryClient.invalidateQueries()
    await waitFor(() => {
      expect(main().getByText("Unpublished draft changes")).toBeVisible()
    })
    await user.click(main().getByRole("button", { name: "More" }))
    await user.click(
      within(await screen.findByRole("menu")).getByRole("menuitem", {
        name: "Unpublish roadmap",
      }),
    )
    const confirmDialog = await screen.findByRole("dialog", {
      name: "Unpublish NHS Wales App?",
    })
    await user.click(
      within(confirmDialog).getByRole("button", { name: "Unpublish roadmap" }),
    )
    await waitFor(() => {
      expect(scratchDouble.unpublishes).toHaveLength(1)
    })
    expect(setPublishedSpy).not.toHaveBeenCalled()

    repository.coLead((list) => {
      Object.assign(list[0] ?? {}, alreadyUnpublished)
    })
    act(() => {
      scratchDouble.unpublishes[0]?.control.resolve({
        status: "unpublished",
        roadmap: alreadyUnpublished,
        replayed: false,
      })
    })
    await waitFor(() => {
      const status = main()
        .getAllByRole("status")
        .find((el) =>
          /NHS Wales App is unpublished\..*All saved versions stay in the editor\./.test(
            el.textContent,
          ),
        )
      expect(status).toBeDefined()
    })
    expect(main().getByText("Not published")).toBeVisible()
  })

  it("renders Welsh PublishVersionDialog and UnpublishRoadmapDialog copy with feminine y fersiwn hon and zero scratch wording (S6)", async () => {
    const user = userEvent.setup()
    const scratchDouble = createControlledScratchRepository()
    const v1Empty = makeSnapshotDetail({
      id: SNAP_V1,
      revision: 1,
      isPublished: false,
      isLatestDraft: false,
      items: [],
    })
    const v2 = makeSnapshotDetail({
      id: SNAP_V2,
      revision: 2,
      isPublished: true,
      isLatestDraft: false,
    })

    const snapView = await renderWithProviders({
      path: `/dhcw/roadmaps/${DRAFT_AHEAD_ROADMAP.id}/snapshots/${SNAP_V1}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      repository: createInMemoryRoadmapRepository([DRAFT_AHEAD_ROADMAP]),
      scratchRepositoryFor: () => scratchDouble.repository,
      snapshotsRepositoryFor: () =>
        makeSnapshotsRepo((id) =>
          Promise.resolve({
            status: "loaded",
            snapshot: id === SNAP_V1 ? v1Empty : v2,
          }),
        ),
      language: "cy",
    })

    const cyTrigger = await (
      await findMain()
    ).findByRole("button", { name: /^Cyhoeddi'r fersiwn hon/ })
    await user.click(cyTrigger)
    const cyDialog = await screen.findByRole("dialog", {
      name: "Cyhoeddi fersiwn gynharach?",
    })
    await waitFor(() => {
      expect(scratchDouble.privateChecks).toHaveLength(1)
    })
    act(() => {
      scratchDouble.privateChecks[0]?.control.resolve({ status: "present" })
    })
    await waitFor(() => {
      expect(cyDialog).toHaveTextContent(
        "Mae eich golygiadau preifat yn aros yn breifat",
      )
    })
    expect(cyDialog).toHaveTextContent("Dim eitemau cyhoeddus")
    expect(cyDialog).toHaveTextContent(/y fersiwn hon/)
    expect(cyDialog).toHaveTextContent("Yn ôl at y drafft i gadw")
    expect(document.body.textContent).not.toMatch(/\bscratch\b/i)
    snapView.unmount()

    const draftScratch = createControlledScratchRepository()
    await renderWithProviders({
      path: `/dhcw/roadmaps/${DRAFT_AHEAD_ROADMAP.id}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      repository: createInMemoryRoadmapRepository([DRAFT_AHEAD_ROADMAP], {
        [DRAFT_AHEAD_ROADMAP.id]: [PUBLIC_ITEM],
      }),
      scratchRepositoryFor: () => draftScratch.repository,
      snapshotsRepositoryFor: () =>
        makeSnapshotsRepo(() =>
          Promise.resolve({ status: "loaded", snapshot: v2 }),
        ),
      language: "cy",
    })
    await waitFor(() => {
      expect(draftScratch.reads).toHaveLength(1)
    })
    act(() => {
      draftScratch.reads[0]?.control.resolve({ status: "absent" })
    })
    await user.click(main().getByRole("button", { name: "Mwy" }))
    await user.click(
      within(await screen.findByRole("menu")).getByRole("menuitem", {
        name: "Dad-gyhoeddi'r map trywydd",
      }),
    )
    const cyUnpublish = await screen.findByRole("dialog", {
      name: "Dad-gyhoeddi NHS Wales App?",
    })
    expect(cyUnpublish).toHaveTextContent(
      /Mae dad-gyhoeddi yn tynnu pa bynnag fersiwn sydd wedi'i chyhoeddi pan gaiff ei brosesu/,
    )
    expect(document.body.textContent).not.toMatch(/\bscratch\b/i)
  })

  it("holds further writes on 3W2 unconfirmed publish until Refresh resolves the outcome (D7)", async () => {
    const user = userEvent.setup()
    const scratchDouble = createControlledScratchRepository()
    const v1 = makeSnapshotDetail({
      id: SNAP_V1,
      revision: 1,
      isPublished: false,
      isLatestDraft: true,
    })

    await renderWithProviders({
      path: `/dhcw/roadmaps/${UNPUBLISHED_ROADMAP.id}/snapshots/${SNAP_V1}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      repository: createInMemoryRoadmapRepository([UNPUBLISHED_ROADMAP]),
      scratchRepositoryFor: () => scratchDouble.repository,
      snapshotsRepositoryFor: () =>
        makeSnapshotsRepo(() =>
          Promise.resolve({ status: "loaded", snapshot: v1 }),
        ),
    })

    await user.click(
      await (
        await findMain()
      ).findByRole("button", { name: /^Publish this version/ }),
    )
    const dialog = await screen.findByRole("dialog")
    await waitFor(() => {
      expect(scratchDouble.privateChecks).toHaveLength(1)
    })
    act(() => {
      scratchDouble.privateChecks[0]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(
        within(dialog).getByRole("button", { name: "Publish version" }),
      ).not.toHaveAttribute("aria-disabled", "true")
    })
    await user.click(
      within(dialog).getByRole("button", { name: "Publish version" }),
    )
    await waitFor(() => {
      expect(scratchDouble.publishSnapshots).toHaveLength(1)
    })
    act(() => {
      scratchDouble.publishSnapshots[0]?.control.resolve({
        status: "unconfirmed",
      })
    })

    await waitFor(() => {
      const holdDialog = screen.getByRole("alertdialog")
      expect(holdDialog).toHaveTextContent(/Couldn't confirm|Refresh/i)
      expect(
        within(holdDialog).getByRole("button", { name: "Refresh" }),
      ).toBeVisible()
    })
    // While the write hold is active, Publish this version is withheld so no further publish can start.
    expect(
      screen.queryByRole("button", { name: /^Publish this version/ }),
    ).not.toBeInTheDocument()
  })
})
