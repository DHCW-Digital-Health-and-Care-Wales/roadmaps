import { flushSync } from "svelte"
import { afterEach, describe, expect, it, vi } from "vitest"

import { testEffectRoot, testState } from "@/test/test-effect-root.svelte.ts"

import {
  CONFIRMATION_DWELL_MS,
  useNoticeDwell,
  type NoticeDwellHandlers,
} from "./use-notice-dwell.svelte.ts"

describe("useNoticeDwell", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it("elapses after CONFIRMATION_DWELL_MS, pausing on hover or focus inside and restarting once both leave", () => {
    vi.useFakeTimers()
    const active = testState(false)
    const onElapse = vi.fn()
    let handlers: NoticeDwellHandlers | undefined
    const stop = testEffectRoot(() => {
      handlers = useNoticeDwell(() => active.value, onElapse)
    })

    vi.advanceTimersByTime(CONFIRMATION_DWELL_MS)
    expect(onElapse).not.toHaveBeenCalled()

    active.value = true
    flushSync()
    vi.advanceTimersByTime(CONFIRMATION_DWELL_MS - 1_000)
    expect(onElapse).not.toHaveBeenCalled()

    // Hovering pauses and resets the timer.
    handlers?.onpointerenter()
    flushSync()
    vi.advanceTimersByTime(CONFIRMATION_DWELL_MS * 2)
    expect(onElapse).not.toHaveBeenCalled()

    handlers?.onpointerleave()
    flushSync()
    vi.advanceTimersByTime(CONFIRMATION_DWELL_MS - 1)
    expect(onElapse).not.toHaveBeenCalled()

    // Moving focus between elements inside the container keeps it paused.
    const container = document.createElement("div")
    const inner = document.createElement("button")
    container.appendChild(inner)
    handlers?.onfocusin()
    flushSync()
    handlers?.onfocusout({
      currentTarget: container,
      relatedTarget: inner,
    } as unknown as FocusEvent & { currentTarget: HTMLElement })
    flushSync()
    vi.advanceTimersByTime(CONFIRMATION_DWELL_MS * 2)
    expect(onElapse).not.toHaveBeenCalled()

    // Leaving focus restarts the full dwell.
    handlers?.onfocusout({
      currentTarget: container,
      relatedTarget: null,
    } as unknown as FocusEvent & { currentTarget: HTMLElement })
    flushSync()
    vi.advanceTimersByTime(CONFIRMATION_DWELL_MS - 1)
    expect(onElapse).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onElapse).toHaveBeenCalledOnce()

    stop()
  })
})
