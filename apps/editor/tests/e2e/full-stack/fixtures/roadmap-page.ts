import type { Locator, Page } from "@playwright/test"

import { expect } from "./test"

// A roadmap's page as the full-stack specs drive it: its dialogs, product details,
// items and their moves, and its publishing. It loads none of the Sheets fakes, which
// the shared `tests/e2e/fixtures/` helpers for these import through `./test`.

export function main(page: Page): Locator {
  return page.getByRole("main")
}

/** Opens the dialog `opener` opens, once focus is in its first field `firstField`. */
export async function openDialog(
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

/** "Product details", opened, its fields shown. */
export async function openProductDetails(page: Page): Promise<Locator> {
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

/** Opens "Edit product details", once focus is in its first field. */
export async function openEditProductDetails(page: Page): Promise<Locator> {
  await openProductDetails(page)
  return openDialog(
    page,
    main(page).getByRole("button", { name: "Edit Product details" }),
    "Edit product details",
    "Product name",
  )
}

/** The roadmap's fact under its title that reads `fact`, as "Status: Beta". */
export function roadmapFact(page: Page, fact: string): Locator {
  return main(page)
    .getByRole("list", { name: "Roadmap details", exact: true })
    .getByRole("listitem")
    .filter({ hasText: fact })
}

/** The titles of the items listed under `placement`, in order. */
export function titlesUnder(page: Page, placement: string): Locator {
  return main(page)
    .getByRole("list", { name: placement, exact: true })
    .getByRole("heading", { level: 3 })
}

/** Adds an item titled `title` under `placement` by the "Add an item" form, title only. */
export async function addItem(
  page: Page,
  title: string,
  placement: string,
): Promise<void> {
  const add = await openDialog(
    page,
    main(page)
      .getByRole("button", { name: "Add an item", exact: true })
      .first(),
    "Add an item",
    "Title",
  )
  await add.getByRole("textbox", { name: "Title" }).fill(title)
  await add
    .getByRole("combobox", { name: "Horizon or section" })
    .selectOption({ label: placement })
  await add.getByRole("button", { name: "Add item", exact: true }).click()
  await expect(add).toBeHidden()
}

/**
 * Adds an item under `placement` by quick add for each of `titles`, title only, once the
 * roadmap holds an item: an empty one offers the form alone.
 */
export async function quickAdd(
  page: Page,
  placement: string,
  titles: readonly string[],
): Promise<void> {
  await main(page)
    .getByRole("button", { name: `Add an item to ${placement}`, exact: true })
    .click()
  const quick = main(page).getByRole("textbox", {
    name: `Title of a new item in ${placement}`,
  })
  for (const title of titles) {
    await quick.fill(title)
    await quick.press("Enter")
    await expect(quick).toHaveValue("")
  }
  await quick.press("Escape")
}

/** Chooses `choice` from the Move menu of the item titled `title`. */
export async function move(
  page: Page,
  title: string,
  choice: string,
): Promise<void> {
  await main(page)
    .getByRole("button", { name: `Move ${title}`, exact: true })
    .click()
  await page.getByRole("menuitem", { name: choice, exact: true }).click()
  await expect(page.getByRole("menu")).toBeHidden()
}

/** Scrolls back to the top of the page, where the header is not stuck over its title. */
export async function backToTop(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.scrollTo(0, 0)
  })
  await expect(page.locator("[data-stuck]")).toHaveCount(0)
}

/** Chooses Publish or Save changes, ticking "Mark as updated today" if `markUpdated`. */
export async function sendChanges(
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

/**
 * Chooses "Publish roadmap" on a roadmap with changes pending, ticking "Mark as updated
 * today" if `markUpdated`, then "Save and publish", and returns once the dialog is gone.
 */
export async function saveAndPublish(
  page: Page,
  { markUpdated = false } = {},
): Promise<void> {
  await backToTop(page)
  await main(page).getByRole("button", { name: "Publish roadmap" }).click()
  const dialog = page.getByRole("alertdialog")
  if (markUpdated) {
    await dialog
      .getByRole("checkbox", { name: "Mark as updated today" })
      .click()
  }
  await dialog.getByRole("button", { name: "Save and publish" }).click()
  await expect(dialog).toBeHidden()
}

/** Today's date as a roadmap's "Updated" fact shows it, in the page's own time zone. */
export function shownToday(page: Page): Promise<string> {
  return page.evaluate(() =>
    new Date().toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }),
  )
}
