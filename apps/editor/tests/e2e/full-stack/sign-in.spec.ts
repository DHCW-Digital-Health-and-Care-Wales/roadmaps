import { LOWRI, accountTrigger, expect, signInAs, test } from "./fixtures/test"

// Sign-in and sign-out against the real API and provider (CHO-061 S2): what neither
// the faked suite nor the API's own tests see is the browser carrying the API's session
// cookie through the proxy, past the same-origin guard, and the API ending it.

test("a Product Lead signs in from a deep link, and signing out ends her session on the API (S2)", async ({
  page,
  context,
}) => {
  await page.goto("./#/dhcw/families")
  await expect(page).toHaveURL(/#\/sign-in\?returnTo=%2Fdhcw%2Ffamilies$/)

  await signInAs(page, LOWRI)
  await expect(page).toHaveURL(/#\/dhcw\/families$/)
  const session = await context.cookies()
  expect(session, "the API's session cookie").not.toEqual([])

  await accountTrigger(page).click()
  await page.getByRole("menuitem", { name: "Sign out", exact: true }).click()
  await expect(page).toHaveURL(/#\/sign-in/)

  // The browser's cookie back again, in a tab that asks the API afresh: the API has
  // forgotten the session it names.
  await context.addCookies(session)
  const tab = await context.newPage()
  await tab.goto("./#/dhcw/")
  await expect(tab).toHaveURL(/#\/sign-in\?returnTo=%2Fdhcw%2F$/)
  await expect(
    tab
      .getByRole("main")
      .getByRole("button", { name: "Sign in with the test provider" }),
  ).toBeVisible()
})

test("a new test identity completes the picker but gains no access without an invitation", async ({
  page,
}) => {
  await page.goto("./#/sign-in")
  await page
    .getByRole("button", { name: "Sign in with the test provider" })
    .click()
  const form = page.getByRole("region", { name: "Invited test account" })
  await form.getByLabel("Email address").fill("new@team.example")
  await form.getByRole("button", { name: "Sign in" }).click()
  await expect(
    page.getByRole("heading", { name: "You haven't been invited" }),
  ).toBeVisible()
})
