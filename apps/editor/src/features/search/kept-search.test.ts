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

const signIn = { __TSR_key: "sign-in" }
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
  ])(
    "keeps a search of up to 2,000 characters: %s",
    (_name, length, isKept) => {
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
    },
  )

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
    kept.arrive(at({ q: "letters" }), ALEX)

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

  it("isn't used by the sign-in of a link opened before it", () => {
    const { kept } = loadTab()
    kept.keep(at({ q: "letters" }))
    kept.startSignIn(RESULTS)
    // Opened over the provider's page, which the browser's Back then returns to.
    kept.keep(at({ q: "other" }))

    expect(kept.findAfterSignIn(RESULTS, ALEX)).toBeNull()
    expect(stored()).toBeNull()
  })

  it("goes once the tab is back at the sign-in page, its sign-in started and not before", () => {
    const { kept } = loadTab()
    kept.keep(at({ q: "letters" }))
    kept.atSignIn(signIn, true)
    expect(stored()).not.toBeNull()

    kept.startSignIn(RESULTS)
    kept.atSignIn(signIn, false)
    expect(stored()).not.toBeNull()
    kept.atSignIn(signIn, true)

    expect(stored()).toBeNull()
  })

  it("goes at another step's sign-in page than the one it was kept for, the page loaded again or not", () => {
    loadTab().kept.keep(at({ q: "letters" }))
    loadTab().kept.atSignIn(signIn, true)
    loadTab().kept.atSignIn(signIn, true)
    expect(stored()).not.toBeNull()

    loadTab().kept.atSignIn({ __TSR_key: "earlier-sign-in" }, true)

    expect(stored()).toBeNull()
  })

  it("isn't kept from a page open as its person signs out, nor one they had open before, the page loaded again since or not", () => {
    const earlier = at({ q: "earlier" })
    const open = at({ q: "letters" })
    loadTab(apiConnected(session)).kept.arrive(earlier, ALEX)
    const { kept, authClient } = loadTab(apiConnected(session))
    kept.arrive(open, ALEX)

    authClient.setState({ status: "ready" })
    expect(Object.values(sessionStorage).join()).not.toContain(ALEX)
    kept.keep(open)
    expect(stored()).toBeNull()
    const again = loadTab().kept
    again.keep(earlier)
    expect(stored()).toBeNull()

    // A link followed after that is anyone's.
    again.keep(at({ q: "shared" }))
    expect(again.find(RESULTS, BETHAN)?.search).toEqual({ q: "shared" })
  })

  it("stays where its sign-in couldn't start, though the page is loaded again", () => {
    const { kept, authClient } = loadTab()
    kept.keep(at({ q: "letters" }))
    kept.startSignIn(RESULTS)

    authClient.setState({ status: "error", error: "sign-in-failed" })
    const again = loadTab()
    again.kept.atSignIn(signIn, true)

    expect(again.found()).toEqual({ q: "letters" })
  })

  it("leaves no one's ID where a sign-out is answered as a sign-in starts", () => {
    const { kept, authClient } = loadTab(apiConnected(session))
    kept.arrive(at({ q: "letters" }), ALEX)
    authClient.reportUnauthenticated()

    authClient.setState({ status: "connecting" })
    authClient.setState({ status: "error", error: "session-check-failed" })
    // They may still be signed in.
    expect(sessionStorage.getItem(LAST_PERSON_STORAGE_KEY)).toContain(ALEX)
    authClient.setState({ status: "ready" })

    expect(Object.values(sessionStorage).join()).not.toContain(ALEX)
  })

  it("goes as someone signs out", () => {
    const { kept, authClient } = loadTab(apiConnected(session))
    kept.keep(at({ q: "letters" }))

    authClient.setState({ status: "ready" })

    expect(stored()).toBeNull()
    expect(sessionStorage.getItem(LAST_PERSON_STORAGE_KEY)).toBeNull()
  })

  it.each([
    ["followed after", false],
    ["they had open", true],
  ])(
    "is only for the person whose session had expired before the page was loaded again, from a link %s",
    (_name, wasOpen) => {
      const link = at({ q: "letters" })
      const before = loadTab(apiConnected(session))
      if (wasOpen) before.kept.arrive(link, ALEX)
      before.authClient.reportUnauthenticated()

      const same = loadTab()
      same.kept.keep(link)
      expect(same.found()).toEqual({ q: "letters" })

      expect(same.found(RESULTS, BETHAN)).toBeUndefined()
      expect(stored()).toBeNull()
    },
  )

  it("isn't kept for the next person from a page the one before had open, neither having signed out", () => {
    const open = at({ q: "letters" })
    loadTab(apiConnected(session)).kept.arrive(open, ALEX)
    const next = createTestApiSession({ personId: BETHAN })
    loadTab(apiConnected(next)).authClient.reportUnauthenticated()

    loadTab().kept.keep(open)

    expect(stored()).toBeNull()
  })
})

describe("What something else wrote", () => {
  const good = {
    tenantSlug: "dhcw",
    address: { q: "letters" },
    at: 0,
    personId: null,
    signInStep: null,
    started: true,
  }
  const now = Date.now()

  it.each([
    ["not JSON", "{"],
    ["another shape", { ...good, at: now, personId: 1 }],
    [
      "a search of nothing known",
      { ...good, at: now, address: { token: "a" } },
    ],
    ["a search too long", { ...good, at: now, address: { tag: LONG } }],
    [
      "filters nested too deep to read",
      JSON.stringify({ ...good, at: now, address: { tag: "deep" } }).replace(
        '"deep"',
        "[".repeat(20_000) + "]".repeat(20_000),
      ),
    ],
    ["a time to come", { ...good, at: now + 60 * MINUTE }],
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
      "without saying so",
      () => {
        vi.spyOn(Storage.prototype, "setItem").mockReturnValue()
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
      expect(kept.refusal.getSnapshot()).toBeNull()
      expect(kept.findAfterSignIn("/dhcw/families", ALEX)).toBeNull()
      expect(kept.refusal.getSnapshot()).toBeNull()
      expect(kept.findAfterSignIn(RESULTS, ALEX)).toBeNull()
      expect(kept.refusal.getSnapshot()).toBe("dhcw")

      kept.refusal.dismiss()
      expect(kept.refusal.getSnapshot()).toBeNull()
    },
  )

  it("notes nothing where the browser keeps things, found or not, and leaves no trace", () => {
    const { kept } = loadTab()

    expect(kept.findAfterSignIn(RESULTS, ALEX)).toBeNull()

    expect(kept.refusal.getSnapshot()).toBeNull()
    expect(sessionStorage).toHaveLength(0)
  })
})
