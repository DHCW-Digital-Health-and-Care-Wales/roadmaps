import { act } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { renderHookWithProviders } from "@/test/render-with-providers"

import { useListReadBack } from "./use-list-read-back"

const KEY = ["entries"]
const BEFORE = [{ id: "before" }]
const SINCE = [{ id: "since" }]

describe("useListReadBack (STY-276 S5)", () => {
  function render() {
    const { result, queryClient } = renderHookWithProviders(() =>
      useListReadBack<{ id: string }>(KEY),
    )
    queryClient.setQueryData(KEY, BEFORE, { updatedAt: Date.now() - 1000 })
    return { readBack: result.current(), queryClient }
  }

  it("gives the list read again since the write began", () => {
    const { readBack, queryClient } = render()
    expect(readBack()).toBeNull()

    act(() => {
      queryClient.setQueryData(KEY, SINCE)
    })
    expect(readBack()).toEqual(SINCE)
  })

  it("gives none once reading it again has failed, though an older list is cached", async () => {
    const { readBack, queryClient } = render()
    // Read by the page after the write began, then not by the write's own read-back.
    queryClient.setQueryData(KEY, SINCE)
    await queryClient
      .query({
        queryKey: KEY,
        queryFn: () => Promise.reject(new Error("offline")),
        staleTime: 0,
        retry: false,
      })
      .catch(() => undefined)

    expect(queryClient.getQueryData(KEY)).toEqual(SINCE)
    expect(readBack()).toBeNull()
  })
})
