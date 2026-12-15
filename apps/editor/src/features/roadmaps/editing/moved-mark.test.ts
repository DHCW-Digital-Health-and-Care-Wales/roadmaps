import { waitFor } from "@testing-library/svelte"
import { flushSync } from "svelte"
import { describe, expect, it } from "vitest"

import { removeItem, undoRemoval } from "@/domain/roadmap/item-removal"
import { addNewItem } from "@/domain/roadmap/new-item"
import type { RoadmapChanges } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { RoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { connected } from "@/test/connected-state"

import { useRoadmapItems } from "../hooks/use-roadmap-items.svelte.ts"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { renderRoadmapsHook } from "../testing/render-roadmaps-hook"
import { type ItemMove, useMovedMark } from "./moved-mark.svelte.ts"
import {
  dropPageItem,
  editPageItem,
  groupPageItems,
  usePageItems,
} from "./page-items.svelte.ts"
import { usePendingChangesStore } from "./pending-changes-context.svelte.ts"
import type { PublishNotice } from "./pending-changes-store"
import { type OrderMove, reorderItem, undoOrder } from "./pending-orders"

// `useMovedMark` (STY-071) over a roadmap's items as the page reads them, its pending
// changes made as the page's controls make them. Which control makes each, and what the
// mark looks like, is the page's (`roadmap-detail-page-moved-mark.test.ts`).

const ROADMAP = "producta"

const item = (title: string, placement: RoadmapPlacement = "now") =>
  createTestRoadmapItem(title, {
    id: `${title.toLowerCase()}idxx`,
    placement,
  })

/** Now holds four items, Next two and Later one. */
const ITEMS: RoadmapItem[] = [
  item("Alpha"),
  item("Bravo"),
  item("Echo", "next"),
  item("Charlie"),
  item("Delta"),
  item("Foxtrot", "next"),
  item("Solo", "later"),
]

type MovedMarkPage = Awaited<ReturnType<typeof renderMovedMark>>

async function renderMovedMark() {
  const repository = createInMemoryRoadmapRepository(
    [createTestRoadmap(ROADMAP, "Product A roadmap")],
    { [ROADMAP]: ITEMS },
  )
  const { result } = renderRoadmapsHook(
    () => {
      const read = useRoadmapItems(ROADMAP)
      const pageItems = usePageItems(ROADMAP, () => read.data)
      const movedMark = useMovedMark(() => ({
        roadmapId: ROADMAP,
        items: read.data,
        readAt: read.dataUpdatedAt,
        pageItems: pageItems.current,
        groups: groupPageItems(pageItems.current),
      }))
      return {
        read,
        pageItems,
        get groups() {
          return groupPageItems(pageItems.current)
        },
        movedMark,
        store: usePendingChangesStore(),
      }
    },
    { authState: connected, repository },
  )
  await waitFor(() => {
    expect(result.current.read.data).toBeDefined()
  })

  /** The page's item shown titled `title`, and its position among them. */
  const find = (title: string) => {
    const position = result.current.pageItems.current.findIndex(
      ({ shown }) => shown.title.en === title,
    )
    const pageItem = result.current.pageItems.current[position]
    if (!pageItem) throw new Error(`No item ${title}`)
    return { pageItem, position }
  }
  /** Changes the roadmap's pending edits as a control does, the roadmap's items as read. */
  const change = (
    edit: (
      changes: RoadmapChanges,
      items: readonly RoadmapItem[],
    ) => RoadmapChanges,
  ) => {
    const { store, read } = result.current
    store.current.update(ROADMAP, (changes) => edit(changes, read.data ?? []))
  }
  /** Changes the edits as `edit` does, then marks `title` moved, as a move does. */
  const move = (
    title: string,
    how: ItemMove,
    to: RoadmapPlacement,
    edit: Parameters<typeof change>[0],
  ) => {
    const target = find(title).pageItem
    change(edit)
    result.current.movedMark.moved(target, how, to)
    flushSync()
  }

  return {
    repository,
    /** The marked item's title, how it moved and where to; `null` with none marked. */
    marked() {
      const { mark } = result.current.movedMark
      if (!mark) return null
      const marked = result.current.pageItems.current.find(
        ({ key }) => key === mark.key,
      )
      return [marked?.shown.title.en, mark.move, mark.to]
    },
    /** The titles shown in `placement`, in order. */
    titlesIn(placement: RoadmapPlacement) {
      return result.current.groups.placements
        .find((group) => group.placement === placement)
        ?.items.map(({ item: { shown } }) => shown.title.en)
    },
    /** Moves `title` within its placement, as its Move menu does. */
    reorder(title: string, to: OrderMove) {
      const { pageItem, position } = find(title)
      const placement = pageItem.shown.placement
      if (placement === null) throw new Error(`${title} is unplaced`)
      move(title, { kind: to }, placement, (changes, items) =>
        reorderItem(changes, items, position, to),
      )
    },
    /** Moves `title` to `placement`, as its Move menu or the item dialog does. */
    moveTo(title: string, placement: RoadmapPlacement) {
      const { pageItem, position } = find(title)
      move(
        title,
        { kind: "placement", from: pageItem.shown.placement },
        placement,
        (changes, items) =>
          editPageItem(changes, items, pageItem, position, { placement }),
      )
    },
    /** Edits `title`'s title, which moves it nowhere. */
    retitle(title: string, to: string) {
      const { pageItem, position } = find(title)
      change((changes, items) =>
        editPageItem(changes, items, pageItem, position, { title: to }),
      )
      flushSync()
    },
    /** Adds a new item, as "Add an item" does. */
    add(title: string, placement: RoadmapPlacement) {
      change((changes, items) =>
        addNewItem(changes, { title, placement }, items, () =>
          `${title.toLowerCase()}idxx`.padEnd(8, "x"),
        ),
      )
      flushSync()
    },
    /** "Undo changes" on an item the roadmap holds, or Remove on a new item. */
    drop(title: string) {
      const { pageItem, position } = find(title)
      change((changes, items) =>
        dropPageItem(changes, items, pageItem, position),
      )
      flushSync()
    },
    /** Removes `title`, an item the roadmap holds, and its "Undo removal". */
    remove(title: string) {
      const { pageItem, position } = find(title)
      const target = { item: pageItem.item, position }
      change((changes) => removeItem(changes, target.item, position))
      flushSync()
      return () => {
        change((changes) => undoRemoval(changes, target))
        flushSync()
      }
    },
    /** "Undo order" on `placement`. */
    undoOrder(placement: RoadmapPlacement) {
      change((changes) => undoOrder(changes, placement))
      result.current.movedMark.orderUndone(placement)
      flushSync()
    },
    /** "Discard all changes". */
    discard() {
      result.current.store.current.discard(ROADMAP)
      flushSync()
    },
    /** A publish's end, saying what it came to. */
    published(notice: PublishNotice) {
      result.current.store.current.startPublish(ROADMAP)
      result.current.store.current.finishPublish(ROADMAP, notice)
      flushSync()
    },
    /** Reads the roadmap's items again, as Refresh does. */
    async read() {
      const before = result.current.read.dataUpdatedAt
      await result.current.read.refetch()
      flushSync()
      await waitFor(() => {
        expect(result.current.read.dataUpdatedAt).not.toBe(before)
      })
    },
  }
}

describe("useMovedMark marks the item moved last (S6)", () => {
  it("with how it moved and where to, the next move taking the mark from any other", async () => {
    const page = await renderMovedMark()
    expect(page.marked()).toBeNull()

    page.reorder("Delta", "up")
    expect(page.marked()).toEqual(["Delta", { kind: "up" }, "now"])

    page.reorder("Foxtrot", "up")
    expect(page.marked()).toEqual(["Foxtrot", { kind: "up" }, "next"])
  })

  it("labelled for the last move of the same item, even one back where it was read", async () => {
    const page = await renderMovedMark()
    page.reorder("Delta", "up")

    page.reorder("Delta", "down")

    expect(page.titlesIn("now")).toEqual(["Alpha", "Bravo", "Charlie", "Delta"])
    expect(page.marked()).toEqual(["Delta", { kind: "down" }, "now"])

    page.moveTo("Delta", "later")
    page.moveTo("Delta", "now")

    expect(page.marked()).toEqual([
      "Delta",
      { kind: "placement", from: "later" },
      "now",
    ])
  })
})

describe("useMovedMark keeps the mark (S7)", () => {
  it("while the item shows where the move left it, through edits to it and to another", async () => {
    const page = await renderMovedMark()
    page.moveTo("Alpha", "later")

    page.retitle("Bravo", "Bravo two")
    page.retitle("Alpha", "Alpha two")

    expect(page.marked()).toEqual([
      "Alpha two",
      { kind: "placement", from: "now" },
      "later",
    ])
  })

  it("through “Undo changes” on an item moved only within its placement, which leaves the order (D12)", async () => {
    const page = await renderMovedMark()
    page.retitle("Delta", "Delta two")
    page.reorder("Delta two", "up")

    page.drop("Delta two")

    expect(page.titlesIn("now")).toEqual(["Alpha", "Bravo", "Delta", "Charlie"])
    expect(page.marked()).toEqual(["Delta", { kind: "up" }, "now"])
  })

  it("through a read that leaves its move pending", async () => {
    const page = await renderMovedMark()
    page.reorder("Delta", "top")
    page.repository.coLead((_list, itemsOf) => {
      itemsOf(ROADMAP).push(item("Golf", "next"))
    })

    await page.read()

    expect(page.titlesIn("next")).toContain("Golf")
    expect(page.marked()).toEqual(["Delta", { kind: "top" }, "now"])
  })

  it("through “Undo order” on another placement", async () => {
    const page = await renderMovedMark()
    page.reorder("Foxtrot", "up")
    page.reorder("Delta", "up")

    page.undoOrder("next")

    expect(page.marked()).toEqual(["Delta", { kind: "up" }, "now"])
  })

  it("for a new item moved to another placement, as another new item goes from before it there (D17)", async () => {
    const page = await renderMovedMark()
    page.add("Kilo", "later")
    page.add("Lima", "next")
    page.moveTo("Lima", "later")
    expect(page.titlesIn("later")).toEqual(["Solo", "Kilo", "Lima"])

    page.drop("Kilo")

    expect(page.titlesIn("later")).toEqual(["Solo", "Lima"])
    expect(page.marked()).toEqual([
      "Lima",
      { kind: "placement", from: "next" },
      "later",
    ])
  })

  it("for an item moved to another placement, through a read that takes another item out from before it there", async () => {
    const page = await renderMovedMark()
    page.moveTo("Alpha", "later")
    expect(page.titlesIn("later")).toEqual(["Solo", "Alpha"])
    page.repository.coLead((_list, itemsOf) => {
      const solo = itemsOf(ROADMAP).find(({ title }) => title.en === "Solo")
      if (solo) solo.placement = "next"
    })

    await page.read()

    expect(page.titlesIn("later")).toEqual(["Alpha"])
    expect(page.marked()).toEqual([
      "Alpha",
      { kind: "placement", from: "now" },
      "later",
    ])
  })

  it("for an item moved back to the placement it was read in, through a read, while that placement's order keeps it last (D17)", async () => {
    const page = await renderMovedMark()
    page.reorder("Delta", "top")
    page.moveTo("Alpha", "later")
    page.moveTo("Alpha", "now")
    expect(page.titlesIn("now")).toEqual(["Delta", "Bravo", "Charlie", "Alpha"])

    await page.read()

    expect(page.marked()).toEqual([
      "Alpha",
      { kind: "placement", from: "later" },
      "now",
    ])

    page.discard()

    expect(page.titlesIn("now")).toEqual(["Alpha", "Bravo", "Charlie", "Delta"])
    expect(page.marked()).toBeNull()
  })

  it.each<PublishNotice>([
    { action: "publish", kind: "refused", conflicts: [], removed: [] },
    { action: "publish", kind: "not-listed", unlisted: [] },
    { action: "publish", kind: "failed", error: "network" },
  ])("through a publish that wrote nothing: $kind (D12)", async (notice) => {
    const page = await renderMovedMark()
    page.reorder("Delta", "up")

    page.published(notice)

    expect(page.marked()).toEqual(["Delta", { kind: "up" }, "now"])
  })
})

describe("useMovedMark clears the mark (S8)", () => {
  it("on “Undo order” of the placement it is in, though the item stays where it was there (D12)", async () => {
    const page = await renderMovedMark()
    page.moveTo("Echo", "later")
    page.reorder("Echo", "up")
    page.moveTo("Alpha", "later")
    expect(page.titlesIn("later")).toEqual(["Echo", "Solo", "Alpha"])

    page.undoOrder("later")

    expect(page.titlesIn("later")).toEqual(["Solo", "Echo", "Alpha"])
    expect(page.marked()).toBeNull()
  })

  it.each<[string, (page: MovedMarkPage) => void]>([
    [
      "“Undo changes” puts the item back where it was",
      (page) => {
        page.moveTo("Alpha", "later")
        page.drop("Alpha")
      },
    ],
    [
      "“Undo changes” puts the item back into a placement whose order is pending",
      (page) => {
        page.reorder("Delta", "top")
        page.moveTo("Alpha", "later")
        page.drop("Alpha")
      },
    ],
    [
      "“Undo changes” takes the item out of a placement whose order is still pending",
      (page) => {
        page.moveTo("Echo", "later")
        page.reorder("Echo", "up")
        page.moveTo("Alpha", "later")
        page.drop("Alpha")
        expect(page.titlesIn("later")).toEqual(["Echo", "Solo"])
      },
    ],
    [
      "“Discard all” puts the item back where it was",
      (page) => {
        page.reorder("Delta", "up")
        page.discard()
      },
    ],
  ])("once %s", async (_name, arrange) => {
    const page = await renderMovedMark()

    arrange(page)

    expect(page.marked()).toBeNull()
  })

  it.each<[string, (page: MovedMarkPage) => void]>([
    [
      "after a move that came to no change (D9, D17)",
      (page) => {
        page.reorder("Delta", "up")
        page.reorder("Delta", "down")
      },
    ],
    [
      "after a move within a placement that came to no change, though the item's move there is still pending",
      (page) => {
        page.moveTo("Delta", "later")
        page.moveTo("Alpha", "later")
        page.reorder("Alpha", "up")
        page.reorder("Alpha", "down")
      },
    ],
    [
      "that holds the move already made",
      (page) => {
        page.reorder("Delta", "top")
        // A co-lead puts Delta first too: the order is no longer pending.
        page.repository.coLead((_list, itemsOf) => {
          const stored = itemsOf(ROADMAP)
          const [delta] = stored.splice(4, 1)
          if (delta) stored.unshift(delta)
        })
      },
    ],
    [
      "that finds the item gone",
      (page) => {
        page.moveTo("Alpha", "later")
        page.repository.coLead((_list, itemsOf) => {
          itemsOf(ROADMAP).splice(0, 1)
        })
      },
    ],
  ])("on a read %s", async (_name, arrange) => {
    const page = await renderMovedMark()
    arrange(page)
    expect(page.marked()).not.toBeNull()

    await page.read()

    expect(page.marked()).toBeNull()
  })

  it("on removing the item, and an undo of that does not bring it back", async () => {
    const page = await renderMovedMark()
    page.moveTo("Alpha", "later")

    const undo = page.remove("Alpha")
    expect(page.marked()).toBeNull()

    undo()
    expect(page.titlesIn("later")).toEqual(["Solo", "Alpha"])
    expect(page.marked()).toBeNull()
  })

  it.each(["publish", "save"] as const)(
    "on a successful publish (%s)",
    async (action) => {
      const page = await renderMovedMark()
      page.reorder("Delta", "up")

      page.published({ action, kind: "published" })

      expect(page.marked()).toBeNull()
    },
  )
})
