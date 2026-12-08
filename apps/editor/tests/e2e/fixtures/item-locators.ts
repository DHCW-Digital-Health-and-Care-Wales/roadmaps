import type { Locator, Page } from "@playwright/test"

// An item on a roadmap's page, and what it shows, as a user finds them: by its title and
// a field's label. Shared by the Sheets suite and the full-stack suite, so it knows no
// fake.

/** The card or row of the item titled `title`, in the page's content. */
export function itemOf(page: Page, title: string): Locator {
  return page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3, name: title }) })
}

/** What an item's card, an opened row or the opened "Product details" shows under the label `term`. */
export function fieldOf(region: Locator, term: string): Locator {
  return region
    .getByRole("term")
    .filter({ hasText: term })
    .locator("xpath=following-sibling::dd[1]")
}
