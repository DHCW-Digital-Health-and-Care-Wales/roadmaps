import type { Locator } from "@playwright/test"

import { fieldOf, itemOf } from "../fixtures/item-locators"
import { choosePublishedState } from "../fixtures/published-state"
import {
  backToTop,
  main,
  move,
  openDialog,
  openEditProductDetails,
  openProductDetails,
  quickAdd,
  roadmapFact,
  sendChanges,
  shownToday,
  titlesUnder,
} from "./fixtures/roadmap-page"
import { addRoadmapAs, reloadRoadmap } from "./fixtures/roadmaps"
import { CARYS, expect, test } from "./fixtures/test"

// Editing a roadmap and its items through the real API (STY-149 S4): its product
// details, items added by the form and by quick add, a tag new to the tenant, one it
// lists and one another item holds, organisations, nested details, a move, a reorder and
// a removal, saved, then published, each read back after a reload. The test adds its own
// roadmap in Cwm Aur, its items too under names new to each attempt. What the page shows
// of each step is held by the page tests; here, that each kind of change makes the round
// trip whole.

/** Types `tag` into the item dialog's open Tags field, and adds it. */
async function typeTag(dialog: Locator, tag: string): Promise<void> {
  const field = dialog
    .getByRole("group", { name: "Tags" })
    .getByRole("textbox", { name: "Add a tag" })
  await field.fill(tag)
  await field.press("Enter")
  await expect(field).toHaveValue("")
}

test("a Product Lead edits a roadmap and its items, saves them, then publishes more, each kept after a reload (S4)", async ({
  page,
}) => {
  // One journey through every kind of change, twice written and read back whole.
  test.slow()
  const { title, suffix } = await addRoadmapAs(page, CARYS, "Ward Flow")
  const board = `Ward board ${suffix}`
  const letters = `Discharge letters ${suffix}`
  const forms = `Paper forms ${suffix}`
  const alerts = `Bed alerts ${suffix}`
  const wardRounds = `Ward rounds ${suffix}`
  const today = await shownToday(page)

  // The product details, its family chosen from the tenant's list.
  const about = await openEditProductDetails(page)
  await about.getByRole("textbox", { name: "Status" }).fill("Beta")
  await about.getByRole("textbox", { name: "Product lead" }).fill("Carys Lewis")
  await about
    .getByRole("textbox", { name: "Vision" })
    .fill("Every ward sees its patients' next step.")
  const family = about.getByRole("combobox", { name: "Family" })
  await expect(family).toBeEnabled()
  await family.selectOption({ label: "Community Care" })
  await about.getByRole("button", { name: "Done" }).click()
  await expect(about).toBeHidden()

  // An item by the form, with a tag the tenant lists and one new to it, an
  // organisation and nested details.
  const add = await openDialog(
    page,
    main(page)
      .getByRole("button", { name: "Add an item", exact: true })
      .first(),
    "Add an item",
    "Title",
  )
  await add.getByRole("textbox", { name: "Title" }).fill(board)
  await add
    .getByRole("combobox", { name: "Horizon or section" })
    .selectOption({ label: "Now" })
  await add
    .getByRole("textbox", { name: "Description", exact: true })
    .fill("One board for every ward.")
  await add.getByRole("textbox", { name: "Phase" }).fill("Alpha")
  await add.getByRole("button", { name: "Add tags" }).click()
  await typeTag(add, "patient safety")
  await typeTag(add, wardRounds)
  await add.getByRole("button", { name: "Add organisations" }).click()
  await add
    .getByRole("group", { name: "Organisations" })
    .getByRole("checkbox", { name: "Hywel Dda (HDUHB)" })
    .click()
  await add.getByRole("button", { name: "Add details" }).click()
  await expect(
    add.getByRole("textbox", { name: "Detail 1 of 1, top level" }),
  ).toBeFocused()
  await page.keyboard.type("Every bed")
  await page.keyboard.press("Enter")
  await page.keyboard.type("-Sorted by discharge date")
  await add.getByRole("button", { name: "Add item", exact: true }).click()
  await expect(add).toBeHidden()

  // Three more by quick add, title only.
  await quickAdd(page, "Now", [letters, forms, alerts])
  await expect(titlesUnder(page, "Now")).toHaveText([
    board,
    letters,
    forms,
    alerts,
  ])

  await sendChanges(page, "Save changes", "Changes saved", {
    markUpdated: true,
  })

  // Published, then a second round: an edit with the tag another item holds, a move,
  // a reorder and a removal.
  await backToTop(page)
  await choosePublishedState(page, "Publish roadmap", "page")
  const edit = await openDialog(
    page,
    main(page).getByRole("button", { name: `Edit ${letters}`, exact: true }),
    "Edit this item",
    "Title",
  )
  await edit.getByRole("textbox", { name: "Phase" }).fill("Beta")
  await edit.getByRole("button", { name: "Add tags" }).click()
  await edit
    .getByRole("button", { name: `Add ${wardRounds}, on 1 other item` })
    .click()
  await edit.getByRole("button", { name: "Done" }).click()
  await expect(edit).toBeHidden()
  await move(page, board, "Next")
  await move(page, alerts, "To the top")
  await main(page)
    .getByRole("button", { name: `Remove ${forms}`, exact: true })
    .click()
  const removal = page.getByRole("dialog", { name: `Remove “${forms}”?` })
  await removal.getByRole("button", { name: "Remove", exact: true }).click()
  await expect(removal).toBeHidden()

  await sendChanges(
    page,
    "Publish changes",
    "Changes published. The public site shows them after its next nightly update.",
  )

  // Each change read back from the API.
  await reloadRoadmap(page, title)
  for (const fact of [
    "Status: Beta",
    "Product lead: Carys Lewis",
    `Updated ${today}`,
  ]) {
    await expect(roadmapFact(page, fact)).toHaveText(fact)
  }
  const details = await openProductDetails(page)
  await expect(fieldOf(details, "Vision")).toHaveText(
    "Every ward sees its patients' next step.",
  )
  await expect(fieldOf(details, "Family")).toHaveText("Community Care")

  await expect(titlesUnder(page, "Now")).toHaveText([alerts, letters])
  await expect(titlesUnder(page, "Next")).toHaveText([board])
  await expect(main(page).getByRole("heading", { name: forms })).toHaveCount(0)
  const boardItem = itemOf(page, board)
  await expect(fieldOf(boardItem, "Phase")).toHaveText("Alpha")
  await expect(fieldOf(boardItem, "Description")).toHaveText(
    "One board for every ward.",
  )
  // The tenant's own spelling of a tag it lists, in the API's order.
  await expect(fieldOf(boardItem, "Tags")).toHaveText(
    `Patient safety, ${wardRounds}`,
  )
  await expect(fieldOf(boardItem, "Organisations")).toHaveText("Hywel Dda")
  await expect(fieldOf(boardItem, "Details").locator("ul ul")).toHaveText(
    "Sorted by discharge date",
  )
  const lettersItem = itemOf(page, letters)
  await expect(fieldOf(lettersItem, "Phase")).toHaveText("Beta")
  await expect(fieldOf(lettersItem, "Tags")).toHaveText(wardRounds)
})
