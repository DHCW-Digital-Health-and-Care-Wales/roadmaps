import type { Locator, Page } from "@playwright/test"

import {
  openAddItemDialog,
  openEditItemDialog,
  openEditRoadmapDialog,
} from "../fixtures/form-dialogs"
import { fieldOf, itemOf } from "../fixtures/item-locators"
import { openProductDetails } from "../fixtures/product-details"
import { main, saveDraft } from "./fixtures/roadmap-journey"
import { addRoadmapAs, reloadRoadmap } from "./fixtures/roadmaps"
import { IWAN, expect, test } from "./fixtures/test"

// An Admin retires a category and an organisation in use, through the real API, then
// reinstates them (STY-247 S4), pointed to the category on trying to add its name again
// (STY-276 S4), in Cwm Aur, under names new to each attempt, so parallel
// specs and CI's retries never meet them. They share the tenant's lists, so nothing here
// counts entries or expects the Retired view to go. The dialogs, the views and focus are
// held by `families-page-retirement.test.tsx`.

test("an Admin retires a category and an organisation, kept by the roadmap and item that have them and offered to no other, then reinstates both (S4)", async ({
  page,
}) => {
  // Every step is written to the API and read back.
  test.slow()
  const { title, suffix } = await addRoadmapAs(page, IWAN, "Care Plans")
  const roadmapUrl = page.url()
  const category = `Dental ${suffix}`
  const organisation = `Eye Care ${suffix}`
  const shortName = `Eyes ${suffix}`
  const item = `Shared plans ${suffix}`

  await openTab(page, "Categories")
  await main(page).getByRole("button", { name: "Add a category" }).click()
  const addCategory = page.getByRole("form", { name: "Add a category" })
  await addCategory.getByLabel("English").fill(category)
  await addCategory.getByRole("button", { name: "Add category" }).click()
  await expect(notice(page)).toHaveText(`${category} added`)

  await openTab(page, "Organisations")
  await main(page).getByRole("button", { name: "Add an organisation" }).click()
  const addOrganisation = page.getByRole("form", {
    name: "Add an organisation",
  })
  for (const [pair, text] of [
    ["Full name", organisation],
    ["Short name", shortName],
  ] as const) {
    await addOrganisation
      .getByRole("group", { name: pair })
      .getByRole("textbox", { name: "English" })
      .fill(text)
  }
  await addOrganisation
    .getByRole("button", { name: "Add organisation" })
    .click()
  await expect(notice(page)).toHaveText(`${organisation} added`)

  // The roadmap has the category, and its item is for the organisation.
  await page.goto(roadmapUrl)
  const details = await openEditRoadmapDialog(page)
  await details
    .getByRole("combobox", { name: "Category" })
    .selectOption({ label: category })
  await details.getByRole("button", { name: "Done" }).click()
  await expect(details).toBeHidden()
  const add = await openAddItemDialog(page)
  await add.getByRole("textbox", { name: "Title" }).fill(item)
  await add
    .getByRole("combobox", { name: "Horizon or section" })
    .selectOption({ label: "Now" })
  await add.getByRole("button", { name: "Add organisations" }).click()
  await add.getByRole("checkbox", { name: shortName }).click()
  await add.getByRole("button", { name: "Add item", exact: true }).click()
  await expect(add).toBeHidden()
  await saveDraft(page)

  // Each retired once what uses it is known.
  await openTab(page, "Categories")
  const retireCategory = await ask(page, "Retire", category)
  await expect(retireCategory.getByRole("status")).toHaveText(
    "Shared drafts: 1",
  )
  await expect(retireCategory.getByRole("listitem")).toHaveText(title)
  await retireCategory.getByRole("button", { name: "Retire category" }).click()
  await expect(notice(page)).toHaveText(
    `${category} retired. You can find it under Retired.`,
  )
  await expect(notice(page)).toBeFocused()

  await openTab(page, "Organisations")
  const retireOrganisation = await ask(page, "Retire", organisation)
  await expect(retireOrganisation.getByRole("status")).toHaveText(
    "Shared drafts: 1 item on 1 roadmap",
  )
  await retireOrganisation
    .getByRole("button", { name: "Retire organisation" })
    .click()
  await expect(notice(page)).toHaveText(
    `${organisation} retired. You can find it under Retired.`,
  )

  // Read again from the API, the roadmap and its item show each as they did.
  await page.goto(roadmapUrl)
  await reloadRoadmap(page, title)
  await expect(fieldOf(await openProductDetails(page), "Category")).toHaveText(
    category,
  )
  await expect(fieldOf(itemOf(page, item), "Organisations")).toHaveText(
    shortName,
  )

  // Their own forms keep each, marked.
  const edit = await openEditRoadmapDialog(page)
  await expect(
    edit.getByRole("combobox", { name: "Category" }).getByRole("option", {
      name: `${category} (Retired)`,
      selected: true,
    }),
  ).toBeAttached()
  await edit.getByRole("button", { name: "Cancel" }).click()
  const editItem = await openEditItemDialog(page, item)
  await editItem.getByRole("button", { name: "Change organisations" }).click()
  await expect(
    editItem.getByRole("checkbox", { name: `${shortName} Retired` }),
  ).toBeChecked()
  await editItem.getByRole("button", { name: "Cancel" }).click()

  // Nothing new is offered either.
  await expectOffered(page, roadmapUrl, { category, shortName }, false)

  // Its name is still the category's, so an Admin adding it is pointed to Reinstate.
  await openTab(page, "Categories")
  await main(page).getByRole("button", { name: "Add a category" }).click()
  await addCategory.getByLabel("English").fill(category)
  await addCategory.getByRole("button", { name: "Add category" }).click()
  await expect(addCategory.getByLabel("English")).toHaveAccessibleDescription(
    "Error: A retired category already uses this name. You can reinstate it under Retired, or choose another name.",
  )
  await addCategory.getByRole("button", { name: "Cancel" }).click()
  await expect(addCategory).toBeHidden()

  for (const [tab, entry, one] of [
    ["Categories", category, "category"],
    ["Organisations", organisation, "organisation"],
  ] as const) {
    await openTab(page, tab)
    await main(page)
      .getByRole("button", { name: /^Retired \(/ })
      .click()
    await expect(
      main(page).getByRole("row").filter({ hasText: entry }),
    ).toContainText(/Retired \d+ \w+ \d{4}/)
    const reinstate = await ask(page, "Reinstate", entry)
    await reinstate.getByRole("button", { name: `Reinstate ${one}` }).click()
    await expect(notice(page)).toHaveText(
      `${entry} reinstated. It can be chosen again.`,
    )
  }

  await expectOffered(page, roadmapUrl, { category, shortName }, true)
})

/** What the last write to a list did, at the foot of its page. */
function notice(page: Page): Locator {
  return main(page).getByRole("status")
}

/** Opens one of Cwm Aur's shared lists. */
async function openTab(page: Page, name: "Categories" | "Organisations") {
  await page.goto("./#/cwm-aur/families")
  await main(page)
    .getByRole("tab", { name: new RegExp(`^${name}`) })
    .click()
}

/** Asks to retire or reinstate a list's entry, by its button. */
async function ask(
  page: Page,
  action: "Retire" | "Reinstate",
  entry: string,
): Promise<Locator> {
  await main(page)
    .getByRole("button", { name: `${action} ${entry}`, exact: true })
    .click()
  const dialog = page.getByRole("alertdialog", { name: `${action} ${entry}?` })
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused()
  return dialog
}

/** Whether a new item is offered the organisation, and a new roadmap the category. */
async function expectOffered(
  page: Page,
  roadmapUrl: string,
  { category, shortName }: { category: string; shortName: string },
  offered: boolean,
) {
  await page.goto(roadmapUrl)
  const item = await openAddItemDialog(page)
  await item.getByRole("button", { name: "Add organisations" }).click()
  await expect(
    item.getByRole("checkbox", { name: "Hywel Dda (HDUHB)" }),
  ).toBeVisible()
  await expect(item.getByRole("checkbox", { name: shortName })).toHaveCount(
    offered ? 1 : 0,
  )
  await item.getByRole("button", { name: "Cancel" }).click()

  await page.goto("./#/cwm-aur/")
  await main(page)
    .getByRole("button", { name: "Add a roadmap" })
    .first()
    .click()
  const roadmap = page.getByRole("dialog", { name: "Add a roadmap" })
  const categories = roadmap.getByRole("combobox", { name: "Category" })
  await expect(categories).toBeEnabled()
  await expect(categories.getByRole("option", { name: category })).toHaveCount(
    offered ? 1 : 0,
  )
  await roadmap.getByRole("button", { name: "Cancel" }).click()
}
