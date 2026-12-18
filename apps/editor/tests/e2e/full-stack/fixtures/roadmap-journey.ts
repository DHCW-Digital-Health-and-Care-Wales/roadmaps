import type { Locator, Page } from "@playwright/test"

import { backToTop, openEditRoadmapDialog } from "../../fixtures/form-dialogs"
import { roadmapFacts } from "../../fixtures/product-details"
import { expect } from "./test"

// What the full-stack specs do on a roadmap's page beside the shared helpers in
// `tests/e2e/fixtures/` that load no Sheets fake (`form-dialogs.ts`,
// `product-details.ts`, `item-locators.ts`, `published-state.ts`): its items' quick add
// and moves, and sending its changes.

export function main(page: Page): Locator {
  return page.getByRole("main")
}

/** The roadmap's fact under its title that reads `fact`, as "Status: Beta". */
export function roadmapFact(page: Page, fact: string): Locator {
  return roadmapFacts(page).getByRole("listitem").filter({ hasText: fact })
}

/** The titles of the items listed under `placement`, in order. */
export function titlesUnder(page: Page, placement: string): Locator {
  return main(page)
    .getByRole("list", { name: placement, exact: true })
    .getByRole("heading", { level: 3 })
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
  const trigger = main(page).getByRole("button", {
    name: `Add an item to ${placement}`,
    exact: true,
  })
  await expect(trigger).not.toHaveAttribute("aria-disabled", "true")
  await trigger.click()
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
  const button = main(page).getByRole("button", {
    name: `Move ${title}`,
    exact: true,
  })
  await expect(button).not.toHaveAttribute("aria-disabled", "true")
  await button.click()
  await page.getByRole("menuitem", { name: choice, exact: true }).click()
  await expect(page.getByRole("menu")).toBeHidden()
}

/** Ticks "Mark as updated today" in the publish or save dialog `dialog`. */
async function markUpdatedToday(dialog: Locator): Promise<void> {
  await dialog.getByRole("checkbox", { name: "Mark as updated today" }).click()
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
  if (markUpdated) await markUpdatedToday(dialog)
  await dialog.getByRole("button", { name: action }).click()
  await expect(dialog).toBeHidden()
  await expect(
    main(page).getByRole("status").filter({ hasText: notice }),
  ).toBeFocused()
  await expect(
    main(page).getByText(/unpublished change|to save|private edit/),
  ).toHaveCount(0)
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
  if (markUpdated) await markUpdatedToday(dialog)
  await dialog.getByRole("button", { name: "Save and publish" }).click()
  await expect(dialog).toBeHidden()
}

/** Types `tag` into the item dialog's open Tags field, and adds it. */
export async function typeTag(dialog: Locator, tag: string): Promise<void> {
  const field = dialog
    .getByRole("group", { name: "Tags" })
    .getByRole("textbox", { name: "Add a tag" })
  await field.fill(tag)
  await field.press("Enter")
  await expect(field).toHaveValue("")
}

/** Sets the roadmap's Status in "Edit product details". */
export async function editStatus(page: Page, status: string): Promise<void> {
  const about = await openEditRoadmapDialog(page)
  await about.getByRole("textbox", { name: "Status" }).fill(status)
  await about.getByRole("button", { name: "Done" }).click()
  await expect(about).toBeHidden()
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
