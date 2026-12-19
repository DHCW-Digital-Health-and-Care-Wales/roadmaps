import { describe, expect, it } from "vitest"

import { removeItem } from "@/domain/roadmap/item-removal"
import { addNewItem } from "@/domain/roadmap/new-item"
import {
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"

import {
  countChanges,
  editItem,
  editRoadmap,
  reconcileRoadmap,
  recordUserSaveUndos,
  settleAfterSave,
  settlePublished,
} from "./pending-changes"
import { first, roadmap } from "./testing/pending-changes-fixtures"

describe("settlePublished", () => {
  it("removes what was sent and keeps edits made since, based on what was sent", () => {
    const sent = editItem(
      editRoadmap(NO_CHANGES, roadmap, { title: "Sent", vision: "Sent" }),
      undefined,
      first,
      0,
      { title: "Sent" },
    )
    const [sentEntry] = sent.items
    const since: RoadmapChanges = editItem(
      editRoadmap(sent, roadmap, { vision: "Later" }),
      sentEntry,
      first,
      0,
      { phase: "Later" },
    )

    const settled = settlePublished(since, sent)

    expect(settled.roadmap).toEqual({
      vision: { base: "Sent", value: "Later" },
    })
    expect(settled.items.map(({ fields }) => fields)).toEqual([
      { phase: { base: "", value: "Later" } },
    ])
    expect(settled.items[0]?.item.title.en).toBe("Sent")
    expect(countChanges(settlePublished(sent, sent))).toBe(0)
  })
})

describe("after a publish is read back (DEF-011)", () => {
  it("keeps an edit back to the text replaced pending, based on what was published", () => {
    const sent = editRoadmap(NO_CHANGES, roadmap, { title: "Sent" })
    const read = { ...roadmap, title: { en: "Sent", cy: "" } }

    const settled = reconcileRoadmap(settlePublished(sent, sent), read)
    const back = editRoadmap(settled, read, { title: roadmap.title.en })

    expect(back.roadmap).toEqual({
      title: { base: "Sent", value: roadmap.title.en },
    })
  })
})

describe("recordUserSaveUndos and settleAfterSave (STY-226)", () => {
  const sent = addNewItem(
    editItem(
      editRoadmap(NO_CHANGES, roadmap, { title: "Saved Title", vision: "V1" }),
      undefined,
      first,
      0,
      { title: "Saved First", phase: "Beta" },
    ),
    { title: "Saved Card", placement: "now" },
    [first],
    () => "newcard1",
  )

  it("rebases an undone roadmap field, item field and withdrawn new item while dropping untouched sent edits", () => {
    const afterUserUndo: RoadmapChanges = {
      ...editItem(
        editRoadmap(sent, roadmap, { title: roadmap.title.en }),
        sent.items[0],
        first,
        0,
        { title: first.title.en },
      ),
      newItems: [],
    }
    const undos = recordUserSaveUndos(null, sent, afterUserUndo, sent)
    const settled = settleAfterSave(afterUserUndo, sent, undos)

    expect(settled.roadmap).toEqual({
      title: { base: "Saved Title", value: roadmap.title.en },
    })
    expect(settled.items).toHaveLength(1)
    expect(settled.items[0]?.fields).toEqual({
      title: { base: "Saved First", value: first.title.en },
    })
    expect(settled.items[0]?.item.title.en).toBe("Saved First")
    expect(settled.removals.map(({ item }) => item.id)).toEqual(["newcard1"])
  })

  it("clears a recorded reverse edit when a later user edit restores the field", () => {
    const undone = editRoadmap(sent, roadmap, { title: roadmap.title.en })
    const afterUndo = recordUserSaveUndos(null, sent, undone, sent)
    const reEdited = editRoadmap(undone, roadmap, { title: "Saved Title" })
    const afterReEdit = recordUserSaveUndos(afterUndo, undone, reEdited, sent)

    expect(afterReEdit).toBeNull()
    expect(settleAfterSave(reEdited, sent, afterReEdit)).toEqual(NO_CHANGES)
  })

  it("does not turn a removal beneath or during Save into a reverse field edit", () => {
    const removedFirst = removeItem(sent, first, 0)
    const undos = recordUserSaveUndos(null, sent, removedFirst, sent)
    const settled = settleAfterSave(removedFirst, sent, undos)

    expect(undos).toBeNull()
    expect(settled.removals).toEqual([{ item: first, position: 0 }])
  })

  it("reconciles reversed item edits against read-back items without reverting converged fields", () => {
    const undone = editItem(sent, sent.items[0], first, 0, {
      title: first.title.en,
    })
    const undos = recordUserSaveUndos(null, sent, undone, sent)
    const readBackFirst = {
      ...first,
      title: { en: "Saved First", cy: "" },
      phase: { en: "Beta", cy: "" },
    }
    const readBackNew = createTestRoadmapItem("Saved Card", {
      id: "newcard1",
      placement: "now",
    })
    const converged = reconcileRoadmap(undone, {
      ...roadmap,
      title: { en: "Saved Title", cy: "" },
      vision: { en: "V1", cy: "" },
    })

    const settled = settleAfterSave(converged, sent, undos, [
      readBackFirst,
      readBackNew,
    ])

    expect(settled.roadmap).toEqual({})
    expect(settled.items).toEqual([
      {
        item: readBackFirst,
        position: 0,
        fields: { title: { base: "Saved First", value: first.title.en } },
      },
    ])
  })
})
