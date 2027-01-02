import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest"

import type { AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { createFakeAuthClient } from "@/features/auth/testing/fake-auth-client"

import { FILTER_NAMES } from "./filters"
import {
  createKeptSearch,
  KEPT_SEARCH_STORAGE_KEY,
  LAST_PERSON_STORAGE_KEY,
} from "./kept-search"

const MINUTE = 60_000
const RESULTS = "/dhcw/search"
const session = createTestApiSession()
const ALEX = session.personId
const BETHAN = "another-person"
/** Nine IDs, of more characters between them than are kept. */
const LONG = Array.from({ length: 9 }, (_, index) =>
  String(index).padEnd(250, "x"),
).join(",")
const stored = () => sessionStorage.getItem(KEPT_SEARCH_STORAGE_KEY)

let steps = 0
/** A page opened at an address, as a new step of the browser's history. */
const at = (
  search: Record<string, unknown>,
  pathname = RESULTS,
  key = `step-${String((steps += 1))}`,
) => ({ pathname, search, state: { __TSR_key: key } })

/** A tab, as its page is loaded: its storage outlives it, and its memory doesn't. */
function loadTab(state: AuthState = { status: "ready" }) {
  const kept = createKeptSearch()
  const authClient = createFakeAuthClient(state, { mode: "api" })
  onTestFinished(kept.follow(authClient))
  const found = (path = RESULTS, personId = ALEX) =>
    kept.find(path, personId)?.search
  return { kept, authClient, found }
}

/** Has the browser refuse some or all of what its storage does */
function refuse(...names: ("getItem" | "setItem" | "removeItem")[]) {
  for (const name of names) {
    vi.spyOn(Storage.prototype, name).mockImplementation(() => {
      throw new DOMException("Refused", "SecurityError")
    })
  }
}

afterEach(() => {
  vi.useRealTimers()
  // Before the storage some of them refuse is used.
  vi.restoreAllMocks()
  sessionStorage.clear()
})

describe("What is kept (STY-321 S1, S3)", () => {
  it("keeps the words as they are and every filter, and finds them after the page is left", () => {
    const filters = Object.fromEntries(
      FILTER_NAMES.flatMap((name) => [
        [name, `${name}-1,${name}-2`],
        [`-${name}`, `${name}-3`],
      ]),
    )
    const q = 'tag:unheard "dau air" & #1 100% Siân'
    loadTab().kept.keep(at({ q, ...filters }))

    expect(Object.keys(filters)).toHaveLength(20)
    expect(loadTab().found()).toEqual({ q, ...filters })
    expect(localStorage).toHaveLength(0)
  })

  it("keeps none of an address's other parts", () => {
    const { kept, found } = loadTab()
    kept.keep(
      at({ q: "letters", token: "secret", returnTo: "/x", "--tag": "a" }),
    )

    expect(found()).toEqual({ q: "letters" })
    expect(stored()).not.toContain("secret")
  })

  it.each([
    "/invitations/accept",
    "/dhcw/families",
    "/dhcw/search/more",
    "/search",
    "/",
  ])("keeps nothing of %s, and lets go of a search kept before", (pathname) => {
    const { kept } = loadTab()
    kept.keep(at({ q: "letters" }))

    kept.keep(at({ q: "secret", token: "secret" }, pathname))

    expect(stored()).toBeNull()
  })

  it.each([
    ["2,000 characters", 2_000 - "tag".length, true],
    ["more", 2_001 - "tag".length, false],
  ])("keeps a search of %s: %#", (_name, length, isKept) => {
    const { kept, found } = loadTab()
    // IDs of up to 99 characters, with a comma between.
    const tag = Array.from({ length: Math.ceil(length / 100) }, (_, index) =>
      String(index).padEnd(99, "x"),
    )
      .join(",")
      .padEnd(length, "y")
      .slice(0, length)

    kept.keep(at({ tag }))

    expect(found()).toEqual(isKept ? { tag } : undefined)
    expect(stored() !== null).toBe(isKept)
  })

  it("keeps nothing where there is no search", () => {
    const { kept } = loadTab()
    kept.keep(at({}))

    expect(stored()).toBeNull()
  })
})

describe("When it goes (STY-321 S4)", () => {
  it("can be found again until someone signed in has opened a page", () => {
    const { kept, found } = loadTab()
    kept.keep(at({ q: "letters" }))

    expect(found()).toEqual({ q: "letters" })
    expect(found()).toEqual({ q: "letters" })
    kept.arrive(at({ q: "letters" }))

    expect(stored()).toBeNull()
    expect(found()).toBeUndefined()
  })

  it.each([
    ["another organisation's results", "/cwm-aur/search"],
    ["another page", "/dhcw/families"],
    ["home", "/"],
  ])("isn't used for %s, and is gone", (_name, path) => {
    const { kept, found } = loadTab()
    kept.keep(at({ q: "letters" }))

    expect(found(path)).toBeUndefined()
    expect(stored()).toBeNull()
  })

  it("is never used once ten minutes have passed", () => {
    vi.useFakeTimers()
    const { kept, found } = loadTab()
    kept.keep(at({ q: "letters" }))
    kept.startSignIn(RESULTS)

    vi.advanceTimersByTime(10 * MINUTE - 1)
    expect(found()).toEqual({ q: "letters" })
    vi.advanceTimersByTime(1)

    expect(found()).toBeUndefined()
    expect(stored()).toBeNull()
  })

  it("stays as its own sign-in starts, and goes as another does", () => {
    const { kept, found } = loadTab()
    kept.keep(at({ q: "letters" }))
    kept.startSignIn(RESULTS)
    expect(found()).toEqual({ q: "letters" })

    kept.startSignIn("/dhcw/")

    expect(stored()).toBeNull()
  })

  it("goes once the tab is back at the sign-in page, its sign-in started and not before", () => {
    const { kept } = loadTab()
    kept.keep(at({ q: "letters" }))
    kept.endSignIn()
    expect(stored()).not.toBeNull()

    kept.startSignIn(RESULTS)
    kept.endSignIn()

    expect(stored()).toBeNull()
  })

  it.each<[string, AuthState]>([
    ["signs out", { status: "ready" }],
    [
      "is found to be another",
      { status: "ready", lastError: "person-mismatch" },
    ],
  ])(
    "isn't kept from a page open as its person %s, nor one they go back to",
    (_name, next) => {
      const { kept, authClient } = loadTab(apiConnected(session))
      const earlier = at({ q: "earlier" })
      const open = at({ q: "letters" })
      kept.arrive(earlier)
      kept.arrive(open)

      authClient.setState(next)
      kept.keep(open)
      expect(stored()).toBeNull()
      kept.keep(earlier)
      expect(stored()).toBeNull()

      // A link followed after that is anyone's.
      kept.keep(at({ q: "shared" }))
      expect(kept.find(RESULTS, BETHAN)?.search).toEqual({ q: "shared" })
    },
  )

  it("goes as someone signs out", () => {
    const { kept, authClient } = loadTab(apiConnected(session))
    kept.keep(at({ q: "letters" }))

    authClient.setState({ status: "ready" })

    expect(stored()).toBeNull()
    expect(sessionStorage.getItem(LAST_PERSON_STORAGE_KEY)).toBeNull()
  })

  it("is only for the person whose session had expired before the page was loaded again", () => {
    loadTab(apiConnected(session)).authClient.reportUnauthenticated()

    const same = loadTab()
    same.kept.keep(at({ q: "letters" }))
    expect(same.found()).toEqual({ q: "letters" })

    expect(same.found(RESULTS, BETHAN)).toBeUndefined()
    expect(stored()).toBeNull()
  })
})

describe("What something else wrote", () => {
  const good = {
    tenantSlug: "dhcw",
    address: { q: "letters" },
    at: 0,
    personId: null,
    started: true,
  }
  const now = Date.now()

  it.each([
    ["not JSON", "{"],
    ["null", "null"],
    ["a list", "[]"],
    ["no search", { ...good, at: now, address: null }],
    ["an empty search", { ...good, at: now, address: {} }],
    [
      "a search of nothing known",
      { ...good, at: now, address: { token: "a" } },
    ],
    ["a search too long", { ...good, at: now, address: { tag: LONG } }],
    ["no time", { ...good, at: null }],
    ["a time that is text", { ...good, at: String(now) }],
    ["a time below zero", { ...good, at: -now }],
    ["a time to come", { ...good, at: now + 60 * MINUTE }],
    ["another kind of person", { ...good, at: now, personId: 1 }],
    ["no person's place", { ...good, at: now, personId: undefined }],
    ["another organisation", { ...good, at: now, tenantSlug: 1 }],
  ])("finds no search in %s, and clears it", (_name, value) => {
    sessionStorage.setItem(
      KEPT_SEARCH_STORAGE_KEY,
      typeof value === "string" ? value : JSON.stringify(value),
    )

    expect(loadTab().found()).toBeUndefined()
    expect(stored()).toBeNull()
  })

  it("reads what it can as an address is read", () => {
    sessionStorage.setItem(
      KEPT_SEARCH_STORAGE_KEY,
      JSON.stringify({ ...good, at: now, address: { q: 2025, token: "a" } }),
    )

    expect(loadTab().found()).toEqual({ q: "2025" })
  })
})

describe("A browser that won't keep it (STY-321 S5)", () => {
  it.each([
    [
      "any call",
      () => {
        refuse("getItem", "setItem", "removeItem")
      },
    ],
    [
      "writing alone",
      () => {
        refuse("setItem")
      },
    ],
    [
      "the storage itself",
      () => {
        vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
          throw new DOMException("Refused", "SecurityError")
        })
      },
    ],
  ])(
    "notes the results page a sign-in comes back to, refusing %s",
    (_, start) => {
      start()
      const before = loadTab().kept
      before.keep(at({ q: "letters" }))
      before.startSignIn(RESULTS)

      const { kept } = loadTab(apiConnected(session))
      expect(kept.getSnapshot()).toBeNull()
      expect(kept.findAfterSignIn("/dhcw/families", ALEX)).toBeNull()
      expect(kept.getSnapshot()).toBeNull()
      expect(kept.findAfterSignIn(RESULTS, ALEX)).toBeNull()
      expect(kept.getSnapshot()).toBe("dhcw")

      kept.dismissRefusal()
      expect(kept.getSnapshot()).toBeNull()
    },
  )

  it("notes nothing where the browser keeps things, found or not, and leaves no trace", () => {
    const { kept } = loadTab()

    expect(kept.findAfterSignIn(RESULTS, ALEX)).toBeNull()

    expect(kept.getSnapshot()).toBeNull()
    expect(sessionStorage).toHaveLength(0)
  })
})
