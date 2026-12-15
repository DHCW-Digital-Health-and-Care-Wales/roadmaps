import {
  catalogues,
  defaultLanguage,
  localise,
  supportedLanguages,
  type Language,
} from "../i18n"
import { INFO_PAGES } from "./info-pages"
import { roadmapSummary, titleWithFamily } from "./roadmap-helpers"
import {
  dataPathFor,
  INFO_PAGE_IDS,
  pathFor,
  SITE_BASE,
  type InfoPageId,
} from "./router"
import type { Roadmap } from "./types"

export interface PageMeta {
  readonly lang: Language
  readonly siteName: string
  readonly title: string
  readonly description: string
  readonly image: string
  readonly locale: string
  readonly alternateLocale: string
  /** Canonical URL, or `null` for not-found pages (which emit `noindex`). */
  readonly url: string | null
  readonly alternates: readonly (readonly [hreflang: string, href: string])[]
  readonly json?: string | undefined
}

const LOCALES: Record<Language, string> = { en: "en_GB", cy: "cy_GB" }

function urlFor(path: string, siteUrl: string): string {
  return new URL(path.slice(SITE_BASE.length), siteUrl).href
}

function alternatesFor(
  slug: string | null,
  siteUrl: string,
): [string, string][] {
  return supportedLanguages.map((lang) => [
    lang,
    urlFor(pathFor(lang, slug), siteUrl),
  ])
}

function buildMeta(
  siteUrl: string,
  options: {
    lang: Language
    title: string
    description: string
    url: string | null
    alternates?: readonly (readonly [string, string])[]
    json?: string | undefined
  },
): PageMeta {
  const otherLang: Language = options.lang === "en" ? "cy" : "en"
  return {
    lang: options.lang,
    siteName: catalogues[options.lang].site.title,
    title: options.title,
    description: options.description,
    image: new URL("Timeline.png", siteUrl).href,
    locale: LOCALES[options.lang],
    alternateLocale: LOCALES[otherLang],
    url: options.url,
    alternates: options.alternates ?? [],
    json: options.json,
  }
}

function pageTitle(heading: string | null, lang: Language): string {
  const site = catalogues[lang].site.title
  return heading ? `${heading} – ${site}` : site
}

/** Head metadata for a language landing page (`/<lang>/`) or the site root (`/`). */
export function landingPageMeta(
  lang: Language,
  siteUrl: string = __SITE_URL__,
): PageMeta {
  const rootUrl = urlFor(SITE_BASE, siteUrl)
  return buildMeta(siteUrl, {
    lang,
    title: pageTitle(null, lang),
    description: catalogues[lang].landing.intro,
    url: urlFor(pathFor(lang, null), siteUrl),
    alternates: [...alternatesFor(null, siteUrl), ["x-default", rootUrl]],
  })
}

/** Head metadata for an info page (`/<lang>/accessibility/` or `/<lang>/privacy/`). */
export function infoPageMeta(
  lang: Language,
  page: InfoPageId,
  siteUrl: string = __SITE_URL__,
): PageMeta {
  const { heading, paragraphs } = INFO_PAGES[page](catalogues[lang])
  return buildMeta(siteUrl, {
    lang,
    title: pageTitle(heading, lang),
    description: paragraphs[0],
    url: urlFor(pathFor(lang, page), siteUrl),
    alternates: alternatesFor(page, siteUrl),
  })
}

/** Head metadata for a single product roadmap page (`/<lang>/<slug>/`). */
export function roadmapPageMeta(
  lang: Language,
  roadmap: Roadmap,
  siteUrl: string = __SITE_URL__,
): PageMeta {
  const strings = catalogues[lang]
  const summary = roadmapSummary(roadmap.meta)
  return buildMeta(siteUrl, {
    lang,
    title: pageTitle(localise(titleWithFamily(roadmap.meta), lang), lang),
    description: summary ? localise(summary, lang) : strings.roadmap.intro,
    url: urlFor(pathFor(lang, roadmap.slug), siteUrl),
    alternates: alternatesFor(roadmap.slug, siteUrl),
    json: urlFor(dataPathFor(roadmap.slug), siteUrl),
  })
}

/**
 * Head metadata for a not-found page. When `slug` is empty (the static
 * `404.html` and no-JS missing pages), title and description are bilingual
 * Welsh / English; otherwise they are in `lang`.
 */
export function notFoundPageMeta(
  lang: Language,
  slug: string,
  siteUrl: string = __SITE_URL__,
): PageMeta {
  if (!slug) {
    const bilingual = (key: "heading" | "generic") =>
      `${catalogues.cy.notFound[key]} / ${catalogues.en.notFound[key]}`
    return buildMeta(siteUrl, {
      lang: defaultLanguage,
      title: bilingual("heading"),
      description: bilingual("generic"),
      url: null,
    })
  }
  const strings = catalogues[lang]
  return buildMeta(siteUrl, {
    lang,
    title: pageTitle(strings.notFound.heading, lang),
    description: strings.notFound.body({ slug }),
    url: null,
  })
}

/**
 * Every unique canonical page URL in the built site, for `sitemap.xml`.
 * No `robots.txt`: crawlers only read it from the root of the domain, which a
 * GitHub Pages project site doesn't control.
 */
function sitemapUrls(
  roadmaps: readonly Roadmap[],
  siteUrl: string = __SITE_URL__,
): string[] {
  const urls = new Set<string>()
  // Include the default language landing URL first, matching previous output.
  urls.add(urlFor(pathFor(defaultLanguage, null), siteUrl))
  for (const lang of supportedLanguages) {
    urls.add(urlFor(pathFor(lang, null), siteUrl))
    for (const id of INFO_PAGE_IDS) {
      urls.add(urlFor(pathFor(lang, id), siteUrl))
    }
    for (const { slug } of roadmaps) {
      urls.add(urlFor(pathFor(lang, slug), siteUrl))
    }
  }
  return [...urls]
}

const XML_ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
}

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => XML_ESCAPES[char] ?? char)
}

/** Builds the prerendered `sitemap.xml` body. */
export function buildSitemapXml(
  roadmaps: readonly Roadmap[],
  siteUrl: string = __SITE_URL__,
): string {
  const urls = sitemapUrls(roadmaps, siteUrl)
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((url) => `  <url><loc>${escapeXml(url)}</loc></url>`),
    "</urlset>",
    "",
  ].join("\n")
}
