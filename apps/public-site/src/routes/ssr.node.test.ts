// @vitest-environment node
import { render } from "svelte/server"
import { describe, expect, it } from "vitest"
import snapshot from "../../e2e/fixtures/roadmaps.json"
import { cy } from "../i18n/locales/cy"
import { en } from "../i18n/locales/en"
import type { Route } from "../lib/router"
import type { Roadmap } from "../lib/types"
import TestApp from "../test/test-app.svelte"

const SITE = "https://example.org/product-roadmaps/"
const [first, second] = snapshot as Roadmap[]
if (!first || !second) throw new Error("The example data has too few roadmaps")

function renderPage(serverRoute: Route, { isRoot = false } = {}) {
  return render(TestApp, {
    props: { serverRoute, siteUrl: SITE, isRoot },
  })
}

describe("SSR prerender markup and head tags", () => {
  it("sends the site root to the English landing page without JavaScript", () => {
    const root = renderPage({ lang: "en", slug: null }, { isRoot: true })
    const english = renderPage({ lang: "en", slug: null })

    expect(root.head).toContain(
      '<meta http-equiv="refresh" content="0; url=/product-roadmaps/en/"/>',
    )
    expect(root.head).toContain("<noscript>")
    expect(root.head).toContain(`<link rel="canonical" href="${SITE}en/"/>`)
    expect(english.head).toContain(
      `<link rel="alternate" hreflang="x-default" href="${SITE}"/>`,
    )
    expect(root.body).toContain(first.meta.title.en)
  })

  it("gives each product its own title, description and canonical URL", () => {
    const { head, body } = renderPage({ lang: "en", slug: first.slug })
    expect(body).toContain(first.meta.title.en)
    expect(head).toContain(
      `<title>${first.meta.family.en}: ${first.meta.title.en} – DHCW roadmaps</title>`,
    )
    expect(head).toContain(
      `property="og:title" content="${first.meta.family.en}: ${first.meta.title.en} – DHCW roadmaps"`,
    )
    expect(head).toContain(
      `<link rel="canonical" href="${SITE}en/${first.slug}/"/>`,
    )
    expect(head).toContain('property="og:description"')
  })

  it("links each page to itself in the other language and to its JSON data", () => {
    const { head, body } = renderPage({ lang: "cy", slug: first.slug })
    for (const lang of ["cy", "en"]) {
      expect(head).toContain(
        `<link rel="alternate" hreflang="${lang}" href="${SITE}${lang}/${first.slug}/"/>`,
      )
    }
    expect(head).toContain('<meta property="og:locale" content="cy_GB"/>')
    expect(head).toContain(
      `<link rel="alternate" type="application/json" href="${SITE}${first.slug}/roadmap.json"/>`,
    )
    expect(body).toContain(`href="/product-roadmaps/en/${first.slug}/"`)
  })

  it("prerenders Welsh content distinctly from English", () => {
    const english = renderPage({ lang: "en", slug: second.slug })
    const welsh = renderPage({ lang: "cy", slug: second.slug })
    expect(second.meta.title.cy).not.toBe("")
    expect(english.body).toContain(second.meta.title.en)
    expect(english.body).not.toContain(second.meta.title.cy)
    expect(welsh.body).toContain(second.meta.title.cy)
    expect(welsh.head).toContain(
      `<title>${second.meta.family.cy}: ${second.meta.title.cy} – `,
    )
  })

  it("lists every roadmap with the search before hydrating", () => {
    const { body } = renderPage({ lang: "en", slug: null })
    for (const roadmap of snapshot as Roadmap[]) {
      expect(body).toContain(roadmap.meta.title.en)
      expect(body).toContain(`href="/product-roadmaps/en/${roadmap.slug}/"`)
    }
    expect(body).toContain('role="search"')
  })

  it("leaves the organisation filter out without JavaScript", () => {
    const landing = renderPage({ lang: "en", slug: null })
    const product = renderPage({ lang: "en", slug: first.slug })
    for (const page of [landing, product]) {
      expect(page.body).not.toContain("Filter by organisation")
    }
    // The pills are plain labels, not toggle buttons.
    expect(product.body).toContain("Cardiff and Vale")
    expect(product.body).not.toContain("aria-pressed")
    // The list-view layout switch needs JavaScript, so it is omitted during SSR.
    expect(product.body).not.toContain("List view")
  })

  it("keeps 404.html out of search results, in both languages", () => {
    const { head, body } = renderPage({ lang: "en", slug: "" })
    expect(head).toContain('<meta name="robots" content="noindex"/>')
    expect(head).not.toContain("canonical")
    expect(body).toContain("We couldn’t find that page.")
    expect(body).toContain('<div lang="cy"')
    expect(body).toContain('href="/product-roadmaps/cy/"')
    expect(body).toContain("data-sveltekit-reload")
    expect(body).toContain(cy.site.phaseBanner)
    expect(body).toContain(en.site.phaseBanner)
  })
})
