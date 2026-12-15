import { render, screen } from "@testing-library/svelte"
import { describe, expect, it, vi } from "vitest"

import type { TenantMembership } from "@/domain/auth/api-session"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createAppHeldState } from "@/features/roadmaps/editing/held-state"
import ContractsTestHost from "@/features/roadmaps/testing/contracts-test-host.svelte"
import { createInMemoryRoadmapRepository } from "@/features/roadmaps/testing/in-memory-roadmap-repository"
import { createQueryClient } from "@/lib/query-client"

import { currentAuthSession } from "../auth-scoped-queries"
import { createFakeAuthClient } from "../testing/fake-auth-client"
import MembershipRoadmaps from "./membership-roadmaps.svelte"

const [dhcw] = createTestApiSession().memberships
if (!dhcw) throw new Error("No DHCW membership")
const other: TenantMembership = {
  ...dhcw,
  tenantId: "a1b2c3d4-0000-4000-8000-000000000099",
  tenantSlug: "other",
  name: { en: "Another Health Board", cy: "" },
}

describe("a membership's assigned roadmaps (STY-170 D22)", () => {
  it("reads and links its own tenant's roadmaps, not the workspace's", async () => {
    const workspace = createInMemoryRoadmapRepository([
      createTestRoadmap("workspace-roadmap", "Workspace roadmap"),
    ])
    const own = createInMemoryRoadmapRepository([
      createTestRoadmap("cardiology", "Cardiology waiting list"),
    ])
    const workspaceRead = vi.spyOn(workspace, "listRoadmaps")
    const authClient = createFakeAuthClient(
      apiConnected(createTestApiSession({ memberships: [dhcw, other] })),
      { mode: "api" },
    )
    const queryClient = createQueryClient({
      onUnauthenticated: () => {
        authClient.reportUnauthenticated()
      },
      currentSession: () => currentAuthSession(authClient),
    })
    const heldState = createAppHeldState(queryClient)

    render(ContractsTestHost, {
      queryClient,
      authClient,
      heldState,
      scope: "dhcw",
      roadmapRepositoryFor: (tenantSlug) =>
        tenantSlug === "other" ? own : workspace,
      component: MembershipRoadmaps,
      componentProps: { membership: other },
    })

    expect(
      await screen.findByRole("link", { name: "Cardiology waiting list" }),
    ).toHaveAttribute("href", "#/other/roadmaps/cardiology")
    expect(screen.queryByText("Workspace roadmap")).toBeNull()
    expect(workspaceRead).not.toHaveBeenCalled()
    const keys = queryClient
      .getQueryCache()
      .getAll()
      .map(({ queryKey }) => queryKey)
    expect(keys).toEqual([expect.arrayContaining(["other", "roadmaps"])])
    expect(keys.flat()).not.toContain("dhcw")
  })
})
