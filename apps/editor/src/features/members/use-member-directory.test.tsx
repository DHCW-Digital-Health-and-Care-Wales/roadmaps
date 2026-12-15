import { act, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { apiConnected } from "@/domain/auth/testing/test-api-session"
import type { AuthState } from "@/domain/auth/auth-client"
import type { Member } from "@/domain/members/member"
import type { FakeAuthClient } from "@/features/auth/testing/fake-auth-client"
import { AppError } from "@/lib/errors"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { membersKeysFor } from "./members-queries"
import {
  createTestManagement,
  createTestMember,
  createTestMembersRepository,
  LEAD_SESSION,
  MANAGER_SESSION,
} from "./testing/test-members"
import { useMemberDirectory } from "./use-member-directory"

/** The API client's session check, a spy. */
function refreshSessionOf({ authClient }: { authClient: FakeAuthClient }) {
  if (authClient.mode !== "api") throw new Error("Expected an API client")
  return authClient.refreshSession
}

const MANAGED: Member[] = [
  createTestMember("Bethan Hughes", {
    management: createTestManagement({ emails: ["bethan@example.test"] }),
  }),
]
const UNMANAGED: Member[] = [createTestMember("Bethan Hughes")]

function renderDirectory(
  authState: AuthState,
  answer: Member[] | (() => Promise<Member[]>),
) {
  const repository = createTestMembersRepository(
    typeof answer === "function" ? answer : () => Promise.resolve(answer),
  )
  const rendered = renderHookWithProviders(() => useMemberDirectory("dhcw"), {
    authMode: "api",
    authState,
    membersRepositoryFor: (tenantSlug) =>
      tenantSlug === "dhcw" ? repository : null,
  })
  return { ...rendered, repository, refreshSession: refreshSessionOf(rendered) }
}

describe("useMemberDirectory (STY-178 S1, STY-113 D15)", () => {
  it("shows management details to a member the session and the API agree may manage members", async () => {
    const { result, refreshSession } = renderDirectory(
      apiConnected(MANAGER_SESSION),
      MANAGED,
    )

    await waitFor(() => {
      expect(result.current.members.data).toEqual(MANAGED)
    })
    expect(result.current.manages).toBe(true)
    expect(refreshSession).not.toHaveBeenCalled()
  })

  it("shows none to a member who may not manage members", async () => {
    const { result, refreshSession } = renderDirectory(
      apiConnected(LEAD_SESSION),
      UNMANAGED,
    )

    await waitFor(() => {
      expect(result.current.members.data).toEqual(UNMANAGED)
    })
    expect(result.current.manages).toBe(false)
    expect(refreshSession).not.toHaveBeenCalled()
  })

  it("hides them and checks the session when the API answers without them though the session claims members:manage", async () => {
    const { result, refreshSession } = renderDirectory(
      apiConnected(MANAGER_SESSION),
      UNMANAGED,
    )

    await waitFor(() => {
      expect(refreshSession).toHaveBeenCalledTimes(1)
    })
    expect(result.current.manages).toBe(false)
  })

  it("hides them and checks the session when the API answers with them though the session claims no members:manage", async () => {
    const { result, refreshSession } = renderDirectory(
      apiConnected(LEAD_SESSION),
      MANAGED,
    )

    await waitFor(() => {
      expect(refreshSession).toHaveBeenCalledTimes(1)
    })
    expect(result.current.manages).toBe(false)
  })

  it("hides them at once once the session loses members:manage, and reads the members again", async () => {
    const { result, authClient, repository } = renderDirectory(
      apiConnected(MANAGER_SESSION),
      MANAGED,
    )
    await waitFor(() => {
      expect(result.current.manages).toBe(true)
    })

    act(() => {
      authClient.setState(apiConnected(LEAD_SESSION))
    })

    expect(result.current.manages).toBe(false)
    await waitFor(() => {
      expect(repository.reads()).toBe(2)
    })
  })

  it("hides them once the session expires, though the members read before carry them", async () => {
    const { result, authClient, refreshSession } = renderDirectory(
      apiConnected(MANAGER_SESSION),
      MANAGED,
    )
    await waitFor(() => {
      expect(result.current.manages).toBe(true)
    })

    act(() => {
      authClient.setState({ status: "expired", session: MANAGER_SESSION })
    })

    expect(result.current.members.data).toEqual(MANAGED)
    expect(result.current.manages).toBe(false)
    expect(refreshSession).not.toHaveBeenCalled()
  })

  it("hides them and checks the session when the API refuses a later read", async () => {
    let refuse = false
    const { result, refreshSession } = renderDirectory(
      apiConnected(MANAGER_SESSION),
      () =>
        refuse
          ? Promise.reject(new AppError("forbidden"))
          : Promise.resolve(MANAGED),
    )
    await waitFor(() => {
      expect(result.current.manages).toBe(true)
    })

    refuse = true
    await act(() => result.current.members.refetch())

    await waitFor(() => {
      expect(result.current.manages).toBe(false)
    })
    expect(result.current.members.data).toEqual(MANAGED)
    expect(refreshSession).toHaveBeenCalledTimes(1)
  })

  it("checks the session again on each answer that still disagrees, even one equal to the last", async () => {
    const { result, refreshSession } = renderDirectory(
      apiConnected(LEAD_SESSION),
      MANAGED,
    )
    await waitFor(() => {
      expect(refreshSession).toHaveBeenCalledTimes(1)
    })
    const firstAnswer = result.current.members.data

    await act(() => result.current.members.refetch())

    expect(result.current.members.data).toBe(firstAnswer)
    await waitFor(() => {
      expect(refreshSession).toHaveBeenCalledTimes(2)
    })
  })

  it("checks no session that has expired, whatever the members read before say", async () => {
    let tenantSlug = "cwm-aur"
    const repository = createTestMembersRepository(() =>
      Promise.resolve(UNMANAGED),
    )
    const rendered = renderHookWithProviders(
      () => useMemberDirectory(tenantSlug),
      {
        authMode: "api",
        authState: { status: "expired", session: MANAGER_SESSION },
        membersRepositoryFor: () => repository,
      },
    )
    const { result, rerender, queryClient } = rendered
    queryClient.setQueryData(membersKeysFor("dhcw").list(), UNMANAGED)

    tenantSlug = "dhcw"
    rerender()

    expect(result.current.members.data).toEqual(UNMANAGED)
    expect(result.current.manages).toBe(false)
    await act(() => Promise.resolve())
    expect(refreshSessionOf(rendered)).not.toHaveBeenCalled()
  })

  it("keeps the members cache purge to once per answer across re-renders", async () => {
    const { result, rerender, queryClient } = renderDirectory(
      apiConnected(LEAD_SESSION),
      UNMANAGED,
    )
    await waitFor(() => {
      expect(result.current.members.data).toEqual(UNMANAGED)
    })
    const invalidate = vi.spyOn(queryClient, "invalidateQueries")

    rerender()
    rerender()
    await act(() => Promise.resolve())

    expect(invalidate).not.toHaveBeenCalled()
  })
})
