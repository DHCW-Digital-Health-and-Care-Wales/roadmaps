import { CARYS } from "./fixtures/fake-api"
import { accountTrigger, expect, test } from "./fixtures/test"

// API mode's sign-in through the built bundle's hash routes (STY-109 S1, D7, D14): what
// jsdom cannot see is the round trip through the provider's page and the API's static
// callback. Each screen's copy and each refusal's are held by the page tests.

test("a deep link signs in through the provider and comes back to it, its query left behind (S1, D14)", async ({
  page,
  api,
}) => {
  await page.goto("./#/dhcw/families?token=secret")

  await expect(page).toHaveURL(/#\/sign-in\?returnTo=%2Fdhcw%2Ffamilies$/)
  await page
    .getByRole("main")
    .getByRole("button", { name: "Sign in with the test provider" })
    .click()

  await expect(page).toHaveURL(/#\/dhcw\/families$/)
  expect(api.returnPaths).toEqual(["/dhcw/families"])
  await expect(accountTrigger(page)).toHaveAccessibleName(
    `Account, ${CARYS.displayName}`,
  )
  await expect(
    page.getByText("Digital Health and Care Wales", { exact: true }),
  ).toBeVisible()
})

test("signing in from the start lands in the person's organisation (S1, D12)", async ({
  page,
  api,
}) => {
  await page.goto("./")
  await expect(page).toHaveURL(/#\/sign-in$/)

  await page
    .getByRole("main")
    .getByRole("button", { name: "Sign in with the test provider" })
    .click()

  await expect(page).toHaveURL(/#\/dhcw\/?$/)
  expect(api.returnPaths).toEqual(["/"])
})

test("a refusal comes back to its own page (S1, D13)", async ({
  page,
  api,
}) => {
  api.nextRefusal = "not_invited"
  await page.goto("./#/sign-in")

  await page
    .getByRole("main")
    .getByRole("button", { name: "Sign in with the test provider" })
    .click()

  await expect(page).toHaveURL(/#\/sign-in\?error=not_invited$/)
  await expect(
    page.getByRole("heading", { level: 1, name: "You haven't been invited" }),
  ).toBeVisible()
})
