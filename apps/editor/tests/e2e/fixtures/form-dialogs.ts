import { expect, type Locator, type Page } from "@playwright/test"

import type { Language } from "./look"
import { openProductDetails } from "./product-details"

// A roadmap's page's form dialogs as either data source's suite opens them: the
// roadmap dialog from "Product details", the item dialog to add or edit an item, and how a spec
// waits for one to be ready. It imports `expect` from Playwright itself, as `./test`
// would load the Sheets fakes into the full-stack suite; `dialogs.ts` holds the rest.

/** What a form dialog is found by, in the page's language. */
export interface DialogNames {
  /** Its heading, which names it. */
  title: string
  /** Its first field, where focus goes as it opens. */
  firstField: string
}

/**
 * The roadmap dialog editing a roadmap's product details, in each language: `opener` is
 * the Edit at the foot of the open "Product details", `moreItem` the item of More that
 * opens it too (STY-065 S5).
 */
export const EDIT_ROADMAP = {
  en: {
    opener: "Edit Product details",
    moreItem: "Edit product details",
    title: "Edit product details",
    firstField: "Product name",
    lastField: "Roadmap last updated",
  },
  cy: {
    opener: "Golygu Manylion y cynnyrch",
    moreItem: "Golygu manylion y cynnyrch",
    title: "Golygu manylion y cynnyrch",
    firstField: "Enw'r cynnyrch (Saesneg)",
    lastField: "Diweddarwyd y map trywydd ddiwethaf",
  },
} as const satisfies Record<
  Language,
  DialogNames & { opener: string; moreItem: string; lastField: string }
>

/**
 * The item dialog editing an item, in each language: `opener` is the Edit on the
 * item's card, which its title follows.
 */
const EDIT_ITEM = {
  en: { opener: "Edit", title: "Edit this item", firstField: "Title" },
  cy: {
    opener: "Golygu",
    title: "Golygu'r eitem hon",
    firstField: "Teitl (Saesneg)",
  },
} as const satisfies Record<Language, DialogNames & { opener: string }>

/**
 * The item dialog adding an item, in each language: `opener` is "Add an item", with the
 * page's actions and in an empty roadmap's panel.
 */
const ADD_ITEM = {
  en: {
    opener: "Add an item",
    title: "Add an item",
    firstField: "Title",
    placement: "Horizon or section",
    submit: "Add item",
  },
  cy: {
    opener: "Ychwanegu eitem",
    title: "Ychwanegu eitem",
    firstField: "Teitl (Saesneg)",
    placement: "Gorwel neu adran",
    submit: "Ychwanegu'r eitem",
  },
} as const satisfies Record<
  Language,
  DialogNames & { opener: string; placement: string; submit: string }
>

/**
 * Clicks `opener` and returns the dialog it opens, once focus is in its first field:
 * the dialog is ready then, and not before.
 */
export async function openDialog(
  page: Page,
  opener: Locator,
  { title, firstField }: DialogNames,
): Promise<Locator> {
  await opener.click()
  const dialog = page.getByRole("dialog", { name: title })
  await expect(dialog.getByRole("textbox", { name: firstField })).toBeFocused()
  return dialog
}

/** Scrolls back to the top of the page, where the header is not stuck over its title. */
export async function backToTop(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.scrollTo(0, 0)
  })
  await expect(page.locator("[data-stuck]")).toHaveCount(0)
}

/** The Edit at the foot of the open "Product details", on a roadmap's page in `language`. */
export function editRoadmapButton(
  page: Page,
  language: Language = "en",
): Locator {
  return page
    .getByRole("main")
    .getByRole("button", { name: EDIT_ROADMAP[language].opener })
}

/** The roadmap dialog, open or not, in `language`. */
export function editRoadmapDialog(
  page: Page,
  language: Language = "en",
): Locator {
  return page.getByRole("dialog", { name: EDIT_ROADMAP[language].title })
}

/**
 * Opens the roadmap dialog on the roadmap whose page is open, from Edit at the foot of
 * the open "Product details" (STY-065 S3), which this opens first, back at the top of
 * the page: once the header has stuck, the details are not in it (STY-059). As
 * `openAddRoadmapDialog`, a spec whose spreadsheet has the family and category lists
 * passes `offersLists`; one on the Welsh interface passes its `language`.
 */
export async function openEditRoadmapDialog(
  page: Page,
  {
    offersLists = false,
    language = "en",
  }: { offersLists?: boolean; language?: Language } = {},
): Promise<Locator> {
  await backToTop(page)
  await openProductDetails(page, language)
  const dialog = await openDialog(
    page,
    editRoadmapButton(page, language),
    EDIT_ROADMAP[language],
  )
  if (offersLists) await expectOffersLists(dialog)
  return dialog
}

/**
 * Waits for the roadmap dialog to offer a family and a category, their lists read: each
 * is a select, held while its list is read.
 */
export async function expectOffersLists(dialog: Locator): Promise<void> {
  const selects = dialog.getByRole("combobox")
  await expect(selects).toHaveCount(2)
  for (const select of await selects.all()) await expect(select).toBeEnabled()
}

/** The Edit on the card of the item titled `title`, on a roadmap's page in `language`. */
export function editItemButton(
  page: Page,
  title: string,
  language: Language = "en",
): Locator {
  return page.getByRole("main").getByRole("button", {
    name: `${EDIT_ITEM[language].opener} ${title}`,
    exact: true,
  })
}

/** Opens the item dialog on the item titled `title`, from its card's Edit. */
export function openEditItemDialog(
  page: Page,
  title: string,
  language: Language = "en",
): Promise<Locator> {
  return openDialog(
    page,
    editItemButton(page, title, language),
    EDIT_ITEM[language],
  )
}

/**
 * A roadmap's page's "Add an item" buttons, in `language`: with the page's actions,
 * then an empty roadmap's panel's own.
 */
export function addItemButtons(page: Page, language: Language = "en"): Locator {
  return page
    .getByRole("main")
    .getByRole("button", { name: ADD_ITEM[language].opener, exact: true })
}

/**
 * Opens the item dialog to add an item, from "Add an item" with the page's actions, or
 * from `opener`.
 */
export function openAddItemDialog(
  page: Page,
  {
    language = "en",
    opener = addItemButtons(page, language).first(),
  }: { language?: Language; opener?: Locator } = {},
): Promise<Locator> {
  return openDialog(page, opener, ADD_ITEM[language])
}

/**
 * Adds an item titled `title` to the horizon or section headed `placement`, with "Add
 * item", and waits for the dialog to go: the item is then pending, on its card.
 */
export async function addItem(
  page: Page,
  title: string,
  placement: string,
  language: Language = "en",
): Promise<void> {
  const names = ADD_ITEM[language]
  const dialog = await openAddItemDialog(page, { language })
  await dialog.getByRole("textbox", { name: names.firstField }).fill(title)
  await dialog
    .getByRole("combobox", { name: names.placement })
    .selectOption({ label: placement })
  await dialog.getByRole("button", { name: names.submit, exact: true }).click()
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
