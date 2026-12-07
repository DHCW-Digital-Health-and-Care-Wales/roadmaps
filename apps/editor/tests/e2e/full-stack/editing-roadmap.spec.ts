import type { Locator, Page } from "@playwright/test"

import { fieldOf, itemOf } from "../fixtures/item-locators"
import { choosePublishedState } from "../fixtures/published-state"
import { CARYS, expect, signInAs, test } from "./fixtures/test"

// Editing a roadmap and its items through the real API (STY-149 S4): its product
// details, items added by the form and by quick add, a tag new to the tenant, one it
// lists and one another item holds, organisations, nested details, a move, a reorder and
// a removal, saved, then published, each read back after a reload. The test adds its own
// roadmap in Cwm Aur, under names new to each attempt, so parallel specs and CI's
// retries never meet it. What the page shows of each step is held by the page tests;
// here, that each kind of change makes the round trip whole.

function main(page: Page): Locator {
  return page.getByRole("main")
}

/** Opens the dialog `opener` opens, once focus is in its first field `firstField`. */
async function openDialog(
  page: Page,
  opener: Locator,
  title: string,
  firstField: string,
): Promise<Locator> {
  await opener.click()
  const dialog = page.getByRole("dialog", { name: title })
  await expect(dialog.getByRole("textbox", { name: firstField })).toBeFocused()
  return dialog
}

/** Scrolls back to the top of the page, where the header is not stuck over its title. */
async function backToTop(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.scrollTo(0, 0)
  })
  await expect(page.locator("[data-stuck]")).toHaveCount(0)
}

/** "Product details", opened, its fields shown. */
async function openProductDetails(page: Page): Promise<Locator> {
  const details = main(page).getByRole("region", { name: "Product details" })
  const disclosure = details.getByRole("button", {
    name: "Product details",
    exact: true,
  })
  if ((await disclosure.getAttribute("aria-expanded")) !== "true") {
    await disclosure.click()
  }
  await expect(disclosure).toHaveAttribute("aria-expanded", "true")
  return details
}

/** What the opened "Product details" shows under `term`. */
function detailOf(details: Locator, term: string): Locator {
  return details
    .getByRole("term")
    .filter({ hasText: term })
    .locator("xpath=following-sibling::dd[1]")
}

/** The titles of the items listed under `placement`, in order. */
function titlesUnder(page: Page, placement: string): Locator {
  return main(page)
    .getByRole("list", { name: placement, exact: true })
    .getByRole("heading", { level: 3 })
}

/** Adds a roadmap as Carys, the Product Lead it is then assigned to, and opens it. */
async function addRoadmap(page: Page, suffix: string): Promise<string> {
  const title = `Ward Flow ${suffix}`
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto("./#/cwm-aur/")
  await signInAs(page, CARYS)
  await main(page)
    .getByRole("button", { name: "Add a roadmap" })
    .first()
    .click()
  const form = page.getByRole("dialog", { name: "Add a roadmap" })
  await form.getByRole("textbox", { name: "Product name" }).fill(title)
  await form.getByRole("button", { name: "Add roadmap" }).click()
  await expect(
    main(page).getByRole("heading", { level: 1, name: title }),
  ).toBeVisible()
  return title
}

/** Types `tag` into the item dialog's open Tags field, and adds it. */
async function typeTag(dialog: Locator, tag: string): Promise<void> {
  const field = dialog
    .getByRole("group", { name: "Tags" })
    .getByRole("textbox", { name: "Add a tag" })
  await field.fill(tag)
  await field.press("Enter")
  await expect(field).toHaveValue("")
}

/** Chooses Publish or Save changes, ticking "Mark as updated today" if `markUpdated`. */
async function sendChanges(
  page: Page,
  action: "Publish changes" | "Save changes",
  notice: string,
  { markUpdated = false } = {},
): Promise<void> {
  await main(page).getByRole("button", { name: action }).click()
  const dialog = page.getByRole("alertdialog")
  if (markUpdated) {
    await dialog
      .getByRole("checkbox", { name: "Mark as updated today" })
      .click()
  }
  await dialog.getByRole("button", { name: action }).click()
  await expect(dialog).toBeHidden()
  await expect(
    main(page).getByRole("status").filter({ hasText: notice }),
  ).toBeFocused()
  await expect(main(page).getByText(/unpublished change|to save/)).toHaveCount(
    0,
  )
}

/** Chooses `choice` from the Move menu of the item titled `title`. */
async function move(page: Page, title: string, choice: string): Promise<void> {
  await main(page)
    .getByRole("button", { name: `Move ${title}`, exact: true })
    .click()
  await page.getByRole("menuitem", { name: choice, exact: true }).click()
  await expect(page.getByRole("menu")).toBeHidden()
}

test("a Product Lead edits a roadmap and its items, saves them, then publishes more, each kept after a reload (S4)", async ({
  page,
}) => {
  // One journey through every kind of change, twice written and read back whole.
  test.slow()
  const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10)
  const title = await addRoadmap(page, suffix)
  const board = `Ward board ${suffix}`
  const letters = `Discharge letters ${suffix}`
  const forms = `Paper forms ${suffix}`
  const alerts = `Bed alerts ${suffix}`
  const wardRounds = `Ward rounds ${suffix}`
  const today = await page.evaluate(() =>
    new Date().toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }),
  )

  // The product details, its family chosen from the tenant's list.
  await openProductDetails(page)
  const about = await openDialog(
    page,
    main(page).getByRole("button", { name: "Edit Product details" }),
    "Edit product details",
    "Product name",
  )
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
  await main(page)
    .getByRole("button", { name: "Add an item to Now", exact: true })
    .click()
  const quick = main(page).getByRole("textbox", {
    name: "Title of a new item in Now",
  })
  await quick.fill(letters)
  await quick.press("Enter")
  await expect(quick).toHaveValue("")
  await quick.fill(forms)
  await quick.press("Enter")
  await expect(quick).toHaveValue("")
  await quick.fill(alerts)
  await quick.press("Enter")
  await expect(quick).toHaveValue("")
  await quick.press("Escape")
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
  await page.reload()
  await expect(
    main(page).getByRole("heading", { level: 1, name: title }),
  ).toBeVisible()
  const facts = main(page).getByRole("list", {
    name: "Roadmap details",
    exact: true,
  })
  for (const fact of [
    "Status: Beta",
    "Product lead: Carys Lewis",
    `Updated ${today}`,
  ]) {
    await expect(
      facts.getByRole("listitem").filter({ hasText: fact }),
    ).toHaveText(fact)
  }
  const details = await openProductDetails(page)
  await expect(detailOf(details, "Vision")).toHaveText(
    "Every ward sees its patients' next step.",
  )
  await expect(detailOf(details, "Family")).toHaveText("Community Care")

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
