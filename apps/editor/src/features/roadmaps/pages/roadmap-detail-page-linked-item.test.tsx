import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { removeItem } from "@/domain/roadmap/item-removal"
import {
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { RoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { AppError } from "@/lib/errors"
import { deferred } from "@/test/deferred"
import { renderWithProviders } from "@/test/render-with-providers"

import { editItem } from "../editing/pending-changes"
import {
  createControlledScratchRepository,
  loaded,
  SCRATCH_TEST_TIME_1,
  SCRATCH_TEST_VERSION_1,
  SCRATCH_TEST_VERSION_2,
} from "../editing/testing/controlled-scratch-repository"
import { ITEMS_VIEW_STORAGE_KEY } from "../hooks/use-items-view"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { createInMemorySnapshotsRepository } from "../testing/in-memory-snapshots-repository"
import {
  card,
  main,
  refreshRoadmap,
  titlesUnder,
} from "../testing/roadmap-page"

/**
 * An item's own address (STY-315): the page goes to the item once, marks it, or says the
 * roadmap doesn't have it. Its route and sign-in are `app/api-routing.test.tsx`'s; the
 * scroll clear of the pinned bars, reflow and motion are
 * `tests/e2e/api/linked-item.spec.ts`'s.
 */

const idOf = (at: number) => `0190f1c2-0000-7000-8000-0000000000a${String(at)}`
const item = (title: string, at: number, placement: RoadmapPlacement = "now") =>
  createTestRoadmapItem(title, { id: idOf(at), placement })

const PRODUCT_A = createTestRoadmap("producta", "Product A", {
  itemsLocation: "0190f1c2-0000-7000-8000-000000000010",
})
const ALPHA = item("Alpha", 1)
const BRAVO = item("Bravo", 2)
const ECHO = item("Echo", 3, "next")
const ITEMS = [ALPHA, BRAVO, ECHO]
/** One a co-lead saves after the page first reads the items. */
const GOLF = item("Golf", 4, "next")
const MISSING_ID = idOf(9)
const NOTICE = "This item isn't on this roadmap"

const addressOf = (itemId: string, roadmapId = "producta") =>
  `/dhcw/roadmaps/${roadmapId}/items/${itemId}`

interface OpenOptions {
  itemId?: string
  canEdit?: boolean
  /** The reader's private edits; none by default. `"held"` leaves their read unanswered. */
  privateEdits?: RoadmapChanges | "held"
}

async function openItem({
  itemId = BRAVO.id ?? "",
  canEdit = true,
  privateEdits = NO_CHANGES,
}: OpenOptions = {}) {
  const scratch = createControlledScratchRepository()
  const readScratch = scratch.repository.readScratch.bind(scratch.repository)
  let kept = privateEdits
  scratch.repository.readScratch = (...args) => {
    const read = readScratch(...args)
    if (kept !== "held") answer(kept)
    return read
  }
  /** Answers the read under way, and those after it. */
  const answer = (changes: RoadmapChanges) => {
    kept = changes
    const first = scratch.reads.length === 1
    scratch.reads.at(-1)?.control.resolve(
      changes === NO_CHANGES
        ? { status: "absent" }
        : loaded({
            version: first ? SCRATCH_TEST_VERSION_1 : SCRATCH_TEST_VERSION_2,
            updatedAt: SCRATCH_TEST_TIME_1,
            changes,
          }),
    )
  }
  const holdPrivateEdits = () => {
    kept = "held"
  }
  const repository = createInMemoryRoadmapRepository(
    [{ ...PRODUCT_A, canEdit, canPublish: canEdit }],
    { producta: ITEMS },
  )
  const rendered = await renderWithProviders({
    path: addressOf(itemId),
    authMode: "api",
    authState: apiConnected(createTestApiSession()),
    repository,
    scratchRepositoryFor: () => scratch.repository,
    // An item it has no history of was never saved here (STY-319 S3).
    snapshotsRepositoryFor: () =>
      createInMemorySnapshotsRepository({ snapshots: [] }),
  })
  await main().findByRole("heading", { level: 3, name: "Alpha" })
  return {
    ...rendered,
    user: userEvent.setup(),
    repository,
    scratch,
    answer,
    holdPrivateEdits,
  }
}

type Opened = Awaited<ReturnType<typeof openItem>>

const openAddress = (
  { router }: Pick<Opened, "router">,
  itemId: RoadmapItem["id"],
  roadmapId = "producta",
) =>
  act(() =>
    router.navigate({
      to: "/$tenantSlug/roadmaps/$roadmapId/items/$itemId",
      params: {
        tenantSlug: "dhcw",
        roadmapId,
        itemId: itemId ?? "",
      },
    }),
  )

const openSavedVersion = ({ router }: Pick<Opened, "router">) =>
  act(() =>
    router.navigate({
      to: "/$tenantSlug/roadmaps/$roadmapId/snapshots/$snapshotId",
      params: {
        tenantSlug: "dhcw",
        roadmapId: "producta",
        snapshotId: "019b0000-0000-7000-8000-000000001001",
      },
    }),
  )

/** Opens an item's address when the roadmap's items can't be read, until `readAgain`. */
async function openUnread(itemId: RoadmapItem["id"]) {
  const opened = await openItem()
  const { router, repository, queryClient } = opened
  await atItem("Bravo")
  const listItems = repository.listRoadmapItems.bind(repository)
  repository.listRoadmapItems = () => Promise.reject(new AppError("network"))
  await act(() =>
    router.navigate({ to: "/$tenantSlug", params: { tenantSlug: "dhcw" } }),
  )
  queryClient.removeQueries({
    predicate: ({ queryKey }) => queryKey.includes("items"),
  })
  await openAddress(opened, itemId)
  await main().findByRole("button", { name: "Retry" })
  const readAgain = () => {
    repository.listRoadmapItems = listItems
  }
  return { ...opened, readAgain }
}

const saveGolf = ({ repository }: Pick<Opened, "repository">) => {
  repository.coLead((_list, itemsOf) => {
    itemsOf("producta").push(GOLF)
  })
}

/** The titles of the items marked as the one the link is for. */
const linked = () =>
  main()
    .queryAllByText("From your link")
    .map((label) => label.closest("li")?.querySelector("h3")?.textContent)

const atItem = (title: string) =>
  waitFor(() => {
    expect(card(title)).toHaveFocus()
  })

afterEach(() => {
  localStorage.clear()
  document.documentElement.removeAttribute("style")
  vi.restoreAllMocks()
})

describe("The address opens the roadmap at the item (S1)", () => {
  it("focuses, scrolls to and marks the item, in words, for a member who only reads it", async () => {
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView")
    await openItem({ canEdit: false })

    await atItem("Bravo")
    expect(card("Bravo")).toHaveAccessibleName("Bravo, from your link")
    expect(linked()).toEqual(["Bravo"])
    await waitFor(() => {
      expect(scrolled.mock.contexts).toContain(card("Bravo"))
    })
  })

  it("opens the item's row in Compact, the view last used, and no other", async () => {
    localStorage.setItem(ITEMS_VIEW_STORAGE_KEY, "compact")
    const { user } = await openItem()

    await atItem("Bravo")
    expect(linked()).toEqual(["Bravo"])
    const hide = main().getAllByRole("button", { name: /^Hide the rest of/ })
    expect(hide.map((each) => each.textContent)).toEqual([
      "Hide the rest of Bravo",
    ])
    // The reader's to close again.
    await user.click(main().getByRole("button", { name: /^Hide the rest of/ }))
    expect(
      main().getByRole("button", { name: "Show the rest of Bravo" }),
    ).toBeInTheDocument()
  })
})

describe("The reader's private edits (S4)", () => {
  it("waits for them, then goes to where they moved the item", async () => {
    const { answer, scratch } = await openItem({ privateEdits: "held" })
    await waitFor(() => {
      expect(scratch.reads).toHaveLength(1)
    })
    expect(card("Bravo")).not.toHaveFocus()

    act(() => {
      answer(editItem(NO_CHANGES, undefined, BRAVO, 1, { placement: "next" }))
    })

    await atItem("Bravo")
    expect(titlesUnder("Next")).toEqual(["Echo", "Bravo"])
    expect(linked()).toEqual(["Bravo"])
  })

  it("waits for them after a Retry too", async () => {
    const opened = await openUnread(ECHO.id)
    opened.holdPrivateEdits()
    opened.readAgain()

    await opened.user.click(main().getByRole("button", { name: "Retry" }))
    await main().findByRole("heading", { level: 3, name: "Echo" })
    expect(card("Echo")).not.toHaveFocus()
    act(() => {
      opened.answer(
        editItem(NO_CHANGES, undefined, ECHO, 2, { placement: "later" }),
      )
    })

    await atItem("Echo")
    expect(titlesUnder("Later")).toEqual(["Echo"])
  })

  it("goes to an item they removed, struck through and tagged Removed", async () => {
    await openItem({ privateEdits: removeItem(NO_CHANGES, BRAVO, 1) })

    await atItem("Bravo")
    expect(card("Bravo")).toHaveTextContent("Removed")
    expect(main().queryByText(NOTICE)).toBeNull()
  })
})

describe("It goes to the item once (S3)", () => {
  it("leaves focus where the reader takes it, through a Refresh and a change of view, keeping the mark", async () => {
    const { user, repository } = await openItem()
    await atItem("Bravo")
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView")
    saveGolf({ repository })

    await refreshRoadmap(user)
    await main().findByRole("heading", { level: 3, name: "Golf" })
    await user.click(main().getByRole("button", { name: "Compact view" }))

    await main().findByRole("button", { name: "Show the rest of Bravo" })
    expect(linked()).toEqual(["Bravo"])
    expect(card("Bravo")).not.toHaveFocus()
    expect(scrolled.mock.contexts).not.toContain(card("Bravo"))
  })

  it("gives its mark up for the moved mark when any item is moved, for good", async () => {
    const { user } = await openItem()
    await atItem("Bravo")
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView")

    await user.click(main().getByRole("button", { name: "Move Alpha" }))
    await user.click(
      within(await screen.findByRole("menu")).getByRole("menuitem", {
        name: "Later",
      }),
    )

    expect(linked()).toEqual([])
    expect(card("Alpha")).toHaveTextContent("Moved from Now")
    // A pinned bar settling no longer brings the page back to the linked item.
    scrolled.mockClear()
    document.documentElement.style.setProperty("--pinned-bottom", "1px")
    await waitFor(() => {
      expect(scrolled.mock.contexts).toContain(card("Alpha"))
    })
    expect(scrolled.mock.contexts).not.toContain(card("Bravo"))

    await user.click(main().getByRole("button", { name: "Undo changes Alpha" }))
    expect(main().queryByText("Moved from Now")).toBeNull()
    expect(linked()).toEqual([])
  })

  it("puts a reader back from a saved version where they were, not at the item", async () => {
    const { router } = await openItem()
    await atItem("Bravo")

    await openSavedVersion({ router })
    act(() => {
      router.history.back()
    })

    await main().findByRole("heading", { level: 3, name: "Bravo" })
    await waitFor(() => {
      expect(
        main().getByRole("button", { name: "Edit Bravo" }),
      ).not.toHaveAttribute("aria-disabled", "true")
    })
    expect(linked()).toEqual(["Bravo"])
    expect(main().getByRole("heading", { level: 1 })).toHaveFocus()
  })
})

describe("Another address on the same roadmap (S5)", () => {
  it("goes to that item and keeps every private edit", async () => {
    const { router } = await openItem({
      privateEdits: editItem(NO_CHANGES, undefined, ALPHA, 0, {
        placement: "later",
      }),
    })
    await atItem("Bravo")

    await openAddress({ router }, ECHO.id)

    await atItem("Echo")
    expect(linked()).toEqual(["Echo"])
    expect(titlesUnder("Later")).toEqual(["Alpha"])
    expect(main().getByText("1 private edit")).toBeInTheDocument()
  })

  it("goes to that item from a saved version too", async () => {
    const { router } = await openItem()
    await atItem("Bravo")

    await openSavedVersion({ router })
    await openAddress({ router }, ECHO.id)

    await atItem("Echo")
  })

  it("waits for private edits made since, in another tab, to move it", async () => {
    localStorage.setItem(ITEMS_VIEW_STORAGE_KEY, "compact")
    const { router, scratch, answer, holdPrivateEdits } = await openItem()
    await atItem("Bravo")
    holdPrivateEdits()

    await openAddress({ router }, ECHO.id)
    await waitFor(() => {
      expect(scratch.reads).toHaveLength(2)
    })
    expect(card("Echo")).not.toHaveFocus()
    act(() => {
      answer(editItem(NO_CHANGES, undefined, ECHO, 2, { placement: "later" }))
    })

    await atItem("Echo")
    expect(titlesUnder("Later")).toEqual(["Echo"])
    expect(
      main().getByRole("button", { name: "Hide the rest of Echo" }),
    ).toBeInTheDocument()
  })

  it("finds an item saved since a Viewer last read them, moments ago (S1)", async () => {
    const { router, repository } = await openItem({ canEdit: false })
    await atItem("Bravo")
    saveGolf({ repository })

    await openAddress({ router }, GOLF.id)

    await atItem("Golf")
  })

  it("waits for an expired session to be signed in again (S2)", async () => {
    const { router, repository, authClient } = await openItem({
      canEdit: false,
    })
    await atItem("Bravo")
    saveGolf({ repository })
    act(() => {
      authClient.setState({
        status: "expired",
        session: createTestApiSession(),
      })
    })

    await openAddress({ router }, GOLF.id)
    expect(main().getByRole("heading", { name: "Bravo" })).toBeInTheDocument()
    expect(main().queryByText(NOTICE)).toBeNull()
    act(() => {
      authClient.setState(apiConnected(createTestApiSession()))
    })

    await atItem("Golf")
  })

  it.each(["items", "private edits"] as const)(
    "starts over for a session that ends as it reads the %s (S2)",
    async (ending) => {
      const opened = await openItem()
      const { repository, scratch, answer, authClient } = opened
      await atItem("Bravo")
      opened.holdPrivateEdits()
      const ended = new AppError("unauthenticated", { status: 401 })
      const listItems = repository.listRoadmapItems.bind(repository)
      if (ending === "items") {
        repository.listRoadmapItems = () => Promise.reject(ended)
      }
      const reads = scratch.reads.length

      await openAddress(opened, ECHO.id)
      if (ending === "private edits") {
        await waitFor(() => {
          expect(scratch.reads.length).toBeGreaterThan(reads)
        })
        act(() => {
          scratch.reads.at(-1)?.control.reject(ended)
        })
      }
      await waitFor(() => {
        expect(authClient.getSnapshot().status).toBe("expired")
      })
      await main().findByText("Your session has expired")
      expect(card("Echo")).not.toHaveFocus()

      repository.listRoadmapItems = listItems
      const before = scratch.reads.length
      act(() => {
        authClient.setState(apiConnected(createTestApiSession()))
      })
      await waitFor(() => {
        expect(scratch.reads.length).toBeGreaterThan(before)
      })
      expect(card("Echo")).not.toHaveFocus()
      act(() => {
        answer(editItem(NO_CHANGES, undefined, ECHO, 2, { placement: "later" }))
      })

      await atItem("Echo")
      expect(titlesUnder("Later")).toEqual(["Echo"])
    },
  )

  it("finds the private edits of a Viewer made a lead since (S4)", async () => {
    const { router, repository, scratch } = await openItem({
      canEdit: false,
      privateEdits: editItem(NO_CHANGES, undefined, ECHO, 2, {
        placement: "later",
      }),
    })
    await atItem("Bravo")
    expect(scratch.reads).toHaveLength(0)
    repository.coLead((roadmaps) => {
      roadmaps.splice(0, 1, { ...PRODUCT_A, canEdit: true, canPublish: true })
    })

    await openAddress({ router }, ECHO.id)

    await atItem("Echo")
    expect(titlesUnder("Later")).toEqual(["Echo"])
  })

  it("goes to it as the page shows it if the items can't be read again", async () => {
    const { router, repository } = await openItem()
    await atItem("Bravo")
    repository.listRoadmapItems = () =>
      Promise.reject(new AppError("forbidden", { status: 403 }))

    await openAddress({ router }, ECHO.id)

    await atItem("Echo")
  })

  it("only marks it for a reader who has gone to a control by then", async () => {
    const { router, repository, user } = await openItem({ canEdit: false })
    await atItem("Bravo")
    const read = deferred<RoadmapItem[]>()
    repository.listRoadmapItems = () => read.promise

    await openAddress({ router }, ECHO.id)
    const compact = main().getByRole("button", { name: "Compact view" })
    await user.click(compact)
    await act(async () => {
      read.resolve(ITEMS)
      await read.promise
    })

    await main().findByRole("button", { name: "Hide the rest of Echo" })
    expect(linked()).toEqual(["Echo"])
    expect(compact).toHaveFocus()
  })
})

describe("An item that isn't there (S6)", () => {
  it("says so at the top once the items are read, until dismissed, marking none", async () => {
    const scrolled = vi.spyOn(window, "scrollTo")
    const { user } = await openItem({ itemId: MISSING_ID })

    const notice = (await main().findByText(NOTICE)).closest("[role=status]")
    expect(scrolled).toHaveBeenLastCalledWith({ top: 0, behavior: "instant" })
    expect(linked()).toEqual([])
    await user.click(
      within(notice as HTMLElement).getByRole("button", {
        name: "Dismiss message",
      }),
    )
    expect(main().queryByText(NOTICE)).toBeNull()
  })

  it("says so once a Refresh reads items that couldn't be read at first", async () => {
    const { user, readAgain } = await openUnread(MISSING_ID)
    expect(main().queryByText(NOTICE)).toBeNull()
    readAgain()
    await refreshRoadmap(user)

    await main().findByText(NOTICE)
  })

  it("takes it back if the items can't be read again", async () => {
    const { user, repository } = await openItem({ itemId: MISSING_ID })
    await main().findByText(NOTICE)
    repository.listRoadmapItems = () =>
      Promise.reject(new AppError("forbidden", { status: 403 }))

    await refreshRoadmap(user)

    await main().findByText("Couldn't refresh this roadmap's items")
    expect(main().queryByText(NOTICE)).toBeNull()
  })

  it("says nothing while the items are read again, or if that fails", async () => {
    const { router, repository } = await openItem({ canEdit: false })
    await atItem("Bravo")
    const read = deferred<never>()
    repository.listRoadmapItems = () => read.promise

    await openAddress({ router }, MISSING_ID)
    expect(main().getByRole("heading", { name: "Bravo" })).toBeInTheDocument()
    expect(main().queryByText(NOTICE)).toBeNull()

    act(() => {
      read.reject(new AppError("forbidden", { status: 403 }))
    })
    await main().findByText("Couldn't refresh this roadmap's items")
    expect(main().queryByText(NOTICE)).toBeNull()
  })
})

it("leaves private edits alone if the reader goes while it reads (S4)", async () => {
  const opened = await openItem()
  const { router, repository, scratch, answer } = opened
  await atItem("Bravo")
  opened.holdPrivateEdits()
  repository.listRoadmapItems = () => deferred<never>().promise
  const reads = scratch.reads.length

  await openAddress(opened, GOLF.id)
  await act(() =>
    router.navigate({ to: "/$tenantSlug", params: { tenantSlug: "dhcw" } }),
  )
  // Any check made against the items held, which lack Golf, would drop its edit.
  act(() => {
    answer(editItem(NO_CHANGES, undefined, GOLF, 3, { placement: "later" }))
  })
  await waitFor(() => {
    expect(opened.queryClient.isFetching()).toBe(0)
  })

  expect(scratch.reads).toHaveLength(reads)
  expect(scratch.writes).toHaveLength(0)
  expect(scratch.discards).toHaveLength(0)
})

it("finds a roadmap added since the list was last read, moments ago (S1)", async () => {
  const { router, repository } = await openItem({ canEdit: false })
  await atItem("Bravo")
  repository.coLead((roadmaps) => {
    roadmaps.push(createTestRoadmap("productb", "Product B"))
  })
  const listRoadmaps = repository.listRoadmaps.bind(repository)
  const held = deferred<undefined>()
  repository.listRoadmaps = async (...args) => {
    await held.promise
    return listRoadmaps(...args)
  }

  await openAddress({ router }, BRAVO.id, "productb")
  expect(
    main().queryByRole("heading", { name: "Roadmap not found" }),
  ).toBeNull()
  held.resolve(undefined)

  expect(
    await main().findByRole("heading", { level: 1, name: "Product B" }),
  ).toBeInTheDocument()
})

it("looks again each time such an address is opened, past a read begun before it", async () => {
  const { router, repository, user } = await openItem()
  await atItem("Bravo")
  const listRoadmaps = repository.listRoadmaps.bind(repository)
  await openAddress({ router }, BRAVO.id, "productb")
  await main().findByRole("heading", { name: "Roadmap not found" })
  await openAddress({ router }, ALPHA.id)
  await atItem("Alpha")

  const earlier = deferred<Roadmap[]>()
  repository.listRoadmaps = () => earlier.promise
  await refreshRoadmap(user)
  const before = await listRoadmaps()
  repository.coLead((roadmaps) => {
    roadmaps.push(createTestRoadmap("productb", "Product B"))
  })
  repository.listRoadmaps = listRoadmaps
  await openAddress({ router }, BRAVO.id, "productb")
  await act(async () => {
    earlier.resolve(before)
    await earlier.promise
  })

  expect(
    await main().findByRole("heading", { level: 1, name: "Product B" }),
  ).toBeInTheDocument()
})

it("drops a Refresh's answer for a reader who has gone to another roadmap", async () => {
  const { router, repository, user } = await openItem()
  await atItem("Bravo")
  repository.coLead((roadmaps) => {
    roadmaps.push(createTestRoadmap("productb", "Product B"))
  })
  const openRoadmap = (roadmapId: string) =>
    act(() =>
      router.navigate({
        to: "/$tenantSlug/roadmaps/$roadmapId",
        params: { tenantSlug: "dhcw", roadmapId },
      }),
    )
  await openRoadmap("producta")
  await refreshRoadmap(user)
  const roadmaps = await repository.listRoadmaps()
  const held = deferred<Roadmap[]>()
  repository.listRoadmaps = () => held.promise
  await refreshRoadmap(user)

  await openRoadmap("productb")
  await main().findByRole("heading", { level: 1, name: "Product B" })
  // Checking Product A's private edits against Product B would throw, unhandled, which
  // fails the run.
  await act(async () => {
    held.resolve(roadmaps)
    await held.promise
  })

  expect(
    main().getByRole("heading", { level: 1, name: "Product B" }),
  ).toBeInTheDocument()
})

it("shows a roadmap that isn't there as its own address does (S7)", async () => {
  await renderWithProviders({
    path: addressOf(MISSING_ID, "unknown"),
    authMode: "api",
    authState: apiConnected(createTestApiSession()),
  })

  expect(
    await main().findByRole("heading", { level: 1, name: "Roadmap not found" }),
  ).toBeInTheDocument()
  expect(main().queryByText(NOTICE)).toBeNull()
})
