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
import type { RoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import type { Language } from "@/i18n"
import { AppError } from "@/lib/errors"
import { deferred } from "@/test/deferred"
import { renderWithProviders } from "@/test/render-with-providers"

import { editItem } from "../editing/pending-changes"
import {
  createControlledScratchRepository,
  loaded,
  SCRATCH_TEST_TIME_1,
  SCRATCH_TEST_VERSION_1,
} from "../editing/testing/controlled-scratch-repository"
import { ITEMS_VIEW_STORAGE_KEY } from "../hooks/use-items-view"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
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

const ALPHA = item("Alpha", 1)
const BRAVO = item("Bravo", 2)
const ECHO = item("Echo", 3, "next")
const ITEMS = [ALPHA, BRAVO, ECHO]
const MISSING_ID = idOf(9)
const NOTICE = "This item isn't on this roadmap"

const addressOf = (itemId: string, roadmapId = "producta") =>
  `/dhcw/roadmaps/${roadmapId}/items/${itemId}`

interface OpenOptions {
  itemId?: string
  canEdit?: boolean
  /** The reader's private edits; none by default. `"held"` leaves their read unanswered. */
  privateEdits?: RoadmapChanges | "held"
  language?: Language
}

async function openItem({
  itemId = BRAVO.id ?? "",
  canEdit = true,
  privateEdits = NO_CHANGES,
  language = "en",
}: OpenOptions = {}) {
  const scratch = createControlledScratchRepository()
  const readScratch = scratch.repository.readScratch.bind(scratch.repository)
  scratch.repository.readScratch = (...args) => {
    const read = readScratch(...args)
    if (privateEdits !== "held") answer(privateEdits)
    return read
  }
  const answer = (changes: RoadmapChanges) => {
    scratch.reads.at(-1)?.control.resolve(
      changes === NO_CHANGES
        ? { status: "absent" }
        : loaded({
            version: SCRATCH_TEST_VERSION_1,
            updatedAt: SCRATCH_TEST_TIME_1,
            changes,
          }),
    )
  }
  const repository = createInMemoryRoadmapRepository(
    [
      createTestRoadmap("producta", "Product A", {
        itemsLocation: "0190f1c2-0000-7000-8000-000000000010",
        canEdit,
        canPublish: canEdit,
      }),
    ],
    { producta: ITEMS },
  )
  const rendered = await renderWithProviders({
    path: addressOf(itemId),
    authMode: "api",
    authState: apiConnected(createTestApiSession()),
    repository,
    scratchRepositoryFor: () => scratch.repository,
    language,
  })
  await main().findByRole("heading", { level: 3, name: "Alpha" })
  return { ...rendered, user: userEvent.setup(), repository, scratch, answer }
}

/** The titles of the items marked as the one the link is for. */
const linked = () =>
  main()
    .queryAllByText(/^(From your link|O'ch dolen)$/)
    .map((label) => label.closest("li")?.querySelector("h3")?.textContent)

const atItem = (title: string) =>
  waitFor(() => {
    expect(card(title)).toHaveFocus()
  })

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe("The address opens the roadmap at the item (S1, S8)", () => {
  it.each([
    ["en", "Bravo, from your link"],
    ["cy", "Bravo, o'ch dolen"],
  ] as const)(
    "focuses, scrolls to and marks the item, in words, for a member who only reads it (%s)",
    async (language, name) => {
      const scrolled = vi.spyOn(Element.prototype, "scrollIntoView")
      await openItem({ canEdit: false, language })

      await atItem("Bravo")
      expect(card("Bravo")).toHaveAccessibleName(name)
      expect(linked()).toEqual(["Bravo"])
      await waitFor(() => {
        expect(scrolled.mock.contexts).toContain(card("Bravo"))
      })
    },
  )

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
    repository.coLead((_list, itemsOf) => {
      itemsOf("producta").push(item("Golf", 4, "next"))
    })

    await refreshRoadmap(user)
    await main().findByRole("heading", { level: 3, name: "Golf" })
    await user.click(main().getByRole("button", { name: "Compact view" }))

    await main().findByRole("button", { name: "Show the rest of Bravo" })
    expect(linked()).toEqual(["Bravo"])
    expect(card("Bravo")).not.toHaveFocus()
    expect(scrolled.mock.contexts).not.toContain(card("Bravo"))
  })

  it.each(["Bravo", "Alpha"])(
    "gives its mark up for the moved mark when %s is moved, for good",
    async (title) => {
      const { user } = await openItem()
      await atItem("Bravo")

      await user.click(main().getByRole("button", { name: `Move ${title}` }))
      await user.click(
        within(await screen.findByRole("menu")).getByRole("menuitem", {
          name: "Later",
        }),
      )

      expect(linked()).toEqual([])
      expect(card(title)).toHaveTextContent("Moved from Now")

      await user.click(
        main().getByRole("button", { name: `Undo changes ${title}` }),
      )
      expect(main().queryByText("Moved from Now")).toBeNull()
      expect(linked()).toEqual([])
    },
  )

  it("puts a reader back from a saved version where they were, not at the item", async () => {
    const { router } = await openItem()
    await atItem("Bravo")

    await act(() =>
      router.navigate({
        to: "/$tenantSlug/roadmaps/$roadmapId/snapshots/$snapshotId",
        params: {
          tenantSlug: "dhcw",
          roadmapId: "producta",
          snapshotId: "019b0000-0000-7000-8000-000000001001",
        },
      }),
    )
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

    await act(() =>
      router.navigate({
        to: "/$tenantSlug/roadmaps/$roadmapId/items/$itemId",
        params: {
          tenantSlug: "dhcw",
          roadmapId: "producta",
          itemId: ECHO.id ?? "",
        },
      }),
    )

    await atItem("Echo")
    expect(linked()).toEqual(["Echo"])
    expect(titlesUnder("Later")).toEqual(["Alpha"])
    expect(main().getByText("1 private edit")).toBeInTheDocument()
  })
})

describe("An item that isn't there (S6)", () => {
  it("says so once the items are read, until dismissed, marking none", async () => {
    const { user } = await openItem({ itemId: MISSING_ID })

    const notice = (await main().findByText(NOTICE)).closest("[role=status]")
    expect(linked()).toEqual([])
    await user.click(
      within(notice as HTMLElement).getByRole("button", {
        name: "Dismiss message",
      }),
    )
    expect(main().queryByText(NOTICE)).toBeNull()
  })

  it("says so in Welsh (S8)", async () => {
    await openItem({ itemId: MISSING_ID, canEdit: false, language: "cy" })

    expect(
      await main().findByText("Dydy'r eitem hon ddim ar y map trywydd hwn"),
    ).toBeInTheDocument()
  })

  it("says nothing while the items are read again, or if that fails", async () => {
    const { router, repository, queryClient } = await openItem({
      canEdit: false,
    })
    await atItem("Bravo")
    const read = deferred<never>()
    repository.listRoadmapItems = () => read.promise
    await act(() => queryClient.invalidateQueries({ refetchType: "none" }))

    await act(() =>
      router.navigate({
        to: "/$tenantSlug/roadmaps/$roadmapId/items/$itemId",
        params: {
          tenantSlug: "dhcw",
          roadmapId: "producta",
          itemId: MISSING_ID,
        },
      }),
    )
    expect(main().getByRole("heading", { name: "Bravo" })).toBeInTheDocument()
    expect(main().queryByText(NOTICE)).toBeNull()

    act(() => {
      read.reject(new AppError("forbidden", { status: 403 }))
    })
    await main().findByText("Couldn't refresh this roadmap's items")
    expect(main().queryByText(NOTICE)).toBeNull()
  })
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
