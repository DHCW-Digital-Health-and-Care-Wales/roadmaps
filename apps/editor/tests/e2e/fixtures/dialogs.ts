import type { Locator, Page } from "@playwright/test"

import { boxOf } from "./layout"
import {
  EDIT_ROADMAP,
  expectOffersLists,
  openDialog,
  openEditItemDialog,
  type DialogNames,
} from "./form-dialogs"
import type { Language } from "./look"
import { openMenu } from "./menus"
import { moreButton } from "./roadmap-page"
import { connect, expect, roadmapCards } from "./test"

// The form dialogs (EPC-011, _The dialogs_): how a spec opens one and clicks outside
// it. A story that adds a dialog adds its names and its way in here, or in
// `form-dialogs.ts` when the full-stack suite opens it too.

/** "Add a roadmap": the buttons that open it carry its heading. */
export const ADD_ROADMAP = {
  title: "Add a roadmap",
  firstField: "Product name",
} as const satisfies DialogNames

/**
 * The close button in the corner of `dialog` (STY-068). A dialog's footer Close, and the
 * conflict review's, carry its name too, so both are found by their slots.
 */
export function cornerClose(dialog: Locator): Locator {
  return dialog.locator('[data-slot="dialog-close-button"]')
}

/** Whether `locator` lies wholly within the screen as it is now scrolled. */
export async function isInView(page: Page, locator: Locator): Promise<boolean> {
  const box = await boxOf(locator)
  const size = page.viewportSize()
  if (!size) throw new Error("No viewport")
  return box.y >= 0 && box.bottom <= size.height
}

/** The conflict review's Close in its foot, which its corner close button repeats. */
export function reviewFooterClose(review: Locator): Locator {
  return review.locator('[data-slot="dialog-close"]')
}

/**
 * Clicks the dimmed page above `dialog` and beside it, wherever it sits: a click
 * outside a form dialog, or an alert dialog such as the hold after a write, does
 * nothing, which the caller then shows.
 */
export async function clickOutside(page: Page, dialog: Locator): Promise<void> {
  const box = await boxOf(dialog)
  const spots = [
    { x: box.x + box.width / 2, y: box.y / 2 },
    { x: box.x / 2, y: box.y + box.height / 2 },
  ].filter(({ x, y }) => x >= 1 && y >= 1)
  if (spots.length === 0) throw new Error("The dialog covers the page")
  for (const { x, y } of spots) await page.mouse.click(x, y)
}

/** The roadmap list's "Add a roadmap" buttons: beside Refresh, and the empty list's own. */
export function addRoadmapButtons(page: Page): Locator {
  return page.getByRole("main").getByRole("button", { name: ADD_ROADMAP.title })
}

/** The "Add a roadmap" dialog, open or not. */
export function addRoadmapDialog(page: Page): Locator {
  return page.getByRole("dialog", { name: ADD_ROADMAP.title })
}

/**
 * Connects on the roadmap list, waits for its three roadmaps and opens "Add a roadmap"
 * from the button beside Refresh. A spec whose spreadsheet has the family and category
 * lists (`EXAMPLE_SPREADSHEET_WITH_LISTS`) passes `offersLists`, and gets the dialog
 * once it offers both.
 */
export async function openAddRoadmapDialog(
  page: Page,
  { offersLists = false } = {},
): Promise<Locator> {
  await page.goto("./")
  await connect(page)
  await expect(roadmapCards(page)).toHaveCount(3)
  const dialog = await openDialog(page, addRoadmapButtons(page), ADD_ROADMAP)
  if (offersLists) await expectOffersLists(dialog)
  return dialog
}

/**
 * Opens the roadmap dialog from "Edit product details" in More, the details as they are
 * (STY-065 S5), and returns it once focus is in its first field.
 */
export async function openEditRoadmapDialogFromMore(
  page: Page,
  language: Language = "en",
): Promise<Locator> {
  const menu = await openMenu(moreButton(page, language))
  return openDialog(
    page,
    menu.getByRole("menuitem", { name: EDIT_ROADMAP[language].moreItem }),
    EDIT_ROADMAP[language],
  )
}

/** The question an item's Remove asks first (STY-049), in each language. */
const REMOVAL = {
  en: { opener: "Remove", confirm: "Remove", notDoing: "Move to Not doing" },
  cy: {
    opener: "Tynnu",
    confirm: "Tynnu",
    notDoing: "Symud i Ddim yn bwrw ymlaen",
  },
} as const satisfies Record<
  Language,
  { opener: string; confirm: string; notDoing: string }
>

/** The removal dialog asking about the item titled `title`, open or not. */
function removalDialog(
  page: Page,
  title: string,
  language: Language = "en",
): Locator {
  const heading = language === "en" ? "Remove" : "Tynnu"
  return page.getByRole("dialog", { name: `${heading} “${title}”?` })
}

/**
 * Chooses Remove on the item titled `title` and returns the dialog it opens, once
 * focus is on its first stop: the dialog is ready then. That is its first button, or
 * its header where a long title makes the header scroll (CHO-026).
 */
export async function askToRemove(
  page: Page,
  title: string,
  language: Language = "en",
): Promise<Locator> {
  await page
    .getByRole("main")
    .getByRole("button", {
      name: `${REMOVAL[language].opener} ${title}`,
      exact: true,
    })
    .click()
  const dialog = removalDialog(page, title, language)
  await expect(
    dialog.getByRole("region").or(dialog.getByRole("button")).first(),
  ).toBeFocused()
  return dialog
}

/**
 * Removes the item titled `title`, from its card's or row's Remove and the dialog's
 * Remove, and waits for the dialog to go.
 */
export async function confirmRemoval(
  page: Page,
  title: string,
  language: Language = "en",
): Promise<void> {
  const dialog = await askToRemove(page, title, language)
  await dialog
    .getByRole("button", { name: REMOVAL[language].confirm, exact: true })
    .click()
  await expect(dialog).toBeHidden()
}

/**
 * Gives a roadmap one pending change: opens its page and retitles the item `item`, so the
 * roadmap has unpublished changes.
 */
export async function changeItem(
  page: Page,
  roadmapId: string,
  item: string,
): Promise<void> {
  await page.goto(`./#/roadmaps/${roadmapId}`)
  await expect(
    page.getByRole("main").getByRole("heading", { level: 3, name: item }),
  ).toBeVisible()
  const form = await openEditItemDialog(page, item)
  await form.getByRole("textbox", { name: "Title" }).fill(`${item}, edited`)
  await form.getByRole("button", { name: "Done" }).click()
  await expect(form).toBeHidden()
}

/** The start of the notice a publish that went through shows. */
const PUBLISHED = "Changes published."

/**
 * Holds the publish dialog's closing until a second after its notice shows, as a loaded
 * runner can: the notice takes focus only as the closing ends. Call before `goto`.
 */
export async function holdPublishDialogClosing(page: Page): Promise<void> {
  await page.addInitScript((published) => {
    document.addEventListener("DOMContentLoaded", () => {
      const hold = document.createElement("style")
      hold.textContent =
        '[data-slot="alert-dialog-content"][data-closed] { animation-play-state: paused !important; }'
      document.head.append(hold)
      const noticeShown = new MutationObserver(() => {
        if (!document.body.textContent.includes(published)) return
        noticeShown.disconnect()
        // eslint-disable-next-line tests/no-fixed-pause -- Not a pause a test waits out: the closing is held until the notice shows; the second sets how late it then ends.
        setTimeout(() => {
          hold.remove()
        }, 1000)
      })
      noticeShown.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      })
    })
  }, PUBLISHED)
}

/**
 * Publishes a first edit of Product A, "Minimal card" retitled "A minimal card", which
 * gives every item its ID: only an item with an ID can be found again, so only then
 * does a co-lead's change conflict.
 */
export async function publishOnce(page: Page): Promise<void> {
  const main = page.getByRole("main")
  const form = await openEditItemDialog(page, "Minimal card")
  await form.getByRole("textbox", { name: "Title" }).fill("A minimal card")
  await form.getByRole("button", { name: "Done" }).click()
  await main.getByRole("button", { name: "Publish changes" }).click()
  await confirmPublish(page)
}

/**
 * Chooses Publish changes in the publish dialog and returns once the notice its outcome
 * brings has focus: by default "Changes published". The notice takes focus only as the
 * dialog finishes closing, after it shows, so a step taken on its showing can lose focus
 * to it.
 */
export async function confirmPublish(
  page: Page,
  notice: Locator = page
    .getByRole("main")
    .getByRole("status")
    .filter({ hasText: PUBLISHED }),
): Promise<void> {
  const dialog = page.getByRole("alertdialog")
  await dialog.getByRole("button", { name: "Publish changes" }).click()
  await expect(dialog).toBeHidden()
  await expect(notice).toBeFocused()
}

/** The dialog an action that needs a session asks in once it has expired (STY-057). */
export function reconnectDialog(page: Page): Locator {
  return page.getByRole("alertdialog", { name: "Your session has expired" })
}

/** The reconnect dialog's Reconnect. */
export function reconnectButton(page: Page): Locator {
  return reconnectDialog(page).getByRole("button", { name: "Reconnect" })
}
