import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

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
import { TABLET_WIDTH, WIDER_THAN_A_PHONE } from "@/lib/use-media-query"
import { deferred } from "@/test/deferred"
import { matchMediaQueries } from "@/test/media-query"
import { renderWithProviders } from "@/test/render-with-providers"

import { editRoadmap } from "../editing/pending-changes"
import { tenantLinks } from "../navigation/workspace-links"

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
      getSnapshot,
      listSnapshots: () =>
        Promise.resolve({
          status: "loaded",
          page: { snapshots: [], nextBeforeRevision: null },
        }),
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
    const orderOn = (name: string) =>
      within(now.getByRole("list", { name }))
        .getAllByRole("listitem")
        .map(({ textContent }) => textContent)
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
      // Unlike its own page, with no other version to choose here.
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
        main().getByRole("link", { name: "Back to shared draft" }),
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
