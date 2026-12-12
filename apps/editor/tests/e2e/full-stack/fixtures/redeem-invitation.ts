import type { Page } from "@playwright/test"

import { IWAN, PROVIDER_ORIGIN, accountTrigger, expect } from "./test"

/** Everything a page holds where a token could linger: none may hold it (D15). */
async function placesTheTokenCouldBe(page: Page): Promise<string> {
  const held = await page.evaluate(() => ({
    url: window.location.href,
    historyState: JSON.stringify(window.history.state),
    sessionStorage: JSON.stringify(Object.entries(window.sessionStorage)),
    localStorage: JSON.stringify(Object.entries(window.localStorage)),
  }))
  return JSON.stringify({ ...held, pageUrl: page.url() })
}

export async function redeemInvitation(
  otherPage: Page,
  link: string,
  email: string,
  displayName: string,
) {
  const token = new URLSearchParams(link.split("?")[1]).get("token")
  if (!token) throw new Error("Missing invitation token")
  const console: string[] = []
  otherPage.on("console", (message) => console.push(message.text()))

  await otherPage.goto(link)

  const main = otherPage.getByRole("main")
  await expect(
    main.getByRole("heading", { level: 1, name: "You've been invited" }),
  ).toBeVisible()
  await expect(main.getByText("Cwm Aur Health Board")).toBeVisible()
  await expect(main.getByText(IWAN.displayName)).toBeVisible()
  expect(await placesTheTokenCouldBe(otherPage)).not.toContain(token)

  await main
    .getByRole("button", { name: "Accept and sign in with the test provider" })
    .click()
  await expect(otherPage).toHaveURL((url) => url.origin === PROVIDER_ORIGIN)
  const form = otherPage.getByRole("region", { name: "Invited test account" })
  await form.getByLabel("Email address").fill(email)
  await form.getByLabel("Display name (optional)").fill(displayName)
  await form.getByRole("button", { name: "Sign in" }).click()

  await expect(otherPage).toHaveURL(/#\/cwm-aur\/?$/)
  await expect(accountTrigger(otherPage)).toHaveAccessibleName(
    `Account, ${displayName}`,
  )
  await accountTrigger(otherPage).click()
  await expect(
    otherPage.getByRole("menu").getByText("Cwm Aur Health Board"),
  ).toBeVisible()
  expect(await placesTheTokenCouldBe(otherPage)).not.toContain(token)
  expect(console.join("\n")).not.toContain(token)
}
