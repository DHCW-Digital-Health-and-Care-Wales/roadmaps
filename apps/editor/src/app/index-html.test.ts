import { describe, expect, it } from "vitest"

import indexHtml from "../../index.html?raw"

/**
 * `index.html`'s page description, which link previews show (DEF-044). Vite writes it
 * into every build unchanged, so one sentence serves the Google Sheets and API builds.
 */
describe("the page description", () => {
  const description = new DOMParser()
    .parseFromString(indexHtml, "text/html")
    .querySelector('meta[name="description"]')
    ?.getAttribute("content")

  it("stays, for link previews (DEF-044 S1)", () => {
    expect(description?.trim()).toBeTruthy()
  })

  it("names neither Google nor a spreadsheet, true of either data source (DEF-044 S1)", () => {
    expect(description).not.toMatch(/google|sheets|spreadsheet/i)
  })
})
