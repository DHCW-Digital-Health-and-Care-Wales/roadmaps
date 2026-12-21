import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { expect, test, type Page, type TestInfo } from "@playwright/test"
import { CONTENT_LICENCE } from "../../src/lib/links.ts"
import { organisationId } from "../../src/lib/organisations.ts"
import type { Localised, Roadmap } from "../../src/lib/types.ts"
import { validateSnapshot } from "../../scripts/roadmap-schema.ts"
import {
  axeViolations,
  failOnConsoleErrors,
  gotoReady,
  h1,
} from "../page-checks.ts"

/**
 * The site as built from whatever snapshot the build read (STY-158 S4): in CI, the
 * public read API's answer for a local seeded tenant. Checks hold for any data, so
 * nothing here names a roadmap; e2e/site.spec.ts holds the site's behaviour against
 * the example data. Each page's screenshot is attached to the report, for a person
 * to look at.
 */
const DATA = resolve(
  import.meta.dirname,
  "../..",
  process.env.ROADMAPS_DATA ?? ".data/roadmaps.json",
)
const roadmaps: Roadmap[] = validateSnapshot(
  JSON.parse(readFileSync(DATA, "utf8")),
)
const LANGS = ["en", "cy"] as const

const inLang = (text: Localised, lang: (typeof LANGS)[number]) =>
  text[lang].trim() || text.en

// The first organisation any roadmap's items name, to filter by.
const firstOrganisation = roadmaps.flatMap((r) => r.organisations)[0]

async function attachScreenshot(page: Page, testInfo: TestInfo, name: string) {
  await testInfo.attach(name, {
    body: await page.screenshot({ fullPage: true }),
    contentType: "image/png",
  })
}

failOnConsoleErrors()

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false })

  for (const lang of LANGS) {
    test(`every roadmap is prerendered in ${lang} and listed on the landing page`, async ({
      page,
    }) => {
      await page.goto(`${lang}/`)
      await expect(h1(page)).toBeVisible()
      for (const roadmap of roadmaps) {
        await expect(
          page.locator(`main a[href$="/${lang}/${roadmap.slug}/"]`).first(),
        ).toBeVisible()
      }

      for (const roadmap of roadmaps) {
        const response = await page.goto(`${lang}/${roadmap.slug}/`)
        expect(response?.status()).toBe(200)
        await expect(h1(page)).toContainText(inLang(roadmap.meta.title, lang))
      }
    })
  }
})

test("each roadmap's JSON is published under the site's own licence", async ({
  request,
}) => {
  for (const roadmap of roadmaps) {
    const response = await request.get(`${roadmap.slug}/roadmap.json`)
    expect(response.status()).toBe(200)
    const json = (await response.json()) as { slug: string; licence: unknown }
    expect(json.slug).toBe(roadmap.slug)
    expect(json.licence).toEqual(CONTENT_LICENCE)
  }
})

test.describe("accessibility (axe)", () => {
  const pages: [string, string][] = [
    ["landing", ""],
    ...roadmaps.map((r): [string, string] => [r.slug, `${r.slug}/`]),
  ]
  if (firstOrganisation) {
    const filter = `?org=${organisationId(firstOrganisation.code)}`
    const [first] = roadmaps
    pages.push(["filtered landing", filter])
    if (first) pages.push(["filtered roadmap", `${first.slug}/${filter}`])
  }

  for (const lang of LANGS) {
    for (const [name, path] of pages) {
      test(`${name} page in ${lang}`, async ({ page }, testInfo) => {
        await gotoReady(page, `${lang}/${path}`)
        await expect(h1(page)).toBeVisible()
        const violations = await axeViolations(page)
        await attachScreenshot(page, testInfo, `${lang}-${name}`)
        expect(violations).toEqual([])
      })
    }
  }
})

test("the filtered pages on a phone, for a person to look at", async ({
  page,
}, testInfo) => {
  test.skip(!firstOrganisation, "No roadmap names an organisation")
  const filter = `?org=${organisationId(firstOrganisation?.code ?? "")}`
  await page.setViewportSize({ width: 375, height: 800 })
  for (const lang of LANGS) {
    await gotoReady(page, `${lang}/${filter}`)
    await expect(h1(page)).toBeVisible()
    await attachScreenshot(page, testInfo, `${lang}-filtered-landing-phone`)
  }
})
