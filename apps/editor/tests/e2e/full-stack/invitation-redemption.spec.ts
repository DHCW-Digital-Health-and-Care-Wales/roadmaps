import { randomUUID } from "node:crypto"

import { zIssuedInvitationResponse, zMeResponse } from "@roadmaps/api-types"
import type { Page } from "@playwright/test"

import {
  IWAN,
  PROVIDER_ORIGIN,
  accountTrigger,
  expect,
  signInAs,
  test,
} from "./fixtures/test"

// Redeeming an invitation against the real API and provider (STY-112 S1, S2, D16): what
// neither the faked suite nor the API's own tests see is a link an Admin issued taken out
// of the address, previewed and accepted through the provider's invited-account form,
// and the new member landing in the organisation that invited them.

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

/**
 * Issues an invitation to Cwm Aur for `email`, from the page's signed-in Admin, with the
 * Admin's own role, as the API answers it, and returns its token. Each run's address is
 * new, so a retry never meets an invitation already pending or used.
 */
async function invite(page: Page, email: string): Promise<string> {
  const me = zMeResponse.parse(
    await page.evaluate(
      async () => (await fetch("/api/v1/me")).json() as Promise<unknown>,
    ),
  )
  const role = me.memberships.find(
    ({ tenantSlug }) => tenantSlug === "cwm-aur",
  )?.role
  if (!role) throw new Error("The Admin is no member of Cwm Aur")
  const answer = await page.evaluate(
    async ({ body, personId, key }) => {
      const response = await fetch("/api/v1/tenants/cwm-aur/invitations", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "Idempotency-Key": key,
          "X-Roadmaps-Person-Id": personId,
        },
        body: JSON.stringify(body),
      })
      return {
        status: response.status,
        json: (await response.json()) as unknown,
      }
    },
    {
      body: { email, provider: "local_mock", roleId: role.id },
      personId: me.personId,
      key: randomUUID(),
    },
  )
  expect(answer.status, "the invitation issued").toBe(201)
  const { token } = zIssuedInvitationResponse.parse(answer.json)
  if (token === null) throw new Error("The API answered no token")
  return token
}

test("an invited colleague redeems their link and lands in the organisation that invited them (S1, S2, D15, D16)", async ({
  page,
  otherPage,
}) => {
  const run = randomUUID().slice(0, 8)
  const email = `invitee-${run}@cwm-aur.example`
  const displayName = `Invitee ${run}`
  await page.goto("./#/cwm-aur/")
  await signInAs(page, IWAN)
  const token = await invite(page, email)
  const console: string[] = []
  otherPage.on("console", (message) => console.push(message.text()))

  await otherPage.goto(`./#/invitations/accept?token=${token}`)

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
})
