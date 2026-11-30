import { scrollsSideways } from "../fixtures/layout"
import { useLanguage } from "../fixtures/look"
import { accountTrigger, expect, test } from "./fixtures/test"

// API mode's header (STY-109 D5, D19): the account trigger names the person from `lg`,
// and stays a compact icon below it, so the Welsh service name keeps its one line at
// 375px, as `../shell.spec.ts` holds for Sheets mode.

test("the account trigger shows the person's name from 1024px, an icon below (D19)", async ({
  page,
  api,
}) => {
  api.signIn()
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto("./#/dhcw/")
  const name = accountTrigger(page).getByText("Carys Evans")
  await expect(name).toBeVisible()

  await page.setViewportSize({ width: 1023, height: 800 })
  await expect(name).toBeHidden()
  await expect(accountTrigger(page)).toBeVisible()
})

test("the Welsh service name stays on one line beside the account trigger at 375px (D5)", async ({
  page,
  api,
}) => {
  api.signIn()
  await useLanguage(page, "cy")
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto("./#/dhcw/")
  await expect(accountTrigger(page)).toBeVisible()

  const name = page
    .getByRole("banner")
    .getByRole("link", { name: "Mapiau Trywydd hafan", exact: true })
    .locator("span")
    .first()
  const lines = await name.evaluate((element) =>
    Math.round(
      element.getBoundingClientRect().height /
        parseFloat(getComputedStyle(element).lineHeight),
    ),
  )
  expect(lines).toBeLessThanOrEqual(1)
  expect(await scrollsSideways(page)).toBe(false)
})
