import { choosePublishedState } from "../fixtures/published-state"
import { expect, test } from "./fixtures/test"

// STY-142: a roadmap published, then unpublished, from its page in API mode, each by
// one bodyless write the fake API takes (S3). What the page shows of each outcome is
// held by the page tests, the request by the repository's; the round trip against the
// real API is `full-stack/publishing-roadmap.spec.ts`.

test("a Product Lead publishes a roadmap, then unpublishes it, each written once", async ({
  page,
  api,
}) => {
  api.signIn()
  const choosePharmacy = () =>
    api.tenants.roadmaps
      .get("dhcw")
      ?.find(({ slug }) => slug === "choose-pharmacy")
  await page.goto("./#/dhcw/roadmaps/choose-pharmacy")
  const notPublished = page
    .getByRole("main")
    .getByText("Not published", { exact: true })
  await expect(notPublished).toBeVisible()

  await choosePublishedState(page, "Publish roadmap", "page")

  await expect(notPublished).toHaveCount(0)
  expect(choosePharmacy()).toMatchObject({ published: true, revision: 2 })

  await choosePublishedState(page, "Unpublish roadmap", "menu")

  await expect(notPublished).toBeVisible()
  expect(choosePharmacy()).toMatchObject({ published: false, revision: 3 })
})
