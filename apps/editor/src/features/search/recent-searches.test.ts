import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest"

import type { AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"

import {
  forgetLostRecentSearches,
  readRecentSearches,
  RECENT_SEARCHES_STORAGE_KEY,
  rememberSearch,
} from "./recent-searches"
import { MAX_SEARCH_LENGTH } from "./search-query"

const LONG = "b".repeat(MAX_SEARCH_LENGTH + 1)
const session = createTestApiSession()
const CARYS = { personId: session.personId, tenantSlug: "dhcw" }
const kept = () => sessionStorage.getItem(RECENT_SEARCHES_STORAGE_KEY)

/** An auth client whose state a test sets. */
function authClientAt(initial: AuthState) {
  let state = initial
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    become: (next: AuthState) => {
      state = next
      for (const listener of listeners) listener()
    },
  }
}

afterEach(() => {
  sessionStorage.clear()
})

describe("The searches kept (S4)", () => {
  it("keeps the last three, latest first, each once and as it was typed, and nothing blank", () => {
    for (const typed of ["one", " tag:Two ", "three", "  ", '"', "one", "4"]) {
      rememberSearch(CARYS, typed)
    }

    expect(readRecentSearches(CARYS)).toEqual(["4", "one", "three"])
    expect(localStorage).toHaveLength(0)
  })

  it.each([
    ["not JSON", "{"],
    ["null", "null"],
    ["a list", "[]"],
    ["no searches", JSON.stringify(CARYS)],
    ["searches of another shape", JSON.stringify({ ...CARYS, searches: {} })],
    ["no one's", JSON.stringify({ ...CARYS, personId: 1, searches: ["one"] })],
  ])("reads none from %s, and keeps the next", (_, stored) => {
    sessionStorage.setItem(RECENT_SEARCHES_STORAGE_KEY, stored)

    expect(readRecentSearches(CARYS)).toEqual([])
    rememberSearch(CARYS, "next")
    expect(readRecentSearches(CARYS)).toEqual(["next"])
  })

  it("takes only searches from what something else wrote", () => {
    sessionStorage.setItem(
      RECENT_SEARCHES_STORAGE_KEY,
      JSON.stringify({
        ...CARYS,
        searches: [1, " ", "a", "a", LONG, null, "c", "d"],
      }),
    )

    expect(readRecentSearches(CARYS)).toEqual([
      "a",
      LONG.slice(0, MAX_SEARCH_LENGTH),
      "c",
    ])
  })

  it("has none, and no error, in a browser that refuses to keep or read them (S5)", () => {
    const refusal = new DOMException("Refused", "SecurityError")
    const spies = (["getItem", "setItem", "removeItem"] as const).map((name) =>
      vi.spyOn(Storage.prototype, name).mockImplementation(() => {
        throw refusal
      }),
    )
    onTestFinished(() => {
      for (const spy of spies) spy.mockRestore()
    })

    rememberSearch(CARYS, "one")
    forgetLostRecentSearches(authClientAt({ status: "ready" }))

    expect(readRecentSearches(CARYS)).toEqual([])
  })

  it("leaves those it has as they are when there is no room for another (S5)", () => {
    rememberSearch(CARYS, "one")
    const spy = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new DOMException("Full", "QuotaExceededError")
      })
    onTestFinished(() => {
      spy.mockRestore()
    })

    rememberSearch(CARYS, "two")

    expect(readRecentSearches(CARYS)).toEqual(["one"])
  })
})

describe("Whose they are (S5)", () => {
  it.each([
    ["person", { ...CARYS, personId: "another" }],
    ["organisation", { ...CARYS, tenantSlug: "cwm-aur" }],
  ])("shows another %s none, and keeps theirs in their place", (_, other) => {
    rememberSearch(CARYS, "one")

    expect(readRecentSearches(other)).toEqual([])
    rememberSearch(other, "two")
    expect(readRecentSearches(other)).toEqual(["two"])
    expect(kept()).not.toContain("one")
  })

  it.each<[string, AuthState]>([
    ["the person signs out", { status: "ready" }],
    ["a sign-in fails", { status: "error", error: "sign-in-failed" }],
    [
      "another person signs in",
      apiConnected(createTestApiSession({ personId: "another" })),
    ],
    [
      "the person is no longer in the organisation",
      apiConnected(createTestApiSession({ memberships: [] })),
    ],
  ])("forgets them as %s", (_, next) => {
    rememberSearch(CARYS, "one")
    const client = authClientAt(apiConnected(session))
    forgetLostRecentSearches(client)
    expect(readRecentSearches(CARYS)).toEqual(["one"])

    client.become(next)

    expect(kept()).toBeNull()
  })

  it("forgets what a tab opened signed out was left with", () => {
    rememberSearch(CARYS, "one")

    forgetLostRecentSearches(authClientAt({ status: "ready" }))

    expect(kept()).toBeNull()
  })

  it.each<[string, AuthState]>([
    ["is checked", { status: "initializing" }],
    ["couldn't be checked", { status: "error", error: "session-check-failed" }],
    ["has expired", { status: "expired", session }],
    ["is extended", apiConnected(createTestApiSession())],
  ])("keeps them while the session %s", (_, next) => {
    rememberSearch(CARYS, "one")
    const client = authClientAt({ status: "initializing" })
    forgetLostRecentSearches(client)

    client.become(next)

    expect(readRecentSearches(CARYS)).toEqual(["one"])
  })
})
