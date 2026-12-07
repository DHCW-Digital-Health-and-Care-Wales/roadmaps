import type { Locator } from "@playwright/test"

import { animationsDone } from "./layout"
import { expect } from "./test"

/**
 * Opens the menu `trigger` opens and returns it once it has opened: focus inside and its
 * zoom-in ended. Choose from it by pointer only then. A menu opened from the roadmap's
 * header hangs from the strip pinned at the top once stuck: an item clicked as it still
 * zooms in is not stable, Playwright retries with a scroll of the page, and the menu then
 * catches up with its pinned trigger, off the pointer, before the press ends, so no item
 * is chosen (DEF-055).
 */
export async function openMenu(trigger: Locator): Promise<Locator> {
  await trigger.click()
  const menu = trigger.page().getByRole("menu")
  await expect(menu).toBeFocused()
  await animationsDone(trigger.page())
  return menu
}
