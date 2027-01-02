import { act, renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { useCopyItemLink } from "./use-copy-item-link"

beforeEach(() => {
  vi.useFakeTimers()
  const writeText = vi.fn<() => Promise<void>>().mockResolvedValue()
  vi.stubGlobal("navigator", { clipboard: { writeText } })
  return () => {
    vi.unstubAllGlobals()
  }
})

const pass = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

function renderCopying() {
  const announce = vi.fn<(message: string) => void>()
  const { result, unmount } = renderHook(() => useCopyItemLink(announce))
  const copy = async (key: string) => {
    await act(async () => {
      result.current.copy(key, `https://x/${key}`, document.body)()
      await Promise.resolve()
    })
  }
  return { result, unmount, copy, announce }
}

describe("useCopyItemLink (STY-316 S3)", () => {
  it("marks the last link copied for four seconds, which each copy starts again", async () => {
    const { result, copy, announce } = renderCopying()
    await copy("booking")
    pass(2000)
    await copy("booking")
    pass(3999)
    expect(result.current.copied?.key).toBe("booking")
    expect(announce).toHaveBeenCalledTimes(2)

    await copy("reminders")
    pass(3999)
    expect(result.current.copied?.key).toBe("reminders")
    pass(1)
    expect(result.current.copied).toBeNull()
  })

  it("leaves no timer behind once the page has gone", async () => {
    const { copy, unmount } = renderCopying()
    await copy("booking")
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
