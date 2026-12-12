import { zMeResponse, zRoadmapsResponse } from "@roadmaps/api-types"
import type { Page } from "@playwright/test"

import { expectNoAxeViolations } from "../fixtures/axe"
import { addItem } from "../fixtures/form-dialogs"
import { scrollsSideways } from "../fixtures/layout"
import { useTheme } from "../fixtures/look"
import { main, saveAndPublish } from "./fixtures/roadmap-journey"
import { addRoadmapAs, openRoadmapAs } from "./fixtures/roadmaps"
import { CARYS, IWAN, expect, test } from "./fixtures/test"

/** Until the management panel ships, the Admin ends just this assignment by API. */
async function unassign(admin: Page, lead: Page, slug: string) {
  const me = async (page: Page) =>
    zMeResponse.parse(await (await page.request.get("/api/v1/me")).json())
      .personId
  const path = "/api/v1/tenants/cwm-aur/roadmaps"
  const { roadmaps } = zRoadmapsResponse.parse(
    await (await admin.request.get(path)).json(),
  )
  const roadmap = roadmaps.find((entry) => entry.slug === slug)
  if (!roadmap) throw new Error("The new roadmap is missing")
  const status = await admin.evaluate(
    async ({ url, personId }) =>
      (
        await fetch(url, {
          method: "DELETE",
          headers: {
            "X-Roadmaps-Person-Id": personId,
            "Idempotency-Key": crypto.randomUUID(),
          },
        })
      ).status,
    {
      url: `${path}/${roadmap.id}/assignments/${await me(lead)}`,
      personId: await me(admin),
    },
  )
  expect(status).toBe(200)
}

for (const action of ["Save changes", "Save and publish"]) {
  test(`${action} after unassignment keeps the edit for Discard alone (STY-181)`, async ({
    page,
    otherPage,
  }) => {
    const theme = action === "Save changes" ? "light" : "dark"
    await useTheme(page, theme)
    const added = await addRoadmapAs(page, CARYS, "Ward Board")
    const item = `Bed alerts ${added.suffix}`
    await addItem(page, item, "Now")
    await openRoadmapAs(otherPage, IWAN, added)
    await unassign(otherPage, page, added.slug)

    const refused = page.waitForResponse("**/roadmaps/*/scratch")
    if (action === "Save changes") {
      await main(page).getByRole("button", { name: action }).click()
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: action })
        .press("Enter")
    } else {
      await saveAndPublish(page)
    }
    expect((await refused).status()).toBe(403)
    const notice = main(page).getByRole("alert")
    await expect(notice).toBeFocused()
    await expect(notice).toContainText(
      "You can no longer change this roadmap. Ask an assigned lead or an admin for access.",
    )
    await expect(
      main(page).getByText(/no product leads are assigned yet/),
    ).toBeVisible()
    await expect(
      main(page).getByRole("button", { name: /^(Save|Publish)/ }),
    ).toHaveCount(0)
    await expect(main(page).getByRole("heading", { name: item })).toBeVisible()
    await expectNoAxeViolations(page, theme)

    if (action === "Save changes") {
      await page.getByRole("button", { name: "Language English" }).click()
      await page.getByRole("menuitemradio", { name: "Cymraeg" }).click()
      await page.setViewportSize({ width: 375, height: 812 })
      await expect(
        notice.getByText(/Allwch chi ddim newid y map trywydd hwn/),
      ).toBeInViewport({ ratio: 1 })
      await expect(
        main(page).getByRole("button", { name: "Gwaredu pob newid" }),
      ).toBeInViewport({ ratio: 1 })
      expect(await scrollsSideways(page)).toBe(false)
      return
    }

    await page.keyboard.press("Tab")
    await expect(
      notice.getByRole("button", { name: "Dismiss message" }),
    ).toBeFocused()
    await page.keyboard.press("Enter")
    await expect(
      main(page).getByRole("button", { name: "Discard all changes" }),
    ).toBeFocused()
    await page.keyboard.press("Enter")
    const confirm = page.getByRole("alertdialog")
    await expect(
      confirm.getByRole("button", { name: "Discard all changes" }),
    ).toBeFocused()
    await page.keyboard.press("Enter")
    await expect(main(page).getByRole("heading", { level: 1 })).toBeFocused()
    await expect(main(page).getByRole("heading", { name: item })).toHaveCount(0)
  })
}
