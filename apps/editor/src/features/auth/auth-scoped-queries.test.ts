import { QueryClient, QueryObserver } from "@tanstack/react-query"
import { act } from "react"
import { describe, expect, it, vi } from "vitest"

import type { AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"

import {
  authScopedQueryKey,
  currentAuthSession,
  invalidateAuthScopedQueriesOnSessionEnd,
  removeAuthScopedQueries,
} from "./auth-scoped-queries"
import { createFakeAuthClient } from "./testing/fake-auth-client"

const scopedKey = [...authScopedQueryKey, "roadmaps"]
const connected = {
  status: "connected",
  expiresAt: Date.now() + 60_000,
} as const satisfies AuthState

function setup() {
  const queryClient = new QueryClient()
  queryClient.setQueryData(scopedKey, "cached")
  queryClient.setQueryData(["public"], "kept")
  const isInvalidated = (key: readonly unknown[]) =>
    queryClient.getQueryState(key)?.isInvalidated
  return { queryClient, isInvalidated }
}

describe("currentAuthSession", () => {
  const session = createTestApiSession()
  const slid = { ...session, idleExpiresAt: session.idleExpiresAt + 60_000 }

  it.each<[string, AuthState, unknown]>([
    ["a Sheets session, by its token's expiry", connected, connected.expiresAt],
    [
      "an API session, by its person and sign-in",
      apiConnected(session),
      `${session.personId}:${String(session.signedInAt)}`,
    ],
    [
      "an API session after a slide or an extension, unchanged (D12)",
      apiConnected(slid),
      `${session.personId}:${String(session.signedInAt)}`,
    ],
    ["no session while expired", { status: "expired" }, null],
    ["no session while ready", { status: "ready" }, null],
  ])("identifies %s", (_name, state, identity) => {
    expect(currentAuthSession({ getSnapshot: () => state })).toBe(identity)
  })
})

describe("removeAuthScopedQueries", () => {
  it("drops only auth-scoped data", () => {
    const { queryClient } = setup()

    removeAuthScopedQueries(queryClient)

    expect(queryClient.getQueryData(scopedKey)).toBeUndefined()
    expect(queryClient.getQueryData(["public"])).toBe("kept")
  })
})

describe("invalidateAuthScopedQueriesOnSessionEnd", () => {
  it("marks auth-scoped data stale, but keeps it, when a session expires", async () => {
    const { queryClient, isInvalidated } = setup()
    const authClient = createFakeAuthClient(connected)
    invalidateAuthScopedQueriesOnSessionEnd(authClient, queryClient)

    act(() => {
      authClient.setState({ status: "expired" })
    })

    await vi.waitFor(() => {
      expect(isInvalidated(scopedKey)).toBe(true)
    })
    expect(queryClient.getQueryData(scopedKey)).toBe("cached")
    expect(isInvalidated(["public"])).toBe(false)
  })

  it("abandons a request in flight, so its late reply cannot make the data fresh", async () => {
    const { queryClient, isInvalidated } = setup()
    const authClient = createFakeAuthClient(connected)
    invalidateAuthScopedQueriesOnSessionEnd(authClient, queryClient)
    let reply: (data: string) => void = () => undefined
    let signal: AbortSignal | undefined
    const observer = new QueryObserver(queryClient, {
      queryKey: scopedKey,
      queryFn: (context) => {
        signal = context.signal
        return new Promise<string>((resolve) => {
          reply = resolve
        })
      },
      staleTime: 60_000,
    })
    const unsubscribe = observer.subscribe(() => undefined)
    void observer.refetch()

    act(() => {
      authClient.setState({ status: "expired" })
    })
    await vi.waitFor(() => {
      expect(isInvalidated(scopedKey)).toBe(true)
    })
    reply("late")
    await Promise.resolve()

    expect(signal?.aborted).toBe(true)
    expect(queryClient.getQueryState(scopedKey)).toMatchObject({
      data: "cached",
      fetchStatus: "idle",
      isInvalidated: true,
    })
    unsubscribe()
  })

  it("ignores changes that do not end a session", () => {
    const { queryClient, isInvalidated } = setup()
    const authClient = createFakeAuthClient({ status: "ready" })
    const stop = invalidateAuthScopedQueriesOnSessionEnd(
      authClient,
      queryClient,
    )

    act(() => {
      authClient.setState({ status: "connecting" })
    })
    stop()
    act(() => {
      authClient.setState({ status: "connected", expiresAt: Date.now() })
      authClient.setState({ status: "expired" })
    })

    expect(isInvalidated(scopedKey)).toBe(false)
  })
})
