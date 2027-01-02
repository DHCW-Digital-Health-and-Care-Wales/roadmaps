import type { QueryClient } from "@tanstack/react-query"
import { act, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { RoadmapAssignments } from "@/domain/assignments/roadmap-assignments"
import type { ItemsAtRevision } from "@/domain/roadmap/organisation-items-repository"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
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
  SIAN,
  TEXTS,
} from "../testing/open-search"
import { SETTLING_MS } from "../use-saying"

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

describe("The results (S3, S4, S5, S6)", () => {
  it("come under a heading and a count for each kind, each with what tells it apart and a link to its place", async () => {
    await openSearch()
    const sian = await waitFor(() => resultOf("Siân Letters"))
    const led = await sian.findByRole("link", { name: "Outpatient booking" })

    expect(results()).toEqual(EVERYTHING)
    expect(box()).toHaveValue("letters")
    expect(main().getByText("4 results")).toBeInTheDocument()

    const roadmap = resultOf("Outpatient booking")
    expect(roadmap.getByText("Not published")).toBeInTheDocument()
    expect(
      roadmap.getByText("Assigned leads: Siân Letters"),
    ).toBeInTheDocument()

    const letters = resultOf("Hospital letters")
    expect(letters.getByText("NHS Wales App · Later")).toBeInTheDocument()
    expect(letters.queryByText("Not published")).not.toBeInTheDocument()
    expect(
      letters.getByRole("link", { name: "Hospital letters" }),
    ).toHaveAttribute("href", `/dhcw/roadmaps/app/items/${LETTERS.id ?? ""}`)

    const texts = resultOf("Text reminders")
    expect(texts.getByText("NHS Wales App · Not doing")).toBeInTheDocument()
    const line = texts.getByText("Description:").closest("p")
    expect(line).toHaveTextContent("Description: In place of letters")
    expect(line && marked(line)).toEqual(["letters"])

    expect(sian.getByText("Viewer")).toBeInTheDocument()
    expect(led).toHaveAttribute("href", "/dhcw/roadmaps/booking")
    expect(sian.getByRole("link", { name: "Siân Letters" })).toHaveAttribute(
      "href",
      `/dhcw/members/${SIAN.personId}`,
    )

    // Nor is anything read or asked for written to the browser's storage (S9).
    const stored = JSON.stringify([
      Object.entries(localStorage),
      Object.entries(sessionStorage),
    ])
    expect(stored).not.toMatch(/letters/i)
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
    const leads = deferred<RoadmapAssignments>()
    const { search, reads } = await openSearch({
      listAllItems: () => answer.promise,
      assignments: [leads.promise],
    })

    expect(await main().findByText("Loading items…")).toBeInTheDocument()
    await main().findByRole("heading", { name: "People (1)" })
    expect(main().getByText("Loading assigned leads…")).toBeInTheDocument()
    await search("nowhere")
    expect(main().getByText("Loading items…")).toBeInTheDocument()
    expect(
      main().queryByRole("heading", { name: /^Nothing matches/ }),
    ).not.toBeInTheDocument()

    await act(async () => {
      answer.resolve(new Map([["app", { revision: 1, items: [LETTERS] }]]))
      await answer.promise
    })
    // The booking roadmap's items were not in it, so they are read on their own.
    await waitFor(() => {
      expect(main().queryByText("Loading items…")).not.toBeInTheDocument()
    })
    expect(main().getByText("Loading assigned leads…")).toBeInTheDocument()
    expect(
      main().queryByRole("heading", { name: /^Nothing matches/ }),
    ).not.toBeInTheDocument()

    await act(async () => {
      leads.resolve({ assignments: [], assignableMembers: null })
      await leads.promise
    })
    await main().findByRole("heading", { name: "Nothing matches “nowhere”" })
    expect(reads.all).toHaveBeenCalledOnce()
  })

  it("never says so while a list that failed, or is old, is being read again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { search, reads } = await openSearch()
    await main().findByRole("heading", { name: "Items (2)" })
    const nothing = () =>
      main().queryByRole("heading", { name: /^Nothing matches/ })

    const old = deferred<Roadmap[]>()
    reads.roadmaps.mockReturnValueOnce(old.promise)
    act(() => {
      vi.advanceTimersByTime(61_000)
    })
    await search("nowhere")
    expect(await main().findByText("Loading roadmaps…")).toBeInTheDocument()
    expect(nothing()).not.toBeInTheDocument()
    await act(async () => {
      old.reject(new AppError("forbidden"))
      await old.promise.catch(() => undefined)
    })
    expect(
      await main().findByText("Couldn't load everything"),
    ).toBeInTheDocument()

    const failed = deferred<Roadmap[]>()
    reads.roadmaps.mockReturnValueOnce(failed.promise)
    await search("nowhere else")
    expect(reads.roadmaps).toHaveBeenCalledTimes(3)
    expect(nothing()).not.toBeInTheDocument()
    await act(async () => {
      failed.resolve([APP, BOOKING])
      await failed.promise
    })
    await main().findByRole("heading", {
      name: "Nothing matches “nowhere else”",
    })
  })

  it("waits, too, for leads it has being read again, and names them once that fails", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const leads = deferred<RoadmapAssignments>()
    const { search } = await openSearch({
      assignments: [
        { assignments: [], assignableMembers: null },
        leads.promise,
      ],
    })
    await main().findByRole("heading", { name: "Items (2)" })
    act(() => {
      vi.advanceTimersByTime(61_000)
    })
    await search("nowhere")

    expect(
      await main().findByText("Loading assigned leads…"),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(main().queryByText("Loading roadmaps…")).not.toBeInTheDocument()
    })
    await act(async () => {
      leads.reject(new AppError("forbidden"))
      await leads.promise.catch(() => undefined)
    })
    const missing = await main().findByText("Couldn't load everything")
    expect(missing.closest("[role=status]")).toHaveTextContent(
      /Assigned leads$/,
    )
    expect(
      main().queryByRole("heading", { name: /^Nothing matches/ }),
    ).not.toBeInTheDocument()
  })

  it("stops naming the items once the roadmap they failed for has gone", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { search, reads } = await openSearch({
      listItemsOf: () => Promise.reject(new AppError("not-found")),
    })
    await main().findByRole("heading", { name: "Items (2)" })

    // Added, and retired again before its items were read.
    reads.roadmaps.mockResolvedValueOnce([
      APP,
      BOOKING,
      createTestRoadmap("new", "New roadmap", {
        savedRevision: 1,
        canEdit: false,
      }),
    ])
    const again = deferred<Roadmap[]>()
    reads.roadmaps.mockReturnValueOnce(again.promise)
    act(() => {
      vi.advanceTimersByTime(61_000)
    })
    await search("letters ")
    await main().findByText("Couldn't load everything")
    await act(async () => {
      again.resolve([APP, BOOKING])
      await again.promise
    })

    await waitFor(() => {
      expect(
        main().queryByText("Couldn't load everything"),
      ).not.toBeInTheDocument()
    })
    expect(reads.one).toHaveBeenCalledOnce()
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

  it("names the leads, too, and doesn't say nothing was found without them", async () => {
    await openSearch({
      path: "/dhcw/search?q=nowhere",
      assignments: [new AppError("forbidden")],
    })

    const missing = await main().findByText("Couldn't load everything")
    expect(missing.closest("[role=status]")).toHaveTextContent(
      /Assigned leads$/,
    )
    expect(
      main().queryByRole("heading", { name: /^Nothing matches/ }),
    ).not.toBeInTheDocument()
  })
})

describe("What is read, and when (S9, S10, S15)", () => {
  it("reads the items once, for the filters' numbers and every search", async () => {
    const { reads, search } = await openSearch({ path: "/dhcw/search" })

    expect(main().getByText(/^Find roadmaps and items/)).toBeInTheDocument()
    await search("letters")
    await main().findByRole("heading", { name: "Items (2)" })
    await search("text")
    await main().findByRole("heading", { name: "Items (1)" })
    expect(reads.all).toHaveBeenCalledOnce()
  })

  it("checks what it holds as other words are started, not at each letter", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    const { reads, user } = await openSearch()
    await main().findByRole("heading", { name: "Items (2)" })
    vi.setSystemTime(Date.now() + 61_000)

    await user.type(box(), " hospital")
    await main().findByRole("heading", { name: "Items (1)" })
    expect(reads.roadmaps).toHaveBeenCalledTimes(2)

    vi.setSystemTime(Date.now() + 61_000)
    await user.type(box(), " appointment")
    expect(reads.roadmaps).toHaveBeenCalledTimes(2)
    await user.type(box(), "{Enter}")
    await waitFor(() => {
      expect(reads.roadmaps).toHaveBeenCalledTimes(3)
    })
  })

  it("takes it in on going back from words that were only left in the box", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { user, router, reads, setListed, address } = await openSearch()
    await main().findByRole("heading", { name: "Items (2)" })
    await user.type(box(), " hospital")
    await user.click(main().getByRole("heading", { level: 1 }))
    await waitFor(() => {
      expect(address().search).toEqual({ q: "letters hospital" })
    })
    setListed({
      roadmaps: [{ ...APP, savedRevision: 2 }, BOOKING],
      items: { app: [LETTERS] },
    })
    await act(() => vi.advanceTimersByTimeAsync(61_000))
    expect(reads.roadmaps).toHaveBeenCalledOnce()

    act(() => {
      router.history.back()
    })

    await waitFor(() => {
      expect(results()).toContain("Roadmaps (1)")
    })
    await main().findByRole("heading", { name: "Items (1)" })
    expect(results()).not.toContain("Text reminders")
    expect(reads.roadmaps).toHaveBeenCalledTimes(2)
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

  it("takes it in, too, as the reader comes back to the browser tab", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    const { reads, setListed } = await openSearch()
    await main().findByRole("heading", { name: "Items (2)" })
    setListed({
      roadmaps: [{ ...APP, savedRevision: 2 }, BOOKING],
      items: { app: [item("More letters", 3)] },
    })

    vi.setSystemTime(Date.now() + 61_000)
    act(() => {
      window.dispatchEvent(new Event("visibilitychange"))
    })

    await main().findByRole("heading", { name: "More letters" })
    expect(reads.roadmaps).toHaveBeenCalledTimes(2)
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

  it("keeps the results, with the notice, when the session only expires, and carries on once it is back", async () => {
    const { user, authClient, search, reads } = await openSearch()
    await main().findByRole("heading", { name: "Items (2)" })

    act(() => {
      authClient.reportUnauthenticated()
    })
    expect(
      await main().findByText("Your session has expired"),
    ).toBeInTheDocument()
    expect(results()).toEqual(EVERYTHING)

    // Held, but not what was on screen: the session may have ended for good.
    await user.type(box(), " and")
    expect(results()).toEqual([])
    expect(box()).toHaveValue("letters and")
    expect(main().getByText("Your session has expired")).toBeInTheDocument()
    await user.type(box(), "{Backspace>4}")
    expect(results()).toEqual(EVERYTHING)
    await search("nowhere")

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
    const { authClient } = await openSearch({
      path: "/dhcw/search?q=nowhere",
      listAllItems: never,
    })
    await main().findByText("Loading items…")

    act(() => {
      authClient.reportUnauthenticated()
    })

    expect(
      await main().findByText("Your session has expired"),
    ).toBeInTheDocument()
    expect(
      main().queryByRole("heading", { name: /^Nothing matches/ }),
    ).not.toBeInTheDocument()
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
      vi.advanceTimersByTime(SETTLING_MS)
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

  it("is said once what is held has been checked, though that is shown meanwhile", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { search, reads } = await openSearch()
    await main().findByRole("heading", { name: "Items (2)" })
    const list = deferred<Roadmap[]>()
    reads.roadmaps.mockReturnValueOnce(list.promise)
    act(() => {
      vi.advanceTimersByTime(61_000)
    })
    const said = recordSayings()
    await search("text")
    expect(main().getByText("1 result")).toBeInTheDocument()
    // The check is on its way to the page first, and then time passes.
    await act(() => vi.advanceTimersByTimeAsync(10))
    await act(() => vi.advanceTimersByTimeAsync(SETTLING_MS * 2))
    expect(said.join()).not.toMatch(/result/)

    await act(async () => {
      list.resolve([APP, { ...BOOKING, title: { en: "Text booking", cy: "" } }])
      await list.promise
    })
    await waitFor(() => {
      expect(said).toContain("2 results for “text”.")
    })
    expect(said.join()).not.toMatch(/1 result/)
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
