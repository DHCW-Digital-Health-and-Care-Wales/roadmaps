import { describe, expect, it, vi } from "vitest"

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

function setupTwoTenants(personId: string | null = PERSON_1) {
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
    getPersonId: () => personId,
  })
  const heldState = createHeldState({
    pendingChanges,
    writeHold,
    scratchSync,
    forgetTenantData: vi.fn(),
  })
  return { pendingChanges, writeHold, dhcw, cwmAur, scratchSync, heldState }
}

describe("ScratchSyncRegistry and HeldState D15 integration (STY-226 S1, S3)", () => {
  it("returns null in Sheets mode or outside a tenant, and isolates controllers by (tenantSlug, roadmapId)", async () => {
    const { pendingChanges, dhcw, cwmAur, scratchSync } = setupTwoTenants()

    expect(scratchSync.controllerFor(null, "producta")).toBeNull()
    expect(scratchSync.controllerFor("unknown", "producta")).toBeNull()

    const dhcwCtrl = scratchSync.controllerFor("dhcw", "producta")
    const cwmAurCtrl = scratchSync.controllerFor("cwm-aur", "producta")
    expect(dhcwCtrl).not.toBeNull()
    expect(cwmAurCtrl).not.toBeNull()
    expect(dhcwCtrl).not.toBe(cwmAurCtrl)
    expect(scratchSync.controllerFor("dhcw", "producta")).toBe(dhcwCtrl)

    const h1 = dhcwCtrl?.hydrate(roadmap, items)
    const h2 = cwmAurCtrl?.hydrate(roadmap, items)
    dhcw.reads[0]?.control.resolve({ status: "absent" })
    cwmAur.reads[0]?.control.resolve({ status: "absent" })
    await Promise.all([h1, h2])

    const notified = vi.fn()
    scratchSync.subscribe(notified)

    pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "DHCW edit" }),
      )
    await flushMicrotasks()

    expect(dhcw.writes).toHaveLength(1)
    expect(cwmAur.writes).toHaveLength(0)
    expect(scratchSync.unsyncedRoadmapCount()).toBe(1)
    expect(notified).toHaveBeenCalled()

    dhcw.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()
    expect(scratchSync.unsyncedRoadmapCount()).toBe(0)
  })

  it("detaches controllers before local discard on HeldState.discard('sign-out' | 'person-mismatch'), sending zero DELETE and ignoring late PUT answers (D15)", async () => {
    const { pendingChanges, dhcw, cwmAur, scratchSync, heldState } =
      setupTwoTenants()

    const dhcwCtrl = scratchSync.controllerFor("dhcw", "producta")
    const cwmAurCtrl = scratchSync.controllerFor("cwm-aur", "producta")
    const h1 = dhcwCtrl?.hydrate(roadmap, items)
    const h2 = cwmAurCtrl?.hydrate(roadmap, items)
    dhcw.reads[0]?.control.resolve({ status: "absent" })
    cwmAur.reads[0]?.control.resolve({ status: "absent" })
    await Promise.all([h1, h2])

    pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "DHCW in flight" }),
      )
    pendingChanges
      .storeFor("cwm-aur")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Cwm Aur in flight" }),
      )
    await flushMicrotasks()

    heldState.discard("sign-out")

    expect(dhcw.discards).toHaveLength(0)
    expect(cwmAur.discards).toHaveLength(0)
    expect(pendingChanges.changedRoadmapCount()).toBe(0)

    dhcw.writes[0]?.control.resolve(written(VERSION_1, T1))
    cwmAur.writes[0]?.control.resolve(written(VERSION_2, T1))
    await flushMicrotasks()

    expect(dhcwCtrl?.getSnapshot().version).toBeNull()
    expect(cwmAurCtrl?.getSnapshot().version).toBeNull()
    expect(dhcw.discards).toHaveLength(0)
    expect(cwmAur.discards).toHaveLength(0)
  })

  it("detaches only the removed tenant on HeldState.discard('tenant-removed', slug), leaving other tenants active (D15)", async () => {
    const { pendingChanges, dhcw, cwmAur, scratchSync, heldState } =
      setupTwoTenants()

    const dhcwCtrl = scratchSync.controllerFor("dhcw", "producta")
    const cwmAurCtrl = scratchSync.controllerFor("cwm-aur", "producta")
    const h1 = dhcwCtrl?.hydrate(roadmap, items)
    const h2 = cwmAurCtrl?.hydrate(roadmap, items)
    dhcw.reads[0]?.control.resolve({ status: "absent" })
    cwmAur.reads[0]?.control.resolve({ status: "absent" })
    await Promise.all([h1, h2])

    pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "DHCW removed" }),
      )
    pendingChanges
      .storeFor("cwm-aur")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Cwm Aur kept" }),
      )
    await flushMicrotasks()

    heldState.discard("tenant-removed", "dhcw")

    dhcw.writes[0]?.control.resolve(written(VERSION_1, T1))
    cwmAur.writes[0]?.control.resolve(written(VERSION_2, T1))
    await flushMicrotasks()

    expect(dhcw.discards).toHaveLength(0)
    expect(dhcwCtrl?.getSnapshot().version).toBeNull()
    expect(cwmAurCtrl?.getSnapshot()).toMatchObject({
      phase: "synced",
      version: VERSION_2,
    })
  })

  it("detaches a single roadmap via detachRoadmap before local discard with zero DELETE (D15)", async () => {
    const { pendingChanges, dhcw, scratchSync } = setupTwoTenants()

    const ctrl = scratchSync.controllerFor("dhcw", "producta")
    const hyd = ctrl?.hydrate(roadmap, items)
    dhcw.reads[0]?.control.resolve({ status: "absent" })
    await hyd

    pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Retained on server" }),
      )
    await flushMicrotasks()

    scratchSync.detachRoadmap("dhcw", "producta")
    pendingChanges.storeFor("dhcw").discard("producta")

    dhcw.writes[0]?.control.resolve(written(VERSION_1, T1))
    await flushMicrotasks()

    expect(dhcw.discards).toHaveLength(0)
    expect(ctrl?.getSnapshot().version).toBeNull()
  })

  it("resumes paused controllers on expired -> connected only for the same person and remaining tenants (D10, S3)", async () => {
    const { pendingChanges, dhcw, cwmAur, scratchSync } = setupTwoTenants()

    scratchSync.handleAuthState({
      status: "connected",
      expiresAt: Date.now() + 60_000,
      session: TWO_TENANT_SESSION,
    })

    const dhcwCtrl = scratchSync.controllerFor("dhcw", "producta")
    const cwmAurCtrl = scratchSync.controllerFor("cwm-aur", "producta")
    const h1 = dhcwCtrl?.hydrate(roadmap, items)
    const h2 = cwmAurCtrl?.hydrate(roadmap, items)
    dhcw.reads[0]?.control.resolve({ status: "absent" })
    cwmAur.reads[0]?.control.resolve({ status: "absent" })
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
      session: TWO_TENANT_SESSION,
    })

    // Same person reconnects without "dhcw" membership: only "cwm-aur" resumes.
    const reconnected: AuthState = {
      status: "connected",
      expiresAt: Date.now() + 60_000,
      session: {
        ...TWO_TENANT_SESSION,
        memberships: TWO_TENANT_SESSION.memberships.filter(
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

    // Different person signing in fails closed and detaches all controllers.
    cwmAur.writes[1]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await flushMicrotasks()
    scratchSync.handleAuthState({
      status: "expired",
      session: TWO_TENANT_SESSION,
    })
    scratchSync.handleAuthState({
      status: "connected",
      expiresAt: Date.now() + 60_000,
      session: createTestApiSession({ personId: PERSON_2 }),
    })
    await flushMicrotasks()

    expect(cwmAur.writes).toHaveLength(2)
    expect(cwmAurCtrl?.getSnapshot().phase).toBe("idle")
  })

  it("resumes same person and fails closed on person mismatch across an interposed connecting state (D10, S3)", async () => {
    // Variant 1: expired -> connecting -> connected (same person) resumes cleanly.
    const same = setupTwoTenants(PERSON_1)
    same.scratchSync.handleAuthState({
      status: "connected",
      expiresAt: Date.now() + 60_000,
      session: TWO_TENANT_SESSION,
    })
    const ctrl = same.scratchSync.controllerFor("dhcw", "producta")
    const hyd = ctrl?.hydrate(roadmap, items)
    same.dhcw.reads[0]?.control.resolve({ status: "absent" })
    await hyd

    same.pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Across connecting" }),
      )
    await flushMicrotasks()
    same.dhcw.writes[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await flushMicrotasks()

    same.scratchSync.handleAuthState({
      status: "expired",
      session: TWO_TENANT_SESSION,
    })
    same.scratchSync.handleAuthState({ status: "connecting" })
    same.scratchSync.handleAuthState({
      status: "connected",
      expiresAt: Date.now() + 60_000,
      session: TWO_TENANT_SESSION,
    })
    await flushMicrotasks()

    expect(same.dhcw.writes).toHaveLength(2)

    // Variant 2: expired -> connecting -> connected (different person) detaches all.
    const mismatch = setupTwoTenants(PERSON_1)
    mismatch.scratchSync.handleAuthState({
      status: "connected",
      expiresAt: Date.now() + 60_000,
      session: TWO_TENANT_SESSION,
    })
    const mCtrl = mismatch.scratchSync.controllerFor("dhcw", "producta")
    const mHyd = mCtrl?.hydrate(roadmap, items)
    mismatch.dhcw.reads[0]?.control.resolve({ status: "absent" })
    await mHyd

    mismatch.pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "P1 edit" }),
      )
    await flushMicrotasks()
    mismatch.dhcw.writes[0]?.control.reject(
      new AppError("unauthenticated", { status: 401 }),
    )
    await flushMicrotasks()

    mismatch.scratchSync.handleAuthState({
      status: "expired",
      session: TWO_TENANT_SESSION,
    })
    mismatch.scratchSync.handleAuthState({ status: "connecting" })
    mismatch.scratchSync.handleAuthState({
      status: "connected",
      expiresAt: Date.now() + 60_000,
      session: createTestApiSession({ personId: PERSON_2 }),
    })
    await flushMicrotasks()

    expect(mismatch.dhcw.writes).toHaveLength(1)
    expect(mismatch.dhcw.discards).toHaveLength(0)
    expect(mCtrl?.getSnapshot().phase).toBe("idle")
  })
})
