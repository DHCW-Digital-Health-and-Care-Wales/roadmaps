import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest"

import { COMPARISON_VIEW_STORAGE_KEY } from "../comparison/use-comparison-view"
import { REDUCED_MOTION } from "@/lib/use-media-query"
import { matchMediaQueries } from "@/test/media-query"
import { giveRoom } from "@/test/stub-layout"
import {
  card,
  COMPARISON_PATH,
  DRAFT,
  findBanner,
  item,
  loaded,
  main,
  orderOn,
  PUBLISHED,
  renderPage,
  section,
} from "../testing/comparison-page"

afterEach(() => {
  vi.restoreAllMocks()
})

describe("Before and after (STY-280)", () => {
  const WIDE = 900
  const NARROW = 600

  afterEach(() => {
    localStorage.clear()
  })

  const button = (name: string | RegExp) => main().getByRole("button", { name })
  const side = (row: ReturnType<typeof card>, name: "Older" | "Newer") =>
    row.getByRole("group", { name: `${name} version` })

  it("puts each change's two versions in one row, with what one of them lacks said (S2)", async () => {
    giveRoom(WIDE)
    const user = userEvent.setup()
    await renderPage()
    await findBanner()
    await user.click(button("Before and after"))

    const edited = card(/Bookings/)
    expect(side(edited, "Older")).toHaveTextContent(
      "BookingsEditedDescriptionBook removed: online end of change",
    )
    expect(side(edited, "Newer")).toHaveTextContent(
      /EditedDescriptionBook added: by phone end of change/,
    )
    expect(side(card(/Tests/), "Older")).toHaveTextContent(
      /^Not in this version$/,
    )
    expect(side(card(/Tests/), "Newer")).toHaveTextContent("Added")
    expect(side(card(/Letters/), "Older")).toHaveTextContent("Removed")
    expect(side(card(/Letters/), "Newer")).toHaveTextContent(
      /^Not in this version$/,
    )
    expect(side(card(/Records/), "Older")).toHaveTextContent("Was in Next")
    expect(side(card(/Records/), "Newer")).toHaveTextContent("Moved from Next")

    // Where it left, its older words again, and where it went, in no row of its own.
    const next = section("Next, 2 items")
    expect(next.getByText("Records").closest("article")).toBeNull()
    expect(next.getAllByText("Moved to Now")).toHaveLength(2)

    const now = section("Now, 3 items")
    expect(now.getByText("Now, 3 items", { selector: "p *" })).toBeVisible()
    expect(orderOn("21 January 2027")).toEqual(["Referrals", "Bookings"])
    expect(orderOn("18 March 2027")).toEqual(["Bookings", "Referrals"])
    expect(main().getAllByText("Order changed")).toHaveLength(2)
  })

  it("keeps the panels of what is the same as they were, whichever view opened them (S3)", async () => {
    giveRoom(WIDE)
    const user = userEvent.setup()
    const described = (placement: "now" | "next") =>
      item("Records", placement, { en: "See your record", cy: "" })
    const reminders = item("Reminders", "next")
    await renderPage({
      published: loaded({
        ...PUBLISHED,
        items: [described("next"), reminders],
      }),
      draft: loaded({ ...DRAFT, items: [described("now"), reminders] }),
    })
    await findBanner()
    const open = (name: string) =>
      button(name).getAttribute("aria-expanded") === "true"
    await user.click(card(/Records/).getByRole("button", { name: /the same/ }))
    await user.click(button("1 item the same"))

    await user.click(button("Before and after"))
    expect(open("1 item the same")).toBe(true)
    expect(open("Product details the same")).toBe(false)
    expect(
      main().queryByRole("button", { name: /fields? the same/ }),
    ).toBeNull()

    await user.click(button("Show what's the same"))
    await user.click(button("Hide what's the same"))
    await user.click(button("Marked up"))
    expect(open("1 item the same")).toBe(false)
    expect(
      card(/Records/).getByRole("button", { name: /the same/ }),
    ).toHaveAttribute("aria-expanded", "true")
  })

  it("opens in the view last chosen, and never puts it in the address (S7)", async () => {
    giveRoom(WIDE)
    const user = userEvent.setup()
    const first = await renderPage()
    await findBanner()
    expect(button("Marked up")).toHaveAttribute("aria-pressed", "true")
    await user.click(button("Before and after"))
    expect(first.router.state.location.href).toBe(COMPARISON_PATH)
    first.unmount()

    await renderPage()
    await findBanner()
    expect(button("Before and after")).toHaveAttribute("aria-pressed", "true")
    expect(main().getAllByText("Older version").length).toBeGreaterThan(0)
  })

  it("has History once for each item and the product details, and keeps the reader's focus in another layout (S6, S8)", async () => {
    localStorage.setItem(COMPARISON_VIEW_STORAGE_KEY, "before-and-after")
    const resize = giveRoom(WIDE)
    const user = userEvent.setup()
    await renderPage()
    await findBanner()
    await user.click(button("Show what's the same"))
    expect(
      main()
        .getAllByRole("button", { name: /^History of/ })
        .map(({ textContent }) => textContent),
    ).toEqual([
      "History of the product details",
      "History of Bookings",
      "History of Referrals",
      "History of Letters",
      "History of Records",
      "History of Reminders",
      "History of Tests",
    ])
    expect(side(card(/Records/), "Newer")).toContainElement(
      button("History of Records"),
    )
    expect(side(card(/Letters/), "Older")).toContainElement(
      button("History of Letters"),
    )

    // Its button is drawn again under the open panel.
    await user.click(button("History of Records"))
    const done = await screen.findByRole("button", { name: "Done" })
    resize(NARROW)
    await user.click(done)
    await waitFor(() => {
      expect(button("History of Records")).toHaveFocus()
    })
    resize(WIDE)
    expect(button("History of Records")).toHaveFocus()
    expect(side(card(/Records/), "Newer")).toContainElement(
      button("History of Records"),
    )
  })

  it("keeps focus on a panel in another layout, or on the change whose button is gone from it (S6)", async () => {
    localStorage.setItem(COMPARISON_VIEW_STORAGE_KEY, "before-and-after")
    const resize = giveRoom(NARROW)
    await renderPage({
      published: loaded({
        ...PUBLISHED,
        items: [
          item("Records", "next", { en: "See your record", cy: "" }),
          item("Reminders", "next"),
        ],
      }),
      draft: loaded({
        ...DRAFT,
        items: [
          item("Records", "now", { en: "See your record", cy: "" }),
          item("Reminders", "next"),
        ],
      }),
    })
    await findBanner()
    act(() => {
      button("1 item the same").focus()
    })
    resize(WIDE)
    expect(button("1 item the same")).toHaveFocus()

    resize(NARROW)
    act(() => {
      card(/Records/)
        .getByRole("button", { name: /^Show older/ })
        .focus()
    })
    resize(WIDE)
    expect(main().getByRole("article", { name: "Records" })).toHaveFocus()
  })

  it("shows an English-only item to a Welsh reader on both sides (S6)", async () => {
    localStorage.setItem(COMPARISON_VIEW_STORAGE_KEY, "before-and-after")
    giveRoom(WIDE)
    const moved = (placement: "now" | "next") =>
      item("Records", placement, { en: "See your record", cy: "" })
    await renderPage({
      language: "cy",
      published: loaded({ ...PUBLISHED, items: [moved("next")] }),
      draft: loaded({ ...DRAFT, items: [moved("now")] }),
    })
    await main().findByRole("region", { name: "Adolygu'r newidiadau" })
    const row = card(/Records/)
    for (const name of ["Fersiwn hŷn", "Fersiwn fwy newydd"]) {
      const words = within(row.getByRole("group", { name }))
      expect(words.getByText("Disgrifiad")).toBeVisible()
      expect(words.getByText("See your record")).toHaveAttribute("lang", "en")
    }
    expect(row.getByText("Roedd o dan Nesaf")).toBeVisible()
    expect(main().getAllByText("Symudwyd i Nawr")).toHaveLength(2)
  })

  describe("on cards that turn over, where two don't fit (STY-290)", () => {
    beforeEach(() => {
      // jsdom has no animations.
      matchMediaQueries(REDUCED_MOTION)
      localStorage.setItem(COMPARISON_VIEW_STORAGE_KEY, "before-and-after")
    })

    /** The words up on `part` of a card: both its sides are in it, one of them hidden. */
    const wordsUp = (part: Element) => {
      const copy = part.cloneNode(true) as Element
      for (const away of copy.querySelectorAll("[aria-hidden=true]")) {
        away.remove()
      }
      return copy.textContent
    }
    const article = (name: string) => main().getByRole("article", { name })

    const described = (words: string, cy = "") => ({ en: words, cy })
    const DESCRIBED = {
      published: loaded({
        ...PUBLISHED,
        items: [
          item("Bookings", "now", described("Book online")),
          item("Letters", "now"),
          item("Records", "next"),
        ],
      }),
      draft: loaded({
        ...DRAFT,
        items: [
          item("Bookings", "now", described("Book by phone", "Archebu")),
          item("Records", "now"),
        ],
      }),
    }

    it("shows each item once, turning to its older words and back, with focus kept (S4, S5, S8)", async () => {
      giveRoom(NARROW)
      const user = userEvent.setup()
      await renderPage(DESCRIBED)
      await findBanner()
      expect(
        main()
          .getAllByRole("article")
          .map((article) => within(article).getByRole("heading").textContent),
      ).toEqual(["Bookings", "Letters", "Records"])

      const bookings = card(/Bookings/)
      const name = "Show older version of Bookings"
      const turn = bookings.getByRole("button", { name })
      const fields = () => bookings.getAllByRole("definition").map(wordsUp)
      expect(wordsUp(article("Bookings"))).toMatch(
        /^Newer version18 March 2027/,
      )
      expect(fields()).toEqual([
        "Book added: by phone end of change",
        "added: Archebu end of change",
      ])

      await user.click(turn)
      expect(turn).toHaveFocus()
      expect(turn).toHaveAccessibleName("Show newer version of Bookings")
      expect(fields()).toEqual([
        "Book removed: online end of change",
        "Not filled in",
      ])
      expect(bookings.getByRole("status")).toHaveTextContent(
        "Older version, 21 January 2027",
      )
      expect(
        bookings.getAllByRole("button", { name: "History of Bookings" }),
      ).toHaveLength(1)
      await user.keyboard("{Enter}")
      expect(turn).toHaveAccessibleName(name)

      const letters = card(/Letters/)
      expect(wordsUp(article("Letters"))).toMatch(
        /^Older version21 January 2027Only in this version/,
      )
      expect(letters.queryByRole("button", { name: /^Show / })).toBeNull()

      expect(wordsUp(article("Records"))).toContain("Moved from Next")
      await user.click(card(/Records/).getByRole("button", { name: /^Show/ }))
      expect(wordsUp(article("Records"))).toContain("Was in Next")
    })

    it("turns for a press anywhere on the card but a control, and not for a second click, which selects (S4, S5)", async () => {
      giveRoom(NARROW)
      const user = userEvent.setup()
      await renderPage()
      await findBanner()
      const turn = () => card(/Bookings/).getByRole("button", { name: /^Show/ })
      const words = card(/Bookings/).getByRole("term")

      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
      onTestFinished(() => {
        vi.useRealTimers()
      })
      const press = (detail: number) => {
        fireEvent.click(words, { detail })
        act(() => {
          vi.runAllTimers()
        })
      }
      // As far apart as a double click can be.
      fireEvent.click(words, { detail: 1 })
      act(() => {
        vi.advanceTimersByTime(490)
      })
      press(2)
      expect(turn()).toHaveAccessibleName(/^Show older/)
      press(1)
      expect(turn()).toHaveAccessibleName(/^Show newer/)
      // Words selected by a drag, even if let go at once.
      document.getSelection()?.selectAllChildren(words)
      fireEvent.click(words, { detail: 1 })
      document.getSelection()?.removeAllRanges()
      act(() => {
        vi.runAllTimers()
      })
      expect(turn()).toHaveAccessibleName(/^Show newer/)
      vi.useRealTimers()

      await user.click(
        card(/Bookings/).getByRole("button", { name: /^History/ }),
      )
      await screen.findByRole("dialog")
      await user.keyboard("{Escape}")
      expect(turn()).toHaveAccessibleName(/^Show newer/)
    })

    it("lists both orders at once, and turns the product details (S4)", async () => {
      giveRoom(NARROW)
      const user = userEvent.setup()
      await renderPage({
        draft: loaded({
          ...DRAFT,
          roadmap: { ...DRAFT.roadmap, vision: { en: "One app", cy: "" } },
        }),
      })
      await findBanner()
      expect(orderOn("21 January 2027")).toEqual(["Referrals", "Bookings"])
      expect(orderOn("18 March 2027")).toEqual(["Bookings", "Referrals"])

      const details = section("Product details")
      await user.click(
        details.getByRole("button", {
          name: "Show older version of the product details",
        }),
      )
      expect(
        details.getByRole("button", {
          name: "Show newer version of the product details",
        }),
      ).toHaveFocus()
      expect(details.getAllByRole("definition").map(wordsUp)).toContain(
        "Not filled in",
      )
      expect(
        details.getByRole("button", { name: "History of the product details" }),
      ).toBeVisible()
    })

    it("keeps a turned card and the switch's focus as the window makes room for two cards and back (S6)", async () => {
      const resize = giveRoom(NARROW)
      const user = userEvent.setup()
      await renderPage()
      await findBanner()
      const turn = () => card(/Bookings/).getByRole("button", { name: /^Show/ })
      await user.click(turn())
      act(() => {
        button("Before and after").focus()
      })
      resize(WIDE)
      expect(side(card(/Bookings/), "Older")).toBeVisible()
      expect(button("Before and after")).toHaveFocus()
      resize(NARROW)
      expect(button("Before and after")).toHaveFocus()
      expect(turn()).toHaveAccessibleName(/^Show newer/)

      await user.click(button("Marked up"))
      expect(main().queryByRole("button", { name: /^Show older/ })).toBeNull()
    })
  })
})
