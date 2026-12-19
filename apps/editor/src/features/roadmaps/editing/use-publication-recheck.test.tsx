import { act, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import { AppError } from "@/lib/errors"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { renderHookWithProviders } from "@/test/render-with-providers"

import type { RefetchRoadmap } from "../hooks/roadmap-queries"
import { usePublicationRecheck } from "./use-publication-recheck"

const SESSION = createTestApiSession()

function makeRoadmap(overrides: Partial<Roadmap> = {}): Roadmap {
  return createTestRoadmap("nhs-wales-app", "NHS Wales App", {
    itemsLocation: "0190f1c2-0000-7000-8000-000000000001",
    published: true,
    canEdit: true,
    canPublish: true,
    ...overrides,
  })
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe("usePublicationRecheck (STY-218 S6, D7)", () => {
  it("runs refetchRoadmap once on same-person expired -> connected and surfaces failed -> Retry -> rechecked", async () => {
    let calls = 0
    const onFresh = vi.fn()
    const refetchRoadmap = vi.fn<RefetchRoadmap>(() => {
      calls += 1
      if (calls === 1) {
        return Promise.resolve({
          isError: true,
          error: new AppError("network", { retryable: true }),
        })
      }
      return Promise.resolve({ isError: false, data: makeRoadmap() })
    })

    const { result, authClient } = renderHookWithProviders(
      () =>
        usePublicationRecheck({
          open: true,
          refetchRoadmap,
          onMissing: vi.fn(),
          onForbidden: vi.fn(),
          onFresh,
        }),
      {
        authMode: "api",
        authState: apiConnected(SESSION),
        scope: () => "dhcw",
      },
    )

    act(() => {
      result.current.markExpired()
      authClient.setState({ status: "expired" as const, session: SESSION })
    })
    expect(result.current.expired).toBe(true)

    act(() => {
      authClient.setState(apiConnected(SESSION))
    })
    await waitFor(() => {
      expect(result.current.recheck).toBe("failed")
    })
    expect(result.current.expired).toBe(false)
    expect(refetchRoadmap).toHaveBeenCalledTimes(1)
    expect(onFresh).not.toHaveBeenCalled()

    act(() => {
      result.current.retryRecheck()
    })
    await waitFor(() => {
      expect(result.current.recheck).toBe("rechecked")
    })
    expect(refetchRoadmap).toHaveBeenCalledTimes(2)
    expect(onFresh).toHaveBeenCalledTimes(1)
  })

  it("re-marks expired when a recheck itself fails with 401", async () => {
    const refetchRoadmap = vi.fn<RefetchRoadmap>(() =>
      Promise.resolve({
        isError: true,
        error: new AppError("unauthenticated", { status: 401 }),
      }),
    )

    const { result, authClient } = renderHookWithProviders(
      () =>
        usePublicationRecheck({
          open: true,
          refetchRoadmap,
          onMissing: vi.fn(),
          onForbidden: vi.fn(),
          onFresh: vi.fn(),
        }),
      {
        authMode: "api",
        authState: { status: "expired" as const, session: SESSION },
        scope: () => "dhcw",
      },
    )

    act(() => {
      authClient.setState(apiConnected(SESSION))
    })
    await waitFor(() => {
      expect(refetchRoadmap).toHaveBeenCalledTimes(1)
      expect(result.current.expired).toBe(true)
      expect(result.current.recheck).toBe("idle")
    })
  })

  it("routes missing and lost-publish results to onMissing and onForbidden", async () => {
    const onMissing = vi.fn()
    const onForbidden = vi.fn()
    const forbiddenRoadmap = makeRoadmap({ canPublish: false })
    let response: Awaited<ReturnType<RefetchRoadmap>> = {
      isError: false,
      data: undefined,
    }
    const refetchRoadmap = vi.fn<RefetchRoadmap>(() =>
      Promise.resolve(response),
    )

    const { result } = renderHookWithProviders(
      () =>
        usePublicationRecheck({
          open: true,
          refetchRoadmap,
          onMissing,
          onForbidden,
          onFresh: vi.fn(),
        }),
      {
        authMode: "api",
        authState: apiConnected(SESSION),
        scope: () => "dhcw",
      },
    )

    act(() => {
      result.current.retryRecheck()
    })
    await waitFor(() => {
      expect(onMissing).toHaveBeenCalledTimes(1)
    })

    response = { isError: false, data: forbiddenRoadmap }
    act(() => {
      result.current.retryRecheck()
    })
    await waitFor(() => {
      expect(onForbidden).toHaveBeenCalledTimes(1)
      expect(onForbidden).toHaveBeenCalledWith(
        forbiddenRoadmap,
        expect.anything(),
      )
    })
  })

  it("ignores an in-flight recheck that resolves after the dialog closes", async () => {
    const pending = deferred<Awaited<ReturnType<RefetchRoadmap>>>()
    const onFresh = vi.fn()
    let open = true

    const rendered = renderHookWithProviders(
      () =>
        usePublicationRecheck({
          open,
          refetchRoadmap: () => pending.promise,
          onMissing: vi.fn(),
          onForbidden: vi.fn(),
          onFresh,
        }),
      {
        authMode: "api",
        authState: apiConnected(SESSION),
        scope: () => "dhcw",
      },
    )

    act(() => {
      rendered.result.current.retryRecheck()
    })
    expect(rendered.result.current.recheck).toBe("rechecking")

    open = false
    rendered.rerender()

    await act(async () => {
      pending.resolve({ isError: false, data: makeRoadmap() })
      await pending.promise
    })
    expect(onFresh).not.toHaveBeenCalled()
  })
})
