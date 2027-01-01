import { useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"

import { tenantLinks } from "@/features/roadmaps/navigation/workspace-links"

import { parseSearch } from "./search-query"
import { checkSearchReads } from "./use-search-reads"

/** The longest search an address or a box holds. */
export const MAX_SEARCH_LENGTH = 200

/** What a results page's address holds: what was typed. */
export interface SearchAddress {
  readonly q?: string | undefined
}

/**
 * The search in an address, which anyone may have written. The router reads `?q=2025` as a
 * number, so a value that is no string is put back as it was written.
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
 * nothing opens nothing (STY-320 D7). The results on screen for the same words are checked
 * again, as their address doesn't change.
 */
export function useOpenSearch(tenantSlug: string): (typed: string) => boolean {
  const navigate = useNavigate()
  const client = useQueryClient()
  return (typed) => {
    if (!isSearch(typed)) return false
    void navigate(tenantLinks(tenantSlug).search(typed.trim()))
    checkSearchReads(client, tenantSlug)
    return true
  }
}
