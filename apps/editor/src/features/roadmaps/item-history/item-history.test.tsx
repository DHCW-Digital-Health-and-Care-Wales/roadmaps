import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import {
  comparedItemFields,
  editedItemFields,
} from "@/domain/roadmap/compared-fields"
import type { ItemSave } from "@/domain/roadmap/item-history"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { RoadmapSnapshotDetail } from "@/domain/roadmap/roadmap-snapshot"
import type {
  ListItemHistoryOptions,
  ListItemHistoryOutcome,
} from "@/domain/roadmap/roadmap-snapshots-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { makeSnapshotDetail } from "@/domain/roadmap/testing/test-snapshot"
import type { Language } from "@/i18n"
import { AppError } from "@/lib/errors"
import { TABLET_WIDTH } from "@/lib/use-media-query"
import { matchMediaQueries } from "@/test/media-query"
import { renderWithProviders } from "@/test/render-with-providers"

import { ITEMS_VIEW_STORAGE_KEY } from "../hooks/use-items-view"
import { marked } from "../testing/marked"
import { expectOpeningFocus } from "../testing/opening-focus"

const ROADMAP = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
  itemsLocation: "c0ffee00-0000-4000-8000-000000000010",
})
const PATH = `/dhcw/roadmaps/${ROADMAP.id}`
const snapshotId = (revision: number) =>
  `019b0000-0000-7000-8000-${String(revision).padStart(12, "0")}`

const REMINDERS = createTestRoadmapItem("Appointment reminders", {
  id: "019b0000-0000-7000-8000-000000002001",
  placement: "now",
})
const BOOKING = createTestRoadmapItem("GP booking", {
  id: "019b0000-0000-7000-8000-000000002002",
  placement: "next",
})

/** The version saved on day `revision` of November 2026. */
const version = (
  revision: number,
  overrides: Partial<RoadmapSnapshotDetail> = {},
) =>
  makeSnapshotDetail(snapshotId(revision), {
    revision,
    createdAt: new Date(2026, 10, revision, 9, 30).toISOString(),
    note: null,
    items: [REMINDERS, BOOKING],
    ...overrides,
  })

const VIEWING = 7
const NOTHING = { removed: [], added: [] }

const retitled = (
  revision: number,
  overrides: Partial<RoadmapSnapshotDetail> = {},
): ItemSave => ({
  snapshot: version(revision, overrides),
  change: {
    kind: "edited",
    route: null,
    fields: editedItemFields({
      texts: [
        {
          field: "title",
          language: "en",
          hadWelsh: false,
          before: "Reminders",
          after: "Appointment reminders",
        },
      ],
      tags: NOTHING,
      organisations: NOTHING,
    }),
  },
})

const added = (revision: number, item: RoadmapItem): ItemSave => ({
  snapshot: version(revision),
  change: {
    kind: "added",
    placement: "next",
    fields: comparedItemFields(item, item, new Map()),
  },
})

const page = (
  saves: readonly ItemSave[],
  nextBeforeRevision: number | null = null,
): ListItemHistoryOutcome => ({
  status: "loaded",
  page: { saves, nextBeforeRevision },
})

type History = (
  itemId: string,
  options?: ListItemHistoryOptions,
) => Promise<ListItemHistoryOutcome>

async function openVersion({
  history = () => Promise.resolve(page([retitled(VIEWING)])),
  language = "en",
  path = `${PATH}/snapshots/${snapshotId(VIEWING)}`,
}: { history?: History; language?: Language; path?: string } = {}) {
  const listItemHistory = vi.fn(history)
  const getSnapshot = vi.fn((_roadmap: unknown, id: string) =>
    Promise.resolve({
      status: "loaded" as const,
      snapshot: version(Number(id.slice(-12))),
    }),
  )
  const rendered = await renderWithProviders({
    path,
    authMode: "api",
    authState: apiConnected(createTestApiSession()),
    roadmaps: [ROADMAP],
    roadmapItems: { [ROADMAP.id]: [REMINDERS] },
    language,
    snapshotsRepositoryFor: () => ({
      getSnapshot,
      listSnapshots: () =>
        Promise.resolve({
          status: "loaded",
          page: { snapshots: [], nextBeforeRevision: null },
        }),
      listItemHistory: (_roadmap, itemId, options) =>
        listItemHistory(itemId, options),
    }),
  })
  return { ...rendered, listItemHistory, getSnapshot }
}

const historyButton = (name = "History of Appointment reminders") =>
  within(screen.getByRole("main")).findByRole("button", { name })

/** Opens an item's history, once its heading has focus. */
async function openHistory(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await historyButton())
  const panel = await screen.findByRole("dialog", { name: "Item history" })
  await expectOpeningFocus(() =>
    within(panel).getByRole("heading", { name: "Item history" }),
  )
  return within(panel)
}

type Panel = Awaited<ReturnType<typeof openHistory>>

const entries = async (panel: Panel) =>
  within(await panel.findByRole("list", { name: "Saved versions" }))
    .getAllByRole("listitem")
    .filter(({ dataset }) => dataset.slot?.startsWith("snapshot-row"))

const loadOlder = (panel: Panel) =>
  panel.findByRole("button", { name: "Load older versions" })

describe("Item history on a saved version (STY-282)", () => {
  it("opens from an item's card and gives focus back to its button (S1)", async () => {
    const user = userEvent.setup()
    const { listItemHistory } = await openVersion()

    const panel = await openHistory(user)
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription(
      "Appointment reminders",
    )
    await entries(panel)
    expect(listItemHistory.mock.calls.map(([itemId]) => itemId)).toEqual([
      REMINDERS.id,
    ])

    await user.click(panel.getByRole("button", { name: "Done" }))
    await waitFor(async () => {
      expect(await historyButton()).toHaveFocus()
    })
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("says who, when, why and what of each save, in a comparison's words (S2)", async () => {
    const user = userEvent.setup()
    const moved: ItemSave = {
      snapshot: version(5),
      change: {
        kind: "edited",
        route: { from: "next", to: "now" },
        fields: [],
      },
    }
    const removed: ItemSave = {
      snapshot: version(3),
      change: { kind: "removed", placement: "later" },
    }
    await openVersion({
      history: () =>
        Promise.resolve(
          page([
            retitled(9, { note: "Clearer name", isLatestDraft: true }),
            moved,
            removed,
            added(2, { ...REMINDERS, description: { en: "By text", cy: "" } }),
          ]),
        ),
    })

    const panel = await openHistory(user)
    const [newest, viewing, move, removal, addition] = await entries(panel)

    expect(newest).toHaveTextContent("9 November 2026, 09:30")
    expect(newest).toHaveTextContent("Carys Evans")
    expect(newest).toHaveTextContent("Latest draft")
    expect(newest).toHaveTextContent("Clearer name")
    expect(newest).toHaveTextContent("Edited")
    expect(newest?.querySelector("del")).toHaveTextContent("Reminders")
    expect(newest?.querySelector("ins")).toHaveTextContent(
      "Appointment reminders",
    )
    expect(viewing).toHaveTextContent("Viewing")
    expect(viewing).toHaveTextContent("No change to this item.")
    expect(move).toHaveTextContent("Moved from Next to Now")
    expect(move).not.toHaveTextContent("Edited")
    expect(removal).toHaveTextContent("Removed, was in Later")
    expect(addition).toHaveTextContent("Added to Next")
    expect(addition).toHaveTextContent("By text")
    expect(addition?.querySelector("ins, del")).toBeNull()
  })

  it("opens the version a date names, but not the one behind the panel (S2, S3)", async () => {
    const user = userEvent.setup()
    const { router } = await openVersion({
      history: () =>
        Promise.resolve(page([retitled(VIEWING), added(2, REMINDERS)])),
    })

    const panel = await openHistory(user)
    const [viewing] = await entries(panel)
    expect(viewing).toHaveTextContent("Viewing")
    expect(viewing).not.toHaveTextContent("No change to this item.")
    expect(panel.getAllByRole("link")).toHaveLength(1)

    await user.click(
      panel.getByRole("link", {
        name: "2 November 2026, 09:30 — open saved version",
      }),
    )
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(
        `${PATH}/snapshots/${snapshotId(2)}`,
      )
    })
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
      expect(
        within(screen.getByRole("main")).getByRole("region", {
          name: "Earlier version",
        }),
      ).toHaveFocus()
    })
  })

  it("loads older saves at the end, focus going to the first of them (S4)", async () => {
    const user = userEvent.setup()
    const { listItemHistory } = await openVersion({
      history: (_itemId, options) =>
        Promise.resolve(
          options?.beforeRevision === undefined
            ? page([retitled(VIEWING)], 7)
            : options.beforeRevision === 7
              ? page([retitled(6), retitled(5)], 5)
              : page([retitled(4), added(2, REMINDERS)]),
        ),
    })

    const panel = await openHistory(user)
    await user.click(await loadOlder(panel))
    await waitFor(async () => {
      expect(await entries(panel)).toHaveLength(3)
    })
    expect(
      panel.getByRole("link", { name: /^6 November 2026, 09:30/ }),
    ).toHaveFocus()
    expect(panel.getByText("Loaded 2 older versions.")).toBeInTheDocument()

    await user.click(await loadOlder(panel))
    await waitFor(async () => {
      expect(await entries(panel)).toHaveLength(5)
    })
    expect(
      panel.queryByRole("button", { name: "Load older versions" }),
    ).toBeNull()
    expect(
      panel.getByRole("link", { name: /^4 November 2026, 09:30/ }),
    ).toHaveFocus()
    expect(
      listItemHistory.mock.calls.map(([, options]) => options?.beforeRevision),
    ).toEqual([undefined, 7, 5])
  })

  it("retries a failed read, and a failed page of older saves from where it was (S5)", async () => {
    const user = userEvent.setup()
    let failing = true
    const { getSnapshot } = await openVersion({
      history: (_itemId, options) =>
        failing
          ? Promise.reject(new AppError("network", { retryable: true }))
          : Promise.resolve(
              options?.beforeRevision === undefined
                ? page([retitled(VIEWING)], 7)
                : page([added(2, REMINDERS)]),
            ),
    })
    await historyButton()
    const reads = getSnapshot.mock.calls.length

    const panel = await openHistory(user)
    expect(
      await panel.findByText("Couldn't load this history"),
    ).toBeInTheDocument()
    failing = false
    await user.click(panel.getByRole("button", { name: "Retry" }))
    const older = await loadOlder(panel)
    expect(panel.getByRole("heading", { name: "Item history" })).toHaveFocus()
    failing = true
    await user.click(older)

    expect(
      await panel.findByText("Couldn't load older versions"),
    ).toBeInTheDocument()
    expect(await entries(panel)).toHaveLength(1)
    expect(panel.getByRole("button", { name: "Retry" })).toHaveFocus()

    failing = false
    await user.click(panel.getByRole("button", { name: "Retry" }))
    expect(
      await panel.findByRole("link", { name: /^2 November 2026/ }),
    ).toHaveFocus()
    // The page behind isn't read again.
    expect(getSnapshot).toHaveBeenCalledTimes(reads)
  })

  it("no longer announces older saves once the next page of them fails (S5)", async () => {
    const user = userEvent.setup()
    await openVersion({
      history: (_itemId, options) =>
        options?.beforeRevision === 5
          ? Promise.reject(new AppError("network", { retryable: true }))
          : Promise.resolve(
              options?.beforeRevision === undefined
                ? page([retitled(VIEWING)], 7)
                : page([retitled(6), retitled(5)], 5),
            ),
    })

    const panel = await openHistory(user)
    await user.click(await loadOlder(panel))
    expect(
      await panel.findByText("Loaded 2 older versions."),
    ).toBeInTheDocument()
    await user.click(await loadOlder(panel))
    expect(
      await panel.findByText("Couldn't load older versions"),
    ).toBeInTheDocument()
    expect(panel.queryByText("Loaded 2 older versions.")).toBeNull()
  })

  it("keeps what it loaded once the session expires (S5)", async () => {
    const user = userEvent.setup()
    const { authClient } = await openVersion({
      history: () => Promise.resolve(page([retitled(VIEWING)], 7)),
    })
    const panel = await openHistory(user)
    await entries(panel)

    act(() => {
      authClient.setState({
        status: "expired",
        session: createTestApiSession(),
      })
    })
    expect(await entries(panel)).toHaveLength(1)
    expect(
      panel.getByText("Sign in again to load this history."),
    ).toBeInTheDocument()
  })

  it("goes with its item once the person signed in changes", async () => {
    const user = userEvent.setup()
    const { authClient } = await openVersion()
    await openHistory(user)

    act(() => {
      authClient.setState({ status: "ready" })
    })
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Item history" })).toBeNull()
    })
    expect(screen.queryByText("Appointment reminders")).toBeNull()
  })

  it("says a history that is refused isn't available (S5)", async () => {
    const user = userEvent.setup()
    await openVersion({
      history: () => Promise.resolve({ status: "not-found" }),
    })
    const panel = await openHistory(user)
    expect(
      await panel.findByText("This history isn't available."),
    ).toBeInTheDocument()
    expect(panel.queryByRole("list")).toBeNull()
  })

  it("announces no older saves once reading them again is refused (S5)", async () => {
    const user = userEvent.setup()
    let answer: "loads" | "fails" | "is refused" = "loads"
    const { queryClient } = await openVersion({
      history: (_itemId, options) =>
        answer === "fails"
          ? Promise.reject(new AppError("unknown", { retryable: true }))
          : Promise.resolve(
              answer === "is refused"
                ? { status: "not-found" }
                : options?.beforeRevision === undefined
                  ? page([retitled(VIEWING)], 7)
                  : page([retitled(6)]),
            ),
    })
    const panel = await openHistory(user)
    await user.click(await loadOlder(panel))
    expect(
      await panel.findByText("Loaded 1 older version."),
    ).toBeInTheDocument()

    answer = "fails"
    await act(() => queryClient.refetchQueries())
    const retry = await panel.findByRole("button", { name: "Retry" })
    answer = "is refused"
    await user.click(retry)
    expect(
      await panel.findByText("This history isn't available."),
    ).toBeInTheDocument()
    expect(panel.queryByText("Loaded 1 older version.")).toBeNull()
  })

  it("announces no older saves once a page of them is refused (S5)", async () => {
    const user = userEvent.setup()
    await openVersion({
      history: (_itemId, options) =>
        Promise.resolve(
          options?.beforeRevision === undefined
            ? page([retitled(10)], 10)
            : options.beforeRevision === 10
              ? page([retitled(9)], 9)
              : { status: "not-found" },
        ),
    })
    const panel = await openHistory(user)
    await user.click(await loadOlder(panel))
    expect(
      await panel.findByText("Loaded 1 older version."),
    ).toBeInTheDocument()
    await user.click(await loadOlder(panel))
    expect(
      await panel.findByText("This history isn't available."),
    ).toBeInTheDocument()
    expect(panel.queryByText("Loaded 1 older version.")).toBeNull()
    expect(panel.getByRole("heading", { name: "Item history" })).toHaveFocus()
  })

  it("reads in Welsh, marking the English it shows (S6)", async () => {
    const user = userEvent.setup()
    await openVersion({
      language: "cy",
      history: () =>
        Promise.resolve(
          page([
            {
              snapshot: version(9, { note: "Moved at the board" }),
              change: {
                kind: "edited",
                route: { from: "next", to: "now" },
                fields: [],
              },
            },
          ]),
        ),
    })

    const button = await historyButton("Hanes Appointment reminders")
    expect(marked(button)).toEqual(["en: Appointment reminders"])
    await user.click(button)
    const panel = within(
      await screen.findByRole("dialog", { name: "Hanes yr eitem" }),
    )
    expect(
      await panel.findByText("Symudwyd o Nesaf i Nawr"),
    ).toBeInTheDocument()
    expect(panel.getByText("Moved at the board")).toBeInTheDocument()
    expect(panel.getByText("Dim newid i'r eitem hon.")).toBeInTheDocument()
  })

  it.each([
    { on: "a desktop", queries: [TABLET_WIDTH], word: true },
    { on: "a phone", queries: [], word: false },
  ])(
    "is at the end of a compact row on $on, which it doesn't open (S7)",
    async ({ queries, word }) => {
      matchMediaQueries(...queries)
      const user = userEvent.setup()
      localStorage.setItem(ITEMS_VIEW_STORAGE_KEY, "compact")
      await openVersion()

      const button = await historyButton()
      expect(within(button).getByText("History").matches(".sr-only")).toBe(
        !word,
      )
      const panel = await openHistory(user)
      await user.click(panel.getByRole("button", { name: "Done" }))
      const row = await screen.findByRole("button", {
        name: "Show the rest of Appointment reminders",
      })
      expect(row).toHaveAttribute("aria-expanded", "false")

      await user.click(row)
      await user.click(await historyButton())
      await user.click(
        within(await screen.findByRole("dialog")).getByRole("button", {
          name: "Done",
        }),
      )
      expect(row).toHaveAttribute("aria-expanded", "true")
    },
  )

  it("isn't on the shared draft's own page", async () => {
    await openVersion({ path: PATH })
    const main = within(screen.getByRole("main"))
    expect(
      await main.findByRole("heading", { name: "Appointment reminders" }),
    ).toBeInTheDocument()
    expect(main.queryByRole("button", { name: /^History of/ })).toBeNull()
  })
})
