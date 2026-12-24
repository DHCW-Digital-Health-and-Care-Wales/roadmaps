import { QueryClient, QueryObserver } from "@tanstack/react-query"
import { afterEach, describe, expect, it, vi } from "vitest"

import { TEST_CATEGORIES } from "@/domain/roadmap/testing/test-lists"

import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { readBackAfterWrite, readNow } from "./read-back"

const roadmapKeys = roadmapKeysFor(null)

describe("readBackAfterWrite", () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  afterEach(() => {
    vi.restoreAllMocks()
    queryClient.clear()
  })

  const observe = (queryFn: () => Promise<string[]>) =>
    new QueryObserver(queryClient, {
      queryKey: roadmapKeys.list(),
      queryFn,
    }).subscribe(() => undefined)
  const shown = async (queryFn: () => Promise<string[]>) => {
    const unsubscribe = observe(queryFn)
    await queryClient.refetchQueries({ queryKey: roadmapKeys.list() })
    return unsubscribe
  }

  it("waits for a read a page starts as it opens, between pages when the write answers", async () => {
    ;(await shown(() => Promise.resolve(["read 1"])))()
    // The opening page's read answers only once the read-back, after the page has
    // opened, asks for the read again: the read is under way until it waits for it.
    let opened = false
    let answerPageRead: (rows: string[]) => void = () => undefined
    const pageRead = new Promise<string[]>((resolve) => {
      answerPageRead = resolve
    })
    const refetch = queryClient.refetchQueries.bind(queryClient)
    vi.spyOn(queryClient, "refetchQueries").mockImplementation((...args) => {
      if (opened) answerPageRead(["read 2"])
      return refetch(...args)
    })

    const readBack = readBackAfterWrite(queryClient, roadmapKeys, ["roadmaps"])
    const unsubscribe = observe(() => pageRead)
    opened = true

    await expect(readBack).resolves.toBe(true)
    expect(queryClient.getQueryData(roadmapKeys.list())).toEqual(["read 2"])
    unsubscribe()
  })

  it("tells a read that failed", async () => {
    let fail = false
    const unsubscribe = await shown(() =>
      fail ? Promise.reject(new Error("down")) : Promise.resolve([]),
    )
    fail = true

    await expect(
      readBackAfterWrite(queryClient, roadmapKeys, ["roadmaps"]),
    ).resolves.toBe(false)
    unsubscribe()
  })
})

describe("the categories a write changed (STY-245)", () => {
  const dhcw = roadmapKeysFor("dhcw")

  it("are read again after it under their tenant's key, and no other's", async () => {
    const queryClient = new QueryClient()
    const cwmAur = roadmapKeysFor("cwm-aur")
    queryClient.setQueryData(dhcw.categories(), [])
    queryClient.setQueryData(cwmAur.categories(), [])

    await readBackAfterWrite(queryClient, dhcw, ["categories"])

    const invalidated = (keys: typeof dhcw) =>
      queryClient.getQueryState(keys.categories())?.isInvalidated
    expect(invalidated(dhcw)).toBe(true)
    expect(invalidated(cwmAur)).toBe(false)
  })

  it("are read by a hold's Refresh through their tenant's repository", async () => {
    const queryClient = new QueryClient()
    const repository = createInMemoryRoadmapRepository(
      [],
      {},
      { categories: TEST_CATEGORIES },
    )

    await expect(
      readNow(
        queryClient,
        (tenantSlug) => (tenantSlug === "dhcw" ? repository : null),
        [{ tenantSlug: "dhcw", read: "categories" }],
      ),
    ).resolves.toBe(true)
    expect(queryClient.getQueryData(dhcw.categories())).toEqual(TEST_CATEGORIES)
  })
})
