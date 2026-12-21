// What both E2E suites check on any page: the fixture data's (e2e/site.spec.ts) and the
// API-built site's (e2e/api/built-site.spec.ts).
import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"

export const h1 = (page: Page) => page.getByRole("heading", { level: 1 })

/** The `<main>` landmark once the client bundle has mounted React. */
export const appReady = (page: Page) => page.locator('main[data-ready="true"]')

/** Waits for the client bundle to fetch the snapshot and mount React. */
export const waitForApp = (page: Page) => expect(appReady(page)).toBeAttached()

/** Opens `path` and waits for the client bundle to finish mounting React. */
export async function gotoReady(page: Page, path: string) {
  await page.goto(path)
  await waitForApp(page)
}

/** Axe's WCAG 2.2 AA and best-practice (landmarks, heading order) violations. */
export async function axeViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags([
      "wcag2a",
      "wcag2aa",
      "wcag21a",
      "wcag21aa",
      "wcag22aa",
      "best-practice",
    ])
    .analyze()
  return results.violations.map((v) => `${v.id}: ${v.help}`)
}

/**
 * Fails each test of the file that logs a console error or throws, React's hydration
 * mismatches included. Missing pages are served as 404.html with a 404 status, as on
 * GitHub Pages, so that page's own load is not an error.
 */
export function failOnConsoleErrors() {
  let errors: string[] = []

  test.beforeEach(({ page }) => {
    errors = []
    page.on("console", (message) => {
      if (message.type() !== "error") return
      const isPage404 =
        message.text().includes("status of 404") &&
        message.location().url === page.url()
      if (!isPage404) errors.push(message.text())
    })
    page.on("pageerror", (error) => errors.push(error.message))
  })

  test.afterEach(() => {
    expect(errors).toEqual([])
  })
}
