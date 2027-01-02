import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { editedItemFields } from "@/domain/roadmap/compared-fields"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { makeSnapshotDetail } from "@/domain/roadmap/testing/test-snapshot"
import type { Language } from "@/i18n"
import { DESKTOP_WIDTH, TABLET_WIDTH } from "@/lib/use-media-query"
import { AppError } from "@/lib/errors"
import { connected } from "@/test/connected-state"
import { deferred } from "@/test/deferred"
import { matchMediaQueries } from "@/test/media-query"
import { renderWithProviders } from "@/test/render-with-providers"

import { createControlledScratchRepository } from "../editing/testing/controlled-scratch-repository"
import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { ITEMS_VIEW_STORAGE_KEY, type ItemsView } from "../hooks/use-items-view"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { createInMemorySnapshotsRepository } from "../testing/in-memory-snapshots-repository"
import {
  chooseFromItemMenu,
  itemMenuButton,
  menuChoices,
  openItemMenu,
} from "../testing/item-menu"
import { expectOpeningFocus } from "../testing/opening-focus"
import { confirmRemoval, removalDialog } from "../testing/removal-dialog"
import { editRoadmapText } from "../testing/roadmap-dialog"
import {
  card,
  chooseFromManage,
  main,
  manageButton,
  openManage,
  openProductDetails,
  titlesUnder,
} from "../testing/roadmap-page"

const ROADMAP = createTestRoadmap("producta", "NHS Wales App", {
  itemsLocation: "0190f1c2-0000-7000-8000-000000000010",
  canEdit: true,
  canPublish: true,
  published: true,
})
const BOOKING = createTestRoadmapItem("GP booking", {
  id: "019b0000-0000-7000-8000-000000002001",
  placement: "now",
})
const REMINDERS = createTestRoadmapItem("Reminders", {
  id: "019b0000-0000-7000-8000-000000002002",
  placement: "now",
})
const ADDRESS = `${window.location.origin}/#/dhcw/roadmaps/producta/items/${BOOKING.id ?? ""}`

const ITEM_LINE =
  "Your private edits to this item aren't listed until you save them to the shared draft."
const PRODUCT_LINE =
  "Your private edits to the product details aren't listed until you save them to the shared draft."

const SAVE = makeSnapshotDetail("019b0000-0000-7000-8000-000000000007", {
  revision: 7,
})

async function openPage({
  viewer = false,
  view = "cards",
  language = "en",
}: { viewer?: boolean; view?: ItemsView; language?: Language } = {}) {
  const user = userEvent.setup()
  window.localStorage.setItem(ITEMS_VIEW_STORAGE_KEY, view)
  const roadmap: Roadmap = viewer
    ? { ...ROADMAP, canEdit: false, canPublish: false }
    : ROADMAP
  const scratch = createControlledScratchRepository()
  const repository = createInMemoryRoadmapRepository([roadmap], {
    producta: [BOOKING, REMINDERS],
  })
  const rendered = await renderWithProviders({
    path: "/dhcw/roadmaps/producta",
    authMode: "api",
    authState: apiConnected(createTestApiSession()),
    repository,
    scratchRepositoryFor: () => scratch.repository,
    snapshotsRepositoryFor: () => ({
      ...createInMemorySnapshotsRepository({ snapshots: [SAVE] }),
      listItemHistory: () =>
        Promise.resolve({
          status: "loaded",
          page: {
            saves: [
              {
                snapshot: SAVE,
                change: {
                  kind: "edited",
                  route: null,
                  fields: editedItemFields({
                    texts: [],
                    tags: { removed: [], added: [] },
                    organisations: { removed: [], added: [] },
                  }),
                },
              },
            ],
            nextBeforeRevision: null,
          },
        }),
      listProductDetailsHistory: () =>
        Promise.resolve({
          status: "loaded",
          page: {
            saves: [
              {
                snapshot: SAVE,
                change: {
                  kind: "edited",
                  fields: [],
                },
              },
            ],
            nextBeforeRevision: null,
          },
        }),
    }),
    language,
  })
  await main().findByRole("heading", { level: 3, name: "GP booking" })
  if (!viewer) {
    await waitFor(() => {
      expect(scratch.reads).toHaveLength(1)
    })
    await act(async () => {
      scratch.reads[0]?.control.resolve({ status: "absent" })
      await Promise.resolve()
    })
  }
  return { ...rendered, user, repository }
}

type User = Awaited<ReturnType<typeof openPage>>["user"]

/** Changes the item titled `title`, by moving it to Later from its menu. */
async function moveToLater(user: User, title: string) {
  const menu = await openItemMenu(user, title)
  await user.click(within(menu).getByRole("menuitem", { name: "Move" }))
  await user.click(
    await within(menu).findByRole("menuitem", { name: /^Later$/ }),
  )
  await waitFor(() => {
    expect(titlesUnder("Later")).toContain(title)
  })
}

async function historyPanel(name = "Item history") {
  const panel = await screen.findByRole("dialog", { name })
  await expectOpeningFocus(() => within(panel).getByRole("heading", { name }))
  return within(panel)
}

/** Follows the date of the one save in `panel` to its version. */
async function visitVersion(
  user: User,
  panel: Awaited<ReturnType<typeof historyPanel>>,
) {
  await user.click(
    await panel.findByRole("link", { name: /open saved version/ }),
  )
  await main().findByRole("link", { name: "Back to shared draft" })
}

const backToDraft = () =>
  main().getByRole("link", { name: "Back to shared draft" })

const tooltips = () =>
  [...document.querySelectorAll('[data-slot="tooltip-content"]')].map(
    ({ textContent }) => textContent,
  )

const isTicked = (title: string) =>
  itemMenuButton(title).querySelector(".lucide-check") !== null

describe("The … menu of an item (STY-316)", () => {
  it("offers what the item's state allows, in order (S5, S10)", async () => {
    const { user } = await openPage()
    const offered = async (title: string) => {
      const menu = await openItemMenu(user, title)
      const choices = menuChoices()
      const disabled = within(menu)
        .getAllByRole("menuitem")
        .filter((item) => item.getAttribute("aria-disabled") === "true")
        .map(({ textContent }) => textContent)
      await user.keyboard("{Escape}")
      await waitFor(() => {
        expect(menu).not.toBeInTheDocument()
      })
      return { choices, disabled }
    }

    expect(await offered("GP booking")).toEqual({
      choices: ["Edit", "Move", "History", "Copy link", "Remove"],
      disabled: [],
    })

    await moveToLater(user, "GP booking")
    expect((await offered("GP booking")).choices).toEqual([
      "Edit",
      "Move",
      "Undo changes",
      "History",
      "Copy link",
      "Remove",
    ])

    await confirmRemoval(user, "Reminders", { fromMenu: true })
    expect(await offered("Reminders")).toEqual({
      choices: ["Edit", "Move", "Undo removal", "History", "Copy link"],
      disabled: ["Edit", "Move"],
    })

    await user.click(
      main().getByRole("button", { name: "Add an item to Later" }),
    )
    await user.type(
      await main().findByRole("textbox", {
        name: "Title of a new item in Later",
      }),
      "Messaging{Enter}",
    )
    await main().findByRole("heading", { level: 3, name: "Messaging" })
    expect((await offered("Messaging")).choices).toEqual([
      "Edit",
      "Move",
      "Remove",
    ])
  })

  it.each([
    { view: "cards", queries: [], buttons: ["More for", "Move", "Edit"] },
    { view: "compact", queries: [TABLET_WIDTH], buttons: ["More for"] },
    {
      view: "compact",
      queries: [TABLET_WIDTH, DESKTOP_WIDTH],
      buttons: ["Move", "Edit", "More for"],
    },
  ] as const)(
    "sits with Move and Edit as buttons where there is room: $view, $queries (S11)",
    async ({ view, queries, buttons }) => {
      matchMediaQueries(...queries)
      await openPage({ view })
      expect(
        within(card("GP booking"))
          .getAllByRole("button")
          .map(({ textContent }) => textContent)
          .filter((name) => !name.startsWith("Show")),
      ).toEqual(buttons.map((name) => `${name} GP booking`))
    },
  )

  it.each(["cards", "compact"] as const)(
    "offers a Viewer History and Copy link alone, in %s (S8)",
    async (view) => {
      matchMediaQueries(TABLET_WIDTH, DESKTOP_WIDTH)
      const { user } = await openPage({ viewer: true, view })
      expect(
        main().queryByRole("button", { name: /^(Move|Edit|Remove) / }),
      ).toBeNull()

      await openItemMenu(user, "GP booking")
      expect(menuChoices()).toEqual(["History", "Copy link"])
      await user.click(screen.getByRole("menuitem", { name: "History" }))
      const panel = await historyPanel()
      expect(panel.queryByText(ITEM_LINE)).toBeNull()
    },
  )

  it("is in Welsh, its item's name marked as English (S6)", async () => {
    const { user } = await openPage({ language: "cy" })
    const button = itemMenuButton("GP booking", "cy")
    expect(within(button).getByText("GP booking")).toHaveAttribute("lang", "en")
    await user.click(button)
    await screen.findByRole("menu")
    expect(menuChoices()).toEqual([
      "Golygu",
      "Symud",
      "Hanes",
      "Copïo'r ddolen",
      "Tynnu",
    ])
    await user.keyboard("{Escape}")
    await confirmRemoval(user, "GP booking", { fromMenu: true, language: "cy" })
    expect(
      main().getByRole("button", { name: "Dadwneud y tynnu GP booking" }),
    ).toBeVisible()
  })

  it("isn't there in Google Sheets mode, whose items and product details keep their own controls (S7)", async () => {
    matchMediaQueries(TABLET_WIDTH, DESKTOP_WIDTH)
    const user = userEvent.setup()
    window.localStorage.setItem(ITEMS_VIEW_STORAGE_KEY, "cards")
    await renderWithProviders({
      path: "/roadmaps/producta",
      authState: connected,
      repository: createInMemoryRoadmapRepository([ROADMAP], {
        producta: [BOOKING],
      }),
    })
    await main().findByRole("heading", { level: 3, name: "GP booking" })
    expect(
      within(card("GP booking"))
        .getAllByRole("button")
        .map(({ textContent }) => textContent),
    ).toEqual(["Remove GP booking", "Move GP booking", "Edit GP booking"])
    await openProductDetails(user)
    expect(main().queryByRole("button", { name: /History|^More/ })).toBeNull()
  })
})

describe("Move in the … menu (STY-316 S12)", () => {
  it("takes the menu's place under Back, which returns to Move, and starts over each time it opens", async () => {
    const { user } = await openPage()
    const menu = await openItemMenu(user, "GP booking")
    await user.click(within(menu).getByRole("menuitem", { name: "Move" }))

    const back = within(menu).getByRole("menuitem", { name: "Back" })
    expect(back).toHaveFocus()
    expect(menuChoices()).toEqual([
      "Back",
      "Down one",
      "To the bottom",
      "Recently delivered",
      "Next",
      "Later",
      "Delivered this year",
      "Not doing",
    ])
    await user.keyboard("{ArrowDown}")
    expect(screen.getByRole("menuitem", { name: "Down one" })).toHaveFocus()
    await user.keyboard("{ArrowUp}{Enter}")
    expect(within(menu).getByRole("menuitem", { name: "Move" })).toHaveFocus()
    expect(menuChoices()).toContain("Copy link")

    await user.keyboard("{Enter}")
    expect(within(menu).getByRole("menuitem", { name: "Back" })).toHaveFocus()
    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(menu).not.toBeInTheDocument()
    })
    expect(itemMenuButton("GP booking")).toHaveFocus()
    await openItemMenu(user, "GP booking")
    expect(menuChoices()).toContain("Copy link")
  })
})

describe("Where focus goes after a choice in the … menu (STY-316 D13, D14)", () => {
  it.each([
    {
      view: "cards",
      edited: "Edit GP booking",
      moved: "Move GP booking",
    },
    {
      view: "compact",
      edited: "More for GP booking",
      moved: "More for GP booking",
    },
  ] as const)(
    "goes, in $view, back to $edited from the item dialog and after undoing changes, and to $moved after a move, a closed row staying closed",
    async ({ view, edited, moved }) => {
      const { user } = await openPage({ view })
      await chooseFromItemMenu(user, "GP booking", "Edit")
      const dialog = await screen.findByRole("dialog", {
        name: "Edit this item",
      })
      await user.click(within(dialog).getByRole("button", { name: "Cancel" }))
      await waitFor(() => {
        expect(main().getByRole("button", { name: edited })).toHaveFocus()
      })

      await moveToLater(user, "GP booking")
      await waitFor(() => {
        expect(main().getByRole("button", { name: moved })).toHaveFocus()
      })
      expect(
        main().queryByRole("button", { name: /^Hide the rest of/ }),
      ).toBeNull()
      await chooseFromItemMenu(user, "GP booking", "Undo changes")
      await waitFor(() => {
        expect(main().getByRole("button", { name: edited })).toHaveFocus()
      })
      expect(titlesUnder("Now")).toContain("GP booking")
    },
  )

  it.each([
    { view: "cards", removed: "Undo removal GP booking" },
    { view: "compact", removed: "More for GP booking" },
  ] as const)(
    "goes, in $view, back to … from a removal called off, to $removed once removed and to … once that is undone, a closed row staying closed",
    async ({ view, removed }) => {
      const { user } = await openPage({ view })
      await chooseFromItemMenu(user, "GP booking", "Remove")
      await user.click(
        removalDialog("GP booking").getByRole("button", { name: "Cancel" }),
      )
      await waitFor(() => {
        expect(itemMenuButton("GP booking")).toHaveFocus()
      })

      await confirmRemoval(user, "GP booking", { fromMenu: true })
      await waitFor(() => {
        expect(main().getByRole("button", { name: removed })).toHaveFocus()
      })
      await chooseFromItemMenu(user, "GP booking", "Undo removal")
      await waitFor(() => {
        expect(itemMenuButton("GP booking")).toHaveFocus()
      })
      expect(
        main().queryByRole("button", { name: /^Hide the rest of/ }),
      ).toBeNull()
    },
  )
})

describe("An item's History on the roadmap's own page (STY-316 S2, S14)", () => {
  it("opens the item's saves and returns focus to …, saying where the reader's private edits are only while there are some", async () => {
    const { user } = await openPage()
    await chooseFromItemMenu(user, "GP booking", "History")
    const panel = await historyPanel()
    await panel.findByRole("list", { name: "Saved versions" })
    expect(panel.queryByText(ITEM_LINE)).toBeNull()
    await user.click(panel.getByRole("button", { name: "Done" }))
    await waitFor(() => {
      expect(itemMenuButton("GP booking")).toHaveFocus()
    })

    await moveToLater(user, "GP booking")
    await chooseFromItemMenu(user, "GP booking", "History")
    const edited = await historyPanel()
    const line = edited.getByText(ITEM_LINE)
    const saves = await edited.findByRole("list", { name: "Saved versions" })
    expect(
      line.compareDocumentPosition(saves) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0)
    await user.click(edited.getByRole("button", { name: "Done" }))

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    await chooseFromItemMenu(user, "Reminders", "History")
    expect((await historyPanel()).queryByText(ITEM_LINE)).toBeNull()
  })

  it.each([{ viewer: false }, { viewer: true }])(
    "opens the product details' too, without the line unless they have private edits (S9): %o",
    async ({ viewer }) => {
      const { user } = await openPage({ viewer })
      const details = await openProductDetails(user)
      const button = within(details).getByRole("button", {
        name: "History of the product details",
      })
      expect(
        within(details).queryByRole("button", { name: /^Edit / }) !== null,
      ).toBe(!viewer)
      await user.click(button)
      const panel = await historyPanel("Product details history")
      expect(panel.queryByText(PRODUCT_LINE)).toBeNull()
      await user.click(panel.getByRole("button", { name: "Done" }))
      await waitFor(() => {
        expect(button).toHaveFocus()
      })
      if (viewer) return

      await editRoadmapText(user, "Vision", "One app for every patient")
      await user.click(button)
      expect(
        (await historyPanel("Product details history")).getByText(PRODUCT_LINE),
      ).toBeVisible()
    },
  )
})

describe("Back from a version chosen in an item's History (STY-316 S2, STY-229 S8)", () => {
  it("goes to the item's …, where the page was", async () => {
    const { user } = await openPage()
    const scrollTo = vi.spyOn(window, "scrollTo").mockReturnValue()
    vi.spyOn(window, "scrollY", "get").mockReturnValue(640)
    await chooseFromItemMenu(user, "Reminders", "History")
    await visitVersion(user, await historyPanel())
    scrollTo.mockClear()

    await user.click(backToDraft())
    await waitFor(() => {
      expect(itemMenuButton("Reminders")).toHaveFocus()
    })
    expect(scrollTo).toHaveBeenLastCalledWith({
      top: 640,
      behavior: "instant",
    })
  })

  it("goes to Product details, closed again, from theirs, even where the items can't be read", async () => {
    const { user, repository, queryClient } = await openPage()
    const details = await openProductDetails(user)
    await user.click(
      within(details).getByRole("button", {
        name: "History of the product details",
      }),
    )
    await visitVersion(user, await historyPanel("Product details history"))
    queryClient.removeQueries({
      queryKey: roadmapKeysFor("dhcw").items("producta"),
    })
    vi.spyOn(repository, "listRoadmapItems").mockRejectedValue(
      new AppError("network"),
    )

    await user.click(backToDraft())
    await waitFor(() => {
      expect(
        main().getByRole("button", { name: "Product details" }),
      ).toHaveFocus()
    })
  })

  it("doesn't scroll a reader who has gone on from Product details before the items are read", async () => {
    const { user, repository, queryClient } = await openPage()
    const scrollTo = vi.spyOn(window, "scrollTo").mockReturnValue()
    vi.spyOn(window, "scrollY", "get").mockReturnValue(640)
    const details = await openProductDetails(user)
    await user.click(
      within(details).getByRole("button", {
        name: "History of the product details",
      }),
    )
    await visitVersion(user, await historyPanel("Product details history"))
    queryClient.removeQueries({
      queryKey: roadmapKeysFor("dhcw").items("producta"),
    })
    const reading = deferred<RoadmapItem[]>()
    vi.spyOn(repository, "listRoadmapItems").mockReturnValue(reading.promise)
    await user.click(backToDraft())
    await waitFor(() => {
      expect(
        main().getByRole("button", { name: "Product details" }),
      ).toHaveFocus()
    })
    await user.tab()
    scrollTo.mockClear()

    reading.resolve([BOOKING, REMINDERS])
    await main().findByRole("heading", { level: 3, name: "GP booking" })
    expect(scrollTo).not.toHaveBeenCalledWith({
      top: 640,
      behavior: "instant",
    })
  })

  it("leaves a reader who scrolls before the item is there", async () => {
    const { user, repository, queryClient } = await openPage()
    const scrollTo = vi.spyOn(window, "scrollTo").mockReturnValue()
    vi.spyOn(window, "scrollY", "get").mockReturnValue(640)
    await chooseFromItemMenu(user, "GP booking", "History")
    await visitVersion(user, await historyPanel())
    queryClient.removeQueries({
      queryKey: roadmapKeysFor("dhcw").items("producta"),
    })
    const reading = deferred<RoadmapItem[]>()
    vi.spyOn(repository, "listRoadmapItems").mockReturnValue(reading.promise)
    await user.click(backToDraft())
    await main().findByRole("heading", { level: 1, name: "NHS Wales App" })
    scrollTo.mockClear()
    fireEvent.wheel(window)

    reading.resolve([BOOKING, REMINDERS])
    await main().findByRole("heading", { level: 3, name: "GP booking" })
    expect(itemMenuButton("GP booking")).not.toHaveFocus()
    expect(scrollTo).not.toHaveBeenCalledWith({
      top: 640,
      behavior: "instant",
    })
  })

  describe("after the items are read again", () => {
    /** Back from a version of the item's, as `items` are still to be read. */
    async function goBack(view: ItemsView = "cards") {
      const { user, repository } = await openPage({ view })
      const scrollTo = vi.spyOn(window, "scrollTo").mockReturnValue()
      vi.spyOn(window, "scrollY", "get").mockReturnValue(640)
      await chooseFromItemMenu(user, "GP booking", "History")
      await visitVersion(user, await historyPanel())
      const reading = deferred<RoadmapItem[]>()
      vi.spyOn(repository, "listRoadmapItems").mockReturnValue(reading.promise)
      await user.click(backToDraft())
      await waitFor(() => {
        expect(itemMenuButton("GP booking")).toHaveFocus()
      })
      scrollTo.mockClear()
      const read = async (items: RoadmapItem[]) => {
        await act(async () => {
          reading.resolve(items)
          await reading.promise
        })
      }
      return { user, read, scrollTo }
    }

    it.each(["cards", "compact"] as const)(
      "follows the item's … to where it moved, in %s",
      async (view) => {
        const { read } = await goBack(view)
        await read([REMINDERS, { ...BOOKING, placement: "later" }])
        await waitFor(() => {
          expect(titlesUnder("Later")).toContain("GP booking")
        })
        expect(itemMenuButton("GP booking")).toHaveFocus()
      },
    )

    it("goes to the title, at the top, once the item has gone", async () => {
      const { read, scrollTo } = await goBack()
      await read([REMINDERS])
      await waitFor(() => {
        expect(
          main().getByRole("heading", { level: 1, name: "NHS Wales App" }),
        ).toHaveFocus()
      })
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: "instant" })
    })

    it.each([
      {
        how: "moved focus on",
        goOn: (user: User) => user.tab(),
      },
      {
        how: "scrolled",
        goOn: () => {
          fireEvent.wheel(window)
        },
      },
    ])("leaves a reader who has $how", async ({ goOn }) => {
      const { user, read, scrollTo } = await goBack()
      await goOn(user)
      await read([REMINDERS])
      await waitFor(() => {
        expect(
          main().queryByRole("heading", { level: 3, name: "GP booking" }),
        ).toBeNull()
      })
      expect(scrollTo).not.toHaveBeenCalled()
      expect(
        main().getByRole("heading", { level: 1, name: "NHS Wales App" }),
      ).not.toHaveFocus()
    })
  })
})

describe("Copy link (STY-316 S3)", () => {
  it("copies the item's own address, ticks its … and says so", async () => {
    const { user } = await openPage()
    const copy = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue()
    await chooseFromItemMenu(user, "GP booking", "Copy link")

    await main().findByText("Link copied")
    expect(copy.mock.calls).toEqual([[ADDRESS]])
    expect(isTicked("GP booking")).toBe(true)
    expect(itemMenuButton("GP booking")).toHaveFocus()

    // Another item's copy takes the tick.
    await chooseFromItemMenu(user, "Reminders", "Copy link")
    await waitFor(() => {
      expect(isTicked("Reminders")).toBe(true)
    })
    expect(isTicked("GP booking")).toBe(false)
  })

  it("leaves the tick alone on an item drawn anew elsewhere, where the words would cover Edit", async () => {
    matchMediaQueries(TABLET_WIDTH, DESKTOP_WIDTH)
    const { user } = await openPage({ view: "compact" })
    await moveToLater(user, "GP booking")
    await chooseFromItemMenu(user, "GP booking", "Copy link")
    await waitFor(() => {
      expect(tooltips()).toEqual(["Link copied"])
    })
    await chooseFromItemMenu(user, "GP booking", "Undo changes")
    await waitFor(() => {
      expect(
        main().getByRole("button", { name: "Edit GP booking" }),
      ).toHaveFocus()
    })
    expect(titlesUnder("Now")).toContain("GP booking")
    expect(isTicked("GP booking")).toBe(true)
    expect(tooltips()).toEqual([])
  })

  it("shows the address, selected to copy by hand, where the browser refuses", async () => {
    const { user } = await openPage()
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(
      new Error("denied"),
    )
    await chooseFromItemMenu(user, "GP booking", "Copy link")

    const dialog = await screen.findByRole("dialog", {
      name: "Couldn't copy the link",
    })
    const address = within(dialog).getByRole<HTMLInputElement>("textbox", {
      name: "Address of this item",
    })
    expect(address).toHaveValue(ADDRESS)
    await waitFor(() => {
      expect(address).toHaveFocus()
    })
    expect([address.selectionStart, address.selectionEnd]).toEqual([
      0,
      ADDRESS.length,
    ])
    expect(dialog).not.toHaveTextContent(/address bar/)
    await user.click(within(dialog).getByRole("button", { name: "Done" }))
    await waitFor(() => {
      expect(itemMenuButton("GP booking")).toHaveFocus()
    })
    expect(isTicked("GP booking")).toBe(false)
  })
})

describe("The roadmap's History in Manage (STY-316 S13)", () => {
  it("is there on a phone alone, and the panel gives focus back to Manage", async () => {
    const { user } = await openPage()
    expect(main().queryByRole("button", { name: "History" })).toBeNull()
    await openManage(user)
    expect(menuChoices().slice(0, 3)).toEqual([
      "Edit product details",
      "History",
      "Refresh",
    ])
    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("menu")).toBeNull()
    })

    await chooseFromManage(user, "History")
    const panel = await screen.findByRole("dialog", { name: "Version history" })
    await user.click(await within(panel).findByRole("button", { name: "Done" }))
    await waitFor(() => {
      expect(manageButton()).toHaveFocus()
    })
  })

  it("stays a button from a tablet's width, and for a reader with no Manage", async () => {
    matchMediaQueries(TABLET_WIDTH)
    const { user, unmount } = await openPage()
    expect(main().getByRole("button", { name: "History" })).toBeVisible()
    await openManage(user)
    expect(menuChoices()).not.toContain("History")
    unmount()
    vi.restoreAllMocks()

    await openPage({ viewer: true })
    expect(main().queryByRole("button", { name: "Manage" })).toBeNull()
    expect(main().getByRole("button", { name: "History" })).toBeVisible()
  })
})
