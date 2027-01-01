import { QueryObserver } from "@tanstack/react-query"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { ItemsAtRevision } from "@/domain/roadmap/organisation-items-repository"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createAppHeldState } from "@/features/roadmaps/editing/held-state"
import {
  JOIN_READ,
  roadmapKeysFor,
} from "@/features/roadmaps/hooks/roadmap-queries"
import { AppError } from "@/lib/errors"
import { createQueryClient } from "@/lib/query-client"
import { deferred } from "@/test/deferred"

import {
  BETWEEN_READS_MS,
  itemsBehind,
  keepOnlySearchesOf,
  organisationItemsQueryOptions,
  searchKeysFor,
} from "./organisation-items"

const listed = (id: string, savedRevision: number): Roadmap =>
  createTestRoadmap(id, id, { itemsLocation: id, savedRevision })

const at = (revision: number): ItemsAtRevision => ({ revision, items: [] })

const refused = () => new AppError("rate-limited", { status: 503 })

beforeEach(() => {
  vi.useFakeTimers()
  // No spread between tabs, so each wait is its shortest.
  vi.spyOn(Math, "random").mockReturnValue(0)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** The items query of DHCW, watched as a results page does, over a list and its answers. */
function search(
  list: readonly Roadmap[],
  {
    listAllItems = () => Promise.resolve(new Map<string, ItemsAtRevision>()),
    listItemsOf = () => Promise.resolve(at(9)),
  }: {
    listAllItems?: () => Promise<ReadonlyMap<string, ItemsAtRevision>>
    listItemsOf?: (
      itemsLocation: string,
      options?: { signal?: AbortSignal | undefined },
    ) => Promise<ItemsAtRevision>
  } = {},
) {
  const client = createQueryClient()
  const setList = (roadmaps: readonly Roadmap[]) => {
    client.setQueryData(roadmapKeysFor("dhcw").list(), [...roadmaps])
  }
  setList(list)
  const all = vi.fn(listAllItems)
  const one = vi.fn(listItemsOf)
  const observer = new QueryObserver(
    client,
    organisationItemsQueryOptions(
      { listAllItems: all, listItemsOf: one },
      "dhcw",
    ),
  )
  const watch = () => observer.subscribe(() => undefined)
  const stop = watch()
  return {
    client,
    all,
    one,
    stop,
    watch,
    setList,
    readOnes: () => one.mock.calls.map(([itemsLocation]) => itemsLocation),
    checkAgain: () => {
      void observer.refetch(JOIN_READ)
    },
    result: () => observer.getCurrentResult(),
    held: () =>
      Object.fromEntries(
        [...(observer.getCurrentResult().data ?? [])].map(
          ([location, { revision }]) => [location, revision],
        ),
      ),
  }
}

const settle = () => vi.advanceTimersByTimeAsync(0)

describe("what is out of date (STY-320 S15)", () => {
  it("is a roadmap saved since, one never read and one gone; not one only published or read later than its save", () => {
    const { due, gone } = itemsBehind(
      [listed("saved", 5), listed("added", 1), listed("published", 2)],
      new Map([
        ["saved", at(4)],
        ["published", at(3)],
        ["gone", at(1)],
      ]),
    )

    expect(due.map(({ id }) => id)).toEqual(["saved", "added"])
    expect(gone).toEqual(["gone"])
  })
})

describe("the organisation's items (STY-320)", () => {
  it("are read whole once, then only the roadmaps changed, through their own reads (S15)", async () => {
    const { all, readOnes, setList, checkAgain, held } = search(
      [listed("a", 1), listed("b", 1), listed("gone", 1)],
      {
        listAllItems: () =>
          Promise.resolve(
            new Map([
              ["a", at(1)],
              ["b", at(1)],
              ["gone", at(1)],
            ]),
          ),
      },
    )
    await settle()
    setList([listed("a", 2), listed("b", 1), listed("added", 1)])
    checkAgain()
    await settle()

    expect(all).toHaveBeenCalledOnce()
    expect(readOnes()).toEqual(["a", "added"])
    expect(held()).toEqual({ a: 9, b: 1, added: 9 })
  })

  it("read many changed roadmaps a few at a time, spaced out, keeping each few (S15)", async () => {
    const list = ["a", "b", "c", "d", "e"].map((id) => listed(id, 1))
    const { readOnes, checkAgain, held } = search(list)
    await settle()
    checkAgain()
    await settle()

    expect(readOnes()).toEqual(["a", "b", "c"])
    expect(held()).toEqual({ a: 9, b: 9, c: 9 })

    await vi.advanceTimersByTimeAsync(BETWEEN_READS_MS - 1)
    expect(readOnes()).toHaveLength(3)
    await vi.advanceTimersByTimeAsync(1)
    expect(readOnes()).toEqual(["a", "b", "c", "d", "e"])
  })

  it("wait with all the rest once one is refused, then read only what is left (S15)", async () => {
    let refusals = 1
    const { readOnes, checkAgain, held, result } = search(
      ["a", "b", "c", "d"].map((id) => listed(id, 1)),
      {
        listItemsOf: (itemsLocation) =>
          itemsLocation === "b" && refusals-- > 0
            ? Promise.reject(refused())
            : Promise.resolve(at(1)),
      },
    )
    await settle()
    checkAgain()
    await settle()
    await vi.advanceTimersByTimeAsync(1_999)
    expect(readOnes()).toEqual(["a", "b", "c"])
    expect(held()).toEqual({ a: 1, c: 1 })

    await vi.advanceTimersByTimeAsync(1)
    expect(readOnes()).toEqual(["a", "b", "c", "b", "d"])
    expect(held()).toEqual({ a: 1, b: 1, c: 1, d: 1 })
    expect(result().isError).toBe(false)
  })

  it("try a whole read again by themselves, after a longer pause each time, then stop (S8)", async () => {
    const { all, result } = search([], {
      listAllItems: () => Promise.reject(refused()),
    })
    await settle()
    expect(all).toHaveBeenCalledTimes(1)
    for (const [pause, reads] of [
      [2_000, 2],
      [4_000, 3],
    ] as const) {
      await vi.advanceTimersByTimeAsync(pause - 1)
      expect(all).toHaveBeenCalledTimes(reads - 1)
      await vi.advanceTimersByTimeAsync(1)
      expect(all).toHaveBeenCalledTimes(reads)
    }
    expect(result().isError).toBe(true)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(all).toHaveBeenCalledTimes(3)
  })

  it("read the rest past a roadmap that isn't there any more, and then ask for the list again", async () => {
    const { client, readOnes, checkAgain, held } = search(
      ["a", "b", "c", "d"].map((id) => listed(id, 1)),
      {
        listItemsOf: (itemsLocation) =>
          itemsLocation === "a"
            ? Promise.reject(new AppError("not-found"))
            : Promise.resolve(at(1)),
      },
    )
    await settle()
    checkAgain()
    await settle()
    await vi.advanceTimersByTimeAsync(BETWEEN_READS_MS)

    expect(readOnes()).toEqual(["a", "b", "c", "d"])
    expect(held()).toEqual({ b: 1, c: 1, d: 1 })
    expect(
      client.getQueryState(roadmapKeysFor("dhcw").list())?.isInvalidated,
    ).toBe(true)
  })

  it("hold the wait for a reader who leaves during it and comes back (S8)", async () => {
    const { readOnes, checkAgain, stop, watch } = search([listed("a", 1)], {
      listItemsOf: () => Promise.reject(refused()),
    })
    await settle()
    checkAgain()
    await settle()
    stop()
    await vi.advanceTimersByTimeAsync(500)
    watch()
    checkAgain()
    await vi.advanceTimersByTimeAsync(1_499)
    expect(readOnes()).toEqual(["a"])
    await vi.advanceTimersByTimeAsync(1)
    expect(readOnes()).toEqual(["a", "a"])
  })

  it("hold the wait, too, for a reader who leaves while others read with the refused one are unanswered (S15)", async () => {
    const { readOnes, checkAgain, stop, watch } = search(
      [listed("a", 1), listed("b", 1)],
      {
        listItemsOf: (itemsLocation) =>
          itemsLocation === "a"
            ? Promise.reject(refused())
            : new Promise(() => undefined),
      },
    )
    await settle()
    checkAgain()
    await settle()
    stop()
    watch()
    checkAgain()
    await vi.advanceTimersByTimeAsync(1_999)
    expect(readOnes()).toEqual(["a", "b"])
    await vi.advanceTimersByTimeAsync(1)
    expect(readOnes()).toEqual(["a", "b", "a", "b"])
  })

  it("report a session that has ended at once, whatever is read beside it, and read no more (S11)", async () => {
    const ended = new AppError("unauthenticated", { status: 401 })
    const { readOnes, checkAgain, result } = search(
      ["a", "b", "c", "d"].map((id) => listed(id, 1)),
      {
        listItemsOf: (itemsLocation) =>
          itemsLocation === "a"
            ? Promise.reject(refused())
            : itemsLocation === "b"
              ? Promise.reject(ended)
              : new Promise(() => undefined),
      },
    )
    await settle()
    checkAgain()
    await settle()
    expect(result().error).toBe(ended)

    await vi.advanceTimersByTimeAsync(60_000)
    expect(readOnes()).toEqual(["a", "b", "c"])
  })

  it("aren't read after the wait once its reader has gone, nor twice where the session ended and came back", async () => {
    const { client, readOnes, checkAgain, stop, watch } = search(
      [listed("a", 1)],
      { listItemsOf: () => Promise.reject(refused()) },
    )
    await settle()
    checkAgain()
    await settle()
    stop()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(readOnes()).toEqual(["a"])

    watch()
    checkAgain()
    await settle()
    expect(readOnes()).toEqual(["a", "a"])
    await client.cancelQueries({ queryKey: searchKeysFor("dhcw").all })
    checkAgain()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(readOnes()).toEqual(["a", "a", "a"])
  })

  it("keep what is held, and read nothing, while there is no roadmaps list to go by", async () => {
    const { client, readOnes, checkAgain, held } = search([listed("a", 1)], {
      listAllItems: () => Promise.resolve(new Map([["a", at(1)]])),
    })
    await settle()
    client.removeQueries({ queryKey: roadmapKeysFor("dhcw").list() })
    checkAgain()
    await settle()

    expect(readOnes()).toEqual([])
    expect(held()).toEqual({ a: 1 })
  })

  it("keep a whole read going while its reader opens a result, and stop reading one by one", async () => {
    const whole = search([])
    whole.stop()
    await settle()
    expect(
      whole.client.getQueryData(searchKeysFor("dhcw").items()),
    ).toBeDefined()

    const signals: (AbortSignal | undefined)[] = []
    const ones = search(
      ["a", "b", "c", "d"].map((id) => listed(id, 1)),
      {
        listItemsOf: (_itemsLocation, options) => {
          signals.push(options?.signal)
          return new Promise(() => undefined)
        },
      },
    )
    await settle()
    ones.checkAgain()
    await settle()
    ones.stop()
    await vi.advanceTimersByTimeAsync(BETWEEN_READS_MS)
    expect(signals.map((signal) => signal?.aborted)).toEqual([true, true, true])
  })

  it("keep no answer that comes after they were let go of (S11)", async () => {
    const one = deferred<ItemsAtRevision>()
    const { client, checkAgain } = search([listed("a", 1)], {
      listItemsOf: () => one.promise,
    })
    await settle()
    checkAgain()
    await settle()

    client.removeQueries({ queryKey: searchKeysFor("dhcw").all })
    one.resolve(at(1))
    await vi.advanceTimersByTimeAsync(60_000)

    expect(client.getQueryData(searchKeysFor("dhcw").items())).toBeUndefined()
  })
})

describe("Letting go of a search (S11)", () => {
  it("takes all of it with the tenant, as the session loses that", () => {
    const { client } = search([])
    const keys = searchKeysFor("dhcw")
    client.setQueryData(keys.items(), new Map())
    client.setQueryData(keys.retryAt(), 1)
    client.setQueryData(keys.shown(), new Map())
    const heldState = createAppHeldState(client)
    heldState.holdTenant("dhcw")

    heldState.discard("tenant-removed", "dhcw")

    expect(client.getQueryData(keys.items())).toBeUndefined()
    expect(client.getQueryData(keys.retryAt())).toBeUndefined()
    expect(client.getQueryData(keys.shown())).toBeUndefined()
  })

  it("drops every other tenant's items, and nothing else of theirs, in another organisation", () => {
    const { client } = search([])
    client.setQueryData(searchKeysFor("dhcw").items(), new Map())
    client.setQueryData(searchKeysFor("cwm-aur").items(), new Map())
    client.setQueryData(searchKeysFor("cwm-aur").shown(), new Map())
    client.setQueryData(roadmapKeysFor("cwm-aur").list(), [])

    keepOnlySearchesOf(client, ["dhcw"])

    expect(client.getQueryData(searchKeysFor("dhcw").items())).toBeDefined()
    expect(
      client.getQueryData(searchKeysFor("cwm-aur").items()),
    ).toBeUndefined()
    expect(
      client.getQueryData(searchKeysFor("cwm-aur").shown()),
    ).toBeUndefined()
    expect(client.getQueryData(roadmapKeysFor("cwm-aur").list())).toBeDefined()
  })
})
