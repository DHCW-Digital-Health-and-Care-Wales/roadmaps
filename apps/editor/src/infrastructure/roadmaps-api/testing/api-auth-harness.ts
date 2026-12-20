import type { MeResponse } from "@roadmaps/api-types"
import { expect, vi } from "vitest"

import type { AuthState } from "@/domain/auth/auth-client"
import { AppError } from "@/lib/errors"

import {
  createApiAuthClient,
  type ApiAuthClientHandle,
  type ApiAuthClientOptions,
} from "../api-auth-client"
import { ApiError } from "../api-error"
import type { ApiHttpClient, ApiWriteOptions } from "../api-http-client"
import { toApiSession } from "../to-api-session"
import { createTestMeResponse } from "./me-response"

export const NOW = new Date("2026-11-28T09:00:00Z").getTime()
export const MINUTE = 60_000
export const PERSON_ID = "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40"
export const IDLE_EXPIRES_AT = NOW + 60 * MINUTE
export const ABSOLUTE_EXPIRES_AT = NOW + 10 * 60 * MINUTE
export const SIGNED_IN_AT = NOW - 5 * MINUTE

export function iso(ms: number): string {
  return new Date(ms).toISOString()
}

export function me(overrides: Partial<MeResponse> = {}): MeResponse {
  return createTestMeResponse(NOW, overrides)
}

/** An expired state, holding the session `me()` signed in (ADR-018 Option 15). */
export function expired(
  lastError?: "sign-out-failed" | "session-check-failed",
) {
  return {
    status: "expired",
    session: toApiSession(me()),
    ...(lastError === undefined ? {} : { lastError }),
  }
}

export type Answer = () => unknown

/** A refusal as the HTTP client rejects with it. */
export function refusal(status: number, code?: "auth.person_mismatch"): Answer {
  return () => {
    throw new ApiError(status === 401 || code ? "unauthenticated" : "unknown", {
      status,
      code: code ?? (status === 401 ? "auth.unauthenticated" : undefined),
      retryable: status >= 500,
    })
  }
}

export const networkFailure: Answer = () => {
  throw new AppError("network")
}

/** Lets pending answers settle (fake timers leave microtasks alone). */
export async function settle(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0)
}

/** An answer the test settles later, with another answer, once it has moved on. */
export function deferredAnswer() {
  let resolveWith: (next: Answer) => void = () => undefined
  const answer: Answer = () =>
    new Promise((resolve) => {
      // Settles as `next` does: its value, or what it throws.
      resolveWith = (next) => {
        resolve(Promise.resolve().then(next))
      }
    })
  return {
    answer,
    settle: (next: Answer) => {
      resolveWith(next)
    },
  }
}

/**
 * A scripted `ApiHttpClient`: each path answers from its queue (the last answer repeats),
 * and a person mismatch calls `onPersonMismatch` before rejecting, as the real one does.
 */
function createScriptedHttp() {
  const queues = new Map<string, Answer[]>()
  const calls: { method: string; path: string; options: ApiWriteOptions }[] = []
  let onPersonMismatch: () => void = () => undefined

  async function answer(
    method: string,
    path: string,
    options: ApiWriteOptions,
  ) {
    calls.push({ method, path, options })
    await Promise.resolve()
    const queue = queues.get(`${method} ${path}`) ?? []
    const next = queue.length > 1 ? queue.shift() : queue[0]
    if (!next) throw new Error(`No answer for ${method} ${path}`)
    try {
      return next()
    } catch (error) {
      if (error instanceof ApiError && error.code === "auth.person_mismatch") {
        onPersonMismatch()
      }
      throw error
    }
  }

  const http = {
    get: vi.fn(
      (path: string, _schema: unknown, options: ApiWriteOptions = {}) =>
        answer("GET", path, options),
    ),
    post: vi.fn(
      (path: string, _schema: unknown, options: ApiWriteOptions = {}) =>
        answer("POST", path, options),
    ),
  } as unknown as ApiHttpClient

  return {
    http,
    calls,
    /** Queues answers for `method path`. */
    on(method: "GET" | "POST", path: string, ...answers: Answer[]) {
      queues.set(`${method} ${path}`, answers)
    },
    wireMismatch(callback: () => void) {
      onPersonMismatch = callback
    },
  }
}

/**
 * Shared test harness for `createApiAuthClient` suites: manages fake timers, a scripted
 * `ApiHttpClient`, navigation/sign-out spies, and client disposal.
 */
export function createApiAuthHarness() {
  let scripted = createScriptedHttp()
  let client: ApiAuthClientHandle | undefined
  const navigate = vi.fn<(url: string) => void>()
  const onSignOut = vi.fn()

  function reset(): void {
    vi.useFakeTimers({ now: NOW })
    scripted = createScriptedHttp()
    navigate.mockReset()
    onSignOut.mockReset()
  }

  function dispose(): void {
    client?.dispose()
    client = undefined
    vi.useRealTimers()
  }

  function start(options: Partial<ApiAuthClientOptions> = {}) {
    client = createApiAuthClient({
      http: scripted.http,
      navigate,
      onSignOut,
      ...options,
    })
    scripted.wireMismatch(client.notePersonMismatch)
    return client
  }

  /** A client that has found the person signed in. */
  async function startConnected(options: Partial<ApiAuthClientOptions> = {}) {
    scripted.on("GET", "/me", () => me())
    const started = start(options)
    await settle()
    expect(started.getSnapshot().status).toBe("connected")
    return started
  }

  function state(): AuthState {
    if (!client) throw new Error("No client")
    return client.getSnapshot()
  }

  return {
    get scripted() {
      return scripted
    },
    get client(): ApiAuthClientHandle {
      if (!client) throw new Error("No client")
      return client
    },
    navigate,
    onSignOut,
    reset,
    dispose,
    start,
    startConnected,
    state,
  }
}
