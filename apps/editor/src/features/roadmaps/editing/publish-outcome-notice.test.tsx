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

  it("renders 2B4 save-and-publish confirmation with 8s auto-dismiss dwell and no Publish now… button (STY-217)", async () => {
    vi.useFakeTimers()
    const onDismiss = vi.fn()
    await renderInScope(
      <PublishOutcomeNotice
        ref={{ current: null }}
        notice={{
          kind: "published",
          action: "draft",
          savedAndPublished: true,
        }}
        roadmapPublished
        canPublishNow
        onPublishNow={vi.fn()}
        onDismiss={onDismiss}
      />,
    )

    const notice = screen.getByRole("status")
    expect(notice).toHaveTextContent(
      "Changes saved and published. The public site shows them after its next update.",
    )
    expect(
      screen.queryByRole("button", { name: "Publish now…" }),
    ).not.toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(8_000)
    })
    expect(onDismiss).toHaveBeenCalledOnce()
  })

  it("renders destructive alerts for save-and-publish snapshot-unreadable and publish-only 403 failures (STY-217)", async () => {
    const first = await renderInScope(
      <PublishOutcomeNotice
        ref={{ current: null }}
        notice={{ kind: "snapshot-unreadable", action: "draft" }}
        onDismiss={vi.fn()}
      />,
    )
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Couldn't save and publish your changes.*This roadmap couldn't be read for publishing.*Your private edits are kept\./,
    )
    first.unmount()

    await renderInScope(
      <PublishOutcomeNotice
        ref={{ current: null }}
        notice={{
          kind: "failed",
          action: "draft",
          error: "forbidden",
          savedAndPublished: true,
        }}
        onDismiss={vi.fn()}
      />,
    )
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Couldn't save and publish your changes.*You can't publish this roadmap\..*Your private edits are kept\./,
    )
  })

  it("renders a persistent warning alert with Publish now… when save-and-publish recovers an earlier draft save (STY-217)", async () => {
    vi.useFakeTimers()
    const onDismiss = vi.fn()
    const onPublishNow = vi.fn()
    const pinned = {
      snapshotId: "0190f1c2-0000-7000-8000-000000000091",
      expectedPublishedSnapshotId: "0190f1c2-0000-7000-8000-000000000090",
    }
    await renderInScope(
      <PublishOutcomeNotice
        ref={{ current: null }}
        notice={{
          kind: "published",
          action: "draft",
          notPublished: true,
          pinnedPublish: pinned,
        }}
        roadmapPublished
        canPublishNow
        onPublishNow={onPublishNow}
        onDismiss={onDismiss}
      />,
    )

    const alert = screen.getByRole("alert")
    expect(alert).toHaveTextContent(
      /Already saved to shared draft — not published.*An earlier save had already added your edits to the shared draft, so nothing was published\./,
    )
    expect(
      screen.getByRole("button", { name: "Publish now…" }),
    ).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(onDismiss).not.toHaveBeenCalled()
  })
})
