import { expect, type Locator, type Page } from "@playwright/test"

import type { Language } from "./look"

// A roadmap's facts line and "Product details", the disclosure that ends it
// (STY-065), as either data source's suite finds them. It imports `expect` from
// Playwright itself, as `./test` would load the Sheets fakes into the full-stack suite.

const PRODUCT_DETAILS = {
  en: { productDetails: "Product details", facts: "Roadmap details" },
  cy: {
    productDetails: "Manylion y cynnyrch",
    facts: "Manylion y map trywydd",
  },
} as const satisfies Record<Language, Record<string, string>>

/** "Product details", in the page's content. */
export function productDetails(page: Page, language: Language = "en"): Locator {
  return page
    .getByRole("main")
    .getByRole("region", { name: PRODUCT_DETAILS[language].productDetails })
}

/** The disclosure that ends the facts line and opens and closes "Product details" (STY-065 S3). */
export function productDetailsDisclosure(
  page: Page,
  language: Language = "en",
): Locator {
  return productDetails(page, language).getByRole("button", {
    name: PRODUCT_DETAILS[language].productDetails,
    exact: true,
  })
}

/**
 * Opens "Product details" by its disclosure, unless it is open already, and returns
 * it, its fields shown.
 */
export async function openProductDetails(
  page: Page,
  language: Language = "en",
): Promise<Locator> {
  const disclosure = productDetailsDisclosure(page, language)
  if ((await disclosure.getAttribute("aria-expanded")) !== "true") {
    await disclosure.click()
  }
  await expect(disclosure).toHaveAttribute("aria-expanded", "true")
  return productDetails(page, language)
}

/** The roadmap's facts under its title, "Roadmap details" (STY-065 S2). */
export function roadmapFacts(page: Page, language: Language = "en"): Locator {
  return page
    .getByRole("main")
    .getByRole("list", { name: PRODUCT_DETAILS[language].facts, exact: true })
}

/** What the opened "Product details" shows under `term`. */
export function productDetailsField(region: Locator, term: string): Locator {
  return region
    .getByRole("term")
    .filter({ hasText: term })
    .locator("xpath=following-sibling::dd[1]")
}
