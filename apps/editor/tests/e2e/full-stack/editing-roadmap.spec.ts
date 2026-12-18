import {
  openAddItemDialog,
  openEditItemDialog,
  openEditRoadmapDialog,
} from "../fixtures/form-dialogs"
import { fieldOf, itemOf } from "../fixtures/item-locators"
import { openProductDetails } from "../fixtures/product-details"
import {
  main,
  move,
  publishNow,
  publishRoadmap,
  quickAdd,
  roadmapFact,
  saveDraft,
  shownToday,
  titlesUnder,
  typeTag,
} from "./fixtures/roadmap-journey"
import { addRoadmapAs, reloadRoadmap } from "./fixtures/roadmaps"
import { CARYS, expect, test } from "./fixtures/test"

// Editing a roadmap and its items through the real API (STY-149 S4): its product
// details, items added by the form and by quick add, a tag new to the tenant, one it
// lists and one another item holds, organisations, nested details, a move, a reorder and
// a removal, saved, then published, each read back after a reload. The test adds its own
// roadmap in Cwm Aur, its items too under names new to each attempt. What the page shows
// of each step is held by the page tests; here, that each kind of change makes the round
// trip whole.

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

  const scratchPutBodies: string[] = []
  page.on("request", (request) => {
    if (request.method() === "PUT" && request.url().endsWith("/scratch")) {
      scratchPutBodies.push(request.postData() ?? "")
    }
  })

  // The product details, its family chosen from the tenant's list.
  const about = await openEditRoadmapDialog(page)
  await about.getByRole("textbox", { name: "Status" }).fill("Beta")
  await about
    .getByRole("textbox", { name: "Public product lead" })
    .fill("Carys Lewis")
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
  const add = await openAddItemDialog(page)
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

  const draftNote = `Initial ward flow draft ${suffix}`
  await saveDraft(page, { markUpdated: true, note: draftNote })
  // Save note must stay in memory and POST .../save alone — never in PUT .../scratch (STY-187 D10).
  for (const body of scratchPutBodies) {
    expect(body).not.toContain(draftNote)
  }

  // Publish the saved shared draft standalone, then make a second round of edits: an edit
  // with the tag another item holds, a move, a reorder and a removal, saved to the shared
  // draft first (without auto-publishing) and then published via 2C2 `Publish now…`.
  await publishRoadmap(page, title)
  const edit = await openEditItemDialog(page, letters)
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
  await expect(removal).toContainText(
    "It leaves the shared draft when you save.",
  )
  await removal.getByRole("button", { name: "Remove", exact: true }).click()
  await expect(removal).toBeHidden()

  const postSave = await saveDraft(page, {
    note: `Second round draft ${suffix}`,
  })
  await publishNow(page, postSave, title)

  // Each change read back from the API.
  await reloadRoadmap(page, title)
  for (const fact of [
    "Status: Beta",
    "Public product lead: Carys Lewis",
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
