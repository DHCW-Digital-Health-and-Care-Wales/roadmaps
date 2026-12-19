import { QueryClient } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { flushMicrotasks } from "@/test/deferred"

import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { createWriteHoldStore } from "../write-hold/write-hold-store"
import { atRiskSource } from "./at-risk-source"
import { createAppHeldState, createHeldState } from "./held-state"
import { editRoadmap } from "./pending-changes"
import { createPendingChangesRegistry } from "./pending-changes-registry"
import { createScratchSyncRegistry } from "./scratch-sync-registry"
import {
  createControlledScratchRepository,
  hydrateControllerAbsent,
  loaded,
  SCRATCH_TEST_TIME_1,
  SCRATCH_TEST_VERSION_1,
  syncRoadmapEdit,
} from "./testing/controlled-scratch-repository"

const roadmap = createTestRoadmap("producta", "Product A", { canEdit: true })
const items = [
  createTestRoadmapItem("Online booking", {
    id: "0190f1c2-0000-7000-8000-0000000000a1",
  }),
]

/** A tab holding DHCW, with changes or not, and Cwm Aur, with a change and a hold of its own. */
function setup({ changed = false }: { changed?: boolean } = {}) {
  const pendingChanges = createPendingChangesRegistry()
  const writeHold = createWriteHoldStore()
  const forgetTenantData = vi.fn<(tenantSlug: string) => void>()
  const change = (tenantSlug: string) => {
    const store = pendingChanges.storeFor(tenantSlug)
    store.update("producta", () =>
      editRoadmap(NO_CHANGES, roadmap, { title: "Product A2" }),
    )
    store.showNotice("producta", {
      action: "publish",
      kind: "failed",
      error: "network",
    })
  }
  if (changed) change("dhcw")
  change("cwm-aur")
  const held = createHeldState({ pendingChanges, writeHold, forgetTenantData })
  held.holdTenant("dhcw")
  held.holdTenant("cwm-aur")
  held.draftSession.saveReturnState("dhcw", "producta", {
    scrollY: 180,
    focusTarget: "view-published-version",
  })
  held.draftSession.writeHistoryFilter("dhcw", "producta", "published")
  held.draftSession.writeHistoryScrollTop("dhcw", "producta", "published", 140)
  held.draftSession.saveReturnState("cwm-aur", "producta", {
    scrollY: 260,
    focusTarget: "heading",
  })
  held.draftSession.writeHistoryFilter("cwm-aur", "producta", "published")
  held.draftSession.writeHistoryScrollTop(
    "cwm-aur",
    "producta",
    "published",
    95,
  )
  const holds = {
    dhcw: writeHold.hold({
      write: "publish",
      landed: true,
      tenantSlug: "dhcw",
      reads: ["roadmaps"],
    }),
    cwmAur: writeHold.hold({
      write: "added",
      landed: false,
      tenantSlug: "cwm-aur",
      reads: ["roadmaps"],
    }),
  }
  return { held, pendingChanges, writeHold, forgetTenantData, holds }
}

/** Whether `promise` has settled, once pending callbacks have run. */
async function hasSettled(promise: Promise<void>): Promise<boolean> {
  let done = false
  void promise.then(() => {
    done = true
  })
  await Promise.resolve()
  await Promise.resolve()
  return done
}

describe("createHeldState (STY-109 D10, D14, D17)", () => {
  it("remembers each tenant the tab has held", () => {
    const { held } = setup()
    held.holdTenant("other")

    expect([...held.getSnapshot().tenants]).toEqual([
      "dhcw",
      "cwm-aur",
      "other",
    ])
  })

  it.each<["sign-out" | "person-mismatch", boolean]>([
    ["sign-out", false],
    ["person-mismatch", false],
    ["sign-out", true],
    ["person-mismatch", true],
  ])(
    "lets go of every tenant's pending changes, their notices and the write hold on %s (DHCW changed: %s)",
    async (reason, changed) => {
      const { held, pendingChanges, writeHold, holds } = setup({ changed })

      held.discard(reason)

      expect(pendingChanges.changedRoadmapCount()).toBe(0)
      for (const tenantSlug of ["dhcw", "cwm-aur"]) {
        expect(
          pendingChanges.storeFor(tenantSlug).getSnapshot().notices.size,
        ).toBe(0)
      }
      expect(held.draftSession.takeReturnState("dhcw", "producta")).toBeNull()
      expect(
        held.draftSession.takeReturnState("cwm-aur", "producta"),
      ).toBeNull()
      expect(held.draftSession.readHistoryFilter("dhcw", "producta")).toBe(
        "all",
      )
      expect(
        held.draftSession.readHistoryScrollTop("dhcw", "producta", "published"),
      ).toBeNull()
      expect(held.draftSession.readHistoryFilter("cwm-aur", "producta")).toBe(
        "all",
      )
      expect(
        held.draftSession.readHistoryScrollTop(
          "cwm-aur",
          "producta",
          "published",
        ),
      ).toBeNull()
      expect(writeHold.getSnapshot()).toBeNull()
      await expect(holds.dhcw).resolves.toBeUndefined()
      await expect(holds.cwmAur).resolves.toBeUndefined()
    },
  )

  it("lets go of a removed tenant's pending changes, notices, held writes and data alone (STY-129 S3)", async () => {
    const { held, pendingChanges, writeHold, forgetTenantData, holds } = setup({
      changed: true,
    })

    held.discard("tenant-removed", "dhcw")

    const dhcw = pendingChanges.storeFor("dhcw").getSnapshot()
    expect(dhcw.changes.size).toBe(0)
    expect(dhcw.notices.size).toBe(0)
    const cwmAur = pendingChanges.storeFor("cwm-aur").getSnapshot()
    expect(cwmAur.changes.size).toBe(1)
    expect(cwmAur.notices.size).toBe(1)
    expect(held.draftSession.takeReturnState("dhcw", "producta")).toBeNull()
    expect(held.draftSession.readHistoryFilter("dhcw", "producta")).toBe("all")
    expect(
      held.draftSession.readHistoryScrollTop("dhcw", "producta", "published"),
    ).toBeNull()
    expect(held.draftSession.takeReturnState("cwm-aur", "producta")).toEqual({
      scrollY: 260,
      focusTarget: "heading",
    })
    expect(held.draftSession.readHistoryFilter("cwm-aur", "producta")).toBe(
      "published",
    )
    expect(
      held.draftSession.readHistoryScrollTop(
        "cwm-aur",
        "producta",
        "published",
      ),
    ).toBe(95)
    expect(await hasSettled(holds.dhcw)).toBe(true)
    expect(await hasSettled(holds.cwmAur)).toBe(false)
    expect(writeHold.getSnapshot()?.reads).toEqual([
      { tenantSlug: "cwm-aur", read: "roadmaps" },
    ])
    expect(forgetTenantData).toHaveBeenCalledExactlyOnceWith("dhcw")
  })

  it.each([true, false])(
    "says whether any tenant's changes went on person-mismatch (DHCW changed: %s)",
    (changed) => {
      const { held, pendingChanges } = setup({ changed })
      if (!changed) pendingChanges.storeFor("cwm-aur").discardAll()

      held.discard("person-mismatch")

      expect(held.getSnapshot().notice).toEqual({
        reason: "person-mismatch",
        changesDiscarded: changed,
      })
    },
  )

  it.each([true, false])(
    "says whether the removed tenant's own changes went (changed: %s)",
    (changed) => {
      // Cwm Aur's change stays, and so says nothing here.
      const { held } = setup({ changed })

      held.discard("tenant-removed", "dhcw")

      expect(held.getSnapshot().notice).toEqual({
        reason: "tenant-removed",
        changesDiscarded: changed,
      })
    },
  )

  it("says nothing of a sign-out the person confirmed", () => {
    const { held } = setup({ changed: true })

    held.discard("sign-out")

    expect(held.getSnapshot().notice).toBeNull()
  })

  it("forgets every tenant once the tab is signed out", () => {
    const { held } = setup()

    held.discard("person-mismatch")

    expect(held.getSnapshot().tenants.size).toBe(0)
  })

  it("forgets the removed tenant alone", () => {
    const { held } = setup()

    held.discard("tenant-removed", "dhcw")

    expect([...held.getSnapshot().tenants]).toEqual(["cwm-aur"])
  })

  it("keeps a notice until it is dismissed, or the next sign-out", () => {
    const { held } = setup()
    held.discard("tenant-removed", "dhcw")

    held.dismissNotice()
    expect(held.getSnapshot().notice).toBeNull()

    held.discard("person-mismatch")
    held.discard("sign-out")
    expect(held.getSnapshot().notice).toBeNull()
  })

  it.each([true, false])(
    "confirms a tenant the person left themselves, saying whether its changes went (changed: %s, STY-113 D14)",
    (changed) => {
      const { held } = setup({ changed })
      const organisation = { en: "DHCW", cy: "IGDC" }

      held.noteLeaving("dhcw", organisation)
      held.discard("tenant-removed", "dhcw")

      expect(held.getSnapshot().notice).toEqual({
        reason: "tenant-left",
        organisation,
        changesDiscarded: changed,
      })
      expect([...held.getSnapshot().tenants]).toEqual(["cwm-aur"])
    },
  )

  it("treats a removal as news once leaving is called off, or for another tenant", () => {
    const { held } = setup()
    const callOff = held.noteLeaving("dhcw", { en: "DHCW", cy: "IGDC" })

    held.discard("tenant-removed", "cwm-aur")
    expect(held.getSnapshot().notice).toMatchObject({
      reason: "tenant-removed",
    })
    callOff()
    held.discard("tenant-removed", "dhcw")
    expect(held.getSnapshot().notice).toMatchObject({
      reason: "tenant-removed",
    })
  })

  it.each(["tenant-removed", "tenant-left"] as const)(
    "reads cached server scratch presence before forgetting tenant data on %s (STY-198 S2, D2–D3)",
    (kind) => {
      const pendingChanges = createPendingChangesRegistry()
      const writeHold = createWriteHoldStore()
      const order: string[] = []
      const forgetTenantData = vi.fn((slug: string) => {
        order.push(`forget:${slug}`)
      })
      const hasCachedScratch = vi.fn((slug: string) => {
        order.push(`hasCachedScratch:${slug}`)
        return slug === "dhcw"
      })
      const held = createHeldState({
        pendingChanges,
        writeHold,
        forgetTenantData,
        hasCachedScratch,
      })
      held.holdTenant("dhcw")
      const organisation = { en: "DHCW", cy: "IGDC" }
      if (kind === "tenant-left") held.noteLeaving("dhcw", organisation)

      // No local pendingChanges in this tab (e.g. saved private edits on an unopened roadmap).
      held.discard("tenant-removed", "dhcw")

      expect(order).toEqual(["hasCachedScratch:dhcw", "forget:dhcw"])
      expect(held.getSnapshot().notice).toMatchObject({
        reason: kind,
        changesDiscarded: true,
      })
    },
  )

  it("reports person-mismatch changesDiscarded only when unsynced local edits exist, with zero DELETE (STY-198 S2, D15)", async () => {
    const pendingChanges = createPendingChangesRegistry()
    const writeHold = createWriteHoldStore()
    const scratch = createControlledScratchRepository()
    const scratchSync = createScratchSyncRegistry({
      pendingChanges,
      writeHold,
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratch.repository : null,
      getPersonId: () => "person-1",
    })
    const held = createHeldState({
      pendingChanges,
      writeHold,
      scratchSync,
      forgetTenantData: vi.fn(),
    })

    const controller = scratchSync.controllerFor("dhcw", "producta")
    await syncRoadmapEdit(
      controller,
      scratch,
      pendingChanges.storeFor("dhcw"),
      roadmap,
      () => editRoadmap(NO_CHANGES, roadmap, { title: "Synced edit" }),
      { items },
    )

    // Synced-only edits: person-mismatch clears local store without claiming unsynced edits were dropped.
    held.discard("person-mismatch")
    expect(held.getSnapshot().notice).toEqual({
      reason: "person-mismatch",
      changesDiscarded: false,
    })
    expect(pendingChanges.changedRoadmapCount()).toBe(0)
    expect(scratch.discards).toHaveLength(0)

    // Re-hydrate and make an unsynced in-flight edit: person-mismatch reports changesDiscarded: true.
    await hydrateControllerAbsent(controller, scratch, roadmap, items)
    pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Unsynced edit" }),
      )
    await flushMicrotasks()

    held.discard("person-mismatch")
    expect(held.getSnapshot().notice).toEqual({
      reason: "person-mismatch",
      changesDiscarded: true,
    })
    expect(pendingChanges.changedRoadmapCount()).toBe(0)
    expect(scratch.discards).toHaveLength(0)
  })

  it("patches the tenant's cached roadmap list on confirmed sync and discard without touching atRiskSource (STY-189 D13–D15)", async () => {
    const queryClient = new QueryClient()
    const scratch = createControlledScratchRepository()
    const initialUpdatedAt = 1_700_000_000_000
    queryClient.setQueryData(
      roadmapKeysFor("dhcw").list(),
      [
        createTestRoadmap("producta", "Product A", {
          canEdit: true,
          hasScratch: false,
        }),
      ],
      { updatedAt: initialUpdatedAt },
    )
    const held = createAppHeldState(queryClient, {
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratch.repository : null,
    })
    const atRisk = atRiskSource("api", held)
    const controller = held.scratchSync.controllerFor("dhcw", "producta")

    await syncRoadmapEdit(
      controller,
      scratch,
      held.pendingChanges.storeFor("dhcw"),
      roadmap,
      () => editRoadmap(NO_CHANGES, roadmap, { title: "Synced edit" }),
      { items },
    )

    // Confirmed PUT updates cached hasScratch without advancing dataUpdatedAt or
    // counting synced edits as at-risk for STY-198 leave warnings.
    const stateAfterSync = queryClient.getQueryState<readonly Roadmap[]>(
      roadmapKeysFor("dhcw").list(),
    )
    expect(stateAfterSync?.data?.[0]?.hasScratch).toBe(true)
    expect(stateAfterSync?.dataUpdatedAt).toBe(initialUpdatedAt)
    expect(atRisk.count()).toBe(0)

    // Confirmed DELETE clears cached hasScratch only after confirmation.
    const discarding = controller?.discard()
    await flushMicrotasks()
    expect(
      queryClient.getQueryData<readonly Roadmap[]>(
        roadmapKeysFor("dhcw").list(),
      )?.[0]?.hasScratch,
    ).toBe(true)
    scratch.discards[0]?.control.resolve({ status: "discarded" })
    await discarding
    expect(
      queryClient.getQueryData<readonly Roadmap[]>(
        roadmapKeysFor("dhcw").list(),
      )?.[0]?.hasScratch,
    ).toBe(false)
    expect(atRisk.count()).toBe(0)
  })

  it("does not let a delayed scratch GET restore hasScratch after a newer list refresh (STY-189 S5, D11)", async () => {
    const queryClient = new QueryClient()
    const scratch = createControlledScratchRepository()
    const beforeRefresh = createTestRoadmap("producta", "Product A", {
      canEdit: true,
      hasScratch: true,
    })
    const afterRefresh = { ...beforeRefresh, hasScratch: false }
    queryClient.setQueryData(roadmapKeysFor("dhcw").list(), [beforeRefresh])
    queryClient.setQueryData(roadmapKeysFor("dhcw").items("producta"), items)

    const held = createAppHeldState(queryClient, {
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratch.repository : null,
    })

    // Tab B starts hydrating GET .../scratch before Tab A saves.
    const controller = held.scratchSync.controllerFor("dhcw", "producta")
    const hydrating = controller?.hydrate(beforeRefresh, items)
    await flushMicrotasks()
    expect(scratch.reads).toHaveLength(1)

    // Tab A saves and Tab B completes a newer list refresh returning hasScratch: false.
    queryClient.setQueryData(roadmapKeysFor("dhcw").list(), [afterRefresh])

    // The older scratch GET now resolves "loaded": must not overwrite the newer list.
    scratch.reads[0]?.control.resolve(
      loaded({
        version: SCRATCH_TEST_VERSION_1,
        updatedAt: SCRATCH_TEST_TIME_1,
        changes: editRoadmap(NO_CHANGES, beforeRefresh, {
          title: "Saved in Tab A",
        }),
      }),
    )
    await hydrating

    expect(
      queryClient.getQueryData<readonly Roadmap[]>(
        roadmapKeysFor("dhcw").list(),
      )?.[0]?.hasScratch,
    ).toBe(false)
    expect(held.scratchSync.unsyncedRoadmapCount()).toBe(0)
  })
})
