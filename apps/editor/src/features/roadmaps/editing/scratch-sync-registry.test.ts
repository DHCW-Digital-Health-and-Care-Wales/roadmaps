import { describe, expect, it, vi } from "vitest"

import type { ApiSession } from "@/domain/auth/api-session"
import type { AuthState } from "@/domain/auth/auth-client"
import { createTestApiSession } from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { AppError } from "@/lib/errors"
import { flushMicrotasks } from "@/test/deferred"

import { createWriteHoldStore } from "../write-hold/write-hold-store"
import { createHeldState } from "./held-state"
import { editRoadmap } from "./pending-changes"
import { createPendingChangesRegistry } from "./pending-changes-registry"
import { createScratchSyncRegistry } from "./scratch-sync-registry"
import {
  createControlledScratchRepository,
  written,
} from "./testing/controlled-scratch-repository"

const VERSION_1 = "0190f1c2-0000-7000-8000-0000000000b1"
const VERSION_2 = "0190f1c2-0000-7000-8000-0000000000b2"
const PERSON_1 = "0190f1c2-0000-7000-8000-0000000000f1"
const PERSON_2 = "0190f1c2-0000-7000-8000-0000000000f2"
const T1 = Date.parse("2026-12-18T10:00:00.000Z")

const roadmap = createTestRoadmap("producta", "NHS Wales App", {
  itemsLocation: "0190f1c2-0000-7000-8000-000000000010",
  canEdit: true,
})
const items = [
  createTestRoadmapItem("Online booking", {
    id: "0190f1c2-0000-7000-8000-0000000000a1",
  }),
]

const TWO_TENANT_SESSION = createTestApiSession({
  personId: PERSON_1,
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
      permissions: ["roadmaps:edit"],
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

function connected(session: ApiSession): AuthState {
  return { status: "connected", expiresAt: Date.now() + 60_000, session }
}

function setupTwoTenants() {
  const pendingChanges = createPendingChangesRegistry()
  const writeHold = createWriteHoldStore()
  const dhcw = createControlledScratchRepository()
  const cwmAur = createControlledScratchRepository()
  const scratchSync = createScratchSyncRegistry({
    pendingChanges,
    writeHold,
    scratchRepositoryFor: (tenant) =>
      tenant === "dhcw"
        ? dhcw.repository
        : tenant === "cwm-aur"
          ? cwmAur.repository
          : null,
    getPersonId: () => PERSON_1,
  })
  const heldState = createHeldState({
    pendingChanges,
    writeHold,
    scratchSync,
    forgetTenantData: vi.fn(),
  })
  return { pendingChanges, writeHold, dhcw, cwmAur, scratchSync, heldState }
}

async function hydrateBothAbsent(ctx: ReturnType<typeof setupTwoTenants>) {
  const dhcwCtrl = ctx.scratchSync.controllerFor("dhcw", "producta")
  const cwmAurCtrl = ctx.scratchSync.controllerFor("cwm-aur", "producta")
  const h1 = dhcwCtrl?.hydrate(roadmap, items)
  const h2 = cwmAurCtrl?.hydrate(roadmap, items)
  ctx.dhcw.reads[0]?.control.resolve({ status: "absent" })
  ctx.cwmAur.reads[0]?.control.resolve({ status: "absent" })
  await Promise.all([h1, h2])
  return { dhcwCtrl, cwmAurCtrl }
}

async function pauseDhcwOn401(ctx: ReturnType<typeof setupTwoTenants>) {
  ctx.scratchSync.handleAuthState(connected(TWO_TENANT_SESSION))
  const ctrl = ctx.scratchSync.controllerFor("dhcw", "producta")
  const hyd = ctrl?.hydrate(roadmap, items)
  ctx.dhcw.reads[0]?.control.resolve({ status: "absent" })
  await hyd

  ctx.pendingChanges
    .storeFor("dhcw")
    .update("producta", () =>
      editRoadmap(NO_CHANGES, roadmap, { title: "Held across expiry" }),
    )
  await flushMicrotasks()
  ctx.dhcw.writes[0]?.control.reject(
    new AppError("unauthenticated", { status: 401 }),
  )
  await flushMicrotasks()
  ctx.scratchSync.handleAuthState({
    status: "expired",
    session: TWO_TENANT_SESSION,
  })
  return ctrl
}

describe("ScratchSyncRegistry and HeldState D15 integration (STY-226 S1, S3)", () => {
  it("returns null in Sheets mode or outside a tenant, and isolates controllers by (tenantSlug, roadmapId)", async () => {
    const ctx = setupTwoTenants()

    expect(ctx.scratchSync.controllerFor(null, "producta")).toBeNull()
    expect(ctx.scratchSync.controllerFor("unknown", "producta")).toBeNull()

    const { dhcwCtrl, cwmAurCtrl } = await hydrateBothAbsent(ctx)
    expect(dhcwCtrl).not.toBeNull()
    expect(cwmAurCtrl).not.toBeNull()
    expect(dhcwCtrl).not.toBe(cwmAurCtrl)
    expect(ctx.scratchSync.controllerFor("dhcw", "producta")).toBe(dhcwCtrl)

    const notified = vi.fn()
    ctx.scratchSync.subscribe(notified)

    ctx.pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "DHCW edit" }),
      )
    await flushMicrotasks()

    expect(ctx.dhcw.writes).toHaveLength(1)
    expect(ctx.cwmAur.writes).toHaveLength(0)
    expect(ctx.scratchSync.unsyncedRoadmapCount()).toBe(1)
    expect(notified).toHaveBeenCalled()

    ctx.dhcw.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()
    expect(ctx.scratchSync.unsyncedRoadmapCount()).toBe(0)
  })

  it.each(["sign-out", "person-mismatch"] as const)(
    "detaches controllers before local discard on HeldState.discard(%s), sending zero DELETE and ignoring late PUT answers (D15)",
    async (reason) => {
      const ctx = setupTwoTenants()
      const { dhcwCtrl, cwmAurCtrl } = await hydrateBothAbsent(ctx)

      ctx.pendingChanges
        .storeFor("dhcw")
        .update("producta", () =>
          editRoadmap(NO_CHANGES, roadmap, { title: "DHCW in flight" }),
        )
      ctx.pendingChanges
        .storeFor("cwm-aur")
        .update("producta", () =>
          editRoadmap(NO_CHANGES, roadmap, { title: "Cwm Aur in flight" }),
        )
      await flushMicrotasks()

      ctx.heldState.discard(reason)

      expect(ctx.dhcw.discards).toHaveLength(0)
      expect(ctx.cwmAur.discards).toHaveLength(0)
      expect(ctx.pendingChanges.changedRoadmapCount()).toBe(0)

      ctx.dhcw.writes[0]?.control.resolve(written(VERSION_1, T1))
      ctx.cwmAur.writes[0]?.control.resolve(written(VERSION_2, T1))
      await flushMicrotasks()

      expect(dhcwCtrl?.getSnapshot().version).toBeNull()
      expect(cwmAurCtrl?.getSnapshot().version).toBeNull()
      expect(ctx.dhcw.discards).toHaveLength(0)
      expect(ctx.cwmAur.discards).toHaveLength(0)
    },
  )

  it("detaches only the removed tenant on HeldState.discard('tenant-removed', slug), leaving other tenants active (D15)", async () => {
    const ctx = setupTwoTenants()
    const { dhcwCtrl, cwmAurCtrl } = await hydrateBothAbsent(ctx)

    ctx.pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "DHCW removed" }),
      )
    ctx.pendingChanges
      .storeFor("cwm-aur")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Cwm Aur kept" }),
      )
    await flushMicrotasks()

    ctx.heldState.discard("tenant-removed", "dhcw")

    ctx.dhcw.writes[0]?.control.resolve(written(VERSION_1, T1))
    ctx.cwmAur.writes[0]?.control.resolve(written(VERSION_2, T1))
    await flushMicrotasks()

    expect(ctx.dhcw.discards).toHaveLength(0)
    expect(dhcwCtrl?.getSnapshot().version).toBeNull()
    expect(cwmAurCtrl?.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_2,
    })
  })

  it("detaches a single roadmap via detachRoadmap before local discard with zero DELETE (D15)", async () => {
    const ctx = setupTwoTenants()
    const ctrl = ctx.scratchSync.controllerFor("dhcw", "producta")
    const hyd = ctrl?.hydrate(roadmap, items)
    ctx.dhcw.reads[0]?.control.resolve({ status: "absent" })
    await hyd

    ctx.pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Retained on server" }),
      )
    await flushMicrotasks()

    ctx.scratchSync.detachRoadmap("dhcw", "producta")
    ctx.pendingChanges.storeFor("dhcw").discard("producta")

    ctx.dhcw.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()

    expect(ctx.dhcw.discards).toHaveLength(0)
    expect(ctrl?.getSnapshot().version).toBeNull()
  })

  it("resumes paused controllers on expired -> connected only for remaining tenant memberships (D10, S3)", async () => {
    const ctx = setupTwoTenants()
    ctx.scratchSync.handleAuthState(connected(TWO_TENANT_SESSION))
    const { dhcwCtrl } = await hydrateBothAbsent(ctx)

    ctx.pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "DHCW edit" }),
      )
    ctx.pendingChanges
      .storeFor("cwm-aur")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Cwm Aur edit" }),
      )
    await flushMicrotasks()

    ctx.dhcw.writes[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    ctx.cwmAur.writes[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await flushMicrotasks()

    ctx.scratchSync.handleAuthState({
      status: "expired",
      session: TWO_TENANT_SESSION,
    })
    ctx.scratchSync.handleAuthState(
      connected({
        ...TWO_TENANT_SESSION,
        memberships: TWO_TENANT_SESSION.memberships.filter(
          (m) => m.tenantSlug === "cwm-aur",
        ),
      }),
    )
    await flushMicrotasks()

    expect(ctx.cwmAur.writes).toHaveLength(2)
    expect(ctx.dhcw.writes).toHaveLength(1)
    expect(ctx.dhcw.discards).toHaveLength(0)
    expect(dhcwCtrl?.getSnapshot().phase).toBe("idle")
  })

  it.each<[string, readonly AuthState[], ApiSession, number, string]>([
    [
      "direct expired -> connected for a different person",
      [],
      createTestApiSession({ personId: PERSON_2 }),
      1,
      "idle",
    ],
    [
      "expired -> connecting -> connected for the same person",
      [{ status: "connecting" }],
      TWO_TENANT_SESSION,
      2,
      "syncing",
    ],
    [
      "expired -> connecting -> ready -> connected for the same person",
      [{ status: "connecting" }, { status: "ready" }],
      TWO_TENANT_SESSION,
      2,
      "syncing",
    ],
    [
      "expired -> connecting -> connected for a different person",
      [{ status: "connecting" }],
      createTestApiSession({ personId: PERSON_2 }),
      1,
      "idle",
    ],
  ])(
    "handles %s (D10, S3)",
    async (_label, interposed, nextSession, expectedWrites, expectedPhase) => {
      const ctx = setupTwoTenants()
      const ctrl = await pauseDhcwOn401(ctx)

      for (const state of interposed) {
        ctx.scratchSync.handleAuthState(state)
      }
      ctx.scratchSync.handleAuthState(connected(nextSession))
      await flushMicrotasks()

      expect(ctx.dhcw.writes).toHaveLength(expectedWrites)
      expect(ctx.dhcw.discards).toHaveLength(0)
      expect(ctrl?.getSnapshot().phase).toBe(expectedPhase)
    },
  )

  it("counts unattached local store edits as unsynced and stops counting once an attached controller syncs (STY-198 S1)", async () => {
    const ctx = setupTwoTenants()
    const notified = vi.fn()
    ctx.scratchSync.subscribe(notified)

    // Direct store edit without an attached controller is treated as unsynced (fail-safe).
    ctx.pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Unattached local edit" }),
      )
    expect(ctx.scratchSync.unsyncedRoadmapCount()).toBe(1)
    expect(notified).toHaveBeenCalled()

    // Once discarded, count returns to 0.
    ctx.pendingChanges.storeFor("dhcw").discard("producta")
    expect(ctx.scratchSync.unsyncedRoadmapCount()).toBe(0)

    // With an attached controller: syncing -> 1, synced -> 0, sync-failed -> 1, forbidden -> 1 -> tab-only discard -> 0.
    const { dhcwCtrl } = await hydrateBothAbsent(ctx)
    ctx.pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Live edit" }),
      )
    await flushMicrotasks()
    expect(ctx.scratchSync.unsyncedRoadmapCount()).toBe(1)

    ctx.dhcw.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()
    expect(ctx.scratchSync.unsyncedRoadmapCount()).toBe(0)

    ctx.pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Failing edit" }),
      )
    await flushMicrotasks()
    ctx.dhcw.writes[1]?.control.reject(new AppError("network"))
    await flushMicrotasks()
    expect(ctx.scratchSync.unsyncedRoadmapCount()).toBe(1)

    await dhcwCtrl?.syncAccess({ ...roadmap, canEdit: false }, items)
    expect(ctx.scratchSync.unsyncedRoadmapCount()).toBe(1)

    await dhcwCtrl?.discard()
    expect(ctx.scratchSync.unsyncedRoadmapCount()).toBe(0)
  })

  it("reports serverScratchStatus accurately as unknown, known-present, or known-absent (STY-198 S2)", async () => {
    const ctx = setupTwoTenants()
    expect(ctx.scratchSync.serverScratchStatus("dhcw", "producta")).toBe(
      "unknown",
    )

    const { dhcwCtrl } = await hydrateBothAbsent(ctx)
    expect(ctx.scratchSync.serverScratchStatus("dhcw", "producta")).toBe(
      "known-absent",
    )

    ctx.pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Synced edit" }),
      )
    await flushMicrotasks()
    ctx.dhcw.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()
    expect(ctx.scratchSync.serverScratchStatus("dhcw", "producta")).toBe(
      "known-present",
    )

    const discarding = dhcwCtrl?.discard()
    await flushMicrotasks()
    ctx.dhcw.discards[0]?.control.resolve({ status: "discarded" })
    await discarding
    expect(ctx.scratchSync.serverScratchStatus("dhcw", "producta")).toBe(
      "known-absent",
    )
  })
})
