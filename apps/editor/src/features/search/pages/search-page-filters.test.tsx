import { act, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { RoadmapAssignments } from "@/domain/assignments/roadmap-assignments"
import type { ItemsAtRevision } from "@/domain/roadmap/organisation-items-repository"
import type { RoadmapTag } from "@/domain/roadmap/roadmap-item"
import { TEST_ORGANISATIONS } from "@/domain/roadmap/testing/test-organisations"
import { assignmentsOf } from "@/features/assignments/testing/test-assignments"
import { expectOpeningFocus } from "@/features/roadmaps/testing/opening-focus"
import { recordSayings } from "@/features/roadmaps/testing/record-sayings"
import { AppError } from "@/lib/errors"
import { DESKTOP_WIDTH } from "@/lib/use-media-query"
import { deferred } from "@/test/deferred"
import { matchMediaQueries } from "@/test/media-query"

import { SETTLING_MS } from "../components/search-results"
import {
  APP,
  BOOKING,
  item,
  main,
  openSearch,
  results,
} from "../testing/open-search"

// The filters on the results page (STY-322). What they leave, count and offer is
// `find-results.test.ts`'s and what they are called, `choice-names.test.ts`'s. The phone's
// layout, and that no request holds a filter, are `tests/e2e/api/search.spec.ts`'s.

const CYBER = { id: "cyber", en: "Cyber security", cy: "Seiberddiogelwch" }
const OLD = { id: "old", en: "Old tag", cy: "" }
const items = {
  app: [
    item("Scan letters", 1, { tags: [CYBER], organisationIds: ["cavuhb"] }),
    item("Send letters", 2, {
      placement: "later",
      tags: [OLD],
      organisationIds: ["national"],
    }),
    item("Text reminders", 3, { tags: [CYBER], organisationIds: ["national"] }),
  ],
}
const LISTS = { tags: [CYBER], organisations: TEST_ORGANISATIONS }

const open = (path: string, rest: Parameters<typeof openSearch>[0] = {}) =>
  openSearch({ path: `/dhcw/search${path}`, items, lists: LISTS, ...rest })

const choice = (filter: string, name: RegExp | string) =>
  within(screen.getByRole("group", { name: filter })).getByRole("checkbox", {
    name,
  })
const chosen = () =>
  within(main().getByRole("list", { name: "Chosen filters" }))
    .getAllByRole("button")
    .map(({ textContent }) => textContent)

afterEach(() => {
  vi.useRealTimers()
})

describe("The panel (S1, S9)", () => {
  it("filters as a choice is made, keeps focus on it, and says the new number", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const { user, address, router } = await open("?q=letters")
    await main().findByRole("heading", { name: "Items (2)" })
    const said = recordSayings()

    await user.click(choice("Tag", "Cyber security 1 item"))

    expect(address().search).toEqual({ q: "letters", tag: "cyber" })
    expect(results()).toEqual(
      expect.arrayContaining(["Items (1)", "Scan letters"]),
    )
    expect(results()).not.toContain("Send letters")
    expect(results()).not.toContain("People (1)")
    expect(choice("Tag", /^Cyber/)).toBeChecked()
    expect(choice("Tag", /^Cyber/)).toHaveFocus()
    expect(choice("Horizon or section", /^Later/)).toHaveAccessibleName(
      /0 items$/,
    )
    await waitFor(() => {
      expect(said).toContain("1 result for “letters”.")
    })

    act(() => {
      router.history.back()
    })
    await main().findByRole("heading", { name: "Items (2)" })
    expect(choice("Tag", /^Cyber/)).not.toBeChecked()
  })

  it("keeps both of two choices made before the first is drawn", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const { address } = await open("?q=letters")
    await main().findByRole("heading", { name: "Items (2)" })

    act(() => {
      choice("Horizon or section", /^Now/).click()
      choice("Horizon or section", /^Later/).click()
    })

    await waitFor(() => {
      expect(address().search).toEqual({ q: "letters", in: "now,later" })
    })
  })

  it("keeps the filters as the page's own box searches for other words, or none", async () => {
    const { user, address } = await open("?q=scan&tag=cyber")
    await main().findByRole("heading", { name: "Items (1)" })
    const box = main().getByRole("searchbox")

    await user.clear(box)
    await main().findByRole("heading", { name: "Items (2)" })

    await user.type(box, "{Enter}")
    expect(address().search).toEqual({ tag: "cyber" })
  })

  it("follows each letter typed in the page's box, which going back from a result returns to (S10)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const { user, address, router } = await open("?tag=cyber")
    await main().findByRole("heading", { name: "Items (2)" })
    const box = main().getByRole("searchbox")

    await user.type(box, "s")
    await user.type(box, "c")

    expect(results()).toEqual(
      expect.arrayContaining(["Items (1)", "Scan letters"]),
    )
    expect(choice("Horizon or section", /^Now/)).toHaveAccessibleName(/1 item$/)
    expect(box).toHaveFocus()
    expect(address().search).toEqual({ tag: "cyber" })

    await user.click(main().getByRole("link", { name: "Scan letters" }))
    await waitFor(() => {
      expect(address().pathname).not.toBe("/dhcw/search")
    })
    act(() => {
      router.history.back()
    })
    await main().findByRole("heading", { name: "Items (1)" })
    expect(main().getByRole("searchbox")).toHaveValue("sc")
    expect(address().search).toEqual({ q: "sc", tag: "cyber" })
  })

  it("drops words left half typed on going back to another choice of filters", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const { user, router } = await open("?q=letters")
    await main().findByRole("heading", { name: "Items (2)" })
    await user.click(choice("Tag", /^Cyber/))
    await user.type(main().getByRole("searchbox"), " x")

    act(() => {
      router.history.back()
    })

    await main().findByRole("heading", { name: "Items (2)" })
    expect(main().getByRole("searchbox")).toHaveValue("letters")
  })

  it("names the items as loading before anything is searched for, as its numbers need them", async () => {
    const answer = deferred<ReadonlyMap<string, ItemsAtRevision>>()
    await open("", { listAllItems: () => answer.promise })
    await main().findByText("Loading items…")

    await act(async () => {
      answer.resolve(new Map([["app", { revision: 1, items: items.app }]]))
      await answer.promise
    })

    await waitFor(() => {
      expect(main().queryByText("Loading items…")).not.toBeInTheDocument()
    })
    expect(results()).toEqual([])
  })

  it("says each choice would leave none where the organisation has no items", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    await open("", { roadmaps: [], items: {} })

    await waitFor(() => {
      expect(choice("Horizon or section", /^Now/)).toHaveAccessibleName(
        "Now 0 items",
      )
    })
  })

  it("keeps a choice just unticked where it is, outside the first few as it was (S9)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const tags = ["a", "b", "c", "d", "e", "f", "g"].map((id) => ({
      id,
      en: `Tag ${id}`,
      cy: "",
    }))
    const rare = { id: "rare", en: "Rare", cy: "" }
    const { user } = await open("", {
      items: {
        app: [
          item("All", 1, { tags }),
          item("Most", 2, { tags: [...tags, rare] }),
        ],
      },
      lists: { tags: [...tags, rare] },
    })
    await user.click(
      await main().findByRole("button", { name: "Show all 8: Tag" }),
    )
    await user.click(choice("Tag", /^Rare/))
    await user.click(main().getByRole("button", { name: "Show fewer: Tag" }))

    await user.click(choice("Tag", /^Rare/))

    expect(choice("Tag", /^Rare/)).not.toBeChecked()
    expect(choice("Tag", /^Rare/)).toHaveFocus()
  })

  it("lists a retired tag that items still have, marked so (S7)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const { user } = await open("")
    await main().findByRole("group", { name: "Tag" })

    await user.click(choice("Tag", /^Old tag \(Retired\)/))

    expect(results()).toContain("Send letters")
    expect(chosen()).toEqual(["Remove Tag: Old tag (Retired)"])
  })
})

describe("The chosen filters (S2, S6)", () => {
  it("are each there by name, to remove one, with focus on the next, or them all", async () => {
    const { user, address } = await open("?tag=cyber&for=cavuhb,national")
    await main().findByRole("heading", { name: "Items (2)" })
    expect(chosen()).toEqual([
      "Remove Tag: Cyber security",
      "Remove Who it's for: Cardiff and Vale",
      "Remove Who it's for: All Wales",
    ])

    await user.click(
      main().getByRole("button", {
        name: "Remove Who it's for: Cardiff and Vale",
      }),
    )
    expect(address().search).toEqual({ tag: "cyber", for: "national" })
    expect(
      main().getByRole("button", { name: "Remove Who it's for: All Wales" }),
    ).toHaveFocus()

    await user.click(main().getByRole("button", { name: "Clear all" }))
    expect(address().search).toEqual({})
    expect(
      main().queryByRole("list", { name: "Chosen filters" }),
    ).not.toBeInTheDocument()
    expect(results()).toEqual([])
  })

  it("stay removed where the button is pressed twice before the first is drawn", async () => {
    const { address } = await open("?q=letters&tag=cyber")
    const remove = await main().findByRole("button", {
      name: "Remove Tag: Cyber security",
    })

    act(() => {
      remove.click()
      remove.click()
    })

    await waitFor(() => {
      expect(address().search).toEqual({ q: "letters" })
    })
  })

  it("show one that nothing has the ID of as finding nothing, once the names are in", async () => {
    const tags = deferred<RoadmapTag[]>()
    const { queryClient, repository } = await open("?tag=gone")
    await main().findByRole("heading", {
      name: "Nothing matches these filters",
    })
    expect(chosen()).toEqual(["Remove Tag: unknown (finds nothing now)"])

    repository.listTags = () => tags.promise
    act(() => {
      void queryClient.resetQueries({
        predicate: ({ queryKey }) => queryKey.at(-1) === "tags",
      })
    })
    await waitFor(() => {
      expect(chosen()).toEqual(["Remove Tag: loading its name…"])
    })
    expect(
      main().queryByRole("heading", { name: /^Nothing matches/ }),
    ).not.toBeInTheDocument()
    await act(async () => {
      tags.reject(new Error("refused"))
      await tags.promise.catch(() => undefined)
    })
    await main().findByText("Couldn't load everything")
    expect(chosen()).toEqual(["Remove Tag: Name unavailable"])
  })
})

describe("What is held being checked", () => {
  /** The results, a while after `reads` last answered. */
  const openLater = async (...[path, rest]: Parameters<typeof open>) => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const opened = await open(path, rest)
    await main().findByRole("list", { name: "Chosen filters" })
    await waitFor(() => {
      expect(opened.queryClient.isFetching()).toBe(0)
    })
    await act(() => vi.advanceTimersByTimeAsync(61_000))
    return opened
  }

  it("calls no filter unknown while the list that may name it is (S6)", async () => {
    const { repository, user } = await openLater("?tag=new")
    expect(chosen()).toEqual(["Remove Tag: unknown (finds nothing now)"])
    const tags = deferred<RoadmapTag[]>()
    repository.listTags = () => tags.promise

    await user.type(main().getByRole("searchbox"), "letters{Enter}")
    await waitFor(() => {
      expect(chosen()).toEqual(["Remove Tag: loading its name…"])
    })
    await act(async () => {
      tags.resolve([CYBER, { id: "new", en: "New tag", cy: "" }])
      await tags.promise
    })
    await waitFor(() => {
      expect(chosen()).toEqual(["Remove Tag: New tag"])
    })
  })

  it.each([
    { check: "a check", failures: [] },
    {
      check: "another try after one failed",
      failures: [new AppError("forbidden")],
    },
  ])(
    "says the number for a lead only after $check (S9)",
    async ({ failures }) => {
      const sian = { personId: "sian", displayName: "Siân Letters" }
      const ofBooking = assignmentsOf(BOOKING, [sian])
      const answer = deferred<RoadmapAssignments>()
      const { user } = await openLater("?lead=sian", {
        items: {
          ...items,
          booking: [item("Clinic letters", 4), item("Ward letters", 5)],
        },
        assignments: [ofBooking, ...failures, answer.promise],
      })
      const box = main().getByRole("searchbox")
      if (failures.length > 0) {
        await user.type(box, "{Enter}")
        await main().findByText("Couldn't load everything")
      }
      const said = recordSayings()

      await user.type(box, "letters{Enter}")
      await main().findByRole("heading", { name: "Items (2)" })
      await act(() => vi.advanceTimersByTimeAsync(SETTLING_MS * 2))
      expect(said.join()).not.toMatch(/result/)

      await act(async () => {
        answer.resolve({
          ...ofBooking,
          assignments: [
            ...ofBooking.assignments,
            ...assignmentsOf(APP, [sian]).assignments,
          ],
        })
        await answer.promise
      })
      await waitFor(() => {
        expect(said.join()).toMatch(/results for “letters”/)
      })
      expect(said.filter((each) => each.includes("result"))).toHaveLength(1)
    },
  )
})

describe("What is offered (S3, S4, S8)", () => {
  it("puts the filter a word names in place of the word", async () => {
    const { user, address } = await open("?q=seiber")

    await user.click(
      await main().findByRole("link", { name: "Tag: Cyber security (2)" }),
    )

    await main().findByRole("heading", { name: "Items (2)" })
    expect(address().search).toEqual({ tag: "cyber" })
    expect(main().getByRole("searchbox")).toHaveValue("")
  })

  it("puts it in place of words that were only typed, and not searched for", async () => {
    const { user, address } = await open("")
    await main().findByRole("button", { name: "Filters" })
    const box = main().getByRole("searchbox")
    await user.type(box, "cardiff")

    await user.click(await main().findByRole("link", { name: /^Who it's for/ }))

    await main().findByRole("heading", { name: "Items (1)" })
    expect(address().search).toEqual({ for: "cavuhb" })
    expect(box).toHaveValue("")
  })

  it("puts the nearest word in place of what was typed, though it was searched for last", async () => {
    const { user, address } = await open("?q=letters")
    await main().findByRole("heading", { name: "Items (2)" })
    const box = main().getByRole("searchbox")
    await user.clear(box)
    await user.type(box, "lettesr")

    await user.click(await main().findByRole("link", { name: "letters" }))

    await main().findByRole("heading", { name: "Items (2)" })
    expect(address().search).toEqual({ q: "letters" })
    expect(box).toHaveValue("letters")
  })

  it("keeps an offer in place under a press that takes focus from the box, however old the reads", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { user, address, reads } = await open("?tag=cyber")
    await main().findByRole("heading", { name: "Items (2)" })
    await user.type(main().getByRole("searchbox"), "send")
    const offer = await main().findByRole("link", { name: /^Remove Tag/ })
    reads.roadmaps.mockReturnValue(new Promise(() => undefined))
    await act(() => vi.advanceTimersByTimeAsync(61_000))

    await user.pointer({ target: offer, keys: "[MouseLeft>]" })
    await act(() => vi.advanceTimersByTimeAsync(50))
    expect(offer).toBeInTheDocument()
    await user.pointer({ target: offer, keys: "[/MouseLeft]" })

    await waitFor(() => {
      expect(address().search).toEqual({ q: "send" })
    })
  })

  it("names the national work a health board's filter misses, to include", async () => {
    const { user, address } = await open("?for=cavuhb")
    await main().findByText(/^2 more items are for/)

    await user.click(main().getByRole("link", { name: "Include All Wales" }))

    await main().findByRole("heading", { name: "Items (3)" })
    expect(address().search).toEqual({ for: "cavuhb,national" })
    expect(main().queryByText(/more items are for/)).not.toBeInTheDocument()
  })

  it("offers to remove each filter that leaves nothing, with what that would give", async () => {
    const { user, address } = await open("?q=letters&in=later&tag=cyber")
    await main().findByRole("heading", {
      name: "Nothing matches “letters” with these filters",
    })
    expect(
      main().getByRole("link", {
        name: "Remove Tag: Cyber security (1 result)",
      }),
    ).toBeInTheDocument()

    await user.click(
      main().getByRole("link", {
        name: "Remove Horizon or section: Later (1 result)",
      }),
    )

    await main().findByRole("heading", { name: "Scan letters" })
    expect(address().search).toEqual({ q: "letters", tag: "cyber" })
  })
})

describe("On a phone (S9)", () => {
  it("has the filters on a screen that says how many results it will show, and gives focus back", async () => {
    const { user } = await open("?q=letters")
    await main().findByRole("heading", { name: "Items (2)" })
    const said = recordSayings()
    const opener = main().getByRole("button", { name: "Filters" })

    await user.click(opener)
    const panel = await screen.findByRole("dialog", { name: "Filters" })
    await expectOpeningFocus(() =>
      within(panel).getByRole("heading", { name: "Filters" }),
    )
    expect(
      within(panel).getByRole("button", { name: /^Show \d+ results$/ }),
    ).toBeInTheDocument()

    await user.click(choice("Tag", /^Cyber/))
    const show = within(panel).getByRole("button", { name: "Show 1 result" })
    expect(choice("Tag", /^Cyber/)).toHaveFocus()
    await waitFor(() => {
      expect(said).toContain("1 result for “letters”.")
    })

    await user.click(show)
    await waitFor(() => {
      expect(opener).toHaveFocus()
    })
    expect(results()).toEqual(["Items (1)", "Scan letters"])
  })

  it.each([
    {
      language: "en" as const,
      filters: "Filters",
      show: "Show 0 results",
      saying: "0 results.",
    },
    {
      language: "cy" as const,
      filters: "Hidlyddion",
      show: "Dangos 0 canlyniad",
      saying: "Dim canlyniadau.",
    },
  ])(
    "says there are none once the last filter is taken back, in $language",
    async ({ language, filters, show, saying }) => {
      const { user } = await open("?tag=cyber", { render: { language } })
      await user.click(await main().findByRole("button", { name: filters }))
      const said = recordSayings()

      await user.click(
        await screen.findByRole("checkbox", { name: /^(Cyber|Seiber)/ }),
      )

      expect(screen.getByRole("button", { name: show })).toBeInTheDocument()
      await waitFor(() => {
        expect(said).toContain(saying)
      })
    },
  )

  it("says how many were found, and that some may be missing, without words", async () => {
    const said = recordSayings()
    await open("?tag=cyber", {
      members: () => Promise.reject(new AppError("forbidden")),
    })
    await waitFor(() => {
      expect(said).toContain("2 results. Some results may be missing.")
    })
  })

  it("says nothing of none while the items couldn't be read", async () => {
    const { user } = await open("?in=now", {
      listAllItems: () => Promise.reject(new AppError("forbidden")),
    })
    await main().findByText("Couldn't load everything")
    await user.click(main().getByRole("button", { name: "Filters" }))

    expect(
      await screen.findByRole("button", { name: "Show results" }),
    ).toBeInTheDocument()
  })

  it("is in Welsh in Cymraeg, with a name that has none marked as English", async () => {
    const { user } = await open("?tag=old", { render: { language: "cy" } })
    await user.click(await main().findByRole("button", { name: "Hidlyddion" }))

    const panel = await screen.findByRole("dialog", { name: "Hidlyddion" })
    expect(
      within(panel).getByRole("button", { name: "Dangos 1 canlyniad" }),
    ).toBeInTheDocument()
    expect(within(panel).getByText("Seiberddiogelwch")).toBeInTheDocument()
    expect(within(panel).getByText("Old tag")).toHaveAttribute("lang", "en")
  })
})

describe("A long list (S10)", () => {
  it("shows more a page at a time, with focus on the first, and as many again on going back", async () => {
    const many = Array.from({ length: 120 }, (_, at) => ({
      ...item(`Letter ${String(at + 1).padStart(3, "0")}`, at),
      id: `item-${String(at)}`,
    }))
    const { user, router } = await open("?q=letter", { items: { app: many } })
    const heading = await main().findByRole("heading", { name: "Items (120)" })
    const listed = () =>
      within(heading.closest("section") ?? heading).getAllByRole("listitem")
    expect(listed()).toHaveLength(50)

    await user.click(
      main().getByRole("button", { name: "Show 50 more: Items" }),
    )
    expect(listed()).toHaveLength(100)
    expect(main().getByRole("link", { name: "Letter 051" })).toHaveFocus()

    await user.click(main().getByRole("link", { name: "Letter 051" }))
    await waitFor(() => {
      expect(
        main().queryByRole("heading", { name: "Items (120)" }),
      ).not.toBeInTheDocument()
    })
    act(() => {
      router.history.back()
    })
    await main().findByRole("heading", { name: "Items (120)" })
    expect(main().getByRole("link", { name: "Letter 100" })).toBeInTheDocument()
    expect(
      main().getByRole("button", { name: "Show 20 more: Items" }),
    ).toBeInTheDocument()
  })
})
