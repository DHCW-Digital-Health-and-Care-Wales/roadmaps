import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { RoadmapSnapshotDetail } from "@/domain/roadmap/roadmap-snapshot"
import type {
  ListSnapshotsOptions,
  ListSnapshotsOutcome,
} from "@/domain/roadmap/roadmap-snapshots-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { makeSnapshotDetail } from "@/domain/roadmap/testing/test-snapshot"
import { AppError } from "@/lib/errors"
import { deferred } from "@/test/deferred"
import { renderWithProviders } from "@/test/render-with-providers"

import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { expectOpeningFocus } from "../testing/opening-focus"
import { createInMemorySnapshotsRepository } from "../testing/in-memory-snapshots-repository"

const DRAFT_PATH = "/dhcw/roadmaps/nhs-wales-app"
const id = (revision: number) =>
  `019b0000-0000-7000-8000-0000000010${String(revision).padStart(2, "0")}`

/** Twelve versions saved a day apart from 1 March 2027 at 10:00: 9 is public, 12 the draft. */
const VERSIONS = Array.from({ length: 12 }, (_, index) => {
  const revision = index + 1
  return makeSnapshotDetail(id(revision), {
    revision,
    createdAt: new Date(2027, 2, revision, 10).toISOString(),
    note: `Save ${String(revision)}`,
    isPublished: revision === 9,
    isLatestDraft: revision === 12,
    lastPublishedAt: revision === 9 ? "2027-03-09T11:00:00Z" : null,
    items: [
      createTestRoadmapItem("Bookings", {
        id: "Bookings",
        placement: "now",
        description: { en: `Wording ${String(revision)}`, cy: "" },
      }),
    ],
  })
})

/** The roadmap as the API lists it once it has `versions`. */
function roadmapOf(versions: readonly RoadmapSnapshotDetail[]) {
  const latest = versions.find(({ isLatestDraft }) => isLatestDraft)
  const active = versions.find(({ isPublished }) => isPublished)
  return createTestRoadmap("nhs-wales-app", "NHS Wales App", {
    published: active !== undefined,
    draftStatus: {
      latestSnapshotId: latest?.id ?? "",
      publication: active
        ? { snapshotId: active.id, publishedAt: active.lastPublishedAt ?? "" }
        : null,
      hasUnpublishedChanges: latest !== active,
    },
  })
}

/** `VERSIONS` once a colleague has published `revision`. */
const publishing = (revision: number) =>
  VERSIONS.map((version) => ({
    ...version,
    isPublished: version.revision === revision,
    lastPublishedAt:
      version.revision === revision
        ? "2027-03-13T09:00:00Z"
        : version.lastPublishedAt,
  }))

/** Renders `path` over `versions`, oldest first, listed as the API does. */
async function renderPage(
  path: string,
  versions: readonly RoadmapSnapshotDetail[] = VERSIONS,
) {
  const listSnapshots = vi.fn(
    (
      _roadmap: unknown,
      {
        filter,
        limit = 10,
        beforeRevision = Infinity,
      }: ListSnapshotsOptions = {},
    ): Promise<ListSnapshotsOutcome> => {
      const matching = versions
        .toReversed()
        .filter(
          ({ revision, lastPublishedAt }) =>
            revision < beforeRevision &&
            (filter !== "published" || lastPublishedAt !== null),
        )
      const snapshots = matching.slice(0, limit)
      return Promise.resolve({
        status: "loaded",
        page: {
          snapshots,
          nextBeforeRevision:
            matching.length > limit
              ? (snapshots.at(-1)?.revision ?? null)
              : null,
        },
      })
    },
  )
  const roadmap = roadmapOf(versions)
  const repository = createInMemoryRoadmapRepository([roadmap], {
    [roadmap.id]: [],
  })
  const rendered = await renderWithProviders({
    path,
    authMode: "api",
    authState: apiConnected(createTestApiSession()),
    repository,
    snapshotsRepositoryFor: () => ({
      ...createInMemorySnapshotsRepository({ snapshots: [] }),
      getSnapshot: (_roadmap, wanted) => {
        const snapshot = versions.find((version) => version.id === wanted)
        return Promise.resolve(
          snapshot ? { status: "loaded", snapshot } : { status: "not-found" },
        )
      },
      listSnapshots,
    }),
  })
  return {
    ...rendered,
    repository,
    listSnapshots,
    path: () => rendered.router.state.location.pathname,
  }
}

const main = () => within(screen.getByRole("main"))
const findTrigger = () => main().findByRole("button", { name: "Compare with…" })

/** Opens **Compare with…** and answers its items once the versions are read. */
async function openMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await findTrigger())
  const menu = await screen.findByRole("menu")
  await waitFor(() => {
    expect(within(menu).queryByText("Loading versions…")).toBeNull()
  })
  return within(menu)
}

const itemsOf = (menu: Awaited<ReturnType<typeof openMenu>>) =>
  menu.getAllByRole("menuitem").map(({ textContent }) => textContent)

async function openPicker(user: ReturnType<typeof userEvent.setup>) {
  const menu = await openMenu(user)
  await user.click(menu.getByRole("menuitem", { name: "Another version…" }))
  const panel = await screen.findByRole("dialog", { name: "Version history" })
  await within(panel).findByRole("list", { name: "Saved versions" })
  return within(panel)
}

async function expectComparison(
  from: string,
  to: string,
  name = "Compare versions",
) {
  const banner = await main().findByRole("region", {
    name,
  })
  await waitFor(() => {
    expect(banner).toHaveFocus()
  })
  expect(banner).toHaveTextContent(new RegExp(`From${from}.*To${to}`))
}

describe("Compare with… on a saved version (STY-286)", () => {
  it("offers the useful versions first, compares one and comes back (S1, S2, S7)", async () => {
    const user = userEvent.setup()
    const { path } = await renderPage(`${DRAFT_PATH}/snapshots/${id(6)}`)
    const menu = await openMenu(user)
    expect(
      menu.getByText("Compare the version saved on 6 March 2027, 10:00 with"),
    ).toBeInTheDocument()
    expect(itemsOf(menu)).toEqual([
      "The version before it5 March 2027, 10:00, Carys Evans",
      "What the public sees now9 March 2027, 10:00, Carys Evans",
      "The latest draft12 March 2027, 10:00, Carys Evans",
      "Another version…",
    ])

    // An older version than the one open is still From.
    await user.click(menu.getByRole("menuitem", { name: /version before it/ }))
    await expectComparison("5 March 2027, 10:00", "6 March 2027, 10:00")
    expect(path()).toBe(`${DRAFT_PATH}/snapshots/${id(6)}/compare/${id(5)}`)

    const comparing = await openMenu(user)
    expect(itemsOf(comparing).at(-1)).toBe("Stop comparing")
    await user.click(
      comparing.getByRole("menuitem", { name: "Stop comparing" }),
    )
    await main().findByRole("region", { name: "Earlier version" })
    expect(path()).toBe(`${DRAFT_PATH}/snapshots/${id(6)}`)
  })

  it("says when the version before is also what the public sees, and tells apart saves of one minute (S1, S2)", async () => {
    const user = userEvent.setup()
    const at = (seconds: number) =>
      new Date(2027, 2, 18, 9, 5, seconds).toISOString()
    await renderPage(`${DRAFT_PATH}/snapshots/${id(2)}`, [
      makeSnapshotDetail(id(1), {
        createdAt: at(10),
        isPublished: true,
        lastPublishedAt: at(20),
      }),
      makeSnapshotDetail(id(2), {
        revision: 2,
        createdAt: at(42),
        isLatestDraft: true,
      }),
    ])
    const menu = await openMenu(user)
    expect(
      menu.getByText(
        "Compare the version saved on 18 March 2027, 09:05:42 with",
      ),
    ).toBeInTheDocument()
    expect(itemsOf(menu)).toEqual([
      "The version before it18 March 2027, 09:05:10, Carys EvansPublished version",
    ])
  })

  it("says so when there is no other version (S1)", async () => {
    const user = userEvent.setup()
    await renderPage(`${DRAFT_PATH}/snapshots/${id(1)}`, [
      makeSnapshotDetail(id(1), { isLatestDraft: true }),
    ])
    expect(itemsOf(await openMenu(user))).toEqual([
      "This roadmap has no other saved version yet.",
    ])
  })

  it("keeps the keyboard's place while the versions load, and still offers Version history when they can't (S9)", async () => {
    const user = userEvent.setup()
    const { listSnapshots } = await renderPage(
      `${DRAFT_PATH}/snapshots/${id(6)}`,
    )
    const pending = deferred<never>()
    listSnapshots.mockReturnValue(pending.promise)
    const trigger = await findTrigger()
    act(() => {
      trigger.focus()
    })
    await user.keyboard("{Enter}")
    await expectOpeningFocus(() =>
      screen.getByRole("menuitem", { name: "Loading versions…" }),
    )

    act(() => {
      pending.reject(new AppError("unknown"))
    })
    const message = await screen.findByRole("menuitem", {
      name: "Couldn't load the versions to compare with.",
    })
    expect(message).toHaveFocus()
    expect(
      screen.getByRole("menuitem", { name: "Another version…" }),
    ).toBeInTheDocument()
  })
})

describe("Compare with… opened again (STY-286 S1)", () => {
  it("offers no version it read before, once the public's may have changed", async () => {
    const user = userEvent.setup()
    const { listSnapshots } = await renderPage(
      `${DRAFT_PATH}/snapshots/${id(6)}`,
    )
    const menu = await openMenu(user)
    expect(
      menu.getByRole("menuitem", { name: /^What the public sees now9 March/ }),
    ).toBeInTheDocument()
    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("menu")).toBeNull()
    })

    // One of its reads failing is enough: nothing says what is public now.
    listSnapshots.mockRejectedValueOnce(new AppError("unknown"))
    expect(itemsOf(await openMenu(user))).toEqual([
      "Couldn't load the versions to compare with.",
      "Another version…",
    ])
  })

  it("offers none until the roadmap is read again, which says what a comparison calls them (S2)", async () => {
    const user = userEvent.setup()
    const { repository } = await renderPage(`${DRAFT_PATH}/snapshots/${id(6)}`)
    const pending = deferred<never>()
    const listRoadmaps = vi
      .spyOn(repository, "listRoadmaps")
      .mockReturnValue(pending.promise)
    await user.click(await findTrigger())
    await waitFor(() => {
      expect(listRoadmaps).toHaveBeenCalled()
    })
    const menu = within(screen.getByRole("menu"))
    expect(itemsOf(menu)).toEqual(["Loading versions…"])

    act(() => {
      pending.reject(new AppError("unknown"))
    })
    await menu.findByRole("menuitem", { name: "Another version…" })
    expect(itemsOf(menu)).toEqual([
      "Couldn't load the versions to compare with.",
      "Another version…",
    ])
  })

  it.each([
    {
      label: "before the versions were (S2)",
      listed: publishing(12),
      roadmap: VERSIONS,
    },
    {
      label: "after they were (S2)",
      listed: VERSIONS,
      roadmap: publishing(12),
    },
  ])(
    "offers none where a version was published and the roadmap was read $label",
    async ({ listed, roadmap }) => {
      const user = userEvent.setup()
      const { repository } = await renderPage(
        `${DRAFT_PATH}/snapshots/${id(6)}`,
        listed,
      )
      vi.spyOn(repository, "listRoadmaps").mockResolvedValue([
        roadmapOf(roadmap),
      ])
      expect(itemsOf(await openMenu(user))).toEqual([
        "Couldn't load the versions to compare with.",
        "Another version…",
      ])
    },
  )

  it("asks once where the versions are refused", async () => {
    const user = userEvent.setup()
    const { listSnapshots } = await renderPage(
      `${DRAFT_PATH}/snapshots/${id(6)}`,
    )
    listSnapshots.mockResolvedValue({ status: "not-found" })
    expect(itemsOf(await openMenu(user))).toEqual([
      "Couldn't load the versions to compare with.",
      "Another version…",
    ])
    expect(listSnapshots).toHaveBeenCalledTimes(3)
  })
})

describe("Another version… (STY-286 S10)", () => {
  it("chooses from Version history, where the version kept can't be chosen", async () => {
    const user = userEvent.setup()
    const { path } = await renderPage(`${DRAFT_PATH}/snapshots/${id(6)}`)
    const panel = await openPicker(user)
    expect(
      panel.getByText(
        "Choose a version to compare with the one saved on 6 March 2027, 10:00.",
      ),
    ).toBeInTheDocument()
    const rows = panel.getAllByRole("listitem")
    const chosen = rows.filter((row) => !within(row).queryByRole("link"))
    expect(chosen).toHaveLength(1)
    expect(chosen[0]).toHaveTextContent(
      /^6 March 2027, 10:00.*Already chosen.*Save 6$/,
    )

    // The version kept was never published, which is no matter here.
    await user.click(panel.getByRole("button", { name: "Published versions" }))
    await waitFor(() => {
      expect(panel.getAllByRole("listitem")).toHaveLength(1)
    })
    expect(panel.queryByText(/hasn't been published/)).toBeNull()

    await user.click(panel.getByRole("button", { name: "All versions" }))
    await user.click(
      await panel.findByRole("button", { name: "Load older versions" }),
    )
    await user.click(
      await panel.findByRole("link", {
        name: "1 March 2027, 10:00 — compare with this version",
      }),
    )
    await expectComparison("1 March 2027, 10:00", "6 March 2027, 10:00")
    expect(path()).toBe(`${DRAFT_PATH}/snapshots/${id(6)}/compare/${id(1)}`)
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("tells a listed version from the one kept, saved in the same minute but not listed", async () => {
    const user = userEvent.setup()
    const [first, second, ...rest] = VERSIONS
    if (!first || !second) throw new Error("no versions")
    const at = (seconds: number) =>
      new Date(2027, 2, 1, 9, 5, seconds).toISOString()
    await renderPage(`${DRAFT_PATH}/snapshots/${id(2)}`, [
      { ...first, createdAt: at(10), lastPublishedAt: at(20) },
      { ...second, createdAt: at(42) },
      ...rest,
    ])
    const panel = await openPicker(user)
    await user.click(panel.getByRole("button", { name: "Published versions" }))
    expect(
      await panel.findByRole("link", { name: /^1 March 2027, 09:05:10/ }),
    ).toBeInTheDocument()
    expect(
      panel.getByText(/the one saved on 1 March 2027, 09:05:42/),
    ).toBeInTheDocument()
  })

  it.each([
    { label: "the panel is closed", role: "button", name: "Done" },
    {
      label: "the version already shown is chosen",
      role: "link",
      name: /^5 March 2027/,
    },
  ])(
    "gives focus back to Compare with… when $label",
    async ({ role, name }) => {
      const user = userEvent.setup()
      const { path } = await renderPage(
        `${DRAFT_PATH}/snapshots/${id(6)}/compare/${id(5)}`,
      )
      const panel = await openPicker(user)
      await user.click(panel.getByRole(role, { name }))
      await waitFor(() => {
        expect(
          main().getByRole("button", { name: "Compare with…" }),
        ).toHaveFocus()
      })
      expect(path()).toBe(`${DRAFT_PATH}/snapshots/${id(6)}/compare/${id(5)}`)
    },
  )

  it("leaves History opening the version chosen", async () => {
    const user = userEvent.setup()
    const { path } = await renderPage(`${DRAFT_PATH}/snapshots/${id(6)}`)
    await user.click(await main().findByRole("button", { name: "History" }))
    await user.click(await screen.findByRole("link", { name: /^5 March 2027/ }))
    await waitFor(() => {
      expect(path()).toBe(`${DRAFT_PATH}/snapshots/${id(5)}`)
    })
  })
})

describe("Compare with… on a comparison (STY-286)", () => {
  it.each([
    {
      label: "saved version it was started from (S7)",
      from: `${DRAFT_PATH}/snapshots/${id(6)}/compare/${id(9)}`,
      to: `${DRAFT_PATH}/snapshots/${id(6)}/compare/${id(5)}`,
      older: "5 March 2027, 10:00",
      newer: "6 March 2027, 10:00",
      left: `${DRAFT_PATH}/snapshots/${id(6)}`,
    },
    {
      label: "latest draft where it was started from the shared draft (S11)",
      from: `${DRAFT_PATH}/compare/${id(12)}/${id(9)}`,
      to: `${DRAFT_PATH}/compare/${id(12)}/${id(11)}`,
      older: "11 March 2027, 10:00",
      newer: "12 March 2027, 10:00",
      left: DRAFT_PATH,
    },
  ])(
    "changes the other version and keeps the $label",
    async ({ from, to, older, newer, left }) => {
      const user = userEvent.setup()
      const { path } = await renderPage(from)
      const menu = await openMenu(user)
      expect(menu.getByRole("menuitem", { current: true })).toHaveTextContent(
        /What the public sees now.*Shown/,
      )
      await user.click(
        menu.getByRole("menuitem", { name: /version before it/ }),
      )
      await expectComparison(older, newer)
      expect(path()).toBe(to)

      await user.click(
        (await openMenu(user)).getByRole("menuitem", {
          name: "Stop comparing",
        }),
      )
      await waitFor(() => {
        expect(path()).toBe(left)
      })
    },
  )

  it("says a version is what the public sees now as the menu does, though it was last read as the draft (S2)", async () => {
    const user = userEvent.setup()
    const versions = [...VERSIONS]
    const { repository } = await renderPage(
      `${DRAFT_PATH}/snapshots/${id(6)}/compare/${id(12)}`,
      versions,
    )
    await expectComparison("6 March 2027, 10:00", "12 March 2027, 10:00")
    expect(main().getByText("Latest draft")).toBeInTheDocument()
    await user.click(
      (await openMenu(user)).getByRole("menuitem", {
        name: /version before it/,
      }),
    )
    await expectComparison("5 March 2027, 10:00", "6 March 2027, 10:00")

    // A colleague publishes the draft.
    versions.splice(0, versions.length, ...publishing(12))
    vi.spyOn(repository, "listRoadmaps").mockResolvedValue([
      roadmapOf(versions),
    ])
    await user.click(
      (await openMenu(user)).getByRole("menuitem", {
        name: /^What the public sees now12 March/,
      }),
    )
    await expectComparison("6 March 2027, 10:00", "12 March 2027, 10:00")
    expect(main().getByText("Published version")).toBeInTheDocument()
    expect(main().queryByText("Latest draft")).toBeNull()
  })

  it.each([
    {
      label: "isn't offered on a review started from the shared draft",
      path: `${DRAFT_PATH}/compare/${id(12)}/${id(9)}`,
      offered: false,
    },
    {
      label: "is offered on a review started from a saved version",
      path: `${DRAFT_PATH}/snapshots/${id(9)}/compare/${id(12)}`,
      offered: true,
    },
  ])(
    "Stop comparing $label, on any of its pages (STY-303 S7)",
    async ({ path, offered }) => {
      const user = userEvent.setup()
      await renderPage(path)
      await main().findByRole("region", { name: "Review changes" })
      for (const page of ["Changes", "Latest draft"]) {
        await user.click(main().getByRole("tab", { name: page }))
        const menu = await openMenu(user)
        expect(itemsOf(menu).includes("Stop comparing")).toBe(offered)
        await user.keyboard("{Escape}")
        await waitFor(() => {
          expect(screen.queryByRole("menu")).toBeNull()
        })
      }
    },
  )

  it("offers Stop comparing while the versions load, and when they can't (STY-303 S7)", async () => {
    const user = userEvent.setup()
    const { listSnapshots } = await renderPage(
      `${DRAFT_PATH}/snapshots/${id(6)}/compare/${id(9)}`,
    )
    const pending = deferred<never>()
    listSnapshots.mockReturnValue(pending.promise)
    await user.click(await findTrigger())
    const menu = within(await screen.findByRole("menu"))
    expect(itemsOf(menu)).toEqual(["Loading versions…", "Stop comparing"])
    act(() => {
      pending.reject(new AppError("unknown"))
    })
    await menu.findByRole("menuitem", { name: "Another version…" })
    expect(itemsOf(menu)).toEqual([
      "Couldn't load the versions to compare with.",
      "Another version…",
      "Stop comparing",
    ])
  })

  it("changes a version that couldn't be opened, but not beside one that couldn't be kept (S8)", async () => {
    const user = userEvent.setup()
    const { router } = await renderPage(
      `${DRAFT_PATH}/snapshots/${id(6)}/compare/${id(99)}`,
    )
    const menu = await openMenu(user)
    expect(itemsOf(menu).at(-1)).toBe("Stop comparing")
    await user.click(menu.getByRole("menuitem", { name: /version before it/ }))
    await expectComparison("5 March 2027, 10:00", "6 March 2027, 10:00")

    await act(() =>
      router.navigate({
        to: `${DRAFT_PATH}/snapshots/${id(99)}/compare/${id(6)}`,
      }),
    )
    expect(
      await main().findByRole("link", { name: "Stop comparing" }),
    ).toHaveAttribute("href", `${DRAFT_PATH}/snapshots/${id(99)}`)
    expect(main().queryByRole("button", { name: "Compare with…" })).toBeNull()
  })

  it("keeps the shared draft's place through a saved version's comparison", async () => {
    const user = userEvent.setup()
    await renderPage(DRAFT_PATH)
    await user.click(
      await main().findByRole("link", { name: "View published version" }),
    )
    const menu = await openMenu(user)
    await user.click(menu.getByRole("menuitem", { name: /latest draft/ }))
    await expectComparison(
      "9 March 2027, 10:00",
      "12 March 2027, 10:00",
      "Review changes",
    )

    await user.click(main().getByRole("link", { name: "Back to shared draft" }))
    await waitFor(() => {
      expect(
        main().getByRole("link", { name: "View published version" }),
      ).toHaveFocus()
    })
  })
})
