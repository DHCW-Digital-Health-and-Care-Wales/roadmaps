import AxeBuilder from "@axe-core/playwright"
import type { Page } from "@playwright/test"

import { THEMES, expectTheme, useTheme, type Theme } from "../fixtures/look"
import { BETHAN, CARYS, INVITATION_TOKEN } from "./fixtures/fake-api"
import { accountTrigger, expect, test } from "./fixtures/test"

// API mode's new screens, in both themes (STY-109): axe's WCAG 2.2 A and AA rules on
// settled colours. Their structure and copy are held by the page tests.

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]

async function expectNoAxeViolations(
  page: Page,
  theme: Theme,
  { menuOpen = false }: { menuOpen?: boolean } = {},
) {
  await expectTheme(page, theme)
  let builder = new AxeBuilder({ page }).withTags(WCAG_TAGS)
  // Base UI's focus guards, tabbable while a menu is open (accessibility.spec.ts).
  if (menuOpen) builder = builder.exclude("[data-base-ui-focus-guard]")
  const { violations } = await builder.analyze()
  expect(
    violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map(({ target }) => target.join(" ")),
    })),
  ).toEqual([])
}

test.use({ reducedMotion: "reduce" })

for (const theme of THEMES) {
  test.describe(`${theme} theme`, () => {
    test.beforeEach(async ({ page }) => {
      await useTheme(page, theme)
    })

    test("sign-in, with a failed sign-in's notice", async ({ page }) => {
      await page.goto("./#/sign-in?error=sign_in_failed")
      await expect(page.getByRole("alert")).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("a refusal", async ({ page }) => {
      await page.goto("./#/sign-in?error=not_invited")
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("no organisation access", async ({ page, api }) => {
      api.signIn({ ...CARYS, memberships: [] })
      await page.goto("./")
      await expect(
        page.getByRole("heading", { name: "No organisation access" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("the workspace, its account menu open", async ({ page, api }) => {
      api.signIn()
      await page.goto("./#/dhcw/")
      await accountTrigger(page).click()
      await expect(page.getByRole("menu")).toBeVisible()
      await expectNoAxeViolations(page, theme, { menuOpen: true })
    })

    test("the families page, read-only to a Product Lead (STY-133)", async ({
      page,
      api,
    }) => {
      api.signIn()
      await page.goto("./#/dhcw/families")
      await expect(
        page.getByText("Only admins can add or change families."),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("the members page, with their management details, to an Admin (STY-178)", async ({
      page,
      api,
    }) => {
      api.signIn(BETHAN)
      await page.goto("./#/dhcw/members")
      await expect(
        page.getByRole("main").getByText("Account disabled"),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("the members page, names and roles alone, once the session has expired (STY-178)", async ({
      page,
      api,
    }) => {
      api.signIn()
      await page.goto("./#/dhcw/members")
      const main = page.getByRole("main")
      await expect(main.getByRole("table", { name: "Members" })).toBeVisible()

      api.signedIn = null
      await main.getByRole("button", { name: "Refresh" }).click()

      await expect(main.getByRole("alert")).toContainText(
        "Sign in again to load the latest members.",
      )
      await expect(main.getByRole("table", { name: "Members" })).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("a roadmap's page, its items read from the API (STY-138)", async ({
      page,
      api,
    }) => {
      api.signIn()
      await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
      await expect(
        page
          .getByRole("main")
          .getByRole("heading", { level: 3, name: "Book GP appointments" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("a roadmap's page, to a member who may only read it (STY-139)", async ({
      page,
      api,
    }) => {
      api.signIn()
      api.readOnly("nhs-wales-app")
      await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
      await expect(
        page
          .getByRole("main")
          .getByText(
            "Only admins and assigned product leads can change this roadmap.",
          ),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("an empty roadmap's page, not published, to a member who may only read it (STY-139)", async ({
      page,
      api,
    }) => {
      api.signIn()
      api.readOnly("national-data-resource")
      await page.goto("./#/dhcw/roadmaps/national-data-resource")
      await expect(
        page
          .getByRole("main")
          .getByText(
            "What the product is doing now, next and later will show here.",
          ),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("an invitation's preview, opened while signed in (STY-112)", async ({
      page,
      api,
    }) => {
      api.signIn()
      api.invite()
      await page.goto(`./#/invitations/accept?token=${INVITATION_TOKEN}`)
      await expect(page.getByRole("note")).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("an invitation's link that can't be used (STY-112)", async ({
      page,
    }) => {
      await page.goto("./#/invitations/accept?token=unknown")
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: "This invitation link can't be used",
        }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("an invitation's sign-in with another account (STY-112)", async ({
      page,
    }) => {
      await page.goto("./#/sign-in?error=invitation_email_mismatch")
      await expect(page.getByRole("list")).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("the account page", async ({ page, api }) => {
      api.signIn()
      await page.goto("./#/account")
      await expect(
        page.getByRole("heading", { level: 1, name: "Account" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("signed in in a new tab", async ({ page, api }) => {
      api.signIn()
      await page.goto("./#/auth/signed-in")
      await expect(
        page.getByRole("heading", { name: "You're signed in" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })
  })
}
