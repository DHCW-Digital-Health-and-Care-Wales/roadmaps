import { expect, type Page } from "@playwright/test"

import {
  OIDC_PORT,
  resolveServicePort,
} from "../../../../../../scripts/worktree/dev-ports.ts"
import { hermeticTest } from "../../fixtures/hermetic"

export { expect }

/** The local mock provider's origin, where sign-in leaves the app for its persona page. */
export const PROVIDER_ORIGIN = `http://127.0.0.1:${String(resolveServicePort(OIDC_PORT))}`

/**
 * A person the API's seed makes and the provider's page offers
 * (`apps/api/tools/seed/personas.py`).
 */
export interface SeededPerson {
  readonly displayName: string
}

/**
 * The seeded Product Lead in DHCW, assigned to Choose Pharmacy and the NHS Wales App
 * alone (`apps/api/tools/seed/roadmaps.py`).
 */
export const LOWRI: SeededPerson = { displayName: "Lowri Williams" }

/** The seeded Admin in DHCW, who edits and publishes every roadmap there. */
export const RHIANNON: SeededPerson = { displayName: "Rhiannon Davies" }

/** The seeded Product Lead in Cwm Aur, whose roadmaps no other spec reads. */
export const CARYS: SeededPerson = { displayName: "Carys Lewis" }

/** The seeded Viewer in DHCW, whose role may not create roadmaps. */
export const HUW: SeededPerson = { displayName: "Huw Thomas" }

/** The seeded Admin in Cwm Aur, whose role may change its lists. */
export const IWAN: SeededPerson = { displayName: "Iwan Roberts" }

/**
 * Whether the suite runs against the production image (`FULL_STACK_IMAGE`), whose
 * Content Security Policy `vite preview` does not serve.
 */
export const AGAINST_THE_IMAGE = (process.env.FULL_STACK_IMAGE ?? "") !== ""

declare global {
  interface Window {
    /** The test process's binding, which records one policy violation. */
    __reportPolicyViolation?: (violation: string) => Promise<void>
  }
}

/**
 * The full-stack suite's `test`: the app, the real API on its origin and the local mock
 * provider are its whole world (`hermeticTest`). Its tests run in parallel over one
 * database, seeded once per run: a test reads the seed and what it writes itself, never
 * another test's writes.
 *
 * Any Content Security Policy violation, enforced or report-only (Trusted Types, until
 * CHO-069 enforces it), in any document of the context fails the test at teardown
 * (CHO-070 D2). A listener installed before each document's own scripts reports each
 * violation to the test process as it fires, so a navigation, to another origin
 * included, loses none. Remove a sink a violation names; never loosen this guard.
 */
export const test = hermeticTest([PROVIDER_ORIGIN]).extend({
  context: async ({ context }, use) => {
    const violations: string[] = []
    await context.exposeBinding(
      "__reportPolicyViolation",
      (_source, violation: string) => {
        violations.push(violation)
      },
    )
    await context.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (event) => {
        void window.__reportPolicyViolation?.(
          `${event.disposition} ${event.effectiveDirective} (${event.blockedURI || "inline"}) on ${event.documentURI}`,
        )
      })
    })

    await use(context)

    expect
      .soft(violations, "Content Security Policy and Trusted Types violations")
      .toEqual([])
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
