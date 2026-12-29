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
import type { AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapSnapshotDetail } from "@/domain/roadmap/roadmap-snapshot"
import type { ReadSnapshotOutcome } from "@/domain/roadmap/roadmap-snapshots-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { makeSnapshotDetail } from "@/domain/roadmap/testing/test-snapshot"
import type { Language } from "@/i18n"
import { AppError } from "@/lib/errors"
import {
  REDUCED_MOTION,
  TABLET_WIDTH,
  WIDER_THAN_A_PHONE,
} from "@/lib/use-media-query"
import { deferred } from "@/test/deferred"
import { matchMediaQueries } from "@/test/media-query"
import { renderWithProviders } from "@/test/render-with-providers"

import { COMPARISON_VIEW_STORAGE_KEY } from "../comparison/use-comparison-view"
import { editRoadmap } from "../editing/pending-changes"
import { tenantLinks } from "../navigation/workspace-links"
import { createInMemorySnapshotsRepository } from "../testing/in-memory-snapshots-repository"

const PUBLISHED_ID = "019b0000-0000-7000-8000-000000001001"
const DRAFT_ID = "019b0000-0000-7000-8000-000000001002"
const UNKNOWN_ID = "019b0000-0000-7000-8000-000000009999"
const DRAFT_PATH = "/dhcw/roadmaps/nhs-wales-app"
const COMPARISON_PATH = `${DRAFT_PATH}/compare/${DRAFT_ID}/${PUBLISHED_ID}`

const item = (
  id: string,
  placement: "now" | "next",
  description: { en: string; cy: string } | null = null,
) => createTestRoadmapItem(id, { id, placement, description })

const PUBLISHED = makeSnapshotDetail(PUBLISHED_ID, {
  revision: 4,
  createdAt: new Date(2027, 0, 21, 10, 40).toISOString(),
  author: { kind: "person", displayName: "Rhys Pritchard" },
  note: "January review with the health boards",
  isPublished: true,
  items: [
    item("Referrals", "now", { en: "Send a referral", cy: "" }),
    item("Letters", "now"),
    item("Bookings", "now", { en: "Book online", cy: "Archebu ar-lein" }),
    item("Records", "next"),
    item("Reminders", "next"),
  ],
})

const DRAFT = makeSnapshotDetail(DRAFT_ID, {
  revision: 6,
  createdAt: new Date(2027, 2, 18, 16, 20).toISOString(),
  author: { kind: "person", displayName: "Carys Evans" },
  note: null,
  isLatestDraft: true,
  items: [
    item("Bookings", "now", { en: "Book by phone", cy: "Archebu ar-lein" }),
    item("Referrals", "now", { en: "Send your referral", cy: "" }),
    item("Records", "now"),
    item("Reminders", "next"),
    item("Tests", "next"),
  ],
})

const ROADMAP = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
  published: true,
  canEdit: true,
  canPublish: true,
  draftStatus: {
    latestSnapshotId: DRAFT_ID,
    publication: {
      snapshotId: PUBLISHED_ID,
      publishedAt: "2027-01-21T11:00:00Z",
    },
    hasUnpublishedChanges: true,
  },
})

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

type Read = () => Promise<ReadSnapshotOutcome>

const loaded =
  (snapshot: RoadmapSnapshotDetail): Read =>
  () =>
    Promise.resolve({ status: "loaded", snapshot })

function main() {
  return within(screen.getByRole("main"))
}

/** Renders `path` with the two versions as read, or as `reads` answers for either. */
async function renderPage({
  path = COMPARISON_PATH,
  published = loaded(PUBLISHED),
  draft = loaded(DRAFT),
  roadmap = ROADMAP,
  language = "en",
  authState = apiConnected(createTestApiSession()),
}: {
  path?: string
  published?: Read
  draft?: Read
  roadmap?: Roadmap
  language?: Language
  authState?: AuthState
} = {}) {
  const getSnapshot = vi.fn((_roadmap: Roadmap, id: string) => {
    if (id === PUBLISHED_ID) return published()
    if (id === DRAFT_ID) return draft()
    return Promise.resolve<ReadSnapshotOutcome>({ status: "not-found" })
  })
  const rendered = await renderWithProviders({
    path,
    authMode: "api",
    authState,
    roadmaps: [roadmap],
    roadmapItems: { [ROADMAP.id]: DRAFT.items },
    language,
    snapshotsRepositoryFor: () => ({
      ...createInMemorySnapshotsRepository({ snapshots: [] }),
      getSnapshot,
    }),
  })
  return { ...rendered, getSnapshot }
}

const findBanner = () =>
  main().findByRole("region", { name: "Compare versions" })

/** The card of the item headed `title`. */
function card(title: RegExp) {
  const found = main()
    .getAllByRole("article")
    .find((article) =>
      title.test(within(article).getByRole("heading").textContent),
    )
  if (!found) throw new Error(`No card for ${String(title)}`)
  return within(found)
}

/** The horizon or section headed `name`. */
const section = (name: string) => within(main().getByRole("region", { name }))

/** Now's items in the order of the version saved on `day`. */
const orderOn = (day: string) =>
  within(section("Now, 3 items").getByRole("list", { name: day }))
    .getAllByRole("listitem")
    .map(({ textContent }) => textContent)

afterEach(() => {
  vi.restoreAllMocks()
})

describe("See what's changed on the shared draft (STY-278 S11, S7)", () => {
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
      await main().findByRole("link", { name: "See what's changed" }),
    )

    const banner = await findBanner()
    await waitFor(() => {
      expect(banner).toHaveFocus()
    })
    expect(router.state.location.pathname).toBe(COMPARISON_PATH)
    expect(main().queryByText(/My private title/)).toBeNull()

    await user.click(main().getByRole("link", { name: "Stop comparing" }))
    await waitFor(() => {
      expect(
        main().getByRole("link", { name: "See what's changed" }),
      ).toHaveFocus()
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
    await renderPage({ path: DRAFT_PATH, roadmap })
    expect(
      await main().findByRole("button", { name: "History" }),
    ).toBeInTheDocument()
    expect(
      main().queryByRole("link", { name: "See what's changed" }),
    ).toBeNull()
  })

  it("is offered to a member who can't change the roadmap", async () => {
    await renderPage({
      path: DRAFT_PATH,
      roadmap: { ...ROADMAP, canEdit: false, canPublish: false },
    })
    expect(
      await main().findByRole("link", { name: "See what's changed" }),
    ).toBeInTheDocument()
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
          name: "Compare versions",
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

  it.each([WIDER_THAN_A_PHONE, TABLET_WIDTH])(
    "keeps Show what's the same in the banner only from a tablet's width (%s)",
    async (query) => {
      matchMediaQueries(query)
      await renderPage()
      const banner = await findBanner()
      expect(
        banner.contains(
          main().getByRole("button", { name: "Show what's the same" }),
        ),
      ).toBe(query === TABLET_WIDTH)
    },
  )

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
      await main().findByRole("region", { name: "Cymharu fersiynau" }),
    ).toBeInTheDocument()
    expect(card(/Bookings/).getByText("Disgrifiad (Saesneg)")).toBeVisible()
    expect(card(/Referrals/).getByText("Disgrifiad")).toBeVisible()
    expect(
      main().getByRole("link", { name: "Rhoi'r gorau i gymharu" }),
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

  /** Gives the page a layout, which jsdom has none of. */
  function layOut() {
    let scrollY = 0
    vi.spyOn(window, "scrollY", "get").mockImplementation(() => scrollY)
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        return new DOMRect(0, startOf(this.id) - scrollY, 100, 100)
      },
    )
    let foot = FOOT
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(
      () => foot,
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
    return { growWindow, nextFrames, scrollThrough, scrollIntoView, glide }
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
    await main().findByRole("region", { name: "Cymharu fersiynau" })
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

describe("Before and after (STY-280)", () => {
  /** Gives the page's content `px` of room, which jsdom has none of, then what it is told. */
  function giveRoom(px: number) {
    let room = px
    const measured: (() => void)[] = []
    vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(
      function (this: Element) {
        return this === document.documentElement ? window.innerWidth : room
      },
    )
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(onResize: () => void) {
          measured.push(onResize)
        }
        observe = () => undefined
        disconnect = () => undefined
      },
    )
    Object.defineProperty(document, "fonts", {
      value: { ready: Promise.resolve() },
      configurable: true,
    })
    onTestFinished(() => {
      vi.unstubAllGlobals()
      Reflect.deleteProperty(document, "fonts")
    })
    return (next: number) => {
      room = next
      act(() => {
        for (const measure of measured) measure()
      })
    }
  }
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
    expect(main().getAllByText("Order changed")).toHaveLength(1)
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
      expect(
        main().getByRole("link", { name: "Stop comparing" }),
      ).toHaveAttribute("href", expect.stringMatching(`${DRAFT_PATH}$`))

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
