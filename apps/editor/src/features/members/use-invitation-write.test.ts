import { onlineManager } from "@tanstack/svelte-query"
import { waitFor } from "@testing-library/svelte"
import { flushSync } from "svelte"
import { expect, it, vi } from "vitest"

import { apiConnected } from "@/domain/auth/testing/test-api-session"
import type {
  InvitationOutcome,
  IssuedInvitation,
} from "@/domain/members/invitation"
import { holdCall } from "@/features/roadmaps/testing/held-call"
import { testState } from "@/test/test-effect-root.svelte.ts"

import { membersKeysFor } from "./members-queries.svelte.ts"
import { renderMembersHook } from "./testing/render-members"
import {
  createTestMembersRepository,
  MANAGER_SESSION,
} from "./testing/test-members"
import { useInvitationWrite } from "./use-invitation-write.svelte.ts"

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
  const tenant = testState("dhcw")
  const allowed = testState(true)
  const repository = createTestMembersRepository(() => Promise.resolve([]), {
    createInvitation: answer,
    reissueInvitation: answer,
  })
  const rendered = renderMembersHook(
    () =>
      useInvitationWrite(
        () => tenant.value,
        () => allowed.value,
      ),
    {
      scope: () => tenant.value,
      authMode: "api",
      authState: apiConnected(MANAGER_SESSION),
      membersRepositoryFor: () => repository,
    },
  )
  return {
    ...rendered,
    setAllowed: (next: boolean) => {
      allowed.value = next
      flushSync()
    },
    move: async () => {
      tenant.value = "cwm-aur"
      await rendered.syncScope()
    },
  }
}

it.each([{ create }, { reissue: "old" }])(
  "keeps the link out of both caches and releases the mutation on reset and unmount, %j",
  async (request) => {
    const { result, queryClient, unmount } = setup()
    const mutations = () => queryClient.getMutationCache().getAll()
    result.current.submit(request)
    flushSync()
    await waitFor(() => {
      expect(result.current.issued).toEqual(issued)
    })
    expect(
      JSON.stringify([
        ...mutations().map((m) => m.state),
        ...queryClient.getQueryCache().getAll(),
      ]),
    ).not.toContain(issued.token)
    result.current.reset()
    flushSync()
    expect(result.current.issued).toBeNull()
    await waitFor(() => {
      expect(mutations()).toHaveLength(0)
    })
    result.current.submit(request)
    flushSync()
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
    result.current.submit({ create })
    flushSync()
    await move()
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
  result.current.submit({ create })
  flushSync()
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

it("lets the adapter settle a submission made offline instead of queuing it until reconnect", async () => {
  const { result } = setup(() => Promise.resolve({ status: "unconfirmed" }))
  onlineManager.setOnline(false)
  try {
    result.current.submit({ create })
    flushSync()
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
  result.current.submit({ create })
  flushSync()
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
