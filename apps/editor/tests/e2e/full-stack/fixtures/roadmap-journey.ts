import type { Locator, Page } from "@playwright/test"

import { backToTop, openEditRoadmapDialog } from "../../fixtures/form-dialogs"
import { openMenu } from "../../fixtures/menus"
import { roadmapFacts } from "../../fixtures/product-details"
import { expect } from "./test"

// What the full-stack specs do on a roadmap's page beside the shared helpers in
// `tests/e2e/fixtures/` that load no Sheets fake (`form-dialogs.ts`, `menus.ts`,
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
  const menu = await openMenu(button)
  await menu.getByRole("menuitem", { name: choice, exact: true }).click()
  await expect(menu).toBeHidden()
}

/** Ticks "Mark as updated today" in the save dialog `dialog`. */
async function markUpdatedToday(dialog: Locator): Promise<void> {
  await dialog.getByRole("checkbox", { name: "Mark as updated today" }).click()
}

/**
 * Saves pending private edits to the shared draft through `2A1` (`SaveDraftDialog`,
 * STY-187), optionally entering a save note and/or ticking "Mark as updated today".
 * Returns the focused `2C2` post-save status notice.
 */
export async function saveDraft(
  page: Page,
  {
    markUpdated = false,
    note,
  }: { readonly markUpdated?: boolean; readonly note?: string } = {},
): Promise<Locator> {
  await main(page).getByRole("button", { name: "Save to shared draft" }).click()
  const dialog = page.getByRole("dialog", { name: "Save to shared draft?" })
  if (note !== undefined) {
    await dialog
      .getByRole("textbox", { name: "Note for version history (optional)" })
      .fill(note)
  }
  if (markUpdated) await markUpdatedToday(dialog)
  await dialog.getByRole("button", { name: "Save to shared draft" }).click()
  await expect(dialog).toBeHidden()
  const status = main(page)
    .getByRole("status")
    .filter({ hasText: "Saved to shared draft" })
  await expect(status).toBeFocused()
  await expect(
    main(page).getByText(/unpublished change|to save|private edit/),
  ).toHaveCount(0)
  return status
}

/**
 * Saves and publishes pending private edits atomically through `2B1`'s `SplitButton`
 * caret -> `2A2` (`SaveDraftDialog` Step 2, STY-217). Returns the focused `2B4` notice.
 */
export async function saveAndPublish(
  page: Page,
  title: string,
  {
    markUpdated = false,
    note,
  }: {
    readonly markUpdated?: boolean
    readonly note?: string
  } = {},
): Promise<Locator> {
  const menu = await openMenu(
    main(page).getByRole("button", { name: "More save options" }),
  )
  await menu.getByRole("menuitem", { name: "Save and publish…" }).click()

  const step2 = page.getByRole("dialog", { name: `Save and publish ${title}?` })
  await expect(step2).toBeVisible()
  if (note !== undefined) {
    await step2
      .getByRole("textbox", { name: "Note for version history (optional)" })
      .fill(note)
  }
  if (markUpdated) await markUpdatedToday(step2)
  await step2.getByRole("button", { name: "Save and publish" }).click()
  await expect(step2).toBeHidden()
  const status = main(page).getByRole("status").filter({
    hasText:
      "Changes saved and published. The public site shows them after its next update.",
  })
  await expect(status).toBeFocused()
  await expect(
    main(page).getByText(/unpublished change|to save|private edit/),
  ).toHaveCount(0)
  return status
}

function publishedNoticeText(title: string): string {
  return `${title} is published. The public site shows it after its next update.`
}

async function expectStatusNotice(page: Page, text: string): Promise<void> {
  await expect(
    main(page).getByRole("status").filter({ hasText: text }),
  ).toBeVisible()
}

async function confirmSnapshotPublish(
  page: Page,
  title: string,
  expectedNotice = publishedNoticeText(title),
): Promise<void> {
  const dialog = page.getByRole("alertdialog", { name: `Publish ${title}?` })
  await dialog.getByRole("button", { name: "Publish roadmap" }).click()
  await expect(dialog).toBeHidden()
  await expectStatusNotice(page, expectedNotice)
}

/**
 * Publishes the just-saved version via `2C2`'s `Publish now…` action and confirms the
 * standalone snapshot publish dialog (STY-187 S6).
 */
export async function publishNow(
  page: Page,
  postSaveNotice: Locator,
  title: string,
  expectedNotice?: string,
): Promise<void> {
  await postSaveNotice.getByRole("button", { name: "Publish now…" }).click()
  await confirmSnapshotPublish(page, title, expectedNotice)
}

/**
 * Publishes an unpublished API-mode roadmap through Pass 2 review (`STY-218` D2):
 * **Publish roadmap** -> latest saved snapshot page -> **Publish this version** ->
 * confirm **Publish version** -> **Back to shared draft**.
 */
export async function publishRoadmap(page: Page, title: string): Promise<void> {
  await backToTop(page)
  await main(page).getByRole("button", { name: "Publish roadmap" }).click()
  await main(page)
    .getByRole("button", { name: /^Publish this version/ })
    .click()
  const dialog = page.getByRole("dialog", { name: `Publish ${title}?` })
  await dialog.getByRole("button", { name: "Publish version" }).click()
  await expect(dialog).toBeHidden()
  await expectStatusNotice(
    page,
    "The public site shows it after its next update.",
  )
  await main(page).getByRole("link", { name: "Back to shared draft" }).click()
  await expect(
    main(page).getByRole("heading", { level: 1, name: title }),
  ).toBeVisible()
  await expect(
    main(page).getByText("Not published", { exact: true }),
  ).toHaveCount(0)
}

/**
 * Unpublishes a published API-mode roadmap via **More -> Unpublish roadmap** (`2B5`,
 * `STY-218` D5) and waits for the accessible status notice.
 */
export async function unpublishRoadmap(
  page: Page,
  title: string,
): Promise<void> {
  await backToTop(page)
  const menu = await openMenu(
    main(page).getByRole("button", { name: "More", exact: true }),
  )
  await menu.getByRole("menuitem", { name: "Unpublish roadmap" }).click()
  const dialog = page.getByRole("dialog", { name: `Unpublish ${title}?` })
  await expect(
    dialog.getByText(
      /whichever version is published when your request arrives/,
    ),
  ).toBeVisible()
  await dialog.getByRole("button", { name: "Unpublish roadmap" }).click()
  await expect(dialog).toBeHidden()
  await expectStatusNotice(
    page,
    `${title} is unpublished. The public site removes it after its next update. All saved versions stay in the editor.`,
  )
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
