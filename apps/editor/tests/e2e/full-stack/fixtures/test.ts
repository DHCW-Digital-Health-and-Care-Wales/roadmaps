import { test as base, expect, type Page } from "@playwright/test"

import {
  OIDC_PORT,
  resolveServicePort,
} from "../../../../../../scripts/worktree/dev-ports.ts"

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
 * local mock provider are its whole world. A request to any other origin is blocked and
 * fails the test, as does an uncaught page error.
 */
export const test = base.extend({
  context: async ({ context, baseURL }, use) => {
    if (!baseURL) throw new Error("baseURL is not configured")
    const allowed = new Set([new URL(baseURL).origin, PROVIDER_ORIGIN])
    const external = (url: URL) => !allowed.has(url.origin)
    const blocked: string[] = []

    await context.route(external, (route) => {
      blocked.push(route.request().url())
      return route.abort("blockedbyclient")
    })
    await context.routeWebSocket(external, (socket) => {
      blocked.push(socket.url())
      return socket.close()
    })

    await use(context)

    expect
      .soft(blocked, "requests outside the app and its provider")
      .toEqual([])
  },
  page: async ({ page }, use) => {
    const pageErrors: string[] = []
    page.on("pageerror", (error) => pageErrors.push(error.message))

    await use(page)

    expect.soft(pageErrors, "uncaught errors in the page").toEqual([])
  },
})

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
