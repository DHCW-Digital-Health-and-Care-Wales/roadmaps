import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import type { ApiSession, TenantMembership } from "@/domain/auth/api-session"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { applyPublicationUpdate } from "@/domain/roadmap/roadmap-snapshot"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { AppError } from "@/lib/errors"
import { flushMicrotasks } from "@/test/deferred"
import { renderWithProviders } from "@/test/render-with-providers"

import { atRiskSource } from "../editing/at-risk-source"
import { editRoadmap } from "../editing/pending-changes"
import {
  createControlledScratchRepository,
  SCRATCH_TEST_TIME_1,
  SCRATCH_TEST_VERSION_1,
  syncRoadmapEdit,
  written,
} from "../editing/testing/controlled-scratch-repository"
import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { patchQueryData } from "../hooks/use-publish-roadmap-changes"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"

const PUBLISHED_UP_TO_DATE = {
  latestSnapshotId: "snap-1",
  publication: { snapshotId: "snap-1", publishedAt: "2026-12-10T09:00:00Z" },
  hasUnpublishedChanges: false,
} as const

const PUBLISHED_WITH_DRAFT = {
  latestSnapshotId: "snap-2",
  publication: { snapshotId: "snap-1", publishedAt: "2026-12-10T09:00:00Z" },
  hasUnpublishedChanges: true,
} as const

const NEVER_PUBLISHED = {
  latestSnapshotId: "snap-1",
  publication: null,
  hasUnpublishedChanges: false,
} as const

const CITIZEN_SERVICES = {
  en: "Citizen Services",
  cy: "Gwasanaethau Dinasyddion",
}
const SINGLE_RECORD = { en: "Single Record", cy: "Cofnod Sengl" }

function defaultMembership(): TenantMembership {
  const [dhcw] = createTestApiSession().memberships
  if (!dhcw) throw new Error("Expected default DHCW membership")
  return dhcw
}
const membership = defaultMembership()

function sessionFor(
  permissions: TenantMembership["permissions"],
  role: TenantMembership["role"],
): ApiSession {
  return createTestApiSession({
    memberships: [{ ...membership, permissions, role }],
  })
}

const productLeadSession = sessionFor(
  ["roadmaps:create", "roadmaps:edit", "roadmaps:publish", "tags:edit"],
  {
    id: "role-lead",
    name: "Product Lead",
    systemKey: "product_lead",
  },
)

const viewerSession = sessionFor([], {
  id: "role-viewer",
  name: "Viewer",
  systemKey: "viewer",
})

const items = [
  createTestRoadmapItem("Online booking", {
    id: "0190f1c2-0000-7000-8000-0000000000a1",
  }),
]

function main() {
  return within(screen.getByRole("main"))
}

function cardFor(title: string) {
  const link = main().getByRole("link", { name: title })
  const item = link.closest("li")
  if (!item) throw new Error(`Expected card <li> for ${title}`)
  return { link, item: within(item) }
}

describe("RoadmapsPage API-mode change cues (STY-189 S1, S4, S5, D9–D15)", () => {
  it("shows 1C card cues across All and Assigned views without stage tags, keeping totals and navigation unchanged (S1, D4, D9, D10)", async () => {
    const user = userEvent.setup()
    const roadmaps: Roadmap[] = [
      createTestRoadmap("nhs-wales-app", "NHS Wales App", {
        family: CITIZEN_SERVICES,
        published: true,
        canEdit: true,
        hasScratch: true,
        statusLabel: { en: "Live", cy: "Byw" },
        draftStatus: PUBLISHED_WITH_DRAFT,
      }),
      createTestRoadmap("patient-portal", "Patient portal", {
        family: CITIZEN_SERVICES,
        published: false,
        canEdit: true,
        hasScratch: false,
        statusLabel: { en: "Alpha", cy: "Alffa" },
        draftStatus: NEVER_PUBLISHED,
      }),
      createTestRoadmap("prescribing", "Electronic prescribing", {
        family: SINGLE_RECORD,
        published: true,
        canEdit: false,
        canPublish: false,
        hasScratch: false,
        statusLabel: { en: "Live", cy: "Byw" },
        draftStatus: PUBLISHED_WITH_DRAFT,
      }),
      createTestRoadmap("radiology", "Radiology requests", {
        family: SINGLE_RECORD,
        published: true,
        canEdit: true,
        hasScratch: false,
        statusLabel: { en: "Beta", cy: "Beta" },
        draftStatus: PUBLISHED_UP_TO_DATE,
      }),
    ]

    await renderWithProviders({
      authMode: "api",
      authState: apiConnected(productLeadSession),
      path: "/dhcw/",
      roadmaps,
    })

    await main().findByRole("link", { name: "NHS Wales App" })

    // Page totals stay untouched (D10).
    expect(main().getByText("4 roadmaps, 1 not published")).toBeInTheDocument()

    // Product-stage tags (Live, Alpha, Beta) are removed from cards while the service
    // Beta banner outside <main> remains untouched (D4).
    expect(main().queryByText("Live")).toBeNull()
    expect(main().queryByText("Alpha")).toBeNull()
    expect(main().queryByText("Beta")).toBeNull()

    // Card with both cues.
    const app = cardFor("NHS Wales App")
    expect(app.item.getByText("Assigned to you")).toBeInTheDocument()
    expect(app.item.getByText("Unpublished draft changes")).toBeInTheDocument()
    expect(app.item.getByText("Your private edits")).toBeInTheDocument()

    // Never-published card: Not published only, no change-status line.
    const portal = cardFor("Patient portal")
    expect(portal.item.getByText("Not published")).toBeInTheDocument()
    expect(portal.item.queryByText("Unpublished draft changes")).toBeNull()
    expect(portal.item.queryByText("Your private edits")).toBeNull()

    // Another lead's roadmap with unpublished shared draft changes: shared cue only.
    const prescribing = cardFor("Electronic prescribing")
    expect(
      prescribing.item.getByText("Unpublished draft changes"),
    ).toBeInTheDocument()
    expect(prescribing.item.queryByText("Your private edits")).toBeNull()

    // Published and up to date: no change-status line.
    const radiology = cardFor("Radiology requests")
    expect(radiology.item.queryByText("Unpublished draft changes")).toBeNull()
    expect(radiology.item.queryByText("Your private edits")).toBeNull()

    // Switch to Assigned view: same 1C cues appear on assigned cards.
    await user.click(main().getByRole("button", { name: /Assigned to you/ }))
    const assignedApp = cardFor("NHS Wales App")
    expect(
      assignedApp.item.getByText("Unpublished draft changes"),
    ).toBeInTheDocument()
    expect(assignedApp.item.getByText("Your private edits")).toBeInTheDocument()
    expect(
      main().queryByRole("link", { name: "Electronic prescribing" }),
    ).toBeNull()

    // Navigation stays untouched on tab-only wording until STY-219 (D9).
    const nav = screen.queryByRole("navigation", { name: "Roadmaps" })
    if (nav) {
      expect(
        within(nav).queryByText(
          /unpublished draft changes|your private edits/i,
        ),
      ).toBeNull()
    }
  })

  it("shows Unpublished draft changes to a Viewer and never Your private edits (S1, D6)", async () => {
    const roadmaps: Roadmap[] = [
      createTestRoadmap("shared-care", "Shared care record", {
        published: true,
        canEdit: false,
        canPublish: false,
        hasScratch: false,
        draftStatus: PUBLISHED_WITH_DRAFT,
      }),
      createTestRoadmap("patient-portal", "Patient portal", {
        published: false,
        canEdit: false,
        canPublish: false,
        hasScratch: false,
        draftStatus: NEVER_PUBLISHED,
      }),
    ]

    await renderWithProviders({
      authMode: "api",
      authState: apiConnected(viewerSession),
      path: "/dhcw/",
      roadmaps,
    })

    await main().findByRole("link", { name: "Shared care record" })
    const shared = cardFor("Shared care record")
    expect(
      shared.item.getByText("Unpublished draft changes"),
    ).toBeInTheDocument()
    expect(shared.item.queryByText("Your private edits")).toBeNull()
    expect(main().queryByText("Your private edits")).toBeNull()
  })

  it("updates card cues without full list refetch across sync, Save + edit in flight, publish, rollback, unpublish and confirmed Discard (S4, D12–D14)", async () => {
    const scratch = createControlledScratchRepository()
    const baseRoadmap = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
      published: true,
      canEdit: true,
      canPublish: true,
      hasScratch: false,
      draftStatus: PUBLISHED_UP_TO_DATE,
    })
    const repository = createInMemoryRoadmapRepository([baseRoadmap], {
      [baseRoadmap.id]: items,
    })
    const listSpy = vi.spyOn(repository, "listRoadmaps")

    const { heldState, queryClient } = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(productLeadSession),
      path: "/dhcw/",
      repository,
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratch.repository : null,
    })

    await main().findByRole("link", { name: "NHS Wales App" })
    expect(listSpy).toHaveBeenCalledTimes(1)
    expect(
      cardFor("NHS Wales App").item.queryByText("Your private edits"),
    ).toBeNull()

    // Confirmed PUT updates cached hasScratch and card without refetching listRoadmaps.
    const controller = heldState.scratchSync.controllerFor(
      "dhcw",
      baseRoadmap.id,
    )
    await act(async () => {
      await syncRoadmapEdit(
        controller,
        scratch,
        heldState.pendingChanges.storeFor("dhcw"),
        baseRoadmap,
        () => editRoadmap(NO_CHANGES, baseRoadmap, { title: "Draft edit 1" }),
        { items },
      )
    })
    expect(listSpy).toHaveBeenCalledTimes(1)
    expect(
      cardFor("NHS Wales App").item.getByText("Your private edits"),
    ).toBeInTheDocument()
    expect(
      cardFor("NHS Wales App").item.queryByText("Unpublished draft changes"),
    ).toBeNull()

    // S4: Save to shared draft + second edit while Save is in flight.
    const savedRoadmap: Roadmap = {
      ...baseRoadmap,
      hasScratch: false,
      draftStatus: PUBLISHED_WITH_DRAFT,
    }
    await act(async () => {
      const saving = controller?.saveDraft({
        afterSaved: ({ roadmap: fresh }) => {
          patchQueryData<readonly Roadmap[]>(
            queryClient,
            roadmapKeysFor("dhcw").list(),
            (listed) =>
              listed.map((each) => (each.id === fresh.id ? fresh : each)),
          )
          return Promise.resolve({ settleNow: true, items })
        },
      })
      await flushMicrotasks()
      heldState.pendingChanges
        .storeFor("dhcw")
        .update(baseRoadmap.id, (current) =>
          editRoadmap(current, baseRoadmap, {
            title: "Draft edit 2 during Save",
          }),
        )
      await flushMicrotasks()
      scratch.draftSaves[0]?.control.resolve({
        status: "saved",
        public: true,
        replayed: false,
        roadmap: savedRoadmap,
      })
      await saving
    })

    // Both cues appear immediately BEFORE the follow-up PUT for edit 2 settles!
    expect(listSpy).toHaveBeenCalledTimes(1)
    expect(scratch.writes).toHaveLength(2)
    expect(
      cardFor("NHS Wales App").item.getByText("Unpublished draft changes"),
    ).toBeInTheDocument()
    expect(
      cardFor("NHS Wales App").item.getByText("Your private edits"),
    ).toBeInTheDocument()

    // Settle follow-up PUT -> both cues remain.
    await act(async () => {
      scratch.writes[1]?.control.resolve(
        written(SCRATCH_TEST_VERSION_1, SCRATCH_TEST_TIME_1),
      )
      await flushMicrotasks()
    })
    expect(
      cardFor("NHS Wales App").item.getByText("Unpublished draft changes"),
    ).toBeInTheDocument()
    expect(
      cardFor("NHS Wales App").item.getByText("Your private edits"),
    ).toBeInTheDocument()

    // Publish latest -> removes only shared cue, keeps private cue.
    act(() => {
      patchQueryData<readonly Roadmap[]>(
        queryClient,
        roadmapKeysFor("dhcw").list(),
        (listed) =>
          applyPublicationUpdate(
            listed,
            {
              ...savedRoadmap,
              hasScratch: true,
              draftStatus: {
                latestSnapshotId: "snap-2",
                publication: {
                  snapshotId: "snap-2",
                  publishedAt: "2026-12-18T10:00:00Z",
                },
                hasUnpublishedChanges: false,
              },
            },
            { replayed: false },
          ),
      )
    })
    await waitFor(() => {
      expect(
        cardFor("NHS Wales App").item.queryByText("Unpublished draft changes"),
      ).toBeNull()
    })
    expect(
      cardFor("NHS Wales App").item.getByText("Your private edits"),
    ).toBeInTheDocument()

    // Publish earlier version -> brings shared cue back, keeps private cue.
    act(() => {
      patchQueryData<readonly Roadmap[]>(
        queryClient,
        roadmapKeysFor("dhcw").list(),
        (listed) =>
          applyPublicationUpdate(
            listed,
            {
              ...savedRoadmap,
              hasScratch: true,
              draftStatus: {
                latestSnapshotId: "snap-2",
                publication: {
                  snapshotId: "snap-1",
                  publishedAt: "2026-12-18T10:05:00Z",
                },
                hasUnpublishedChanges: true,
              },
            },
            { replayed: false },
          ),
      )
    })
    await waitFor(() => {
      expect(
        cardFor("NHS Wales App").item.getByText("Unpublished draft changes"),
      ).toBeInTheDocument()
    })
    expect(
      cardFor("NHS Wales App").item.getByText("Your private edits"),
    ).toBeInTheDocument()

    // Unpublish -> replaces shared cue with Not published, keeps private cue.
    act(() => {
      patchQueryData<readonly Roadmap[]>(
        queryClient,
        roadmapKeysFor("dhcw").list(),
        (listed) =>
          applyPublicationUpdate(
            listed,
            {
              ...savedRoadmap,
              published: false,
              hasScratch: true,
              draftStatus: NEVER_PUBLISHED,
            },
            {
              replayed: false,
              expectedPublishedAt: "2026-12-18T10:05:00Z",
              expectedPublishedSnapshotId: "snap-1",
            },
          ),
      )
    })
    await waitFor(() => {
      expect(
        cardFor("NHS Wales App").item.getByText("Not published"),
      ).toBeInTheDocument()
    })
    expect(
      cardFor("NHS Wales App").item.queryByText("Unpublished draft changes"),
    ).toBeNull()
    expect(
      cardFor("NHS Wales App").item.getByText("Your private edits"),
    ).toBeInTheDocument()

    // Discard stays visible until server DELETE confirms (D12).
    let discarding: Promise<unknown> | undefined
    await act(async () => {
      discarding = controller?.discard()
      await flushMicrotasks()
    })
    expect(
      cardFor("NHS Wales App").item.getByText("Your private edits"),
    ).toBeInTheDocument()
    await act(async () => {
      scratch.discards[0]?.control.resolve({ status: "discarded" })
      await discarding
    })
    expect(
      cardFor("NHS Wales App").item.queryByText("Your private edits"),
    ).toBeNull()
    expect(listSpy).toHaveBeenCalledTimes(1)
  })

  it("clears a stale Tab B synced copy on Refresh, keeps unsynced edits until access loss, and retains last confirmed list across refresh failure and session expiry (S5, D11–D12, D14–D15)", async () => {
    const user = userEvent.setup()
    const scratch = createControlledScratchRepository()
    let current: Roadmap = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
      published: true,
      canEdit: true,
      hasScratch: true,
      draftStatus: PUBLISHED_UP_TO_DATE,
    })
    let nextError: AppError | null = null
    const baseRepo = createInMemoryRoadmapRepository([current], {
      "nhs-wales-app": items,
    })
    const repository = {
      ...baseRepo,
      listRoadmaps: vi.fn(() =>
        nextError ? Promise.reject(nextError) : Promise.resolve([current]),
      ),
    }

    const { heldState, authClient, queryClient } = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(productLeadSession),
      path: "/dhcw/",
      repository,
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratch.repository : null,
    })

    await main().findByRole("link", { name: "NHS Wales App" })

    // Hydrate Tab B with Carys's synced edit.
    const controller = heldState.scratchSync.controllerFor(
      "dhcw",
      "nhs-wales-app",
    )
    await act(async () => {
      await syncRoadmapEdit(
        controller,
        scratch,
        heldState.pendingChanges.storeFor("dhcw"),
        current,
        () => editRoadmap(NO_CHANGES, current, { title: "Synced copy" }),
        { items },
      )
    })
    expect(
      cardFor("NHS Wales App").item.getByText("Your private edits"),
    ).toBeInTheDocument()

    // Tab A saves the shared draft; Refresh in Tab B returns hasScratch: false.
    current = {
      ...current,
      hasScratch: false,
      draftStatus: PUBLISHED_WITH_DRAFT,
    }
    await user.click(main().getByRole("button", { name: "Refresh" }))
    await screen.findByText("Unpublished draft changes")
    expect(
      cardFor("NHS Wales App").item.queryByText("Your private edits"),
    ).toBeNull()

    // Make a genuinely unsynced local edit in Tab B (PUT not settled yet).
    await act(async () => {
      heldState.pendingChanges
        .storeFor("dhcw")
        .update("nhs-wales-app", (prev) =>
          editRoadmap(prev, current, { title: "New unsynced edit" }),
        )
      await flushMicrotasks()
    })
    expect(
      cardFor("NHS Wales App").item.getByText("Your private edits"),
    ).toBeInTheDocument()

    // Failed Refresh retains the last confirmed list + cues beside the existing alert (D14).
    nextError = new AppError("network", { retryable: false })
    await user.click(main().getByRole("button", { name: "Refresh" }))
    expect(await main().findByRole("alert")).toBeInTheDocument()
    expect(
      cardFor("NHS Wales App").item.getByText("Unpublished draft changes"),
    ).toBeInTheDocument()
    expect(
      cardFor("NHS Wales App").item.getByText("Your private edits"),
    ).toBeInTheDocument()

    // Session expiry retains the last confirmed list + cues for the same person and tenant (D14).
    act(() => {
      authClient.reportUnauthenticated()
    })
    expect(
      cardFor("NHS Wales App").item.getByText("Unpublished draft changes"),
    ).toBeInTheDocument()
    expect(
      cardFor("NHS Wales App").item.getByText("Your private edits"),
    ).toBeInTheDocument()

    // Reconnect same person, then Refresh brings back canEdit: false -> private cue disappears
    // immediately while PendingChangesStore and STY-198 atRiskSource stay intact (D12, D15).
    nextError = null
    current = {
      ...current,
      canEdit: false,
      canPublish: false,
      hasScratch: false,
    }
    act(() => {
      authClient.setState(apiConnected(productLeadSession))
    })
    await user.click(main().getByRole("button", { name: "Refresh" }))
    await act(async () => {
      await flushMicrotasks()
    })
    expect(
      cardFor("NHS Wales App").item.queryByText("Your private edits"),
    ).toBeNull()
    expect(
      cardFor("NHS Wales App").item.getByText("Unpublished draft changes"),
    ).toBeInTheDocument()
    expect(
      heldState.pendingChanges
        .storeFor("dhcw")
        .getSnapshot()
        .changes.has("nhs-wales-app"),
    ).toBe(true)
    expect(atRiskSource("api", heldState).count()).toBe(1)

    // First-load error with no prior list uses panel retry (never empty list), and sign-out
    // clears all cached roadmaps so nothing leaks to a subsequent viewer (D14).
    act(() => {
      authClient.disconnect()
    })
    expect(
      queryClient.getQueryData(roadmapKeysFor("dhcw").list()),
    ).toBeUndefined()
  })

  it("shows the error panel when the initial read fails with no prior list and keeps a genuinely empty list empty (D14)", async () => {
    const failingRepo = {
      ...createInMemoryRoadmapRepository([]),
      listRoadmaps: vi.fn(() =>
        Promise.reject(new AppError("network", { retryable: true })),
      ),
    }
    const failed = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(productLeadSession),
      path: "/dhcw/",
      repository: failingRepo,
    })
    expect(
      await main().findByRole("button", { name: "Retry" }),
    ).toBeInTheDocument()
    expect(main().queryByText(/No roadmaps yet/i)).toBeNull()
    failed.unmount()

    await renderWithProviders({
      authMode: "api",
      authState: apiConnected(productLeadSession),
      path: "/dhcw/",
      roadmaps: [],
    })
    expect(
      await main().findByRole("heading", { name: /No roadmaps/i }),
    ).toBeInTheDocument()
  })
})
