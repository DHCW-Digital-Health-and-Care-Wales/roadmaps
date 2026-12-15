import { render, screen, waitFor, within } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { flushSync, tick } from "svelte"
import { describe, expect, it, vi } from "vitest"

import { apiConnected } from "@/domain/auth/testing/test-api-session"
import { connected } from "@/test/connected-state"
import {
  createTestServices,
  type TestServicesOptions,
} from "@/test/test-services"

import { holdCall } from "../testing/held-call"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { expectWriteHold } from "../testing/write-hold"
import WriteHoldTestHost from "../testing/write-hold-test-host.svelte"
import {
  useWriteHold,
  type ScopeWriteHoldRequest,
} from "./write-hold-context.svelte.ts"

function renderHoldHook(options: TestServicesOptions = {}) {
  const services = createTestServices(options)
  let holdFn: ReturnType<typeof useWriteHold> | undefined
  const rendered = render(WriteHoldTestHost, {
    queryClient: services.queryClient,
    authClient: services.authClient,
    heldState: services.heldState,
    roadmapRepositoryFor: services.roadmapRepositoryFor,
    i18n: services.i18n,
    run: () => {
      holdFn = useWriteHold()
    },
  })
  if (!holdFn) throw new Error("useWriteHold did not run")
  return { ...rendered, ...services, hold: holdFn }
}

describe("WriteHoldProvider", () => {
  it("reads again before it ends when a write is held during a Refresh (DEF-015 S3)", async () => {
    const user = userEvent.setup()
    const base = createInMemoryRoadmapRepository()
    const roadmapsRead = holdCall(base.listRoadmaps.bind(base))
    const listRoadmaps = vi
      .fn(base.listRoadmaps.bind(base))
      .mockImplementationOnce(roadmapsRead.held)
    const listFamilies = vi.fn(base.listFamilies.bind(base))
    const { hold: requestHold } = renderHoldHook({
      authState: connected,
      repository: { ...base, listRoadmaps, listFamilies },
    })

    const ended: string[] = []
    const holdFor = (request: ScopeWriteHoldRequest) => {
      flushSync(() => {
        void requestHold(request).then(() => ended.push(request.write))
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
    roadmapsRead.release()
    await roadmapsRead.released
    await tick()

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull()
    })
    expect(listFamilies).toHaveBeenCalled()
    expect(listRoadmaps).toHaveBeenCalledTimes(2)
    expect(ended).toEqual(["matched", "family"])
  })

  it("offers Sign in again in a new tab once an API session ends, keeping focus on it (STY-109 D12)", async () => {
    const { hold: requestHold, authClient } = renderHoldHook({
      authMode: "api",
      authState: apiConnected(),
    })
    flushSync(() => {
      void requestHold({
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

    flushSync(() => {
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

  it("calls connect synchronously on Reconnect in Sheets mode and refreshes once connected (ADR-003)", async () => {
    const user = userEvent.setup()
    const base = createInMemoryRoadmapRepository()
    const listRoadmaps = vi.spyOn(base, "listRoadmaps")
    const { hold: requestHold, authClient } = renderHoldHook({
      authMode: "sheets",
      authState: { status: "expired" },
      repository: base,
    })

    flushSync(() => {
      void requestHold({
        write: "publish",
        landed: true,
        reads: ["roadmaps"],
      })
    })
    const hold = await screen.findByRole("alertdialog", {
      name: "Your changes were published",
    })
    const reconnect = within(hold).getByRole("button", { name: "Reconnect" })
    await user.click(reconnect)

    expect(authClient.connect).toHaveBeenCalledOnce()
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull()
    })
    expect(listRoadmaps).toHaveBeenCalledOnce()
  })
})
