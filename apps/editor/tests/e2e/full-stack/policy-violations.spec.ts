import {
  AGAINST_THE_IMAGE,
  PROVIDER_ORIGIN,
  expect,
  test,
} from "./fixtures/test"

// The suite's policy guard (CHO-070 S2): a violation the image's policy reports, then a
// navigation to the provider's origin, and the test still fails at teardown. Expected
// to fail, so it passes only if the guard catches the violation; its steps are each
// another spec's too, so none failing alone hides a guard that misses it.

test("a violation before a navigation to another origin still fails the test (S2)", async ({
  page,
}) => {
  test.skip(!AGAINST_THE_IMAGE, "Only the image serves the policy")
  test.fail()

  await page.goto("./")
  const signIn = page
    .getByRole("main")
    .getByRole("button", { name: "Sign in with the test provider" })
  await expect(signIn).toBeVisible()
  // A Trusted Types sink, which the report-only policy reports. Caught, so the step cannot
  // fail itself once CHO-069 enforces the policy and the sink throws.
  await page.evaluate(() => {
    try {
      document.createElement("div").innerHTML = "<b>x</b>"
    } catch {
      // Refused, and reported all the same.
    }
  })
  await signIn.click()
  await expect(page).toHaveURL((url) => url.origin === PROVIDER_ORIGIN)
})
