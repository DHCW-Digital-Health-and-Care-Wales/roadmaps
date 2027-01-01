import type { QueryClient } from "@tanstack/react-query"
import { act, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { ItemsAtRevision } from "@/domain/roadmap/organisation-items-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { TYPING_PAUSE_MS } from "@/features/roadmaps/navigation/navigation-filter-provider"
import { recordSayings } from "@/features/roadmaps/testing/record-sayings"
import { AppError } from "@/lib/errors"
import { deferred } from "@/test/deferred"

import {
  APP,
  BOOKING,
  item,
  LETTERS,
  main,
  marked,
  openSearch,
  resultOf,
  results,
  TEXTS,
} from "../testing/open-search"

// The results page (STY-320). What a search finds and ranks is `search.test.ts`'s, and how
// the items are read, `organisation-items.test.ts`'s. Scroll position, reflow and the
// header's layout are `tests/e2e/api/search.spec.ts`'s.

const never = () => new Promise<never>(() => undefined)
const EVERYTHING = [
  "Roadmaps (1)",
  "Outpatient booking",
  "Items (2)",
  "Hospital letters",
  "Text reminders",
  "People (1)",
  "Siân Letters",
]

const box = () =>
  main().getByRole("searchbox", { name: "Search roadmaps, items and people" })

afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
})

describe("The results (S3, S4, S5)", () => {
  it("come under a heading and a count for each kind, best first, with the search in the box", async () => {
    await openSearch()

    await waitFor(() => {
      expect(results()).toEqual(EVERYTHING)
    })
    expect(box()).toHaveValue("letters")
    expect(main().getByText("4 results")).toBeInTheDocument()
  })

  it("show an item's roadmap and its section, and the words around a match outside its title", async () => {
    await openSearch()
    await main().findByRole("heading", { name: "Items (2)" })

    expect(
      resultOf("Hospital letters").getByText("NHS Wales App · Later"),
    ).toBeInTheDocument()
    const texts = resultOf("Text reminders")
    expect(texts.getByText("NHS Wales App · Not doing")).toBeInTheDocument()
    const line = texts.getByText("Description:").closest("p")
    expect(line).toHaveTextContent("Description: In place of letters")
    expect(line && marked(line)).toEqual(["letters"])
  })

  it("show a person's role and each roadmap they lead as a link, and say what isn't public", async () => {
    await openSearch()
    const sian = await waitFor(() => resultOf("Siân Letters"))

    expect(sian.getByText("Viewer")).toBeInTheDocument()
    expect(
      await sian.findByRole("link", { name: "Outpatient booking" }),
    ).toHaveAttribute("href", "/dhcw/roadmaps/booking")
    expect(sian.getByRole("link", { name: "Siân Letters" })).toHaveAttribute(
      "href",
      "/dhcw/members",
    )
    const roadmap = resultOf("Outpatient booking")
    expect(roadmap.getByText("Not published")).toBeInTheDocument()
    expect(
      roadmap.getByText("Assigned leads: Siân Letters"),
    ).toBeInTheDocument()
    expect(
      resultOf("Hospital letters").queryByText("Not published"),
    ).not.toBeInTheDocument()
  })

  it("show the words that matched in the other language, marked as in it for a screen reader", async () => {
    await openSearch({ path: "/dhcw/search?q=apwyntiadau" })
    await main().findByRole("heading", { name: "Roadmaps (1)" })

    const words = resultOf("Outpatient booking").getByText("apwyntiadau")
    expect(words.closest("[lang]")).toHaveAttribute("lang", "cy")
    expect(words.closest("p")).toHaveTextContent(
      "Product name: Trefnu apwyntiadau",
    )
  })

  it("link each to its place, an item to its own address (S6)", async () => {
    await openSearch()
    await main().findByRole("heading", { name: "Items (2)" })

    expect(
      main().getByRole("link", { name: LETTERS.title.en }),
    ).toHaveAttribute("href", `/dhcw/roadmaps/app/items/${LETTERS.id ?? ""}`)
  })
})

describe("Nothing found (S7)", () => {
  it("says so once everything is read, where it looked, and offers the nearest word as a search", async () => {
    const { user, address } = await openSearch({
      path: "/dhcw/search?q=lettrs",
    })

    expect(
      await main().findByRole("heading", { name: "Nothing matches “lettrs”" }),
    ).toBeInTheDocument()
    expect(main().getByText(/^We looked in the names/)).toBeInTheDocument()
    await user.click(main().getByRole("link", { name: "letters" }))

    await main().findByRole("heading", { name: "Items (2)" })
    expect(address().search).toEqual({ q: "letters" })
    expect(box()).toHaveValue("letters")
  })
})

describe("A read that is loading or missing (S8)", () => {
  it("shows what it has, names what is loading, and never says nothing was found", async () => {
    const answer = deferred<ReadonlyMap<string, ItemsAtRevision>>()
    const { search } = await openSearch({ listAllItems: () => answer.promise })

    expect(await main().findByText("Loading items…")).toBeInTheDocument()
    await main().findByRole("heading", { name: "People (1)" })
    await search("nowhere")
    expect(main().getByText("Loading items…")).toBeInTheDocument()
    expect(
      main().queryByRole("heading", { name: /^Nothing matches/ }),
    ).not.toBeInTheDocument()

    await act(async () => {
      answer.resolve(new Map([["app", { revision: 1, items: [LETTERS] }]]))
      await answer.promise
    })
    // The booking roadmap's items were not in it, so they are still on their way.
    await main().findByRole("heading", { name: "Nothing matches “nowhere”" })
  })

  it("names what it couldn't read, and reads it again at the next search", async () => {
    let fails = true
    const { search, reads } = await openSearch({
      listAllItems: () =>
        fails
          ? Promise.reject(new AppError("forbidden"))
          : Promise.resolve(
              new Map([
                ["app", { revision: 1, items: [LETTERS] }],
                ["booking", { revision: 1, items: [] }],
              ]),
            ),
    })

    const missing = await main().findByText("Couldn't load everything")
    expect(missing.closest("[role=status]")).toHaveTextContent(/Items$/)
    const said = recordSayings()
    await search("nowhere")
    await waitFor(() => {
      expect(reads.all).toHaveBeenCalledTimes(2)
    })
    await waitFor(() => {
      expect(said).toContain("Some results may be missing.")
    })
    expect(
      main().queryByRole("heading", { name: /^Nothing matches/ }),
    ).not.toBeInTheDocument()

    fails = false
    await search("letters")
    await main().findByRole("heading", { name: "Items (1)" })
    expect(
      main().queryByText("Couldn't load everything"),
    ).not.toBeInTheDocument()
  })

  it("names the leads only beside a result that would show them", async () => {
    const { search } = await openSearch({
      assignments: [new AppError("forbidden")],
    })

    const missing = await main().findByText("Couldn't load everything")
    expect(missing.closest("[role=status]")).toHaveTextContent(
      /Assigned leads$/,
    )
    await search("nowhere")
    await main().findByRole("heading", { name: "Nothing matches “nowhere”" })
    expect(
      main().queryByText("Couldn't load everything"),
    ).not.toBeInTheDocument()
  })
})

describe("What is read, and when (S9, S10, S15)", () => {
  it("reads no items until something is searched for", async () => {
    const { reads, search } = await openSearch({ path: "/dhcw/search" })

    expect(main().getByText(/^Find roadmaps and items/)).toBeInTheDocument()
    expect(reads.all).not.toHaveBeenCalled()

    await search("letters")
    await main().findByRole("heading", { name: "Items (2)" })
    await search("text")
    await main().findByRole("heading", { name: "Items (1)" })
    expect(reads.all).toHaveBeenCalledOnce()
  })

  it("takes in a colleague's save at a search more than a minute later, and not before", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    const { reads, search, setListed } = await openSearch()
    await main().findByRole("heading", { name: "Items (2)" })
    setListed({
      roadmaps: [{ ...APP, savedRevision: 2 }, BOOKING],
      items: { app: [LETTERS, TEXTS, item("More letters", 3)] },
    })

    vi.setSystemTime(Date.now() + 59_000)
    await search("letters ")
    expect(reads.roadmaps).toHaveBeenCalledOnce()

    vi.setSystemTime(Date.now() + 2_000)
    await search("letters")
    await main().findByRole("heading", { name: "Items (3)" })
    expect(reads.roadmaps).toHaveBeenCalledTimes(2)
    expect(reads.one.mock.calls.map(([location]) => location)).toEqual(["app"])
    expect(reads.all).toHaveBeenCalledOnce()
  })

  it("drops a roadmap that has gone and adds a new one, reading the new one's items alone", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    const { reads, search, setListed } = await openSearch()
    await main().findByRole("heading", { name: "Items (2)" })

    setListed({
      roadmaps: [
        BOOKING,
        createTestRoadmap("new", "New roadmap", {
          savedRevision: 1,
          canEdit: false,
        }),
      ],
      items: { new: [item("New letters", 4)] },
    })
    vi.setSystemTime(Date.now() + 61_000)
    await search("letters -reminders")

    await main().findByRole("heading", { name: "New letters" })
    expect(results()).not.toContain("Hospital letters")
    expect(reads.one.mock.calls.map(([location]) => location)).toEqual(["new"])
  })

  it("takes in the member's own save as they come back, however recent the last check", async () => {
    const { router, queryClient, setListed } = await openSearch()
    await main().findByRole("heading", { name: "Items (2)" })
    await act(() =>
      router.navigate({
        to: "/$tenantSlug/roadmaps/$roadmapId",
        params: { tenantSlug: "dhcw", roadmapId: "app" },
      }),
    )

    // What a save leaves behind: the list read again, whatever its age.
    setListed({
      roadmaps: [{ ...APP, savedRevision: 2 }, BOOKING],
      items: { app: [item("My letters", 5)] },
    })
    await act(() =>
      queryClient.invalidateQueries({
        predicate: ({ queryKey }) => queryKey.at(-1) === "list",
      }),
    )
    act(() => {
      router.history.back()
    })

    expect(
      await main().findByRole("heading", { name: "My letters" }),
    ).toBeInTheDocument()
    expect(results()).not.toContain("Hospital letters")
  })

  it("writes nothing it reads or is asked to the browser's storage", async () => {
    await openSearch()
    await main().findByRole("heading", { name: "Items (2)" })

    const stored = JSON.stringify([
      Object.entries(localStorage),
      Object.entries(sessionStorage),
    ])
    expect(stored).not.toMatch(/letters/i)
  })
})

describe("Changing person, organisation or session (S11)", () => {
  /** What a search holds in memory. */
  const heldBySearch = (client: QueryClient) =>
    client
      .getQueryCache()
      .getAll()
      .filter(({ queryKey }) => queryKey.includes("search"))
      .map(({ state }) => state.data)
      .filter((data) => data !== undefined)

  it("keeps nothing on screen or in memory once signed out, nor an answer that comes later", async () => {
    const answer = deferred<ReadonlyMap<string, ItemsAtRevision>>()
    const { authClient, queryClient } = await openSearch({
      listAllItems: () => answer.promise,
    })
    await main().findByRole("heading", { name: "People (1)" })

    act(() => {
      authClient.disconnect()
    })
    await act(async () => {
      answer.resolve(new Map([["app", { revision: 1, items: [LETTERS] }]]))
      await answer.promise
    })

    await waitFor(() => {
      expect(screen.queryByText("Siân Letters")).not.toBeInTheDocument()
    })
    expect(screen.queryByText("Hospital letters")).not.toBeInTheDocument()
    expect(heldBySearch(queryClient)).toEqual([])
  })

  it("keeps nothing of an organisation the member has lost", async () => {
    const { heldState, queryClient, unmount } = await openSearch()
    await main().findByRole("heading", { name: "Items (2)" })
    unmount()

    act(() => {
      heldState.discard("tenant-removed", "dhcw")
    })

    expect(heldBySearch(queryClient)).toEqual([])
  })

  it("keeps the results, with the notice, when the session only expires, and carries on once it is back", async () => {
    const { authClient, search, reads } = await openSearch()
    await main().findByRole("heading", { name: "Items (2)" })

    act(() => {
      authClient.reportUnauthenticated()
    })
    expect(
      await main().findByText("Your session has expired"),
    ).toBeInTheDocument()
    expect(results()).toEqual(EVERYTHING)
    await search("nowhere")
    expect(
      main().queryByText("Couldn't load everything"),
    ).not.toBeInTheDocument()

    act(() => {
      authClient.connect()
    })
    await main().findByRole("heading", { name: "Nothing matches “nowhere”" })
    await search("letters")
    expect(results()).toEqual(EVERYTHING)
    expect(
      main().queryByText("Your session has expired"),
    ).not.toBeInTheDocument()
    expect(reads.all).toHaveBeenCalledOnce()
  })

  it("says what is missing, and not that nothing was found, when the session ends mid-read", async () => {
    const { authClient } = await openSearch({ listAllItems: never })
    await main().findByRole("heading", { name: "People (1)" })

    act(() => {
      authClient.reportUnauthenticated()
    })

    expect(
      await main().findByText("Your session has expired"),
    ).toBeInTheDocument()
    expect(results()).toContain("Siân Letters")
  })
})

describe("What is said (S13)", () => {
  it("is the number found, once the search settles, and only for the last of several", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const answer = deferred<ReadonlyMap<string, ItemsAtRevision>>()
    const { search } = await openSearch({ listAllItems: () => answer.promise })
    await main().findByRole("heading", { name: "People (1)" })
    const said = recordSayings()
    act(() => {
      vi.advanceTimersByTime(TYPING_PAUSE_MS)
    })
    expect(said.join()).not.toMatch(/result/)

    await act(async () => {
      answer.resolve(
        new Map([
          ["app", { revision: 1, items: [LETTERS, TEXTS] }],
          ["booking", { revision: 1, items: [] }],
        ]),
      )
      await answer.promise
    })
    await search("text")
    await waitFor(() => {
      expect(said).toContain("1 result for “text”.")
    })
    expect(said.join()).not.toMatch(/for “letters”/)
  })

  it("is in Welsh in Cymraeg, as is the page", async () => {
    const said = recordSayings()
    await openSearch({ render: { language: "cy" } })

    await main().findByRole("heading", { name: "Eitemau (2)" })
    expect(main().getByText("4 o ganlyniadau")).toBeInTheDocument()
    await waitFor(() => {
      expect(said).toContain("4 o ganlyniadau ar gyfer “letters”.")
    })
    expect(
      within(
        main().getByRole("heading", { name: "Trefnu apwyntiadau" }),
      ).getByRole("link"),
    ).toBeInTheDocument()
  })
})
