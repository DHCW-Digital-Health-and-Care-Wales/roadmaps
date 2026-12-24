import { describe, expect, it } from "vitest"

import {
  createWriteHoldStore,
  type WriteHoldRequest,
  type WriteHoldStore,
} from "./write-hold-store"

const request = (
  tenantSlug: string | null,
  overrides: Partial<WriteHoldRequest> = {},
): WriteHoldRequest => ({
  write: "added",
  landed: false,
  tenantSlug,
  reads: ["roadmaps"],
  ...overrides,
})

/** Records each hold's write as it settles. */
function settled(store: ReturnType<typeof createWriteHoldStore>) {
  const ended: string[] = []
  return {
    ended,
    hold: (each: WriteHoldRequest) => {
      void store.hold(each).then(() => {
        ended.push(`${each.tenantSlug ?? "sheets"} ${each.write}`)
      })
    },
  }
}

describe("createWriteHoldStore (DEF-015, STY-129 S3)", () => {
  it("reads each held write's reads under its own tenant, once each", () => {
    const store = createWriteHoldStore()

    void store.hold(request("dhcw"))
    void store.hold(request("cwm-aur", { reads: ["roadmaps", "families"] }))
    void store.hold(request("dhcw", { write: "family" }))
    void store.hold(
      request("dhcw", { write: "category", reads: ["categories", "roadmaps"] }),
    )

    expect(store.getSnapshot()).toMatchObject({
      request: request("dhcw"),
      reads: [
        { tenantSlug: "dhcw", read: "roadmaps" },
        { tenantSlug: "cwm-aur", read: "roadmaps" },
        { tenantSlug: "cwm-aur", read: "families" },
        { tenantSlug: "dhcw", read: "categories" },
      ],
      writes: 4,
    })
  })

  it("tells one roadmap's items from another's, and Sheets mode's from a tenant's", () => {
    const store = createWriteHoldStore()

    void store.hold(request(null, { reads: [{ items: "a" }] }))
    void store.hold(request(null, { reads: [{ items: "a" }, { items: "b" }] }))
    void store.hold(request("dhcw", { reads: [{ items: "a" }] }))

    expect(store.getSnapshot()?.reads).toEqual([
      { tenantSlug: null, read: { items: "a" } },
      { tenantSlug: null, read: { items: "b" } },
      { tenantSlug: "dhcw", read: { items: "a" } },
    ])
  })

  it("ends the hold, settling every write held, unless one joined since the Refresh began", async () => {
    const store = createWriteHoldStore()
    const { ended, hold } = settled(store)
    hold(request("dhcw"))
    hold(request("cwm-aur"))

    expect(store.release(1)).toBe(false)
    expect(store.release(2)).toBe(true)
    await Promise.resolve()

    expect(store.getSnapshot()).toBeNull()
    expect(ended).toEqual(["dhcw added", "cwm-aur added"])
  })

  it("lets go of a removed tenant's writes and reads alone, the next write held named", async () => {
    const store = createWriteHoldStore()
    const { ended, hold } = settled(store)
    hold(request("dhcw"))
    hold(request("cwm-aur", { write: "family", reads: ["families"] }))

    store.discardTenant("dhcw")
    await Promise.resolve()

    expect(ended).toEqual(["dhcw added"])
    expect(store.getSnapshot()).toMatchObject({
      request: request("cwm-aur", { write: "family", reads: ["families"] }),
      reads: [{ tenantSlug: "cwm-aur", read: "families" }],
      writes: 2,
    })
  })

  it("ends the hold once a removed tenant's writes were all it held", async () => {
    const store = createWriteHoldStore()
    const { ended, hold } = settled(store)
    hold(request("dhcw"))

    store.discardTenant("cwm-aur")
    expect(store.getSnapshot()).not.toBeNull()

    store.discardTenant("dhcw")
    await Promise.resolve()

    expect(store.getSnapshot()).toBeNull()
    expect(ended).toEqual(["dhcw added"])
  })

  it("lets go of every write held once the session ends", async () => {
    const store = createWriteHoldStore()
    const { ended, hold } = settled(store)
    hold(request("dhcw"))
    hold(request("cwm-aur"))

    store.discardAll()
    await Promise.resolve()

    expect(store.getSnapshot()).toBeNull()
    expect(ended).toEqual(["dhcw added", "cwm-aur added"])
  })

  it.each([
    [
      "the session ended",
      "dhcw",
      (store: WriteHoldStore) => {
        store.discardAll()
      },
      false,
    ],
    [
      "its tenant was removed",
      "dhcw",
      (store: WriteHoldStore) => {
        store.discardTenant("dhcw")
      },
      false,
    ],
    [
      "another tenant was removed",
      "dhcw",
      (store: WriteHoldStore) => {
        store.discardTenant("cwm-aur")
      },
      true,
    ],
    [
      "the session ended, in Sheets mode",
      null,
      (store: WriteHoldStore) => {
        store.discardAll()
      },
      false,
    ],
    ["nothing was let go of", null, () => undefined, true],
  ])(
    "%s since a write began: it holds the app, %s",
    async (_name, tenantSlug, letGo, holds) => {
      const store = createWriteHoldStore()
      const since = store.stamp(tenantSlug)
      letGo(store)
      let ended = false

      void store.hold(request(tenantSlug, { since })).then(() => {
        ended = true
      })
      await Promise.resolve()

      expect(store.getSnapshot() !== null).toBe(holds)
      expect(ended).toBe(!holds)
    },
  )
})
