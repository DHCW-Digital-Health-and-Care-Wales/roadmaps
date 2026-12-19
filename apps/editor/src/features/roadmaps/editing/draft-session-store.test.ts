import { describe, expect, it } from "vitest"

import { createDraftSessionStore } from "./draft-session-store"
import type { ScratchSyncController } from "./scratch-sync-controller"

function makeController(): ScratchSyncController {
  return {} as ScratchSyncController
}

describe("createDraftSessionStore (STY-188 D11, STY-229 S8)", () => {
  it("preserves save inputs across unmount/remount while controller, generation and consumedUncertainSaves match", () => {
    const store = createDraftSessionStore()
    const controller = makeController()
    const stamp = { controller, generation: 2, consumedUncertainSaves: 1 }

    store.writeSaveInputs("dhcw", "nhs-wales-app", {
      note: "Board review note",
      markUpdated: true,
      ...stamp,
    })

    expect(store.readSaveInputs("dhcw", "nhs-wales-app", stamp)).toEqual({
      note: "Board review note",
      markUpdated: true,
    })
    // Tenant and roadmap isolation: other scopes see nothing.
    expect(store.readSaveInputs("cwm-aur", "nhs-wales-app", stamp)).toBeNull()
    expect(store.readSaveInputs("dhcw", "other-roadmap", stamp)).toBeNull()
  })

  it("drops stale save inputs when controller, generation or consumedUncertainSaves change", () => {
    const store = createDraftSessionStore()
    const controller = makeController()
    const stamp = { controller, generation: 1, consumedUncertainSaves: 0 }

    store.writeSaveInputs("dhcw", "nhs-wales-app", {
      note: "Draft note",
      markUpdated: true,
      ...stamp,
    })

    expect(
      store.readSaveInputs("dhcw", "nhs-wales-app", {
        ...stamp,
        generation: 2,
      }),
    ).toBeNull()
    // Reading a mismatched stamp clears the stale entry too.
    expect(store.readSaveInputs("dhcw", "nhs-wales-app", stamp)).toBeNull()

    store.writeSaveInputs("dhcw", "nhs-wales-app", {
      note: "Another note",
      markUpdated: false,
      ...stamp,
    })
    expect(
      store.readSaveInputs("dhcw", "nhs-wales-app", {
        ...stamp,
        consumedUncertainSaves: 1,
      }),
    ).toBeNull()

    store.writeSaveInputs("dhcw", "nhs-wales-app", {
      note: "Third note",
      markUpdated: true,
      ...stamp,
    })
    expect(
      store.readSaveInputs("dhcw", "nhs-wales-app", {
        ...stamp,
        controller: makeController(),
      }),
    ).toBeNull()
  })

  it("stores and consumes same-roadmap return state once", () => {
    const store = createDraftSessionStore()
    store.saveReturnState("dhcw", "nhs-wales-app", {
      scrollY: 420,
      focusTarget: "view-published-version",
    })

    expect(store.takeReturnState("dhcw", "nhs-wales-app")).toEqual({
      scrollY: 420,
      focusTarget: "view-published-version",
    })
    expect(store.takeReturnState("dhcw", "nhs-wales-app")).toBeNull()
  })

  it("forgets one roadmap's save inputs and return state without touching others", () => {
    const store = createDraftSessionStore()
    const controller = makeController()
    const stamp = { controller, generation: 1, consumedUncertainSaves: 0 }

    store.writeSaveInputs("dhcw", "app-a", {
      note: "A note",
      markUpdated: true,
      ...stamp,
    })
    store.saveReturnState("dhcw", "app-a", {
      scrollY: 180,
      focusTarget: "heading",
    })
    store.writeSaveInputs("dhcw", "app-b", {
      note: "B note",
      markUpdated: false,
      ...stamp,
    })

    store.forgetRoadmap("dhcw", "app-a")

    expect(store.readSaveInputs("dhcw", "app-a", stamp)).toBeNull()
    expect(store.takeReturnState("dhcw", "app-a")).toBeNull()
    expect(store.readSaveInputs("dhcw", "app-b", stamp)).toEqual({
      note: "B note",
      markUpdated: false,
    })
  })

  it("discards one tenant's inputs and return state without touching another tenant", () => {
    const store = createDraftSessionStore()
    const c1 = makeController()
    const c2 = makeController()

    store.writeSaveInputs("dhcw", "app", {
      note: "DHCW note",
      markUpdated: true,
      controller: c1,
      generation: 1,
      consumedUncertainSaves: 0,
    })
    store.saveReturnState("dhcw", "app", {
      scrollY: 120,
      focusTarget: "heading",
    })
    store.writeSaveInputs("cwm-aur", "app", {
      note: "Cwm Aur note",
      markUpdated: false,
      controller: c2,
      generation: 1,
      consumedUncertainSaves: 0,
    })
    store.saveReturnState("cwm-aur", "app", {
      scrollY: 300,
      focusTarget: "view-published-version",
    })

    store.discardTenant("dhcw")

    expect(
      store.readSaveInputs("dhcw", "app", {
        controller: c1,
        generation: 1,
        consumedUncertainSaves: 0,
      }),
    ).toBeNull()
    expect(store.takeReturnState("dhcw", "app")).toBeNull()
    expect(
      store.readSaveInputs("cwm-aur", "app", {
        controller: c2,
        generation: 1,
        consumedUncertainSaves: 0,
      }),
    ).toEqual({ note: "Cwm Aur note", markUpdated: false })
    expect(store.takeReturnState("cwm-aur", "app")).toEqual({
      scrollY: 300,
      focusTarget: "view-published-version",
    })
  })

  it("discards every tenant's state on discardAll", () => {
    const store = createDraftSessionStore()
    const controller = makeController()
    const stamp = { controller, generation: 1, consumedUncertainSaves: 0 }

    store.writeSaveInputs("dhcw", "app", {
      note: "Secret note",
      markUpdated: true,
      ...stamp,
    })
    store.saveReturnState("dhcw", "app", {
      scrollY: 200,
      focusTarget: "view-published-version",
    })

    store.discardAll()

    expect(store.readSaveInputs("dhcw", "app", stamp)).toBeNull()
    expect(store.takeReturnState("dhcw", "app")).toBeNull()
  })

  it("remembers history filter and per-filter scrollTop per roadmap and clears them on forgetRoadmap, discardTenant and discardAll (STY-188 D13, S8)", () => {
    const store = createDraftSessionStore()

    expect(store.readHistoryFilter("dhcw", "app-a")).toBe("all")
    expect(store.readHistoryScrollTop("dhcw", "app-a", "all")).toBeNull()

    store.writeHistoryFilter("dhcw", "app-a", "published")
    store.writeHistoryScrollTop("dhcw", "app-a", "all", 260)
    store.writeHistoryScrollTop("dhcw", "app-a", "published", 120)
    store.writeHistoryFilter("dhcw", "app-b", "published")
    store.writeHistoryFilter("cwm-aur", "app-a", "published")

    expect(store.readHistoryFilter("dhcw", "app-a")).toBe("published")
    expect(store.readHistoryScrollTop("dhcw", "app-a", "all")).toBe(260)
    expect(store.readHistoryScrollTop("dhcw", "app-a", "published")).toBe(120)
    expect(store.readHistoryScrollTop("dhcw", "app-b", "all")).toBeNull()

    store.forgetRoadmap("dhcw", "app-a")
    expect(store.readHistoryFilter("dhcw", "app-a")).toBe("all")
    expect(store.readHistoryScrollTop("dhcw", "app-a", "all")).toBeNull()
    expect(store.readHistoryScrollTop("dhcw", "app-a", "published")).toBeNull()
    expect(store.readHistoryFilter("dhcw", "app-b")).toBe("published")
    expect(store.readHistoryFilter("cwm-aur", "app-a")).toBe("published")

    store.discardTenant("dhcw")
    expect(store.readHistoryFilter("dhcw", "app-b")).toBe("all")
    expect(store.readHistoryFilter("cwm-aur", "app-a")).toBe("published")

    store.discardAll()
    expect(store.readHistoryFilter("cwm-aur", "app-a")).toBe("all")
  })

  it("supports snapshots as a return focus target", () => {
    const store = createDraftSessionStore()
    store.saveReturnState("dhcw", "app-a", {
      scrollY: 180,
      focusTarget: "snapshots",
    })
    expect(store.takeReturnState("dhcw", "app-a")).toEqual({
      scrollY: 180,
      focusTarget: "snapshots",
    })
  })
})
