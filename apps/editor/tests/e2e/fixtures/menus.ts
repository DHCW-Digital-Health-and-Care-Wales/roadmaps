import { expect, type Locator, type Page } from "@playwright/test"

import { animationsDone } from "./layout"

/**
 * Opens the menu `trigger` opens and returns it once it has opened: focus inside and its
 * zoom-in ended. Choose from it by pointer only then: an item clicked as it still zooms
 * in is not stable, so Playwright retries with a scroll of the page, and on a busy host
 * the menu places itself again between press and release, off the pointer, so no item is
 * chosen. One opened from the roadmap's header catches up with its trigger in the strip
 * pinned at the top (DEF-055); a card's Move menu, left no room by that scroll, flips to
 * its trigger's other side.
 */
export async function openMenu(trigger: Locator): Promise<Locator> {
  await trigger.click()
  const menu = trigger.page().getByRole("menu")
  await expect(menu).toBeFocused()
  await animationsDone(trigger.page())
  return menu
}

/** The **…** of the item titled `title` on a roadmap's page, in API mode (STY-316). */
export function itemMenuButton(page: Page, title: string): Locator {
  return page
    .getByRole("main")
    .getByRole("button", { name: `More for ${title}`, exact: true })
}

/** Opens the menu of the item titled `title` and chooses `choice`. */
export async function chooseFromItemMenu(
  page: Page,
  title: string,
  choice: string,
): Promise<void> {
  const menu = await openMenu(itemMenuButton(page, title))
  await menu.getByRole("menuitem", { name: choice, exact: true }).click()
  await expect(menu).toBeHidden()
}
