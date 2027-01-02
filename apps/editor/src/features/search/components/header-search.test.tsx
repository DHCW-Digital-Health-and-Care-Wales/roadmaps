import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent, { type UserEvent } from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
  createTestApiSessionInTwo,
} from "@/domain/auth/testing/test-api-session"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { DESKTOP_WIDTH, WIDE_DESKTOP_WIDTH } from "@/lib/use-media-query"
import { connected } from "@/test/connected-state"
import { matchMediaQueries } from "@/test/media-query"
import { renderWithProviders } from "@/test/render-with-providers"

import { RECENT_SEARCHES_STORAGE_KEY } from "../recent-searches"
import {
  banner,
  headerBox as box,
  item,
  LETTERS,
  main,
  openSearch,
  row,
  SIAN,
} from "../testing/open-search"

// The header's search (STY-320 S1, S2, S11, S12, S14). jsdom lays nothing out: where the box
// and its list show is `tests/e2e/api/search.spec.ts`'s. What the list holds is
// `search-box.test.tsx`'s.

const opener = () => banner().getByRole("button", { name: "Search" })

const openWide = (options: Parameters<typeof openSearch>[0] = {}) => {
  matchMediaQueries(DESKTOP_WIDTH, WIDE_DESKTOP_WIDTH)
  return openSearch(options)
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
  sessionStorage.clear()
})

describe("Searching from the header (S2)", () => {
  it("opens the results on Enter, empties the box, and leaves focus on the page", async () => {
    const { user, address } = await openWide({ path: "/dhcw/families" })

    await user.type(box(), "  letters {Enter}")

    expect(
      await main().findByRole("heading", { name: "Items (2)" }),
    ).toBeInTheDocument()
    expect(address().pathname).toBe("/dhcw/search")
    expect(address().search).toEqual({ q: "letters" })
    expect(box()).toHaveValue("")
    expect(screen.getByRole("main")).toHaveFocus()
  })

  it("opens the page to filter, with no results, for nothing typed (STY-322 S1)", async () => {
    const { user, address } = await openWide({ path: "/dhcw/families" })

    await user.type(box(), "{Enter}")

    expect(
      await main().findByRole("heading", { name: "Filters" }),
    ).toBeInTheDocument()
    expect(address()).toMatchObject({ pathname: "/dhcw/search", search: {} })
    expect(main().queryByText(/result/)).toBeNull()
    expect(screen.getByRole("main")).toHaveFocus()
  })

  it("starts afresh, without the filters of the search on screen", async () => {
    const { user, address } = await openWide({
      path: "/dhcw/search?q=letters&in=later",
    })
    await main().findByRole("heading", { name: "Items (1)" })

    await user.type(box(), "text{Enter}")

    await main().findByRole("heading", { name: "Text reminders" })
    expect(address().search).toEqual({ q: "text" })
  })

  it("checks the reads again, and shows its words in the page's box, as the search on screen is asked for again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { user, reads } = await openWide()
    await main().findByRole("heading", { name: "Items (2)" })
    expect(reads.roadmaps).toHaveBeenCalledOnce()

    act(() => {
      vi.advanceTimersByTime(61_000)
    })
    const pageBox = main().getByRole("searchbox")
    await user.type(pageBox, " not sent")
    await user.type(box(), "letters{Enter}")

    await waitFor(() => {
      expect(reads.roadmaps).toHaveBeenCalledTimes(2)
    })
    expect(pageBox).toHaveValue("letters")
  })

  it("shows the last of several searches, and each again on going back", async () => {
    const { user, router } = await openWide({ path: "/dhcw" })
    await user.type(box(), "letters{Enter}")
    await user.type(box(), "text{Enter}")
    await main().findByRole("heading", { name: "Items (1)" })

    act(() => {
      router.history.back()
    })

    await main().findByRole("heading", { name: "Items (2)" })
    expect(main().getByRole("searchbox")).toHaveValue("letters")
  })
})

describe("The button that opens the box (S1, STY-323 S9)", () => {
  it("opens it with focus in it, and Escape closes it back to the button, keeping the words", async () => {
    const { user } = await openSearch({ path: "/dhcw/families" })
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument()

    await user.click(opener())
    expect(screen.getByRole("dialog", { name: "Search" })).toBeInTheDocument()
    expect(box()).toHaveFocus()

    await user.keyboard("letters{Escape}")
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(opener()).toHaveFocus()

    await user.keyboard("{Enter}")
    expect(box()).toHaveValue("letters")
    await user.click(screen.getByRole("button", { name: "Close" }))
    expect(opener()).toHaveFocus()
  })

  it.each([
    ["the results", "{Enter}", "/dhcw/search"],
    ["a row chosen", "{ArrowDown}{Enter}", "/dhcw/roadmaps/booking"],
  ])("closes onto %s, with focus on the page", async (_, keys, pathname) => {
    const { user, address } = await openSearch({ path: "/dhcw/families" })
    await user.click(opener())
    await user.keyboard("book")
    await row(/^Outpatient booking/)

    await user.keyboard(keys)

    await waitFor(() => {
      expect(address().pathname).toBe(pathname)
    })
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByRole("main")).toHaveFocus()
    })
  })
})

describe("The box over the page (STY-323 S9)", () => {
  it("closes as Back changes the page under it, with focus on that page and its words kept", async () => {
    const { user, router, address } = await openSearch({
      path: "/dhcw/families",
    })
    await act(() =>
      router.navigate({
        to: "/$tenantSlug/members",
        params: { tenantSlug: "dhcw" },
      }),
    )
    await user.click(opener())
    await user.keyboard("letters")

    act(() => {
      router.history.back()
    })

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    expect(address().pathname).toBe("/dhcw/families")
    await waitFor(() => {
      expect(screen.getByRole("main")).toHaveFocus()
    })
    await user.click(opener())
    expect(box()).toHaveValue("letters")
  })

  it("stays open as the page's own box, left for it, searches for what was typed there", async () => {
    const { user, address } = await openSearch({
      path: "/dhcw/search?q=letters",
    })
    await user.type(main().getByRole("searchbox"), " hospital")

    await user.keyboard("{Control>}k{/Control}")

    await waitFor(() => {
      expect(address().search).toEqual({ q: "letters hospital" })
    })
    expect(screen.getByRole("dialog", { name: "Search" })).toBeInTheDocument()
    expect(box()).toHaveFocus()
  })

  it("has no row chosen once it is emptied by keyboard", async () => {
    const { user, address } = await openSearch({ path: "/dhcw/families" })
    await user.click(opener())
    await user.keyboard("letters")
    await row(/^Hospital letters/)
    await user.keyboard("{ArrowDown}{Tab}")
    expect(screen.getByRole("button", { name: "Clear search" })).toHaveFocus()

    await user.keyboard("{Enter}")
    expect(box()).toHaveFocus()
    expect(box()).toHaveValue("")
    await user.keyboard("{Enter}")

    await waitFor(() => {
      expect(address().pathname).toBe("/dhcw/search")
    })
  })

  it("stays clear of a phone's keyboard, which covers the page without resizing it", async () => {
    const keyboard = Object.assign(new EventTarget(), {
      scale: 1,
      height: 640,
    })
    vi.stubGlobal("visualViewport", keyboard)
    const { user } = await openSearch()
    await user.click(opener())
    const height = () => screen.getByRole("dialog").style.maxHeight
    expect(height()).toBe("640px")

    act(() => {
      keyboard.height = 300
      keyboard.dispatchEvent(new Event("resize"))
    })
    expect(height()).toBe("300px")

    // Zoomed in, less of the page is in view with no keyboard up.
    act(() => {
      keyboard.scale = 2
      keyboard.dispatchEvent(new Event("resize"))
    })
    expect(height()).toBe("")
  })
})

describe("A result for what is already on screen (S6, STY-323 S2)", () => {
  const card = () =>
    main()
      .getByRole("heading", { level: 3, name: "Hospital letters" })
      .closest("li")
  const fromResults = async (user: UserEvent) => {
    await user.type(box(), "hospital{Enter}")
    await user.click(
      await main().findByRole("link", { name: "Hospital letters" }),
    )
  }
  const fromTheBox = async (user: UserEvent) => {
    await user.type(box(), "hospital")
    await user.click(await row(/^Hospital letters/))
  }

  it.each([
    ["the results", "its own page", fromResults],
    ["the results", "a saved version opened from there", fromResults],
    ["the box", "its own page", fromTheBox],
    ["the box", "a saved version opened from there", fromTheBox],
  ])(
    "goes to the item its page opened at again, chosen in %s on %s",
    async (_, from, choose) => {
      const { user, router, address } = await openWide({
        path: `/dhcw/roadmaps/app/items/${LETTERS.id ?? ""}`,
      })
      await waitFor(() => {
        expect(card()).toHaveFocus()
      })
      const opened = address().href
      if (from !== "its own page") {
        await act(() =>
          router.navigate({
            to: "/$tenantSlug/roadmaps/$roadmapId/snapshots/$snapshotId",
            params: {
              tenantSlug: "dhcw",
              roadmapId: "app",
              snapshotId: "019b0000-0000-7000-8000-000000001001",
            },
          }),
        )
      }

      await choose(user)

      await waitFor(() => {
        expect(address().href).toBe(opened)
      })
      await waitFor(() => {
        expect(card()).toHaveFocus()
      })
    },
  )

  it("goes to it each time it is chosen, with one step back to where the reader was", async () => {
    const { user, router, address } = await openWide({ path: "/dhcw/families" })
    await fromTheBox(user)
    await waitFor(() => {
      expect(card()).toHaveFocus()
    })

    await fromTheBox(user)
    await waitFor(() => {
      expect(card()).toHaveFocus()
    })

    act(() => {
      router.history.back()
    })
    await waitFor(() => {
      expect(address().pathname).toBe("/dhcw/families")
    })
  })

  it("goes to a person each time they are chosen, with one step back to where the reader was (STY-327 S1)", async () => {
    const { user, router, address } = await openWide({ path: "/dhcw/families" })
    const person = () => main().getByText(SIAN.displayName).closest("li")
    const choose = async () => {
      await user.type(box(), "sian")
      await user.click(await row(/^Siân Letters/))
      await waitFor(() => {
        expect(person()).toHaveFocus()
      })
      expect(address().pathname).toBe(`/dhcw/members/${SIAN.personId}`)
    }
    await choose()
    await choose()

    act(() => {
      router.history.back()
    })
    await waitFor(() => {
      expect(address().pathname).toBe("/dhcw/families")
    })
  })

  it("goes back from a saved version to where the reader was, not to the item again", async () => {
    const { user, router } = await openWide({ path: "/dhcw/families" })
    await fromTheBox(user)
    await waitFor(() => {
      expect(card()).toHaveFocus()
    })
    await act(() =>
      router.navigate({
        to: "/$tenantSlug/roadmaps/$roadmapId/snapshots/$snapshotId",
        params: {
          tenantSlug: "dhcw",
          roadmapId: "app",
          snapshotId: "019b0000-0000-7000-8000-000000001001",
        },
      }),
    )

    act(() => {
      router.history.back()
    })

    await waitFor(() => {
      expect(
        main().getByRole("heading", { level: 1, name: "NHS Wales App" }),
      ).toHaveFocus()
    })
  })
})

describe("Another organisation or person (S11)", () => {
  it("drops what was typed, every item held and the searches made, on any page of the other organisation", async () => {
    const { user, router, queryClient } = await openWide({
      render: { authState: apiConnected(createTestApiSessionInTwo()) },
    })
    await main().findByRole("heading", { name: "Items (2)" })
    await user.type(box(), "letters{Enter}")
    expect(sessionStorage.getItem(RECENT_SEARCHES_STORAGE_KEY)).not.toBeNull()
    await user.type(box(), "half typed")

    await act(() =>
      router.navigate({
        to: "/$tenantSlug/families",
        params: { tenantSlug: "cwm-aur" },
      }),
    )

    await waitFor(() => {
      expect(box()).toHaveValue("")
    })
    expect(
      queryClient
        .getQueryCache()
        .getAll()
        .filter(({ queryKey }) => queryKey.includes("search")),
    ).toEqual([])
    expect(sessionStorage.getItem(RECENT_SEARCHES_STORAGE_KEY)).toBeNull()
  })

  it("drops what was typed as another person signs in", async () => {
    const { user, authClient } = await openWide({ path: "/dhcw/families" })
    await user.type(box(), "half typed")

    act(() => {
      authClient.setState(
        apiConnected(
          createTestApiSession({
            personId: "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f99",
          }),
        ),
      )
    })

    expect(box()).toHaveValue("")
  })
})

describe("The sidebar's filter that finds nothing (S12)", () => {
  it("offers to search everything for the same words, and checks the reads if they are on screen", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    matchMediaQueries(DESKTOP_WIDTH)
    const { user, address, reads } = await openSearch({
      path: "/dhcw/families",
      items: { app: [item("Appointment letters", 1)] },
    })
    const navigation = within(
      screen.getByRole("navigation", { name: "Roadmaps" }),
    )
    await user.type(
      await navigation.findByRole("searchbox", { name: "Filter roadmaps" }),
      "appointment ",
    )

    const offer = await navigation.findByRole("link", {
      name: "Search everything for “appointment”",
    })
    await user.click(offer)

    await main().findByRole("heading", { name: "Appointment letters" })
    expect(address().search).toEqual({ q: "appointment" })

    const before = reads.roadmaps.mock.calls.length
    act(() => {
      vi.advanceTimersByTime(61_000)
    })
    await user.click(offer)
    await waitFor(() => {
      expect(reads.roadmaps).toHaveBeenCalledTimes(before + 1)
    })
  })
})

describe("Google Sheets mode (S14)", () => {
  it("has no search in its header, and its filter offers none", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const user = userEvent.setup()
    await renderWithProviders({
      authState: connected,
      roadmaps: [createTestRoadmap("producta", "Product A")],
    })

    expect(banner().queryByRole("combobox")).not.toBeInTheDocument()
    expect(
      banner().queryByRole("button", { name: "Search" }),
    ).not.toBeInTheDocument()

    await user.type(
      await screen.findByRole("searchbox", { name: "Filter roadmaps" }),
      "nowhere",
    )
    await screen.findByText("No roadmaps match the filter “nowhere”")
    expect(
      screen.queryByRole("link", { name: /^Search everything/ }),
    ).not.toBeInTheDocument()
  })
})
