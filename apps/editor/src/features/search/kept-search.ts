import {
  type AuthClient,
  heldApiSessionOf,
  isSignedOut,
} from "@/domain/auth/auth-client"
import { tenantLinks } from "@/features/roadmaps/navigation/workspace-links"
import { createExternalStore } from "@/lib/external-store"

import { type SearchAddress, validateSearchAddress } from "./search-address"

/**
 * The search someone signed out followed a link to, kept in this tab while they sign in
 * (STY-321), as the return path, which the API is sent, never holds one (STY-109 D14). It
 * is the tab's own, apart from the recent searches, and no request ever holds it.
 */
export const KEPT_SEARCH_STORAGE_KEY = "roadmaps.search.kept"

/**
 * Who was last signed in in this tab, until they sign out. A page loaded again after a
 * session expired has no other way to know whose search its address is (S4).
 */
export const LAST_PERSON_STORAGE_KEY = "roadmaps.search.last-person"

/** As long as a sign-in may take (`STY-106` D9's transaction). */
const KEPT_FOR_MS = 10 * 60_000

/** More than this is no search worth keeping (S3). */
const MAX_KEPT_LENGTH = 2_000

/** A results page's path, by the form the API gives an organisation's slug. */
const RESULTS_PATH = /^\/([a-z0-9-]+)\/search\/?$/i

/** The address a page was opened at, as the router's guards are given it. */
export interface OpenedAddress {
  readonly pathname: string
  readonly search: Record<string, unknown>
  /** The router's key for this step of the browser's history. */
  readonly state: { readonly __TSR_key?: string | undefined }
}

type SearchLink = ReturnType<ReturnType<typeof tenantLinks>["search"]>

/** The tab's one kept search, and whether the browser refused to keep any. */
export interface KeptSearch {
  /**
   * A sign-in is needed first: keeps the address's search, in place of any before it, or
   * none where the address is no results page or was open to someone who has now signed out.
   */
  readonly keep: (address: OpenedAddress) => void
  /** A sign-in starts: lets the search go unless it is the one this returns to. */
  readonly startSignIn: (returnPath: string) => void
  /** The tab is at the sign-in page again: lets go of a search whose sign-in had started. */
  readonly endSignIn: () => void
  /**
   * A link to the search kept for `path` and this person, if any; any other is let go. It
   * may be asked for more than once, as the router may start a page again before it is open.
   */
  readonly find: (path: string, personId: string) => SearchLink | null
  /** The provider has sent the tab back to `path`: `find`, and notes a browser that keeps none. */
  readonly findAfterSignIn: (
    path: string,
    personId: string,
  ) => SearchLink | null
  /** Someone with a session has opened a page: the search is used, or wasn't wanted. */
  readonly arrive: (address: OpenedAddress) => void
  readonly forget: () => void
  /**
   * The organisation whose results page a sign-in came back to in a browser that refuses to
   * keep anything, so a search may have been lost (S5); otherwise `null`.
   */
  readonly getSnapshot: () => string | null
  readonly subscribe: (listener: () => void) => () => void
  /** A search has been made since, or the page left. */
  readonly dismissRefusal: () => void
  /** Follows the session, to know whose the tab is, and returns the unsubscribe function. */
  readonly follow: (
    authClient: Pick<AuthClient, "getSnapshot" | "subscribe">,
  ) => () => void
}

interface Kept {
  readonly tenantSlug: string
  readonly address: SearchAddress
  readonly at: number
  /** Whose session had expired in this tab, where one had. */
  readonly personId: string | null
  /** Whether the tab has left to sign in. */
  readonly started: boolean
}

export function createKeptSearch(): KeptSearch {
  /** The steps of the browser's history that someone signed in has had open. */
  const opened = new Set<string>()
  const refusal = createExternalStore<string | null>(null)

  const forget = () => {
    remove(KEPT_SEARCH_STORAGE_KEY)
  }

  const find: KeptSearch["find"] = (path, personId) => {
    const kept = readKept()
    if (
      kept?.tenantSlug === tenantOfResults(path) &&
      (kept.personId === null || kept.personId === personId)
    ) {
      const { q = "", ...filters } = kept.address
      return tenantLinks(kept.tenantSlug).search(q, filters)
    }
    forget()
    return null
  }

  return {
    keep({ pathname, search, state }) {
      forget()
      const tenantSlug = tenantOfResults(pathname)
      if (tenantSlug === null || opened.has(state.__TSR_key ?? "")) return
      const address = validateSearchAddress(search)
      if (!isWorthKeeping(address)) return
      writeKept({
        tenantSlug,
        address,
        at: Date.now(),
        personId: read(LAST_PERSON_STORAGE_KEY),
        started: false,
      })
    },
    startSignIn(returnPath) {
      const kept = readKept()
      forget()
      if (kept?.tenantSlug === tenantOfResults(returnPath)) {
        writeKept({ ...kept, started: true })
      }
    },
    endSignIn() {
      if (readKept()?.started !== false) forget()
    },
    find,
    findAfterSignIn(path, personId) {
      refusal.setSnapshot(isRefused() ? tenantOfResults(path) : null)
      return find(path, personId)
    },
    arrive({ state }) {
      if (state.__TSR_key !== undefined) opened.add(state.__TSR_key)
      forget()
    },
    forget,
    getSnapshot: refusal.getSnapshot,
    subscribe: refusal.subscribe,
    dismissRefusal() {
      refusal.setSnapshot(null)
    },
    follow(authClient) {
      let held: string | undefined
      const check = () => {
        const state = authClient.getSnapshot()
        const personId = heldApiSessionOf(state)?.personId
        if (personId === held) return
        if (personId !== undefined) {
          write(LAST_PERSON_STORAGE_KEY, personId)
        } else if (isSignedOut(state)) {
          forget()
          remove(LAST_PERSON_STORAGE_KEY)
        }
        held = personId
      }
      check()
      return authClient.subscribe(check)
    },
  }
}

/** The organisation whose results page `path` is, or `null` for any other page. */
function tenantOfResults(path: string): string | null {
  return RESULTS_PATH.exec(path)?.[1] ?? null
}

/** Whether an address has a search in it, of a length someone would have shared (S3). */
function isWorthKeeping(address: SearchAddress): boolean {
  const { length } = Object.entries(address).flat().join("")
  return length > 0 && length <= MAX_KEPT_LENGTH
}

/**
 * What is kept, which anything in the browser may have written: `null` where it can't be
 * read, is over its time or is no search. Its search is read as an address's is.
 */
function readKept(): Kept | null {
  let kept: unknown
  try {
    kept = JSON.parse(read(KEPT_SEARCH_STORAGE_KEY) ?? "null")
  } catch {
    return null
  }
  if (typeof kept !== "object" || kept === null) return null
  const { tenantSlug, address, at, personId, started } = kept as Partial<
    Record<keyof Kept, unknown>
  >
  if (
    typeof tenantSlug !== "string" ||
    typeof address !== "object" ||
    address === null ||
    typeof at !== "number" ||
    (typeof personId !== "string" && personId !== null) ||
    typeof started !== "boolean"
  ) {
    return null
  }
  const age = Date.now() - at
  // One from the future is from no clock to go by.
  if (age < 0 || age >= KEPT_FOR_MS) return null
  const search = validateSearchAddress({ ...address })
  if (!isWorthKeeping(search)) return null
  return { tenantSlug, address: search, at, personId, started }
}

function writeKept(kept: Kept): void {
  write(KEPT_SEARCH_STORAGE_KEY, JSON.stringify(kept))
}

// A browser may refuse the storage itself, or any call to it: then nothing is kept.

function read(key: string): string | null {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

/** Whether the browser kept it. */
function write(key: string, value: string): boolean {
  try {
    sessionStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

function remove(key: string): void {
  try {
    sessionStorage.removeItem(key)
  } catch {
    // It kept none.
  }
}

/** Whether the browser refuses to keep anything for this tab. */
function isRefused(): boolean {
  const key = `${KEPT_SEARCH_STORAGE_KEY}.check`
  const kept = write(key, "")
  remove(key)
  return !kept
}
