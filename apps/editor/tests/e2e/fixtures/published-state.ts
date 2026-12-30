import { expect, type Page } from "@playwright/test"

import { openMenu } from "./menus"

// Publishing or unpublishing a roadmap from its page (STY-035), in either data source's
// suite: the action, from the page's notice or its Manage menu, then its dialog's
// confirmation.

/**
 * Chooses `action` ("Publish roadmap" or "Unpublish roadmap"), from the page or its Manage
 * menu, then confirms it in its dialog, and returns once the dialog is gone.
 */
export async function choosePublishedState(
  page: Page,
  action: "Publish roadmap" | "Unpublish roadmap",
  from: "page" | "menu",
): Promise<void> {
  const main = page.getByRole("main")
  if (from === "page") {
    await main.getByRole("button", { name: action }).click()
  } else {
    const menu = await openMenu(
      main.getByRole("button", { name: "Manage", exact: true }),
    )
    await menu.getByRole("menuitem", { name: action }).click()
  }
  const dialog = page.getByRole("alertdialog")
  await dialog.getByRole("button", { name: action }).click()
  await expect(dialog).toBeHidden()
}
