import { describe, expect, it, vi } from "vitest"

import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"

import { editRoadmap } from "./pending-changes"
import { createPendingChangesRegistry } from "./pending-changes-registry"
import {
  createPendingChangesStore,
  type PendingChangesStore,
} from "./pending-changes-store"

const roadmap = createTestRoadmap("producta", "Product A")
const retitled = editRoadmap(NO_CHANGES, roadmap, { title: "Product A2" })

describe("createPendingChangesRegistry (STY-129 S3)", () => {
  it("gives each scope its own store, the same one each time", () => {
    const registry = createPendingChangesRegistry()

    const dhcw = registry.storeFor("dhcw")
    expect(registry.storeFor("dhcw")).toBe(dhcw)
    expect(registry.storeFor("cwm-aur")).not.toBe(dhcw)
    expect(registry.storeFor(null)).not.toBe(dhcw)
    expect(registry.storeFor(null)).toBe(registry.storeFor(null))
  })

  it("keeps one tenant's changes, notices and removed roadmaps from another's of the same id", () => {
    const registry = createPendingChangesRegistry()
    const dhcw = registry.storeFor("dhcw")

    dhcw.update("producta", () => retitled)
    dhcw.showNotice("producta", {
      action: "publish",
      kind: "failed",
      error: "network",
    })
    dhcw.removeRoadmap("producta")
    dhcw.update("producta", () => retitled)

    expect(registry.storeFor("cwm-aur").getSnapshot()).toEqual({
      changes: new Map(),
      publishing: new Set(),
      notices: new Map(),
      removed: new Set(),
    })
    expect(dhcw.getSnapshot().changes.get("producta")).toBe(retitled)
  })

  it("makes each store for its scope, so it settles against that scope's items", () => {
    const create = vi.fn<(tenantSlug: string | null) => PendingChangesStore>(
      () => createPendingChangesStore(),
    )
    const registry = createPendingChangesRegistry(create)

    registry.storeFor("dhcw")
    registry.storeFor("dhcw")
    registry.storeFor(null)

    expect(create.mock.calls).toEqual([["dhcw"], [null]])
  })

  it("counts the roadmaps with changes in every store, telling its listeners of each change", () => {
    const registry = createPendingChangesRegistry()
    const listener = vi.fn()
    registry.subscribe(listener)

    registry.storeFor("dhcw").update("producta", () => retitled)
    // A store made after subscribing tells them too.
    registry.storeFor("cwm-aur").update("producta", () => retitled)
    registry.storeFor("cwm-aur").update("productb", () => retitled)

    expect(registry.changedRoadmapCount()).toBe(3)
    expect(listener).toHaveBeenCalledTimes(3)
  })

  it("stops telling a listener once it unsubscribes", () => {
    const registry = createPendingChangesRegistry()
    const listener = vi.fn()
    const unsubscribe = registry.subscribe(listener)
    registry.storeFor("dhcw")

    unsubscribe()
    registry.storeFor("dhcw").update("producta", () => retitled)
    registry.storeFor("cwm-aur").update("producta", () => retitled)

    expect(listener).not.toHaveBeenCalled()
  })

  it("discards every store's changes, and clears every store's notices", () => {
    const registry = createPendingChangesRegistry()
    for (const tenantSlug of ["dhcw", "cwm-aur"]) {
      const store = registry.storeFor(tenantSlug)
      store.update("producta", () => retitled)
      store.showNotice("producta", {
        action: "publish",
        kind: "failed",
        error: "network",
      })
    }

    registry.discardAll()
    registry.clearNotices()

    expect(registry.changedRoadmapCount()).toBe(0)
    for (const tenantSlug of ["dhcw", "cwm-aur"]) {
      expect(registry.storeFor(tenantSlug).getSnapshot().notices.size).toBe(0)
    }
  })
})
