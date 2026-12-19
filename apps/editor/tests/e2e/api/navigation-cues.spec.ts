import { expectNoAxeViolations } from "../fixtures/axe"
import { tabTo } from "../fixtures/keyboard"
import { boxOf, scrollsSideways } from "../fixtures/layout"
import { focusColours, indicatorOf, useLanguage } from "../fixtures/look"
import { expect, test } from "./fixtures/test"

// STY-219: real-browser layout, icon alignment, 12 px filter-bar gap, swatch span across
// wrapped reason lines, yellow focus fill with dark marks, folded rail geometry, both
// phone Menu triggers, and Welsh reflow across 1024 px and 375 px viewports. Behaviour,
// counts, announcements, focus rescue and role/org isolation live in unit/component tests.

test.use({ reducedMotion: "reduce" })

function seedCues(api: {
  signIn: () => void
  moreRoadmaps: (count: number) => void
  draftAhead: (slug: string) => void
  withPrivateScratch: (slug: string) => void
}) {
  api.signIn()
  api.moreRoadmaps(2)
  // Both cues on NHS Wales App; private-only on service-1; shared-only on service-2.
  api.draftAhead("nhs-wales-app")
  api.withPrivateScratch("nhs-wales-app")
  api.withPrivateScratch("service-1")
  api.draftAhead("service-2")
}

test("right-aligns single, paired and closed-family change icons, uses solid colour bars, and keeps the 12 px active-filter gap (2C1, 2C3, 2C5D)", async ({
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

  // A lone UserRoundPen aligns vertically with a lone FilePenLine and the trailing
  // FilePenLine of a pair; when both appear, UserRoundPen sits immediately left of FilePenLine.
  const privateInBoth = await boxOf(bothLink.locator("[data-cue=privateEdits]"))
  const draftInBoth = await boxOf(
    bothLink.locator("[data-cue=unpublishedDraft]"),
  )
  const lonePrivate = await boxOf(
    privateLink.locator("[data-cue=privateEdits]"),
  )
  const loneDraft = await boxOf(
    draftLink.locator("[data-cue=unpublishedDraft]"),
  )

  expect(privateInBoth.right).toBeLessThan(draftInBoth.x)
  expect(lonePrivate.right).toBeCloseTo(loneDraft.right, 0)
  expect(lonePrivate.right).toBeCloseTo(draftInBoth.right, 0)

  // Navigation family colour bars are solid with no outline ring (2C5D).
  const swatchStyle = await bothLink
    .locator("[data-slot=roadmap-swatch]")
    .evaluate((el) => {
      const style = getComputedStyle(el)
      return { boxShadow: style.boxShadow, borderWidth: style.borderWidth }
    })
  expect(swatchStyle.boxShadow).toBe("none")
  expect(swatchStyle.borderWidth).toBe("0px")

  // Closing the family aligns its trailing icon right edge with the roadmap rows.
  await nav
    .getByRole("button", { name: "Digital Services for the Public" })
    .click()
  const closedFamily = nav.getByRole("button", {
    name: "Digital Services for the Public, contains roadmaps with your private edits or unpublished draft changes",
  })
  const closedTrailing = await boxOf(
    closedFamily.locator("[data-cue=unpublishedDraft]"),
  )
  expect(closedTrailing.right).toBeCloseTo(draftInBoth.right, 0)

  // Narrowing shows the 4 px yellow bar with a 12 px gap to the count text, and the
  // family colour bar spans the roadmap name and all wrapped lines of its reason explanation.
  await countButton.click()
  const barBox = await boxOf(
    countButton.locator("[data-slot=active-filter-bar]"),
  )
  const countTextBox = await boxOf(
    countButton.getByText(
      "3 roadmaps with your private edits or unpublished draft changes",
    ),
  )
  expect(barBox.width).toBeCloseTo(4, 0)
  expect(countTextBox.x - barBox.right).toBeCloseTo(12, 0)

  const narrowedBoth = nav.getByRole("link", {
    name: "NHS Wales App, Your private edits, Unpublished draft changes",
  })
  const swatchBox = await boxOf(
    narrowedBoth.locator("[data-slot=roadmap-swatch]"),
  )
  const reasonBox = await boxOf(
    narrowedBoth.locator("[data-slot=navigation-change-reason]"),
  )
  expect(swatchBox.bottom).toBeGreaterThanOrEqual(reasonBox.bottom - 1)
  expect(swatchBox.height).toBeGreaterThan(reasonBox.height)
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

  // Focus a roadmap row carrying both icons: yellow fill, both icons turn dark.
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
