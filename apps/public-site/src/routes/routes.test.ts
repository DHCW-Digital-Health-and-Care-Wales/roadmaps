import { isHttpError } from "@sveltejs/kit"
import { describe, expect, it } from "vitest"
import snapshot from "../../e2e/fixtures/roadmaps.json"
import { buildSitemapXml } from "../lib/site-meta"
import type { Roadmap } from "../lib/types"
import { entries as langEntries } from "./[lang=lang]/+page"
import {
  entries as productEntries,
  load as loadProduct,
} from "./[lang=lang]/[slug]/+page"
import { entries as accessibilityEntries } from "./[lang=lang]/accessibility/+page"
import { entries as privacyEntries } from "./[lang=lang]/privacy/+page"
import {
  entries as jsonEntries,
  GET as getRoadmapJson,
} from "./[slug]/roadmap.json/+server"
import { GET as getSitemap } from "./sitemap.xml/+server"

const [first] = snapshot as Roadmap[]
if (!first) throw new Error("The example data has no roadmap")

describe("SvelteKit route entries and loaders", () => {
  it("lists prerender entries for every language, info page and roadmap", () => {
    expect(langEntries()).toEqual([{ lang: "cy" }, { lang: "en" }])
    expect(accessibilityEntries()).toEqual([{ lang: "cy" }, { lang: "en" }])
    expect(privacyEntries()).toEqual([{ lang: "cy" }, { lang: "en" }])
    expect(productEntries()).toEqual(
      ["cy", "en"].flatMap((lang) =>
        (snapshot as Roadmap[]).map(({ slug }) => ({ lang, slug })),
      ),
    )
    expect(jsonEntries()).toEqual(
      (snapshot as Roadmap[]).map(({ slug }) => ({ slug })),
    )
  })

  it("loads a known roadmap and throws HTTP 404 for an unknown slug", async () => {
    const result = await loadProduct({
      params: { lang: "en", slug: first.slug },
    } as Parameters<typeof loadProduct>[0])
    expect(result).toEqual({ roadmap: first })

    let caught: unknown
    try {
      await loadProduct({
        params: { lang: "en", slug: "nope" },
      } as Parameters<typeof loadProduct>[0])
    } catch (err) {
      caught = err
    }
    expect(isHttpError(caught, 404)).toBe(true)
  })

  it("publishes each roadmap’s data as JSON under the Open Government Licence", async () => {
    const response = await getRoadmapJson({
      params: { slug: first.slug },
    } as Parameters<typeof getRoadmapJson>[0])
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toContain("application/json")
    expect(JSON.parse(await response.text())).toEqual({
      ...first,
      licence: {
        name: {
          en: "Open Government Licence v3.0",
          cy: "Trwydded Llywodraeth Agored v3.0",
        },
        url: {
          en: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
          cy: "https://www.nationalarchives.gov.uk/doc/open-government-licence-cymraeg/version/3/",
        },
      },
    })

    let caught: unknown
    try {
      await getRoadmapJson({
        params: { slug: "nope" },
      } as Parameters<typeof getRoadmapJson>[0])
    } catch (err) {
      caught = err
    }
    expect(isHttpError(caught, 404)).toBe(true)
  })

  it("renders sitemap.xml with every canonical URL and no 404 entry", async () => {
    const SITE = "https://example.org/product-roadmaps/"
    const xml = buildSitemapXml(snapshot, SITE)
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>')
    expect(xml).toContain(
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    )
    expect(xml).toContain(`<url><loc>${SITE}en/</loc></url>`)
    expect(xml).toContain(`<url><loc>${SITE}cy/</loc></url>`)
    expect(xml).toContain(`<url><loc>${SITE}en/accessibility/</loc></url>`)
    expect(xml).toContain(`<url><loc>${SITE}cy/privacy/</loc></url>`)
    expect(xml).toContain(`<url><loc>${SITE}en/${first.slug}/</loc></url>`)
    expect(xml).toContain(`<url><loc>${SITE}cy/${first.slug}/</loc></url>`)
    expect(xml).not.toContain("404")

    const response = await getSitemap({} as Parameters<typeof getSitemap>[0])
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toContain("application/xml")
    expect(await response.text()).toContain("</urlset>")
  })

  it("XML-escapes special characters in sitemap <loc> entries", () => {
    const specialRoadmap: Roadmap = {
      ...first,
      slug: "o'reilly",
    }
    const xml = buildSitemapXml(
      [specialRoadmap],
      "https://example.org/a&b/product-roadmaps/",
    )

    expect(xml).toContain(
      "<url><loc>https://example.org/a&amp;b/product-roadmaps/en/o&apos;reilly/</loc></url>",
    )
    expect(xml).not.toContain("a&b")
    expect(xml).not.toContain("o'reilly")
  })
})
