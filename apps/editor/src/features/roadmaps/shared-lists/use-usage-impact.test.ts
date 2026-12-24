import { onlineManager } from "@tanstack/react-query"
import { act, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Family } from "@/domain/roadmap/family"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { ListEntryUsage } from "@/domain/roadmap/tenant-lists-admin-repository"
import {
  MEDICINES_AND_DIAGNOSTICS,
  SINGLE_RECORD,
  TEST_FAMILIES,
} from "@/domain/roadmap/testing/test-lists"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { AppError } from "@/lib/errors"
import { renderHookWithProviders } from "@/test/render-with-providers"

import {
  familyListQueryOptions,
  roadmapKeysFor,
} from "../hooks/roadmap-queries"
import { holdCall } from "../testing/held-call"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { usageImpact } from "./change-impact"
import { useUsageImpact } from "./use-usage-impact"

const SESSION = createTestApiSession()
const KEYS = roadmapKeysFor("dhcw")
const LISTED = createTestRoadmap("a", "A", { itemsLocation: "uuid-of-a" })
const ADDED = createTestRoadmap("b", "B", { itemsLocation: "uuid-of-b" })
const USAGE: ListEntryUsage = {
  draftRoadmapIds: ["uuid-of-a"],
  publishedRoadmapIds: [],
}
const WITH_ADDED: ListEntryUsage = {
  draftRoadmapIds: ["uuid-of-a"],
  publishedRoadmapIds: ["uuid-of-b"],
}

/**
 * The hook in an open panel, on a page that has listed one roadmap, with `read` to start
 * its read of Single Record's usage and spies for what it comes to.
 */
function renderUsage({
  readUsage = () => Promise.resolve(USAGE),
  listFamilies = () => Promise.resolve([...TEST_FAMILIES]),
  listRoadmaps = () => Promise.resolve([LISTED, ADDED]),
}: {
  readUsage?: () => Promise<ListEntryUsage>
  listFamilies?: () => Promise<Family[] | null>
  listRoadmaps?: () => Promise<Roadmap[]>
} = {}) {
  const repository = {
    ...createInMemoryRoadmapRepository(),
    listFamilies: vi.fn(listFamilies),
    listRoadmaps: vi.fn(listRoadmaps),
  }
  const panel = { open: true }
  const rendered = renderHookWithProviders(() => useUsageImpact(panel.open), {
    authMode: "api",
    authState: apiConnected(SESSION),
    repository,
    scope: () => "dhcw",
  })
  rendered.queryClient.setQueryData(KEYS.list(), [LISTED])
  const handlers = { onRead: vi.fn(), onGone: vi.fn(), onError: vi.fn() }
  const readSpy =
    vi.fn<
      (options: { signal?: AbortSignal | undefined }) => Promise<ListEntryUsage>
    >(readUsage)
  const read = () => {
    let done = Promise.resolve()
    act(() => {
      done = rendered.result.current.read(
        {
          entryId: SINGLE_RECORD.id,
          list: familyListQueryOptions(repository, KEYS),
          readUsage: readSpy,
        },
        handlers,
      )
    })
    return done
  }
  const close = () => {
    panel.open = false
    rendered.rerender()
  }
  return { ...rendered, repository, handlers, readUsage: readSpy, read, close }
}

/** The one outcome, checking that the hook gave no other. */
function expectOnly(
  handlers: ReturnType<typeof renderUsage>["handlers"],
  outcome: keyof ReturnType<typeof renderUsage>["handlers"] | "none",
) {
  for (const [name, handler] of Object.entries(handlers)) {
    expect(handler).toHaveBeenCalledTimes(name === outcome ? 1 : 0)
  }
}

afterEach(() => {
  onlineManager.setOnline(true)
})

describe("useUsageImpact (STY-274 S3)", () => {
  it("reads the usage afresh each time, and no list when the page's names every roadmap", async () => {
    const { read, result, handlers, readUsage, repository } = renderUsage()

    const done = read()
    expect(result.current.reading).toBe(true)
    await act(() => done)
    expect(result.current.reading).toBe(false)
    expect(handlers.onRead).toHaveBeenCalledWith(usageImpact(USAGE, [LISTED]))
    expectOnly(handlers, "onRead")

    await act(read)
    expect(readUsage).toHaveBeenCalledTimes(2)
    expect(repository.listRoadmaps).not.toHaveBeenCalled()
  })

  it.each([
    ["names a roadmap the page doesn't list", undefined, [LISTED, ADDED]],
    [
      "counts it when that read fails",
      () => Promise.reject(new AppError("network")),
      [LISTED],
    ],
  ])(
    "reads the roadmaps again, once: %s",
    async (_name, listRoadmaps, named) => {
      const { read, handlers, repository } = renderUsage({
        readUsage: () => Promise.resolve(WITH_ADDED),
        ...(listRoadmaps && { listRoadmaps }),
      })

      await act(read)

      expect(handlers.onRead).toHaveBeenCalledWith(
        usageImpact(WITH_ADDED, named),
      )
      expect(repository.listRoadmaps).toHaveBeenCalledOnce()
    },
  )

  it.each(["close", "unmount"] as const)(
    "aborts on %s, and does nothing with a late answer",
    async (leave) => {
      const { held, release } = holdCall(() => Promise.resolve(USAGE))
      const { read, handlers, readUsage, ...rendered } = renderUsage({
        readUsage: held,
      })
      const done = read()
      await waitFor(() => {
        expect(readUsage).toHaveBeenCalledOnce()
      })

      act(() => {
        rendered[leave]()
      })
      expect(readUsage.mock.calls[0]?.[0].signal?.aborted).toBe(true)
      release()
      await act(() => done)

      expectOnly(handlers, "none")
    },
  )

  it("does nothing when the panel closes while the roadmaps are read again", async () => {
    const { held, release } = holdCall(() => Promise.resolve([LISTED, ADDED]))
    const { read, handlers, repository, close } = renderUsage({
      readUsage: () => Promise.resolve(WITH_ADDED),
      listRoadmaps: held,
    })
    const done = read()
    await waitFor(() => {
      expect(repository.listRoadmaps).toHaveBeenCalledOnce()
    })

    act(close)
    release()
    await act(() => done)

    expectOnly(handlers, "none")
  })

  it("is sent offline, where it fails at once and is never sent again", async () => {
    const { read, handlers, readUsage } = renderUsage({
      readUsage: () => Promise.reject(new AppError("network")),
    })
    onlineManager.setOnline(false)

    await act(read)
    act(() => {
      onlineManager.setOnline(true)
    })

    expect(handlers.onError).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "network" }),
    )
    expect(readUsage).toHaveBeenCalledOnce()
  })

  it.each([
    [
      "says it is gone once the list, read again, has it no more",
      () => Promise.resolve([MEDICINES_AND_DIAGNOSTICS]),
      "onGone",
      undefined,
    ],
    [
      "fails when the list still has it",
      () => Promise.resolve([...TEST_FAMILIES]),
      "onError",
      "not-found",
    ],
    [
      "fails when the list can't be read",
      () => Promise.reject(new AppError("network")),
      "onError",
      "network",
    ],
  ] as const)(
    "of an entry not found, offline too, %s",
    async (_name, listFamilies, outcome, kind) => {
      const { read, handlers, repository } = renderUsage({
        readUsage: () => Promise.reject(new AppError("not-found")),
        listFamilies,
      })
      onlineManager.setOnline(false)

      await act(read)

      expect(repository.listFamilies).toHaveBeenCalledOnce()
      expectOnly(handlers, outcome)
      if (kind) {
        expect(handlers.onError).toHaveBeenCalledWith(
          expect.objectContaining({ kind }),
        )
      }
    },
  )

  it("isn't said to be gone by the list as cached, when the session ends as it is read again", async () => {
    const { held, release } = holdCall(() =>
      Promise.resolve([MEDICINES_AND_DIAGNOSTICS]),
    )
    const { read, handlers, authClient, queryClient } = renderUsage({
      readUsage: () => Promise.reject(new AppError("not-found")),
      listFamilies: held,
    })
    queryClient.setQueryData(KEYS.families(), [MEDICINES_AND_DIAGNOSTICS])
    const done = read()
    await waitFor(() => {
      expect(held).toHaveBeenCalledOnce()
    })

    act(() => {
      authClient.setState({ status: "expired", session: SESSION })
    })
    release()
    await act(() => done)

    expectOnly(handlers, "onError")
    expect(handlers.onError).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "unauthenticated" }),
    )
  })

  it.each([
    [
      "the session expires",
      "unauthenticated",
      ({ authClient }: ReturnType<typeof renderUsage>) => {
        authClient.setState({ status: "expired", session: SESSION })
      },
    ],
    [
      "the person signs out",
      "unauthenticated",
      ({ authClient }: ReturnType<typeof renderUsage>) => {
        authClient.disconnect()
      },
    ],
    [
      "anything else cancels it",
      "unknown",
      ({ queryClient }: ReturnType<typeof renderUsage>) => {
        void queryClient.cancelQueries({ queryKey: KEYS.families() })
      },
    ],
  ])(
    "fails, never with an earlier answer, when %s",
    async (_name, kind, interrupt) => {
      const { held, release } = holdCall(() => Promise.resolve(USAGE))
      const answers = [() => Promise.resolve(USAGE), held]
      const usage = renderUsage({
        readUsage: () => (answers.shift() ?? held)(),
      })
      await act(usage.read)
      usage.handlers.onRead.mockClear()
      const done = usage.read()
      await waitFor(() => {
        expect(held).toHaveBeenCalledOnce()
      })

      act(() => {
        interrupt(usage)
      })
      release()
      await act(() => done)

      expectOnly(usage.handlers, "onError")
      expect(usage.handlers.onError).toHaveBeenCalledWith(
        expect.objectContaining({ kind }),
      )
      expect(usage.result.current.reading).toBe(false)
    },
  )
})
