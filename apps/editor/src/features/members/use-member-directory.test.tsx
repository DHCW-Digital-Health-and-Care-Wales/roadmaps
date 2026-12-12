import { act, waitFor } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import type { Permission } from "@/domain/auth/api-session"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { AuthState } from "@/domain/auth/auth-client"
import type { Member } from "@/domain/members/member"
import type { FakeAuthClient } from "@/features/auth/testing/fake-auth-client"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { membersKeysFor } from "./members-queries"
import {
  createTestManagement,
  createTestMember,
  createTestMembersRepository,
} from "./testing/test-members"
import { useMemberDirectory } from "./use-member-directory"

/** The API client's session check, a spy. */
function refreshSessionOf({ authClient }: { authClient: FakeAuthClient }) {
  if (authClient.mode !== "api") throw new Error("Expected an API client")
  return authClient.refreshSession
}

/** A session in DHCW whose role gives `permissions`. */
function sessionWith(permissions: readonly Permission[]) {
  const session = createTestApiSession()
  return createTestApiSession({
    memberships: session.memberships.map((membership) => ({
      ...membership,
      permissions,
    })),
  })
}

const MANAGER = sessionWith(["members:manage", "roadmaps:edit-any"])
const LEAD = sessionWith(["roadmaps:edit"])

const MANAGED: Member[] = [
  createTestMember("Bethan Hughes", {
    management: createTestManagement({ emails: ["bethan@example.test"] }),
  }),
]
const UNMANAGED: Member[] = [createTestMember("Bethan Hughes")]

function renderDirectory(authState: AuthState, answer: Member[]) {
  const repository = createTestMembersRepository(() => Promise.resolve(answer))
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
      apiConnected(MANAGER),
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
      apiConnected(LEAD),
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
      apiConnected(MANAGER),
      UNMANAGED,
    )

    await waitFor(() => {
      expect(refreshSession).toHaveBeenCalledTimes(1)
    })
    expect(result.current.manages).toBe(false)
  })

  it("hides them and checks the session when the API answers with them though the session claims no members:manage", async () => {
    const { result, refreshSession } = renderDirectory(
      apiConnected(LEAD),
      MANAGED,
    )

    await waitFor(() => {
      expect(refreshSession).toHaveBeenCalledTimes(1)
    })
    expect(result.current.manages).toBe(false)
  })

  it("hides them at once once the session loses members:manage, and reads the members again", async () => {
    const { result, authClient, repository } = renderDirectory(
      apiConnected(MANAGER),
      MANAGED,
    )
    await waitFor(() => {
      expect(result.current.manages).toBe(true)
    })

    act(() => {
      authClient.setState(apiConnected(LEAD))
    })

    expect(result.current.manages).toBe(false)
    await waitFor(() => {
      expect(repository.reads()).toBe(2)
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
        authState: { status: "expired", session: MANAGER },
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
})
