import type { Page } from "@playwright/test"

import { openEditItemDialog } from "../../fixtures/form-dialogs"
import { expect } from "./test"

/**
 * Leaves one unsynced private edit on NHS Wales App in `page`'s tab by failing scratch
 * `PUT`s while letting `GET`s fall back to `FakeApi`, then waiting for the sync-failure
 * alert so the unsynced state is settled before the caller navigates or switches locale.
 */
export async function leaveUnsyncedEdit(page: Page): Promise<void> {
  await page.route("**/roadmaps/*/scratch", async (route) => {
    if (route.request().method() === "PUT") {
      await route.abort("failed")
      return
    }
    await route.fallback()
  })

  await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
  const editDialog = await openEditItemDialog(page, "Book GP appointments")
  await editDialog.getByRole("textbox", { name: "Title" }).fill("GP booking")
  await editDialog.getByRole("button", { name: "Done" }).click()
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Couldn't sync your private edits",
  )
}
