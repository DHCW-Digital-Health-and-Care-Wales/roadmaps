import { asset } from "$app/paths"

/** Any URL-shaped value, including `URL`, SvelteKit 3's `ReadonlyURL` (`page.url`) and `Location`. */
export type HashRouteUrlInput = Pick<URL, "hash" | "pathname" | "search">

/** The route portion extracted from a SvelteKit 3 hash-router URL. */
export interface HashRouteUrl {
  readonly pathname: string
  readonly search: string
  readonly searchParams: URLSearchParams
  readonly href: string
}

const BASE_PROBE_ASSET = "favicon.svg"
const BASE_PROBE_SUFFIX = `/${BASE_PROBE_ASSET}`

/**
 * Derives SvelteKit's configured `paths.base` (e.g. `"/roadmaps"` or `""`) from
 * `$app/paths` `asset()`, since SvelteKit 3 no longer exports `base` directly.
 */
function defaultBasePath(): string {
  const resolved = asset(BASE_PROBE_ASSET)
  if (!resolved.startsWith("/") || !resolved.endsWith(BASE_PROBE_SUFFIX)) {
    return ""
  }
  return resolved.slice(0, -BASE_PROBE_SUFFIX.length)
}

function normaliseBasePath(basePath: string): string {
  const trimmed = basePath.replace(/\/+$/, "")
  if (trimmed === "") return ""
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`
}

function stripBasePath(pathname: string, basePath: string): string {
  const normalisedBase = normaliseBasePath(basePath)
  if (normalisedBase === "") return pathname || "/"
  if (pathname === normalisedBase) return "/"
  if (pathname.startsWith(`${normalisedBase}/`)) {
    return pathname.slice(normalisedBase.length) || "/"
  }
  return pathname || "/"
}

/**
 * Extracts the route pathname, query string and search params from a SvelteKit 3 hash-mode
 * URL (`http://host/#/dhcw/roadmaps/a?x=1` → `{ pathname: "/dhcw/roadmaps/a", search: "?x=1", ... }`).
 *
 * In `router: { type: "hash" }` mode, SvelteKit places the route inside `url.hash` while
 * `url.pathname` stays `"/"` (or the app's base path) and `url.search` stays `""`.
 * Handles empty hashes (`""`, `"#"`, `"#/"`), nested fragments (`#/a#main-content`), strips
 * the configured base path when falling back to `url.pathname`, and falls back to
 * `url.pathname` + `url.search` when a non-hash URL is passed in tests.
 */
export function parseHashRouteUrl(
  url: HashRouteUrlInput,
  basePath: string = defaultBasePath(),
): HashRouteUrl {
  if (url.hash.startsWith("#/")) {
    const raw = url.hash.slice(1)
    const fragmentAt = raw.indexOf("#")
    const routePart = fragmentAt === -1 ? raw : raw.slice(0, fragmentAt)
    const searchAt = routePart.indexOf("?")
    const pathname =
      (searchAt === -1 ? routePart : routePart.slice(0, searchAt)) || "/"
    const rawSearch = searchAt === -1 ? "" : routePart.slice(searchAt + 1)
    const search = rawSearch === "" ? "" : `?${rawSearch}`
    return {
      pathname,
      search,
      searchParams: new URLSearchParams(rawSearch),
      href: `${pathname}${search}`,
    }
  }

  const pathname = stripBasePath(url.pathname, basePath)
  const search = url.search
  return {
    pathname,
    search,
    searchParams: new URLSearchParams(search),
    href: `${pathname}${search}`,
  }
}

/**
 * Builds a query string (`"?a=b"`) from defined entries, or `""` when none are defined.
 * Entries whose value is `undefined` are omitted.
 */
export function buildSearch(
  params: Readonly<Record<string, string | undefined>>,
): string {
  const searchParams = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      searchParams.set(key, value)
    }
  }
  const encoded = searchParams.toString()
  return encoded === "" ? "" : `?${encoded}`
}

function normaliseRoutePath(path: string): string {
  const withoutHash = path.startsWith("#/") ? path.slice(1) : path
  const fragmentAt = withoutHash.indexOf("#")
  const withoutFragment =
    fragmentAt === -1 ? withoutHash : withoutHash.slice(0, fragmentAt)
  const searchAt = withoutFragment.indexOf("?")
  const pathname =
    searchAt === -1 ? withoutFragment : withoutFragment.slice(0, searchAt)
  const trimmed = pathname.replace(/\/+$/, "")
  return trimmed === "" ? "/" : trimmed
}

/**
 * Whether `currentPathname` matches `targetPath` after normalising trailing slashes
 * (and stripping a leading `#` or query/fragment on a resolved hash href), for
 * `aria-current="page"`.
 */
export function isActiveRoutePath(
  currentPathname: string,
  targetPath: string,
): boolean {
  return normaliseRoutePath(currentPathname) === normaliseRoutePath(targetPath)
}
