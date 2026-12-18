import type { BrowserContext, Page } from "@playwright/test"

import { GARETH } from "./fixtures/fake-api"
import { accountTrigger, expect, test } from "./fixtures/test"

// Signing in again in a new tab, and the tab-focus person check (STY-109 S4, D9, D11):
// what jsdom cannot see is a real second tab of the built app, opened by the link and
// sharing the session, and the original tab carrying on, or not, as it comes back.

/** A tab coming back asks who is signed in at most this often (STY-109 D9). */
const COMEBACK_COOLDOWN_MS = 3_000

/**
 * Brings `page` back into view, as a person switching back to it does. Headless Chromium
 * fires no focus or visibility event as tabs change, so the window's `focus` is
 * dispatched, after the check's cooldown.
 */
async function comeBackTo(page: Page) {
  await page.clock.fastForward(COMEBACK_COOLDOWN_MS)
  await page.bringToFront()
  await page.evaluate(() => {
    window.dispatchEvent(new FocusEvent("focus"))
  })
}

/** The signed-in tab, whose session then ends on the API, which it finds as it comes back. */
async function expiredTab(page: Page) {
  await page.clock.install()
  await page.goto("./#/dhcw/")
  await expect(accountTrigger(page)).toBeVisible()
  await expect(page.getByRole("status").first()).toHaveText("Signed in")
  return async (api: { signedIn: unknown }) => {
    api.signedIn = null
    await comeBackTo(page)
    await expect(page.getByRole("status").first()).toHaveText("Session expired")
  }
}

/** Signs in again from the account menu: in a new tab, which says so once done. */
async function signInAgainInNewTab(page: Page, context: BrowserContext) {
  await accountTrigger(page).click()
  const opened = context.waitForEvent("page")
  await page.getByRole("menuitem", { name: /^Sign in again/ }).click()
  const tab = await opened
  await expect(tab).toHaveURL(/#\/sign-in\?returnTo=%2Fauth%2Fsigned-in$/)
  await tab
    .getByRole("main")
    .getByRole("button", { name: "Sign in with the test provider" })
    .click()
  await expect(
    tab.getByRole("heading", { level: 1, name: "You're signed in" }),
  ).toBeVisible()
  return tab
}

test("the same person signing in again in a new tab carries this tab on (S4, D9, D11)", async ({
  page,
  context,
  api,
}) => {
  api.signIn()
  const endSession = await expiredTab(page)
  await endSession(api)

  await signInAgainInNewTab(page, context)
  await comeBackTo(page)

  await expect(page.getByRole("status").first()).toHaveText("Signed in")
  await expect(page).toHaveURL(/#\/dhcw\/?$/)
})

test("another person signing in in a new tab signs this tab out (S4, ADR-018 Option 15)", async ({
  page,
  context,
  api,
}) => {
  api.signIn()
  const endSession = await expiredTab(page)
  await endSession(api)
  api.nextPerson = GARETH

  await signInAgainInNewTab(page, context)
  await comeBackTo(page)

  await expect(page).toHaveURL(/#\/sign-in\?returnTo=%2Fdhcw%2F$/)
  // Once the sign-in page has replaced the expired workspace.
  await expect(
    page.getByRole("heading", { level: 1, name: "Sign in to Roadmap Editor" }),
  ).toBeVisible()
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Someone else signed in to the editor in this browser, so this tab signed you out. Any private edits you'd already synced are safe on your account.",
  )
})
