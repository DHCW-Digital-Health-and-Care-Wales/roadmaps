import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { DESKTOP_WIDTH } from "@/lib/use-media-query"
import { connected } from "@/test/connected-state"
import { matchMediaQueries } from "@/test/media-query"
import { renderWithProviders } from "@/test/render-with-providers"

import { item, LETTERS, main, openSearch } from "../testing/open-search"

// The header's search (STY-320 S1, S2, S11, S12, S14). jsdom lays nothing out, so the box
// and the button that opens it are both here whatever the width; which of them shows is
// `tests/e2e/api/search.spec.ts`'s.

const header = () => within(screen.getByRole("banner"))
const box = () =>
  header().getByRole("searchbox", { name: "Search roadmaps, items and people" })
const opener = () => header().getByRole("button", { name: "Search" })

afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
})

describe("Searching from the header (S2)", () => {
  it("opens the results on Enter, empties the box, and leaves focus on the page", async () => {
    const { user, address } = await openSearch({ path: "/dhcw/families" })

    await user.type(box(), "  letters {Enter}")

    expect(
      await main().findByRole("heading", { name: "Items (2)" }),
    ).toBeInTheDocument()
    expect(address().pathname).toBe("/dhcw/search")
    expect(address().search).toEqual({ q: "letters" })
    expect(box()).toHaveValue("")
    expect(screen.getByRole("main")).toHaveFocus()
  })

  it.each(["", "  ", '""'])(
    "opens the page to filter, with no results, for %j, which looks for nothing (STY-322 S1)",
    async (typed) => {
      const { user, address } = await openSearch({ path: "/dhcw/families" })

      await user.type(box(), `${typed}{Enter}`)

      expect(
        await main().findByRole("button", { name: "Filters" }),
      ).toBeInTheDocument()
      expect(address()).toMatchObject({ pathname: "/dhcw/search", search: {} })
      expect(main().queryByRole("heading", { level: 2 })).toBeNull()
      expect(screen.getByRole("main")).toHaveFocus()
    },
  )

  it("starts afresh, without the filters of the search on screen", async () => {
    const { user, address } = await openSearch({
      path: "/dhcw/search?q=letters&in=later",
    })
    await main().findByRole("heading", { name: "Items (1)" })

    await user.type(box(), "text{Enter}")

    await main().findByRole("heading", { name: "Text reminders" })
    expect(address().search).toEqual({ q: "text" })
  })

  it("checks the reads again, and shows its words in the page's box, as the search on screen is asked for again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { user, reads } = await openSearch()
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
    const { user, router } = await openSearch({ path: "/dhcw" })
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

describe("The button that opens the box (S1)", () => {
  it("opens it with focus in it, and Escape empties it, then closes it back to the button", async () => {
    const { user } = await openSearch({ path: "/dhcw/families" })
    expect(opener()).toHaveAttribute("aria-expanded", "false")

    await user.click(opener())
    expect(opener()).toHaveAttribute("aria-expanded", "true")
    expect(box()).toHaveFocus()

    await user.keyboard("letters{Escape}")
    expect(box()).toHaveValue("")
    expect(opener()).toHaveAttribute("aria-expanded", "true")

    await user.keyboard("{Escape}")
    expect(opener()).toHaveAttribute("aria-expanded", "false")
    expect(opener()).toHaveFocus()
  })

  it("closes, keeping what was typed, as focus moves on into the page, and takes none back", async () => {
    const { user } = await openSearch({ path: "/dhcw/families" })
    await user.click(opener())
    await user.keyboard("letters")

    act(() => {
      screen.getByRole("main").focus()
    })

    expect(opener()).toHaveAttribute("aria-expanded", "false")
    expect(screen.getByRole("main")).toHaveFocus()
    await user.click(opener())
    expect(box()).toHaveValue("letters")
  })
})

describe("A result for what is already on screen (S6)", () => {
  const card = () =>
    main()
      .getByRole("heading", { level: 3, name: "Hospital letters" })
      .closest("li")

  it.each(["its own page", "a saved version opened from there"])(
    "goes to the item its page opened at again, chosen on %s",
    async (from) => {
      const { user, router, address } = await openSearch({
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

      await user.type(box(), "hospital{Enter}")
      await user.click(
        await main().findByRole("link", { name: "Hospital letters" }),
      )

      await waitFor(() => {
        expect(address().href).toBe(opened)
      })
      await waitFor(() => {
        expect(card()).toHaveFocus()
      })
    },
  )
})

describe("Another organisation or person (S11)", () => {
  const twoTenants = () => {
    const session = createTestApiSession()
    const [dhcw] = session.memberships
    if (!dhcw) throw new Error("No membership")
    return createTestApiSession({
      memberships: [
        dhcw,
        {
          ...dhcw,
          tenantId: "a1b2c3d4-0000-4000-8000-000000000099",
          tenantSlug: "cwm-aur",
          name: { en: "Cwm Aur", cy: "Cwm Aur" },
        },
      ],
    })
  }

  it("drops what was typed and every item held, on any page of the other organisation", async () => {
    const { user, router, queryClient } = await openSearch({
      render: { authState: apiConnected(twoTenants()) },
    })
    await main().findByRole("heading", { name: "Items (2)" })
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
  })

  it("drops what was typed as another person signs in", async () => {
    const { user, authClient } = await openSearch({ path: "/dhcw/families" })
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

    expect(header().queryByRole("searchbox")).not.toBeInTheDocument()
    expect(
      header().queryByRole("button", { name: "Search" }),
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
