import {
  type AuthClient,
  heldApiSessionOf,
  isSignedOut,
} from "@/domain/auth/auth-client"
import { tenantLinks } from "@/features/roadmaps/navigation/workspace-links"
import { createExternalStore, type ExternalStore } from "@/lib/external-store"

import {
  forgetWhoOpened,
  type HistoryStep,
  noteOpened,
  whoOpened,
} from "./opened-steps"
import { type SearchAddress, validateSearchAddress } from "./search-address"
import { readStored, removeStored, writeStored } from "./tab-storage"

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

/** A results page's path, in any case, as the router matches it. */
const RESULTS_PATH = /^\/([a-z0-9-]+)\/search\/?$/i

/** The address a page was opened at, as the router's guards are given it. */
export interface OpenedAddress {
  readonly pathname: string
  readonly search: Record<string, unknown>
  readonly state: HistoryStep
}

type SearchLink = ReturnType<ReturnType<typeof tenantLinks>["search"]>

/**
 * The organisation whose results page a sign-in came back to in a browser that refuses to
 * keep anything, so a search may have been lost (S5); otherwise `null`.
 */
export interface KeptSearchRefusal extends Pick<
  ExternalStore<string | null>,
  "getSnapshot" | "subscribe"
> {
  /** Another search has been started since, or the page left. */
  readonly dismiss: () => void
}

/** The tab's one kept search, and whether the browser refused to keep any. */
export interface KeptSearch {
  /**
   * A sign-in is needed first: keeps the address's search, in place of any before it. None is
   * kept where the address is no results page, holds no search or too long a one, or was open
   * to someone else, or to someone who has signed out since.
   */
  readonly keep: (address: OpenedAddress) => void
  /** A sign-in starts: lets the search go unless it is the one this returns to. */
  readonly startSignIn: (returnPath: string) => void
  /**
   * The tab is at a step of its history that is the sign-in page, whose search stays. One
   * kept for another step's goes, as does one whose sign-in had started, where the tab is
   * `back` from it.
   */
  readonly atSignIn: (step: HistoryStep, back: boolean) => void
  /**
   * A link to the search kept for `path` and this person, if any; any other is let go. It
   * may be asked for more than once, as the router may start a page again before it is open.
   */
  readonly find: (path: string, personId: string) => SearchLink | null
  /**
   * The provider has sent the tab back to `path`: `find`, for a search whose sign-in had
   * started, and notes a browser that keeps none.
   */
  readonly findAfterSignIn: (
    path: string,
    personId: string,
  ) => SearchLink | null
  /**
   * Someone with a session has opened a page: the search is used, or wasn't wanted. The page
   * is noted as theirs, if it is a results page.
   */
  readonly arrive: (address: OpenedAddress, personId: string) => void
  readonly forget: () => void
  readonly refusal: KeptSearchRefusal
  /**
   * Follows the session: notes whose the tab is, lets everything go on a sign-out, and keeps
   * the search where a sign-in couldn't start. Returns the unsubscribe function.
   */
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
  /** The sign-in page's step it waits at, by the router's key, once the tab is there. */
  readonly signInStep: string | null
  /** Whether the tab has left to sign in. */
  readonly started: boolean
}

export function createKeptSearch(): KeptSearch {
  const refusal = createExternalStore<string | null>(null)

  const forget = () => {
    removeStored(KEPT_SEARCH_STORAGE_KEY)
  }

  const dismissRefusal = () => {
    refusal.setSnapshot(null)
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
      if (tenantSlug === null) return
      const lastPerson = readStored(LAST_PERSON_STORAGE_KEY)
      const personId = typeof lastPerson === "string" ? lastPerson : null
      const openedBy = whoOpened(state)
      const isTheirs = personId !== null && openedBy === personId
      if (openedBy !== undefined && !isTheirs) return
      const address = validateSearchAddress(search)
      if (!isWorthKeeping(address)) return
      writeKept({
        tenantSlug,
        address,
        at: Date.now(),
        personId,
        signInStep: null,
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
    atSignIn({ __TSR_key: step = "" }, back) {
      const kept = readKept()
      if (!kept || (kept.started && back)) forget()
      else if (kept.signInStep === null)
        writeKept({ ...kept, signInStep: step })
      else if (kept.signInStep !== step) forget()
    },
    find,
    findAfterSignIn(path, personId) {
      refusal.setSnapshot(isRefused() ? tenantOfResults(path) : null)
      // The browser may keep the page as it is, to show again on coming back to it.
      window.addEventListener("pagehide", dismissRefusal, { once: true })
      // A link opened since, on the way back to the provider, isn't what this was for.
      if (readKept()?.started === false) forget()
      return find(path, personId)
    },
    arrive({ pathname, state }, personId) {
      if (tenantOfResults(pathname) !== null) noteOpened(state, personId)
      forget()
    },
    forget,
    refusal: {
      getSnapshot: refusal.getSnapshot,
      subscribe: refusal.subscribe,
      dismiss: dismissRefusal,
    },
    follow(authClient) {
      let held: string | undefined
      const check = () => {
        const state = authClient.getSnapshot()
        if (state.status === "error" && state.error === "sign-in-failed") {
          // The tab never left, so coming back without a session cancels nothing.
          const kept = readKept()
          if (kept) writeKept({ ...kept, started: false })
        }
        const personId = heldApiSessionOf(state)?.personId
        if (personId === held) return
        // Nobody is named, yet a sign-out asked for before this may still be answered.
        if (personId === undefined && !isSignedOut(state)) return
        if (personId !== undefined) {
          writeStored(LAST_PERSON_STORAGE_KEY, personId)
        } else {
          forget()
          removeStored(LAST_PERSON_STORAGE_KEY)
          forgetWhoOpened()
        }
        held = personId
      }
      check()
      return authClient.subscribe(check)
    },
  }
}

/**
 * The organisation whose results page `path` is, or `null` for any other page, which the
 * `undefined` of no kept search doesn't equal.
 */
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
  const kept = readStored(KEPT_SEARCH_STORAGE_KEY)
  if (typeof kept !== "object" || kept === null) return null
  const { tenantSlug, address, at, personId, signInStep, started } =
    kept as Partial<Record<keyof Kept, unknown>>
  if (
    typeof tenantSlug !== "string" ||
    typeof address !== "object" ||
    address === null ||
    typeof at !== "number" ||
    (typeof personId !== "string" && personId !== null) ||
    (typeof signInStep !== "string" && signInStep !== null) ||
    typeof started !== "boolean"
  ) {
    return null
  }
  const age = Date.now() - at
  // One from the future is from no clock to go by.
  if (age < 0 || age >= KEPT_FOR_MS) return null
  const search = readAddress(address)
  if (!isWorthKeeping(search)) return null
  return { tenantSlug, address: search, at, personId, signInStep, started }
}

function readAddress(address: object): SearchAddress {
  try {
    return validateSearchAddress({ ...address })
  } catch {
    // Nested too deep to read, as no address is.
    return {}
  }
}

function writeKept(kept: Kept): void {
  writeStored(KEPT_SEARCH_STORAGE_KEY, kept)
}

/** Whether the browser refuses to keep anything for this tab, or to give it back. */
function isRefused(): boolean {
  const key = `${KEPT_SEARCH_STORAGE_KEY}.check`
  writeStored(key, true)
  const isKept = readStored(key) === true
  removeStored(key)
  return !isKept
}
