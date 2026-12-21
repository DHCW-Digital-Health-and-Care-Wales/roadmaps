import { expect, test } from "@playwright/test"
import { gotoReady } from "./page-checks.ts"
import { BOTH } from "./tags.ts"

// Compares each page's accessibility tree (roles, names and text) with the
// YAML in e2e/__snapshots__. After an intended change, run
// `pnpm site:test:e2e --update-snapshots` and review the diff.
// Each page is kept whole for desktop. A product page's header differs on a
// phone (the menu button, no section navigation), so its phone file holds only
// the banner; the rest of the page is the same as on desktop.
const pages = {
  landing: "en/",
  product: "en/producta/",
  "not-found": "en/nope/",
  accessibility: "en/accessibility/",
  privacy: "en/privacy/",
  "landing-cy": "cy/",
  "product-cy": "cy/producta/",
  "privacy-cy": "cy/privacy/",
}
const headerDiffersOnPhone = ["product", "product-cy"]

for (const [name, path] of Object.entries(pages)) {
  const details = headerDiffersOnPhone.includes(name) ? BOTH : {}
  test(`${name} page structure`, details, async ({ page, isMobile }) => {
    await gotoReady(page, path)
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
    const scope = isMobile ? page.getByRole("banner") : page.locator("body")
    await expect(scope).toMatchAriaSnapshot({ name: `${name}.aria.yml` })
  })
}
