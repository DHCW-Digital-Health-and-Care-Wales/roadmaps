import { resolve } from "$app/paths"
import type { ResolvedPathname } from "$app/types"

import { buildSearch } from "./hash-route-url"

/**
 * Builds a hash-router `ResolvedPathname` (`#/...`) from a runtime pathname (and optional
 * query string) using `resolve("/")` as the root prefix, without passing runtime input
 * through SvelteKit's route-ID `resolve()` template expander (which interprets `[param]`,
 * `[x+...]` and `(group)` syntax).
 */
export function resolveHashPath(
  pathname: string,
  search = "",
): ResolvedPathname {
  const root = resolve("/")
  const prefix = root.endsWith("/") ? root : `${root}/`
  const normalisedPath = pathname.replace(/^\/+/, "")
  const normalisedSearch =
    search === "" || search.startsWith("?") ? search : `?${search}`
  return `${prefix}${normalisedPath}${normalisedSearch}` as ResolvedPathname
}

/**
 * Appends a query string built from `params` (omitting `undefined` entries) to an already
 * resolved `ResolvedPathname`.
 */
export function withSearch(
  pathname: ResolvedPathname,
  params: Readonly<Record<string, string | undefined>>,
): ResolvedPathname {
  const search = buildSearch(params)
  return search === "" ? pathname : `${pathname}${search}`
}
