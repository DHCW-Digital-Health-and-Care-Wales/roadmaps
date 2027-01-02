import { chooseFromAccountMenu } from "../fixtures/account-menu"
import {
  LOWRI,
  expect,
  signInAs,
  submitInvitedAccount,
  test,
} from "./fixtures/test"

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

  await chooseFromAccountMenu(page, "Sign out")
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
  await submitInvitedAccount(page, "new@team.example")
  await expect(
    page.getByRole("heading", { name: "You haven't been invited" }),
  ).toBeVisible()
})

test("a shared search opens after signing in, and only its page's path leaves the browser (STY-321 S1, S2)", async ({
  page,
}) => {
  const sent: Promise<string>[] = []
  page.on("request", (request) => {
    sent.push(
      request
        .allHeaders()
        .then(
          (headers) =>
            `${request.method()} ${request.url()} ${JSON.stringify(headers)} ${request.postData() ?? ""}`,
        ),
    )
  })
  await page.goto(
    `./#/dhcw/search?q=${encodeURIComponent("reminders tag:outpatients")}&in=now&-missing=description`,
  )
  await expect(page).toHaveURL(/#\/sign-in\?returnTo=%2Fdhcw%2Fsearch$/)
  await signInAs(page, LOWRI)

  const main = page.getByRole("main")
  await expect(
    main.getByRole("heading", { name: "Outpatient clinic reminders" }),
  ).toBeVisible()
  await expect(main.getByRole("searchbox")).toHaveValue("reminders")
  await expect(
    main.getByRole("list", { name: "Chosen filters" }).getByRole("button"),
  ).toHaveText([
    "Remove Horizon or section: Now",
    "Remove Tag: Outpatients",
    "Remove Missing: except Description",
  ])

  const requests = await Promise.all(sent)
  const starts = requests.filter((each) => each.includes("/auth/sign-in"))
  expect(starts).toHaveLength(1)
  expect(starts[0]).toContain('"returnPath":"/dhcw/search"')
  // The sign-in's every hop: the API's answer, the provider's page and its callback.
  for (const hop of ["/authorize", "/auth/callback/"]) {
    expect(requests.filter((each) => each.includes(hop))).not.toEqual([])
  }
  expect(
    requests.filter((each) =>
      /reminders|outpatients|description|(tag|in|missing)(:|%3A|=)/i.test(each),
    ),
  ).toEqual([])
})
