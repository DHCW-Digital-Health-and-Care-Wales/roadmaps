import type { Locator, Page } from "@playwright/test"

import { expect } from "./test"

/**
 * Creates an invitation link for `email`, as `role` or else the role the form offers
 * first, from the Members page a signed-in Admin is on, and returns the sharing panel
 * once its Copy link has focus.
 */
export async function createInvitationLink(
  page: Page,
  email: string,
  role?: "Viewer",
): Promise<Locator> {
  await page.getByRole("button", { name: "Invite a member" }).click()
  const panel = page.getByRole("dialog")
  await panel.getByRole("textbox").fill(email)
  if (role)
    await panel.getByRole("radio", { name: new RegExp(`^${role}`) }).check()
  await panel.getByRole("button", { name: "Create invitation link" }).click()
  await expect(panel.getByRole("button", { name: "Copy link" })).toBeFocused()
  return panel
}
