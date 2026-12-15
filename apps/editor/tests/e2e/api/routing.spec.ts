import { openEditItemDialog } from "../fixtures/form-dialogs"
import { CARYS, INVITATION_TOKEN } from "./fixtures/fake-api"
import { expect, test } from "./fixtures/test"

// Real SvelteKit hash-router behaviour in the built API bundle: route specificity,
// open-redirect guards, sign-in query rules, cross-frame focus movement, first-load and
// in-app invitation token stripping, and leaving a removed tenant.

/** A tab coming back asks who is signed in at most this often (STY-109 D9). */
const COMEBACK_COOLDOWN_MS = 3_000

test("static routes beat /[tenantSlug], and Sheets flat routes or unknown tenants render 404", async ({
  page,
  api,
}) => {
  api.signIn()

  await page.goto("./#/account")
  await expect(
    page.getByRole("heading", { level: 1, name: "Account" }),
  ).toBeVisible()

  await page.goto("./#/auth/signed-in")
  await expect(
    page.getByRole("heading", { level: 1, name: "You're signed in" }),
  ).toBeVisible()

  await page.goto("./#/dhcw/")
  await expect(
    page.getByRole("heading", { level: 1, name: "Roadmaps" }),
  ).toBeVisible()

  await page.goto("./#/dhcw/families")
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Families, categories and organisations",
    }),
  ).toBeVisible()

  for (const path of [
    "./#/families",
    "./#/roadmaps/nhs-wales-app",
    "./#/other/",
    "./#/other/families",
  ]) {
    await page.goto(path)
    await expect(
      page.getByRole("heading", { level: 1, name: "Page not found" }),
    ).toBeVisible()
  }
})

test("callback rejects open-redirect returnTo values and lands in the person's organisation", async ({
  page,
  api,
}) => {
  api.signIn()

  for (const unsafe of [
    "https://evil.example/",
    "//evil.example/",
    "/\\evil.example/",
    "javascript:alert(1)",
  ]) {
    await page.goto(`./#/auth/callback?returnTo=${encodeURIComponent(unsafe)}`)
    await expect(page).toHaveURL(/#\/dhcw\/?$/)
    await expect(
      page.getByRole("heading", { level: 1, name: "Roadmaps" }),
    ).toBeVisible()
  }
})

test("signed-out sign-in?error=1 shows the failed sign-in alert", async ({
  page,
}) => {
  await page.goto("./#/sign-in?error=1")
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Couldn't sign you in",
  )
})

test("signed-in sign-in rules keep re-sign-in tabs and refusals in place", async ({
  page,
  api,
}) => {
  api.signIn()
  await page.goto("./#/sign-in?returnTo=%2Fauth%2Fsigned-in")
  await expect(
    page.getByRole("heading", { level: 1, name: "Sign in to Roadmap Editor" }),
  ).toBeVisible()
  await expect(page).toHaveURL(
    /#\/sign-in\?returnTo=(?:%2F|\/)auth(?:%2F|\/)signed-in$/,
  )

  await page.goto("./#/sign-in?error=not_invited")
  await expect(
    page.getByRole("heading", { level: 1, name: "You haven't been invited" }),
  ).toBeVisible()
  await expect(
    page.getByRole("link", { name: "Back to roadmaps" }),
  ).toHaveAttribute("href", "#/")
})

test("moving from the gate frame to the workspace moves focus to main", async ({
  page,
  api,
}) => {
  api.signIn()
  await page.goto("./#/auth/signed-in")
  await expect(
    page.getByRole("heading", { level: 1, name: "You're signed in" }),
  ).toBeVisible()

  await page.getByRole("link", { name: "Go to your roadmaps" }).click()
  await expect(page).toHaveURL(/#\/dhcw\/?$/)
  await expect(
    page.getByRole("heading", { level: 1, name: "Roadmaps" }),
  ).toBeVisible()
  await expect(page.getByRole("main")).toBeFocused()
})

test("first-load and in-app hash changes to /invitations/accept strip the token and clear it on leaving", async ({
  page,
  api,
}) => {
  api.signIn()
  api.invite()

  // Cold first load with a misspelt path: `initBrowserRuntime` strips and canonicalises before SvelteKit starts.
  await page.goto(`./#/Invitations/%61ccept?token=${INVITATION_TOKEN}`)
  await expect(
    page.getByRole("heading", { level: 1, name: "You've been invited" }),
  ).toBeVisible()
  await expect(page).toHaveURL(/#\/invitations\/accept$/)
  expect(page.url()).not.toContain(INVITATION_TOKEN)

  for (const hash of [
    `#/invitations/accept?token=${INVITATION_TOKEN}`,
    `#/Invitations/Accept?token=${INVITATION_TOKEN}`,
    `#/invitations/accept/?token=${INVITATION_TOKEN}`,
    `#/invitations/accept//?token=${INVITATION_TOKEN}`,
    `#//invitations/accept?token=${INVITATION_TOKEN}`,
    `#/Invitations/%61ccept?token=${INVITATION_TOKEN}`,
  ]) {
    await page.goto("./#/dhcw/")
    await expect(
      page.getByRole("heading", { level: 1, name: "Roadmaps" }),
    ).toBeVisible()

    await page.evaluate((nextHash) => {
      window.location.hash = nextHash
    }, hash)

    await expect(
      page.getByRole("heading", { level: 1, name: "You've been invited" }),
    ).toBeVisible()
    await expect(page).toHaveURL(/#\/invitations\/accept$/)
    expect(page.url()).not.toContain(INVITATION_TOKEN)
  }

  await page.goto("./#/account")
  await expect(
    page.getByRole("heading", { level: 1, name: "Account" }),
  ).toBeVisible()

  await page.goto("./#/invitations/accept")
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Open your invitation link again",
    }),
  ).toBeVisible()
})

test("external hash edits support Back/Forward, unmatched 404s, and clearing held invitation tokens on Back", async ({
  page,
  api,
}) => {
  api.signIn()
  api.invite()

  await page.goto("./#/dhcw/")
  const main = page.getByRole("main")
  await expect(
    main.getByRole("heading", { level: 1, name: "Roadmaps" }),
  ).toBeVisible()

  // Matched external hash edit -> Back -> Forward.
  await page.evaluate(() => {
    window.location.hash = "#/dhcw/families"
  })
  await expect(page).toHaveURL(/#\/dhcw\/families$/)
  await expect(
    main.getByRole("heading", {
      level: 1,
      name: "Families, categories and organisations",
    }),
  ).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL(/#\/dhcw\/?$/)
  await expect(
    main.getByRole("heading", { level: 1, name: "Roadmaps" }),
  ).toBeVisible()

  await page.goForward()
  await expect(page).toHaveURL(/#\/dhcw\/families$/)
  await expect(
    main.getByRole("heading", {
      level: 1,
      name: "Families, categories and organisations",
    }),
  ).toBeVisible()

  // Unmatched external hash edit renders 404 and Back returns cleanly.
  await page.evaluate(() => {
    window.location.hash = "#/does-not-exist/extra"
  })
  await expect(page).toHaveURL(/#\/does-not-exist\/extra$/)
  await expect(
    main.getByRole("heading", { level: 1, name: "Page not found" }),
  ).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL(/#\/dhcw\/families$/)
  await expect(
    main.getByRole("heading", {
      level: 1,
      name: "Families, categories and organisations",
    }),
  ).toBeVisible()

  // External invitation hash edit -> Back leaves invitation page & clears held token.
  await page.evaluate((token) => {
    window.location.hash = `#/invitations/accept?token=${token}`
  }, INVITATION_TOKEN)
  await expect(
    main.getByRole("heading", { level: 1, name: "You've been invited" }),
  ).toBeVisible()
  await expect(page).toHaveURL(/#\/invitations\/accept$/)
  expect(page.url()).not.toContain(INVITATION_TOKEN)

  await page.goBack()
  await expect(page).toHaveURL(/#\/dhcw\/families$/)
  await expect(
    main.getByRole("heading", {
      level: 1,
      name: "Families, categories and organisations",
    }),
  ).toBeVisible()

  await page.goForward()
  await expect(page).toHaveURL(/#\/invitations\/accept$/)
  await expect(
    main.getByRole("heading", {
      level: 1,
      name: "Open your invitation link again",
    }),
  ).toBeVisible()
})

test("losing membership in the open organisation leaves it, discards pending edits and alerts", async ({
  page,
  api,
}) => {
  await page.clock.install()
  api.signIn()
  await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
  const main = page.getByRole("main")
  const form = await openEditItemDialog(page, "Book GP appointments")
  await form
    .getByRole("textbox", { name: "Title" })
    .fill("Book GP appointments, edited")
  await form.getByRole("button", { name: "Done" }).click()
  await expect(form).toBeHidden()
  await expect(main.getByText("1 unpublished change")).toBeVisible()

  api.signedIn = { ...CARYS, memberships: [] }
  await page.clock.fastForward(COMEBACK_COOLDOWN_MS)
  await page.evaluate(() => {
    window.dispatchEvent(new FocusEvent("focus"))
  })

  await expect(page).toHaveURL(/#\/$/)
  await expect(
    main.getByRole("heading", { level: 1, name: "No organisation access" }),
  ).toBeVisible()
  const alert = main.getByRole("alert")
  await expect(alert).toContainText(
    "You're no longer a member of that organisation",
  )
  await expect(alert).toContainText("Your changes in this tab were discarded.")
})
