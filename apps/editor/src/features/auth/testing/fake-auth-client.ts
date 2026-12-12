import { type Mock, vi } from "vitest"

import type {
  ApiAuthClient,
  AuthMode,
  AuthState,
  SheetsAuthClient,
  SignInProviders,
} from "@/domain/auth/auth-client"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import {
  apiConnected,
  GOOGLE_PROVIDER,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { AppError } from "@/lib/errors"
import { createExternalStore } from "@/lib/external-store"

const ONE_HOUR_MS = 60 * 60 * 1000

/** What a fake adds to either mode's client. */
interface FakeControls {
  /** Moves the fake to any state and notifies subscribers. */
  readonly setState: (state: AuthState) => void
  /** Moves to `connected` (an hour from now), renewing a `connected` session too. */
  readonly connect: Mock<() => void>
  /** Moves to `ready`, then calls `onDisconnect`. */
  readonly disconnect: Mock<() => void>
  /** Moves `connected` to `expired`, which keeps an API session on screen. */
  readonly reportUnauthenticated: Mock<() => void>
}

/** What a fake adds to API mode's client. */
interface FakeApiControls {
  /** Moves the fake's sign-in providers to any state and notifies subscribers. */
  readonly setProviders: (providers: SignInProviders) => void
}

export type FakeAuthClient =
  | (SheetsAuthClient & FakeControls)
  | (ApiAuthClient & FakeControls & FakeApiControls)

export interface FakeAuthClientOptions {
  /** Called after `disconnect()`, like the real clients' `onDisconnect` and `onSignOut`. */
  onDisconnect?: (() => void) | undefined
  /** Which mode's client it stands in for. Defaults to `sheets`. */
  mode?: AuthMode | undefined
  /** API mode: the sign-in providers the API enables. Defaults to Google alone. */
  providers?: SignInProviders | undefined
}

/**
 * A controllable `AuthClient` for component tests (test code only). Actions are spies
 * that apply the happy-path transition; `setState` reaches every other state. In API mode
 * a `connected` state holds a test session, and the API's own actions are spies that
 * resolve without changing the state; looking up an invitation finds none until a test
 * answers it.
 */
export function createFakeAuthClient(
  initialState: AuthState = { status: "ready" },
  {
    onDisconnect,
    mode = "sheets",
    providers = { status: "loaded", providers: [GOOGLE_PROVIDER] },
  }: FakeAuthClientOptions = {},
): FakeAuthClient {
  const store = createExternalStore(initialState)
  const isConnected = () => store.getSnapshot().status === "connected"

  const controls = {
    getSnapshot: store.getSnapshot,
    subscribe: store.subscribe,
    setState: store.setSnapshot,
    connect: vi.fn(() => {
      const expiresAt = Date.now() + ONE_HOUR_MS
      store.setSnapshot(
        mode === "api"
          ? apiConnected(createTestApiSession({ idleExpiresAt: expiresAt }))
          : { status: "connected", expiresAt },
      )
    }),
    disconnect: vi.fn(() => {
      store.setSnapshot({ status: "ready" })
      onDisconnect?.()
    }),
    reportUnauthenticated: vi.fn(() => {
      if (!isConnected()) return
      const session = heldApiSessionOf(store.getSnapshot())
      store.setSnapshot(
        session ? { status: "expired", session } : { status: "expired" },
      )
    }),
  }
  if (mode === "sheets") return { mode, ...controls }
  const settled = () => Promise.resolve()
  const providersStore = createExternalStore(providers)
  return {
    mode,
    ...controls,
    getProviders: providersStore.getSnapshot,
    subscribeProviders: providersStore.subscribe,
    setProviders: providersStore.setSnapshot,
    refreshProviders: vi.fn(settled),
    signIn: vi.fn(settled),
    refreshSession: vi.fn(settled),
    extendSession: vi.fn(settled),
    signOut: vi.fn(settled),
    signOutAll: vi.fn(settled),
    // A token the test hasn't answered for is not found; accepting leaves the page.
    lookupInvitation: vi.fn(() => Promise.reject(new AppError("not-found"))),
    redeemInvitation: vi.fn(() => Promise.resolve("redirecting" as const)),
  }
}
