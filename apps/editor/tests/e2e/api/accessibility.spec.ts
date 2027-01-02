import type { Locator, Page, Route } from "@playwright/test"
import type {
  ListEntryUsageResponse,
  OrganisationUsageResponse,
} from "@roadmaps/api-types"

import { expectNoAxeViolations } from "../fixtures/axe"
import { openEditItemDialog } from "../fixtures/form-dialogs"
import { boxesOf, scrollsSideways } from "../fixtures/layout"
import {
  focusColours,
  indicatorOf,
  THEMES,
  tokenColour,
  useLanguage,
  useTheme,
  type Theme,
} from "../fixtures/look"
import { escapeFrom } from "../fixtures/keyboard"
import { chooseFromItemMenu, itemMenuButton, openMenu } from "../fixtures/menus"
import {
  BETHAN,
  CARYS,
  INVITATION_TOKEN,
  NHS_WALES_APP,
  NHS_WALES_APP_DRAFT_SNAPSHOT,
  NHS_WALES_APP_EARLIER_SNAPSHOT,
  NHS_WALES_APP_PUBLISHED_SNAPSHOT,
  NHS_WALES_APP_UNREADABLE_SNAPSHOT,
} from "./fixtures/fake-api"
import {
  CARDIFF_AND_VALE,
  DHCW_ORGANISATIONS,
  NHS_WALES_APP_ITEMS,
  PUBLIC_HEALTH,
} from "./fixtures/fake-api/seed"
import { accountTrigger, expect, test } from "./fixtures/test"

// API mode's new screens, in both themes (STY-109): axe's WCAG 2.2 A and AA rules on
// settled colours. Their structure and copy are held by the page tests.

test.use({ reducedMotion: "reduce" })

/** Axe on the page as it is, then on a phone, which mustn't scroll sideways. */
async function expectAccessible(page: Page, theme: Theme) {
  await expectNoAxeViolations(page, theme)
  // A phone's layout and reflow differ by no theme, so one run holds them.
  if (theme !== "light") return
  const desktop = page.viewportSize()
  if (!desktop) throw new Error("No viewport")
  await page.setViewportSize({ width: 375, height: 812 })
  await expectNoAxeViolations(page, theme)
  expect(await scrollsSideways(page)).toBe(false)
  await page.setViewportSize(desktop)
}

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

    test("the header's search, its list open before and after typing, and over a narrow page (STY-323)", async ({
      page,
      api,
    }) => {
      api.signIn()
      await page.goto("./#/dhcw/")
      const box = page.getByRole("combobox")
      const list = page.getByRole("listbox")
      await box.click()
      await expect(list.getByRole("option").first()).toBeVisible()
      await expectNoAxeViolations(page, theme)
      await box.fill("app")
      await expect(list.getByText(/^See all results \(/)).toBeVisible()
      await page.keyboard.press("ArrowDown")
      await expectNoAxeViolations(page, theme)

      // Short enough to scroll, which the arrow keys do.
      await page.setViewportSize({ width: 640, height: 320 })
      await expect(page.getByRole("dialog", { name: "Search" })).toBeVisible()
      await expect(list.getByText(/^See all results \(/)).toBeVisible()
      await expectNoAxeViolations(page, theme)
      await box.fill("nowhere")
      await expect(page.getByText("Nothing matches “nowhere”")).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("a search's results, one that finds nothing, and its filters, on a phone too (STY-320, STY-322, STY-326)", async ({
      page,
      api,
    }) => {
      api.signIn()
      await page.goto("./#/dhcw/search?q=app")
      const main = page.getByRole("main")
      await expect(
        main.getByRole("heading", { name: /^Items \(/ }),
      ).toBeVisible()
      await expectAccessible(page, theme)

      await page.goto("./#/dhcw/search?q=nowhere")
      await expect(
        main.getByRole("heading", { name: "Nothing matches “nowhere”" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await page.goto(
        `./#/dhcw/search?q=cyber&for=${CARDIFF_AND_VALE}&tag=gone`,
      )
      await expect(
        main.getByRole("heading", { name: /with these filters$/ }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await page.goto(`./#/dhcw/search?for=${CARDIFF_AND_VALE}`)
      await expect(
        main.getByRole("link", { name: "Include All Wales" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await page.goto(
        "./#/dhcw/search?q=title:app%20-in:now%20tag:unheard%20-tag:unheard",
      )
      await expect(
        main.getByText(/^There's no “unheard”/).first(),
      ).toBeVisible()
      await expect(
        main.getByRole("button", { name: /: except Now$/ }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await page.setViewportSize({ width: 320, height: 640 })
      await main.getByRole("button", { name: "Filters" }).click()
      await expect(page.getByRole("dialog")).toBeVisible()
      await expectNoAxeViolations(page, theme)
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

    for (const { list, entry, tab } of [
      { list: "families", entry: "family", tab: /^Families/ },
      { list: "categories", entry: "category", tab: /^Categories/ },
    ]) {
      test(`a ${entry}'s names in both languages, listed, wrong, then confirmed with what uses it, then in conflict, on a desktop and a phone (STY-274, STY-245)`, async ({
        page,
        api,
      }) => {
        api.signIn(BETHAN)
        const usage: ListEntryUsageResponse = {
          draftRoadmapIds: ["c0ffee00-0000-4000-8000-000000000099"],
          publishedRoadmapIds: [NHS_WALES_APP],
        }
        await page.route(`**/api/v1/tenants/dhcw/${list}/*/usage`, (route) =>
          route.fulfill({ json: usage }),
        )
        // Another Admin's change between the read and the write.
        await page.route(`**/api/v1/tenants/dhcw/${list}/*`, (route) =>
          route.fulfill({
            status: 409,
            json: {
              code: `${entry}.conflict`,
              detail: "Changed since",
              params: {
                conflicts: [
                  {
                    field: "name",
                    current: {
                      en: "Public-facing services",
                      cy: "Gwasanaethau i'r cyhoedd",
                    },
                  },
                ],
              },
            },
          }),
        )
        await page.goto("./#/dhcw/families")
        const main = page.getByRole("main")
        await main.getByRole("tab", { name: tab }).click()
        const change = main.getByRole("button", { name: /^Change/ }).first()
        await expect(change).toBeVisible()
        await expectAccessible(page, theme)
        await change.click()
        const form = page.getByRole("form")
        const english = form.getByRole("textbox", { name: "English" })
        const welsh = form.getByRole("textbox", { name: "Welsh (optional)" })
        await expect(english).toBeFocused()
        await english.fill("")
        await welsh.fill("a".repeat(301))
        await form.getByRole("button", { name: "Save changes" }).click()
        await expect(
          form.getByText("Use 300 characters or fewer"),
        ).toBeVisible()
        await expectAccessible(page, theme)

        await english.fill("Services for the public")
        await welsh.fill("Gwasanaethau")
        await form.getByRole("button", { name: "Save changes" }).click()
        const confirm = page.getByRole("button", { name: `Change ${entry}` })
        await expect(confirm).toBeVisible()
        await expect(
          page.getByText("no longer in its shared draft"),
        ).toBeVisible()
        await expectAccessible(page, theme)

        await confirm.click()
        await page.getByRole("button", { name: "Keep mine Name" }).focus()
        await expectAccessible(page, theme)
      })
    }

    test("the organisations, then one being added, wrong, then with a shared short name and its preview, then refused, on a desktop and a phone (STY-246)", async ({
      page,
      api,
    }) => {
      api.signIn(BETHAN)
      await page.goto("./#/dhcw/families")
      const main = page.getByRole("main")
      await main.getByRole("tab", { name: /^Organisations/ }).click()
      await expect(main.getByRole("columnheader")).toHaveText([
        "Full name",
        "Short name",
        "Abbreviation",
        "Actions",
      ])
      await expectAccessible(page, theme)

      await main.getByRole("button", { name: "Add an organisation" }).click()
      const form = page.getByRole("form", { name: "Add an organisation" })
      const field = (pair: string, name: string) =>
        form.getByRole("group", { name: pair }).getByRole("textbox", { name })
      await expect(field("Full name", "English")).toBeFocused()
      await field("Abbreviation", "Welsh (optional)").fill("GLC")
      await form.getByRole("button", { name: "Add organisation" }).click()
      await expect(form.getByText("Enter a full name")).toBeVisible()
      await expectAccessible(page, theme)

      await field("Short name", "English").fill("Cardiff and Vale")
      await field("Abbreviation", "English").fill("W".repeat(32))
      await expect(
        form.getByText(/^Another organisation uses this short name/),
      ).toBeVisible()
      await expect(form.getByText(/^Uses English/)).toBeVisible()
      await expectAccessible(page, theme)

      // Refused from the foot of a long form on a phone, it says why where it can be seen,
      // and takes focus there.
      await page.route("**/api/v1/tenants/dhcw/organisations", (route) =>
        route.request().method() === "POST"
          ? route.fulfill({
              status: 409,
              json: {
                code: "organisation.limit_reached",
                detail: "Full",
                params: {},
              },
            })
          : route.fallback(),
      )
      await field("Full name", "English").fill("Eye Care Wales")
      await page.setViewportSize({ width: 375, height: 667 })
      await form.getByText("Display preview").scrollIntoViewIfNeeded()
      await expect(field("Full name", "English")).not.toBeInViewport()
      await form.getByRole("button", { name: "Add organisation" }).click()
      await expect(form.getByRole("alert")).toBeFocused()
      await expect(form.getByRole("alert")).toBeInViewport({ ratio: 1 })
      await expectNoAxeViolations(page, theme)
    })

    test("an organisation's change, confirmed with the items that use it, then in conflict over every text, on a desktop and a phone (STY-275)", async ({
      page,
      api,
    }) => {
      api.signIn(BETHAN)
      const usage: OrganisationUsageResponse = {
        draftRoadmapIds: ["c0ffee00-0000-4000-8000-000000000099"],
        publishedRoadmapIds: [NHS_WALES_APP],
        draftItemCount: 1,
        publishedItemCount: 4,
      }
      const organisation = "**/api/v1/tenants/dhcw/organisations/*"
      await page.route(`${organisation}/usage`, (route) =>
        route.fulfill({ json: usage }),
      )
      // Another Admin's changes between the read and the write.
      await page.route(organisation, (route) =>
        route.fulfill({
          status: 409,
          json: {
            code: "organisation.conflict",
            detail: "Changed since",
            params: {
              conflicts: [
                { field: "abbreviation", current: null },
                {
                  field: "shortName",
                  current: { en: "Cardiff", cy: "Caerdydd" },
                },
                {
                  field: "name",
                  current: { en: "Cardiff and Vale Trust", cy: null },
                },
              ],
            },
          },
        }),
      )
      await page.goto("./#/dhcw/families")
      const main = page.getByRole("main")
      await main.getByRole("tab", { name: /^Organisations/ }).click()
      await main.getByRole("button", { name: /^Change Cardiff/ }).click()
      const form = page.getByRole("form", { name: /^Change Cardiff/ })
      const field = (pair: string, name: string) =>
        form.getByRole("group", { name: pair }).getByRole("textbox", { name })
      await expect(field("Full name", "English")).toBeFocused()
      await field("Full name", "English").fill("Cardiff and Vale Health Board")
      await field("Short name", "Welsh (optional)").fill("Caerdydd")
      await field("Abbreviation", "Welsh (optional)").fill("BIPCAF")
      await form.getByRole("checkbox").click()
      await form.getByRole("button", { name: "Save changes" }).click()
      const confirm = page.getByRole("button", { name: "Change organisation" })
      await expect(confirm).toBeVisible()
      await expect(
        page.getByText("Published versions: 4 items on 1 roadmap"),
      ).toBeVisible()
      await expectAccessible(page, theme)

      await confirm.click()
      await page.getByRole("button", { name: "Keep mine Abbreviation" }).focus()
      await expectAccessible(page, theme)
    })

    test("an organisation retired with what uses it, unread, then read, a retired one reinstated, and one retired while it was being changed, on a desktop and a phone (STY-247, STY-276)", async ({
      page,
      api,
    }) => {
      api.signIn(BETHAN)
      const retiredAt = "2026-12-01T10:00:00Z"
      const [allWales, ...organisations] = DHCW_ORGANISATIONS
      const unbroken = { en: "Reorganised".repeat(9), cy: null }
      let retiredMeanwhile: string | null = null
      const path = "**/api/v1/tenants/dhcw/organisations"
      await page.route(`${path}?*`, (route) =>
        route.fulfill({
          json: {
            organisations: [
              { ...allWales, name: unbroken, retiredAt },
              ...organisations.map((each) =>
                each.id === retiredMeanwhile ? { ...each, retiredAt } : each,
              ),
            ],
          },
        }),
      )
      const usage: OrganisationUsageResponse = {
        draftRoadmapIds: [
          NHS_WALES_APP,
          // One the page's list can't name.
          "c0ffee00-0000-4000-8000-000000000099",
        ],
        publishedRoadmapIds: [NHS_WALES_APP],
        draftItemCount: 5,
        publishedItemCount: 4,
      }
      let reads = 0
      await page.route(`${path}/*/usage`, (route) =>
        (reads += 1) === 1
          ? route.fulfill({ status: 503 })
          : route.fulfill({ json: usage }),
      )
      await page.goto("./#/dhcw/families")
      const main = page.getByRole("main")
      await main.getByRole("tab", { name: /^Organisations/ }).click()

      await main
        .getByRole("button", { name: /^Retire / })
        .first()
        .click()
      const dialog = page.getByRole("alertdialog")
      await expect(
        dialog.getByText("Couldn't check what uses this organisation"),
      ).toBeVisible()
      await expectAccessible(page, theme)
      await dialog.getByRole("button", { name: "Retry" }).click()
      await expect(dialog.getByRole("status")).toContainText("Shared drafts:")
      await expect(
        dialog.getByRole("button", { name: "Retire organisation" }),
      ).toBeEnabled()
      await expectAccessible(page, theme)
      // On the smallest pinned screen what uses it scrolls, by the keyboard too, with
      // both buttons in view.
      const desktop = page.viewportSize()
      if (theme === "light" && desktop) {
        await page.setViewportSize({ width: 640, height: 500 })
        await expect(
          dialog.getByRole("region", { name: /^Retire .*\?$/ }),
        ).toHaveAttribute("tabindex", "0")
        for (const name of ["Retire organisation", "Cancel"]) {
          await expect(dialog.getByRole("button", { name })).toBeInViewport({
            ratio: 1,
          })
        }
        await page.setViewportSize(desktop)
      }
      await dialog.getByRole("button", { name: "Cancel" }).click()
      await expect(dialog).toBeHidden()

      await main.getByRole("button", { name: "Retired (1)" }).click()
      await expect(main.getByText("Retired 1 December 2026")).toBeVisible()
      await expectAccessible(page, theme)
      await main.getByRole("button", { name: /^Reinstate / }).click()
      await expect(dialog).toBeVisible()
      await expectAccessible(page, theme)
      const overflows = await dialog
        .getByRole("heading")
        .evaluate((title) => title.scrollWidth > title.clientWidth)
      expect(overflows, "A name with nowhere to break wraps").toBe(false)
      await dialog.getByRole("button", { name: "Cancel" }).click()
      await expect(dialog).toBeHidden()

      // Another Admin retires it between the read and the write.
      await page.route(`${path}/*`, (route) => {
        retiredMeanwhile = DHCW_ORGANISATIONS[2].id
        return route.fulfill({
          status: 404,
          json: { code: "request.not_found", detail: "Not found", params: {} },
        })
      })
      await main.getByRole("button", { name: /^Active / }).click()
      await main.getByRole("button", { name: /^Change Cardiff/ }).click()
      await page
        .getByRole("group", { name: "Full name" })
        .getByRole("textbox", { name: "English" })
        .fill("Cardiff and Vale Health Board")
      await page.getByRole("button", { name: "Save changes" }).click()
      await page.getByRole("button", { name: "Change organisation" }).click()
      await expect(main.getByRole("alert")).toContainText("has been retired")
      await expectAccessible(page, theme)
    })

    test("the members page, with their management details, assigned roadmaps and the cue to assign a lead some, to an Admin (STY-178, STY-182, STY-169)", async ({
      page,
      api,
    }) => {
      api.signIn(BETHAN)
      api.addUnassignedLead()
      // Huw Owen's own address, which marks them (STY-327).
      await page.goto("./#/dhcw/members/9c4d2e18-6b7a-4c3d-8e5f-1a2b3c4d5e60")
      const main = page.getByRole("main")
      await expect(main.getByText("From your link")).toBeVisible()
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
      const manage = await openMenu(
        main.getByRole("button", { name: "Manage", exact: true }),
      )
      await manage.getByRole("menuitem", { name: "Assigned leads (2)" }).click()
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

    test("read-only framed-paper snapshots on arrival and scrolled (STY-229, STY-250)", async ({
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

      await page.goto(
        `./#/dhcw/roadmaps/nhs-wales-app/snapshots/${NHS_WALES_APP_DRAFT_SNAPSHOT}`,
      )
      await expect(
        page.getByRole("main").getByRole("region", { name: "Latest draft" }),
      ).toBeVisible()
      await expect(
        page.getByRole("main").locator('[data-slot="framed-paper-snapshot"]'),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("a comparison from the shared draft, arrived at, opened out with its full briefing, with Compare with… and its picker open, stepped through, side by side, on cards that turn, with View open, then with a version missing (STY-278, STY-279, STY-280, STY-286, STY-287, STY-290, STY-307)", async ({
      page,
      api,
    }) => {
      api.signIn()
      api.draftAhead("nhs-wales-app")
      await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
      const main = page.getByRole("main")
      const review = main.getByRole("link", { name: "Review changes" })
      await expect(review).toHaveCSS("text-decoration-line", "underline")
      await review.focus()
      await page.keyboard.press("Enter")
      await expect(
        main.getByRole("heading", { level: 1, name: "Review changes" }),
      ).toBeVisible()
      await main.getByRole("button", { name: "Show what's the same" }).click()
      await expect(
        main.getByRole("heading", { name: "Order repeat prescriptions" }),
      ).toBeVisible()
      await main.getByRole("button", { name: "Show full briefing" }).click()
      await expect(
        main.getByRole("heading", { name: "Added or removed" }),
      ).toBeVisible()
      await expectAccessible(page, theme)

      const menu = await openMenu(
        main.getByRole("button", { name: "Compare with…" }),
      )
      await expect(menu.getByRole("menuitem", { name: /Shown/ })).toBeVisible()
      await expectNoAxeViolations(page, theme)
      await menu.getByRole("menuitem", { name: "Another version…" }).click()
      const picker = page.getByRole("dialog", { name: "Version history" })
      await expect(picker.getByText("Already chosen")).toBeVisible()
      await expectNoAxeViolations(page, theme)
      await picker.getByRole("button", { name: "Done" }).click()
      await expect(picker).toHaveCount(0)

      const next = main.getByRole("button", { name: "Next change" })
      await next.click()
      await next.click()
      await expect(
        main.getByText("Change 2 of 5", { exact: true }),
      ).toBeVisible()
      await expect(
        page.locator('[data-slot="reading-bar"][data-stuck="true"]'),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      // Reading the whole save keeps the open briefing and the reader's position.
      const full = main.getByRole("tab", { name: "Latest draft" })
      const y = await page.evaluate(() => window.scrollY)
      await full.focus()
      await page.keyboard.press("Enter")
      await expect(full).toBeFocused()
      const publish = main
        .getByRole("button", { name: "Publish this draft…" })
        .first()
      await publish.focus()
      await page.keyboard.press("Enter")
      const dialog = page.getByRole("dialog", { name: "Publish this draft?" })
      await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused()
      await expect(
        dialog.getByRole("button", { name: "Publish draft" }),
      ).toBeEnabled()
      await expectAccessible(page, theme)
      await page.keyboard.press("Escape")
      await expect(publish).toBeFocused()
      // The hidden comparison must not receive the full save's placement jumps.
      for (const version of ["Latest draft", "Published version"]) {
        await main.getByRole("tab", { name: version }).click()
        await main.getByRole("link", { name: /^Now\b/ }).click()
        const now = main.getByRole("heading", { name: /^Now\b/ })
        await expect(now).toBeFocused()
        await expect(now).toBeInViewport()
      }
      const changes = main.getByRole("tab", { name: "Changes" })
      await changes.click()
      await expect(changes).toBeFocused()
      await expect(
        main.getByRole("button", { name: "Hide full briefing" }),
      ).toBeVisible()
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(y)

      await main.getByRole("button", { name: "Before and after" }).click()
      await expect(
        main.getByRole("group", { name: "Older version" }).first(),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      // Where two cards don't fit, one turned over beside those that aren't.
      const { width, height } = page.viewportSize() ?? { width: 0, height: 0 }
      await page.setViewportSize({ width: 375, height: 812 })
      const card = main.getByRole("article", { name: "Book GP appointments" })
      await card.getByRole("button", { name: /^Show older/ }).click()
      await expect(card.getByText("Older version").first()).toBeVisible()
      await expectNoAxeViolations(page, theme)
      const view = await openMenu(
        main.getByRole("button", { name: "View: Before and after" }),
      )
      await expectNoAxeViolations(page, theme)
      await escapeFrom(view)
      await page.setViewportSize({ width, height })

      await page.goto(
        `./#/dhcw/roadmaps/nhs-wales-app/compare/${NHS_WALES_APP_DRAFT_SNAPSHOT}/${NHS_WALES_APP_UNREADABLE_SNAPSHOT}`,
      )
      await expect(
        main.getByRole("heading", { name: "This saved version can't be read" }),
      ).toBeVisible()
      await expectAccessible(page, theme)
    })

    test("read-only published latest-draft snapshot and earlier/unavailable/unreadable recovery states (STY-229, STY-250)", async ({
      page,
      api,
    }) => {
      api.signIn()
      await page.goto(
        `./#/dhcw/roadmaps/nhs-wales-app/snapshots/${NHS_WALES_APP_PUBLISHED_SNAPSHOT}`,
      )
      const publishedLatestBanner = page
        .getByRole("main")
        .getByRole("region", { name: "Published version" })
      await expect(publishedLatestBanner).toBeVisible()
      await expect(
        page.getByRole("main").locator('[data-slot="framed-paper-snapshot"]'),
      ).toBeVisible()
      await expect(publishedLatestBanner.getByText("Latest draft")).toHaveCount(
        0,
      )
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

      // 3R2 Choose another version opens the Version history panel directly (STY-188 D15, STY-251).
      await page
        .getByRole("main")
        .getByRole("button", { name: "Choose another version" })
        .click()
      const recoveryPanel = page.getByRole("dialog", {
        name: "Version history",
      })
      await expect(
        recoveryPanel.getByRole("list", { name: "Saved versions" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("the Version history panel in All versions, Published versions with never-published notice, and unpublished empty state (STY-188, STY-251)", async ({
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
        .getByRole("button", { name: "History", exact: true })
        .click()
      const panel = page.getByRole("dialog", { name: "Version history" })
      await expect(
        panel.getByRole("button", { name: "Load older versions" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await panel.getByRole("button", { name: "Published versions" }).click()
      await expect(
        panel.getByRole("button", { name: "Show all versions" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await page.goto("./#/dhcw/roadmaps/national-data-resource")
      const ndrMain = page.getByRole("main")
      await expect(
        ndrMain.getByText("Not published", { exact: true }),
      ).toBeVisible()
      await expect(
        ndrMain.getByRole("link", { name: "Review draft" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
      await ndrMain
        .getByRole("button", { name: "History", exact: true })
        .click()
      const emptyPanel = page.getByRole("dialog", { name: "Version history" })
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

    test("an item's menu, Move's choices in it, and the address of its link to copy by hand (STY-316)", async ({
      page,
      api,
    }) => {
      api.signIn()
      await page.addInitScript(() => {
        navigator.clipboard.writeText = () => Promise.reject(new Error("no"))
      })
      await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
      const button = itemMenuButton(page, "Book GP appointments")
      const menu = await openMenu(button)
      await expectAccessible(page, theme)
      await menu.getByRole("menuitem", { name: "Move", exact: true }).click()
      await expect(menu.getByRole("menuitem", { name: "Back" })).toBeFocused()
      await expectAccessible(page, theme)
      await escapeFrom(menu)

      await chooseFromItemMenu(page, "Book GP appointments", "Copy link")
      await expect(
        page.getByRole("dialog", { name: "Couldn't copy the link" }),
      ).toBeVisible()
      await expectAccessible(page, theme)
    })

    test("an item's history, from its card on a saved version (STY-282)", async ({
      page,
      api,
    }) => {
      api.signIn()
      api.draftAhead("nhs-wales-app")
      api.moreSnapshots(2)
      await page.goto(
        `./#/dhcw/roadmaps/nhs-wales-app/snapshots/${NHS_WALES_APP_PUBLISHED_SNAPSHOT}`,
      )
      await page
        .getByRole("main")
        .getByRole("button", { name: "History of Book GP appointments" })
        .click()
      const panel = page.getByRole("dialog", { name: "Item history" })
      await expect(panel.getByText("No change to this item.")).toBeVisible()
      await expect(panel.getByText("Added to Next")).toBeVisible()
      await expectAccessible(page, theme)
    })

    test("a roadmap and an item holding what is retired, edited, then a Save refused for a choice since retired, then for a co-lead's, on a desktop and a phone (STY-271)", async ({
      page,
      api,
    }) => {
      api.signIn()
      const roadmap = `**/api/v1/tenants/dhcw/roadmaps/${NHS_WALES_APP}`
      const [allWales, betsiCadwaladr, , digitalHealth] = DHCW_ORGANISATIONS
      const retiredAt = "2026-12-01T10:00:00Z"
      await page.route("**/api/v1/tenants/dhcw/categories?*", (route) =>
        route.fulfill({
          json: { categories: [{ ...PUBLIC_HEALTH, retiredAt }] },
        }),
      )
      await page.route("**/api/v1/tenants/dhcw/organisations?*", (route) =>
        route.fulfill({
          json: {
            organisations: DHCW_ORGANISATIONS.map((each) =>
              each === betsiCadwaladr ? { ...each, retiredAt } : each,
            ),
          },
        }),
      )
      await page.route(`${roadmap}/scratch`, (route) =>
        route.request().method() === "PUT"
          ? route.fulfill({
              json: {
                version: "0190f1c2-0000-7000-8000-0000000000b1",
                updatedAt: "2026-12-18T09:30:00Z",
              },
            })
          : route.fallback(),
      )
      const booking = NHS_WALES_APP_ITEMS[1]?.id
      const refusals = [
        {
          code: "roadmap.choice_not_listed",
          params: {
            fields: [],
            items: [
              {
                itemId: booking,
                tagIds: [],
                organisationIds: [digitalHealth.id],
              },
            ],
          },
        },
        {
          code: "roadmap.conflict",
          params: {
            roadmapConflicts: [],
            itemConflicts: [
              {
                itemId: booking,
                field: "organisationIds",
                current: [allWales.id, betsiCadwaladr.id],
              },
            ],
            orderConflicts: [],
            removalConflicts: [],
            missingItemIds: [],
          },
        },
      ]
      await page.route(`${roadmap}/save`, (route) =>
        route.fulfill({
          status: 409,
          json: { detail: "Refused", ...refusals.shift() },
        }),
      )
      await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
      const main = page.getByRole("main")
      const dialog = page.getByRole("dialog")

      const manage = await openMenu(
        main.getByRole("button", { name: "Manage", exact: true }),
      )
      await manage
        .getByRole("menuitem", { name: "Edit product details" })
        .click()
      await expect(
        dialog.getByRole("combobox", { name: "Category" }),
      ).toHaveAccessibleDescription(/^This category is retired\./)
      await expectAccessible(page, theme)
      await dialog.getByRole("button", { name: "Cancel" }).click()

      await main
        .getByRole("button", { name: "Edit Book GP appointments" })
        .click()
      await dialog.getByRole("button", { name: "Change organisations" }).click()
      await dialog.getByRole("checkbox", { name: /^Digital Health/ }).click()
      await expect(
        dialog.getByRole("checkbox", {
          name: "Betsi Cadwaladr (BCUHB) Retired",
        }),
      ).toBeChecked()
      await expectAccessible(page, theme)
      await dialog.getByRole("button", { name: "Done" }).click()

      const save = async () => {
        await main.getByRole("button", { name: "Save to shared draft" }).click()
        await dialog
          .getByRole("button", { name: "Save to shared draft" })
          .click()
      }
      await save()
      await expect(
        main.getByText(
          "Organisation on “Book GP appointments”: Digital Health and Care Wales",
        ),
      ).toBeVisible()
      await expectAccessible(page, theme)

      await save()
      await main.getByRole("button", { name: "Review the changes" }).click()
      await expect(dialog.getByText("Retired")).toHaveCount(2)
      await expectAccessible(page, theme)
    })

    test("exact-version PublishVersionDialog (rollback + private edits, zero-item + S8 check failure) and API-mode UnpublishRoadmapDialog (STY-218)", async ({
      page,
      api,
    }) => {
      api.signIn()
      api.draftAhead("nhs-wales-app")
      api.withPrivateScratch("nhs-wales-app")
      api.failScratchRead("national-data-resource")

      // 1. 3A2 draft header with private edits overlaid (STY-249 S1) and Review changes, plus Manage -> Unpublish roadmap (2B5).
      await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
      const main = page.getByRole("main")
      await expect(
        main.getByText("Unpublished changes", { exact: true }),
      ).toBeVisible()
      await expect(
        main.getByText(
          "You're viewing the latest shared draft and your private edits. The public site shows the version published on 2 December 2024.",
        ),
      ).toBeVisible()
      await expect(
        main.getByRole("link", { name: "Review changes" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      const manage = await openMenu(
        main.getByRole("button", { name: "Manage", exact: true }),
      )
      await manage.getByRole("menuitem", { name: "Unpublish roadmap" }).click()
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

    test("roadmap cards with unpublished draft changes and private edits (STY-189 S3)", async ({
      page,
      api,
    }) => {
      api.signIn()
      api.draftAhead("nhs-wales-app")
      api.withPrivateScratch("nhs-wales-app")

      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto("./#/dhcw/")
      const main = page.getByRole("main")
      await expect(
        main.getByText("Unpublished draft changes", { exact: true }),
      ).toBeVisible()
      await expect(
        main.getByText("Your private edits", { exact: true }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("navigation change cues across full sidebar, closed family, narrowed filter, folded rail and phone drawer (STY-219 S3)", async ({
      page,
      api,
    }) => {
      api.signIn()
      api.moreRoadmaps(2)
      api.draftAhead("nhs-wales-app")
      api.withPrivateScratch("nhs-wales-app")
      api.withPrivateScratch("service-1")
      api.draftAhead("service-2")

      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto("./#/dhcw/")
      const nav = page.getByRole("navigation", { name: "Roadmaps" })
      const countButton = nav.getByRole("button", {
        name: "3 roadmaps with your private edits or unpublished draft changes",
      })
      await expect(countButton).toBeVisible()
      await expectNoAxeViolations(page, theme)

      // Closed family row carrying combined change icons.
      await nav
        .getByRole("button", { name: "Digital Services for the Public" })
        .click()
      await expect(
        nav.getByRole("button", {
          name: "Digital Services for the Public, contains roadmaps with your private edits or unpublished draft changes",
        }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      // Narrowed changes filter with active yellow bar and spelled-out reasons.
      await countButton.click()
      await expect(
        nav.getByText("Your private edits · Unpublished draft changes"),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      // Folded rail (icon-free rows with count circle and initials).
      await nav.getByRole("button", { name: "Fold the navigation" }).click()
      await expect(
        nav.getByRole("button", {
          name: "3 roadmaps with your private edits or unpublished draft changes",
        }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      // Phone viewport (375 px): header Menu trigger dot and open drawer narrowed with reasons.
      await page.setViewportSize({ width: 375, height: 812 })
      const menuButton = page.getByRole("banner").getByRole("button", {
        name: "Menu, 3 roadmaps with your private edits or unpublished draft changes",
      })
      await expect(menuButton).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await menuButton.click()
      const drawer = page.getByRole("dialog", { name: "Menu" })
      await expect(
        drawer.getByText("Your private edits · Unpublished draft changes"),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("an item's tags, the roadmap's own offered and then the organisation's, by keyboard (STY-253)", async ({
      page,
      api,
    }) => {
      api.signIn()
      await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
      const dialog = await openEditItemDialog(page, "Proxy access for carers")
      await dialog.getByRole("button", { name: "Change tags" }).click()
      const field = dialog.getByRole("group", { name: "Tags" })
      const own = field
        .getByRole("list", { name: "Used elsewhere in this roadmap" })
        .getByRole("button")
      const others = field
        .getByRole("list", { name: "Other tags in use" })
        .getByRole("button")
      await expect(others).toHaveCount(10)
      await expect(
        field.getByText("2 more. Type to narrow the list."),
      ).toBeVisible()
      await expectAccessible(page, theme)

      // Where focus goes differs by no theme.
      if (theme !== "light") return

      // The last of the roadmap's own hands focus on to the first of the others.
      await own.last().focus()
      await page.keyboard.press("Tab")
      await expect(others.first()).toBeFocused()
      await page.keyboard.press("Shift+Tab")
      await page.keyboard.press("Enter")
      await expect(others.first()).toBeFocused()
    })
  })
}

test("keeps the focused review link visible when Product details closes on return (STY-294 S5)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  await page.setViewportSize({ width: 375, height: 700 })
  await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
  const main = page.getByRole("main")
  const link = main.getByRole("link", { name: "Review changes" })
  await expect(link).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const pastLink = await link.evaluate(
    (el) => el.getBoundingClientRect().bottom + 8,
  )
  await main
    .getByRole("button", { name: "Product details", exact: true })
    .click()
  await expect(
    main.getByRole("button", { name: "Edit product details" }),
  ).toBeVisible()
  await page.evaluate((top) => {
    window.scrollTo(0, top)
  }, pastLink)
  await expect(link).toBeInViewport({ ratio: 1 })
  await link.click()
  await main.getByRole("link", { name: "Back to shared draft" }).click()
  await expect(link).toBeFocused()
  await expect(
    main.getByRole("heading", { name: "Now", exact: true }),
  ).toBeVisible()
  await expect(link).toBeInViewport({ ratio: 1 })
})

for (const [language, history, jump, headings] of [
  ["en", "History", "Jump to", ["Now", "Next", "Later"]],
  ["cy", "Hanes", "Neidio i", ["Nawr", "Nesaf", "Hwyrach"]],
] as const) {
  // A reader's: anyone who has Manage finds it there (STY-316 S13).
  test(`sticky History leaves room for the current section at 375px in ${language} (STY-294 S2)`, async ({
    page,
    api,
  }) => {
    api.signIn()
    api.readOnly("nhs-wales-app")
    await useLanguage(page, language)
    await page.setViewportSize({ width: 375, height: 600 })
    await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
    const strip = page.locator("[data-slot=sticky-header][data-stuck]")
    for (const name of headings) {
      await page
        .getByRole("heading", { level: 2, name, exact: true })
        .evaluate((heading) => {
          heading.scrollIntoView({ block: "start" })
        })
      const button = strip.getByRole("button", {
        name: `${jump}: ${name}`,
        exact: true,
      })
      await expect(button).toBeInViewport({ ratio: 1 })
      const label = button.getByText(`${jump}: ${name}`, { exact: true })
      expect(
        await label.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true)
    }
    await expect(strip.getByRole("button", { name: history })).toBeInViewport({
      ratio: 1,
    })
  })
}

test("Welsh 375px reflow on combined draft-ahead and Not published header banners (STY-249 S3)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  api.withPrivateScratch("nhs-wales-app")

  await useLanguage(page, "cy")
  await useTheme(page, "light")
  await page.setViewportSize({ width: 375, height: 812 })

  await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
  const main = page.getByRole("main")
  await expect(
    main.getByText("Newidiadau heb eu cyhoeddi", { exact: true }),
  ).toBeInViewport({ ratio: 1 })
  await expect(
    main.getByText(
      "Rydych chi'n gweld y drafft diweddaraf a rennir a'ch golygiadau preifat. Mae'r wefan gyhoeddus yn dangos y fersiwn a gyhoeddwyd ar 2 Rhagfyr 2024.",
    ),
  ).toBeInViewport({ ratio: 1 })
  await expect(
    main.getByRole("link", { name: "Adolygu'r newidiadau" }),
  ).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)

  await page.goto("./#/dhcw/roadmaps/national-data-resource")
  await expect(
    main.getByText("Heb ei gyhoeddi", { exact: true }),
  ).toBeInViewport({ ratio: 1 })
  await expect(
    main.getByRole("link", { name: "Adolygu'r drafft" }),
  ).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)
})

test("Welsh scrolled tablet and phone framed-paper snapshot accessibility and reflow (STY-250 S5)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")

  await useLanguage(page, "cy")
  await useTheme(page, "light")

  for (const viewport of [
    { width: 768, height: 900 },
    { width: 375, height: 812 },
  ]) {
    await page.setViewportSize(viewport)
    await page.goto(
      `./#/dhcw/roadmaps/nhs-wales-app/snapshots/${NHS_WALES_APP_PUBLISHED_SNAPSHOT}`,
    )
    await expect(
      page
        .getByRole("main")
        .getByRole("region", { name: "Fersiwn a gyhoeddwyd" }),
    ).toBeVisible()
    await page.evaluate(() => {
      window.scrollTo(0, 700)
    })
    await expect(
      page.locator('[data-slot="snapshot-sticky-header"][data-stuck="true"]'),
    ).toBeVisible()
    expect(await scrollsSideways(page)).toBe(false)
    await expectNoAxeViolations(page, "light")
  }
})

/** Opens a history from `button` by keyboard, then closes it, the page staying where it was. */
async function expectHistoryOverPage(
  page: Page,
  button: Locator,
  texts: readonly string[],
) {
  const panel = page.getByRole("dialog")
  await button.focus()
  const scrolled = await page.evaluate(() => window.scrollY)
  expect(scrolled).toBeGreaterThan(0)
  await page.keyboard.press("Enter")
  for (const text of texts) await expect(panel.getByText(text)).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
  expect(
    await panel.evaluate(
      ({ scrollWidth, clientWidth }) => scrollWidth > clientWidth,
    ),
  ).toBe(false)
  await expectNoAxeViolations(page, "light")
  await page.keyboard.press("Escape")
  await expect(panel).toBeHidden()
  await expect(button).toBeFocused()
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled)
}

test("a Welsh comparison fits a 320px screen, its panels opened and the changes in its briefing gone to by keyboard, a removed item's history opened over it (STY-278 S9, STY-279 S3, S6, STY-289 S1, S3)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  await useLanguage(page, "cy")
  await useTheme(page, "light")
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(
    `./#/dhcw/roadmaps/nhs-wales-app/compare/${NHS_WALES_APP_DRAFT_SNAPSHOT}/${NHS_WALES_APP_PUBLISHED_SNAPSHOT}`,
  )
  const main = page.getByRole("main")
  await expect(
    main.getByRole("region", { name: "Adolygu'r newidiadau" }),
  ).toBeFocused()
  await main.getByRole("button", { name: "Pwy a'u cadwodd a pham" }).focus()
  await page.keyboard.press("Enter")
  await expect(main.getByText("O: Carys Evans")).toBeVisible()
  await chooseFromView(page, "Dangos beth sydd yr un fath")
  const note = page.getByRole("region", { name: "Crynodeb" })
  const showBriefing = note.getByRole("button", {
    name: "Dangos y crynodeb llawn",
  })
  await main.getByRole("button", { name: "Y newid nesaf" }).focus()

  const bar = page.locator('[data-slot="reading-bar"]')
  // Tabbing on, each panel opened and each card's History comes out from under the
  // reading bar.
  const stops = main.getByRole("button", { name: /yr un fath$|^Hanes / })
  await expect(stops).not.toHaveCount(0)
  for (let at = 0; at < (await stops.count()); at += 1) {
    await page.keyboard.press("Tab")
    await expect(stops.nth(at)).toBeFocused()
    await expect(stops.nth(at)).toBeInViewport({ ratio: 1 })
    const [pinned, stop] = await boxesOf(bar, stops.nth(at))
    expect(stop.y).toBeGreaterThanOrEqual(pinned.bottom)
  }
  await expectHistoryOverPage(
    page,
    // An item the newer version has removed.
    main.getByRole("button", { name: "Hanes Anfon neges at eich practis" }),
    [
      "Wrthi'n cymharu â hon",
      "Wrthi'n cymharu o hon",
      "Tynnwyd, roedd o dan Nawr",
    ],
  )

  // Each name in the briefing goes to its change, clear of that bar.
  await showBriefing.focus()
  await page.keyboard.press("Enter")
  await expect(note.getByRole("heading", { name: "Golygwyd" })).toBeVisible()

  const colours = await focusColours(page)
  for (const [name, target] of [
    ["Mynediad dirprwy i ofalwyr", "article"],
    ["Manylion y cynnyrch", "region"],
  ] as const) {
    await note.getByRole("link", { name }).focus()
    await page.keyboard.press("Enter")
    const change = page.getByRole(target, { name })
    await expect(change).toBeFocused()
    await expect.poll(() => indicatorOf(change, colours)).toBe("ring")
    await expect(async () => {
      const [pinned, start] = await boxesOf(bar, change)
      expect(start.y).toBeGreaterThanOrEqual(pinned.bottom)
      expect(start.y).toBeLessThan(pinned.bottom + 40)
    }).toPass()
  }

  // A pointer leaves no focus ring, so the change has an outline of its own.
  await note.getByRole("link", { name: "Manylion y cynnyrch" }).click()
  const details = page.getByRole("region", { name: "Manylion y cynnyrch" })
  await expect(details).toBeFocused()
  await expect(details).toHaveCSS("outline-style", "solid")
  await expect(details).toHaveCSS(
    "outline-color",
    await tokenColour(page, "--link"),
  )
  expect(await scrollsSideways(page)).toBe(false)
  await expectNoAxeViolations(page, "light")
})

test("on a 320px screen in Welsh, the way through a comparison's changes stays on screen and hides nothing the keyboard reaches (STY-287 S4 to S6)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await useTheme(page, "light")
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(
    `./#/dhcw/roadmaps/nhs-wales-app/compare/${NHS_WALES_APP_DRAFT_SNAPSHOT}/${NHS_WALES_APP_PUBLISHED_SNAPSHOT}`,
  )
  const main = page.getByRole("main")
  await expect(
    main.getByRole("region", { name: "Review changes" }),
  ).toBeFocused()
  // The strip is a line taller in Welsh, and measured again for it.
  const languages = await openMenu(
    page.getByRole("button", { name: "Language English" }),
  )
  await languages.getByRole("menuitemradio", { name: "Cymraeg" }).click()
  await main.getByRole("button", { name: "Pwy a'u cadwodd a pham" }).click()
  await expect(main.getByText("O: Carys Evans")).toBeVisible()
  const readingBar = page.locator('[data-slot="reading-bar"]')
  const pinned = page.locator('[data-slot="reading-bar"][data-stuck="true"]')

  // The bar pins as it reaches its place under the strip, and both take what is kept clear.
  const scrollBarTo = (past: number) =>
    readingBar.evaluate((element, offset) => {
      const kept = Number.parseFloat(
        getComputedStyle(document.documentElement).scrollPaddingTop,
      )
      const foot = element.parentElement?.getBoundingClientRect().bottom ?? 0
      window.scrollBy({ top: foot - kept + offset, behavior: "instant" })
      return kept
    }, past)
  const strip = main.locator('[data-slot="paper-strip"][data-stuck="true"]')
  await scrollBarTo(-4)
  await expect(strip).toBeVisible()
  await expect(pinned).toHaveCount(0)
  const kept = await scrollBarTo(4)
  await expect(pinned).toBeVisible()
  const [pinnedStrip, pinnedBar] = await boxesOf(strip, pinned)
  expect(pinnedBar.y).toBe(pinnedStrip.bottom)
  expect(Math.abs(pinnedBar.bottom - kept)).toBeLessThanOrEqual(1)
  const next = pinned.getByRole("button", { name: "Y newid nesaf" })
  for (const control of [
    strip.getByRole("link", { name: "Yn ôl at y drafft a rennir" }),
    pinned.getByText("5 newid", { exact: true }),
    pinned.getByRole("button", { name: "Y newid blaenorol" }),
    next,
  ]) {
    await expect(control).toBeInViewport({ ratio: 1 })
  }

  // The count goes straight to each change stepped to, whatever the page glides past.
  const count = pinned.getByText(/^Newid \d o 5$/)
  await next.focus()
  await page.keyboard.press("Enter")
  await expect(count).toHaveText("Newid 1 o 5")
  const counts = await count.evaluateHandle((element) => {
    const seen: (string | null)[] = []
    new MutationObserver(() => {
      seen.push(element.textContent)
    }).observe(element, { characterData: true, subtree: true })
    return seen
  })
  const from = await page.evaluate(() => window.scrollY)
  for (let step = 2; step <= 4; step += 1) await page.keyboard.press("Enter")
  // One step back while the page still glides on.
  await page.waitForFunction((start) => window.scrollY > start + 50, from)
  await page.keyboard.press("Shift+Tab")
  await page.keyboard.press("Enter")
  const third = main.getByRole("article", {
    name: /Anfon neges at eich practis/,
  })
  const expectAtStart = (change: Locator) =>
    expect(async () => {
      const [bar, start] = await boxesOf(pinned, change)
      expect(start.y).toBeGreaterThanOrEqual(bar.bottom)
      expect(start.y).toBeLessThan(bar.bottom + 40)
    }).toPass()
  await expectAtStart(third)
  await expect(third).toHaveCSS("outline-style", "solid")
  expect(await counts.jsonValue()).toEqual([
    "Newid 2 o 5",
    "Newid 3 o 5",
    "Newid 4 o 5",
    "Newid 3 o 5",
  ])

  // With motion reduced it goes straight there. The reader then scrolls away, and the
  // count follows: Chromium drops a wheel turned during a glide.
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.keyboard.press("Tab")
  await expect(next).toBeFocused()
  await page.keyboard.press("Enter")
  const fourth = main.getByRole("article", {
    name: "Mynediad dirprwy i ofalwyr",
  })
  await expectAtStart(fourth)
  await expect(count).toHaveText("Newid 4 o 5")
  await page.mouse.move(160, 500)
  await page.mouse.wheel(0, -900)
  await expect(count).toHaveText("Newid 2 o 5")
  await expect(fourth).toHaveCSS("outline-style", "none")

  // Tabbing back up the page from its foot, nothing is reached under either bar.
  const reached = page.locator(":focus")
  /** Whether nothing is drawn over the top of what has focus. */
  const uncovered = () =>
    reached.evaluate((each) => {
      const { x, y, width } = each.getBoundingClientRect()
      return each.contains(document.elementFromPoint(x + width / 2, y + 2))
    })
  await page.getByRole("contentinfo").getByRole("link").first().focus()
  // Whether or not the bar is pinned by then.
  const lastOnBar = readingBar.getByRole("button", { name: "Y newid nesaf" })
  for (let stop = 0; stop < 20; stop += 1) {
    await page.keyboard.press("Shift+Tab")
    await expect(reached).toBeInViewport({ ratio: 1 })
    await expect.poll(uncovered).toBe(true)
    if (await lastOnBar.evaluate((each) => each === document.activeElement))
      break
  }
  await expect(lastOnBar).toBeFocused()

  // Nor through the bar and on up, though what is above it scrolled away.
  for (const name of [
    "Y newid blaenorol",
    "Golwg: Wedi'u marcio",
    "Dangos y crynodeb llawn",
    "Cymharu â…",
    "Cyhoeddi'r drafft hwn…",
    "Pwy a'u cadwodd a pham",
    "Newidiadau",
  ]) {
    await page.keyboard.press("Shift+Tab")
    await expect(reached).toHaveAccessibleName(name)
    await expect(reached).toBeInViewport({ ratio: 1 })
    await expect.poll(uncovered).toBe(true)
  }
})

/** Opens the NHS Wales App's comparison in **Before and after**, at `size`. */
async function openBeforeAndAfter(
  page: Page,
  size: { width: number; height: number },
) {
  await page.addInitScript(() => {
    localStorage.setItem("roadmaps.comparison.view", "before-and-after")
  })
  await page.setViewportSize(size)
  await page.goto(
    `./#/dhcw/roadmaps/nhs-wales-app/compare/${NHS_WALES_APP_DRAFT_SNAPSHOT}/${NHS_WALES_APP_PUBLISHED_SNAPSHOT}`,
  )
}

/** Chooses `name` from the comparison's **View** menu, in Welsh, by keyboard. */
async function chooseFromView(page: Page, name: string) {
  await page.getByRole("button", { name: /^Golwg: / }).press("Enter")
  const menu = page.getByRole("menu")
  await expect(menu.getByRole("menuitemradio").first()).toBeFocused()
  const choice = menu
    .getByRole("menuitemradio", { name })
    .or(menu.getByRole("menuitem", { name }))
  await choice.press("Enter")
  await expect(menu).toBeHidden()
}

test("a Welsh comparison keeps its change in view, and the keyboard's place, as it goes side by side and back, by the View menu or the window's width (STY-280 S1, S2, S6, S8)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  await useLanguage(page, "cy")
  // The narrowest screen with room for two cards.
  const wide = { width: 768, height: 640 }
  await page.setViewportSize(wide)
  await page.goto(
    `./#/dhcw/roadmaps/nhs-wales-app/compare/${NHS_WALES_APP_DRAFT_SNAPSHOT}/${NHS_WALES_APP_PUBLISHED_SNAPSHOT}`,
  )
  const main = page.getByRole("main")
  const pinned = page.locator('[data-slot="reading-bar"][data-stuck="true"]')
  const third = main.getByRole("article", {
    name: /Anfon neges at eich practis/,
  })
  const older = third.getByRole("group", { name: "Fersiwn hŷn" })
  const second = main.getByRole("article", {
    name: "Trefnu apwyntiadau meddyg teulu",
  })
  /** A change is the one counted, its start just under the reading bar. */
  const expectAt = (change: Locator, count: string) =>
    expect(async () => {
      const [bar, start] = await boxesOf(pinned, change)
      expect(start.y).toBeGreaterThanOrEqual(bar.bottom)
      expect(start.y).toBeLessThan(bar.bottom + 40)
      await expect(pinned.getByText(count, { exact: true })).toBeVisible()
    }).toPass()
  const expectAtThird = () => expectAt(third, "Newid 3 o 5")

  const next = main.getByRole("button", { name: "Y newid nesaf" })
  await next.click()
  await next.click()
  await next.click()
  await expectAtThird()

  await chooseFromView(page, "Cyn ac ar ôl")
  await expect(older).toBeVisible()
  await expectAtThird()
  await expect(
    pinned.getByRole("button", { name: "Golwg: Cyn ac ar ôl" }),
  ).toBeFocused()
  const [before, after] = await boxesOf(
    older,
    third.getByRole("group", { name: "Fersiwn fwy newydd" }),
  )
  expect(before.right).toBeLessThan(after.x)
  expect(after.y).toBe(before.y)
  expect(await scrollsSideways(page)).toBe(false)

  // Panels above it open and close without moving it.
  for (const name of [
    "Dangos beth sydd yr un fath",
    "Cuddio beth sydd yr un fath",
  ]) {
    await chooseFromView(page, name)
    await expectAtThird()
  }

  // Its History is drawn again in the other layout, under the open panel and with focus.
  const history = third.getByRole("button", { name: /^Hanes / })
  await history.click()
  const panel = page.getByRole("dialog")
  await expect(panel).toBeVisible()
  await page.setViewportSize({ width: 320, height: 640 })
  await expect(older).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(panel).toBeHidden()
  await expect(history).toBeFocused()
  await expectAtThird()
  expect(await scrollsSideways(page)).toBe(false)

  await page.setViewportSize(wide)
  await expect(older).toBeVisible()
  await expect(history).toBeFocused()
  await expectAtThird()

  // So is the change the reader scrolled on into, rather than one stepped to: in a window
  // too short for the bar to stay pinned, then in a narrower one.
  const scrollOn = async () => {
    await page.mouse.move(wide.width / 2, wide.height - 100)
    await page.mouse.wheel(0, 60)
    await expect(async () => {
      const [bar, start] = await boxesOf(pinned, third)
      expect(start.y).toBeLessThan(bar.bottom - 20)
    }).toPass()
  }
  await scrollOn()
  await page.setViewportSize({ width: wide.width, height: 480 })
  await expect(pinned).toHaveCount(0)
  await expect(third).toBeInViewport()
  await expect(main.getByText("Newid 3 o 5", { exact: true })).toBeVisible()
  await page.setViewportSize(wide)
  await expectAtThird()
  await scrollOn()
  await page.setViewportSize({ width: 320, height: 700 })
  await expect(older).toHaveCount(0)
  await expectAtThird()

  // The keyboard's place in the card after stays on screen, with the change before it.
  await main.getByRole("button", { name: "Y newid blaenorol" }).click()
  await expectAt(second, "Newid 2 o 5")
  await history.focus()
  await expect(history).toBeInViewport({ ratio: 1 })
  await page.setViewportSize(wide)
  await expect(older).toBeVisible()
  await expect(history).toBeFocused()
  await expect(history).toBeInViewport({ ratio: 1 })
  await expect(pinned.getByText("Newid 2 o 5", { exact: true })).toBeVisible()
  const [bar, counted] = await boxesOf(pinned, second)
  expect(counted.bottom).toBeGreaterThan(bar.bottom)

  // One the reader scrolled away from doesn't take them back to it.
  const left = main.getByRole("button", { name: /^Hanes Share data/ })
  await left.focus()
  await third.evaluate((change) => {
    change.scrollIntoView()
  })
  await expect(left).not.toBeInViewport()
  await expectAtThird()
  await page.setViewportSize({ width: 320, height: 640 })
  await expect(older).toHaveCount(0)
  await expect(left).toBeFocused()
  await expectAtThird()
  await page.setViewportSize(wide)
  await expect(older).toBeVisible()

  await chooseFromView(page, "Wedi'u marcio")
  await expect(older).toHaveCount(0)
  await expectAtThird()
  // A new width can move it far without changing the layout.
  await page.setViewportSize({ width: 320, height: 640 })
  await expectAtThird()
})

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" })

  test("a step through a comparison still ends at its change where the window's size changes on the way or after (STY-280 S6)", async ({
    page,
    api,
  }) => {
    api.signIn()
    api.draftAhead("nhs-wales-app")
    await openBeforeAndAfter(page, { width: 820, height: 640 })
    const main = page.getByRole("main")
    const pinned = page.locator('[data-slot="reading-bar"][data-stuck="true"]')
    // Within one layout, then into the other.
    for (const { width, count, change } of [
      {
        width: 800,
        count: "Change 1 of 5",
        change: main.getByRole("region", { name: "Product details" }),
      },
      {
        width: 390,
        count: "Change 2 of 5",
        change: main.getByRole("article", { name: "Book GP appointments" }),
      },
    ]) {
      const next = main.getByRole("button", { name: "Next change" })
      await next.scrollIntoViewIfNeeded()
      const from = await page.evaluate(() => window.scrollY)
      await next.click()
      await page.waitForFunction((y) => window.scrollY !== y, from)
      await page.setViewportSize({ width, height: 640 })
      await expect(async () => {
        const [bar, start] = await boxesOf(pinned, change)
        expect(start.y).toBeGreaterThanOrEqual(bar.bottom)
        expect(start.y).toBeLessThan(bar.bottom + 40)
      }).toPass()
      await expect(pinned.getByText(count, { exact: true })).toBeVisible()
    }

    // The last change can't reach the bar, so a shorter window could leave it below.
    await page.setViewportSize({ width: 1600, height: 1440 })
    for (const at of [3, 4, 5]) {
      await main.getByRole("button", { name: "Next change" }).click()
      await expect(
        main.getByText(`Change ${String(at)} of 5`, { exact: true }),
      ).toBeVisible()
    }
    const last = main.getByRole("article", {
      name: "Share data from wearable devices",
    })
    await expect(last).toBeInViewport({ ratio: 1 })
    await page.setViewportSize({ width: 1540, height: 540 })
    await expect(last).toBeInViewport({ ratio: 1 })
  })
})

test("on a 320px screen in Welsh, a comparison's cards turn by keyboard and by mouse, with nothing on them moving (STY-290 S4 to S6, S8)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  await page.clock.install()
  await useLanguage(page, "cy")
  await openBeforeAndAfter(page, { width: 320, height: 640 })
  const main = page.getByRole("main")
  const readingBar = page.locator('[data-slot="reading-bar"]')
  const card = main.getByRole("article", {
    name: "Trefnu apwyntiadau meddyg teulu",
  })
  const older = card.getByRole("button", { name: /^Dangos yr un hŷn/ })
  const newer = card.getByRole("button", { name: /^Dangos yr un fwy newydd/ })

  // Every stop is clear of the bar, and each card has two: turning it, and History.
  await main.getByRole("button", { name: "Y newid nesaf" }).focus()
  const reached = page.locator(":focus")
  for (const name of [
    /^Dangos yr un hŷn o fanylion y cynnyrch$/,
    /^Hanes manylion y cynnyrch$/,
    /eitem yr un fath$/,
    /^Dangos yr un hŷn o Trefnu apwyntiadau meddyg teulu$/,
    /^Hanes Trefnu apwyntiadau meddyg teulu$/,
    /^Hanes Anfon neges at eich practis$/,
  ]) {
    await page.keyboard.press("Tab")
    await expect(reached).toHaveAccessibleName(name)
    await expect(reached).toBeInViewport({ ratio: 1 })
    const [bar, stop] = await boxesOf(readingBar, reached)
    expect(stop.y).toBeGreaterThanOrEqual(bar.bottom)
  }

  // History is in the corner of each, whether or not it turns, whatever wraps beside it.
  for (const name of [
    "Trefnu apwyntiadau meddyg teulu",
    "Anfon neges at eich practis",
  ]) {
    const each = main.getByRole("article", { name })
    const [box, history] = await boxesOf(
      each,
      each.getByRole("button", { name: /^Hanes / }),
    )
    expect(history.y - box.y).toBeLessThan(16)
    expect(box.right - history.right).toBeLessThan(16)
  }

  await older.focus()
  const parts = [
    card,
    card.getByRole("heading"),
    ...(await card.locator("dt").all()),
  ]
  const newerSide = await boxesOf(...parts)
  await page.keyboard.press("Enter")
  await expect(newer).toBeFocused()
  await expect(card.getByText("Fersiwn hŷn").first()).toBeVisible()
  await expect(
    card.getByText("Fersiwn fwy newydd", { exact: true }),
  ).toBeHidden()
  expect(await boxesOf(...parts)).toEqual(newerSide)
  expect(await scrollsSideways(page)).toBe(false)

  // Selecting words, by a drag or a double click, leaves it as it is. A click turns it.
  const words = card.locator("dd").first()
  const [line] = await boxesOf(words)
  const selected = () =>
    page.evaluate(() => document.getSelection()?.toString().trim() ?? "")
  /** A click turns a card only once it can't be the first of two. */
  const expectNotTurned = async () => {
    await page.clock.fastForward(1000)
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          requestAnimationFrame(resolve)
        }),
    )
    await expect(newer).toBeVisible()
  }
  await page.mouse.move(line.x + 4, line.y + 8)
  await page.mouse.down()
  await page.mouse.move(line.x + 120, line.y + 8, { steps: 4 })
  await page.mouse.up()
  expect(await selected()).not.toBe("")
  await expectNotTurned()
  await words.dblclick({ position: { x: 10, y: 8 } })
  expect(await selected()).toBe("See")
  await expectNotTurned()
  await card.getByRole("heading").click()
  await expect(older).toBeVisible()
})

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true })

  test("with motion, a comparison's card turns for a tap, and stays as it is if turned back on the way, leaving the page where it was (STY-290 S4, S5)", async ({
    page,
    api,
  }) => {
    api.signIn()
    api.draftAhead("nhs-wales-app")
    await openBeforeAndAfter(page, { width: 375, height: 812 })
    const main = page.getByRole("main")
    const next = main.getByRole("button", { name: "Next change" })
    await next.click()
    await next.click()
    const card = main.getByRole("article", { name: "Book GP appointments" })
    const count = main.getByText("Change 2 of 5", { exact: true })
    const pinned = page.locator('[data-slot="reading-bar"][data-stuck="true"]')
    await expect(count).toBeVisible()
    await expect(async () => {
      const [bar, start] = await boxesOf(pinned, card)
      expect(start.y).toBeGreaterThanOrEqual(bar.bottom)
      expect(start.y).toBeLessThan(bar.bottom + 40)
    }).toPass()
    await page.emulateMedia({ reducedMotion: "no-preference" })
    const scrolled = await page.evaluate(() => window.scrollY)
    const older = card.getByRole("button", { name: /^Show older/ })
    const newer = card.getByRole("button", { name: /^Show newer/ })
    const flat = () =>
      expect
        .poll(() =>
          card.evaluate((each) => each.getAnimations({ subtree: true }).length),
        )
        .toBe(0)

    await card.getByRole("heading").tap()
    await expect(newer).toBeVisible()
    await flat()
    await newer.evaluate((button: HTMLElement) => {
      button.click()
      button.click()
    })
    await flat()
    await expect(newer).toBeVisible()
    await newer.tap()
    await expect(older).toBeVisible()
    await flat()
    await expect(count).toBeVisible()
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolled)
    expect(await scrollsSideways(page)).toBe(false)
  })
})

test("on a 320px screen in Welsh, two saved versions are chosen by keyboard, from the menu and from Version history (STY-286 S9)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  api.moreSnapshots(10)
  await useLanguage(page, "cy")
  await useTheme(page, "light")
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(
    `./#/dhcw/roadmaps/nhs-wales-app/snapshots/${NHS_WALES_APP_EARLIER_SNAPSHOT}`,
  )
  const main = page.getByRole("main")
  await expect(
    main.getByRole("region", { name: "Fersiwn gynharach" }),
  ).toBeFocused()
  const trigger = main.getByRole("button", { name: "Cymharu â…" })
  await trigger.focus()
  await page.keyboard.press("Enter")

  // Focus starts on the first version, even though it was still being read.
  const items = page.getByRole("menuitem")
  await expect(items).toHaveCount(4)
  for (let at = 0; at < 4; at += 1) {
    await expect(items.nth(at)).toBeFocused()
    await expect(items.nth(at)).toBeInViewport({ ratio: 1 })
    if (at < 3) await page.keyboard.press("ArrowDown")
  }
  expect(await scrollsSideways(page)).toBe(false)
  await expectNoAxeViolations(page, "light")

  await page.keyboard.press("Enter")
  const panel = page.getByRole("dialog", { name: "Hanes fersiynau" })
  const chosen = panel
    .getByRole("listitem")
    .filter({ hasText: "Wedi'i dewis yn barod" })
  await expect(chosen.locator("strong")).toBeFocused()
  await expect(chosen.locator("strong")).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)
  await page.keyboard.press("Escape")
  await expect(trigger).toBeFocused()

  // Read afresh, so the first item is the message until the versions are in.
  await page.keyboard.press("Enter")
  await expect(items).toHaveCount(4)
  await expect(items.first()).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(
    main.getByRole("region", { name: "Cymharu fersiynau" }),
  ).toBeFocused()
  expect(await scrollsSideways(page)).toBe(false)
})

test("on a 320px screen in Welsh, an item's history is read and paged by keyboard, from a card and a compact row, and the product details' opens from their foot (STY-282 S1, S4, S6, S7, STY-289 S8)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  api.moreSnapshots(22)
  await useLanguage(page, "cy")
  await useTheme(page, "light")
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(
    `./#/dhcw/roadmaps/nhs-wales-app/snapshots/${NHS_WALES_APP_PUBLISHED_SNAPSHOT}`,
  )
  const main = page.getByRole("main")
  await expect(
    main.getByRole("region", { name: "Fersiwn a gyhoeddwyd" }),
  ).toBeFocused()
  const history = main.getByRole("button", {
    name: "Hanes Trefnu apwyntiadau meddyg teulu",
  })
  await history.focus()
  const scrolled = await page.evaluate(() => window.scrollY)
  expect(scrolled).toBeGreaterThan(0)
  expect(await scrollsSideways(page)).toBe(false)
  await page.keyboard.press("Enter")

  const panel = page.getByRole("dialog", { name: "Hanes yr eitem" })
  await expect(
    panel.getByRole("heading", { name: "Hanes yr eitem" }),
  ).toBeFocused()
  await expect(panel.getByText("Dim newid i'r eitem hon.")).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
  expect(
    await panel.evaluate(
      ({ scrollWidth, clientWidth }) => scrollWidth > clientWidth,
    ),
  ).toBe(false)
  await expectNoAxeViolations(page, "light")

  // The sheet scrolls as one, and older saves join its list below what is being read.
  const scrollTop = () => panel.evaluate((sheet) => sheet.scrollTop)
  const loadOlder = panel.getByRole("button", { name: "Llwytho fersiynau hŷn" })
  await loadOlder.focus()
  const before = await scrollTop()
  expect(before).toBeGreaterThan(0)
  await page.keyboard.press("Enter")
  // The first save added is where the button was, which is now out of view.
  const dates = panel.getByRole("list", { name: "Fersiynau a gadwyd" })
  await expect(dates.locator("strong, a").nth(11)).toBeFocused()
  await expect(panel.locator(":focus")).toBeInViewport({ ratio: 1 })
  expect(await scrollTop()).toBe(before)
  expect(
    await panel.evaluate(
      ({ scrollWidth, clientWidth }) => scrollWidth > clientWidth,
    ),
  ).toBe(false)

  await page.keyboard.press("Escape")
  await expect(panel).toBeHidden()
  await expect(history).toBeFocused()
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled)

  await main
    .getByRole("button", { name: "Manylion y cynnyrch", exact: true })
    .press("Enter")
  await expectHistoryOverPage(
    page,
    main.getByRole("button", { name: "Hanes manylion y cynnyrch" }),
    ["Wrthi'n gweld", "Crëwyd y map trywydd"],
  )

  // In Compact, the row it is on stays shut.
  await page.evaluate(() => {
    localStorage.setItem("roadmaps.items.view", "compact")
  })
  await page.reload()
  await expect(history).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
  await history.click()
  await expect(panel).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(history).toBeFocused()
  const row = main.getByRole("button", {
    name: /gweddill Trefnu apwyntiadau meddyg teulu$/,
  })
  await expect(row).toHaveAttribute("aria-expanded", "false")
  // A press on its title, under the row's stretched button, opens it.
  await main
    .getByRole("heading", { name: "Trefnu apwyntiadau meddyg teulu" })
    .click({ force: true })
  await expect(row).toHaveAttribute("aria-expanded", "true")
})

test("on a 320px screen in Welsh, focus stays in view as saves load, fail, then load, unless scrolled away from (STY-282 S4, S5)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  api.moreSnapshots(32)
  await useLanguage(page, "cy")
  await useTheme(page, "light")
  await page.setViewportSize({ width: 320, height: 640 })
  const held: Route[] = []
  await page.route("**/items/*/history*", (route) => {
    held.push(route)
  })
  const answer = async (how: (route: Route) => Promise<void>) => {
    await expect.poll(() => held.length).toBe(1)
    const [route] = held.splice(0)
    if (route) await how(route)
  }
  await page.goto(
    `./#/dhcw/roadmaps/nhs-wales-app/snapshots/${NHS_WALES_APP_PUBLISHED_SNAPSHOT}`,
  )
  await page
    .getByRole("main")
    .getByRole("button", { name: "Hanes Trefnu apwyntiadau meddyg teulu" })
    .click()
  const panel = page.getByRole("dialog", { name: "Hanes yr eitem" })
  const older = panel.getByRole("button", { name: "Llwytho fersiynau hŷn" })
  const done = panel.getByRole("button", { name: "Wedi gorffen" })
  const dates = panel
    .getByRole("list", { name: "Fersiynau a gadwyd" })
    .locator("strong, a")

  // Already on the footer, which the first saves push down.
  await expect(
    panel.getByRole("heading", { name: "Hanes yr eitem" }),
  ).toBeFocused()
  await done.focus()
  await answer((route) => route.fallback())
  await expect(older).toBeAttached()
  await expect(done).toBeFocused()
  await expect(done).toBeInViewport({ ratio: 1 })

  await older.press("Enter")
  // It is tried twice more before it fails.
  for (let tries = 0; tries < 3; tries++) {
    await answer((route) => route.abort())
  }
  const retry = panel.getByRole("button", { name: "Ceisio eto" })
  await expect(retry).toBeFocused()
  await expect(retry).toBeInViewport({ ratio: 1 })

  // Moved on to the footer, which the saves push down.
  await retry.press("Enter")
  await page.keyboard.press("Tab")
  await expect(done).toBeFocused()
  const listed = await dates.count()
  await answer((route) => route.fallback())
  await expect(dates.nth(listed)).toBeAttached()
  await expect(done).toBeFocused()
  await expect(done).toBeInViewport({ ratio: 1 })

  // Scrolled back up to read, while focus waits on the button.
  await older.press("Enter")
  await expect.poll(() => held.length).toBe(1)
  await panel.evaluate((sheet) => {
    sheet.scrollTop = 0
  })
  await expect(dates.first()).toBeInViewport()
  await answer((route) => route.fallback())
  await expect(dates.nth(listed + 10)).toBeFocused()
  expect(await panel.evaluate(({ scrollTop }) => scrollTop)).toBe(0)
})

test("on a phone, focus goes to why older saves can't load, and to the way to sign in again (STY-282 S5)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  api.moreSnapshots(12)
  await useTheme(page, "light")
  await page.setViewportSize({ width: 320, height: 640 })
  let status = 400
  await page.route("**/items/*/history?*beforeRevision=*", (route) =>
    route.fulfill({ status, json: {} }),
  )
  await page.goto(
    `./#/dhcw/roadmaps/nhs-wales-app/snapshots/${NHS_WALES_APP_PUBLISHED_SNAPSHOT}`,
  )
  const history = page
    .getByRole("main")
    .getByRole("button", { name: "History of Book GP appointments" })
  await history.click()
  const panel = page.getByRole("dialog", { name: "Item history" })
  const older = panel.getByRole("button", { name: "Load older versions" })
  const focused = panel.locator(":focus")

  // Nothing to press.
  await older.press("Enter")
  await expect(focused).toContainText("Couldn't load older versions")
  await expect(focused).toBeInViewport({ ratio: 1 })
  await page.keyboard.press("Escape")
  await expect(history).toBeFocused()

  status = 401
  await history.click()
  await older.press("Enter")
  await expect(panel.getByRole("link", { name: "Sign in again" })).toBeFocused()
  await expect(focused).toBeInViewport({ ratio: 1 })
  await expectNoAxeViolations(page, "light")
})

test("an item's one save, with no link to reach, is scrolled by keyboard in larger text (STY-282 S6)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  await useTheme(page, "light")
  await page.setViewportSize({ width: 800, height: 500 })
  await page.goto(
    `./#/dhcw/roadmaps/nhs-wales-app/snapshots/${NHS_WALES_APP_DRAFT_SNAPSHOT}`,
  )
  await page.addStyleTag({ content: "html { font-size: 200% }" })
  await page
    .getByRole("main")
    .getByRole("button", { name: "History of Share data from wearable" })
    .click()
  const panel = page.getByRole("dialog", { name: "Item history" })
  await expect(panel.getByText("Added to Later")).toBeAttached()
  await expect(
    panel.getByRole("heading", { name: "Item history" }),
  ).toBeFocused()

  const body = panel.getByRole("region", { name: "Item history" }).last()
  await body.press("ArrowDown")
  await expect(body).toBeFocused()
  expect(await indicatorOf(body, await focusColours(page))).toBe("ring")
  await expect
    .poll(() => body.evaluate(({ scrollTop }) => scrollTop))
    .toBeGreaterThan(0)
  await expectNoAxeViolations(page, "light")
})

test("on a phone in Welsh, the organisation's tags fit, narrow and are added by keyboard (STY-253 S2)", async ({
  page,
  api,
}) => {
  api.signIn()
  await useLanguage(page, "cy")
  await useTheme(page, "light")
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
  const dialog = await openEditItemDialog(
    page,
    "Mynediad dirprwy i ofalwyr",
    "cy",
  )
  await dialog.getByRole("button", { name: "Newid tagiau" }).click()
  const others = dialog.getByRole("list", {
    name: "Tagiau eraill sy'n cael eu defnyddio",
  })
  await expect(others.getByRole("button")).toHaveCount(10)
  await expectNoAxeViolations(page, "light")
  expect(await scrollsSideways(page)).toBe(false)

  const add = dialog.getByRole("textbox", { name: "Ychwanegu tag" })
  await add.fill("vacc")
  const offer = others.getByRole("button", { name: "Ychwanegu Vaccinations" })
  await expect(others.getByRole("button")).toHaveCount(1)
  // Past the field's own Add, to the offer.
  await page.keyboard.press("Tab")
  await page.keyboard.press("Tab")
  await expect(offer).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(add).toBeFocused()
  await expect(add).toHaveValue("")

  // Found by its Welsh name, which shows in its button (STY-317 S4).
  await add.fill("diogelwch")
  await expect(
    dialog.getByRole("button", {
      name: /Patient safety \(Diogelwch cleifion\)/,
    }),
  ).toBeVisible()
  await expectNoAxeViolations(page, "light")
  expect(await scrollsSideways(page)).toBe(false)
})
