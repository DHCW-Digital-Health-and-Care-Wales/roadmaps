import type { Page } from "@playwright/test"

import { useLanguage } from "../fixtures/look"
import { CARYS, INVITATION_TOKEN } from "./fixtures/fake-api"
import { accountTrigger, expect, test } from "./fixtures/test"

// An invitation link through the built bundle (STY-112 S1, S2, D5, D13, D15): what jsdom
// cannot see is the token leaving the address before the router reads it on first load,
// the round trip through the provider, and the Welsh button's wrapping at 375px. Each
// screen's copy and states are held by the page tests.

const LINK = `./#/invitations/accept?token=${INVITATION_TOKEN}`

/** Everything the page holds where a token could linger: none may hold it (D15). */
async function placesTheTokenCouldBe(page: Page): Promise<string> {
  const held = await page.evaluate(() => ({
    url: window.location.href,
    historyState: JSON.stringify(window.history.state),
    sessionStorage: JSON.stringify(Object.entries(window.sessionStorage)),
    localStorage: JSON.stringify(Object.entries(window.localStorage)),
  }))
  return JSON.stringify({ ...held, pageUrl: page.url() })
}

test("an invitation link's token leaves the address at once, and accepting lands in its organisation (S1, S2, D15)", async ({
  page,
  api,
}) => {
  api.invite()
  const console: string[] = []
  page.on("console", (message) => console.push(message.text()))

  await page.goto(LINK)

  await expect(
    page.getByRole("heading", { level: 1, name: "You've been invited" }),
  ).toBeVisible()
  await expect(page).toHaveURL(/#\/invitations\/accept$/)
  expect(await placesTheTokenCouldBe(page)).not.toContain(INVITATION_TOKEN)

  await page
    .getByRole("main")
    .getByRole("button", { name: "Accept and sign in with the test provider" })
    .click()

  await expect(page).toHaveURL(/#\/dhcw\/?$/)
  expect(api.redeemedTokens).toEqual([INVITATION_TOKEN])
  expect(api.returnPaths).toEqual(["/dhcw/"])
  await expect(accountTrigger(page)).toHaveAccessibleName(
    `Account, ${CARYS.displayName}`,
  )
  expect(await placesTheTokenCouldBe(page)).not.toContain(INVITATION_TOKEN)
  expect(console.join("\n")).not.toContain(INVITATION_TOKEN)
})

test("a refreshed invitation page asks for the link again, its token gone (D11)", async ({
  page,
  api,
}) => {
  api.invite()
  await page.goto(LINK)
  await expect(
    page.getByRole("heading", { level: 1, name: "You've been invited" }),
  ).toBeVisible()

  await page.reload()

  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Open your invitation link again",
    }),
  ).toBeVisible()
})

test("the Welsh button wraps within a 375px screen, unclipped (D13)", async ({
  page,
  api,
}) => {
  api.invite()
  await useLanguage(page, "cy")
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(LINK)

  const accept = page.getByRole("main").getByRole("button", {
    name: "Derbyn a mewngofnodi gyda'r darparwr prawf",
  })
  await expect(accept).toBeVisible()
  const fits = await accept.evaluate((button) => {
    const box = button.getBoundingClientRect()
    return {
      unclipped: button.scrollWidth <= button.clientWidth,
      inside: box.left >= 0 && box.right <= window.innerWidth,
      wrapped: box.height > 40,
    }
  })
  expect(fits).toEqual({ unclipped: true, inside: true, wrapped: true })
})
