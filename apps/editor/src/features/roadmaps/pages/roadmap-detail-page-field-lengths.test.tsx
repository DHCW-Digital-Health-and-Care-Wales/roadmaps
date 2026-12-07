import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import type { Language } from "@/i18n"
import { connected } from "@/test/connected-state"
import { renderWithProviders } from "@/test/render-with-providers"

import { expectDialogClosed } from "../testing/edit-dialog"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import {
  addItemDialog,
  confirmItemEdit,
  editItemDialog,
  fillAndAddItem,
  openAddItemDialog,
  openEditItemDialog,
} from "../testing/item-dialog"
import { expectOpeningFocus } from "../testing/opening-focus"
import {
  editRoadmapDialog,
  openEditRoadmapDialog,
} from "../testing/roadmap-dialog"

// The editing forms refuse a value longer than the API will store (STY-155 S2), and a
// new item takes its ID from the data source (S1).

/** `count` code points: each emoji is two UTF-16 code units, one character. */
const emoji = (count: number) => "😀".repeat(count)

/** A UUIDv7, as the API's repository makes for a new item. */
const NEW_ID = "01938a6e-5b2c-7d4e-8f00-000000000155"

/** Held over-long before the bounds came: it must not block other edits. */
const longPhase = emoji(101)

/** A tag and a detail held over-long, as a spreadsheet may: nor must they. */
const longTag = `a${emoji(100)}`
const longDetail = "a".repeat(8001)

const roadmaps: Roadmap[] = [createTestRoadmap("producta", "Product A roadmap")]
const first: RoadmapItem = createTestRoadmapItem("First item", {
  id: "item-1",
  phase: { en: longPhase, cy: "" },
})
const held: RoadmapItem = createTestRoadmapItem("Held item", {
  id: "item-2",
  tags: [{ id: null, en: longTag, cy: "" }],
  details: { en: [{ text: longDetail, level: 0 }], cy: [] },
})

type User = ReturnType<typeof userEvent.setup>

function main() {
  return within(screen.getByRole("main"))
}

async function renderPage(language?: Language) {
  const user = userEvent.setup()
  const repository = createInMemoryRoadmapRepository(
    roadmaps,
    { producta: [first, held] },
    { newItemId: () => NEW_ID },
  )
  const rendered = await renderWithProviders({
    path: "/roadmaps/producta",
    authState: connected,
    repository,
    ...(language ? { language } : {}),
  })
  await main().findAllByRole("heading", { level: 3 })
  return { user, ...rendered }
}

/** Gives the field `control` the text `to`, pasted, as typing thousands is slow. */
async function replace(user: User, control: HTMLElement, to: string) {
  await user.clear(control)
  await user.click(control)
  await user.paste(to)
}

/** The roadmap's new items, as pending. */
function newItems(rendered: Awaited<ReturnType<typeof renderPage>>) {
  return (
    rendered.heldState.pendingChanges
      .storeFor(null)
      .getSnapshot()
      .changes.get("producta")?.newItems ?? []
  )
}

describe("The item dialog's length bounds (S2)", () => {
  it("refuses an over-long title, counting characters not code units, linking the error and focusing it", async () => {
    const { user } = await renderPage()
    const form = await openEditItemDialog(user, "First item")
    const title = form.getByRole("textbox", { name: "Title" })

    // 300 emoji are 600 code units, yet within the bound.
    await replace(user, title, emoji(301))
    await user.click(form.getByRole("button", { name: "Done" }))

    expect(title).toHaveAttribute("aria-invalid", "true")
    expect(title).toHaveAccessibleDescription(
      "Error: Use 300 characters or fewer",
    )
    expect(title).toHaveFocus()
    expect(screen.queryByText(/unpublished change/)).toBeNull()

    await replace(user, title, emoji(300))
    await confirmItemEdit(user)
    expect(main().getByText("1 unpublished change")).toBeInTheDocument()
  })

  it("refuses a new tag over the bound, and over-long details, saying so on each field's button", async () => {
    const { user } = await renderPage()
    const form = await openEditItemDialog(user, "First item")

    await user.click(form.getByRole("button", { name: "Add tags" }))
    await user.click(form.getByRole("textbox", { name: "Add a tag" }))
    await user.paste(`a${emoji(100)}`)
    await user.click(form.getByRole("button", { name: "Add tag" }))
    await user.click(form.getByRole("button", { name: "Add details" }))
    const detail = form.getByRole("textbox", {
      name: "Detail 1 of 1, top level",
    })
    await expectOpeningFocus(() => detail)
    await user.paste("a".repeat(8001))
    await user.click(form.getByRole("button", { name: "Done" }))

    const tags = form.getByRole("button", { name: "Close tags" })
    expect(tags).toHaveAccessibleDescription(
      "Error: Use 100 characters or fewer in each tag",
    )
    expect(tags).toHaveFocus()
    expect(
      form.getByRole("button", { name: "Close details" }),
    ).toHaveAccessibleDescription(
      "The public site lists these under “What this covers”. Error: Use 8,000 characters or fewer",
    )
    expect(screen.queryByText(/unpublished change/)).toBeNull()
  })

  it("lets an edit through beside a value held over-long, which it does not change", async () => {
    const { user } = await renderPage()
    const form = await openEditItemDialog(user, "First item")

    expect(form.getByRole("textbox", { name: "Phase" })).toHaveValue(longPhase)
    await replace(user, form.getByRole("textbox", { name: "Title" }), "Renamed")
    await confirmItemEdit(user)

    expect(main().getByText("1 unpublished change")).toBeInTheDocument()
  })

  it("lets an edit through beside a tag and details held over-long, refusing a held tag renamed over the bound", async () => {
    const { user } = await renderPage()
    const form = await openEditItemDialog(user, "Held item")

    await user.click(form.getByRole("button", { name: "Change tags" }))
    await user.type(form.getByRole("textbox", { name: "Add a tag" }), "Carers")
    await user.click(form.getByRole("button", { name: "Add tag" }))
    await replace(user, form.getByRole("textbox", { name: "Title" }), "Renamed")
    await confirmItemEdit(user)
    expect(main().getByText("2 unpublished changes")).toBeInTheDocument()

    const again = await openEditItemDialog(user, "Renamed")
    await user.click(again.getByRole("button", { name: "Change tags" }))
    await user.click(again.getByRole("button", { name: `Rename ${longTag}` }))
    const name = again.getByRole("textbox", { name: `Rename ${longTag}` })
    await expectOpeningFocus(() => name)
    await user.type(name, "b{Enter}")
    await user.click(again.getByRole("button", { name: "Done" }))

    expect(
      again.getByRole("button", { name: "Close tags" }),
    ).toHaveAccessibleDescription(
      "Error: Use 100 characters or fewer in each tag",
    )
  })

  it("says it in Welsh", async () => {
    const { user } = await renderPage("cy")
    const form = await openEditItemDialog(user, "First item", "cy")
    const title = form.getByRole("textbox", { name: "Teitl (Saesneg)" })

    await replace(user, title, emoji(301))
    await user.click(form.getByRole("button", { name: "Gorffen" }))

    expect(title).toHaveAccessibleDescription(
      "Gwall: Defnyddiwch 300 nod neu lai",
    )
    expect(
      editItemDialog("cy").getByRole("button", { name: "Gorffen" }),
    ).toBeVisible()
  })

  it("refuses an over-long new item, and adds one within the bounds with the data source's ID (S1)", async () => {
    const rendered = await renderPage()
    const { user } = rendered
    const form = await openAddItemDialog(user)

    await fillAndAddItem(user, emoji(301), "Next")

    const title = form.getByRole("textbox", { name: "Title" })
    expect(title).toHaveAccessibleDescription(
      "Error: Use 300 characters or fewer",
    )
    expect(title).toHaveFocus()
    expect(newItems(rendered)).toEqual([])

    await replace(user, title, "Book a hearing test online")
    await user.click(addItemDialog().getByRole("button", { name: "Add item" }))
    await expectDialogClosed()

    expect(newItems(rendered).map(({ id }) => id)).toEqual([NEW_ID])
  })
})

describe("A title carried from quick add into the item dialog (S2)", () => {
  it.each(["Add item", "Add and start another"])(
    "is held to its bound on %s, though the dialog opened with it",
    async (button) => {
      const rendered = await renderPage()
      const { user } = rendered
      await user.click(
        main().getByRole("button", { name: "Add the first item to Next" }),
      )
      const field = main().getByRole("textbox", {
        name: "Title of a new item in Next",
      })
      await expectOpeningFocus(() => field)
      await user.paste(emoji(301))
      await user.click(main().getByRole("button", { name: "Add more details" }))

      const form = addItemDialog()
      await user.click(form.getByRole("button", { name: button }))

      const title = form.getByRole("textbox", { name: "Title" })
      expect(title).toHaveAccessibleDescription(
        "Error: Use 300 characters or fewer",
      )
      expect(title).toHaveFocus()
      expect(newItems(rendered)).toEqual([])
    },
  )
})

describe("The roadmap dialog's length bounds (S2)", () => {
  it("refuses an over-long vision", async () => {
    const { user } = await renderPage()
    const form = await openEditRoadmapDialog(user)
    const vision = form.getByRole("textbox", { name: "Vision" })

    await replace(user, vision, "a".repeat(2001))
    await user.click(form.getByRole("button", { name: "Done" }))

    expect(vision).toHaveAccessibleDescription(
      "Error: Use 2,000 characters or fewer",
    )
    expect(vision).toHaveFocus()
    expect(
      editRoadmapDialog().getByRole("button", { name: "Done" }),
    ).toBeVisible()
  })
})

describe("Quick add's length bound (S1, S2)", () => {
  it("refuses an over-long title in place, and adds one within it with the data source's ID", async () => {
    const rendered = await renderPage()
    const { user } = rendered
    await user.click(
      main().getByRole("button", { name: "Add the first item to Next" }),
    )
    const field = main().getByRole("textbox", {
      name: "Title of a new item in Next",
    })
    await expectOpeningFocus(() => field)

    await user.paste(emoji(301))
    await user.keyboard("{Enter}")

    expect(field).toHaveAttribute("aria-invalid", "true")
    expect(field).toHaveAccessibleDescription(
      "Error: Use 300 characters or fewer",
    )
    expect(newItems(rendered)).toEqual([])

    await replace(user, field, "Check in from your phone")
    await user.keyboard("{Enter}")

    expect(newItems(rendered).map(({ id }) => id)).toEqual([NEW_ID])
    expect(field).not.toHaveAttribute("aria-invalid")
  })

  it("puts focus back in the field and says it aloud when Add, reached by keyboard, refuses it", async () => {
    const { user } = await renderPage()
    await user.click(
      main().getByRole("button", { name: "Add the first item to Next" }),
    )
    const field = main().getByRole("textbox", {
      name: "Title of a new item in Next",
    })
    await expectOpeningFocus(() => field)
    await user.paste(emoji(301))

    await user.tab()
    await user.tab()
    expect(main().getByRole("button", { name: "Add" })).toHaveFocus()
    await user.keyboard(" ")

    expect(field).toHaveFocus()
    expect(field).toHaveAccessibleDescription(
      "Error: Use 300 characters or fewer",
    )
    expect(
      main()
        .getAllByRole("status")
        .some(
          ({ textContent }) => textContent === "Use 300 characters or fewer",
        ),
    ).toBe(true)
  })
})
