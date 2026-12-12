import { useLanguage } from "../fixtures/look"
import { INVITATION_TOKEN } from "./fixtures/fake-api"
import { expect, test } from "./fixtures/test"

// The Welsh Accept button's wrapping at 375px, which jsdom cannot see (STY-112 D13). The
// token leaving the address on first load and the round trip through the provider run
// against the real API (`full-stack/invitation-redemption.spec.ts`); each screen's copy
// and states are held by the page tests.

const LINK = `./#/invitations/accept?token=${INVITATION_TOKEN}`

test("the Welsh button wraps within a 375px screen, unclipped (D13)", async ({
  page,
  api,
}) => {
  api.invite()
  await useLanguage(page, "cy")
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(LINK)

  const accept = page.getByRole("main").getByRole("button", {
    name: "Derbyn a mewngofnodi gyda'r darparwr prawf",
  })
  await expect(accept).toBeVisible()
  const fits = await accept.evaluate((button) => {
    const box = button.getBoundingClientRect()
    return {
      unclipped: button.scrollWidth <= button.clientWidth,
      inside: box.left >= 0 && box.right <= window.innerWidth,
      wrapped: box.height > 40,
    }
  })
  expect(fits).toEqual({ unclipped: true, inside: true, wrapped: true })
})
