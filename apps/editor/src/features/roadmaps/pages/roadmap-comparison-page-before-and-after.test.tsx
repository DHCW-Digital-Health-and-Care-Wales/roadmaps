import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import { COMPARISON_VIEW_STORAGE_KEY } from "../comparison/use-comparison-view"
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

  it("is Marked up without room for two cards, keeping the choice for when there is (S6, S7)", async () => {
    localStorage.setItem(COMPARISON_VIEW_STORAGE_KEY, "before-and-after")
    const resize = giveRoom(NARROW)
    await renderPage()
    await findBanner()
    expect(
      main().queryByRole("button", { name: "Before and after" }),
    ).toBeNull()
    expect(main().queryByText("Older version")).toBeNull()

    resize(WIDE)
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

  it("keeps focus on a panel in another layout, or on the change whose panel is gone from it (S6)", async () => {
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
        .getByRole("button", { name: /field the same/ })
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
    await main().findByRole("region", { name: "Cymharu fersiynau" })
    const row = card(/Records/)
    for (const name of ["Fersiwn hŷn", "Fersiwn fwy newydd"]) {
      const words = within(row.getByRole("group", { name }))
      expect(words.getByText("Disgrifiad")).toBeVisible()
      expect(words.getByText("See your record")).toHaveAttribute("lang", "en")
    }
    expect(row.getByText("Roedd o dan Nesaf")).toBeVisible()
    expect(main().getAllByText("Symudwyd i Nawr")).toHaveLength(2)
  })
})
