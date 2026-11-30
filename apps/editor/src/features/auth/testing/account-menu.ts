import {
  screen,
  within,
  type BoundFunctions,
  type queries,
} from "@testing-library/react"
import type { UserEvent } from "@testing-library/user-event"

/**
 * Opens the header's account menu and returns it (test code only); `trigger` is its
 * button's name, "Account" unless the page is in Welsh, or, in API mode while signed in,
 * "Account, " and the person's name.
 */
export async function openAccountMenu(
  user: UserEvent,
  trigger: string | RegExp = "Account",
): Promise<BoundFunctions<typeof queries>> {
  await user.click(screen.getByRole("button", { name: trigger }))
  return within(await screen.findByRole("menu"))
}

/**
 * Chooses `name` in the header's account menu (test code only): the theme, where the
 * forms open, and the session's action, Disconnect while connected.
 */
async function chooseFromAccountMenu(
  user: UserEvent,
  name: string,
  trigger: string | RegExp = "Account",
): Promise<void> {
  const menu = await openAccountMenu(user, trigger)
  await user.click(menu.getByRole("menuitem", { name }))
}

/** Chooses Disconnect in the header's account menu (test code only). */
export function disconnectFromHeader(user: UserEvent): Promise<void> {
  return chooseFromAccountMenu(user, "Disconnect")
}

/** API mode: chooses Sign out in the signed-in person's account menu (test code only). */
export function signOutFromHeader(user: UserEvent): Promise<void> {
  return chooseFromAccountMenu(user, "Sign out", /^Account, /)
}
