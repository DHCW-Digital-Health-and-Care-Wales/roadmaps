import type { Page } from "@playwright/test"

import { tabTo } from "../fixtures/keyboard"
import { boxesOf, scrollsSideways } from "../fixtures/layout"
import { focusColours, indicatorOf, useLanguage } from "../fixtures/look"
import { BETHAN } from "./fixtures/fake-api"
import { expect, test } from "./fixtures/test"

// STY-197: the Account page's Design 2C grid for every role, with a Product Lead's
// assigned roadmaps beside their role. What shows in each state is held by the page
// tests; this holds what jsdom cannot see: where the cards and the roadmaps sit, how
// they reflow at 320px in Cymraeg, their focus indicators and their structure.

test.use({ reducedMotion: "reduce" })

async function openAccount(page: Page, width: number, heading = "Account") {
  await page.setViewportSize({ width, height: 900 })
  await page.goto("./#/account")
  const main = page.getByRole("main")
  await expect(
    main.getByRole("heading", { level: 1, name: heading }),
  ).toBeVisible()
  return main
}

test("at 1280px, the profile spans the page with the assigned roadmaps beside the role, Sign-in methods beside Sessions under it", async ({
  page,
  api,
}) => {
  api.signIn()
  const main = await openAccount(page, 1280)
  const assigned = main.getByRole("heading", {
    level: 3,
    name: "Assigned roadmaps (2)",
  })
  await expect(assigned).toBeVisible()

  const [profile, role, roadmaps, methods, sessions] = await boxesOf(
    main.getByRole("region", { name: "Profile and organisation" }),
    main.getByText("Role", { exact: true }),
    assigned,
    main.getByRole("region", { name: "Sign-in methods" }),
    main.getByRole("region", { name: "Sessions" }),
  )
  // The roadmaps beside the role, in the profile's second column.
  expect(roadmaps.x).toBeGreaterThan(role.right)
  expect(roadmaps.y).toBeLessThan(role.bottom + profile.height / 2)
  // Sign-in methods and Sessions side by side under the profile, which spans both.
  expect(methods.y).toBeGreaterThanOrEqual(profile.bottom)
  expect(sessions.y).toBeLessThan(methods.bottom)
  expect(sessions.x).toBeGreaterThan(methods.right)
  expect(profile.right).toBeGreaterThan(sessions.x)
})

test("at 1024px beside the navigation at its widest, the Sessions card's buttons stay inside it", async ({
  page,
  api,
}) => {
  api.signIn()
  const main = await openAccount(page, 1024)
  await page.getByRole("separator", { name: "Resize the navigation" }).focus()
  await page.keyboard.press("End")
  const sessions = main.getByRole("region", { name: "Sessions" })

  const [card, signOut, everywhere] = await boxesOf(
    sessions,
    sessions.getByRole("button", { name: "Sign out", exact: true }),
    sessions.getByRole("button", { name: "Sign out everywhere" }),
  )
  expect(signOut.right).toBeLessThanOrEqual(card.right)
  expect(everywhere.right).toBeLessThanOrEqual(card.right)
  expect(await scrollsSideways(page)).toBe(false)
})

test("in Cymraeg at 320px with titles of one long word, the assigned roadmaps stack under the role and nothing scrolls sideways, shown all", async ({
  page,
  api,
}) => {
  api.signIn()
  // Valid titles with no space to break at.
  api.moreRoadmaps(3, "GwasanaethauGwybodaethClinigolARhyngweithredu")
  await useLanguage(page, "cy")
  const main = await openAccount(page, 320, "Cyfrif")
  const assigned = main.getByRole("heading", {
    level: 3,
    name: "Mapiau trywydd a neilltuwyd (5)",
  })

  const [role, roadmaps] = await boxesOf(
    main.getByText("Rôl", { exact: true }),
    assigned,
  )
  expect(roadmaps.y).toBeGreaterThan(role.bottom)
  expect(await scrollsSideways(page)).toBe(false)

  await main
    .getByRole("button", {
      name: "Dangos pob un o'r 5: mapiau trywydd a neilltuwyd i chi",
    })
    .click()
  await expect(
    main.getByRole("button", {
      name: "Dangos llai: mapiau trywydd a neilltuwyd i chi",
    }),
  ).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
})

test("the assigned roadmaps' links show the link focus and Show all the fill as Tab reaches them", async ({
  page,
  api,
}) => {
  api.signIn()
  api.moreRoadmaps(3)
  const main = await openAccount(page, 1280)
  const colours = await focusColours(page)

  await main.getByRole("link", { name: "Back to roadmaps" }).focus()
  for (const name of ["Clinical service 1", "Clinical service 2"]) {
    const link = main.getByRole("link", { name })
    await tabTo(page, link)
    expect(await indicatorOf(link, colours)).toBe("link")
  }
  const showAll = main.getByRole("button", {
    name: "Show all 5 roadmaps assigned to you",
  })
  await tabTo(page, showAll)
  expect(await indicatorOf(showAll, colours)).toBe("fill")
  await page.keyboard.press("Enter")
  const showFewer = main.getByRole("button", {
    name: "Show fewer roadmaps assigned to you",
  })
  await expect(showFewer).toBeFocused()
  expect(await indicatorOf(showFewer, colours)).toBe("fill")
})

test("the structure of a Product Lead's account, their roadmaps beside their role", async ({
  page,
  api,
}) => {
  api.signIn()
  api.moreRoadmaps(3)
  const main = await openAccount(page, 1280)

  await expect(main.getByRole("region", { name: "Profile and organisation" }))
    .toMatchAriaSnapshot(`
    - region "Profile and organisation":
      - heading "Carys Evans" [level=2]
      - paragraph: Digital Health and Care Wales
      - term: Role
      - definition: Product lead
      - definition: Create, edit and publish roadmaps you're assigned to, and view all your organisation's roadmaps.
      - heading "Assigned roadmaps (5)" [level=3]
      - list:
        - listitem:
          - link "Clinical service 1"
        - listitem:
          - link "Clinical service 2"
        - listitem:
          - link "Clinical service 3"
      - button "Show all 5 roadmaps assigned to you": Show all 5
      - paragraph: To add a co-lead or unassign yourself, open a roadmap and choose Assigned leads from its Manage menu, or ask an admin.
    `)
})

test("the structure of a Product Lead's account with no roadmap assigned", async ({
  page,
  api,
}) => {
  api.signIn()
  api.readOnly("national-data-resource")
  api.readOnly("nhs-wales-app")
  const main = await openAccount(page, 1280)

  await expect(main.getByRole("region", { name: "Profile and organisation" }))
    .toMatchAriaSnapshot(`
    - region "Profile and organisation":
      - heading "Carys Evans" [level=2]
      - paragraph: Digital Health and Care Wales
      - term: Role
      - definition: Product lead
      - definition: Create, edit and publish roadmaps you're assigned to, and view all your organisation's roadmaps.
      - heading "Assigned roadmaps (0)" [level=3]
      - paragraph: No roadmaps assigned to you yet
      - paragraph: Ask an admin or an assigned lead to add you to a roadmap, or add one from the roadmap list.
    `)
})

test("the structure of an Admin's account, with no assigned roadmaps", async ({
  page,
  api,
}) => {
  api.signIn(BETHAN)
  const main = await openAccount(page, 1280)

  await expect(main.getByRole("region", { name: "Profile and organisation" }))
    .toMatchAriaSnapshot(`
    - region "Profile and organisation":
      - heading "Bethan Hughes" [level=2]
      - paragraph: Digital Health and Care Wales
      - term: Role
      - definition: Admin
      - definition: Manage members, roles and lists, and edit and publish all your organisation's roadmaps.
    `)
})
