import { useNavigate, useRouter } from "@tanstack/react-router"
import { useEffect, useEffectEvent } from "react"

import { useAuth } from "@/features/auth/use-auth"
import { tenantLinks } from "@/features/roadmaps/navigation/workspace-links"

import {
  filterAddress,
  type FilterAddress,
  type Filters,
  filtersIn,
} from "./filters"
import { parseSearch } from "./search-query"

/** The longest search an address or a box holds: as long as the longest title. */
export const MAX_SEARCH_LENGTH = 300

/** What a results page's address holds: what was typed, and the filters by ID. */
export interface SearchAddress extends FilterAddress {
  readonly q?: string | undefined
}

/**
 * The search in an address, which anyone may have written. The router writes text so
 * that it reads the same text back, but reads a bare `?q=2025`, which only a person writes,
 * as a number: such a value is taken as its text.
 */
export function validateSearchAddress(
  search: Record<string, unknown>,
): SearchAddress {
  const { q } = search
  const filters = filterAddress(filtersIn(search))
  if (q === undefined) return filters
  const typed = typeof q === "string" ? q : JSON.stringify(q)
  return { q: typed.slice(0, MAX_SEARCH_LENGTH), ...filters }
}

/** Whether `typed` looks for anything, or leaves anything out. */
export function isSearch(typed: string): boolean {
  const { terms, without } = parseSearch(typed)
  return terms.length > 0 || without.length > 0
}

/** The words to search for in what was typed: none, where it looks for nothing. */
export const wordsIn = (typed: string): string =>
  isSearch(typed) ? typed.trim() : ""

/**
 * Opens the results of what was typed, with any `filters`. Text that looks for nothing
 * opens the page without it, to choose filters alone (STY-322 D4). `resetScroll` is whether
 * the page goes back to its top.
 */
export function useOpenSearch(
  tenantSlug: string,
): (
  typed: string,
  filters?: Filters,
  options?: { resetScroll: boolean },
) => void {
  const navigate = useNavigate()
  return (typed, filters = {}, options = { resetScroll: true }) => {
    void navigate({
      ...tenantLinks(tenantSlug).search(wordsIn(typed), filterAddress(filters)),
      ...options,
    })
  }
}

/**
 * Calls `onAgain` as the search on screen is asked for again, by either box or a link: its
 * address stays as it is, so nothing else tells the page.
 */
export function useSearchedAgain(onAgain: () => void): void {
  const router = useRouter()
  const { state } = useAuth()
  const reload = useEffectEvent(() => {
    // The router reloads the address, too, as the session changes, which is before the
    // page has the new one: nobody has searched, and may be part-way through typing.
    if (router.options.context.auth.getSnapshot() === state) onAgain()
  })
  useEffect(
    () =>
      router.subscribe("onBeforeNavigate", ({ hrefChanged }) => {
        if (!hrefChanged) reload()
      }),
    [router],
  )
}
