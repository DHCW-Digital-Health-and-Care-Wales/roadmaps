import { render } from "@testing-library/svelte"
import { flushSync } from "svelte"
import { describe, expect, it } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import AuthTestHost from "@/features/auth/testing/auth-test-host.svelte"
import { createFakeAuthClient } from "@/features/auth/testing/fake-auth-client"
import { setMockPage } from "@/test/kit-mocks.svelte.ts"

import {
  tenantLinks,
  useWorkspaceLinks,
  useWorkspaceTenant,
} from "./workspace-links.svelte.ts"

const [dhcw] = createTestApiSession().memberships
if (!dhcw) throw new Error("Expected DHCW membership")
const session = createTestApiSession({
  memberships: [
    dhcw,
    {
      ...dhcw,
      tenantSlug: "cwm-aur",
    },
  ],
})

describe("workspace-links (SvelteKit 3 hash mode)", () => {
  it("resolves tenantLinks to hash-mode paths", () => {
    const links = tenantLinks("dhcw")
    expect(links.home).toBe("#/dhcw")
    expect(links.families).toBe("#/dhcw/families")
    expect(links.members).toBe("#/dhcw/members")
    expect(links.roadmap("product1")).toBe("#/dhcw/roadmaps/product1")
  })

  it("uses Sheets flat links and null tenant in Sheets mode", () => {
    const client = createFakeAuthClient({ status: "ready" })
    let tenant: ReturnType<typeof useWorkspaceTenant> | undefined
    let links: ReturnType<typeof useWorkspaceLinks> | undefined
    render(AuthTestHost, {
      client,
      run: () => {
        tenant = useWorkspaceTenant()
        links = useWorkspaceLinks()
      },
    })

    if (!links) throw new Error("Expected workspace links")
    expect(tenant?.current).toBeNull()
    expect(links.current.home).toBe("#/")
    expect(links.current.families).toBe("#/families")
    const productHref: string = links.current.roadmap("producta")
    expect(productHref).toBe("#/roadmaps/producta")
  })

  it("tracks page.params.tenantSlug in API mode and falls back to the first membership outside a tenant", () => {
    const client = createFakeAuthClient(apiConnected(session), { mode: "api" })
    let tenant: ReturnType<typeof useWorkspaceTenant> | undefined
    let links: ReturnType<typeof useWorkspaceLinks> | undefined
    render(AuthTestHost, {
      client,
      run: () => {
        tenant = useWorkspaceTenant()
        links = useWorkspaceLinks()
      },
    })

    if (!links) throw new Error("Expected workspace links")
    expect(tenant?.current?.tenantSlug).toBe("dhcw")
    expect(links.current.home).toBe("#/dhcw")

    setMockPage({ params: { tenantSlug: "cwm-aur" } })
    flushSync()
    expect(tenant?.current?.tenantSlug).toBe("cwm-aur")
    expect(links.current.home).toBe("#/cwm-aur")
    const roadmapHref: string = links.current.roadmap("r-1")
    expect(roadmapHref).toBe("#/cwm-aur/roadmaps/r-1")

    // Zero tenants falls back to null / Sheets flat links.
    client.setState(apiConnected(createTestApiSession({ memberships: [] })))
    flushSync()
    expect(tenant?.current).toBeNull()
    expect(links.current.home).toBe("#/")
  })
})
