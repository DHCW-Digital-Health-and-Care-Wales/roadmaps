import { useNavigate, useRouter } from "@tanstack/react-router"
import { useEffect, useEffectEvent } from "react"

import { useAuth } from "@/features/auth/use-auth"
import { tenantLinks } from "@/features/roadmaps/navigation/workspace-links"

import { parseSearch } from "./search-query"

/** The longest search an address or a box holds: as long as the longest title. */
export const MAX_SEARCH_LENGTH = 300

/** What a results page's address holds: what was typed. */
export interface SearchAddress {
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
  if (q === undefined) return {}
  const typed = typeof q === "string" ? q : JSON.stringify(q)
  return { q: typed.slice(0, MAX_SEARCH_LENGTH) }
}

/** Whether `typed` looks for anything, or leaves anything out. */
export function isSearch(typed: string): boolean {
  const { terms, without } = parseSearch(typed)
  return terms.length > 0 || without.length > 0
}

/**
 * Opens the results of what was typed, and tells whether it did: text that looks for
 * nothing opens nothing (STY-320 D7).
 */
export function useOpenSearch(tenantSlug: string): (typed: string) => boolean {
  const navigate = useNavigate()
  return (typed) => {
    if (!isSearch(typed)) return false
    void navigate(tenantLinks(tenantSlug).search(typed.trim()))
    return true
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
