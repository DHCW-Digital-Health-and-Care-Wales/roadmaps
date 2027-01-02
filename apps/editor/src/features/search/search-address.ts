import { useNavigate, useRouter, useRouterState } from "@tanstack/react-router"
import { useEffect, useEffectEvent } from "react"

import { useAuth } from "@/features/auth/use-auth"
import { tenantLinks } from "@/features/roadmaps/navigation/workspace-links"

import {
  filterAddress,
  type FilterAddress,
  type Filters,
  filtersIn,
} from "./filters"
import { MAX_SEARCH_LENGTH, wordsIn } from "./search-query"
import { type ReadSearch, toAddress } from "./typed-filters"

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

/** What the results page shows of an address: its words, and its filters. */
export function searchIn(address: Record<string, unknown>): {
  words: string
  filters: Filters
} {
  const { q = "", ...filters } = validateSearchAddress(address)
  return { words: q, filters: filtersIn(filters) }
}

/** A search as one text, to tell it from another. */
export const addressOf = (words: string, filters: Filters): string =>
  JSON.stringify([words, filterAddress(filters)])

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

/** Reads typed filters beside those chosen, by the names the page has (`useReadSearch`). */
type Read = (typed: string, chosen: Filters) => ReadSearch

/**
 * Changes the filters of the search on screen, those still typed in its address's words
 * included.
 */
export function useChangeFilters(
  tenantSlug: string,
  read: Read,
): (change: (chosen: Filters) => Filters) => void {
  const navigate = useNavigate()
  return (change) => {
    const { search } = tenantLinks(tenantSlug)
    void navigate({
      ...search(""),
      // From the address as it now is: a second press may come before the first is drawn.
      search: (now) => {
        const { words, filters } = searchIn(now)
        const asked = read(words, filters)
        const next = toAddress(asked, asked.text, change(asked.filters))
        return search(next.text, filterAddress(next.filters)).search
      },
      // The reader is part-way down the panel, or above the results.
      resetScroll: false,
    })
  }
}

/** Which step of the browser's history this is: one that replaces another is the same. */
export const useHistoryStep = (): number =>
  useRouterState({ select: ({ location }) => location.state.__TSR_index })

/** Whether any filter typed in `words` has been taken out of them. */
export const hasTypedFilters = (words: string, { text }: ReadSearch): boolean =>
  text !== wordsIn(words)

/**
 * Whether the browser is still at the search shown, and not on its way to another page:
 * that one is drawn a moment later, and takes focus from what is here as it is.
 */
export function useStillHere(
  tenantSlug: string,
  words: string,
  filters: Filters,
): () => boolean {
  const router = useRouter()
  return () => {
    const { pathname, search } = router.latestLocation
    const own = router.buildLocation(tenantLinks(tenantSlug).search(""))
    const now = searchIn(search)
    return (
      pathname === own.pathname &&
      addressOf(now.words, now.filters) === addressOf(words, filters)
    )
  }
}

/**
 * Puts the filters typed in an address's words under their own keys once their names are
 * read (STY-326 S1), in the same step of the browser's history: Enter in the header's box
 * sends its text as typed, and a link may hold any. Not once the page's own box is `edited`: what was typed there may
 * be gone from it.
 */
export function useSettledAddress(
  tenantSlug: string,
  words: string,
  filters: Filters,
  read: Read,
  edited: boolean,
): void {
  const navigate = useNavigate()
  const isStillHere = useStillHere(tenantSlug, words, filters)
  const asked = read(words, filters)
  const due = !edited && asked.allRead && hasTypedFilters(words, asked)
  const settle = useEffectEvent(() => {
    if (!isStillHere()) return
    void navigate({
      ...tenantLinks(tenantSlug).search(
        asked.text,
        filterAddress(asked.filters),
      ),
      replace: true,
      resetScroll: false,
    })
  })
  const address = addressOf(words, filters)
  useEffect(() => {
    if (due) settle()
  }, [due, address])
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
