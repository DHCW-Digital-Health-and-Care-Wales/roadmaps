import { describe, expect, it, vi } from "vitest"

import type { AuthState } from "@/domain/auth/auth-client"
import { createTestApiSession } from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import type {
  DiscardScratchGuard,
  DiscardScratchOutcome,
  ReadScratchOutcome,
  RoadmapScratchRepository,
  WriteScratchInput,
  WriteScratchOutcome,
} from "@/domain/roadmap/roadmap-scratch-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { AppError } from "@/lib/errors"

import { createWriteHoldStore } from "../write-hold/write-hold-store"
import { createHeldState } from "./held-state"
import { editRoadmap } from "./pending-changes"
import { createPendingChangesRegistry } from "./pending-changes-registry"
import { createScratchSyncRegistry } from "./scratch-sync-registry"

interface Deferred<T> {
  readonly promise: Promise<T>
  readonly resolve: (value: T) => void
  readonly reject: (reason: unknown) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 8; i += 1) await Promise.resolve()
}

const VERSION_1 = "0190f1c2-0000-7000-8000-0000000000b1"
const T1 = Date.parse("2026-12-18T09:00:00Z")
const PERSON_1 = "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40"
const PERSON_2 = "0d9b2c11-5f3e-4a7d-8b21-7e6f5a4c3b20"

const roadmap = createTestRoadmap("producta", "Product A", {
  itemsLocation: "c0ffee00-0000-4000-8000-000000000001",
  canEdit: true,
})
const items = [
  createTestRoadmapItem("Booking", {
    id: "0190f1c2-0000-7000-8000-0000000000a1",
    placement: "now",
  }),
]

function makeTenantRepo() {
  const reads: Deferred<ReadScratchOutcome>[] = []
  const writes: {
    input: WriteScratchInput
    control: Deferred<WriteScratchOutcome>
  }[] = []
  const discards: {
    guard: DiscardScratchGuard
    control: Deferred<DiscardScratchOutcome>
  }[] = []

  const repo: RoadmapScratchRepository = {
    itemsRevision: () => 5,
    readScratch() {
      const control = deferred<ReadScratchOutcome>()
      reads.push(control)
      return control.promise
    },
    writeScratch(_roadmap, input) {
      const control = deferred<WriteScratchOutcome>()
      writes.push({ input, control })
      return control.promise
    },
    discardScratch(_roadmap, guard) {
      const control = deferred<DiscardScratchOutcome>()
      discards.push({ guard, control })
      return control.promise
    },
    resolveTags: vi.fn(),
    saveScratch: vi.fn(),
  }
  return { repo, reads, writes, discards }
}

describe("createScratchSyncRegistry (STY-226 S1, S3, STY-186 D10, D14–D15)", () => {
  it("isolates controllers strictly by (tenantSlug, roadmapId) and returns null outside a tenant or in Sheets mode", () => {
    const dhcw = makeTenantRepo()
    const cwmAur = makeTenantRepo()
    const pendingChanges = createPendingChangesRegistry()
    const writeHold = createWriteHoldStore()

    const registry = createScratchSyncRegistry({
      pendingChanges,
      writeHold,
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw"
          ? dhcw.repo
          : tenant === "cwm-aur"
            ? cwmAur.repo
            : null,
      getPersonId: () => PERSON_1,
    })

    expect(registry.controllerFor(null, "producta")).toBeNull()
    expect(registry.controllerFor("unknown", "producta")).toBeNull()

    const dhcwA = registry.controllerFor("dhcw", "producta")
    const cwmAurA = registry.controllerFor("cwm-aur", "producta")
    expect(dhcwA).not.toBeNull()
    expect(cwmAurA).not.toBeNull()
    expect(registry.controllerFor("dhcw", "producta")).toBe(dhcwA)
    expect(cwmAurA).not.toBe(dhcwA)
  })

  it.each<["sign-out" | "person-mismatch"]>([
    ["sign-out"],
    ["person-mismatch"],
  ])(
    "detaches every tenant before HeldState.discard(%s) empties the store, sending zero DELETE and ignoring late PUT answers (D15)",
    async (reason) => {
      const dhcw = makeTenantRepo()
      const cwmAur = makeTenantRepo()
      const pendingChanges = createPendingChangesRegistry()
      const writeHold = createWriteHoldStore()
      const scratchSync = createScratchSyncRegistry({
        pendingChanges,
        writeHold,
        scratchRepositoryFor: (tenant) =>
          tenant === "dhcw"
            ? dhcw.repo
            : tenant === "cwm-aur"
              ? cwmAur.repo
              : null,
        getPersonId: () => PERSON_1,
      })
      const held = createHeldState({
        pendingChanges,
        writeHold,
        scratchSync,
        forgetTenantData: vi.fn(),
      })

      const dhcwCtrl = scratchSync.controllerFor("dhcw", "producta")
      const cwmAurCtrl = scratchSync.controllerFor("cwm-aur", "producta")
      const hyd1 = dhcwCtrl?.hydrate(roadmap, items)
      const hyd2 = cwmAurCtrl?.hydrate(roadmap, items)
      dhcw.reads[0]?.resolve({ status: "absent" })
      cwmAur.reads[0]?.resolve({ status: "absent" })
      await Promise.all([hyd1, hyd2])

      // Both tenants start in-flight PUTs.
      pendingChanges
        .storeFor("dhcw")
        .update("producta", () =>
          editRoadmap(NO_CHANGES, roadmap, { title: "DHCW edit" }),
        )
      pendingChanges
        .storeFor("cwm-aur")
        .update("producta", () =>
          editRoadmap(NO_CHANGES, roadmap, { title: "Cwm Aur edit" }),
        )
      await flushMicrotasks()
      expect(scratchSync.unsyncedRoadmapCount()).toBe(2)

      // HeldState.discard detaches controllers FIRST, then discards local stores.
      held.discard(reason)

      expect(dhcw.discards).toHaveLength(0)
      expect(cwmAur.discards).toHaveLength(0)
      expect(scratchSync.unsyncedRoadmapCount()).toBe(0)

      // Late PUT answers leave both versions null and do not restart either queue.
      dhcw.writes[0]?.control.resolve({
        status: "written",
        version: VERSION_1,
        updatedAt: T1,
        pendingTags: [],
        resolvedTags: [],
      })
      cwmAur.writes[0]?.control.resolve({
        status: "written",
        version: VERSION_1,
        updatedAt: T1,
        pendingTags: [],
        resolvedTags: [],
      })
      await flushMicrotasks()

      expect(dhcwCtrl?.getSnapshot().version).toBeNull()
      expect(cwmAurCtrl?.getSnapshot().version).toBeNull()
      expect(dhcw.discards).toHaveLength(0)
      expect(cwmAur.discards).toHaveLength(0)
    },
  )

  it("detaches only the removed tenant on HeldState.discard('tenant-removed', tenantSlug), keeping another tenant's sync alive (D15)", async () => {
    const dhcw = makeTenantRepo()
    const cwmAur = makeTenantRepo()
    const pendingChanges = createPendingChangesRegistry()
    const writeHold = createWriteHoldStore()
    const scratchSync = createScratchSyncRegistry({
      pendingChanges,
      writeHold,
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw"
          ? dhcw.repo
          : tenant === "cwm-aur"
            ? cwmAur.repo
            : null,
      getPersonId: () => PERSON_1,
    })
    const held = createHeldState({
      pendingChanges,
      writeHold,
      scratchSync,
      forgetTenantData: vi.fn(),
    })

    const dhcwCtrl = scratchSync.controllerFor("dhcw", "producta")
    const cwmAurCtrl = scratchSync.controllerFor("cwm-aur", "producta")
    const h1 = dhcwCtrl?.hydrate(roadmap, items)
    const h2 = cwmAurCtrl?.hydrate(roadmap, items)
    dhcw.reads[0]?.resolve({ status: "absent" })
    cwmAur.reads[0]?.resolve({ status: "absent" })
    await Promise.all([h1, h2])

    pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "DHCW edit" }),
      )
    pendingChanges
      .storeFor("cwm-aur")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Cwm Aur edit" }),
      )
    await flushMicrotasks()

    held.discard("tenant-removed", "dhcw")
    expect(dhcw.discards).toHaveLength(0)

    dhcw.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [],
      resolvedTags: [],
    })
    cwmAur.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [],
      resolvedTags: [],
    })
    await flushMicrotasks()

    // DHCW ignored its late PUT; Cwm Aur kept its synced version!
    expect(dhcwCtrl?.getSnapshot().version).toBeNull()
    expect(cwmAurCtrl?.getSnapshot().version).toBe(VERSION_1)
  })

  it("handles stale-list Admin self-unassignment via detachRoadmap before store.discard without sending DELETE (D15)", async () => {
    const dhcw = makeTenantRepo()
    const pendingChanges = createPendingChangesRegistry()
    const writeHold = createWriteHoldStore()
    const scratchSync = createScratchSyncRegistry({
      pendingChanges,
      writeHold,
      scratchRepositoryFor: (tenant) => (tenant === "dhcw" ? dhcw.repo : null),
      getPersonId: () => PERSON_1,
    })

    const ctrl = scratchSync.controllerFor("dhcw", "producta")
    const hyd = ctrl?.hydrate(roadmap, items)
    dhcw.reads[0]?.resolve({ status: "absent" })
    await hyd

    pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Admin edit" }),
      )
    await flushMicrotasks()

    // Detach this roadmap first, then discard local store (as useLeadWrite does).
    scratchSync.detachRoadmap("dhcw", "producta")
    pendingChanges.storeFor("dhcw").discard("producta")

    dhcw.writes[0]?.control.resolve({
      status: "written",
      version: VERSION_1,
      updatedAt: T1,
      pendingTags: [],
      resolvedTags: [],
    })
    await flushMicrotasks()

    expect(dhcw.discards).toHaveLength(0)
    expect(ctrl?.getSnapshot().version).toBeNull()
  })

  it("resumes paused 401 writes on expired -> connected ONLY for the same person and only for tenants still in memberships (D10, S3)", async () => {
    const dhcw = makeTenantRepo()
    const cwmAur = makeTenantRepo()
    const pendingChanges = createPendingChangesRegistry()
    const writeHold = createWriteHoldStore()
    const scratchSync = createScratchSyncRegistry({
      pendingChanges,
      writeHold,
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw"
          ? dhcw.repo
          : tenant === "cwm-aur"
            ? cwmAur.repo
            : null,
      getPersonId: () => PERSON_1,
    })

    const baseSession = createTestApiSession({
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

    scratchSync.handleAuthState({
      status: "connected",
      expiresAt: Date.now() + 60_000,
      session: baseSession,
    })

    const dhcwCtrl = scratchSync.controllerFor("dhcw", "producta")
    const cwmAurCtrl = scratchSync.controllerFor("cwm-aur", "producta")
    const h1 = dhcwCtrl?.hydrate(roadmap, items)
    const h2 = cwmAurCtrl?.hydrate(roadmap, items)
    dhcw.reads[0]?.resolve({ status: "absent" })
    cwmAur.reads[0]?.resolve({ status: "absent" })
    await Promise.all([h1, h2])

    pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "DHCW edit" }),
      )
    pendingChanges
      .storeFor("cwm-aur")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Cwm Aur edit" }),
      )
    await flushMicrotasks()

    dhcw.writes[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    cwmAur.writes[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await flushMicrotasks()

    scratchSync.handleAuthState({
      status: "expired",
      session: baseSession,
    })

    // Same person reconnects, but was removed from "dhcw" while expired:
    // only "cwm-aur" resumes; "dhcw" is detached without firing a PUT or DELETE!
    const reconnected: AuthState = {
      status: "connected",
      expiresAt: Date.now() + 60_000,
      session: {
        ...baseSession,
        memberships: baseSession.memberships.filter(
          (m) => m.tenantSlug === "cwm-aur",
        ),
      },
    }
    scratchSync.handleAuthState(reconnected)
    await flushMicrotasks()

    expect(cwmAur.writes).toHaveLength(2)
    expect(dhcw.writes).toHaveLength(1)
    expect(dhcw.discards).toHaveLength(0)
    expect(dhcwCtrl?.getSnapshot().phase).toBe("idle")

    // Another person signing in never resumes any controller.
    cwmAur.writes[1]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await flushMicrotasks()
    scratchSync.handleAuthState({ status: "expired", session: baseSession })
    scratchSync.handleAuthState({
      status: "connected",
      expiresAt: Date.now() + 60_000,
      session: createTestApiSession({ personId: PERSON_2 }),
    })
    await flushMicrotasks()
    expect(cwmAur.writes).toHaveLength(2)
    expect(cwmAurCtrl?.getSnapshot().phase).toBe("idle")
  })
})
