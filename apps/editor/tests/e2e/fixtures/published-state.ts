import { expect, type Page } from "@playwright/test"

// Publishing or unpublishing a roadmap from its page (STY-035), in either data source's
// suite: the action, from the page's notice or its More menu, then its dialog's
// confirmation. It imports `expect` from Playwright itself, as `./test` would load the
// Sheets fakes into the API-mode and full-stack suites.

/**
 * Chooses `action` ("Publish roadmap" or "Unpublish roadmap"), from the page or its More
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
    // By hand: More is chosen here with the header in the page's flow, where page and
    // menu scroll together.
    await main.getByRole("button", { name: "More", exact: true }).click()
    await page.getByRole("menuitem", { name: action }).click()
  }
  const dialog = page.getByRole("alertdialog")
  await dialog.getByRole("button", { name: action }).click()
  await expect(dialog).toBeHidden()
}
