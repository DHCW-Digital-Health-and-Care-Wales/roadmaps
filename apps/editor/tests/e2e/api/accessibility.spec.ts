import { expectNoAxeViolations } from "../fixtures/axe"
import { scrollsSideways } from "../fixtures/layout"
import { THEMES, useTheme } from "../fixtures/look"
import {
  BETHAN,
  CARYS,
  INVITATION_TOKEN,
  NHS_WALES_APP_DRAFT_SNAPSHOT,
  NHS_WALES_APP_EARLIER_SNAPSHOT,
  NHS_WALES_APP_PUBLISHED_SNAPSHOT,
  NHS_WALES_APP_UNREADABLE_SNAPSHOT,
} from "./fixtures/fake-api"
import { accountTrigger, expect, test } from "./fixtures/test"

// API mode's new screens, in both themes (STY-109): axe's WCAG 2.2 A and AA rules on
// settled colours. Their structure and copy are held by the page tests.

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

    test("the roadmap list to a Product Lead, every roadmap with theirs tagged and its leads, then only theirs (STY-196, STY-170)", async ({
      page,
      api,
    }) => {
      api.signIn()
      api.readOnly("national-data-resource")
      await page.goto("./#/dhcw/")
      const main = page.getByRole("main")
      await expect(
        main.getByText("Assigned to you", { exact: true }),
      ).toBeVisible()
      await expect(
        main.getByText("Assigned leads: Carys Evans (you) and Gareth Davies"),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await main.getByRole("button", { name: "Assigned to you (1)" }).click()
      await expect(
        main.getByText("Showing 1 roadmap assigned to you"),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("the roadmap list's Assigned to you, to a Product Lead assigned none (STY-196)", async ({
      page,
      api,
    }) => {
      api.signIn()
      api.readOnly("national-data-resource")
      api.readOnly("nhs-wales-app")
      await page.goto("./#/dhcw/")
      const main = page.getByRole("main")
      await main.getByRole("button", { name: "Assigned to you (0)" }).click()
      await expect(
        main.getByText("No roadmaps assigned to you yet"),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("the roadmap list whose assigned leads couldn't be read (STY-170)", async ({
      page,
      api,
    }) => {
      api.signIn()
      // A lost request, which the API can't produce on cue.
      await page.route("**/api/v1/tenants/dhcw/roadmap-assignments", (route) =>
        route.abort(),
      )
      await page.goto("./#/dhcw/")
      await expect(
        page.getByRole("main").getByText("Couldn't load the assigned leads"),
      ).toBeVisible({ timeout: 15_000 })
      await expectNoAxeViolations(page, theme)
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

    test("the members page, with their management details, assigned roadmaps and the cue to assign a lead some, to an Admin (STY-178, STY-182, STY-169)", async ({
      page,
      api,
    }) => {
      api.signIn(BETHAN)
      api.addUnassignedLead()
      await page.goto("./#/dhcw/members")
      const main = page.getByRole("main")
      await expect(main.getByText("Account disabled")).toBeVisible()
      await expect(main.getByRole("columnheader")).toHaveText([
        "Member",
        "Role",
        "Assigned roadmaps",
        "Last sign-in",
        "Actions",
      ])
      await expect(main.getByText("Not leading any roadmaps yet")).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("the members page to a Product Lead, a member's roadmaps all shown (STY-182)", async ({
      page,
      api,
    }) => {
      api.signIn()
      api.moreRoadmaps(3)
      await page.goto("./#/dhcw/members")
      const main = page.getByRole("main")
      await expect(main.getByRole("columnheader")).toHaveText([
        "Member",
        "Role",
        "Assigned roadmaps",
      ])
      await main
        .getByRole("button", { name: "Show all 5 roadmaps for Carys Evans" })
        .click()
      await expect(
        main.getByRole("button", {
          name: "Show fewer roadmaps for Carys Evans",
        }),
      ).toBeFocused()
      await expect(
        main.getByRole("link", { name: "National Data Resource" }),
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

    test("a roadmap's page, its items read from the API, and its assigned leads (STY-138, STY-180, STY-228)", async ({
      page,
      api,
    }) => {
      api.signIn()
      await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
      const main = page.getByRole("main")
      await expect(
        main.getByRole("heading", { level: 3, name: "Book GP appointments" }),
      ).toBeVisible()
      await expect(
        main.getByText("Assigned leads: Carys Evans (you) and Gareth Davies"),
      ).toBeVisible()
      await expect(
        main.getByText(
          "Published · 2 December 2024 · No unpublished draft changes.",
        ),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("a published roadmap with unpublished draft changes (3A2, STY-228)", async ({
      page,
      api,
    }) => {
      api.signIn()
      api.draftAhead("nhs-wales-app")
      await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
      const main = page.getByRole("main")
      await expect(main.getByText("Unpublished draft changes")).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("a roadmap's Assigned leads panel, then its Unassign myself question (STY-168)", async ({
      page,
      api,
    }) => {
      api.signIn()
      await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
      const main = page.getByRole("main")
      await expect(
        main.getByText("Assigned leads: Carys Evans (you) and Gareth Davies"),
      ).toBeVisible()
      await main.getByRole("button", { name: "More", exact: true }).click()
      await page.getByRole("menuitem", { name: "Assigned leads (2)" }).click()
      const panel = page.getByRole("dialog", { name: "Assigned leads" })
      await expect(
        panel.getByText("Every product lead is already assigned."),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await panel.getByRole("button", { name: "Unassign myself" }).click()
      await expect(
        page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }),
      ).toBeFocused()
      await expectNoAxeViolations(page, theme)
    })

    test("a roadmap's page whose assigned leads couldn't be read (STY-180)", async ({
      page,
      api,
    }) => {
      api.signIn()
      // A lost request, which the API can't produce on cue.
      await page.route("**/api/v1/tenants/dhcw/roadmap-assignments", (route) =>
        route.abort(),
      )
      await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
      await expect(
        page.getByRole("main").getByText("Couldn't load the assigned leads"),
      ).toBeVisible({ timeout: 15_000 })
      await expectNoAxeViolations(page, theme)
    })

    test("a roadmap's page, to a member who may only read it, naming its lead (STY-139, STY-180)", async ({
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
            "View only — led by Gareth Davies. Ask Gareth Davies or an admin if you need edit access.",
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

    test("the account page, a Product Lead's assigned roadmaps all shown (STY-197)", async ({
      page,
      api,
    }) => {
      api.signIn()
      api.moreRoadmaps(3)
      await page.goto("./#/account")
      await page
        .getByRole("main")
        .getByRole("button", { name: "Show all 5 roadmaps assigned to you" })
        .click()
      await expect(
        page
          .getByRole("main")
          .getByRole("link", { name: "Clinical service 3" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("the account page, a Product Lead's assigned roadmaps not read (STY-197)", async ({
      page,
      api,
    }) => {
      api.signIn()
      // A lost request, which the API can't produce on cue.
      await page.route("**/api/v1/tenants/dhcw/roadmaps", (route) =>
        route.abort(),
      )
      await page.goto("./#/account")
      await expect(
        page.getByRole("main").getByText("Couldn't load the assigned roadmaps"),
      ).toBeVisible({ timeout: 15_000 })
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

    test("read-only framed-paper snapshot on arrival and scrolled (STY-229)", async ({
      page,
      api,
    }) => {
      api.signIn()
      api.draftAhead("nhs-wales-app")
      await page.goto(
        `./#/dhcw/roadmaps/nhs-wales-app/snapshots/${NHS_WALES_APP_PUBLISHED_SNAPSHOT}`,
      )
      await expect(
        page
          .getByRole("main")
          .getByRole("region", { name: "Published version" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await page.evaluate(() => {
        window.scrollTo(0, 700)
      })
      await expect(
        page.locator('[data-slot="snapshot-sticky-header"][data-stuck="true"]'),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("read-only latest-draft snapshot and earlier/unavailable/unreadable recovery states (STY-229)", async ({
      page,
      api,
    }) => {
      api.signIn()
      await page.goto(
        `./#/dhcw/roadmaps/nhs-wales-app/snapshots/${NHS_WALES_APP_PUBLISHED_SNAPSHOT}`,
      )
      await expect(
        page.getByRole("main").getByRole("region", { name: "Latest draft" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await page.goto(
        `./#/dhcw/roadmaps/nhs-wales-app/snapshots/${NHS_WALES_APP_EARLIER_SNAPSHOT}`,
      )
      await expect(
        page.getByRole("main").getByRole("region", { name: "Earlier version" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await page.goto(
        "./#/dhcw/roadmaps/nhs-wales-app/snapshots/019b0000-0000-7000-8000-000000009999",
      )
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: "Saved version not available",
        }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await page.goto(
        `./#/dhcw/roadmaps/nhs-wales-app/snapshots/${NHS_WALES_APP_UNREADABLE_SNAPSHOT}`,
      )
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: "This saved version can't be read",
        }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      // 3R2 Choose another version opens the Snapshots panel directly (STY-188 D15).
      await page
        .getByRole("main")
        .getByRole("button", { name: "Choose another version" })
        .click()
      const recoveryPanel = page.getByRole("dialog", { name: "Snapshots" })
      await expect(
        recoveryPanel.getByRole("list", { name: "Snapshots" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("the Snapshots history panel in All snapshots, Published versions with never-published notice, and unpublished empty state (STY-188)", async ({
      page,
      api,
    }) => {
      api.signIn()
      api.draftAhead("nhs-wales-app")
      api.moreSnapshots(10)
      await page.goto(
        `./#/dhcw/roadmaps/nhs-wales-app/snapshots/${NHS_WALES_APP_DRAFT_SNAPSHOT}`,
      )
      await expect(
        page.getByRole("main").getByRole("region", { name: "Latest draft" }),
      ).toBeVisible()

      await page
        .getByRole("main")
        .getByRole("button", { name: "Snapshots" })
        .click()
      const panel = page.getByRole("dialog", { name: "Snapshots" })
      await expect(
        panel.getByRole("button", { name: "Load older snapshots" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await panel.getByRole("button", { name: "Published versions" }).click()
      await expect(
        panel.getByRole("button", { name: "Show all snapshots" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await page.goto("./#/dhcw/roadmaps/national-data-resource")
      await page
        .getByRole("main")
        .getByRole("button", { name: "Snapshots" })
        .click()
      const emptyPanel = page.getByRole("dialog", { name: "Snapshots" })
      await emptyPanel
        .getByRole("button", { name: "Published versions" })
        .click()
      await expect(
        emptyPanel.getByText(
          "No version of this roadmap has been published yet.",
        ),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("exact-version PublishVersionDialog (rollback + private edits, zero-item + S8 check failure) and API-mode UnpublishRoadmapDialog (STY-218)", async ({
      page,
      api,
    }) => {
      api.signIn()
      api.draftAhead("nhs-wales-app")
      api.withPrivateScratch("nhs-wales-app")
      api.failScratchRead("national-data-resource")

      // 1. 3A2 draft header with Publish latest, plus More -> Unpublish roadmap (2B5).
      await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
      const main = page.getByRole("main")
      await expect(
        main.getByRole("link", { name: "Publish latest" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await main.getByRole("button", { name: "More", exact: true }).click()
      await page.getByRole("menuitem", { name: "Unpublish roadmap" }).click()
      const unpublishDialog = page.getByRole("dialog", {
        name: "Unpublish NHS Wales App?",
      })
      await expect(unpublishDialog).toBeVisible()
      await expect(
        unpublishDialog.getByText(/whichever version is published/),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
      await unpublishDialog.getByRole("button", { name: "Cancel" }).click()
      await expect(unpublishDialog).toBeHidden()

      // 2. Framed-paper earlier snapshot -> Publish this version -> PublishVersionDialog (rollback + private edits).
      await page.goto(
        `./#/dhcw/roadmaps/nhs-wales-app/snapshots/${NHS_WALES_APP_EARLIER_SNAPSHOT}`,
      )
      await main.getByRole("button", { name: /^Publish this version/ }).click()
      const earlierDialog = page.getByRole("dialog", {
        name: "Publish an earlier version?",
      })
      await expect(
        earlierDialog.getByText("Your private edit stays private"),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
      await earlierDialog.getByRole("button", { name: "Cancel" }).click()

      // 3. Direct snapshot visit on empty unpublished roadmap -> zero-item + S8 check-failed Retry.
      await page.goto(
        `./#/dhcw/roadmaps/national-data-resource/snapshots/${NHS_WALES_APP_PUBLISHED_SNAPSHOT}`,
      )
      await main.getByRole("button", { name: /^Publish this version/ }).click()
      const emptyDialog = page.getByRole("dialog", {
        name: "Publish National Data Resource?",
      })
      await expect(emptyDialog.getByText("No public items")).toBeVisible()
      await expect(
        emptyDialog.getByText("Couldn't check your private edits"),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("roadmap cards with unpublished draft changes and private edits across All, Assigned, 375px Welsh phone and Viewer (STY-189 S1, S3)", async ({
      page,
      api,
    }) => {
      api.signIn()
      api.draftAhead("nhs-wales-app")
      api.withPrivateScratch("nhs-wales-app")
      api.readOnly("national-data-resource")

      // 1. Desktop 1280px: All view with both cues on NHS Wales App, Not published on
      //    National Data Resource, product-stage tag omitted on cards, keyboard focusable.
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto("./#/dhcw/")
      const main = page.getByRole("main")
      const appLink = main.getByRole("link", { name: "NHS Wales App" })
      await expect(appLink).toBeVisible()
      await expect(
        main.getByText("Unpublished draft changes", { exact: true }),
      ).toBeVisible()
      await expect(
        main.getByText("Your private edits", { exact: true }),
      ).toBeVisible()
      await expect(main.getByText("Live", { exact: true })).toHaveCount(0)
      await appLink.focus()
      await expect(appLink).toBeFocused()
      await expectNoAxeViolations(page, theme)

      // 2. Desktop 1280px: Assigned to you view keeps both 1C cues cleanly.
      await main.getByRole("button", { name: "Assigned to you (1)" }).click()
      await expect(
        main.getByText("Showing 1 roadmap assigned to you"),
      ).toBeVisible()
      await expect(
        main.getByText("Unpublished draft changes", { exact: true }),
      ).toBeVisible()
      await expect(
        main.getByText("Your private edits", { exact: true }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      // 3. Phone 375px + Welsh: wraps cleanly with zero horizontal overflow.
      await page.setViewportSize({ width: 375, height: 812 })
      await page.getByRole("button", { name: /Language/i }).click()
      await page.getByRole("menuitemradio", { name: /Cymraeg/ }).click()
      await expect(
        main.getByText("Newidiadau drafft heb eu cyhoeddi", { exact: true }),
      ).toBeVisible()
      await expect(
        main.getByText("Eich golygiadau preifat", { exact: true }),
      ).toBeVisible()
      expect(await scrollsSideways(page)).toBe(false)
      await expectNoAxeViolations(page, theme)

      // 4. Viewer (read-only): sees shared cue only, never private cue.
      await page.getByRole("button", { name: /Iaith/i }).click()
      await page.getByRole("menuitemradio", { name: /English/ }).click()
      await page.setViewportSize({ width: 1280, height: 900 })
      api.signIn({
        personId: "9c4d2e18-6b7a-4c3d-8e5f-1a2b3c4d5e60",
        displayName: "Huw Owen",
        email: "huw.owen@example.test",
        memberships: [
          {
            tenantId: "a1b2c3d4-0000-4000-8000-000000000002",
            tenantSlug: "dhcw",
            name: {
              en: "Digital Health and Care Wales",
              cy: "Iechyd a Gofal Digidol Cymru",
            },
            role: {
              id: "a1b2c3d4-0000-4000-8000-000000000013",
              name: "Viewer",
              systemKey: "viewer",
            },
            permissions: [],
          },
        ],
      })
      api.readOnly("nhs-wales-app")
      await page.reload()
      await expect(
        main.getByText("Unpublished draft changes", { exact: true }),
      ).toBeVisible()
      await expect(
        main.getByText("Your private edits", { exact: true }),
      ).toHaveCount(0)
      await expectNoAxeViolations(page, theme)
    })
  })
}
