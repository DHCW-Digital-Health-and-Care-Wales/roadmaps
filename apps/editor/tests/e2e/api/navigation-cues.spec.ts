import { expectNoAxeViolations } from "../fixtures/axe"
import { tabTo } from "../fixtures/keyboard"
import { scrollsSideways } from "../fixtures/layout"
import { focusColours, indicatorOf, useLanguage } from "../fixtures/look"
import type { FakeApi } from "./fixtures/fake-api"
import { expect, test } from "./fixtures/test"

// STY-219: real-browser visual cues, solid colour bars, yellow focus fill with dark
// marks, icon-free folded rail with tooltips and count-focus open, both scrolled phone
// Menu triggers, and Welsh reflow across 1024 px and 375 px viewports. Alignment details
// are verified visually via before/after screenshots rather than pixel geometry
// assertions (`apps/editor/tests/e2e/AGENTS.md`). Behaviour, counts, announcements,
// focus rescue and role/org isolation live in unit/component tests.

test.use({ reducedMotion: "reduce" })

function seedCues(api: FakeApi) {
  api.signIn()
  api.moreRoadmaps(2)
  // Both cues on NHS Wales App; private-only on service-1; shared-only on service-2.
  api.draftAhead("nhs-wales-app")
  api.withPrivateScratch("nhs-wales-app")
  api.withPrivateScratch("service-1")
  api.draftAhead("service-2")
}

test("renders single, paired and closed-family change icons, solid colour bars, and narrowed reason lines (2C1, 2C3, 2C5D)", async ({
  page,
  api,
}) => {
  seedCues(api)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto("./#/dhcw/")

  const nav = page.getByRole("navigation", { name: "Roadmaps" })
  const countButton = nav.getByRole("button", {
    name: "3 roadmaps with your private edits or unpublished draft changes",
  })
  await expect(countButton).toBeVisible()

  const bothLink = nav.getByRole("link", {
    name: "NHS Wales App, Your private edits, Unpublished draft changes",
  })
  const privateLink = nav.getByRole("link", {
    name: "Clinical service 1, Your private edits",
  })
  const draftLink = nav.getByRole("link", {
    name: "Clinical service 2, Unpublished draft changes",
  })

  // Both icons appear in canonical navigation order (private left of draft); single icons appear alone.
  await expect(bothLink.locator("[data-cue]")).toHaveCount(2)
  expect(
    await bothLink
      .locator("[data-cue]")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("data-cue")),
      ),
  ).toEqual(["privateEdits", "unpublishedDraft"])
  await expect(privateLink.locator("[data-cue=privateEdits]")).toBeVisible()
  await expect(draftLink.locator("[data-cue=unpublishedDraft]")).toBeVisible()

  // Navigation family colour bars are solid with no outline ring (2C5D).
  const swatchStyle = await bothLink
    .locator("[data-slot=roadmap-swatch]")
    .evaluate((el) => {
      const style = getComputedStyle(el)
      return { boxShadow: style.boxShadow, borderWidth: style.borderWidth }
    })
  expect(swatchStyle.boxShadow).toBe("none")
  expect(swatchStyle.borderWidth).toBe("0px")

  // Closing the family surfaces the combined icons and accessible name.
  await nav
    .getByRole("button", { name: "Digital Services for the Public" })
    .click()
  const closedFamily = nav.getByRole("button", {
    name: "Digital Services for the Public, contains roadmaps with your private edits or unpublished draft changes",
  })
  await expect(closedFamily.locator("[data-cue=privateEdits]")).toBeVisible()
  await expect(
    closedFamily.locator("[data-cue=unpublishedDraft]"),
  ).toBeVisible()

  // Narrowing shows the active filter bar and spells out reasons below each roadmap name.
  await countButton.click()
  await expect(
    countButton.locator("[data-slot=active-filter-bar]"),
  ).toBeVisible()

  const narrowedBoth = nav.getByRole("link", {
    name: "NHS Wales App, Your private edits, Unpublished draft changes",
  })
  await expect(
    narrowedBoth.locator("[data-slot=navigation-change-reason]"),
  ).toHaveText("Your private edits · Unpublished draft changes")
  expect(await scrollsSideways(page)).toBe(false)
})

test("renders yellow focus fill with dark marks on the active filter, roadmap rows and closed families (2C1–2C5)", async ({
  page,
  api,
}) => {
  seedCues(api)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto("./#/dhcw/")

  const nav = page.getByRole("navigation", { name: "Roadmaps" })
  const colours = await focusColours(page)
  const countButton = nav.getByRole("button", {
    name: "3 roadmaps with your private edits or unpublished draft changes",
  })
  const appLink = nav.getByRole("link", {
    name: "NHS Wales App, Your private edits, Unpublished draft changes",
  })

  // Focus the count button: yellow focus fill.
  await nav.getByRole("link", { name: "All roadmaps" }).focus()
  await tabTo(page, countButton)
  expect(await indicatorOf(countButton, colours)).toBe("fill")

  // Press to activate the filter: yellow fill stays, active bar hides behind focus fill.
  await page.keyboard.press("Enter")
  await expect(countButton).toHaveAttribute("aria-pressed", "true")
  expect(await indicatorOf(countButton, colours)).toBe("fill")
  await expect(
    countButton.locator("[data-slot=active-filter-bar]"),
  ).toBeHidden()

  // Tab to the first narrowed roadmap link: both icons turn dark on yellow.
  await tabTo(page, appLink)
  expect(await indicatorOf(appLink, colours)).toBe("fill")
  const [privateColour, draftColour] = await Promise.all([
    appLink
      .locator("[data-cue=privateEdits]")
      .evaluate((el) => getComputedStyle(el).color),
    appLink
      .locator("[data-cue=unpublishedDraft]")
      .evaluate((el) => getComputedStyle(el).color),
  ])
  expect(privateColour).toBe(colours.text)
  expect(draftColour).toBe(colours.text)

  // Turn filter off, close the family and focus it: icons turn dark on yellow.
  await countButton.click()
  await nav
    .getByRole("button", { name: "Digital Services for the Public" })
    .click()
  const closedFamily = nav.getByRole("button", {
    name: "Digital Services for the Public, contains roadmaps with your private edits or unpublished draft changes",
  })
  await nav.getByRole("link", { name: "All roadmaps" }).focus()
  await tabTo(page, closedFamily)
  expect(await indicatorOf(closedFamily, colours)).toBe("fill")
  const closedPrivateColour = await closedFamily
    .locator("[data-cue=privateEdits]")
    .evaluate((el) => getComputedStyle(el).color)
  expect(closedPrivateColour).toBe(colours.text)
})

test("keeps the folded rail icon-free with full tooltips and opens narrowed with focus on the count (2C2D, D5)", async ({
  page,
  api,
}) => {
  seedCues(api)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto("./#/dhcw/")

  const nav = page.getByRole("navigation", { name: "Roadmaps" })
  await nav.getByRole("button", { name: "Fold the navigation" }).click()

  await expect(nav.locator("[data-slot=navigation-change-icons]")).toHaveCount(
    0,
  )
  const railApp = nav.getByRole("link", {
    name: "NW NHS Wales App, Your private edits, Unpublished draft changes",
  })
  await railApp.hover()
  await expect(
    page
      .locator("[data-slot=tooltip-content]")
      .getByText(
        "NHS Wales App, Your private edits, Unpublished draft changes",
      ),
  ).toBeVisible()

  const railCount = nav.getByRole("button", {
    name: "3 roadmaps with your private edits or unpublished draft changes",
  })
  await railCount.click()

  const openCount = nav.getByRole("button", {
    name: "3 roadmaps with your private edits or unpublished draft changes",
  })
  await expect(openCount).toHaveAttribute("aria-pressed", "true")
  await expect(openCount).toBeFocused()
})

test("keeps both phone Menu triggers in step when scrolled on a roadmap page (D2)", async ({
  page,
  api,
}) => {
  seedCues(api)

  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
  const expectedMenuName =
    "Menu, 3 roadmaps with your private edits or unpublished draft changes"
  const headerMenu = page
    .getByRole("banner")
    .getByRole("button", { name: expectedMenuName })
  await expect(headerMenu).toBeVisible()
  await expect(headerMenu.locator("[data-slot=unpublished-dot]")).toBeVisible()
  await expect(
    page
      .getByRole("main")
      .getByRole("heading", { level: 3, name: "Book GP appointments" }),
  ).toBeVisible()

  await page.evaluate(() => {
    window.scrollTo(0, 700)
  })
  const secondaryMenu = page
    .getByRole("main")
    .getByRole("button", { name: expectedMenuName })
  await expect(secondaryMenu).toBeVisible()
  await expect(
    secondaryMenu.locator("[data-slot=unpublished-dot]"),
  ).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
})

test("wraps Welsh navigation cues cleanly without sideways scroll at 1024 px and 375 px (S3)", async ({
  page,
  api,
}) => {
  seedCues(api)
  await useLanguage(page, "cy")
  await page.setViewportSize({ width: 1024, height: 800 })
  await page.goto("./#/dhcw/")
  const cyNav = page.getByRole("navigation", { name: "Mapiau trywydd" })
  const cyCount = cyNav.getByRole("button", {
    name: "3 map trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi",
  })
  await expect(cyCount).toBeVisible()
  await cyCount.click()
  await expect(
    cyNav.getByText(
      "Eich golygiadau preifat · Newidiadau drafft heb eu cyhoeddi",
    ),
  ).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
  await expectNoAxeViolations(page, "light")

  await page.setViewportSize({ width: 375, height: 812 })
  const cyMenu = page.getByRole("banner").getByRole("button", {
    name: "Dewislen, 3 map trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi",
  })
  await expect(cyMenu).toBeVisible()
  await cyMenu.click()
  const cyDrawer = page.getByRole("dialog", { name: "Dewislen" })
  await expect(
    cyDrawer.getByText(
      "Eich golygiadau preifat · Newidiadau drafft heb eu cyhoeddi",
    ),
  ).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
  await expectNoAxeViolations(page, "light")
})
