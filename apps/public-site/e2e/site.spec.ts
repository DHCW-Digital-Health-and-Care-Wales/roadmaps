import { readFileSync } from "node:fs"
import { expect, test, type Locator, type Page } from "@playwright/test"
import {
  appReady,
  axeViolations,
  failOnConsoleErrors,
  gotoReady,
  h1,
  waitForApp,
} from "./page-checks.ts"
import { BOTH, MOBILE_ONLY } from "./tags.ts"
import type { Roadmap } from "../src/lib/types.ts"

const roadmaps = JSON.parse(
  readFileSync(new URL("fixtures/roadmaps.json", import.meta.url), "utf8"),
) as Roadmap[]
const [first] = roadmaps
if (!first) throw new Error("The example data has no roadmap")
const title = first.meta.title.en
// Roadmap pages put the family in front of the title.
const fullTitle = (roadmap: Roadmap) =>
  roadmap.meta.family.en
    ? `${roadmap.meta.family.en}: ${roadmap.meta.title.en}`
    : roadmap.meta.title.en
const pageTitle = fullTitle(first)

async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press("Tab")
    if (await target.evaluate((el) => el === document.activeElement)) return
  }
  throw new Error("Target is not reachable with Tab")
}

failOnConsoleErrors()

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false })

  test("a category jump leaves the heading clear and the next Tab reaches its first card", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    await page.goto("en/")
    const tile = page
      .getByRole("navigation", { name: "Browse by category" })
      .getByRole("link")
      .first()
    await tabTo(page, tile)
    await tile.hover()
    await expect(tile).toHaveCSS("outline-color", "rgb(255, 235, 59)")
    await expect(tile).toHaveCSS("box-shadow", /rgb\(33, 43, 50\).*2px/)
    await page.keyboard.press("Enter")
    const section = page.locator("section:target")
    const heading = section.getByRole("heading", { level: 2 })
    await expect(heading).toBeInViewport()
    expect(
      await heading.evaluate((el) => el.getBoundingClientRect().top),
    ).toBeGreaterThan(
      await page
        .locator("header")
        .evaluate((el) => el.getBoundingClientRect().bottom),
    )
    await page.keyboard.press("Tab")
    await expect(section.getByRole("link").first()).toBeFocused()
  })

  test("the site root goes to the English landing page", async ({ page }) => {
    await page.goto("./")
    await expect(page).toHaveURL(/\/product-roadmaps\/en\/$/)
    await expect(h1(page)).toHaveText("Product roadmaps")
  })

  test("the language toggle opens the Welsh page", async ({ page }) => {
    await page.goto(`en/${first.slug}/`)
    await page.getByRole("link", { name: "Cymraeg" }).click()

    await expect(page).toHaveURL(
      new RegExp(`/product-roadmaps/cy/${first.slug}/$`),
    )
    await expect(page.locator("html")).toHaveAttribute("lang", "cy")
    await expect(page.getByRole("heading", { name: "Y trywydd" })).toBeVisible()
    await expect(page).toHaveTitle(`${pageTitle} – Trywyddion IGDC`)
  })

  test("the footer opens the privacy page, which links to all roadmaps", async ({
    page,
  }) => {
    await page.goto("cy/")
    await page.getByRole("link", { name: "Preifatrwydd" }).click()
    await expect(page).toHaveURL(/\/product-roadmaps\/cy\/privacy\/$/)
    await expect(h1(page)).toHaveText("Preifatrwydd")
    await page.getByRole("link", { name: "Gweld pob trywydd" }).click()
    await expect(page).toHaveURL(/\/product-roadmaps\/cy\/$/)
    await expect(h1(page)).toHaveText("Trywyddion cynnyrch")
  })

  test("a Welsh page links the Welsh licence and shows English details whole", async ({
    page,
  }) => {
    await page.goto(`cy/${first.slug}/`)
    await expect(
      page.getByRole("link", { name: "Drwydded Llywodraeth Agored v3.0" }),
    ).toHaveAttribute(
      "href",
      "https://www.nationalarchives.gov.uk/doc/open-government-licence-cymraeg/version/3/",
    )
    // The fixture's "Earlier delivery this year" has English details alone.
    const english = page.locator('ul[lang="en"]', {
      hasText: "What it included",
    })
    await expect(english.locator("li")).toHaveText([
      "What it included",
      "Another thing it included",
    ])
  })

  test("a roadmap's JSON is under the Open Government Licence", async ({
    request,
  }) => {
    const response = await request.get(`${first.slug}/roadmap.json`)
    expect(response.ok()).toBe(true)
    expect(((await response.json()) as { licence: unknown }).licence).toEqual({
      name: {
        en: "Open Government Licence v3.0",
        cy: "Trwydded Llywodraeth Agored v3.0",
      },
      url: {
        en: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
        cy: "https://www.nationalarchives.gov.uk/doc/open-government-licence-cymraeg/version/3/",
      },
    })
  })

  test("a missing page is in Welsh and English", async ({ page }) => {
    await page.goto("cy/nope/")
    await expect(h1(page)).toHaveText(
      "Heb ddod o hyd i’r trywydd / Roadmap not found",
    )
    await page.getByRole("link", { name: "Gweld pob trywydd" }).click()
    await expect(page).toHaveURL(/\/product-roadmaps\/cy\/$/)
    await expect(h1(page)).toHaveText("Trywyddion cynnyrch")
  })
})

test.describe("navigation", () => {
  test("moves between pages without reloading, with back and forward", async ({
    page,
  }) => {
    await gotoReady(page, "en/")
    // Lost if the page reloads.
    await page.evaluate(() => {
      ;(window as unknown as { marker: boolean }).marker = true
    })
    await page.getByRole("link", { name: title }).click()

    await expect(page).toHaveURL(
      new RegExp(`/product-roadmaps/en/${first.slug}/$`),
    )
    await expect(h1(page)).toHaveText(pageTitle)
    await expect(h1(page)).toBeFocused()
    await expect(page).toHaveTitle(`${pageTitle} – DHCW roadmaps`)

    await page.goBack()
    await expect(h1(page)).toHaveText("Product roadmaps")
    await expect(h1(page)).toBeFocused()

    await page.goForward()
    await expect(h1(page)).toHaveText(pageTitle)
    expect(
      await page.evaluate(
        () => (window as unknown as { marker?: boolean }).marker,
      ),
    ).toBe(true)
  })

  test("scrolls to a heading linked in the list view", async ({ page }) => {
    await gotoReady(page, `en/${first.slug}/?view=list#horizon-later`)
    await expect(
      page.getByRole("heading", { level: 2, name: "Later", exact: true }),
    ).toBeInViewport()
  })
})

test.describe("language", () => {
  test("sends the site root to the chosen language", async ({ page }) => {
    await gotoReady(page, "./")
    await expect(page).toHaveURL(/\/product-roadmaps\/en\/$/)
    await page.getByRole("link", { name: "Cymraeg" }).click()

    await expect(page).toHaveURL(/\/product-roadmaps\/cy\/$/)
    await expect(page.locator("html")).toHaveAttribute("lang", "cy")
    await expect(h1(page)).toHaveText("Trywyddion cynnyrch")

    await page.getByRole("link", { name: title }).click()
    await expect(page).toHaveURL(
      new RegExp(`/product-roadmaps/cy/${first.slug}/$`),
    )
    await expect(page.getByRole("heading", { name: "Y trywydd" })).toBeVisible()

    await gotoReady(page, "./")
    await expect(page).toHaveURL(/\/product-roadmaps\/cy\/$/)
    await expect(h1(page)).toHaveText("Trywyddion cynnyrch")
  })
})

test.describe("keyboard", () => {
  test(
    "both language links show the focus fill above their neighbour",
    BOTH,
    async ({ page }) => {
      await gotoReady(page, "en/")
      const group = page.getByRole("group", {
        name: "Dewis iaith / Choose language",
      })
      await expect(group).toHaveCSS("overflow", "visible")

      for (const language of ["Cymraeg", "English"]) {
        const link = group.getByRole("link", { name: language })
        await tabTo(page, link)
        await expect(link).toBeFocused()
        // The inactive link also has a hover fill. Focus must win both states.
        await link.hover()
        await expect(link).toHaveCSS("background-color", "rgb(255, 235, 59)")
        await expect(link).toHaveCSS("color", "rgb(33, 43, 50)")
        await expect(link).toHaveCSS(
          "box-shadow",
          "rgb(33, 43, 50) 0px 4px 0px 0px",
        )
        expect(
          await link.evaluate((element) => {
            const sibling = Array.from(
              element.parentElement?.children ?? [],
            ).find((child) => child !== element)
            if (!sibling) throw new Error("The link has no sibling")
            return (
              getComputedStyle(element).position === "relative" &&
              Number(getComputedStyle(element).zIndex) >
                (Number(getComputedStyle(sibling).zIndex) || 0)
            )
          }),
        ).toBe(true)

        await page.keyboard.press("Enter")
        await expect(link).toHaveAttribute("aria-current", "page")
        await expect(link).toBeFocused()
        await expect(link).toHaveCSS(
          "box-shadow",
          "rgb(33, 43, 50) 0px -4px 0px 0px inset",
        )
      }
    },
  )

  test("focus follows the search field, whole product card and list button", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    await gotoReady(page, "cy/")
    const search = page.getByRole("searchbox")
    await tabTo(page, search)
    await expect(search).toHaveCSS("outline-color", "rgb(255, 235, 59)")
    await expect(search).toHaveCSS(
      "box-shadow",
      /rgb\(33, 43, 50\).*2px.*inset/,
    )
    const product = page.getByRole("link", { name: title })
    await tabTo(page, product)
    const card = page.getByRole("listitem").filter({ has: product }).last()
    await card.hover()
    await expect(card).toHaveCSS("outline-color", "rgb(255, 235, 59)")
    await expect(card).toHaveCSS("box-shadow", /rgb\(33, 43, 50\).*2px/)
    expect(
      await card.evaluate((el) => el.getBoundingClientRect().top),
    ).toBeGreaterThan(
      await page
        .locator("header")
        .evaluate((el) => el.getBoundingClientRect().bottom),
    )
    await gotoReady(page, `en/${first.slug}/?view=list`)
    const button = page.locator("#roadmap button[aria-expanded]").first()
    await tabTo(page, button)
    await expect(button).toHaveCSS("background-color", "rgb(255, 235, 59)")
    await expect(button).toHaveCSS(
      "box-shadow",
      "rgb(33, 43, 50) 0px 2px 0px 0px",
    )
    await page.keyboard.press("Enter")
    await expect(button).toHaveAttribute("aria-expanded", "true")
  })

  test("the skip link jumps past the header", async ({ page }) => {
    await gotoReady(page, `en/${first.slug}/`)
    await page.keyboard.press("Tab")
    const skip = page.getByRole("link", { name: "Skip to content" })
    await expect(skip).toBeFocused()
    await expect(skip).toBeInViewport()

    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(/#main-content$/)
    await page.keyboard.press("Tab")
    await expect(page.locator("main :focus")).toHaveCount(1)
  })
})

test.describe("landing page", () => {
  test(
    "the no-match action restores filter focus and results reflow",
    MOBILE_ONLY,
    async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 })
      await gotoReady(page, "en/?org=cavuhb")
      const search = page.getByRole("searchbox")
      await search.fill("zzzzz")
      await expect(page.getByRole("search").getByRole("status")).toContainText(
        "Showing 0",
      )
      const clear = page.getByRole("button", { name: "Show all organisations" })
      await expect(clear).toBeVisible()
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(320)
      await clear.click()
      await expect(
        page.getByRole("combobox", { name: "Organisation" }),
      ).toBeFocused()
      await search.clear()
      await expect(page.getByRole("heading", { level: 3 })).toHaveCount(
        roadmaps.length,
      )
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(320)
    },
  )

  test("jumps to a category", async ({ page }) => {
    const category = roadmaps.find((r) => r.meta.category)?.meta.category
    if (!category) throw new Error("The fixture needs a categorised roadmap")
    await gotoReady(page, "en/")
    const categories = page.getByRole("navigation", {
      name: "Browse by category",
    })
    await categories.getByRole("link", { name: category.name.en }).click()
    await expect(page).toHaveURL(new RegExp(`#category-${category.key}$`))
    await expect(
      page.getByRole("heading", { level: 2, name: category.name.en }),
    ).toBeInViewport()
  })

  async function gateSnapshot(page: Page) {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let markRequested: () => void = () => undefined
    const requested = new Promise<void>((resolve) => {
      markRequested = resolve
    })
    await page.route("**/assets/roadmaps-*.json", async (route) => {
      markRequested()
      await gate
      await route.continue()
    })
    return { requested, release }
  }

  for (const path of ["en/", "en/?org=cavuhb"]) {
    test(`keeps a search typed while the snapshot loads on ${path}`, async ({
      page,
    }) => {
      const snapshot = await gateSnapshot(page)
      await page.goto(path, { waitUntil: "commit" })
      await snapshot.requested
      await expect(appReady(page)).toHaveCount(0)
      const search = page.getByRole("searchbox")
      await search.click()
      await search.fill("zzzz")

      snapshot.release()
      await waitForApp(page)
      await expect(
        page.getByText(/No roadmaps match your search/),
      ).toBeVisible()
      await expect(search).toHaveValue("zzzz")
      await expect(search).toBeFocused()

      // Clearing the search and returning from another page must not restore it.
      await search.fill("")
      await expect(page.getByRole("heading", { level: 3 })).toHaveCount(
        roadmaps.length,
      )
      await page.getByRole("link", { name: "Privacy" }).click()
      await expect(h1(page)).toHaveText("Privacy")
      await page.goBack()
      await expect(search).toHaveValue("")
      await expect(page.getByRole("heading", { level: 3 })).toHaveCount(
        roadmaps.length,
      )
    })
  }

  test("keeps focus on a surviving roadmap link in view on narrow filtered load", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    const snapshot = await gateSnapshot(page)
    await page.goto("en/?org=cavuhb", { waitUntil: "commit" })
    await snapshot.requested
    const search = page.getByRole("searchbox")
    await search.click()
    // Family name matches only the first roadmap (not the word "a" in both).
    await search.fill(first.meta.family.en)
    const link = page.getByRole("link", { name: title })
    await tabTo(page, link)
    await expect(link).toBeFocused()

    snapshot.release()
    await waitForApp(page)
    await expect(page.getByRole("heading", { level: 3 })).toHaveCount(1)
    await expect(search).toHaveValue(first.meta.family.en)
    await expect(link).toBeFocused()
    await expect(link).toBeInViewport()
  })

  test("keeps focus on a same-page fragment link during pending search load", async ({
    page,
  }) => {
    const category = roadmaps.find((r) => r.meta.category)?.meta.category
    if (!category) throw new Error("The fixture needs a categorised roadmap")
    const snapshot = await gateSnapshot(page)
    await page.goto("en/", { waitUntil: "commit" })
    await snapshot.requested
    const search = page.getByRole("searchbox")
    await search.click()
    await search.fill(first.meta.family.en)
    const tile = page
      .getByRole("navigation", { name: "Browse by category" })
      .getByRole("link", { name: new RegExp(category.name.en) })
    await tile.focus()
    await expect(tile).toBeFocused()

    snapshot.release()
    await waitForApp(page)
    await expect(page.getByRole("heading", { level: 3 })).toHaveCount(1)
    await expect(tile).toBeFocused()
  })
})

test.describe("organisation filter", () => {
  // Where an element is on screen, to check it doesn't jump.
  const top = (locator: Locator) =>
    locator.evaluate((element) => element.getBoundingClientRect().top)
  // Chromium keeps content in place by itself as the page changes above it,
  // which would hide a failure to; Safari doesn't.
  const withoutScrollAnchoring = (page: Page) =>
    page.addStyleTag({ content: "* { overflow-anchor: none }" })

  test("filters the landing page and carries the filter to a roadmap and back", async ({
    page,
  }) => {
    await gotoReady(page, "en/")
    await page.getByText("Filter by organisation").click()
    await page
      .getByRole("combobox", { name: "Organisation" })
      .selectOption("cavuhb")
    await expect(page).toHaveURL(/\/en\/\?org=cavuhb$/)

    await page.getByRole("checkbox", { name: "Include all-Wales work" }).click()
    await expect(page).toHaveURL(/\?org=cavuhb&all=no$/)

    await page.getByRole("link", { name: title }).click()
    await expect(page).toHaveURL(
      new RegExp(`/en/${first.slug}/\\?org=cavuhb&all=no$`),
    )
    await expect(h1(page)).toBeFocused()

    await page.getByRole("link", { name: "Cymraeg" }).click()
    await expect(page).toHaveURL(/\/cy\/.*\?org=cavuhb&all=no$/)
    await page.goBack()

    await page.goBack()
    await expect(h1(page)).toHaveText("Product roadmaps")
    await expect(
      page.getByRole("combobox", { name: "Organisation" }),
    ).toHaveValue("cavuhb")
    await expect(
      page.getByRole("checkbox", { name: "Include all-Wales work" }),
    ).not.toBeChecked()

    await page.goForward()
    await expect(h1(page)).toHaveText(pageTitle)
  })

  test("a pill filters the roadmap and keeps its card in place", async ({
    page,
  }) => {
    await gotoReady(page, `en/${first.slug}/`)
    await withoutScrollAnchoring(page)
    const pill = page
      .getByRole("button", { name: "Filter by Cardiff and Vale" })
      .first()
    // Below the sticky header, with filtered-out items above it.
    await pill.evaluate((element) => {
      element.scrollIntoView({ block: "center", behavior: "instant" })
    })
    const before = await top(pill)

    await pill.click()
    await expect(page).toHaveURL(/\?org=cavuhb$/)
    await expect(pill).toHaveAttribute("aria-pressed", "true")
    await expect(pill).toBeFocused()
    expect(Math.abs((await top(pill)) - before)).toBeLessThanOrEqual(1)
    await expect(
      page.getByRole("heading", { name: "Recently shipped work" }),
    ).toHaveCount(0)
    await expect(
      page.getByRole("status").filter({ hasText: "Cardiff and Vale" }),
    ).toHaveCount(1)

    await pill.click()
    await expect(page).not.toHaveURL(/org=/)
    await expect(pill).toHaveAttribute("aria-pressed", "false")
    await expect(pill).toBeFocused()
  })

  test("keyboard focus wins over a selected pill's hover fill in Welsh", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    await gotoReady(page, `cy/${first.slug}/`)
    const pill = page
      .getByRole("button", { name: /Hidlo yn ôl Caerdydd/ })
      .first()
    await tabTo(page, pill)
    await page.keyboard.press("Space")
    await pill.hover()
    await expect(pill).toBeFocused()
    await expect(pill).toHaveCSS("background-color", "rgb(255, 235, 59)")
    await expect(pill).toHaveCSS("color", "rgb(33, 43, 50)")
    // Only when focus leaves should the selected pill's blue hover fill show.
    await page.keyboard.press("Tab")
    await expect(pill).toHaveCSS("background-color", "rgb(50, 89, 138)")
  })

  test("an empty section shows its hidden items in place", async ({ page }) => {
    await gotoReady(page, `en/${first.slug}/?org=cavuhb`)
    await withoutScrollAnchoring(page)
    const section = page.getByRole("region", { name: /^Recently delivered/ })
    const show = section.getByRole("button", { name: "Show 1 hidden item" })
    // The button just below the header, with the section's heading above the
    // screen and filtered-out items above that.
    await show.evaluate((element) => {
      element.scrollIntoView({ block: "start", behavior: "instant" })
    })
    expect(await top(section.getByRole("heading").first())).toBeLessThan(0)
    const before = await top(section)

    await show.click()
    await expect(page).not.toHaveURL(/org=/)
    const card = section.getByRole("heading", {
      name: "Recently shipped work",
    })
    await expect(card).toBeFocused()
    await expect(card).toBeInViewport()
    expect(Math.abs((await top(section)) - before)).toBeLessThanOrEqual(1)
  })

  test("the header opens the filter", BOTH, async ({ page, isMobile }) => {
    await gotoReady(page, `en/${first.slug}/?org=cavuhb`)
    await page
      .getByRole("banner")
      .getByRole("button", {
        name: isMobile
          ? "Filtered by: Cardiff and Vale"
          : "Filtered by organisation: Cardiff and Vale",
      })
      .click()
    const select = page.getByRole("combobox", { name: "Organisation" })
    await expect(select).toBeFocused()
    await expect(select).toBeInViewport()
  })

  test(
    "the header clears the filter, keeping the first card in place",
    BOTH,
    async ({ page }) => {
      await gotoReady(page, `en/${first.slug}/?org=cavuhb`)
      await withoutScrollAnchoring(page)
      await page.locator("#roadmap").evaluate((element) => {
        element.scrollIntoView({ block: "start", behavior: "instant" })
      })
      // The first card on screen, which the filtered-out item above would move.
      const card = page.getByRole("article").filter({
        has: page.getByRole("heading", {
          name: "Example card with every column",
        }),
      })
      const before = await top(card)

      const clear = page
        .getByRole("banner")
        .getByRole("button", { name: "Clear filter" })
      await clear.click()
      await expect(page).not.toHaveURL(/org=/)
      await expect(clear).toHaveCount(0)
      expect(Math.abs((await top(card)) - before)).toBeLessThanOrEqual(1)
      await expect(card.locator("[data-filter-focus]")).toBeFocused()
    },
  )

  test(
    "fits a 320px screen, clear of the header and without scrolling sideways",
    MOBILE_ONLY,
    async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 })
      for (const path of ["en/?org=cavuhb", `cy/${first.slug}/?org=cavuhb`]) {
        await gotoReady(page, path)
        // The strip under the header doesn't cover the top of the page.
        expect(
          await page.evaluate(() => {
            const header = document.querySelector("header")
            const intro = document.querySelector("main section")
            if (!header || !intro) throw new Error("The page has no header")
            return (
              intro.getBoundingClientRect().top +
                parseFloat(getComputedStyle(intro).paddingTop) >
              header.getBoundingClientRect().bottom
            )
          }),
        ).toBe(true)
        // Open on the landing page while filtered, but not on a roadmap.
        const filter = page.locator("#org-filter")
        if ((await filter.getAttribute("open")) === null) {
          await filter.locator("summary").click()
        }
        await expect(
          page.getByRole("combobox", { name: /Organisation|Sefydliad/ }),
        ).toBeVisible()
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        ).toBe(true)
      }
    },
  )
})

test.describe("mobile menu", () => {
  test(
    "tabbing out closes the menu above the next link",
    MOBILE_ONLY,
    async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 })
      await gotoReady(page, `en/${first.slug}/`)
      const button = page.getByRole("button", { name: "Open menu" })
      await tabTo(page, button)
      await page.keyboard.press("Enter")
      const menu = page.locator("#mobile-nav")
      await tabTo(page, menu.getByRole("link").last())
      await page.keyboard.press("Tab")
      await expect(menu).toBeHidden()
      const link = page.locator("main a:focus")
      await expect(link).toBeInViewport()
      expect(
        await link.evaluate((el) => el.getBoundingClientRect().top),
      ).toBeGreaterThan(
        await page
          .locator("header")
          .evaluate((el) => el.getBoundingClientRect().bottom),
      )
    },
  )

  test(
    "opens, lists the sections and closes after choosing one",
    MOBILE_ONLY,
    async ({ page }) => {
      await gotoReady(page, `en/${first.slug}/`)

      const button = page.getByRole("button", { name: "Open menu" })
      await expect(button).toHaveAttribute("aria-expanded", "false")
      await button.click()

      const menu = page.locator("#mobile-nav")
      await expect(menu).toBeVisible()
      await expect(
        page.getByRole("button", { name: "Close menu" }),
      ).toHaveAttribute("aria-expanded", "true")

      await menu.getByRole("link", { name: "The roadmap" }).click()
      await expect(menu).toBeHidden()
      await expect(page).toHaveURL(/#roadmap$/)
    },
  )
})

test.describe("short screens, such as 400% zoom", () => {
  test("the header scrolls away and Back to top stays in view", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 256 })
    // With the filter strip, whose taller-header offsets this overrides.
    await gotoReady(page, `en/${first.slug}/?org=cavuhb`)
    const roadmapTop = await page.evaluate(() => {
      const roadmap = document.getElementById("roadmap")
      if (!roadmap) throw new Error("The page has no roadmap")
      roadmap.scrollIntoView({ behavior: "instant" })
      return roadmap.getBoundingClientRect().top
    })
    expect(roadmapTop).toBeCloseTo(16, 0)
    expect(
      await page
        .locator("header")
        .evaluate((el) => el.getBoundingClientRect().bottom),
    ).toBeLessThanOrEqual(0)

    const backToTop = page.getByRole("link", { name: "Back to top" })
    await expect(backToTop).toBeVisible()

    await page.setViewportSize({ width: 320, height: 640 })
    await expect(page.locator("header")).toHaveCSS("position", "fixed")
  })
})

test.describe("accessibility (axe, including colour contrast)", () => {
  const pages = {
    landing: "",
    product: `${first.slug}/`,
    "not found": "nope/",
    accessibility: "accessibility/",
    privacy: "privacy/",
    "filtered landing": "?org=cavuhb",
    "filtered product": `${first.slug}/?org=cavuhb&all=no`,
    "product list": `${first.slug}/?view=list`,
    "filtered product list": `${first.slug}/?view=list&org=sbuhb`,
  }

  // Desktop scans every page in both languages. A phone's header differs on the
  // product and filtered pages (the menu button, the filter strip); the list
  // view's header is the card view's, so a phone skips the list pages and scans
  // these in English.
  const phonePages = ["product", "filtered landing", "filtered product"]

  for (const lang of ["en", "cy"]) {
    for (const [name, path] of Object.entries(pages)) {
      const onPhone = lang === "en" && phonePages.includes(name)
      test(`${name} page in ${lang}`, onPhone ? BOTH : {}, async ({ page }) => {
        await gotoReady(page, `${lang}/${path}`)
        await expect(h1(page)).toBeVisible()
        expect(await axeViolations(page)).toEqual([])
      })
    }
  }
})
