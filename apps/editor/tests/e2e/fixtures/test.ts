import { expect, type Page } from "@playwright/test"

import { FakeGis } from "./fake-gis"
import { FakeSheets } from "./fake-sheets"
import { hermeticTest } from "./hermetic"
import { recordPersistence, snapshotPersistence } from "./persistence-recorder"

export { expect }

interface Fakes {
  /** Google Identity Services: queue consent outcomes, inspect token requests. */
  gis: FakeGis
  /** The Google Sheets API: queue replies, inspect the tokens requests carried. */
  sheets: FakeSheets
}

/**
 * The E2E `test`: a hermetic page whose only outside world is the fake GIS script and
 * fake Sheets API. Any other request is blocked and fails the test, as do uncaught page
 * errors and requests the real Google APIs would reject.
 */
export const test = hermeticTest().extend<Fakes>({
  gis: [
    async ({ page }, use) => {
      const gis = new FakeGis()
      await gis.install(page)
      const persisted = await recordPersistence(page)

      await use(gis)

      expect
        .soft(gis.violations, "misuses of Google Identity Services")
        .toEqual([])
      // Tokens live in memory only (ADR-003): never in storage, the URL, cookies or logs.
      const leaks = [...persisted, ...(await snapshotPersistence(page))].filter(
        (text) => gis.issuedTokens.some((token) => text.includes(token)),
      )
      expect.soft(leaks, "access tokens outside memory").toEqual([])
    },
    { auto: true },
  ],
  sheets: [
    async ({ page, gis }, use) => {
      const sheets = new FakeSheets(gis)
      await sheets.install(page)
      await use(sheets)
      expect
        .soft(sheets.violations, "requests the Sheets API would reject")
        .toEqual([])
    },
    { auto: true },
  ],
})

/**
 * Every roadmap card's link, in order, across the family groups. A link holds only the
 * title, so `toHaveText([...])` checks order and count. Assert a card's other content on
 * its list item, `page.getByRole("listitem").filter({ has: link })` with `link` a
 * page-level `getByRole("link", { name })`: these links start at `main`, outside the item.
 */
export function roadmapCards(page: Page) {
  return page.getByRole("main").getByRole("list").getByRole("link")
}

/**
 * Clicks the page's own Connect button (the header has another); `name` is its text in
 * the page's language.
 */
export async function connect(
  page: Page,
  name = "Connect Google",
): Promise<void> {
  await page.getByRole("main").getByRole("button", { name }).click()
}
