import { act } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { NO_CHANGE_CUES } from "@/domain/roadmap/roadmap-change-cues"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { flushMicrotasks } from "@/test/deferred"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { atRiskSource } from "../editing/at-risk-source"
import { editRoadmap } from "../editing/pending-changes"
import {
  createControlledScratchRepository,
  hydrateControllerAbsent,
  SCRATCH_TEST_TIME_1,
  SCRATCH_TEST_VERSION_1,
  syncRoadmapEdit,
  written,
} from "../editing/testing/controlled-scratch-repository"
import { useRoadmapChangeCues } from "./use-roadmap-change-cues"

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

const items = [
  createTestRoadmapItem("Online booking", {
    id: "0190f1c2-0000-7000-8000-0000000000a1",
  }),
]

const carysSession = createTestApiSession({
  personId: "0190f1c2-0000-7000-8000-0000000000c1",
  memberships: [
    {
      tenantId: "a1b2c3d4-0000-4000-8000-000000000002",
      tenantSlug: "dhcw",
      name: { en: "DHCW", cy: "IGDC" },
      role: {
        id: "a1b2c3d4-0000-4000-8000-000000000003",
        name: "Product Lead",
        systemKey: "product_lead",
      },
      permissions: ["roadmaps:edit", "roadmaps:publish"],
    },
    {
      tenantId: "a1b2c3d4-0000-4000-8000-000000000004",
      tenantSlug: "cwm-aur",
      name: { en: "Cwm Aur", cy: "Cwm Aur" },
      role: {
        id: "a1b2c3d4-0000-4000-8000-000000000005",
        name: "Product Lead",
        systemKey: "product_lead",
      },
      permissions: ["roadmaps:edit"],
    },
  ],
})

describe("useRoadmapChangeCues (STY-189 S1, S4, S5, D9, D11–D15)", () => {
  it("returns undefined byId in Google Sheets mode, when signed out, or while the list is unread, and an empty Map for an empty list", () => {
    const roadmap = createTestRoadmap("app", "NHS Wales App", {
      published: true,
      canEdit: true,
      hasScratch: true,
      draftStatus: PUBLISHED_WITH_DRAFT,
    })

    const sheets = renderHookWithProviders(
      () => useRoadmapChangeCues([roadmap]),
      {
        authMode: "sheets",
        authState: { status: "connected", expiresAt: Date.now() + 60_000 },
      },
    )
    expect(sheets.result.current.byId).toBeUndefined()
    expect(sheets.result.current.of(roadmap)).toBe(NO_CHANGE_CUES)

    const signedOut = renderHookWithProviders(
      () => useRoadmapChangeCues([roadmap]),
      {
        authMode: "api",
        authState: { status: "ready" },
        scope: () => "dhcw",
      },
    )
    expect(signedOut.result.current.byId).toBeUndefined()

    const unread = renderHookWithProviders(
      () => useRoadmapChangeCues(undefined),
      {
        authMode: "api",
        authState: apiConnected(carysSession),
        scope: () => "dhcw",
      },
    )
    expect(unread.result.current.byId).toBeUndefined()

    const empty = renderHookWithProviders(() => useRoadmapChangeCues([]), {
      authMode: "api",
      authState: apiConnected(carysSession),
      scope: () => "dhcw",
    })
    expect(empty.result.current.byId?.size).toBe(0)
  })

  it("keeps cues visible for the same person and tenant while the session is expired (D14)", () => {
    const roadmap = createTestRoadmap("app", "NHS Wales App", {
      published: true,
      canEdit: true,
      hasScratch: true,
      draftStatus: PUBLISHED_WITH_DRAFT,
    })

    const { result } = renderHookWithProviders(
      () => useRoadmapChangeCues([roadmap]),
      {
        authMode: "api",
        authState: { status: "expired", session: carysSession },
        scope: () => "dhcw",
      },
    )

    expect(result.current.byId?.size).toBe(1)
    expect(result.current.of(roadmap)).toEqual({
      unpublishedDraft: true,
      privateEdits: true,
    })
  })

  it("distinguishes a stale synced copy from genuinely unsynced local edits on refresh and drops private edits on access loss without affecting STY-198 warnings (S5, D11–D12, D15)", async () => {
    const scratch = createControlledScratchRepository()
    const initial = createTestRoadmap("app", "NHS Wales App", {
      published: true,
      canEdit: true,
      hasScratch: true,
      draftStatus: PUBLISHED_UP_TO_DATE,
    })
    let currentRoadmaps: readonly Roadmap[] = [initial]

    const { result, rerender, heldState } = renderHookWithProviders(
      () => useRoadmapChangeCues(currentRoadmaps),
      {
        authMode: "api",
        authState: apiConnected(carysSession),
        scope: () => "dhcw",
        scratchRepositoryFor: (tenant) =>
          tenant === "dhcw" ? scratch.repository : null,
      },
    )

    const controller = heldState.scratchSync.controllerFor("dhcw", "app")
    await act(async () => {
      await syncRoadmapEdit(
        controller,
        scratch,
        heldState.pendingChanges.storeFor("dhcw"),
        initial,
        () => editRoadmap(NO_CHANGES, initial, { title: "Synced in Tab B" }),
        { items },
      )
    })
    expect(result.current.of(initial)).toEqual({
      unpublishedDraft: false,
      privateEdits: true,
    })

    // Tab A saves the shared draft; Tab B refreshes the list and gets hasScratch: false.
    // Tab B's previously synced copy still sits in PendingChangesStore, but its unsynced
    // delta is empty so it no longer qualifies as Your private edits (S5, D11).
    const afterTabASave = {
      ...initial,
      hasScratch: false,
      draftStatus: PUBLISHED_WITH_DRAFT,
    }
    currentRoadmaps = [afterTabASave]
    rerender()
    expect(
      heldState.pendingChanges
        .storeFor("dhcw")
        .getSnapshot()
        .changes.has("app"),
    ).toBe(true)
    expect(result.current.of(afterTabASave)).toEqual({
      unpublishedDraft: true,
      privateEdits: false,
    })

    // A genuinely new unsynced edit in Tab B immediately brings back Your private edits.
    await act(async () => {
      heldState.pendingChanges
        .storeFor("dhcw")
        .update("app", (current) =>
          editRoadmap(current, initial, { title: "New unsynced edit" }),
        )
      await flushMicrotasks()
    })
    expect(result.current.of(afterTabASave)).toEqual({
      unpublishedDraft: true,
      privateEdits: true,
    })

    // Loss of edit access overrides privateEdits immediately while leaving PendingChangesStore
    // and STY-198 atRiskSource intact (D12, D15).
    const afterAccessLoss = {
      ...afterTabASave,
      canEdit: false,
      hasScratch: false,
    }
    currentRoadmaps = [afterAccessLoss]
    rerender()
    expect(result.current.of(afterAccessLoss)).toEqual({
      unpublishedDraft: true,
      privateEdits: false,
    })
    expect(
      heldState.pendingChanges
        .storeFor("dhcw")
        .getSnapshot()
        .changes.has("app"),
    ).toBe(true)
    expect(atRiskSource("api", heldState).count()).toBe(1)
  })

  it("isolates unsynced local edits by tenant and handles S4 save + in-flight edit + publication transitions", async () => {
    const dhcwScratch = createControlledScratchRepository()
    const cwmAurScratch = createControlledScratchRepository()
    const roadmap = createTestRoadmap("app", "NHS Wales App", {
      published: true,
      canEdit: true,
      hasScratch: false,
      draftStatus: PUBLISHED_UP_TO_DATE,
    })
    let currentScope: string | null = "dhcw"
    let currentRoadmaps: readonly Roadmap[] = [roadmap]

    const { result, rerender, heldState } = renderHookWithProviders(
      () => useRoadmapChangeCues(currentRoadmaps),
      {
        authMode: "api",
        authState: apiConnected(carysSession),
        scope: () => currentScope,
        scratchRepositoryFor: (tenant) =>
          tenant === "dhcw"
            ? dhcwScratch.repository
            : tenant === "cwm-aur"
              ? cwmAurScratch.repository
              : null,
      },
    )

    // Unsynced edit in cwm-aur never leaks into dhcw's cues for the same roadmap ID.
    const cwmCtrl = heldState.scratchSync.controllerFor("cwm-aur", "app")
    await act(async () => {
      await hydrateControllerAbsent(cwmCtrl, cwmAurScratch, roadmap, items)
      heldState.pendingChanges
        .storeFor("cwm-aur")
        .update("app", () =>
          editRoadmap(NO_CHANGES, roadmap, { title: "Cwm Aur edit" }),
        )
      await flushMicrotasks()
    })
    expect(result.current.of(roadmap)).toBe(NO_CHANGE_CUES)

    // Switching scope to cwm-aur surfaces cwm-aur's unsynced edit; switching back to dhcw clears it.
    currentScope = "cwm-aur"
    rerender()
    expect(result.current.of(roadmap)).toEqual({
      unpublishedDraft: false,
      privateEdits: true,
    })
    currentScope = "dhcw"
    rerender()
    expect(result.current.of(roadmap)).toBe(NO_CHANGE_CUES)

    // S4: Carys edits in dhcw, starts Save, makes another edit during Save, and Save succeeds.
    const dhcwCtrl = heldState.scratchSync.controllerFor("dhcw", "app")
    await act(async () => {
      await syncRoadmapEdit(
        dhcwCtrl,
        dhcwScratch,
        heldState.pendingChanges.storeFor("dhcw"),
        roadmap,
        () => editRoadmap(NO_CHANGES, roadmap, { title: "First edit" }),
        { items },
      )
    })

    const savedRoadmap = {
      ...roadmap,
      hasScratch: false,
      draftStatus: PUBLISHED_WITH_DRAFT,
    }
    let savePromise: Promise<unknown> | undefined
    await act(async () => {
      savePromise = dhcwCtrl?.saveDraft()
      await flushMicrotasks()
      // Second edit made while Save is in flight.
      heldState.pendingChanges
        .storeFor("dhcw")
        .update("app", (current) =>
          editRoadmap(current, roadmap, { title: "Second edit during Save" }),
        )
      await flushMicrotasks()
      dhcwScratch.draftSaves[0]?.control.resolve({
        status: "saved",
        public: true,
        replayed: false,
        roadmap: savedRoadmap,
      })
      await savePromise
    })

    // Immediately after Save (before the next PUT completes): both cues appear!
    currentRoadmaps = [savedRoadmap]
    rerender()
    expect(dhcwScratch.writes).toHaveLength(2)
    expect(result.current.of(savedRoadmap)).toEqual({
      unpublishedDraft: true,
      privateEdits: true,
    })

    // Next PUT completes -> server hasScratch becomes true, both cues stay.
    await act(async () => {
      dhcwScratch.writes[1]?.control.resolve(
        written(SCRATCH_TEST_VERSION_1, SCRATCH_TEST_TIME_1),
      )
      await flushMicrotasks()
    })
    const syncedSecond = { ...savedRoadmap, hasScratch: true }
    currentRoadmaps = [syncedSecond]
    rerender()
    expect(result.current.of(syncedSecond)).toEqual({
      unpublishedDraft: true,
      privateEdits: true,
    })

    // Publish latest -> removes only shared cue; private cue stays.
    const publishedLatest = {
      ...syncedSecond,
      draftStatus: PUBLISHED_UP_TO_DATE,
    }
    currentRoadmaps = [publishedLatest]
    rerender()
    expect(result.current.of(publishedLatest)).toEqual({
      unpublishedDraft: false,
      privateEdits: true,
    })

    // Publish earlier version -> restores shared cue; private cue stays.
    const publishedEarlier = {
      ...syncedSecond,
      draftStatus: PUBLISHED_WITH_DRAFT,
    }
    currentRoadmaps = [publishedEarlier]
    rerender()
    expect(result.current.of(publishedEarlier)).toEqual({
      unpublishedDraft: true,
      privateEdits: true,
    })

    // Unpublish -> clears shared cue (card shows Not published); private cue stays.
    const unpublished = {
      ...syncedSecond,
      published: false,
      draftStatus: NEVER_PUBLISHED,
    }
    currentRoadmaps = [unpublished]
    rerender()
    expect(result.current.of(unpublished)).toEqual({
      unpublishedDraft: false,
      privateEdits: true,
    })
  })
})
