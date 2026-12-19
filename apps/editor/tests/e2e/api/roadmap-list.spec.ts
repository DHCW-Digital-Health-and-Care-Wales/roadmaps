import type { Page } from "@playwright/test"

import { expectNoAxeViolations } from "../fixtures/axe"
import { tabTo } from "../fixtures/keyboard"
import { boxesOf, contentRight, scrollsSideways } from "../fixtures/layout"
import { focusColours, indicatorOf, useLanguage } from "../fixtures/look"
import { expect, test } from "./fixtures/test"

// STY-196: the roadmap list to a Product Lead, its actions on the title's row from
// 640px and the switch between every roadmap and theirs under it; STY-170: each card's
// assigned leads. What shows, and the view kept between pages, are held by the page
// tests; this holds what jsdom cannot see: where it sits, how the switch and the leads
// wrap where their words don't fit, its focus indicator, and its structure.

test.use({ reducedMotion: "reduce" })

async function openList(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 })
  await page.goto("./#/dhcw/")
  const main = page.getByRole("main")
  await expect(main.getByRole("list").first()).toBeVisible()
  return main
}

test("at 1280px, Add a roadmap and Refresh end the title's row, the switch under the title and count", async ({
  page,
  api,
}) => {
  api.signIn()
  api.readOnly("national-data-resource")
  const main = await openList(page, 1280)
  const group = main.getByRole("group", { name: "Roadmaps view" })

  const [title, count, add, refresh, all, assigned, first] = await boxesOf(
    main.getByRole("heading", { level: 1, name: "Roadmaps" }),
    main.getByText("2 roadmaps, 1 not published"),
    main.getByRole("button", { name: "Add a roadmap" }),
    main.getByRole("button", { name: "Refresh" }),
    group.getByRole("button", { name: "All roadmaps (2)" }),
    group.getByRole("button", { name: "Assigned to you (1)" }),
    main.getByRole("heading", { level: 2 }).first(),
  )
  // The actions on the title's row, Refresh at the content's right edge.
  expect(add.x).toBeGreaterThan(title.right)
  expect(add.y).toBeLessThan(title.bottom)
  expect(refresh.x).toBeGreaterThan(add.right)
  expect(refresh.right).toBeCloseTo(await contentRight(page), 0)
  // The switch under the title and count, joined on one row, then the list.
  expect(all.y).toBeGreaterThanOrEqual(count.bottom)
  expect(assigned.y).toBeCloseTo(all.y, 0)
  expect(assigned.x).toBeGreaterThan(all.x)
  expect(first.y).toBeGreaterThanOrEqual(all.bottom)
})

test("in Cymraeg at 320px with three-digit counts, a family name of one long word and two leads named, the switch stacks and neither view scrolls sideways", async ({
  page,
  api,
}) => {
  api.signIn()
  api.moreRoadmaps(118)
  // A valid name with no space to break at, which the assigned view shows on its card.
  api.familyNamed("GwasanaethauGwybodaethClinigolARhyngweithredu")
  api.readOnly("national-data-resource")
  await useLanguage(page, "cy")
  const main = await openList(page, 320)
  const group = main.getByRole("group", { name: "Golwg mapiau trywydd" })
  const all = group.getByRole("button", { name: "Pob map trywydd (120)" })
  const assigned = group.getByRole("button", {
    name: "Neilltuwyd i chi (119)",
  })

  const [a, b] = await boxesOf(all, assigned)
  // One over the other.
  expect(b.y).toBeGreaterThan(a.y)
  await expect(
    main.getByText("Arweinwyr penodedig: Carys Evans (chi) a Gareth Davies"),
  ).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)

  await assigned.click()
  await expect(assigned).toHaveAttribute("aria-pressed", "true")
  expect(await scrollsSideways(page)).toBe(false)
})

test("in Cymraeg at 375px, a card carrying both change cues wraps cleanly in All and Assigned views without scrolling sideways (STY-189 S3)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  api.withPrivateScratch("nhs-wales-app")
  api.readOnly("national-data-resource")
  await useLanguage(page, "cy")
  const main = await openList(page, 375)

  await expect(
    main.getByText("Newidiadau drafft heb eu cyhoeddi", { exact: true }),
  ).toBeVisible()
  await expect(
    main.getByText("Eich golygiadau preifat", { exact: true }),
  ).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
  await expectNoAxeViolations(page, "light")

  await main.getByRole("button", { name: "Neilltuwyd i chi (1)" }).click()
  await expect(
    main.getByText("Newidiadau drafft heb eu cyhoeddi", { exact: true }),
  ).toBeVisible()
  await expect(
    main.getByText("Eich golygiadau preifat", { exact: true }),
  ).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
})

test("each of the switch's buttons shows the focus fill as Tab reaches it, pressed or not", async ({
  page,
  api,
}) => {
  api.signIn()
  api.readOnly("national-data-resource")
  const main = await openList(page, 1280)
  const group = main.getByRole("group", { name: "Roadmaps view" })
  const colours = await focusColours(page)

  await main.getByRole("button", { name: "Refresh" }).focus()
  for (const name of ["All roadmaps (2)", "Assigned to you (1)"]) {
    const button = group.getByRole("button", { name })
    await tabTo(page, button)
    expect(await indicatorOf(button, colours)).toBe("fill")
  }
  await page.keyboard.press("Enter")
  const pressed = group.getByRole("button", { name: "Assigned to you (1)" })
  await expect(pressed).toHaveAttribute("aria-pressed", "true")
  expect(await indicatorOf(pressed, colours)).toBe("fill")
})

test("the list's structure, every roadmap, then only the reader's", async ({
  page,
  api,
}) => {
  api.signIn()
  api.readOnly("national-data-resource")
  const main = await openList(page, 1280)

  await expect(main).toMatchAriaSnapshot(
    `
    - region "Roadmaps":
      - heading "Roadmaps" [level=1]
      - paragraph: 2 roadmaps, 1 not published
      - button "Add a roadmap"
      - button "Refresh"
      - group "Roadmaps view":
        - button "All roadmaps (2)" [pressed]
        - button "Assigned to you (1)"
      - heading "Digital Services for the Public" [level=2]
      - list "Digital Services for the Public":
        - listitem:
          - link "NHS Wales App"
      - heading "No product family" [level=2]
      - list "No product family":
        - listitem:
          - link "National Data Resource"
    `,
  )

  await main.getByRole("button", { name: "Assigned to you (1)" }).click()

  await expect(main).toMatchAriaSnapshot(
    `
    - region "Roadmaps":
      - heading "Roadmaps" [level=1]
      - paragraph: 2 roadmaps, 1 not published
      - button "Add a roadmap"
      - button "Refresh"
      - group "Roadmaps view":
        - button "All roadmaps (2)"
        - button "Assigned to you (1)" [pressed]
      - paragraph: Showing 1 roadmap assigned to you
      - list "Assigned to you (1)":
        - listitem:
          - link "NHS Wales App"
    `,
  )
})

test("the structure of the view of a Product Lead assigned no roadmap", async ({
  page,
  api,
}) => {
  api.signIn()
  api.readOnly("national-data-resource")
  api.readOnly("nhs-wales-app")
  const main = await openList(page, 1280)

  await main.getByRole("button", { name: "Assigned to you (0)" }).click()

  await expect(main).toMatchAriaSnapshot(
    `
    - region "Roadmaps":
      - heading "Roadmaps" [level=1]
      - paragraph: 2 roadmaps, 1 not published
      - button "Add a roadmap"
      - button "Refresh"
      - group "Roadmaps view":
        - button "All roadmaps (2)"
        - button "Assigned to you (0)" [pressed]
      - heading "No roadmaps assigned to you yet" [level=2]
      - text: Add a roadmap, or ask an assigned lead or an admin to add you to one.
      - button "Show all roadmaps"
    `,
  )
})

test("the list's structure while its assigned leads can't be read: one warning above the cards", async ({
  page,
  api,
}) => {
  api.signIn()
  api.readOnly("national-data-resource")
  // A lost request, which the API can't produce on cue.
  await page.route("**/api/v1/tenants/dhcw/roadmap-assignments", (route) =>
    route.abort(),
  )
  const main = await openList(page, 1280)
  await expect(main.getByRole("alert")).toBeVisible({ timeout: 15_000 })

  await expect(main).toMatchAriaSnapshot(
    `
    - region "Roadmaps":
      - heading "Roadmaps" [level=1]
      - paragraph: 2 roadmaps, 1 not published
      - button "Add a roadmap"
      - button "Refresh"
      - group "Roadmaps view":
        - button "All roadmaps (2)" [pressed]
        - button "Assigned to you (1)"
      - alert:
        - text: Couldn't load the assigned leads Couldn't connect. Check your internet connection and try again.
        - button "Retry"
      - heading "Digital Services for the Public" [level=2]
      - list "Digital Services for the Public":
        - listitem:
          - link "NHS Wales App"
      - heading "No product family" [level=2]
      - list "No product family":
        - listitem:
          - link "National Data Resource"
    `,
  )
})
