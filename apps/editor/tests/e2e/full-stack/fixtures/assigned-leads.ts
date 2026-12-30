import type { Locator, Page } from "@playwright/test"

import { openMenu } from "../../fixtures/menus"
import { main } from "./roadmap-journey"
import { expect } from "./test"

// The roadmap page's `Assigned leads` panel (STY-168), driven as a person would.

/** Opens the panel from Manage's "Assigned leads", once focus is inside it. */
export async function openAssignedLeads(page: Page): Promise<Locator> {
  await expect(main(page).getByText(/Assigned leads:/)).toBeVisible()
  const menu = await openMenu(
    main(page).getByRole("button", { name: "Manage", exact: true }),
  )
  await menu.getByRole("menuitem", { name: /^Assigned leads/ }).click()
  const panel = page.getByRole("dialog", { name: "Assigned leads" })
  await expect(panel).toBeVisible()
  await expect(panel.locator(":focus")).toHaveCount(1)
  return panel
}

/** Closes the panel with Done, once it is gone. */
export async function closeAssignedLeads(panel: Locator): Promise<void> {
  await panel.getByRole("button", { name: "Done" }).click()
  await expect(panel).toBeHidden()
}

/** Chooses `name` in the panel's picker, labelled `label`, and submits it with `action`. */
export async function assignLead(
  panel: Locator,
  label: "Assign a product lead" | "Add a co-lead",
  name: string,
  action: "Assign" | "Add co-lead",
): Promise<void> {
  await panel
    .getByRole("combobox", { name: label })
    .selectOption({ label: name })
  await panel.getByRole("button", { name: action, exact: true }).click()
  await expect(panel.getByRole("status")).toHaveText(
    `${name} is now an assigned lead.`,
  )
  // Focus stays in the panel, even once the choice resets or the form gives way.
  await expect(panel.locator(":focus")).toHaveCount(1)
}

/** Unassigns another lead, `name`, from the panel, confirming the question it asks. */
export async function unassignLead(
  page: Page,
  panel: Locator,
  name: string,
): Promise<void> {
  await panel.getByRole("button", { name: `Unassign ${name}` }).click()
  await confirmUnassign(page, `Unassign ${name}`)
}

/** Confirms the question the panel asks before an unassignment, by its `action`. */
export async function confirmUnassign(
  page: Page,
  action: string,
): Promise<void> {
  const question = page.getByRole("alertdialog")
  await question.getByRole("button", { name: action, exact: true }).click()
  await expect(question).toBeHidden()
}
