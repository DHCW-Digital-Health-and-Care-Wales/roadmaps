import { act, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { TEST_ORGANISATIONS } from "@/domain/roadmap/testing/test-organisations"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import type { ItemsAtRevision } from "@/domain/roadmap/organisation-items-repository"
import { recordSayings } from "@/features/roadmaps/testing/record-sayings"
import { AppError } from "@/lib/errors"
import { DESKTOP_WIDTH, WIDE_DESKTOP_WIDTH } from "@/lib/use-media-query"
import { deferred } from "@/test/deferred"
import { matchMediaQueries } from "@/test/media-query"

import {
  readRecentSearches,
  RECENT_SEARCHES_STORAGE_KEY,
  rememberSearch,
} from "../recent-searches"
import {
  APP,
  banner,
  headerBox,
  item,
  LETTERS,
  main,
  marked,
  openSearch,
  row,
  rows,
  SIAN,
  TEXTS,
} from "../testing/open-search"

// What the header's box lists (STY-323): before anything is typed, and then. The box itself
// is `header-search.test.tsx`'s, and how a phone shows it `tests/e2e/api/search.spec.ts`'s.

const READER = {
  personId: createTestApiSession().personId,
  tenantSlug: "dhcw",
}

const open = (options: Parameters<typeof openSearch>[0] = {}) => {
  matchMediaQueries(DESKTOP_WIDTH, WIDE_DESKTOP_WIDTH)
  return openSearch({ path: "/dhcw/families", ...options })
}

/** Each group's name, then its rows. */
const groups = () =>
  screen.getAllByRole("group").flatMap((group) => {
    const label = group.getAttribute("aria-labelledby") ?? ""
    return [
      document.getElementById(label)?.textContent,
      within(group)
        .getAllByRole("option")
        .map(({ textContent }) => textContent),
    ]
  })

const chosen = () =>
  document.getElementById(
    headerBox().getAttribute("aria-activedescendant") ?? "none",
  )?.textContent

const PAGES = [
  "All roadmaps",
  "Families, categories and organisations",
  "Members",
]

afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
  sessionStorage.clear()
})

describe("Before anything is typed (S4)", () => {
  const led = [
    createTestRoadmap("screening", "Screening"),
    createTestRoadmap("letters", "GP letters"),
  ]
  const assignments = [
    {
      assignments: led.map(({ itemsLocation }) => ({
        roadmapLocation: itemsLocation,
        personId: READER.personId,
        displayName: "Alex Lead",
      })),
      assignableMembers: null,
    },
  ]

  it("offers the last three searches, the reader's roadmaps by title and the pages, and goes to each", async () => {
    for (const typed of ["one", "two", "tag:x three", "four"]) {
      rememberSearch(READER, typed)
    }
    const { user, address } = await open({
      roadmaps: [APP, ...led],
      assignments,
    })

    await user.click(headerBox())

    await row(/^GP letters/)
    expect(groups()).toEqual([
      "Recent searches",
      ["four", "tag:x three", "two"],
      "Roadmaps assigned to you",
      ["GP letters", "Screening"],
      "Go to",
      PAGES,
    ])

    await user.click(await row(/^tag:x three/))
    await waitFor(() => {
      expect(address().search).toEqual({ q: "tag:x three" })
    })
    expect(readRecentSearches(READER)).toEqual(["tag:x three", "four", "two"])

    await user.click(headerBox())
    await user.click(await row(/^Screening/))
    await waitFor(() => {
      expect(address().pathname).toBe("/dhcw/roadmaps/screening")
    })

    await user.click(headerBox())
    await user.keyboard("{ArrowUp}")
    expect(chosen()).toBe("Members")
    await user.keyboard("{Enter}")
    await waitFor(() => {
      expect(address().pathname).toBe("/dhcw/members")
    })
    expect(readRecentSearches(READER)).toEqual(["tag:x three", "four", "two"])
  })

  it("leaves out a group with nothing in it, as for a Viewer", async () => {
    const { user } = await open()

    await user.click(headerBox())

    expect(groups()).toEqual(["Go to", PAGES])
  })

  it("reads no items however it is used, until the first letter (S6)", async () => {
    rememberSearch(READER, "one")
    const { user, reads } = await open({
      roadmaps: [APP, ...led],
      assignments,
    })

    await user.click(headerBox())
    await user.hover(await row(/^GP letters/))
    await user.keyboard("{ArrowDown}{ArrowDown}{Escape}{ArrowDown}")
    await user.keyboard('   {Backspace}"')
    await user.click(main().getByRole("heading", { level: 1 }))
    await user.click(headerBox())
    expect(rows()).toContain("one")
    expect(reads.all).not.toHaveBeenCalled()

    await user.keyboard("{Backspace}l")
    await waitFor(() => {
      expect(reads.all).toHaveBeenCalledOnce()
    })
    await user.keyboard("etters")
    await row(/^See all results \(4\)/)
    expect(reads.all).toHaveBeenCalledOnce()
  })

  it("names the pages in Welsh", async () => {
    const { user } = await open({ render: { language: "cy" } })

    await user.click(screen.getByRole("combobox"))

    expect(groups()).toEqual([
      "Mynd i",
      ["Pob map trywydd", "Teuluoedd, categorïau a sefydliadau", "Aelodau"],
    ])
  })
})

describe("As the member types (S1)", () => {
  it("lists the first of each kind by the results page's order, with the pages named, and counts the rest", async () => {
    const many = Array.from({ length: 7 }, (_, at) =>
      item(`Letter ${String(at + 1)}`, at + 1),
    )
    const { user, address } = await open({
      roadmaps: [
        APP,
        ...["A", "B", "C", "D"].map((name) =>
          createTestRoadmap(name, `${name} letters`),
        ),
      ],
      items: { app: many },
    })

    await user.type(headerBox(), "letter")

    await row(/^See all results \(12\)/)
    expect(groups()).toEqual([
      "Roadmaps",
      ["A letters", "B letters", "C letters"],
      "Items",
      many.slice(0, 5).map(({ title }) => `${title.en}NHS Wales App · Now`),
      "People",
      ["Siân LettersViewer"],
    ])
    expect(marked(await row(/^A letters/))).toEqual(["letter"])

    await user.click(await row(/^See all/))
    await main().findByRole("heading", { name: "Items (7)" })
    expect(address().search).toEqual({ q: "letter" })
    expect(headerBox()).toHaveValue("")
    expect(rows()).toEqual([])
    expect(readRecentSearches(READER)).toEqual(["letter"])
  })

  it("says why each was found, and what isn't public, in a line", async () => {
    const { user } = await open()

    await user.type(headerBox(), "letters")

    await row(/^See all results \(4\)/)
    expect(groups()).toEqual([
      "Roadmaps",
      [
        "Outpatient bookingNot published · Service description: Sends letters to patients",
      ],
      "Items",
      [
        "Hospital lettersNHS Wales App · Later",
        "Text remindersNHS Wales App · Not doing · Description: In place of letters",
      ],
      "People",
      ["Siân LettersViewer"],
    ])
  })

  it("finds by typed filters, and keeps them under their own keys once all its names are read", async () => {
    const { user, address } = await open()

    await user.type(headerBox(), "in:later letters")
    await row(/^See all results \(1\)/)
    expect(rows()).toEqual([
      "Hospital lettersNHS Wales App · Later",
      "See all results (1)",
    ])
    await user.click(await row(/^See all/))

    await waitFor(() => {
      expect(address().search).toEqual({ q: "letters", in: "later" })
    })
  })

  it("finds a page by part of its name, in either language (S4)", async () => {
    const { user, address } = await open()

    await user.type(headerBox(), "aelod")
    const members = await row(/^Members/)
    expect(members).toHaveTextContent("MembersAelodau")
    expect(marked(members)).toEqual(["Aelod"])
    expect(
      within(members).getByText(/Aelod/).closest("[lang]"),
    ).toHaveAttribute("lang", "cy")
    await waitFor(() => {
      expect(rows()).toEqual(["MembersAelodau"])
    })
    expect(screen.queryByText(/^Nothing matches/)).not.toBeInTheDocument()

    await user.clear(headerBox())
    await user.type(headerBox(), "memb{ArrowDown}{Enter}")
    await waitFor(() => {
      expect(address().pathname).toBe("/dhcw/members")
    })
    expect(readRecentSearches(READER)).toEqual([])
  })

  it("offers up to two filters above the items, which open the results filtered (S8)", async () => {
    const tags = ["Cyber safety", "Cyber security", "Cyber skills"].map(
      (en, at) => ({ id: `tag-${String(at)}`, en, cy: "" }),
    )
    const { user, address } = await open({
      items: { app: [{ ...item("Cyber training", 1), tags }] },
      lists: { tags },
    })

    await user.type(headerBox(), "cyber")

    await row(/^See all results \(1\)/)
    await waitFor(() => {
      expect(groups().slice(0, 3)).toEqual([
        "Filter by",
        ["Tag: Cyber safety (1)", "Tag: Cyber security (1)"],
        "Items",
      ])
    })
    await user.click(await row(/^Tag: Cyber security/))
    await waitFor(() => {
      expect(address()).toMatchObject({
        pathname: "/dhcw/search",
        search: { tag: "tag-1" },
      })
    })
  })

  it("says that nothing matches only once everything is read", async () => {
    const answer = deferred<Map<string, ItemsAtRevision>>()
    const { user } = await open({ listAllItems: () => answer.promise })

    await user.type(headerBox(), "zebra")

    await screen.findByText("Loading items…")
    expect(rows()).toEqual(["See all results"])
    expect(screen.queryByText(/^Nothing matches/)).not.toBeInTheDocument()
    await act(async () => {
      answer.resolve(new Map())
      await answer.promise
    })
    // Shown at once, but said only once typing pauses (S9).
    expect(
      (await screen.findByText("Nothing matches “zebra”")).closest(
        "[role=status], [aria-live]",
      ),
    ).toBeNull()
    expect(screen.queryByText(/^Loading/)).not.toBeInTheDocument()
    expect(rows()).toEqual([])
  })
})

describe("Loading and failures (S7)", () => {
  it("shows what it has, and names what is loading and then what couldn't be, with no total", async () => {
    const answer = deferred<Map<string, ItemsAtRevision>>()
    const { user } = await open({
      listAllItems: () => answer.promise,
      members: () => Promise.reject(new AppError("forbidden")),
    })

    await user.type(headerBox(), "nhs")
    await row(/^NHS Wales App/)
    expect(screen.getByText("Loading items…")).toBeInTheDocument()
    expect(rows()).toContain("See all results")

    await act(async () => {
      answer.reject(new AppError("forbidden"))
      await answer.promise.catch(() => undefined)
    })
    expect(
      await screen.findByText(
        "Couldn't load: Items, People. Some results may be missing or out of date.",
      ),
    ).toBeInTheDocument()
    expect(rows()[0]).toMatch(/^NHS Wales App/)
  })

  it("keeps what it has found once the session ends, and runs no other search", async () => {
    const { user, authClient } = await open()
    await user.type(headerBox(), "hospital")
    await row(/^Hospital letters/)

    act(() => {
      authClient.reportUnauthenticated()
    })
    expect(await row(/^Hospital letters/)).toBeInTheDocument()

    await user.keyboard(" members")
    await waitFor(() => {
      expect(rows()).toEqual([])
    })
    expect(
      screen.getByText("Your session has expired. Sign in again to search."),
    ).toBeInTheDocument()

    await user.clear(headerBox())
    expect(groups()).toEqual(["Go to", PAGES])
  })

  it("goes back to the places to go as the box is emptied mid-read", async () => {
    const answer = deferred<Map<string, ItemsAtRevision>>()
    const { user } = await open({ listAllItems: () => answer.promise })
    await user.type(headerBox(), "nhs")
    await row(/^NHS Wales App/)

    await user.click(banner().getByRole("button", { name: "Clear search" }))

    expect(groups()).toEqual(["Go to", PAGES])
    expect(headerBox()).toHaveFocus()
    await act(async () => {
      answer.resolve(new Map())
      await answer.promise
    })
    expect(groups()).toEqual(["Go to", PAGES])
  })
})

describe("With the keyboard (S2)", () => {
  it("chooses with the arrow keys, closes at Escape with the words kept, and starts with none chosen", async () => {
    const { user, address } = await open()
    await user.type(headerBox(), "letters")
    await row(/^See all results \(4\)/)
    expect(chosen()).toBeUndefined()

    await user.keyboard("{ArrowDown}{ArrowDown}")
    expect(chosen()).toMatch(/^Hospital letters/)
    await user.keyboard("{Escape}")
    expect(rows()).toEqual([])
    expect(headerBox()).toHaveValue("letters")
    expect(headerBox()).toHaveFocus()
    expect(headerBox()).toHaveAttribute("aria-expanded", "false")

    await user.keyboard("{ArrowDown}")
    await row(/^Hospital letters/)
    expect(chosen()).toBeUndefined()

    await user.keyboard("{ArrowDown}")
    expect(chosen()).toMatch(/^Outpatient booking/)
    await user.keyboard(" ")
    expect(chosen()).toBeUndefined()
    await user.keyboard("{Enter}")
    await main().findByRole("heading", { name: "Items (2)" })
    expect(address().search).toEqual({ q: "letters" })
  })

  it("keeps the row chosen as others arrive above it, so that Enter opens it", async () => {
    const answer = deferred<Map<string, ItemsAtRevision>>()
    const { user, address } = await open({
      listAllItems: () => answer.promise,
    })
    await user.type(headerBox(), "letters")
    await row(/^Siân Letters/)
    await user.keyboard("{ArrowDown}{ArrowDown}")
    expect(chosen()).toMatch(/^Siân Letters/)

    await act(async () => {
      answer.resolve(
        new Map([["app", { revision: 1, items: [LETTERS, TEXTS] }]]),
      )
      await answer.promise
    })
    await row(/^Hospital letters/)
    expect(chosen()).toMatch(/^Siân Letters/)

    await user.keyboard("{Enter}")
    await waitFor(() => {
      expect(address().pathname).toBe(`/dhcw/members/${SIAN.personId}`)
    })
  })

  it("opens the last of many rows that came at once", async () => {
    const { user, address } = await open()
    await user.type(headerBox(), "a")
    await row(/^See all results \(/)

    await user.keyboard("{ArrowUp}")
    expect(chosen()).toMatch(/^See all results/)
    await user.keyboard("{Enter}")
    await waitFor(() => {
      expect(address()).toMatchObject({
        pathname: "/dhcw/search",
        search: { q: "a" },
      })
    })
  })

  it("closes as focus moves on, and as the page is pressed, but not for its own headings", async () => {
    const { user } = await open()
    await user.type(headerBox(), "letters")
    await row(/^Hospital letters/)

    await user.click(screen.getByText("People"))
    expect(rows()).not.toEqual([])
    expect(headerBox()).toHaveFocus()

    await user.tab()
    expect(banner().getByRole("button", { name: "Clear search" })).toHaveFocus()
    await user.tab()
    expect(rows()).toEqual([])

    await user.click(headerBox())
    await row(/^Hospital letters/)
    await user.click(main().getByRole("heading", { level: 1 }))
    expect(rows()).toEqual([])
    expect(headerBox()).toHaveValue("letters")
  })

  it("stays as it is for a row opened in another tab", async () => {
    const { user, address } = await open()
    await user.type(headerBox(), "hospital")

    await user.keyboard("{Control>}")
    await user.click(await row(/^Hospital letters/))
    await user.keyboard("{/Control}")

    expect(address().pathname).toBe("/dhcw/families")
    expect(rows()).not.toEqual([])
    expect(readRecentSearches(READER)).toEqual([])
  })
})

describe("With a screen reader (S9)", () => {
  it("says how many results there are once typing pauses, and the pages found", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { user } = await open()
    const sayings = recordSayings()

    await user.type(headerBox(), "letters")
    await waitFor(() => {
      expect(sayings).toContain("4 results for “letters”.")
    })
    await user.clear(headerBox())
    await user.type(headerBox(), "aelod")
    await waitFor(() => {
      expect(sayings).toContain("Pages to go to: 1.")
    })
    expect(sayings.join()).not.toContain("Nothing matches")
  })

  it("says that there are filters to choose, not that nothing matches, where only a filter is found (S8)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { user } = await open({
      items: {
        app: [item("Staff training", 1, { organisationIds: ["cavuhb"] })],
      },
      lists: { organisations: TEST_ORGANISATIONS },
    })
    const sayings = recordSayings()

    await user.type(headerBox(), "cardiff")
    await waitFor(() => {
      expect(sayings).toContain("Filters to choose: 1.")
    })
    expect(rows()).toEqual([expect.stringMatching(/^Who it's for: .*\(1\)$/)])
    expect(sayings.join()).not.toContain("Nothing matches")
    expect(screen.queryByText(/^Nothing matches/)).not.toBeInTheDocument()
  })
})

describe("The searches made in this tab (S4, S5)", () => {
  it("holds those made in the header, on the results page and from the sidebar, and not one a link opens", async () => {
    const { user } = await open({ path: "/dhcw/search?q=linked" })
    await user.type(headerBox(), "first{Enter}")
    const box = main().getByRole("searchbox")
    await user.clear(box)
    await user.type(box, "second{Enter}")
    await user.type(box, " left")
    await user.tab()
    const sidebar = within(screen.getByRole("navigation", { name: "Roadmaps" }))
    await user.type(
      await sidebar.findByRole("searchbox", { name: "Filter roadmaps" }),
      "third",
    )
    await user.click(
      await sidebar.findByRole("link", { name: /^Search everything/ }),
    )

    expect(readRecentSearches(READER)).toEqual(["third", "second", "first"])
  })

  it("goes, with the list open, as another person signs in", async () => {
    rememberSearch(READER, "private")
    const { user, authClient } = await open()
    await user.click(headerBox())
    await row(/^private/)

    act(() => {
      authClient.setState(
        apiConnected(
          createTestApiSession({
            personId: "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f99",
          }),
        ),
      )
    })

    expect(screen.queryByText("private")).not.toBeInTheDocument()
    expect(sessionStorage.getItem(RECENT_SEARCHES_STORAGE_KEY)).toBeNull()
  })
})
