import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { apiConnected } from "@/domain/auth/testing/test-api-session"
import { connected } from "@/test/connected-state"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { holdCall } from "../testing/held-call"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { expectWriteHold } from "../testing/write-hold"
import { useWriteHold, type ScopeWriteHoldRequest } from "./write-hold-context"

describe("WriteHoldProvider", () => {
  it("reads again before it ends when a write is held during a Refresh (DEF-015 S3)", async () => {
    const user = userEvent.setup()
    const base = createInMemoryRoadmapRepository()
    const roadmapsRead = holdCall(base.listRoadmaps.bind(base))
    const listRoadmaps = vi
      .fn(base.listRoadmaps.bind(base))
      .mockImplementationOnce(roadmapsRead.held)
    const listFamilies = vi.fn(base.listFamilies.bind(base))
    const { result } = renderHookWithProviders(() => useWriteHold(), {
      authState: connected,
      repository: { ...base, listRoadmaps, listFamilies },
    })

    const ended: string[] = []
    const holdFor = (request: ScopeWriteHoldRequest) => {
      act(() => {
        void result.current(request).then(() => ended.push(request.write))
      })
    }

    holdFor({ write: "matched", landed: false, reads: ["roadmaps"] })
    const hold = await expectWriteHold(
      "The roadmap may now match its family and category",
    )
    await user.click(within(hold).getByRole("button", { name: "Refresh" }))
    await waitFor(() => {
      expect(roadmapsRead.held).toHaveBeenCalled()
    })

    holdFor({ write: "family", landed: false, reads: ["families", "roadmaps"] })
    await act(async () => {
      roadmapsRead.release()
      await roadmapsRead.released
    })

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull()
    })
    expect(listFamilies).toHaveBeenCalled()
    expect(listRoadmaps).toHaveBeenCalledTimes(2)
    expect(ended).toEqual(["matched", "family"])
  })

  it("offers Sign in again in a new tab once an API session ends, keeping focus on it (STY-109 D12)", async () => {
    const { result, authClient } = renderHookWithProviders(
      () => useWriteHold(),
      { authMode: "api", authState: apiConnected() },
    )
    act(() => {
      void result.current({
        write: "publish",
        landed: true,
        reads: ["roadmaps"],
      })
    })
    const hold = await expectWriteHold("Your changes were published")
    const refresh = within(hold).getByRole("button", { name: "Refresh" })
    await waitFor(() => {
      expect(refresh).toHaveFocus()
    })

    act(() => {
      authClient.reportUnauthenticated()
    })

    expect(hold).toHaveTextContent("Sign in again to refresh your roadmaps.")
    const link = within(hold).getByRole("link", {
      name: "Sign in again (opens in a new tab)",
    })
    expect(
      within(hold).queryByRole("button", { name: "Reconnect" }),
    ).not.toBeInTheDocument()
    await waitFor(() => {
      expect(link).toHaveFocus()
    })
  })

  it.each([
    [true, "Your changes were saved to the shared draft"],
    [false, "Your changes may have been saved to the shared draft"],
  ] as const)(
    "renders the shared-draft hold title when landed=%s (STY-187 D7)",
    async (landed, title) => {
      const { result } = renderHookWithProviders(() => useWriteHold(), {
        authMode: "api",
        authState: apiConnected(),
      })

      act(() => {
        void result.current({
          write: "draft",
          landed,
          reads: ["roadmaps"],
        })
      })

      await expectWriteHold(title)
    },
  )
})
