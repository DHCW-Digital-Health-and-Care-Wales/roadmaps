import { act, waitFor } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { apiConnected } from "@/domain/auth/testing/test-api-session"
import { AppError } from "@/lib/errors"
import { renderHookWithProviders } from "@/test/render-with-providers"

import {
  createTestMembersRepository,
  MANAGER_SESSION,
} from "./testing/test-members"
import { useManagementLists } from "./use-management-lists"

describe("useManagementLists", () => {
  it("checks the session once across re-renders when a management list is refused", async () => {
    const repository = createTestMembersRepository(() => Promise.resolve([]), {
      listRoles: () => Promise.reject(new AppError("forbidden")),
    })
    const { result, rerender, authClient } = renderHookWithProviders(
      () => useManagementLists("dhcw", true),
      {
        authMode: "api",
        authState: apiConnected(MANAGER_SESSION),
        membersRepositoryFor: (tenantSlug) =>
          tenantSlug === "dhcw" ? repository : null,
      },
    )
    if (authClient.mode !== "api") throw new Error("Expected an API client")

    await waitFor(() => {
      expect(result.current.refused).toBe(true)
      expect(authClient.refreshSession).toHaveBeenCalledTimes(1)
    })

    rerender()
    rerender()
    await act(() => Promise.resolve())

    expect(authClient.refreshSession).toHaveBeenCalledTimes(1)
  })
})
