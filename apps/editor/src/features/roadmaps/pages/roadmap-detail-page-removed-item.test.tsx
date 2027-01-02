import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { removeItem } from "@/domain/roadmap/item-removal"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import type { SnapshotAuthor } from "@/domain/roadmap/roadmap-snapshot"
import type { ListHistoryOutcome } from "@/domain/roadmap/roadmap-snapshots-repository"
import type { ItemSaveChange } from "@/domain/roadmap/save-history"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { makeSnapshotDetail } from "@/domain/roadmap/testing/test-snapshot"
import type { Language } from "@/i18n"
import { AppError } from "@/lib/errors"
import { deferred } from "@/test/deferred"
import { renderWithProviders } from "@/test/render-with-providers"

import {
  createControlledScratchRepository,
  loaded,
  SCRATCH_TEST_TIME_1,
  SCRATCH_TEST_VERSION_1,
} from "../editing/testing/controlled-scratch-repository"
import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { createInMemorySnapshotsRepository } from "../testing/in-memory-snapshots-repository"
import { expectOpeningFocus } from "../testing/opening-focus"
import { card, main, refreshRoadmap } from "../testing/roadmap-page"

/**
 * The address of an item a colleague has removed (STY-319): what the notice says, its
 * history, and what a slow, failed or stale read leaves. Its fit on a phone is
 * `tests/e2e/api/linked-item.spec.ts`'s.
 */

const ROADMAP = createTestRoadmap("producta", "Product A", {
  itemsLocation: "0190f1c2-0000-7000-8000-000000000010",
})
const ALPHA = createTestRoadmapItem("Alpha", {
  id: "0190f1c2-0000-7000-8000-0000000000a1",
  placement: "now",
})
const LETTERS = createTestRoadmapItem("Appointment letters by text", {
  id: "0190f1c2-0000-7000-8000-0000000000a2",
  placement: "next",
})
const LETTERS_TITLE = {
  en: "Appointment letters by text",
  cy: "Llythyrau apwyntiad drwy neges destun",
}
const CARYS: SnapshotAuthor = { kind: "person", displayName: "Carys Evans" }
const MISSING = "This item isn't on this roadmap"
const REMOVED =
  "Carys Evans removed “Appointment letters by text” on 12 May 2026"

const HISTORY = "History of Appointment letters by text"

type Outcome = ListHistoryOutcome<ItemSaveChange>

const history = (...changes: ItemSaveChange[]): Outcome => ({
  status: "loaded",
  page: {
    saves: changes.map((change, index) => ({
      snapshot: makeSnapshotDetail(
        `019b0000-0000-7000-8000-00000000000${String(9 - index)}`,
        {
          revision: 9 - index,
          createdAt: `2026-05-${String(12 - index)}T09:35:00Z`,
          author: CARYS,
        },
      ),
      change,
    })),
    nextBeforeRevision: null,
  },
})
const removal = (title: LocalisedText = LETTERS_TITLE): ItemSaveChange => ({
  kind: "removed",
  placement: "next",
  title,
})
const ADDED: ItemSaveChange = { kind: "added", placement: "next", fields: [] }

/** A removal saved by `author`. */
function removedBy(author: SnapshotAuthor): Outcome {
  const outcome = history(removal())
  if (outcome.status !== "loaded") return outcome
  const saves = outcome.page.saves.map((save) => ({
    ...save,
    snapshot: { ...save.snapshot, author },
  }))
  return { ...outcome, page: { ...outcome.page, saves } }
}

interface OpenOptions {
  read?: () => Promise<Outcome>
  canEdit?: boolean
  language?: Language
  /** The item is still on the shared draft, and the reader has privately removed it. */
  privately?: boolean
}

async function openRemoved({
  read = () => Promise.resolve(history(removal(), ADDED)),
  canEdit = true,
  language = "en",
  privately = false,
}: OpenOptions = {}) {
  const listItemHistory = vi.fn(read)
  const scratch = createControlledScratchRepository()
  const readScratch = scratch.repository.readScratch.bind(scratch.repository)
  scratch.repository.readScratch = (...args) => {
    const reading = readScratch(...args)
    scratch.reads.at(-1)?.control.resolve(
      privately
        ? loaded({
            version: SCRATCH_TEST_VERSION_1,
            updatedAt: SCRATCH_TEST_TIME_1,
            changes: removeItem(NO_CHANGES, LETTERS, 1),
          })
        : { status: "absent" },
    )
    return reading
  }
  const repository = createInMemoryRoadmapRepository(
    [{ ...ROADMAP, canEdit, canPublish: canEdit }],
    { producta: privately ? [ALPHA, LETTERS] : [ALPHA] },
  )
  const rendered = await renderWithProviders({
    path: `/dhcw/roadmaps/producta/items/${LETTERS.id ?? ""}`,
    authMode: "api",
    authState: apiConnected(createTestApiSession()),
    repository,
    scratchRepositoryFor: () => scratch.repository,
    snapshotsRepositoryFor: () => ({
      ...createInMemorySnapshotsRepository({
        snapshots: [makeSnapshotDetail("019b0000-0000-7000-8000-000000000009")],
      }),
      listItemHistory,
    }),
    language,
  })
  await main().findByRole("heading", { level: 3, name: "Alpha" })
  return {
    ...rendered,
    user: userEvent.setup(),
    repository,
    listItemHistory,
    /** A co-lead saves the item to the shared draft again. */
    putBack: () => {
      repository.coLead((_list, itemsOf) => {
        itemsOf("producta").push(LETTERS)
      })
    },
  }
}

type Opened = Awaited<ReturnType<typeof openRemoved>>

/** The notice that reads `text`, whatever its controls. */
const findNotice = (text = REMOVED) =>
  waitFor(() => {
    const notice = main()
      .queryAllByRole("status")
      .find(({ textContent }) => textContent.startsWith(text))
    if (!notice) throw new Error(`No notice reads “${text}”`)
    return notice
  })

const removalNotice = () => main().queryByText(/removed/i)

async function openHistory({ user }: Pick<Opened, "user">) {
  const name = "Item history"
  await user.click(main().getByRole("button", { name: HISTORY }))
  const panel = await screen.findByRole("dialog", { name })
  await expectOpeningFocus(() => within(panel).getByRole("heading", { name }))
  return panel
}

/** Ends the reads under way with their answers on the page. */
const settle = ({ queryClient }: Pick<Opened, "queryClient">) =>
  waitFor(() => {
    expect(queryClient.isFetching()).toBe(0)
  })

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe("Who removed it and when (S1)", () => {
  it.each([{ canEdit: true }, { canEdit: false }])(
    "says so at the top, with focus, until dismissed: %o",
    async ({ canEdit }) => {
      const scrolled = vi.spyOn(window, "scrollTo")
      const { user } = await openRemoved({ canEdit })

      const notice = await findNotice()
      expect(notice).toHaveFocus()
      expect(scrolled).toHaveBeenLastCalledWith({ top: 0, behavior: "instant" })
      expect(main().queryByText(MISSING)).toBeNull()

      await user.click(
        within(notice).getByRole("button", { name: "Dismiss message" }),
      )
      expect(removalNotice()).toBeNull()
      await waitFor(() => {
        expect(screen.getByRole("main")).toHaveFocus()
      })
    },
  )

  it.each([
    {
      author: { kind: "person", displayName: null } as const,
      label: "Name unavailable",
    },
    { author: { kind: "system", displayName: null } as const, label: "System" },
  ])(
    "says $label, as the history does, for $author",
    async ({ author, label }) => {
      await openRemoved({ read: () => Promise.resolve(removedBy(author)) })

      await findNotice(
        `“Appointment letters by text” was removed on 12 May 2026. Removed by: ${label}`,
      )
    },
  )
})

describe("Its history (S2)", () => {
  it("opens on the removal, without a line on private edits, and gives focus back to the notice's button", async () => {
    const opened = await openRemoved()
    const notice = await findNotice()

    const panel = await openHistory(opened)
    expect(opened.listItemHistory).toHaveBeenCalledTimes(1)
    expect(panel).toHaveAccessibleDescription("Appointment letters by text")
    const list = await within(panel).findByRole("list", {
      name: "Saved versions",
    })
    expect(within(list).getAllByRole("listitem")[0]).toHaveTextContent(
      "Removed, was in Next",
    )
    expect(within(panel).queryByText(/private edits/)).toBeNull()

    await opened.user.click(within(panel).getByRole("button", { name: "Done" }))
    await waitFor(() => {
      expect(
        within(notice).getByRole("button", { name: HISTORY }),
      ).toHaveFocus()
    })
  })

  it("gives focus to the title where the item has come back meanwhile", async () => {
    const opened = await openRemoved()
    await findNotice()
    const panel = await openHistory(opened)
    opened.putBack()
    await act(() =>
      opened.queryClient.invalidateQueries({
        queryKey: roadmapKeysFor("dhcw").items("producta"),
      }),
    )

    await opened.user.click(within(panel).getByRole("button", { name: "Done" }))
    await waitFor(() => {
      expect(
        main().getByRole("heading", { level: 1, name: "Product A" }),
      ).toHaveFocus()
    })
    expect(removalNotice()).toBeNull()
  })

  async function visitVersion() {
    const opened = await openRemoved()
    await findNotice()
    const panel = await openHistory(opened)
    await opened.user.click(
      (await within(panel).findAllByRole("link"))[0] ?? panel,
    )
    await main().findByRole("link", { name: "Back to shared draft" })
    return opened
  }

  it("goes back from a version to the notice, with focus, at the item's address", async () => {
    const { router } = await visitVersion()
    act(() => {
      router.history.back()
    })

    const notice = await findNotice()
    await waitFor(() => {
      expect(notice).toHaveFocus()
    })
  })

  it("goes back from a version to the title at the roadmap's own address", async () => {
    const { user } = await visitVersion()
    await user.click(main().getByRole("link", { name: "Back to shared draft" }))

    const title = await main().findByRole("heading", {
      level: 1,
      name: "Product A",
    })
    await waitFor(() => {
      expect(title).toHaveFocus()
    })
    expect(removalNotice()).toBeNull()
  })
})

describe("No removal to tell of (S3, S4)", () => {
  it.each([
    {
      what: "an item never saved here",
      read: () => Promise.resolve<Outcome>({ status: "not-found" }),
    },
    {
      what: "a history that can't be read",
      read: () => Promise.reject(new AppError("invalid-response")),
    },
    {
      what: "a newest save that isn't a removal",
      read: () => Promise.resolve(history(ADDED, removal())),
    },
    { what: "no saves", read: () => Promise.resolve(history()) },
  ])("says only that it isn't there, for $what", async ({ read }) => {
    await openRemoved({ read })

    await main().findByText(MISSING)
    expect(removalNotice()).toBeNull()
  })

  it("keeps saying so as a Refresh reads the history again, until it finds the removal", async () => {
    const { user, listItemHistory } = await openRemoved({
      read: () => Promise.reject(new AppError("invalid-response")),
    })
    await main().findByText(MISSING)
    const reading = deferred<Outcome>()
    listItemHistory.mockReturnValue(reading.promise)
    await refreshRoadmap(user)
    await waitFor(() => {
      expect(listItemHistory).toHaveBeenCalledTimes(2)
    })
    expect(main().getByText(MISSING)).toBeInTheDocument()

    reading.resolve(history(removal()))
    await findNotice()
    expect(main().queryByText(MISSING)).toBeNull()
  })
})

describe("While its history is read (S4)", () => {
  it("leaves the roadmap to be read, and focus with a control the reader has gone to", async () => {
    const reading = deferred<Outcome>()
    const { user, listItemHistory } = await openRemoved({
      read: () => reading.promise,
    })
    await waitFor(() => {
      expect(listItemHistory).toHaveBeenCalled()
    })
    expect(main().queryByText(MISSING)).toBeNull()
    const compact = main().getByRole("button", { name: "Compact view" })
    await user.click(compact)

    reading.resolve(history(removal()))
    await findNotice()
    expect(compact).toHaveFocus()
  })

  it("waits for a session that ends meanwhile, then says who removed it", async () => {
    const { listItemHistory, authClient } = await openRemoved({
      read: () =>
        Promise.reject(new AppError("unauthenticated", { status: 401 })),
    })
    await waitFor(() => {
      expect(authClient.getSnapshot().status).toBe("expired")
    })
    expect(main().queryByText(MISSING)).toBeNull()

    listItemHistory.mockResolvedValue(history(removal()))
    act(() => {
      authClient.setState(apiConnected(createTestApiSession()))
    })
    await findNotice()
  })

  it("drops a late answer at another item's address", async () => {
    const reading = deferred<Outcome>()
    const opened = await openRemoved({ read: () => reading.promise })
    await waitFor(() => {
      expect(opened.listItemHistory).toHaveBeenCalled()
    })
    await act(() =>
      opened.router.navigate({
        to: "/$tenantSlug/roadmaps/$roadmapId/items/$itemId",
        params: {
          tenantSlug: "dhcw",
          roadmapId: "producta",
          itemId: ALPHA.id ?? "",
        },
      }),
    )
    await waitFor(() => {
      expect(card("Alpha")).toHaveFocus()
    })

    reading.resolve(history(removal()))
    await settle(opened)
    expect(removalNotice()).toBeNull()
    expect(card("Alpha")).toHaveFocus()
  })
})

describe("What is on the roadmap comes first (S5)", () => {
  it("goes to an item only the reader has removed, without reading its history", async () => {
    const { listItemHistory } = await openRemoved({ privately: true })

    await waitFor(() => {
      expect(card("Appointment letters by text")).toHaveFocus()
    })
    expect(listItemHistory).not.toHaveBeenCalled()
    expect(main().queryByText(REMOVED)).toBeNull()
  })

  it("takes the notice away once a Refresh finds the item back", async () => {
    const { user, putBack } = await openRemoved()
    await findNotice()
    putBack()

    await refreshRoadmap(user)
    await main().findByRole("heading", {
      level: 3,
      name: "Appointment letters by text",
    })
    expect(main().queryByText(/removed/)).toBeNull()
    expect(main().queryByText(MISSING)).toBeNull()
  })
})

describe("In Welsh (S6)", () => {
  it("follows the language, in the notice and its open history", async () => {
    const opened = await openRemoved()
    await findNotice()
    const panel = await openHistory(opened)
    await act(() => opened.i18n.changeLanguage("cy"))

    expect(panel).toHaveAccessibleName("Hanes yr eitem")
    expect(panel).toHaveAccessibleDescription(LETTERS_TITLE.cy)
    await opened.user.keyboard("{Escape}")
    await findNotice(
      "Tynnodd Carys Evans “Llythyrau apwyntiad drwy neges destun” ar 12 Mai 2026",
    )
  })

  it("names an item with no Welsh in English, marked so", async () => {
    await openRemoved({
      language: "cy",
      read: () =>
        Promise.resolve(
          history(removal({ en: "Appointment letters by text", cy: "" })),
        ),
    })

    const notice = await findNotice("Tynnodd Carys Evans")
    for (const name of within(notice).getAllByText(
      "Appointment letters by text",
    )) {
      expect(name).toHaveAttribute("lang", "en")
    }
  })
})
