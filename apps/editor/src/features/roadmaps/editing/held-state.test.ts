import { describe, expect, it, vi } from "vitest"

import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"

import { createWriteHoldStore } from "../write-hold/write-hold-store"
import { createHeldState, type DiscardReason } from "./held-state"
import { editRoadmap } from "./pending-changes"
import { createPendingChangesStore } from "./pending-changes-store"

const roadmap = createTestRoadmap("producta", "Product A")

function setup({ changed = false }: { changed?: boolean } = {}) {
  const pendingChanges = createPendingChangesStore()
  const writeHold = createWriteHoldStore()
  const forgetTenantData = vi.fn<(tenantSlug: string) => void>()
  if (changed) {
    pendingChanges.update("producta", () =>
      editRoadmap(NO_CHANGES, roadmap, { title: "Product A2" }),
    )
    pendingChanges.showNotice("producta", {
      action: "publish",
      kind: "failed",
      error: "network",
    })
  }
  const held = createHeldState({ pendingChanges, writeHold, forgetTenantData })
  held.holdTenant("dhcw")
  return { held, pendingChanges, writeHold, forgetTenantData }
}

describe("createHeldState (STY-109 D10, D14, D17)", () => {
  it("remembers each tenant the tab has held", () => {
    const { held } = setup()
    held.holdTenant("other")

    expect([...held.getSnapshot().tenants]).toEqual(["dhcw", "other"])
  })

  it.each<[DiscardReason, boolean]>([
    ["sign-out", false],
    ["person-mismatch", false],
    ["sign-out", true],
    ["person-mismatch", true],
    ["tenant-removed", true],
  ])(
    "lets go of pending changes, their notices and any write hold on %s (changes held: %s)",
    async (reason, changed) => {
      const { held, pendingChanges, writeHold } = setup({ changed })
      const holding = writeHold.hold({
        write: "publish",
        landed: true,
        reads: ["roadmaps"],
      })

      held.discard(reason, "dhcw")

      expect(pendingChanges.getSnapshot().changes.size).toBe(0)
      expect(pendingChanges.getSnapshot().notices.size).toBe(0)
      expect(writeHold.getSnapshot()).toBeNull()
      await expect(holding).resolves.toBeUndefined()
    },
  )

  it.each<[DiscardReason, boolean]>([
    ["person-mismatch", true],
    ["person-mismatch", false],
    ["tenant-removed", true],
    ["tenant-removed", false],
  ])(
    "says whether changes went, for %s (changes held: %s)",
    (reason, changed) => {
      const { held } = setup({ changed })

      held.discard(reason, "dhcw")

      expect(held.getSnapshot().notice).toEqual({
        reason,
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

  it("forgets the removed tenant and its data alone", () => {
    const { held, forgetTenantData } = setup()
    held.holdTenant("other")

    held.discard("tenant-removed", "dhcw")

    expect([...held.getSnapshot().tenants]).toEqual(["other"])
    expect(forgetTenantData).toHaveBeenCalledExactlyOnceWith("dhcw")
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
})
