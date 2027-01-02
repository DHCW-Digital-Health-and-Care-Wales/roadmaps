import {
  apiSessionOf,
  type AuthClient,
  type AuthState,
  isSignedOut,
} from "@/domain/auth/auth-client"

import { MAX_SEARCH_LENGTH, wordsIn } from "./search-query"

/**
 * Where the last searches made in this tab are kept (STY-323 S5): with the tab, which
 * drops them as it closes, and never in any request. They are one person's in one
 * organisation, as anyone else's may not be shown them. Keeping them is a convenience, so
 * what can't be read or kept leaves none, and is never an error.
 */
export const RECENT_SEARCHES_STORAGE_KEY = "roadmaps.search.recent"

/** How many are kept, and offered (D2). */
const KEPT = 3

/** Whose searches they are, and the organisation they searched. */
export interface SearchOwner {
  readonly personId: string
  readonly tenantSlug: string
}

/** The searches last made in this tab by this person in this organisation, latest first. */
export function readRecentSearches(owner: SearchOwner): readonly string[] {
  const kept = read()
  return kept && isSameOwner(kept, owner) ? kept.searches : []
}

/** Puts a search first among those kept, as it was typed; text that looks for nothing isn't one. */
export function rememberSearch(owner: SearchOwner, typed: string): void {
  if (wordsIn(typed) === "") return
  const { personId, tenantSlug } = owner
  const searches = toKeep([typed, ...readRecentSearches(owner)])
  try {
    sessionStorage.setItem(
      RECENT_SEARCHES_STORAGE_KEY,
      JSON.stringify({ personId, tenantSlug, searches }),
    )
  } catch {
    // None is offered, or those kept already.
  }
}

function forgetRecentSearches(): void {
  try {
    sessionStorage.removeItem(RECENT_SEARCHES_STORAGE_KEY)
  } catch {
    // A browser that refuses this has kept none.
  }
}

/** Forgets the searches kept unless they are this person's in this organisation. */
export function keepOnlyRecentSearchesOf(owner: SearchOwner): void {
  const kept = read()
  if (!kept || !isSameOwner(kept, owner)) forgetRecentSearches()
}

/**
 * Forgets the searches kept as soon as the session is known to be nobody's, another
 * person's, or no longer in the organisation they searched, whatever page is open. One that
 * has expired, or is still being checked, may yet be theirs. Returns the unsubscribe
 * function.
 */
export function forgetLostRecentSearches(
  authClient: Pick<AuthClient, "getSnapshot" | "subscribe">,
): () => void {
  const check = () => {
    if (hasLostSearches(authClient.getSnapshot())) forgetRecentSearches()
  }
  check()
  return authClient.subscribe(check)
}

function hasLostSearches(state: AuthState): boolean {
  if (isSignedOut(state)) return true
  const session = apiSessionOf(state)
  if (!session) return false
  const kept = read()
  return (
    kept?.personId !== session.personId ||
    session.memberships.every(
      ({ tenantSlug }) => tenantSlug !== kept.tenantSlug,
    )
  )
}

interface KeptSearches extends SearchOwner {
  readonly searches: readonly string[]
}

const isSameOwner = (kept: SearchOwner, owner: SearchOwner) =>
  kept.personId === owner.personId && kept.tenantSlug === owner.tenantSlug

/** The first few that are searches, each once and no longer than an address holds. */
function toKeep(searches: readonly unknown[]): string[] {
  const words = searches
    .filter((each) => typeof each === "string")
    .map((each) => wordsIn(each.slice(0, MAX_SEARCH_LENGTH)))
    .filter((each) => each !== "")
  return [...new Set(words)].slice(0, KEPT)
}

/** What is kept, which anything in the browser may have written; `null` if it can't be read. */
function read(): KeptSearches | null {
  try {
    const kept: unknown = JSON.parse(
      sessionStorage.getItem(RECENT_SEARCHES_STORAGE_KEY) ?? "null",
    )
    if (typeof kept !== "object" || kept === null) return null
    if (!("personId" in kept && "tenantSlug" in kept && "searches" in kept)) {
      return null
    }
    const { personId, tenantSlug, searches } = kept
    if (typeof personId !== "string" || typeof tenantSlug !== "string") {
      return null
    }
    if (!Array.isArray(searches)) return null
    return { personId, tenantSlug, searches: toKeep(searches) }
  } catch {
    return null
  }
}
