import { LOWRI, expect, signInAs, test } from "./fixtures/test"

// The pages the API cannot serve yet (CHO-061 S3): each says so, over the real API's
// session. A story that moves one onto the API replaces its row with its journey.

const PAGES = [
  { name: "the roadmaps list", path: "./#/dhcw/" },
  { name: "the product families page", path: "./#/dhcw/families" },
  { name: "a roadmap", path: "./#/dhcw/roadmaps/any" },
]

for (const { name, path } of PAGES) {
  test(`${name} says it is not available yet (S3)`, async ({ page }) => {
    await page.goto(path)
    await signInAs(page, LOWRI)

    await expect(
      page
        .getByRole("main")
        .getByRole("status")
        .filter({ hasText: "Not available yet" }),
    ).toBeVisible()
  })
}
