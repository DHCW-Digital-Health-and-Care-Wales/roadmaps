import { act, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { RoadmapTag } from "@/domain/roadmap/roadmap-item"
import { TEST_ORGANISATIONS } from "@/domain/roadmap/testing/test-organisations"
import { expectOpeningFocus } from "@/features/roadmaps/testing/opening-focus"
import { recordSayings } from "@/features/roadmaps/testing/record-sayings"
import { AppError } from "@/lib/errors"
import { DESKTOP_WIDTH } from "@/lib/use-media-query"
import { deferred } from "@/test/deferred"
import { matchMediaQueries } from "@/test/media-query"

import { item, main, openSearch, results } from "../testing/open-search"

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
    await user.type(box, "{Enter}")

    await main().findByRole("heading", { name: "Items (2)" })
    expect(address().search).toEqual({ tag: "cyber" })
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
      await main().findByRole("button", { name: "Show all 8 Tag" }),
    )
    await user.click(choice("Tag", /^Rare/))
    await user.click(main().getByRole("button", { name: "Show fewer Tag" }))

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
