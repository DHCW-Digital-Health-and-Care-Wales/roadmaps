import { act, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { renderInScope } from "@/test/render-with-providers"

import { PublishOutcomeNotice } from "./publish-outcome-notice"

afterEach(() => {
  vi.useRealTimers()
})

describe("PublishOutcomeNotice 2C2 dwell behaviour (STY-187 D9)", () => {
  it("disables the 8s auto-dismiss dwell while Publish now… is offered", async () => {
    vi.useFakeTimers()
    const onDismiss = vi.fn()
    await renderInScope(
      <PublishOutcomeNotice
        ref={{ current: null }}
        notice={{
          kind: "published",
          action: "draft",
          pinnedPublish: {
            snapshotId: "snap-2",
            expectedPublishedSnapshotId: "snap-1",
          },
        }}
        roadmapPublished
        publishedAt="2026-12-10T09:00:00Z"
        canPublishNow
        onPublishNow={vi.fn()}
        onDismiss={onDismiss}
      />,
    )

    expect(
      screen.getByRole("button", { name: "Publish now…" }),
    ).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(15_000)
    })
    expect(onDismiss).not.toHaveBeenCalled()
  })

  it("keeps the 8s auto-dismiss dwell on non-actionable draft confirmations", async () => {
    vi.useFakeTimers()
    const onDismiss = vi.fn()
    await renderInScope(
      <PublishOutcomeNotice
        ref={{ current: null }}
        notice={{
          kind: "published",
          action: "draft",
        }}
        roadmapPublished
        alreadyMatchesPublished
        canPublishNow={false}
        onDismiss={onDismiss}
      />,
    )

    expect(
      screen.queryByRole("button", { name: "Publish now…" }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByText(
        "The shared draft matches the version on the public site.",
      ),
    ).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(8_000)
    })
    expect(onDismiss).toHaveBeenCalledOnce()
  })
})
