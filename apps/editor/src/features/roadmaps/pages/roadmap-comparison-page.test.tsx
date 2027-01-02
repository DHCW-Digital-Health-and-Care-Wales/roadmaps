import {
  act,
  fireEvent,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest"

import { usePinnedInset } from "@/components/layout/pinning"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import type { ReadSnapshotOutcome } from "@/domain/roadmap/roadmap-snapshots-repository"
import { AppError } from "@/lib/errors"
import {
  REDUCED_MOTION,
  TABLET_WIDTH,
  WIDER_THAN_A_PHONE,
} from "@/lib/use-media-query"
import { deferred } from "@/test/deferred"
import { matchMediaQueries } from "@/test/media-query"
import { giveRoom } from "@/test/stub-layout"

import { editRoadmap } from "../editing/pending-changes"
import { tenantLinks } from "../navigation/workspace-links"
import {
  card,
  COMPARISON_PATH,
  DRAFT,
  DRAFT_ID,
  DRAFT_PATH,
  findBanner,
  loaded,
  main,
  orderOn,
  PUBLISHED,
  PUBLISHED_ID,
  type Read,
  renderPage,
  ROADMAP,
  section,
} from "../testing/comparison-page"

const UNKNOWN_ID = "019b0000-0000-7000-8000-000000009999"

const UP_TO_DATE = {
  ...ROADMAP,
  draftStatus: {
    latestSnapshotId: PUBLISHED_ID,
    publication: {
      snapshotId: PUBLISHED_ID,
      publishedAt: "2027-01-21T11:00:00Z",
    },
    hasUnpublishedChanges: false,
  },
}

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe("Review changes on the shared draft (STY-278 S11, S7)", () => {
  it("compares the published version with the latest draft, without private edits, and comes back to it", async () => {
    const user = userEvent.setup()
    const { heldState, router } = await renderPage({ path: DRAFT_PATH })
    act(() => {
      heldState.pendingChanges
        .storeFor("dhcw")
        .update(ROADMAP.id, () =>
          editRoadmap(NO_CHANGES, ROADMAP, { title: "My private title" }),
        )
    })
    expect(
      await main().findByRole("heading", { name: "My private title" }),
    ).toBeInTheDocument()
    await user.click(
      await main().findByRole("link", { name: "Review changes" }),
    )

    const banner = await findBanner()
    await waitFor(() => {
      expect(banner).toHaveFocus()
    })
    expect(router.state.location.pathname).toBe(COMPARISON_PATH)
    expect(main().queryByText(/My private title/)).toBeNull()

    expect(
      main().getByText(/Your private edits are not included/),
    ).toBeVisible()
    expect(main().queryByRole("link", { name: "Stop comparing" })).toBeNull()
    await user.click(main().getByRole("link", { name: "Back to shared draft" }))
    await waitFor(() => {
      expect(main().getByRole("link", { name: "Review changes" })).toHaveFocus()
    })
    expect(router.state.location.pathname).toBe(DRAFT_PATH)
    expect(
      main().getByRole("heading", { name: "My private title" }),
    ).toBeInTheDocument()
  })

  it.each([
    { label: "has nothing unpublished", roadmap: UP_TO_DATE },
    {
      label: "isn't published",
      roadmap: {
        ...ROADMAP,
        published: false,
        draftStatus: { ...ROADMAP.draftStatus, publication: null },
      } as Roadmap,
    },
  ])("isn't offered where the roadmap $label", async ({ roadmap }) => {
    matchMediaQueries(TABLET_WIDTH)
    await renderPage({ path: DRAFT_PATH, roadmap })
    expect(
      await main().findByRole("button", { name: "History" }),
    ).toBeInTheDocument()
    expect(
      main().queryByRole("link", { name: /See what's changed|Review changes/ }),
    ).toBeNull()
  })

  it("is offered to a member who can't change the roadmap", async () => {
    await renderPage({
      path: DRAFT_PATH,
      roadmap: { ...ROADMAP, canEdit: false, canPublish: false },
    })
    expect(
      await main().findByRole("link", { name: "See what's changed" }),
    ).toHaveAttribute("href", expect.stringContaining(COMPARISON_PATH))
    expect(main().queryByText(/You can publish/)).toBeNull()
    expect(main().queryByRole("link", { name: "Review changes" })).toBeNull()
  })
})

describe("RoadmapComparisonPage (STY-278)", () => {
  it.each([
    ["the latest draft", COMPARISON_PATH],
    [
      "the published version",
      `${DRAFT_PATH}/compare/${PUBLISHED_ID}/${DRAFT_ID}`,
    ],
  ])(
    "goes from the older version to the newer, started from %s (S2)",
    async (_, path) => {
      matchMediaQueries(WIDER_THAN_A_PHONE)
      await renderPage({ path })
      const banner = await findBanner()
      expect(
        within(banner).getByRole("heading", {
          level: 1,
          name: "Review changes",
        }),
      ).toBeInTheDocument()
      expect(banner).toHaveTextContent(
        /From21 January 2027, 10:40Published versionSaved by Rhys PritchardJanuary review with the health boardsTo18 March 2027, 16:20Latest draftSaved by Carys Evans/,
      )
    },
  )

  it("on a phone, opens who saved them and why on request (S2)", async () => {
    const user = userEvent.setup()
    await renderPage()
    const banner = within(await findBanner())
    expect(banner.queryByText(/Rhys Pritchard/)).toBeNull()

    await user.click(
      banner.getByRole("button", { name: "Who saved them and why" }),
    )
    expect(banner.getByText("From: Rhys Pritchard")).toBeInTheDocument()
    expect(
      banner.getByText("January review with the health boards"),
    ).toBeInTheDocument()
    expect(banner.getByText("To: Carys Evans")).toBeInTheDocument()
    expect(banner.getByText("No note")).toBeInTheDocument()
  })

  it("gives the times of versions saved on one day wherever it gives their dates (S2)", async () => {
    await renderPage({
      published: loaded({
        ...PUBLISHED,
        createdAt: new Date(2027, 2, 18, 9, 5).toISOString(),
      }),
    })
    await findBanner()
    // The two orders of Now's items are named by when their versions were saved.
    expect(
      section("Now, 3 items").getByRole("list", {
        name: "18 March 2027, 09:05",
      }),
    ).toBeInTheDocument()
    expect(
      section("Now, 3 items").getByRole("list", {
        name: "18 March 2027, 16:20",
      }),
    ).toBeInTheDocument()
  })

  it("shows each difference once, where it is or was (S3)", async () => {
    await renderPage()
    await findBanner()

    const now = section("Now, 3 items")
    expect(
      now
        .getAllByRole("article")
        .map((article) => within(article).getByRole("heading").textContent),
    ).toEqual(["Bookings", "Referrals", "Letters", "Records"])
    expect(card(/Letters/).getByText("Removed")).toBeInTheDocument()
    expect(card(/Records/).getByText("Moved from Next")).toBeInTheDocument()
    expect(card(/Records/).queryByText("Edited")).toBeNull()
    expect(card(/Bookings/).getByText("Edited")).toBeInTheDocument()
    expect(card(/Tests/).getByText("Added")).toBeInTheDocument()

    expect(now.getByText("Order changed")).toBeInTheDocument()
    expect(orderOn("21 January 2027")).toEqual(["Referrals", "Bookings"])
    expect(orderOn("18 March 2027")).toEqual(["Bookings", "Referrals"])
    expect(main().getAllByText("Order changed")).toHaveLength(1)
  })

  it("folds away what is the same, one panel at a time or all at once (S5)", async () => {
    const user = userEvent.setup()
    await renderPage()
    await findBanner()
    const panel = (name: string) => main().getByRole("button", { name })
    expect(main().queryByRole("heading", { name: "Reminders" })).toBeNull()

    await user.click(panel("1 item the same"))
    expect(main().getByRole("heading", { name: "Reminders" })).toBeVisible()
    expect(panel("Product details the same")).toHaveAttribute(
      "aria-expanded",
      "false",
    )

    await user.click(panel("Show what's the same"))
    expect(main().getByText("Product name")).toBeVisible()
    expect(main().getByRole("heading", { name: "Reminders" })).toBeVisible()

    await user.click(panel("Hide what's the same"))
    expect(main().queryByText("Product name")).toBeNull()
    expect(main().queryByRole("heading", { name: "Reminders" })).toBeNull()
  })

  it("holds how the changes are shown in View where the bar has no room for it, and takes focus with it (STY-307 S3, S4)", async () => {
    const user = userEvent.setup()
    const makeRoom = giveRoom(400)
    vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(800)
    await renderPage()
    await findBanner()
    const button = (name: string) => main().getByRole("button", { name })
    expect(main().queryByRole("button", { name: "Marked up" })).toBeNull()
    expect(button("Next change")).toBeInTheDocument()

    const open = async (trigger: HTMLElement) => {
      await user.click(trigger)
      return within(await screen.findByRole("menu"))
    }
    const menu = await open(button("View: Marked up"))
    expect(
      menu
        .getAllByRole("menuitemradio")
        .map((each) => [each.textContent, each.getAttribute("aria-checked")]),
    ).toEqual([
      ["Marked up", "true"],
      ["Before and after", "false"],
    ])
    await user.click(
      menu.getByRole("menuitemradio", { name: "Before and after" }),
    )
    await waitFor(() => {
      expect(button("View: Before and after")).toHaveFocus()
    })
    await user.click(
      (await open(button("View: Before and after"))).getByRole("menuitem", {
        name: "Show what's the same",
      }),
    )
    expect(
      await main().findByRole("heading", { name: "Reminders" }),
    ).toBeVisible()

    // As the navigation beside it is dragged narrower, then wider.
    makeRoom(900)
    expect(button("Before and after")).toHaveFocus()
    act(() => {
      button("Hide what's the same").focus()
    })
    makeRoom(400)
    expect(button("View: Before and after")).toHaveFocus()

    // With the menu open, too.
    await open(button("View: Before and after"))
    makeRoom(900)
    await waitFor(() => {
      expect(button("Before and after")).toHaveFocus()
    })
  })

  it.each([
    {
      role: "menuitemradio",
      name: "Before and after",
      now: "Before and after",
    },
    { role: "menuitem", name: "Show what's the same", now: "Marked up" },
  ])(
    "still does what was chosen in View, $name, where the bar opens out before the menu has closed (STY-307 S4)",
    async ({ role, name, now }) => {
      const user = userEvent.setup()
      const makeRoom = giveRoom(400)
      vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(800)
      await renderPage()
      await findBanner()
      await user.click(main().getByRole("button", { name: "View: Marked up" }))
      const chosen = await screen.findByRole(role, { name })
      // The menu never finishes closing.
      const closing = { finished: new Promise(() => undefined) }
      Element.prototype.getAnimations = () => [closing as unknown as Animation]
      onTestFinished(() => {
        Reflect.deleteProperty(Element.prototype, "getAnimations")
      })
      await user.click(chosen)
      expect(
        main().getByRole("button", { name: "View: Marked up", hidden: true }),
      ).toBeInTheDocument()

      makeRoom(900)
      const inUse = await main().findByRole("button", { name: now })
      await waitFor(() => {
        expect(inUse).toHaveFocus()
      })
      expect(inUse).toHaveAttribute("aria-pressed", "true")
      expect(
        main().getByRole("button", {
          name:
            role === "menuitem"
              ? "Hide what's the same"
              : "Show what's the same",
        }),
      ).toBeInTheDocument()
    },
  )

  it("offers no show what's the same where nothing is, in the bar or in View (STY-307 S3, S4)", async () => {
    const user = userEvent.setup()
    const makeRoom = giveRoom(900)
    vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(800)
    await renderPage({
      published: loaded({
        ...PUBLISHED,
        // Every product detail these two hold.
        roadmap: {
          ...PUBLISHED.roadmap,
          title: { en: "NHS App", cy: "" },
          statusLabel: { en: "Beta", cy: "" },
          productLead: "Rhys Pritchard",
          family: { en: "Digital services", cy: "" },
          familyId: "fam-2",
          category: { en: "Staff", cy: "" },
          categoryId: "cat-2",
        },
        items: PUBLISHED.items.slice(0, 1),
      }),
      draft: loaded({ ...DRAFT, items: DRAFT.items.slice(0, 1) }),
    })
    await findBanner()
    expect(main().getByRole("button", { name: "Marked up" })).toBeVisible()
    expect(main().queryByRole("button", { name: /the same$/ })).toBeNull()

    makeRoom(400)
    await user.click(main().getByRole("button", { name: "View: Marked up" }))
    const menu = within(await screen.findByRole("menu"))
    expect(menu.getAllByRole("menuitemradio")).toHaveLength(2)
    expect(menu.queryByRole("menuitem")).toBeNull()
    expect(menu.queryByRole("separator")).toBeNull()
  })

  it("has no bar where only Last updated changed (STY-307 S3)", async () => {
    await renderPage({
      draft: loaded({
        ...DRAFT,
        items: PUBLISHED.items,
        roadmap: { ...PUBLISHED.roadmap, lastUpdated: "2027-03-18" },
      }),
    })
    await findBanner()
    expect(main().queryByRole("button", { name: "Marked up" })).toBeNull()
    expect(main().queryByRole("button", { name: "Next change" })).toBeNull()
  })

  it("says so when the two hold the same, with nothing to open or close (S6)", async () => {
    await renderPage({ draft: loaded({ ...DRAFT, items: PUBLISHED.items }) })
    await findBanner()
    expect(
      main().getByText("These two versions are the same"),
    ).toBeInTheDocument()
    expect(main().queryByRole("article")).toBeNull()
    expect(main().queryByRole("button", { name: /what's the same/ })).toBeNull()
    // Nor is there a briefing (STY-279 S1).
    expect(main().queryByRole("region", { name: "Briefing" })).toBeNull()
    expect(main().queryByRole("button", { name: "Next change" })).toBeNull()
    expect(main().queryByText(/^\d+ changes?$/)).toBeNull()
  })

  it("copies its own address, both versions in it (S7)", async () => {
    const user = userEvent.setup()
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue()
    await renderPage()
    await findBanner()
    await user.click(
      main().getByRole("button", { name: "Copy link to this comparison" }),
    )
    expect(writeText).toHaveBeenCalledWith(
      expect.stringMatching(new RegExp(`#${COMPARISON_PATH}$`)),
    )
  })

  it("names edits as a Welsh reader sees them (S9)", async () => {
    await renderPage({ language: "cy" })
    expect(
      await main().findByRole("region", { name: "Adolygu'r newidiadau" }),
    ).toBeInTheDocument()
    expect(card(/Bookings/).getByText("Disgrifiad (Saesneg)")).toBeVisible()
    expect(card(/Referrals/).getByText("Disgrifiad")).toBeVisible()
    expect(
      main().getByRole("link", { name: "Yn ôl at y drafft a rennir" }),
    ).toBeInTheDocument()
  })
})

describe("the briefing (STY-279)", () => {
  const briefing = async (name = "Briefing") =>
    within(await main().findByRole("region", { name }))
  const NAMED = {
    ...DRAFT,
    roadmap: { ...DRAFT.roadmap, title: { en: "NHS App", cy: "Ap GIG Cymru" } },
    items: DRAFT.items.map((each) =>
      each.id === "Records"
        ? { ...each, title: { en: "Health records", cy: "" } }
        : each,
    ),
  }

  it("counts the changes, then lists each by name under what happened to it (S1, S2)", async () => {
    const user = userEvent.setup()
    await renderPage({ draft: loaded(NAMED) })
    const note = await briefing()
    expect(
      note.getByText(
        "1 item moved, 1 added, 1 removed, 2 edited, the product details edited and the order of items in Now changed. The moved item was also edited.",
      ),
    ).toBeInTheDocument()
    expect(note.getByText("Letters").parentElement).toHaveTextContent(
      "Removed from Now · Letters",
    )
    expect(note.queryByRole("list")).toBeNull()

    await user.click(note.getByRole("button", { name: "Show full briefing" }))
    const groups = note.getAllByRole("list").map((list) => [
      list.previousElementSibling?.textContent,
      ...within(list)
        .getAllByRole("listitem")
        .map(({ textContent }) => textContent),
    ])
    expect(groups).toEqual([
      ["Moved", "Health records: Next to Now", "Now: order of items changed"],
      [
        "Added or removed",
        "Tests: added to Next",
        "Letters: removed, was in Now",
      ],
      [
        "Edited",
        "Bookings: description",
        "Referrals: description",
        "Health records: title (was “Records”)",
        "Product details: product name (was “NHS Wales App”)",
      ],
    ])
    expect(
      note.getByText("1 item is the same in both versions."),
    ).toBeInTheDocument()

    await user.click(note.getByRole("button", { name: "Hide full briefing" }))
    expect(note.queryByRole("list")).toBeNull()
  })

  it("leaves out a group with nothing in it, and a count of none (S2)", async () => {
    const user = userEvent.setup()
    await renderPage({
      published: loaded({ ...PUBLISHED, items: [] }),
      draft: loaded({ ...DRAFT, items: DRAFT.items.slice(0, 1) }),
    })
    const note = await briefing()
    await user.click(note.getByRole("button", { name: "Show full briefing" }))
    expect(
      note
        .getAllByRole("heading", { level: 3 })
        .map(({ textContent }) => textContent),
    ).toEqual(["Added or removed"])
    expect(note.queryByText(/the same in both versions/)).toBeNull()
  })

  it("goes from a name to its change, outlined until focus leaves it (S3)", async () => {
    const user = userEvent.setup()
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView")
    await renderPage({ draft: loaded(NAMED) })
    const note = await briefing()
    await user.click(note.getByRole("button", { name: "Show full briefing" }))

    // Both of a moved and edited item's names go to its one card.
    const places = [
      ["Health records", 2, /^removed: ?Records.*Health records/],
      ["Now", 1, "Now, 3 items Order changed"],
      ["Letters", 1, "Letters"],
      ["Product details", 1, "Product details"],
    ] as const
    for (const [name, count, place] of places) {
      const links = note.getAllByRole("link", { name })
      expect(links).toHaveLength(count)
      for (const link of links) {
        await user.click(link)
        const target = document.activeElement
        expect(target).toHaveAccessibleName(place)
        expect(target).toHaveClass("outline-link")
        await waitFor(() => {
          expect(scrollIntoView.mock.contexts.at(-1)).toBe(target)
        })
        expect(scrollIntoView).toHaveBeenLastCalledWith({
          block: "start",
          behavior: "smooth",
        })
      }
    }
    // It stays while focus is on something within the change.
    const card = document.activeElement
    await user.tab()
    expect(card).toContainElement(document.activeElement as HTMLElement)
    expect(card).toHaveClass("outline-link")
    // Leaving the window blurs what has focus, which it gets back.
    fireEvent.blur(document.activeElement as HTMLElement)
    expect(card).toHaveClass("outline-link")
    // Past its last control, the panel of what is the same.
    await user.tab()
    await user.tab()
    expect(card).not.toContainElement(document.activeElement as HTMLElement)
    expect(card).not.toHaveClass("outline-link")
  })

  it.each([
    [
      "focus is on something else",
      (name: HTMLElement) => {
        name.focus()
      },
    ],
    [
      "the reader scrolls",
      () => {
        fireEvent.wheel(window)
      },
    ],
  ])("follows a change as the header pins, until %s (S3)", async (_, leave) => {
    const user = userEvent.setup()
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView")
    await renderPage()
    const note = await briefing()
    await user.click(note.getByRole("button", { name: "Show full briefing" }))
    const { style } = document.documentElement
    onTestFinished(() => {
      style.removeProperty("--pinned-top")
    })
    const name = note.getByRole("link", { name: "Letters" })
    await user.click(name)
    await waitFor(() => {
      expect(scrollIntoView).toHaveBeenCalledOnce()
    })
    style.setProperty("--pinned-top", "100px")
    await waitFor(() => {
      expect(scrollIntoView).toHaveBeenCalledTimes(2)
    })

    act(() => {
      leave(name)
    })
    style.setProperty("--pinned-top", "120px")
    // A mutation is reported in a microtask, queued before this one.
    await Promise.resolve()
    expect(scrollIntoView).toHaveBeenCalledTimes(2)
  })

  it("goes straight to a change where motion is reduced (S6)", async () => {
    matchMediaQueries(REDUCED_MOTION)
    const user = userEvent.setup()
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView")
    await renderPage()
    const note = await briefing()
    await user.click(note.getByRole("button", { name: "Show full briefing" }))
    await user.click(note.getByRole("link", { name: "Letters" }))
    await waitFor(() => {
      expect(scrollIntoView).toHaveBeenLastCalledWith({
        block: "start",
        behavior: "instant",
      })
    })
  })

  it("names places and edits as a Welsh reader sees them (S6)", async () => {
    const user = userEvent.setup()
    await renderPage({ language: "cy", draft: loaded(NAMED) })
    const note = await briefing("Crynodeb")
    await user.click(
      note.getByRole("button", { name: "Dangos y crynodeb llawn" }),
    )
    expect(
      note.getAllByRole("listitem").map(({ textContent }) => textContent),
    ).toEqual([
      "Health records: o Nesaf i Nawr",
      "Nawr: newidiwyd trefn yr eitemau",
      "Tests: ychwanegwyd o dan Nesaf",
      "Letters: tynnwyd, roedd o dan Nawr",
      "Bookings: disgrifiad (Saesneg)",
      "Referrals: disgrifiad",
      "Health records: teitl (“Records” gynt)",
      "Manylion y cynnyrch: enw'r cynnyrch (Saesneg) (“NHS Wales App” gynt)",
    ])
    expect(
      note.getByText("Mae 1 eitem yr un fath yn y ddwy fersiwn."),
    ).toBeInTheDocument()
    expect(note.getByText("NHS Wales App")).toHaveAttribute("lang", "en")
  })
})

describe("stepping through the changes (STY-287)", () => {
  const PRODUCT_DETAILS = "change-product-details"
  /** The seven changes from `PUBLISHED` to `EDITED`, down the page. */
  const IN_PAGE_ORDER = [
    [PRODUCT_DETAILS, "Product details"],
    ["change-order-now", "order of items in Now"],
    ["change-item-Bookings", "Bookings"],
    ["change-item-Referrals", "Referrals"],
    ["change-item-Letters", "Letters"],
    ["change-item-Records", "Records"],
    ["change-item-Tests", "Tests"],
  ] as const
  const EDITED = {
    ...DRAFT,
    roadmap: { ...DRAFT.roadmap, title: { en: "NHS App", cy: "Ap GIG Cymru" } },
  }
  /** Down the page: each change starts 1,000 px after the one before it. */
  const startOf = (id: string) =>
    1000 * (1 + IN_PAGE_ORDER.findIndex(([each]) => each === id))
  /** As far as the page scrolls: the last two changes can't reach its top. */
  const FOOT = 5500
  /** How much sooner the page ends once a phone's browser puts its own bar away. */
  const BROWSER_BAR = 56

  /** Gives the page a layout, which jsdom has none of, in a window `height` tall. */
  function layOut({ height = 768 } = {}) {
    let scrollY = 0
    let tall = height
    let besideLayout = 0
    vi.spyOn(window, "innerHeight", "get").mockImplementation(
      () => tall + besideLayout,
    )
    vi.spyOn(window, "scrollY", "get").mockImplementation(() => scrollY)
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        return new DOMRect(0, startOf(this.id) - scrollY, 100, 100)
      },
    )
    let foot = FOOT
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(
      () => foot + document.documentElement.clientHeight,
    )
    vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(
      () => tall,
    )
    const nextFrames = () =>
      act(async () => {
        await new Promise((drawn) => requestAnimationFrame(drawn))
        await new Promise((drawn) => requestAnimationFrame(drawn))
      })
    /** Scrolls through each of `stops`, a frame or more apart. */
    const scrollThrough = async (...stops: number[]) => {
      for (const stop of stops) {
        scrollY = Math.min(stop, foot)
        fireEvent.scroll(window)
        await nextFrames()
      }
    }
    const scrollIntoView = vi
      .spyOn(Element.prototype, "scrollIntoView")
      .mockImplementation(() => undefined)
    /** Glides to the change last gone to, halfway first. */
    const glide = async () => {
      await waitFor(() => {
        expect(scrollIntoView).toHaveBeenCalled()
      })
      const [target] = scrollIntoView.mock.contexts.slice(-1) as Element[]
      const to = startOf(target?.id ?? "")
      scrollIntoView.mockClear()
      await scrollThrough((scrollY + to) / 2, to)
    }
    /** Makes the window `by` taller, so the page ends that much sooner. */
    const growWindow = async (by: number) => {
      foot -= by
      scrollY = Math.min(scrollY, foot)
      fireEvent(window, new Event("resize"))
      await nextFrames()
    }
    /** The same, with the page settling at the new height as the window's layout has it. */
    const growLayout = async (by: number) => {
      tall += by
      await growWindow(by)
    }
    /** Makes the page `by` shorter, as folding part of it away does. */
    const shortenPage = async (by: number) => {
      foot -= by
      await scrollThrough(scrollY)
    }
    /** Says a phone's browser has put its own bar away, which leaves the layout alone. */
    const hideBrowserBar = async () => {
      besideLayout = BROWSER_BAR
      fireEvent(window, new Event("resize"))
      await nextFrames()
    }
    return {
      hideBrowserBar,
      growLayout,
      growWindow,
      shortenPage,
      nextFrames,
      scrollThrough,
      scrollIntoView,
      glide,
    }
  }

  const button = (name: string) => main().getByRole("button", { name })
  const outlined = () =>
    IN_PAGE_ORDER.map(([id]) => id).filter((id) =>
      document.getElementById(id)?.classList.contains("outline-link"),
    )
  const announced = (text: string) =>
    main()
      .getAllByRole("status")
      .some(({ textContent }) => textContent === text)

  it("goes to each in page order, outlined and announced, and no further than either end (S4)", async () => {
    const user = userEvent.setup()
    const { scrollIntoView, glide } = layOut()
    await renderPage({ draft: loaded(EDITED) })
    await findBanner()
    expect(main().getByText("7 changes")).toBeInTheDocument()
    expect(button("Previous change")).toHaveAttribute("aria-disabled", "true")

    for (const [index, [id, name]] of IN_PAGE_ORDER.entries()) {
      await user.click(button("Next change"))
      await glide()
      const count = `Change ${String(index + 1)} of 7`
      expect(main().getByText(count)).toBeInTheDocument()
      expect(announced(`${count}: ${name}`)).toBe(true)
      expect(outlined()).toEqual([id])
      expect(button("Next change")).toHaveFocus()
    }
    expect(button("Next change")).toHaveAttribute("aria-disabled", "true")
    await user.click(button("Next change"))
    expect(main().getByText("Change 7 of 7")).toBeInTheDocument()

    for (let at = 6; at >= 1; at -= 1) {
      await user.click(button("Previous change"))
      await glide()
      expect(main().getByText(`Change ${String(at)} of 7`)).toBeInTheDocument()
    }
    expect(button("Previous change")).toHaveAttribute("aria-disabled", "true")
    await user.click(button("Previous change"))
    expect(main().getByText("Change 1 of 7")).toBeInTheDocument()
    expect(scrollIntoView).not.toHaveBeenCalled()
  })

  it("keeps the change the reader is at in view, and counted, in the other view (STY-280 S1)", async () => {
    const user = userEvent.setup()
    const { glide, nextFrames, scrollThrough, scrollIntoView } = layOut()
    giveRoom(900)
    await renderPage({ draft: loaded(EDITED) })
    await findBanner()
    const scrollTo = vi.spyOn(window, "scrollTo")
    // Above the first change there is none to keep.
    await user.click(button("Before and after"))
    expect(scrollTo).not.toHaveBeenCalled()
    await user.click(button("Marked up"))

    await user.click(button("Next change"))
    await glide()
    await scrollThrough(4300)
    for (const view of ["Before and after", "Marked up"]) {
      scrollTo.mockClear()
      await user.click(button(view))
      await nextFrames()
      expect(scrollTo).toHaveBeenLastCalledWith({
        top: 4000,
        behavior: "instant",
      })
      expect(main().getByText("Change 4 of 7")).toBeInTheDocument()
      expect(button(view)).toHaveFocus()
    }
    expect(outlined()).toEqual([])
    expect(scrollIntoView).not.toHaveBeenCalled()
  })

  it("counts the change the reader scrolls to, and steps on from there (S4)", async () => {
    const user = userEvent.setup()
    const { scrollThrough, glide } = layOut()
    await renderPage({ draft: loaded(EDITED) })
    await findBanner()
    await user.click(button("Next change"))
    await glide()

    // Still reading the change gone to.
    await scrollThrough(1400)
    expect(main().getByText("Change 1 of 7")).toBeInTheDocument()
    expect(outlined()).toEqual([PRODUCT_DETAILS])
    await scrollThrough(3200)
    expect(main().getByText("Change 3 of 7")).toBeInTheDocument()
    expect(outlined()).toEqual([])
    expect(announced("Change 1 of 7: Product details")).toBe(false)

    await user.click(button("Next change"))
    await glide()
    expect(main().getByText("Change 4 of 7")).toBeInTheDocument()
    await scrollThrough(0)
    expect(main().getByText("7 changes")).toBeInTheDocument()
  })

  it("follows the reader away from a step that didn't move the page (S4)", async () => {
    const user = userEvent.setup()
    const { scrollThrough } = layOut()
    await renderPage({ draft: loaded(EDITED) })
    await findBanner()
    await scrollThrough(FOOT)
    expect(main().getByText("Change 5 of 7")).toBeInTheDocument()
    await user.click(button("Next change"))
    await user.click(button("Next change"))
    expect(main().getByText("Change 7 of 7")).toBeInTheDocument()

    await scrollThrough(1000)
    expect(main().getByText("Change 1 of 7")).toBeInTheDocument()
  })

  it("counts the last change once the reader scrolls to the end with it in view, but one stepped to there until they scroll (STY-307 S6)", async () => {
    const user = userEvent.setup()
    // The last change starts 1,500 px down the window at the end of the page.
    const { nextFrames, scrollThrough } = layOut({ height: 1600 })
    await renderPage({ draft: loaded(EDITED) })
    await findBanner()
    await scrollThrough(FOOT - 100)
    expect(main().getByText("Change 5 of 7")).toBeInTheDocument()
    await scrollThrough(FOOT)
    expect(main().getByText("Change 7 of 7")).toBeInTheDocument()
    expect(outlined()).toEqual([])

    // The one before it shares its place on the page.
    await user.click(button("Previous change"))
    await nextFrames()
    expect(main().getByText("Change 6 of 7")).toBeInTheDocument()
    await scrollThrough(FOOT - 100, FOOT)
    expect(main().getByText("Change 7 of 7")).toBeInTheDocument()
  })

  it("counts the last change where a phone's browser says its bar has gone only after the scroll to the end (STY-307 S6)", async () => {
    const { hideBrowserBar, scrollThrough } = layOut({ height: 1600 })
    await renderPage({ draft: loaded(EDITED) })
    await findBanner()
    await scrollThrough(FOOT - 100, FOOT - BROWSER_BAR)
    expect(main().getByText("Change 5 of 7")).toBeInTheDocument()
    await hideBrowserBar()
    expect(main().getByText("Change 7 of 7")).toBeInTheDocument()
  })

  it("keeps the count of a step to the end of the page where a phone's browser has put its bar away, as focus leaves the steps (STY-307 S6)", async () => {
    const user = userEvent.setup()
    const { hideBrowserBar, nextFrames, scrollThrough } = layOut({
      height: 1600,
    })
    await renderPage({ draft: loaded(EDITED) })
    await findBanner()
    await hideBrowserBar()
    await scrollThrough(startOf("change-item-Letters"))
    await user.click(button("Next change"))
    await scrollThrough(FOOT - BROWSER_BAR)
    act(() => {
      button("Show full briefing").focus()
    })
    await nextFrames()
    expect(main().getByText("Change 6 of 7")).toBeInTheDocument()
  })

  it("counts the last change the reader scrolls to as the window is still settling at a new height (STY-307 S6)", async () => {
    const { growLayout, nextFrames, scrollThrough } = layOut({ height: 1600 })
    await renderPage({ draft: loaded(EDITED) })
    await findBanner()
    await scrollThrough(FOOT - 100)
    await growLayout(10)
    await scrollThrough(FOOT)
    await nextFrames()
    expect(main().getByText("Change 7 of 7")).toBeInTheDocument()
  })

  it("starts above the first change where the whole page shows at once (STY-307 S6)", async () => {
    const { growWindow } = layOut({ height: 8000 })
    await renderPage({ draft: loaded(EDITED) })
    await findBanner()
    await growWindow(FOOT)
    expect(main().getByText("7 changes")).toBeInTheDocument()
    expect(button("Next change")).toHaveAttribute("aria-disabled", "false")
  })

  it.each([
    { bringEnd: "growLayout", where: "where they are", end: 300 },
    { bringEnd: "shortenPage", where: "above where they were", end: 200 },
  ] as const)(
    "counts no change the reader hasn't scrolled to as the page's end comes $where: $bringEnd (STY-307 S6)",
    async ({ bringEnd, end }) => {
      const page = layOut({ height: 8000 })
      await renderPage({ draft: loaded(EDITED) })
      await findBanner()
      await page.scrollThrough(300)
      await page[bringEnd](FOOT - end)
      // Until a new height has settled, too.
      await page.nextFrames()
      await page.nextFrames()
      expect(window.scrollY).toBe(end)
      expect(main().getByText("7 changes")).toBeInTheDocument()

      await page.scrollThrough(100, end)
      expect(main().getByText("Change 7 of 7")).toBeInTheDocument()
    },
  )

  it("keeps the change below a taller header when another resize arrives during reflow (DEF-088)", async () => {
    const user = userEvent.setup()
    const { glide, nextFrames } = layOut()
    await renderPage({ draft: loaded(EDITED) })
    await findBanner()
    await user.click(button("Next change"))
    await glide()

    // The second resize and the first one's follow-up land on the same frame.
    vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(640)
    const resize = () => window.dispatchEvent(new Event("resize"))
    resize()
    requestAnimationFrame(resize)
    await nextFrames()

    // The header reports its new height before the next frame can scroll again.
    const scrollTo = vi.spyOn(window, "scrollTo")
    renderHook(() => {
      usePinnedInset("top", 312, true)
    })
    await nextFrames()
    expect(scrollTo).toHaveBeenLastCalledWith({
      top: startOf(PRODUCT_DETAILS) - 312,
      behavior: "instant",
    })
  })

  it("keeps the start of a change clear of bars that grow, then shrink, over it (STY-308 S6)", async () => {
    const user = userEvent.setup()
    const { scrollThrough, nextFrames } = layOut()
    const { rerender } = renderHook(
      ({ height }) => {
        usePinnedInset("top", height, true)
      },
      { initialProps: { height: 105 } },
    )
    await renderPage({ draft: loaded(EDITED) })
    await findBanner()
    await user.click(button("Next change"))
    await user.click(button("Next change"))
    await scrollThrough(startOf("change-order-now") - 105)
    const scrollTo = vi.spyOn(window, "scrollTo")
    // As **Copy link** saying it has copied does.
    for (const height of [131, 105]) {
      rerender({ height })
      await nextFrames()
      expect(scrollTo).toHaveBeenLastCalledWith({
        top: startOf("change-order-now") - height,
        behavior: "instant",
      })
    }
    expect(main().getByText("Change 2 of 7")).toBeInTheDocument()
  })

  it("stays at the last change when the header grows and shrinks again (S4)", async () => {
    const user = userEvent.setup()
    const { nextFrames, scrollThrough } = layOut()
    await renderPage({ draft: loaded(EDITED) })
    await findBanner()
    await scrollThrough(FOOT)
    await user.click(button("Next change"))
    await user.click(button("Next change"))

    // As **Copy link** saying it has copied does.
    const { rerender } = renderHook(
      ({ height }) => {
        usePinnedInset("top", height, true)
      },
      { initialProps: { height: 187 } },
    )
    await nextFrames()
    rerender({ height: 161 })
    await nextFrames()
    expect(main().getByText("Change 7 of 7")).toBeInTheDocument()
    expect(outlined()).toEqual(["change-item-Tests"])
  })

  it("stays at the last change in a window made taller, until the reader scrolls away (S4)", async () => {
    const user = userEvent.setup()
    const { growWindow, scrollThrough } = layOut()
    await renderPage({ draft: loaded(EDITED) })
    await findBanner()
    await scrollThrough(FOOT)
    await user.click(button("Next change"))
    await user.click(button("Next change"))

    await growWindow(800)
    expect(main().getByText("Change 7 of 7")).toBeInTheDocument()
    expect(outlined()).toEqual(["change-item-Tests"])
    expect(button("Next change")).toHaveAttribute("aria-disabled", "true")

    await scrollThrough(4600)
    expect(main().getByText("Change 4 of 7")).toBeInTheDocument()
    expect(outlined()).toEqual([])
  })

  it("follows the reader down from a step in a window made shorter since (S4)", async () => {
    const user = userEvent.setup()
    const { growWindow, scrollThrough } = layOut()
    await renderPage({ draft: loaded(EDITED) })
    await findBanner()
    await scrollThrough(FOOT)
    await user.click(button("Next change"))
    await user.click(button("Next change"))

    await growWindow(-800)
    expect(main().getByText("Change 7 of 7")).toBeInTheDocument()
    await scrollThrough(FOOT + 1, FOOT + 2, FOOT + 3)
    expect(main().getByText("Change 5 of 7")).toBeInTheDocument()
  })

  it("counts from where the page is once focus moves on before it gets there (S4)", async () => {
    const user = userEvent.setup()
    const { nextFrames, scrollThrough, scrollIntoView, glide } = layOut()
    await renderPage({ draft: loaded(EDITED) })
    await findBanner()
    act(() => {
      button("Next change").focus()
      button("Next change").click()
    })
    act(() => {
      button("Show full briefing").focus()
    })
    await nextFrames()
    expect(scrollIntoView).not.toHaveBeenCalled()
    expect(main().getByText("7 changes")).toBeInTheDocument()

    await user.click(button("Next change"))
    await glide()
    await user.click(button("Next change"))
    await scrollThrough(1500)
    act(() => {
      button("Show full briefing").focus()
    })
    expect(main().getByText("Change 1 of 7")).toBeInTheDocument()
    expect(outlined()).toEqual([])
  })

  it("still goes to a change when focus is on the other step before it has set off", async () => {
    const { scrollIntoView } = layOut()
    await renderPage({ draft: loaded(EDITED) })
    await findBanner()
    act(() => {
      button("Next change").focus()
      button("Next change").click()
    })
    act(() => {
      button("Previous change").focus()
    })
    await waitFor(() => {
      expect(scrollIntoView.mock.contexts).toEqual([
        document.getElementById(PRODUCT_DETAILS),
      ])
    })
  })

  it("outlines a change stepped to until focus moves on from it and from the steps", async () => {
    const user = userEvent.setup()
    const { glide } = layOut()
    await renderPage({ draft: loaded(EDITED) })
    await findBanner()
    await user.click(button("Next change"))
    await glide()

    await user.tab({ shift: true })
    expect(button("Previous change")).toHaveFocus()
    expect(outlined()).toEqual([PRODUCT_DETAILS])
    await user.click(card(/Letters/).getByRole("heading"))
    expect(outlined()).toEqual([])

    await user.click(button("Next change"))
    await glide()
    act(() => {
      document.getElementById("change-order-now")?.focus()
    })
    expect(outlined()).toEqual(["change-order-now"])
    act(() => {
      button("Previous change").focus()
    })
    expect(outlined()).toEqual(["change-order-now"])
    act(() => {
      button("Show full briefing").focus()
    })
    expect(outlined()).toEqual([])
  })

  it("steps on from a change the briefing went to", async () => {
    const user = userEvent.setup()
    const { glide } = layOut()
    await renderPage({ draft: loaded(EDITED) })
    await findBanner()
    await user.click(button("Show full briefing"))
    await user.click(main().getByRole("link", { name: "Records" }))
    await glide()
    expect(main().getByText("Change 6 of 7")).toBeInTheDocument()
    await user.click(button("Next change"))
    await glide()
    expect(main().getByText("Change 7 of 7")).toBeInTheDocument()
  })

  it("steps in Welsh, straight to a change where motion is reduced (S6)", async () => {
    matchMediaQueries(REDUCED_MOTION)
    const user = userEvent.setup()
    const { scrollIntoView, glide } = layOut()
    await renderPage({ language: "cy", draft: loaded(EDITED) })
    await main().findByRole("region", { name: "Adolygu'r newidiadau" })
    expect(main().getByText("7 newid")).toBeInTheDocument()
    for (const said of [
      "Newid 1 o 7: Manylion y cynnyrch",
      "Newid 2 o 7: trefn yr eitemau o dan Nawr",
      "Newid 3 o 7: Bookings",
    ]) {
      await user.click(button("Y newid nesaf"))
      await waitFor(() => {
        expect(scrollIntoView).toHaveBeenLastCalledWith({
          block: "start",
          behavior: "instant",
        })
      })
      await glide()
      expect(announced(said)).toBe(true)
    }
    expect(button("Y newid blaenorol")).toBeInTheDocument()
  })
})

describe("RoadmapComparisonPage loading and failures (STY-278 S8)", () => {
  const offline: Read = () => Promise.reject(new AppError("network"))

  it("waits for both versions, then focuses the banner", async () => {
    const pending = deferred<ReadSnapshotOutcome>()
    await renderPage({ published: () => pending.promise })
    expect(
      await main().findByText("Loading the two versions…"),
    ).toBeInTheDocument()

    act(() => {
      pending.resolve({ status: "loaded", snapshot: PUBLISHED })
    })
    const banner = await findBanner()
    await waitFor(() => {
      expect(banner).toHaveFocus()
    })
  })

  it.each([
    {
      label: "doesn't exist",
      read: () => Promise.resolve({ status: "not-found" } as const),
      title: "Saved version not available",
      why: /^This link doesn't match a saved version/,
    },
    {
      label: "can't be read",
      read: () => Promise.resolve({ status: "unreadable" } as const),
      title: "This saved version can't be read",
      // Which of the two to change is for Compare with…, below, to say.
      why: "This saved version can't be opened in its current format.",
    },
  ])(
    "says which version $label and opens the other",
    async ({ read, title, why }) => {
      const user = userEvent.setup()
      const { router } = await renderPage({ published: read })
      expect(
        await main().findByRole("heading", {
          level: 1,
          name: "Compare versions",
        }),
      ).toBeInTheDocument()
      expect(
        main()
          .getAllByRole("heading")
          .map(({ textContent }) => textContent),
      ).toEqual([
        "Compare versions",
        "Latest draft, 18 March 2027, 16:20",
        "Published version",
        title,
      ])
      expect(main().getByText(why)).toBeInTheDocument()
      expect(main().getByRole("button", { name: "Retry" })).toBeEnabled()
      expect(main().queryByRole("link", { name: "Stop comparing" })).toBeNull()

      await user.click(
        main().getByRole("link", {
          name: "Open the version saved on 18 March 2027, 16:20",
        }),
      )
      expect(router.state.location.pathname).toBe(
        `${DRAFT_PATH}/snapshots/${DRAFT_ID}`,
      )
    },
  )

  it("names a version nothing is known of by its place in the link", async () => {
    await renderPage({
      path: `${DRAFT_PATH}/compare/${DRAFT_ID}/${UNKNOWN_ID}`,
    })
    expect(
      await main().findByRole("heading", {
        level: 2,
        name: "Second version in this link",
      }),
    ).toBeInTheDocument()
  })

  it("doesn't call a version that failed the published one once the other says it is", async () => {
    // Published again since the roadmap was read.
    await renderPage({
      published: () => Promise.resolve({ status: "not-found" }),
      draft: loaded({
        ...DRAFT,
        isPublished: true,
        lastPublishedAt: "2027-03-18T16:30:00Z",
      }),
    })
    expect(
      await main().findByRole("heading", {
        name: "Published version, 18 March 2027, 16:20",
      }),
    ).toBeInTheDocument()
    expect(
      main().getByRole("heading", { name: "Second version in this link" }),
    ).toBeInTheDocument()
  })

  it("asks to sign in again beside a fault already found", async () => {
    const { authClient } = await renderPage({
      published: () => Promise.resolve({ status: "unreadable" }),
    })
    const fault = "This saved version can't be read"
    await main().findByRole("heading", { name: fault })
    act(() => {
      authClient.reportUnauthenticated()
    })
    expect(await main().findByRole("alert")).toHaveTextContent(
      "Sign in again to check these two versions.",
    )
    expect(main().getByRole("heading", { name: fault })).toBeInTheDocument()
    expect(
      main().getByRole("link", { name: /^Open the version saved on/ }),
    ).toBeInTheDocument()
  })

  it("reads again only the version that failed to load", async () => {
    const user = userEvent.setup()
    let published = offline
    const { getSnapshot } = await renderPage({ published: () => published() })
    const retry = await main().findByRole("button", { name: "Retry" })
    getSnapshot.mockClear()
    published = loaded(PUBLISHED)
    await user.click(retry)

    await findBanner()
    expect(getSnapshot.mock.calls.map(([, id]) => id)).toEqual([PUBLISHED_ID])
  })

  it("keeps the comparison when a refresh fails, naming the version it failed for", async () => {
    const user = userEvent.setup()
    // Saved in the draft's minute, so only the seconds say which.
    const sameMinute = loaded({
      ...PUBLISHED,
      createdAt: new Date(2027, 2, 18, 16, 20, 42).toISOString(),
    })
    let published = sameMinute
    const { queryClient } = await renderPage({ published: () => published() })
    await findBanner()

    published = offline
    await act(() => queryClient.refetchQueries({ type: "active" }))
    const alert = await main().findByRole("alert")
    expect(alert).toHaveTextContent(
      "Couldn't refresh the version saved on 18 March 2027, 16:20:42",
    )
    expect(card(/Tests/).getByText("Added")).toBeInTheDocument()

    published = sameMinute
    await user.click(within(alert).getByRole("button", { name: "Retry" }))
    await waitFor(() => {
      expect(main().queryByRole("alert")).toBeNull()
    })
  })

  it("asks once to sign in again, over the comparison or in its place", async () => {
    const { authClient, router } = await renderPage()
    await findBanner()
    act(() => {
      authClient.reportUnauthenticated()
    })
    expect(await main().findAllByRole("alert")).toHaveLength(1)
    expect(main().getByRole("alert")).toHaveTextContent(
      "Sign in again to check these two versions.",
    )
    expect(card(/Tests/).getByText("Added")).toBeInTheDocument()

    // With one version unread, the other can still be opened.
    await act(() =>
      router.navigate({
        ...tenantLinks("dhcw").comparison(ROADMAP.id, DRAFT_ID, UNKNOWN_ID),
      }),
    )
    expect(
      await main().findByRole("link", { name: /^Open the version saved on/ }),
    ).toBeInTheDocument()
    expect(main().getAllByRole("alert")).toHaveLength(1)
    expect(main().queryByText(/couldn't be opened/)).toBeNull()
  })

  it("discloses nothing of a roadmap the reader can't open", async () => {
    const { getSnapshot } = await renderPage({
      path: COMPARISON_PATH.replace("nhs-wales-app", "someone-elses"),
    })
    expect(
      await main().findByRole("heading", {
        level: 1,
        name: "Saved version not available",
      }),
    ).toBeInTheDocument()
    expect(getSnapshot).not.toHaveBeenCalled()
  })
})
