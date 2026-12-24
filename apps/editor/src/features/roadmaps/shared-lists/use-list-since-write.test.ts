import { queryOptions } from "@tanstack/react-query"
import { act } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { renderHookWithProviders } from "@/test/render-with-providers"

import { useListSinceWrite } from "./use-list-since-write"

const BEFORE = [{ id: "before" }]
const SINCE = [{ id: "since" }]
const LIST = queryOptions({
  queryKey: ["entries"],
  queryFn: (): Promise<typeof BEFORE> => Promise.reject(new Error("offline")),
  staleTime: 0,
  retry: false,
})

describe("useListSinceWrite (STY-276 S5)", () => {
  function startWrite() {
    const { result, queryClient } = renderHookWithProviders(() =>
      useListSinceWrite(LIST),
    )
    // Read in the same moment as the write starts, which doesn't make it read since.
    queryClient.setQueryData(LIST.queryKey, BEFORE)
    return { listSince: result.current(), queryClient }
  }

  it("gives the list only once it is read again after the write started", () => {
    const { listSince, queryClient } = startWrite()
    expect(listSince()).toBeNull()

    act(() => {
      queryClient.setQueryData(LIST.queryKey, SINCE)
    })
    expect(listSince()).toEqual(SINCE)
  })

  it("gives none once reading it again has failed, though an older list is cached", async () => {
    const { listSince, queryClient } = startWrite()
    // Read by the page after the write started, then not by the write's own read-back.
    queryClient.setQueryData(LIST.queryKey, SINCE)
    await queryClient.query(LIST).catch(() => undefined)

    expect(queryClient.getQueryData(LIST.queryKey)).toEqual(SINCE)
    expect(listSince()).toBeNull()
  })
})
