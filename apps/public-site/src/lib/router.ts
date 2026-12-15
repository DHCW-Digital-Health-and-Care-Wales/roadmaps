import { isLanguage, type Language } from "../i18n/languages"
import { findOrganisation } from "./roadmaps"
import { NO_ORG_FILTER, type OrgFilter } from "./types"

/**
 * Path routing: every page sits under its language, `<base><lang>/` for the
 * landing page and `<base><lang>/<slug>/` for a product, so SvelteKit's static
 * adapter prerenders each language and the site works without JavaScript. The
 * site root redirects to a language. The URL hash stays free for in-page links.
 *
 * Matches `paths.base` in `vite.config.ts`. SvelteKit 3 leaves Vite's
 * `import.meta.env.BASE_URL` at `"/"` during production builds, so pure URL
 * helpers use this explicit base path instead.
 */
export const SITE_BASE = "/product-roadmaps/"

/** `lang` is null outside a language folder; `slug` is null on a landing page. */
export interface Route {
  lang: Language | null
  slug: string | null
}

/** Pages that sit beside the roadmaps, under their own slugs. */
export const INFO_PAGE_IDS = ["accessibility", "privacy"] as const
export type InfoPageId = (typeof INFO_PAGE_IDS)[number]

export function isInfoPage(slug: string | null): slug is InfoPageId {
  return INFO_PAGE_IDS.some((id) => id === slug)
}

function decode(value: string) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export function routeFromPath(pathname: string): Route {
  if (!pathname.startsWith(SITE_BASE)) return { lang: null, slug: null }
  const path = pathname
    .slice(SITE_BASE.length)
    .replace(/(^|\/)index\.html$/, "")
    .replace(/\/+$/, "")
  const [first, ...rest] = path.split("/")
  const lang = isLanguage(first) ? first : null
  const slug = lang ? rest.join("/") : path
  return { lang, slug: slug ? decode(slug) : null }
}

/** Strips `SITE_BASE` to produce an app-relative path for SvelteKit `resolve()`, or `null` outside the base. */
export function stripBase(pathname: string): string | null {
  if (pathname === SITE_BASE.slice(0, -1)) return ""
  if (!pathname.startsWith(SITE_BASE)) return null
  return pathname.slice(SITE_BASE.length)
}

/** App-relative path for a product page, or the landing page when `slug` is null or empty. */
export function relativePathFor(lang: Language, slug: string | null): string {
  return slug ? `${lang}/${encodeURIComponent(slug)}/` : `${lang}/`
}

/** App-relative path for a roadmap's published JSON, shared by both languages. */
export function relativeDataPathFor(slug: string): string {
  return `${encodeURIComponent(slug)}/roadmap.json`
}

/** Deployed path for a product page, or the landing page when `slug` is null or empty. */
export function pathFor(lang: Language, slug: string | null): string {
  return `${SITE_BASE}${relativePathFor(lang, slug)}`
}

/** Deployed path for a roadmap's published JSON, shared by both languages. */
export function dataPathFor(slug: string): string {
  return `${SITE_BASE}${relativeDataPathFor(slug)}`
}

/** How a roadmap is laid out: cards by default, or a list with `?view=list`. */
export type View = "cards" | "list"

/** Only exactly `view=list` opts in, so anything else matches the prerender. */
export function viewFromSearch(search: string): View {
  return new URLSearchParams(search).get("view") === "list" ? "list" : "cards"
}

/**
 * The filter in a query string: `org=<id>`, plus `all=no` to leave out
 * all-Wales work. An `org` that no roadmap names is ignored, and `all=no` means
 * nothing when the organisation is all of Wales itself.
 */
export function orgFilterFromSearch(search: string): OrgFilter {
  const params = new URLSearchParams(search)
  const org = findOrganisation(params.get("org"))
  if (!org) return NO_ORG_FILTER
  return {
    org,
    includeNational: org.national || params.get("all") !== "no",
  }
}

/** `href` with the filter's params in place of any it had, keeping the rest. */
export function withOrgFilter(href: string, filter: OrgFilter): string {
  const [beforeHash, hash] = splitAt(href, "#")
  const [path, query] = splitAt(beforeHash, "?")
  const params = new URLSearchParams(query)
  params.delete("org")
  params.delete("all")
  if (filter.org) {
    params.set("org", filter.org.id)
    if (!filter.org.national && !filter.includeNational) {
      params.set("all", "no")
    }
  }
  const search = params.toString()
  return `${path}${search ? `?${search}` : ""}${hash ? `#${hash}` : ""}`
}

function splitAt(value: string, separator: string): [string, string] {
  const at = value.indexOf(separator)
  return at === -1 ? [value, ""] : [value.slice(0, at), value.slice(at + 1)]
}

/** Whether two organisation filters select the same organisation and national setting. */
export const sameOrgFilter = (a: OrgFilter, b: OrgFilter): boolean =>
  a.org?.id === b.org?.id && a.includeNational === b.includeNational

/** Whether two parsed routes point to the same language and slug. */
export const sameRoute = (a: Route, b: Route): boolean =>
  a.lang === b.lang && a.slug === b.slug
