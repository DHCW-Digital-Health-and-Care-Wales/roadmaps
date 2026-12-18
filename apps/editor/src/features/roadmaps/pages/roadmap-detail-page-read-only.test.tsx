import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { connectedWith } from "@/features/members/testing/test-members"
import type { Language } from "@/i18n"
import { connected } from "@/test/connected-state"
import { renderWithProviders } from "@/test/render-with-providers"

import { createControlledScratchRepository } from "../editing/testing/controlled-scratch-repository"
import { ITEMS_VIEW_STORAGE_KEY } from "../hooks/use-items-view"
import { readAgain } from "../testing/held-refresh"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { editItemText } from "../testing/item-dialog"
import {
  card,
  findRefusal,
  main,
  openConflictReview,
  openMore,
  openProductDetails,
  publish,
  refreshRoadmap,
} from "../testing/roadmap-page"

// STY-139: a member who may not change a roadmap, or not publish it, reads its page
// with none of the controls they may not use (ADR-019).

const READ_ONLY_NOTE =
  "Only admins and assigned product leads can change this roadmap."

const VIEWER = { canEdit: false, canPublish: false }

const items: RoadmapItem[] = [
  createTestRoadmapItem("First now", {
    id: "item-1",
    description: { en: "What it is.", cy: "" },
  }),
  createTestRoadmapItem("Online booking", { id: "item-2", placement: "later" }),
]

afterEach(() => {
  localStorage.clear()
})

async function renderPage(
  rights: Pick<Roadmap, "canEdit" | "canPublish">,
  {
    published = true,
    outOfStep = false,
    pageItems = items,
    language,
  }: {
    published?: boolean
    outOfStep?: boolean
    pageItems?: RoadmapItem[]
    language?: Language
  } = {},
) {
  const user = userEvent.setup()
  const repository = createInMemoryRoadmapRepository(
    [
      createTestRoadmap("producta", "Product A roadmap", {
        published,
        outOfStep,
        ...rights,
      }),
    ],
    { producta: pageItems },
  )
  const { queryClient } = await renderWithProviders({
    path: "/roadmaps/producta",
    authState: connected,
    repository,
    ...(language ? { language } : {}),
  })
  await main().findByRole("heading", { level: 1, name: "Product A roadmap" })
  const loseAccess = async () => {
    repository.coLead((roadmaps) => {
      for (const roadmap of roadmaps) Object.assign(roadmap, VIEWER)
    })
    await readAgain(queryClient)
  }
  return { user, repository, loseAccess }
}

/** The page's buttons, by name. */
function buttonNames(): string[] {
  return main()
    .getAllByRole("button")
    .map((button) => button.getAttribute("aria-label") ?? button.textContent)
}

/** What follows a placement's heading. */
function under(placement: string) {
  return main().getByRole("heading", { level: 2, name: placement })
    .parentElement?.nextElementSibling
}

describe("A roadmap's page to a member who may not change it (STY-139)", () => {
  it.each([
    {
      rights: { canEdit: true, canPublish: true },
      more: ["Edit product details", "Refresh", "Unpublish roadmap"],
      add: true,
      note: false,
    },
    {
      rights: { canEdit: true, canPublish: false },
      more: ["Edit product details", "Refresh"],
      add: true,
      note: false,
    },
    {
      rights: { canEdit: false, canPublish: true },
      more: ["Refresh", "Unpublish roadmap"],
      add: false,
      note: true,
    },
  ])(
    "offers in its header only what the member may do: %o (S2, S3)",
    async ({ rights, more, add, note }) => {
      const { user } = await renderPage(rights)
      await main().findByRole("heading", { level: 3, name: "First now" })

      expect(
        main().queryByRole("button", { name: "Add an item" }) !== null,
      ).toBe(add)
      expect(main().queryByText(READ_ONLY_NOTE) !== null).toBe(note)
      const menu = await openMore(user)
      expect(
        within(menu)
          .getAllByRole("menuitem")
          .map((item) => item.textContent),
      ).toEqual(more)
    },
  )

  it("has Refresh in place of More when the member may neither change nor publish it, and Refresh reads it again (S2, D3)", async () => {
    const { user, repository } = await renderPage(VIEWER)
    await main().findByRole("heading", { level: 3, name: "First now" })
    const reads = vi.spyOn(repository, "listRoadmapItems")

    expect(main().queryByRole("button", { name: "More" })).toBeNull()
    await user.click(main().getByRole("button", { name: "Refresh" }))

    await waitFor(() => {
      expect(reads).toHaveBeenCalled()
    })
  })

  it("shows the items with no control to add, move, edit or remove one, and No items under each placement with none (S2, S3, D3)", async () => {
    await renderPage(VIEWER)
    await main().findByRole("heading", { level: 3, name: "First now" })

    expect(main().getByText(READ_ONLY_NOTE)).toBeInTheDocument()
    // The view switch, Refresh, Product details and Jump to: nothing that changes it.
    expect(buttonNames()).toEqual([
      "Product details",
      "Refresh",
      "Jump to",
      "Compact view",
    ])
    for (const empty of [
      "Recently delivered",
      "Next",
      "Delivered this year",
      "Not doing",
    ]) {
      expect(under(empty)).toHaveTextContent(/^No items$/)
      // Said, not an empty list.
      expect(main().queryByRole("list", { name: empty })).toBeNull()
    }
    expect(main().getAllByText("No items")).toHaveLength(4)
    expect(main().getByRole("list", { name: "Now" })).toBeInTheDocument()
  })

  it("keeps every placement in Jump to, and jumps to one with no items (S2, D3)", async () => {
    const { user } = await renderPage(VIEWER)
    await main().findByRole("heading", { level: 3, name: "First now" })

    await user.click(main().getByRole("button", { name: "Jump to" }))
    const menu = await screen.findByRole("menu")
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toHaveLength(6)
    await user.click(within(menu).getByRole("menuitem", { name: /^Next/ }))

    await waitFor(() => {
      expect(document.activeElement).toBe(
        main().getByRole("heading", { level: 2, name: "Next" }),
      )
    })
  })

  it("shows the product details with no Edit (S2)", async () => {
    const { user } = await renderPage(VIEWER)

    const details = await openProductDetails(user)

    expect(within(details).queryByRole("button", { name: /Edit/ })).toBeNull()
  })

  it("opens and closes a compact row, which has no Move, Edit, Undo changes or Remove (S2)", async () => {
    localStorage.setItem(ITEMS_VIEW_STORAGE_KEY, "compact")
    const { user } = await renderPage(VIEWER)
    await main().findByRole("heading", { level: 3, name: "First now" })
    const row = card("First now")

    expect(within(row).getAllByRole("button")).toHaveLength(1)
    await user.click(
      within(row).getByRole("button", { name: "Show the rest of First now" }),
    )
    expect(within(row).getByText("What it is.")).toBeVisible()
    expect(within(row).getAllByRole("button")).toHaveLength(1)
    await user.click(
      within(row).getByRole("button", { name: "Hide the rest of First now" }),
    )
    expect(within(row).queryByText("What it is.")).toBeNull()
  })

  it("says what will show on a roadmap with no items, with no Add an item, and that it is not published, with no Publish roadmap (S2)", async () => {
    await renderPage(VIEWER, { published: false, pageItems: [] })

    expect(
      await main().findByRole("heading", { level: 2, name: "No items yet" }),
    ).toBeInTheDocument()
    expect(
      main().getByText(
        "What the product is doing now, next and later will show here.",
      ),
    ).toBeInTheDocument()
    expect(main().getByText("Not published")).toBeInTheDocument()
    expect(main().queryByRole("button", { name: /Add/ })).toBeNull()
    expect(main().queryByRole("button", { name: /Publish/ })).toBeNull()
  })

  it("keeps Publish roadmap in the Not published notice for a member who may publish it, though not change it (S2)", async () => {
    await renderPage({ canEdit: false, canPublish: true }, { published: false })

    expect(
      await main().findByRole("button", { name: "Publish roadmap" }),
    ).toBeInTheDocument()
  })

  it("leaves Publish roadmap out of the Not published notice for a member who may change it, though not publish it (S2)", async () => {
    await renderPage({ canEdit: true, canPublish: false }, { published: false })
    await main().findByRole("heading", { level: 3, name: "First now" })

    expect(main().getByText("Not published")).toBeInTheDocument()
    expect(main().queryByRole("button", { name: /Publish/ })).toBeNull()
  })

  it("keeps the tags of changes made before the member lost the right to change it, with no control to undo them (S2)", async () => {
    const { user, repository } = await renderPage(
      { canEdit: true, canPublish: true },
      {
        pageItems: [
          ...items,
          createTestRoadmapItem("Second now", { id: "item-3" }),
        ],
      },
    )
    await main().findByRole("heading", { level: 3, name: "Second now" })
    await editItemText(user, "First now", "Title", "First now two")
    await user.click(main().getByRole("button", { name: "Move Second now" }))
    await user.click(
      within(await screen.findByRole("menu")).getByRole("menuitem", {
        name: "Up one",
      }),
    )

    repository.coLead((roadmaps) => {
      for (const roadmap of roadmaps) Object.assign(roadmap, VIEWER)
    })
    await refreshRoadmap(user)

    expect(await main().findByText(READ_ONLY_NOTE)).toBeInTheDocument()
    expect(
      within(card("First now two")).getByText("Changed"),
    ).toBeInTheDocument()
    expect(main().getByText("Order changed")).toBeInTheDocument()
    expect(
      main().queryByRole("button", { name: /^(Undo|Edit|Move|Remove)\b/ }),
    ).toBeNull()
    expect(main().queryByRole("button", { name: "Publish changes" })).toBeNull()
    expect(
      main().getByRole("button", { name: "Discard all changes" }),
    ).toBeEnabled()
  })

  it.each(["Save changes", "Publish roadmap"])(
    "closes an unconfirmed %s when a read takes access away (STY-181)",
    async (action) => {
      const { user, loseAccess } = await renderPage(
        { canEdit: true, canPublish: true },
        { published: false },
      )
      await main().findByRole("heading", { name: "First now" })
      await editItemText(user, "First now", "Title", "My title")
      await user.click(main().getByRole("button", { name: action }))
      const dialog = await screen.findByRole("alertdialog")
      await loseAccess()

      await waitFor(() => {
        expect(dialog).not.toBeInTheDocument()
        expect(
          main().getByRole("button", { name: "Discard all changes" }),
        ).toHaveFocus()
      })
      expect(
        main().queryByRole("button", { name: /^(Save|Publish)/ }),
      ).toBeNull()
    },
  )

  it.each(["Dismiss", "Discard"])(
    "closes an open conflict review when a read removes edit access and allows %s (STY-181)",
    async (action) => {
      const { user, repository, loseAccess } = await renderPage({
        canEdit: true,
        canPublish: true,
      })
      await main().findByRole("heading", { name: "First now" })
      await editItemText(user, "First now", "Title", "My title")
      repository.coLead((_list, itemsOf) => {
        for (const item of itemsOf("producta"))
          if (item.id === "item-1") item.title = { en: "Their title", cy: "" }
      })
      await publish(user)
      const review = await openConflictReview(user)
      await loseAccess()

      await waitFor(() => {
        expect(review).not.toBeInTheDocument()
      })
      const notice = await findRefusal()
      await waitFor(() => {
        expect(
          within(notice).getByRole("button", { name: "Dismiss message" }),
        ).toHaveFocus()
      })
      expect(
        within(notice).queryByRole("button", { name: "Review the changes" }),
      ).toBeNull()
      const discard = main().getByRole("button", {
        name: "Discard all changes",
      })
      if (action === "Dismiss") {
        await user.click(
          within(notice).getByRole("button", { name: "Dismiss message" }),
        )
        expect(discard).toHaveFocus()
        expect(main().getByText("Changed")).toBeInTheDocument()
      } else {
        await user.click(discard)
        await user.click(
          within(screen.getByRole("alertdialog")).getByRole("button", {
            name: "Discard all changes",
          }),
        )
        expect(discard).not.toBeInTheDocument()
        expect(main().queryByText("Changed")).toBeNull()
      }
      expect(notice).not.toBeInTheDocument()
    },
  )

  it.each([
    { canEdit: true, offered: true },
    { canEdit: false, offered: false },
  ])(
    "offers Make it match, a write, on a roadmap out of step with its lists only to a member who may change it: %o",
    async ({ canEdit, offered }) => {
      await renderPage({ canEdit, canPublish: true }, { outOfStep: true })
      await main().findByRole("heading", { level: 3, name: "First now" })

      expect(
        main().queryByRole("button", { name: /^Make it match/ }) !== null,
      ).toBe(offered)
    },
  )

  it("says it in Welsh (S2, S3)", async () => {
    await renderPage(VIEWER, { pageItems: [], language: "cy" })

    expect(
      await main().findByText(
        "Bydd yr hyn mae'r cynnyrch yn ei wneud nawr, nesaf ac yn hwyrach yn ymddangos yma.",
      ),
    ).toBeInTheDocument()
    expect(
      main().getByText(
        "Dim ond gweinyddwyr ac arweinwyr cynnyrch penodedig sy'n gallu newid y map trywydd hwn.",
      ),
    ).toBeInTheDocument()
  })
})

describe("API-mode 3A draft and publication status cue for read-only members (STY-228 S2)", () => {
  it("shows the 3A3 unpublished draft changes cue with zero edit/publish clutter and zero GET /scratch calls", async () => {
    const scratchDouble = createControlledScratchRepository()
    const repository = createInMemoryRoadmapRepository(
      [
        createTestRoadmap("nhs-wales-app", "NHS Wales App", {
          published: true,
          canEdit: false,
          canPublish: false,
          draftStatus: {
            latestSnapshotId: "0190f1c2-0000-7000-8000-000000000002",
            publication: {
              snapshotId: "0190f1c2-0000-7000-8000-000000000001",
              publishedAt: "2026-12-10T12:00:00Z",
            },
            hasUnpublishedChanges: true,
          },
        }),
      ],
      { "nhs-wales-app": items },
    )
    await renderWithProviders({
      path: "/dhcw/roadmaps/nhs-wales-app",
      authMode: "api",
      authState: connectedWith([]),
      repository,
      scratchRepositoryFor: () => scratchDouble.repository,
    })
    await main().findByRole("heading", { level: 3, name: "First now" })

    const page = screen.getByRole("main")
    expect(page).toHaveTextContent(
      "You're viewing the shared draft. The public site shows the version published on 10 December 2026.",
    )
    expect(buttonNames()).toEqual([
      "Product details",
      "Refresh",
      "Jump to",
      "Compact view",
    ])
    expect(page.querySelector("[disabled], [aria-disabled='true']")).toBeNull()
    const cue = main().getByText("Unpublished draft changes")
    expect(cue.closest("[role='status'], [aria-live]")).toBeNull()
    expect(page.textContent).not.toMatch(/private edit/i)
    expect(scratchDouble.reads).toHaveLength(0)
  })

  it("shows no SplitButton caret or Save and publish shortcut to an editor without canPublish (STY-217 S1, ADR-019)", async () => {
    const user = userEvent.setup()
    const scratchDouble = createControlledScratchRepository()
    const editorOnly = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
      published: true,
      canEdit: true,
      canPublish: false,
      draftStatus: {
        latestSnapshotId: "0190f1c2-0000-7000-8000-000000000001",
        publication: {
          snapshotId: "0190f1c2-0000-7000-8000-000000000001",
          publishedAt: "2026-12-10T12:00:00Z",
        },
        hasUnpublishedChanges: false,
      },
    })
    const repository = createInMemoryRoadmapRepository([editorOnly], {
      "nhs-wales-app": items,
    })
    await renderWithProviders({
      path: "/dhcw/roadmaps/nhs-wales-app",
      authMode: "api",
      authState: connectedWith(["roadmaps:edit"]),
      repository,
      scratchRepositoryFor: () => scratchDouble.repository,
    })
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(1)
    })
    act(() => {
      scratchDouble.reads[0]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(
        main().getByRole("button", { name: "Edit First now" }),
      ).not.toHaveAttribute("aria-disabled", "true")
    })

    await user.click(main().getByRole("button", { name: "Edit First now" }))
    const editDialog = await screen.findByRole("dialog", {
      name: "Edit this item",
    })
    const titleField = within(editDialog).getByLabelText("Title")
    await user.clear(titleField)
    await user.type(titleField, "Updated by non-publisher")
    await user.click(within(editDialog).getByRole("button", { name: "Done" }))

    expect(
      await main().findByRole("button", { name: "Save to shared draft" }),
    ).toBeInTheDocument()
    expect(main().queryByRole("group", { name: "Save options" })).toBeNull()
    expect(
      main().queryByRole("button", { name: "More save options" }),
    ).not.toBeInTheDocument()
    expect(
      main().queryByRole("button", { name: /Save and publish/i }),
    ).not.toBeInTheDocument()
  })
})
