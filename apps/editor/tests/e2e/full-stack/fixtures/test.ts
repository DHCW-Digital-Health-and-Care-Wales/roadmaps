import { expect, type Page } from "@playwright/test"

import {
  OIDC_PORT,
  resolveServicePort,
} from "../../../../../../scripts/worktree/dev-ports.ts"
import { hermeticTest } from "../../fixtures/hermetic"

export { expect }

/** The local mock provider's origin, where sign-in leaves the app for its persona page. */
const PROVIDER_ORIGIN = `http://127.0.0.1:${String(resolveServicePort(OIDC_PORT))}`

/**
 * A person the API's seed makes and the provider's page offers
 * (`apps/api/tools/seed/personas.py`).
 */
export interface SeededPerson {
  readonly displayName: string
}

/** The seeded Product Lead in DHCW. */
export const LOWRI: SeededPerson = { displayName: "Lowri Williams" }

/**
 * The full-stack suite's `test`: the app, the real API behind its `/api` proxy and the
 * local mock provider are its whole world (`hermeticTest`). Its tests run in parallel
 * over one database, seeded once per run: a test reads the seed and what it writes
 * itself, never another test's writes.
 */
export const test = hermeticTest([PROVIDER_ORIGIN])

/**
 * Signs `person` in from the sign-in page the app is on, through the provider's persona
 * page and the API's callback, and returns once the app has them signed in.
 */
export async function signInAs(page: Page, person: SeededPerson) {
  await page
    .getByRole("main")
    .getByRole("button", { name: "Sign in with the test provider" })
    .click()
  await expect(page).toHaveURL((url) => url.origin === PROVIDER_ORIGIN)
  await page
    .getByRole("button", { name: new RegExp(`^${person.displayName} \\(`) })
    .click()
  await expect(accountTrigger(page)).toHaveAccessibleName(
    `Account, ${person.displayName}`,
  )
}

/** The header's account menu, by its trigger's name ("Account", then the person's). */
export function accountTrigger(page: Page) {
  return page.getByRole("banner").getByRole("button", { name: /^Account/ })
}
