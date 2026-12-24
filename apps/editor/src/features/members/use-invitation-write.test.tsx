import { onlineManager } from "@tanstack/react-query"
import { act, waitFor } from "@testing-library/react"
import { expect, it, vi } from "vitest"

import { apiConnected } from "@/domain/auth/testing/test-api-session"
import { holdCall } from "@/features/roadmaps/testing/held-call"
import type {
  IssuedInvitation,
  InvitationOutcome,
} from "@/domain/members/invitation"
import { AppError } from "@/lib/errors"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { membersKeysFor } from "./members-queries"
import {
  createTestMembersRepository,
  MANAGER_SESSION,
} from "./testing/test-members"
import { useInvitationWrite } from "./use-invitation-write"

const create = {
  email: "ni@org.example",
  roleId: "role",
  provider: "local_mock",
} as const
const issued: IssuedInvitation = {
  status: "issued",
  invitation: { ...create, id: "new", expiresAt: 1, status: "pending" },
  token: "once-only-secret",
}

function setup(
  answer: () => Promise<InvitationOutcome> = () => Promise.resolve(issued),
) {
  let tenant = "dhcw"
  let allowed = true
  const repository = createTestMembersRepository(() => Promise.resolve([]), {
    createInvitation: answer,
    reissueInvitation: answer,
  })
  const rendered = renderHookWithProviders(
    () => useInvitationWrite(tenant, allowed),
    {
      scope: () => tenant,
      authMode: "api",
      authState: apiConnected(MANAGER_SESSION),
      membersRepositoryFor: () => repository,
    },
  )
  return {
    ...rendered,
    setAllowed: (next: boolean) => {
      allowed = next
      rendered.rerender()
    },
    move: () => {
      tenant = "cwm-aur"
      rendered.rerender()
    },
  }
}

it.each([{ create }, { reissue: "old" }])(
  "keeps the link out of both caches and releases the mutation on reset and unmount, %j",
  async (request) => {
    const { result, queryClient, unmount } = setup()
    const mutations = () => queryClient.getMutationCache().getAll()
    act(() => {
      result.current.submit(request)
    })
    await waitFor(() => {
      expect(result.current.issued).toEqual(issued)
    })
    expect(
      JSON.stringify([
        ...mutations().map((m) => m.state),
        ...queryClient.getQueryCache().getAll(),
      ]),
    ).not.toContain(issued.token)
    act(() => {
      result.current.reset()
    })
    expect(result.current.issued).toBeNull()
    await waitFor(() => {
      expect(mutations()).toHaveLength(0)
    })
    act(() => {
      result.current.submit(request)
    })
    await waitFor(() => {
      expect(result.current.issued).toEqual(issued)
    })
    unmount()
    await waitFor(() => {
      expect(mutations()).toHaveLength(0)
    })
  },
)

it.each([true, false])(
  "refreshes only the starting tenant unless discarded (%s)",
  async (discarded) => {
    const pending = holdCall(() => Promise.resolve(issued))
    const { result, move, queryClient, heldState } = setup(pending.held)
    const invalidate = vi.spyOn(queryClient, "invalidateQueries")
    act(() => {
      result.current.submit({ create })
    })
    move()
    if (discarded) heldState.discard("tenant-removed", "dhcw")
    pending.release()
    await waitFor(() => {
      expect(queryClient.isMutating()).toBe(0)
    })
    if (discarded) expect(invalidate).not.toHaveBeenCalled()
    else
      expect(invalidate.mock.calls).toEqual([
        [{ queryKey: membersKeysFor("dhcw").invitations() }],
      ])
    expect(result.current.issued).toBeNull()
  },
)

it("leaves a replacement session alone when a write answers after sign-out", async () => {
  const pending = holdCall(() => Promise.resolve(issued))
  const { result, heldState, queryClient } = setup(pending.held)
  act(() => {
    result.current.submit({ create })
  })
  await waitFor(() => {
    expect(pending.held).toHaveBeenCalledOnce()
  })
  heldState.discard("sign-out")
  const key = membersKeysFor("dhcw").invitations()
  const reading = holdCall(() => Promise.resolve([]))
  const fresh = queryClient
    .query({ queryKey: key, queryFn: reading.held })
    .catch(() => null)
  pending.release()
  await waitFor(() => {
    expect(queryClient.isMutating()).toBe(0)
  })
  expect(result.current.issued).toBeNull()
  reading.release()
  expect(await fresh).toEqual([])
})

it.each([{ create }, { reissue: "old" }])(
  "checks the session when the API finds nothing, as the person's own membership may have ended, %j",
  async (request) => {
    const { result, authClient } = setup(() =>
      Promise.reject(new AppError("not-found")),
    )
    if (authClient.mode !== "api") throw new Error("Expected API mode")

    act(() => {
      result.current.submit(request)
    })

    await waitFor(() => {
      expect(result.current.problem).toBe("gone")
    })
    expect(authClient.refreshSession).toHaveBeenCalledOnce()
  },
)

it("lets the adapter settle a submission made offline instead of queuing it until reconnect", async () => {
  const { result } = setup(() => Promise.resolve({ status: "unconfirmed" }))
  onlineManager.setOnline(false)
  try {
    act(() => {
      result.current.submit({ create })
    })
    await waitFor(() => {
      expect(result.current.problem).toBe("unconfirmed")
    })
    expect(result.current.busy).toBe(false)
  } finally {
    onlineManager.setOnline(true)
  }
})

it("discards a late link even if permission is restored before the old write settles", async () => {
  const pending = holdCall(() => Promise.resolve(issued))
  const { result, setAllowed, queryClient } = setup(pending.held)
  act(() => {
    result.current.submit({ create })
  })
  await waitFor(() => {
    expect(pending.held).toHaveBeenCalledOnce()
  })
  setAllowed(false)
  setAllowed(true)
  pending.release()
  await waitFor(() => {
    expect(queryClient.isMutating()).toBe(0)
  })
  expect(result.current.issued).toBeNull()
})
