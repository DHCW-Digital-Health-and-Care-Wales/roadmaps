import { boxesOf, scrollsSideways } from "../fixtures/layout"
import { expectNoAxeViolations } from "../fixtures/axe"
import { escapeFrom } from "../fixtures/keyboard"
import {
  useLanguage,
  THEMES,
  useTheme,
  indicatorOf,
  focusColours,
  tokenColour,
} from "../fixtures/look"
import { BETHAN } from "./fixtures/fake-api"
import { expect, test } from "./fixtures/test"

// The tenant's Members directory (STY-178): what jsdom cannot see, the folded rail's
// tooltip and focus moving to the page, the table and the phone's cards reflowing in
// Welsh, and the phone's navigation drawer. Its rows, states and copy are held by the
// page tests (`members-page.test.tsx`).

test.use({ reducedMotion: "reduce" })

test("the folded rail names Members in a tooltip, and its link moves focus to the page", async ({
  page,
  api,
}) => {
  api.signIn()
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto("./#/dhcw/families")
  await page.getByRole("button", { name: "Fold the navigation" }).click()
  const navigation = page.getByRole("navigation", { name: "Roadmaps" })
  const members = navigation.getByRole("link", { name: "Members" })

  await members.hover()
  await expect(page.locator("[data-slot=tooltip-content]")).toHaveText(
    "Members",
  )
  await members.focus()
  await page.keyboard.press("Enter")

  await expect(page).toHaveURL(/#\/dhcw\/members$/)
  await expect(
    page.getByRole("heading", { level: 1, name: "Members" }),
  ).toBeVisible()
  await expect(page.getByRole("main")).toBeFocused()
  await expect(members).toHaveAttribute("aria-current", "page")
})

test("an Admin's table of members, all of a member's roadmaps shown, fits beside the navigation at 1280px, in Welsh", async ({
  page,
  api,
}) => {
  api.signIn(BETHAN)
  api.addUnassignedLead()
  api.moreRoadmaps(3)
  await useLanguage(page, "cy")
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto("./#/dhcw/members")

  const table = page.getByRole("main").getByRole("table", { name: "Aelodau" })
  await expect(table.getByRole("row")).toHaveCount(6)
  await expect(
    table.getByRole("columnheader", { name: "Mapiau trywydd a neilltuwyd" }),
  ).toBeVisible()
  await expect(
    table.getByRole("columnheader", { name: "Mewngofnodi diwethaf" }),
  ).toBeVisible()
  await table
    .getByRole("button", {
      name: "Dangos pob un o'r 5: mapiau trywydd Carys Evans",
    })
    .click()
  await expect(
    table.getByRole("link", { name: "Clinical service 3" }),
  ).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
})

test("a phone reaches Members from its navigation drawer, listing an Admin's cards and a member's roadmaps in Welsh at 375px", async ({
  page,
  api,
}) => {
  api.signIn(BETHAN)
  api.addUnassignedLead()
  // One unbroken word wider than a card, as a compound product name can be.
  api.moreRoadmaps(3, "NationalLaboratoryInformationManagementSystem")
  await useLanguage(page, "cy")
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto("./#/dhcw/")

  await page.getByRole("button", { name: "Dewislen" }).click()
  await page.getByRole("dialog").getByRole("link", { name: "Aelodau" }).click()

  await expect(page.getByRole("dialog")).toBeHidden()
  const cards = page
    .getByRole("main")
    .getByRole("list", { name: "Aelodau" })
    .getByRole("listitem")
    .filter({ has: page.getByText("Mapiau trywydd a neilltuwyd") })
  await expect(cards).toHaveCount(5)
  await expect(cards.first()).toContainText(
    "bethan.hughes@example.test +1 arall",
  )
  await expect(cards.last()).toContainText(
    "Mapiau trywydd a neilltuwydDdim yn arwain unrhyw fapiau trywydd eto",
  )
  // Gareth Davies leads a single short roadmap ("Ap GIG Cymru"), which would sit beside
  // the label under a side-by-side flex-wrap layout; checking his card guards stacking.
  const garethCard = cards.filter({ hasText: "Gareth Davies" })
  const [labelBox, firstRoadmapBox] = await boxesOf(
    garethCard.getByRole("term"),
    garethCard.getByRole("link").first(),
  )
  expect(firstRoadmapBox.y).toBeGreaterThanOrEqual(labelBox.bottom)
  await cards
    .getByRole("button", {
      name: "Dangos pob un o'r 5: mapiau trywydd Carys Evans",
    })
    .click()
  await expect(
    cards.getByRole("link", {
      name: "NationalLaboratoryInformationManagementSystem 3",
    }),
  ).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
  await expectNoAxeViolations(page, "light")
})

// DEF-071: the Show all / Show fewer toggle renders as a subtle neutral button with a
// rotating chevron and focus-fill, distinct from the underlined blue roadmap links above.
// Run once in light: `subtle` has no `dark:` overrides, and dark-theme contrast is held
// by `src/styles/contrast.test.ts` and the light/dark axe scans in `accessibility.spec.ts`.
test("the assigned-roadmaps Show all / Show fewer toggle looks like a subtle button rather than a roadmap link (DEF-071)", async ({
  page,
  api,
}) => {
  api.signIn(BETHAN)
  api.invitations = []
  api.moreRoadmaps(3)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto("./#/dhcw/members")

  const main = page.getByRole("main")
  const secondary = await tokenColour(page, "--secondary")
  const secondaryForeground = await tokenColour(page, "--secondary-foreground")
  const linkColour = await tokenColour(page, "--link")
  const colours = await focusColours(page)

  const lastShownLink = main.getByRole("link", { name: "Clinical service 3" })
  const showAll = main.getByRole("button", {
    name: "Show all 5 roadmaps for Carys Evans",
  })
  await expect(showAll).toBeVisible()

  const linkStyle = await lastShownLink.evaluate((el) => {
    const style = getComputedStyle(el)
    return {
      color: style.color,
      decoration: style.textDecorationLine,
    }
  })
  expect(linkStyle).toEqual({ color: linkColour, decoration: "underline" })

  const collapsedStyle = await showAll.evaluate((el) => {
    const style = getComputedStyle(el)
    const icon = el.querySelector('svg[aria-hidden="true"]')
    return {
      backgroundColor: style.backgroundColor,
      color: style.color,
      decoration: style.textDecorationLine,
      hasIcon: icon !== null,
      iconRotate: icon ? getComputedStyle(icon).rotate : null,
    }
  })
  expect(collapsedStyle).toEqual({
    backgroundColor: secondary,
    color: secondaryForeground,
    decoration: "none",
    hasIcon: true,
    iconRotate: "none",
  })

  // Keyboard Tab onto the toggle shows DHCW's button focus-fill, not focus-link.
  await lastShownLink.focus()
  await page.keyboard.press("Tab")
  await expect(showAll).toBeFocused()
  await expect.poll(() => indicatorOf(showAll, colours)).toBe("fill")

  // Pressing Enter expands to Show fewer, keeps focus-fill, and rotates the chevron.
  await page.keyboard.press("Enter")
  const showFewer = main.getByRole("button", {
    name: "Show fewer roadmaps for Carys Evans",
  })
  await expect(showFewer).toBeFocused()
  await expect.poll(() => indicatorOf(showFewer, colours)).toBe("fill")

  // Blur to verify resting styles of Show fewer and rotated chevron.
  await page.keyboard.press("Tab")
  await expect(showFewer).not.toBeFocused()
  const expandedStyle = await showFewer.evaluate((el) => {
    const style = getComputedStyle(el)
    const icon = el.querySelector('svg[aria-hidden="true"]')
    return {
      backgroundColor: style.backgroundColor,
      color: style.color,
      decoration: style.textDecorationLine,
      iconRotate: icon ? getComputedStyle(icon).rotate : null,
    }
  })
  expect(expandedStyle).toEqual({
    backgroundColor: secondary,
    color: secondaryForeground,
    decoration: "none",
    iconRotate: "180deg",
  })
})

for (const theme of THEMES) {
  test(`pending, expired and platform invitations, confirmation and Invite pass axe in ${theme}`, async ({
    page,
    api,
  }) => {
    api.signIn(BETHAN)
    await useTheme(page, theme)
    await page.goto("./#/dhcw/members")
    const list = page.getByRole("region", { name: "Pending invitations (3)" })
    await expect(list.getByText("Expired", { exact: true })).toBeVisible()
    await expect(list.getByText(/Issued by a platform/)).toBeVisible()
    await expectNoAxeViolations(page, theme)
    const active = list.getByRole("button", { name: /Re-invite sian/ })
    await active.click()
    const question = page.getByRole("alertdialog")
    await expect(question.getByRole("button", { name: "Cancel" })).toBeFocused()
    await expectNoAxeViolations(page, theme)
    await escapeFrom(question)
    await expect(active).toBeFocused()
    const invite = page.getByRole("button", { name: "Invite a member" })
    await invite.press("Enter")
    const panel = page.getByRole("dialog")
    const email = panel.getByRole("textbox")
    await expect(email).toBeFocused()
    await email.press("Tab")
    const selected = panel.getByRole("radio", { checked: true })
    await expect(selected).toBeFocused()
    expect(await indicatorOf(selected, await focusColours(page), 1)).toBe(
      "ring",
    )
    await expectNoAxeViolations(page, theme)
    await escapeFrom(panel)
    await expect(invite).toBeFocused()
  })
  test(`an invitation load failure and a confirmed empty list pass axe in ${theme}`, async ({
    page,
    api,
  }) => {
    api.signIn(BETHAN)
    api.invitations = []
    await useTheme(page, theme)
    await page.route("**/dhcw/invitations", (route) =>
      route.fulfill({ status: 400 }),
    )
    await page.goto("./#/dhcw/members")
    const main = page.getByRole("main")
    await expect(
      main.getByText("Couldn't load pending invitations"),
    ).toBeVisible()
    await expect(main).not.toContainText("No pending invitations")
    await expectNoAxeViolations(page, theme)
    await page.unroute("**/dhcw/invitations")
    await main.getByRole("button", { name: "Try again" }).click()
    await expect(main).toContainText("No pending invitations")
    await expectNoAxeViolations(page, theme)
  })
}

test("the Welsh invitation list, confirmation and role cards reflow at 375px", async ({
  page,
  api,
}) => {
  api.signIn(BETHAN)
  await useLanguage(page, "cy")
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto("./#/dhcw/members")
  const active = page.getByRole("button", { name: /Ailwahodd sian/ })
  await expect(active).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
  await active.click()
  const question = page.getByRole("alertdialog")
  await expect(question).toBeVisible()
  expect(await question.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    false,
  )
  await escapeFrom(question)
  await page.getByRole("button", { name: "Gwahodd aelod" }).click()
  const panel = page.getByRole("dialog")
  await expect(panel.getByRole("radio")).toHaveCount(3)
  await panel.getByRole("button", { name: "Creu dolen wahoddiad" }).click()
  await expect(panel.getByRole("textbox")).toHaveAttribute(
    "aria-invalid",
    "true",
  )
  expect(await panel.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    false,
  )
})

// Managing members (STY-113): the Manage panel's focus, the sole-Admin guard, a role
// change's warnings, and the Remove and Revoke questions, in both themes and in Welsh
// at 375px. FakeApi serves no write, so each question is opened and left; the writes'
// round trips run against the real API (`full-stack/members.spec.ts`), and their
// outcomes are held by `members-page-changes.test.tsx`.

for (const theme of THEMES) {
  test(`the Manage panel, its sole-Admin guard and warnings, and the Remove and Revoke questions pass axe in ${theme}`, async ({
    page,
    api,
  }) => {
    api.signIn(BETHAN)
    await useTheme(page, theme)
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto("./#/dhcw/members")
    const main = page.getByRole("main")
    const invitations = page.getByRole("region", {
      name: "Pending invitations (3)",
    })
    await expect(
      invitations.getByRole("button", {
        name: "Dismiss rhian.jones@care.example",
      }),
    ).toBeVisible()

    const mine = main.getByRole("button", { name: "Manage Bethan Hughes" })
    await mine.press("Enter")
    const panel = page.getByRole("dialog", { name: /Bethan Hughes/ })
    await expect(panel.getByText("You're the only Admin")).toBeVisible()
    const remove = panel.getByRole("button", { name: "Remove member" })
    await expect(remove).toBeDisabled()
    await remove.focus()
    await expect(remove).toBeFocused()
    await expect(remove).toHaveAccessibleDescription(
      /must keep at least one Admin/,
    )
    await expectNoAxeViolations(page, theme)
    await escapeFrom(panel)
    await expect(mine).toBeFocused()

    const carys = main.getByRole("button", { name: "Manage Carys Evans" })
    await carys.click()
    const other = page.getByRole("dialog", { name: "Carys Evans" })
    await other.getByRole("radio", { name: /^Viewer/ }).check()
    await expect(
      other.getByText(
        "Carys Evans's 2 active roadmap assignments will be removed straight away.",
      ),
    ).toBeVisible()
    await expectNoAxeViolations(page, theme)
    await other.getByRole("button", { name: "Remove member" }).click()
    const question = page.getByRole("alertdialog")
    await expect(question.getByRole("button", { name: "Cancel" })).toBeFocused()
    await expect(question).toContainText("Remove Carys Evans from")
    await expectNoAxeViolations(page, theme)
    await escapeFrom(question)
    await expect(other).toBeHidden()
    await expect(carys).toBeFocused()

    const revoke = invitations.getByRole("button", {
      name: "Revoke sian.morgan@care.example",
    })
    await revoke.click()
    const revoking = page.getByRole("alertdialog")
    await expect(revoking.getByRole("button", { name: "Cancel" })).toBeFocused()
    await expect(
      revoking.getByRole("button", { name: "Revoke invitation" }),
    ).toBeVisible()
    await expectNoAxeViolations(page, theme)
    await escapeFrom(revoking)
    await expect(revoke).toBeFocused()
  })
}

// Assigning roadmaps from the Manage panel (STY-169): its checklist, the filter a tenant
// with eight or more roadmaps gets, and the Unassign question, which FakeApi opens and
// leaves; the writes' round trips run in `full-stack/members-assignments.spec.ts`.
for (const theme of THEMES) {
  test(`the Manage panel's roadmap checklist, its filter and the Unassign question pass axe in ${theme}`, async ({
    page,
    api,
  }) => {
    api.signIn(BETHAN)
    api.moreRoadmaps(8)
    await useTheme(page, theme)
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto("./#/dhcw/members")
    const carys = page
      .getByRole("main")
      .getByRole("button", { name: "Manage Carys Evans" })
    await carys.click()
    const panel = page.getByRole("dialog", { name: "Carys Evans" })
    const checklist = panel.getByRole("region", {
      name: "Assigned roadmaps (10 selected)",
    })
    await expect(checklist.getByText("10 active roadmaps")).toBeVisible()
    await expectNoAxeViolations(page, theme)

    await checklist
      .getByRole("searchbox", { name: "Filter roadmaps" })
      .fill("Clinical service 1")
    await expect(checklist.getByRole("status")).toHaveText(
      "Showing 1 of 10 roadmaps",
    )
    await expectNoAxeViolations(page, theme)
    await checklist.getByRole("searchbox").fill("Dental")
    await expect(
      checklist.getByText("No roadmaps match the filter “Dental”"),
    ).toBeVisible()
    await expectNoAxeViolations(page, theme)
    await checklist
      .locator("[data-slot=empty]")
      .getByRole("button", { name: "Clear filter" })
      .click()

    await checklist
      .getByRole("checkbox", { name: "National Data Resource" })
      .uncheck()
    const save = panel.getByRole("button", { name: "Save changes" })
    await save.click()
    const question = page.getByRole("alertdialog", {
      name: "Unassign Carys Evans from National Data Resource?",
    })
    await expect(question.getByRole("button", { name: "Cancel" })).toBeFocused()
    await expectNoAxeViolations(page, theme)
    await escapeFrom(question)
    await expect(save).toBeFocused()
  })
}

test("the Welsh Manage panel, its roadmap checklist, its warnings and the Remove question reflow at 375px", async ({
  page,
  api,
}) => {
  api.signIn(BETHAN)
  // One unbroken word wider than the panel, as a compound product name can be.
  api.moreRoadmaps(8, "NationalLaboratoryInformationManagementSystem")
  await useLanguage(page, "cy")
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto("./#/dhcw/members")
  const manage = page.getByRole("main").getByRole("button", {
    name: "Rheoli Gareth Davies",
  })
  await expect(manage).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
  await manage.click()
  const panel = page.getByRole("dialog", { name: "Gareth Davies" })
  const checklist = panel.getByRole("region", {
    name: /^Mapiau trywydd a neilltuwyd/,
  })
  await checklist
    .getByRole("searchbox", { name: "Hidlo mapiau trywydd" })
    .fill("NationalLaboratory")
  await expect(checklist.getByRole("status")).toHaveText(
    "Yn dangos 8 o 10 map trywydd",
  )
  expect(await panel.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    false,
  )
  await panel.getByRole("radio").nth(1).check()
  await expect(panel.getByRole("list").last()).toBeVisible()
  expect(await panel.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    false,
  )
  await panel.getByRole("button", { name: "Tynnu aelod" }).click()
  const question = page.getByRole("alertdialog")
  await expect(question).toBeVisible()
  expect(await question.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    false,
  )
})
