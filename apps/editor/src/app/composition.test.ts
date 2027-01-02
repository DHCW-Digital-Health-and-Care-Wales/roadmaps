import { HttpResponse } from "msw"
import { http } from "msw/http"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { AppServices } from "@/app/providers"
import { apiSessionOf } from "@/domain/auth/auth-client"
import { MOCK_PROVIDER } from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { authScopedQueryKey } from "@/features/auth/auth-scoped-queries"
import { editRoadmap } from "@/features/roadmaps/editing/pending-changes"
import { searchKeysFor } from "@/features/search/organisation-items"
import {
  readRecentSearches,
  rememberSearch,
} from "@/features/search/recent-searches"
import { errorEnvelope } from "@/infrastructure/roadmaps-api/testing/error-envelope"
import { createTestMeResponse } from "@/infrastructure/roadmaps-api/testing/me-response"
import { createTestRoadmapResponse } from "@/infrastructure/roadmaps-api/testing/roadmap-response"
import { createTestSnapshotDetailResponse } from "@/infrastructure/roadmaps-api/testing/roadmap-snapshot-response"
import { server } from "@/test/msw-server"

import { composeApp } from "./composition"
import { parseConfig } from "./config"

const me = createTestMeResponse()

let services: AppServices | undefined

afterEach(() => {
  vi.useRealTimers()
  // Stops the client's timers and listeners, which the port does not name.
  const client: object | undefined = services?.authClient
  if (client && "dispose" in client && typeof client.dispose === "function") {
    ;(client.dispose as () => void)()
  }
  services = undefined
})

describe("composeApp, Google Sheets mode (S1, S2)", () => {
  it("wires the Google client, whose token never leaves the composition root", () => {
    services = composeApp(
      parseConfig({
        VITE_GOOGLE_CLIENT_ID: "123-abc.apps.googleusercontent.com",
        VITE_GOOGLE_SPREADSHEET_ID: "sheet-1",
      }),
    )

    expect(services.authClient.mode).toBe("sheets")
    expect(services.authClient).not.toHaveProperty("getAccessToken")
  })

  it("reads every scope from the one spreadsheet's repository (STY-117 S1)", () => {
    services = composeApp(
      parseConfig({
        VITE_GOOGLE_CLIENT_ID: "123-abc.apps.googleusercontent.com",
        VITE_GOOGLE_SPREADSHEET_ID: "sheet-1",
      }),
    )
    const { roadmapRepositoryFor } = services

    expect(roadmapRepositoryFor(null)).not.toBeNull()
    expect(roadmapRepositoryFor("dhcw")).toBe(roadmapRepositoryFor(null))
  })

  it("reads no members, assignments nor scratches: Sheets mode has none (STY-113 D10, STY-168 D5, STY-225 S2)", () => {
    services = composeApp(
      parseConfig({
        VITE_GOOGLE_CLIENT_ID: "123-abc.apps.googleusercontent.com",
        VITE_GOOGLE_SPREADSHEET_ID: "sheet-1",
      }),
    )

    expect(services.membersRepositoryFor("dhcw")).toBeNull()
    expect(services.membersRepositoryFor(null)).toBeNull()
    expect(services.assignmentsRepositoryFor("dhcw")).toBeNull()
    expect(services.assignmentsRepositoryFor(null)).toBeNull()
    expect(services.scratchRepositoryFor("dhcw")).toBeNull()
    expect(services.scratchRepositoryFor(null)).toBeNull()
    expect(services.snapshotsRepositoryFor("dhcw")).toBeNull()
    expect(services.snapshotsRepositoryFor(null)).toBeNull()
    expect(services.listsAdminRepositoryFor("dhcw")).toBeNull()
    expect(services.listsAdminRepositoryFor(null)).toBeNull()
    expect(services.organisationItemsRepositoryFor("dhcw")).toBeNull()
    expect(services.organisationItemsRepositoryFor(null)).toBeNull()
    expect(services.heldState.scratchSync.controllerFor("dhcw", "a")).toBeNull()
  })
})

describe("composeApp, API mode (S1, D8, D13)", () => {
  async function composeSignedIn() {
    server.use(
      http.get("/api/v1/me", () => HttpResponse.json(createTestMeResponse())),
      http.get("/api/v1/auth/providers", () =>
        HttpResponse.json({ providers: [MOCK_PROVIDER] }),
      ),
    )
    services = composeApp(parseConfig({ VITE_DATA_SOURCE: "api" }))
    const { authClient } = services
    await vi.waitFor(() => {
      expect(authClient.getSnapshot().status).toBe("connected")
    })
    return services
  }

  it("wires the API's client on the editor's origin, reading its sign-in providers there (STY-123)", async () => {
    const { authClient } = await composeSignedIn()

    expect(authClient.mode).toBe("api")
    expect(apiSessionOf(authClient.getSnapshot())?.personId).toBe(me.personId)
    await vi.waitFor(() => {
      expect(authClient.mode === "api" && authClient.getProviders()).toEqual({
        status: "loaded",
        providers: [MOCK_PROVIDER],
      })
    })
  })

  it("reads each tenant's roadmaps from that tenant's one repository, and none outside a tenant (STY-117 S1)", async () => {
    server.use(
      http.get("/api/v1/tenants/:tenantSlug/roadmaps", ({ params }) =>
        HttpResponse.json({
          roadmaps: [
            createTestRoadmapResponse({
              slug: `${String(params.tenantSlug)}-roadmap`,
            }),
          ],
        }),
      ),
    )
    const { roadmapRepositoryFor } = await composeSignedIn()
    const dhcw = roadmapRepositoryFor("dhcw")
    const cwmAur = roadmapRepositoryFor("cwm-aur")

    expect(roadmapRepositoryFor(null)).toBeNull()
    expect(roadmapRepositoryFor("dhcw")).toBe(dhcw)
    expect(cwmAur).not.toBe(dhcw)
    expect((await dhcw?.listRoadmaps())?.map(({ id }) => id)).toEqual([
      "dhcw-roadmap",
    ])
    expect((await cwmAur?.listRoadmaps())?.map(({ id }) => id)).toEqual([
      "cwm-aur-roadmap",
    ])
  })

  it("reads each tenant's members from that tenant's one repository, and none outside a tenant (STY-113 D10)", async () => {
    server.use(
      http.get("/api/v1/tenants/:tenantSlug/members", ({ params }) =>
        HttpResponse.json({
          members: [
            {
              personId: me.personId,
              displayName: String(params.tenantSlug),
              role: me.memberships[0]?.role,
              management: null,
            },
          ],
        }),
      ),
    )
    const { membersRepositoryFor } = await composeSignedIn()
    const dhcw = membersRepositoryFor("dhcw")
    const cwmAur = membersRepositoryFor("cwm-aur")

    expect(membersRepositoryFor(null)).toBeNull()
    expect(membersRepositoryFor("dhcw")).toBe(dhcw)
    expect(cwmAur).not.toBe(dhcw)
    expect(
      (await dhcw?.listMembers())?.map(({ displayName }) => displayName),
    ).toEqual(["dhcw"])
    expect(
      (await cwmAur?.listMembers())?.map(({ displayName }) => displayName),
    ).toEqual(["cwm-aur"])
  })

  it("reads each tenant's assignments from that tenant's one repository, and none outside a tenant (STY-168 D5)", async () => {
    server.use(
      http.get(
        "/api/v1/tenants/:tenantSlug/roadmap-assignments",
        ({ params }) =>
          HttpResponse.json({
            assignments: [
              {
                roadmapId: "c0ffee00-0000-4000-8000-000000000021",
                personId: me.personId,
                displayName: String(params.tenantSlug),
              },
            ],
            assignableMembers: null,
          }),
      ),
    )
    const { assignmentsRepositoryFor } = await composeSignedIn()
    const dhcw = assignmentsRepositoryFor("dhcw")
    const cwmAur = assignmentsRepositoryFor("cwm-aur")

    expect(assignmentsRepositoryFor(null)).toBeNull()
    expect(assignmentsRepositoryFor("dhcw")).toBe(dhcw)
    expect(cwmAur).not.toBe(dhcw)
    expect(
      (await dhcw?.listAssignments())?.assignments.map(
        ({ displayName }) => displayName,
      ),
    ).toEqual(["dhcw"])
    expect(
      (await cwmAur?.listAssignments())?.assignments.map(
        ({ displayName }) => displayName,
      ),
    ).toEqual(["cwm-aur"])
  })

  it("reads each tenant's items for a search from that tenant's one repository, and none outside a tenant (STY-320)", async () => {
    server.use(
      http.get("/api/v1/tenants/:tenantSlug/items", ({ params }) =>
        HttpResponse.json({
          roadmaps: [
            {
              id: "c0ffee00-0000-4000-8000-000000000021",
              revision: params.tenantSlug === "dhcw" ? 1 : 2,
              items: [],
            },
          ],
        }),
      ),
    )
    const { organisationItemsRepositoryFor } = await composeSignedIn()
    const dhcw = organisationItemsRepositoryFor("dhcw")
    const cwmAur = organisationItemsRepositoryFor("cwm-aur")
    const revisionsOf = async (repository: typeof dhcw) =>
      [...((await repository?.listAllItems())?.values() ?? [])].map(
        ({ revision }) => revision,
      )

    expect(organisationItemsRepositoryFor(null)).toBeNull()
    expect(organisationItemsRepositoryFor("dhcw")).toBe(dhcw)
    await expect(revisionsOf(dhcw)).resolves.toEqual([1])
    await expect(revisionsOf(cwmAur)).resolves.toEqual([2])
  })

  it("reads each tenant's snapshots from that tenant's one repository, and none outside a tenant (STY-229 D1)", async () => {
    const roadmapUuid = "c0ffee00-0000-4000-8000-000000000051"
    const snapshotUuid = "019b0000-0000-7000-8000-000000001051"
    server.use(
      http.get(
        `/api/v1/tenants/:tenantSlug/roadmaps/${roadmapUuid}/snapshots/${snapshotUuid}`,
        ({ params }) =>
          HttpResponse.json(
            createTestSnapshotDetailResponse({
              id: snapshotUuid,
              note: `from ${String(params.tenantSlug)}`,
            }),
          ),
      ),
    )
    const { snapshotsRepositoryFor } = await composeSignedIn()
    const dhcw = snapshotsRepositoryFor("dhcw")
    const cwmAur = snapshotsRepositoryFor("cwm-aur")

    expect(snapshotsRepositoryFor(null)).toBeNull()
    expect(snapshotsRepositoryFor("dhcw")).toBe(dhcw)
    expect(cwmAur).not.toBe(dhcw)
    expect(
      await dhcw?.getSnapshot({ itemsLocation: roadmapUuid }, snapshotUuid),
    ).toMatchObject({ status: "loaded", snapshot: { note: "from dhcw" } })
    expect(
      await cwmAur?.getSnapshot({ itemsLocation: roadmapUuid }, snapshotUuid),
    ).toMatchObject({ status: "loaded", snapshot: { note: "from cwm-aur" } })
  })

  it("reads what uses each tenant's lists through that tenant's one lists admin repository, and none outside a tenant (STY-274, STY-245)", async () => {
    const entryId = "c0ffee00-0000-4000-8000-000000000061"
    const uuids: Record<string, string> = {
      dhcw: "c0ffee00-0000-4000-8000-000000000071",
      "cwm-aur": "c0ffee00-0000-4000-8000-000000000072",
    }
    server.use(
      http.get(
        `/api/v1/tenants/:tenantSlug/:list/${entryId}/usage`,
        ({ params }) =>
          HttpResponse.json({
            draftRoadmapIds: [uuids[String(params.tenantSlug)]],
            publishedRoadmapIds: [],
          }),
      ),
    )
    const { listsAdminRepositoryFor } = await composeSignedIn()

    expect(listsAdminRepositoryFor(null)).toBeNull()
    expect(listsAdminRepositoryFor("dhcw")).toBe(
      listsAdminRepositoryFor("dhcw"),
    )
    for (const [tenantSlug, uuid] of Object.entries(uuids)) {
      const repository = listsAdminRepositoryFor(tenantSlug)
      const usage = { draftRoadmapIds: [uuid], publishedRoadmapIds: [] }
      expect(await repository?.getFamilyUsage(entryId)).toEqual(usage)
      expect(await repository?.getCategoryUsage(entryId)).toEqual(usage)
    }
  })

  it("wires one scratch repository per tenant sharing that tenant's items revisions, isolated across tenants and cleared on sign-out (STY-225 S2, ADR-018)", async () => {
    const dhcwRoadmap = createTestRoadmapResponse({
      id: "c0ffee00-0000-4000-8000-000000000031",
      slug: "dhcw-roadmap",
    })
    server.use(
      http.get("/api/v1/tenants/dhcw/roadmaps", () =>
        HttpResponse.json({ roadmaps: [dhcwRoadmap] }),
      ),
      http.get(`/api/v1/tenants/dhcw/roadmaps/${dhcwRoadmap.id}/items`, () =>
        HttpResponse.json({ items: [], revision: 9 }),
      ),
      http.get(`/api/v1/tenants/dhcw/roadmaps/${dhcwRoadmap.id}/scratch`, () =>
        HttpResponse.json({ scratch: null }),
      ),
      http.post("/api/v1/auth/sign-out", () =>
        HttpResponse.json({ status: "ok" }),
      ),
    )
    const composed = await composeSignedIn()
    const { roadmapRepositoryFor, scratchRepositoryFor, authClient } = composed
    const dhcwScratch = scratchRepositoryFor("dhcw")
    const cwmAurScratch = scratchRepositoryFor("cwm-aur")

    expect(scratchRepositoryFor(null)).toBeNull()
    expect(scratchRepositoryFor("dhcw")).toBe(dhcwScratch)
    expect(cwmAurScratch).not.toBe(dhcwScratch)
    expect(
      dhcwScratch?.itemsRevision({ itemsLocation: dhcwRoadmap.id }),
    ).toBeUndefined()

    await roadmapRepositoryFor("dhcw")?.listRoadmapItems("dhcw-roadmap")
    expect(dhcwScratch?.itemsRevision({ itemsLocation: dhcwRoadmap.id })).toBe(
      9,
    )
    // Strict tenant isolation: another tenant's repository never sees dhcw's revision.
    expect(
      cwmAurScratch?.itemsRevision({ itemsLocation: dhcwRoadmap.id }),
    ).toBeUndefined()
    await expect(
      dhcwScratch?.readScratch({ itemsLocation: dhcwRoadmap.id }, []),
    ).resolves.toEqual({ status: "absent" })

    // Sign-out clears cached revisions so nothing reaches the next person.
    authClient.disconnect()
    await vi.waitFor(() => {
      expect(authClient.getSnapshot()).toEqual({ status: "ready" })
    })
    expect(
      dhcwScratch?.itemsRevision({ itemsLocation: dhcwRoadmap.id }),
    ).toBeUndefined()
    expect(
      composed.heldState.scratchSync.controllerFor("dhcw", "dhcw-roadmap"),
    ).not.toBeNull()
    expect(
      composed.heldState.scratchSync.controllerFor(null, "dhcw-roadmap"),
    ).toBeNull()
  })

  it("clears cached items revisions on auth.person_mismatch (STY-225 S2, ADR-018)", async () => {
    const dhcwRoadmap = createTestRoadmapResponse({
      id: "c0ffee00-0000-4000-8000-000000000032",
      slug: "dhcw-roadmap-mismatch",
    })
    server.use(
      http.get("/api/v1/tenants/dhcw/roadmaps", () =>
        HttpResponse.json({ roadmaps: [dhcwRoadmap] }),
      ),
      http.get(`/api/v1/tenants/dhcw/roadmaps/${dhcwRoadmap.id}/items`, () =>
        HttpResponse.json({ items: [], revision: 12 }),
      ),
      http.post("/api/v1/auth/extend", () =>
        errorEnvelope(409, "auth.person_mismatch"),
      ),
    )
    const composed = await composeSignedIn()
    await composed
      .roadmapRepositoryFor("dhcw")
      ?.listRoadmapItems("dhcw-roadmap-mismatch")
    expect(
      composed
        .scratchRepositoryFor("dhcw")
        ?.itemsRevision({ itemsLocation: dhcwRoadmap.id }),
    ).toBe(12)

    composed.authClient.connect()
    await vi.waitFor(() => {
      expect(composed.authClient.getSnapshot()).toEqual({
        status: "ready",
        lastError: "person-mismatch",
      })
    })
    expect(
      composed
        .scratchRepositoryFor("dhcw")
        ?.itemsRevision({ itemsLocation: dhcwRoadmap.id }),
    ).toBeUndefined()
  })

  /** Something the tab holds for its session: a pending change and a write hold. */
  function holdWork({ heldState }: AppServices) {
    heldState.pendingChanges.storeFor("dhcw").update("producta", () =>
      editRoadmap(NO_CHANGES, createTestRoadmap("producta", "Product A"), {
        title: "Product A2",
      }),
    )
    void heldState.writeHold.hold({
      write: "publish",
      landed: true,
      tenantSlug: "dhcw",
      reads: ["roadmaps"],
    })
  }

  function expectLetGo({ heldState }: AppServices) {
    expect(heldState.pendingChanges.changedRoadmapCount()).toBe(0)
    expect(heldState.writeHold.getSnapshot()).toBeNull()
  }

  it("asserts the confirmed person, and when a call finds another signs the tab out, letting go of its data and work, unsent (STY-109 D10, TM-24)", async () => {
    const composed = await composeSignedIn()
    composed.queryClient.setQueryData(
      [...authScopedQueryKey, "roadmaps"],
      "cached",
    )
    holdWork(composed)
    let asserted: string | null = null
    server.use(
      http.post("/api/v1/auth/extend", ({ request }) => {
        asserted = request.headers.get("X-Roadmaps-Person-Id")
        return HttpResponse.json(
          { detail: "d", code: "auth.person_mismatch", params: {} },
          { status: 409 },
        )
      }),
    )

    composed.authClient.connect()

    await vi.waitFor(() => {
      expect(composed.authClient.getSnapshot()).toEqual({
        status: "ready",
        lastError: "person-mismatch",
      })
    })
    expect(asserted).toBe(me.personId)
    expect(
      composed.queryClient.getQueryData([...authScopedQueryKey, "roadmaps"]),
    ).toBeUndefined()
    expectLetGo(composed)
    expect(composed.heldState.getSnapshot().notice).toEqual({
      reason: "person-mismatch",
      changesDiscarded: true,
    })
  })

  it("lets go of the tab's work, unsent, when the tab comes back to another person (STY-109 D9, D10, TM-24)", async () => {
    const composed = await composeSignedIn()
    holdWork(composed)
    server.use(
      http.get("/api/v1/me", () =>
        HttpResponse.json(
          createTestMeResponse(Date.now(), {
            personId: "0d9b2c11-5f3e-4a7d-8b21-7e6f5a4c3b20",
          }),
        ),
      ),
    )
    vi.useFakeTimers({ now: Date.now() + 60_000, toFake: ["Date"] })

    window.dispatchEvent(new FocusEvent("focus"))

    await vi.waitFor(() => {
      expect(composed.authClient.getSnapshot()).toEqual({
        status: "ready",
        lastError: "person-mismatch",
      })
    })
    vi.useRealTimers()
    expectLetGo(composed)
    expect(composed.heldState.getSnapshot().notice).toEqual({
      reason: "person-mismatch",
      changesDiscarded: true,
    })
  })

  it("lets go of a search of an organisation the person has lost, whatever page is open (STY-320 S11)", async () => {
    const { authClient, queryClient } = await composeSignedIn()
    const keys = searchKeysFor("dhcw")
    queryClient.setQueryData(keys.items(), new Map())
    server.use(
      http.get("/api/v1/me", () =>
        HttpResponse.json(
          createTestMeResponse(Date.now(), { memberships: [] }),
        ),
      ),
    )
    vi.useFakeTimers({ now: Date.now() + 60_000, toFake: ["Date"] })

    window.dispatchEvent(new FocusEvent("focus"))

    await vi.waitFor(() => {
      expect(apiSessionOf(authClient.getSnapshot())?.memberships).toEqual([])
    })
    expect(queryClient.getQueryData(keys.items())).toBeUndefined()
  })

  it("lets go of the session's data and the tab's work once a sign-out is confirmed, saying nothing more (STY-109 D10, STY-323 S5)", async () => {
    const composed = await composeSignedIn()
    composed.queryClient.setQueryData(
      [...authScopedQueryKey, "roadmaps"],
      "cached",
    )
    holdWork(composed)
    const searcher = { personId: me.personId, tenantSlug: "dhcw" }
    rememberSearch(searcher, "private")
    expect(readRecentSearches(searcher)).toEqual(["private"])
    server.use(
      http.post("/api/v1/auth/sign-out", () =>
        HttpResponse.json({ status: "ok" }),
      ),
    )

    composed.authClient.disconnect()

    await vi.waitFor(() => {
      expect(composed.authClient.getSnapshot()).toEqual({ status: "ready" })
    })
    expect(
      composed.queryClient.getQueryData([...authScopedQueryKey, "roadmaps"]),
    ).toBeUndefined()
    expectLetGo(composed)
    expect(readRecentSearches(searcher)).toEqual([])
    expect(composed.heldState.getSnapshot().notice).toBeNull()
  })

  it("keeps a search through its own sign-in, and lets it go as another starts, an invitation's included (STY-321 S4)", async () => {
    server.use(
      http.get("/api/v1/me", () => errorEnvelope(401, "auth.unauthenticated")),
      http.get("/api/v1/auth/providers", () =>
        HttpResponse.json({ providers: [MOCK_PROVIDER] }),
      ),
      // None leaves the page.
      http.post("/api/v1/auth/sign-in", () => HttpResponse.error()),
    )
    services = composeApp(parseConfig({ VITE_DATA_SOURCE: "api" }))
    const { authClient, keptSearch } = services
    if (authClient.mode !== "api") throw new Error("not API mode")
    await vi.waitFor(() => {
      expect(authClient.getSnapshot().status).toBe("ready")
    })
    const keep = () => {
      keptSearch.keep({
        pathname: "/dhcw/search",
        search: { q: "letters" },
        state: {},
      })
    }
    const isKept = () => keptSearch.find("/dhcw/search", me.personId) !== null

    keep()
    await authClient.signIn("local_mock", "/dhcw/search")
    expect(isKept()).toBe(true)
    await authClient.signIn("local_mock")
    expect(isKept()).toBe(false)

    keep()
    await expect(
      authClient.redeemInvitation({
        provider: "local_mock",
        token: "kT3v0q-invitation-token-for-tests_0123456789",
        returnPath: "/dhcw/",
      }),
    ).rejects.toThrow()
    expect(isKept()).toBe(false)
  })

  it("resumes paused scratch PUT on same-person expired -> connected (STY-186 D10)", async () => {
    const roadmapResponse = createTestRoadmapResponse({
      id: "c0ffee00-0000-4000-8000-000000000041",
      slug: "producta",
    })
    const roadmap = createTestRoadmap("producta", "NHS Wales App", {
      itemsLocation: roadmapResponse.id,
      canEdit: true,
    })
    const scratchPath = `/api/v1/tenants/dhcw/roadmaps/${roadmapResponse.id}/scratch`
    let putCalls = 0
    let deleteCalls = 0
    server.use(
      http.get("/api/v1/tenants/dhcw/roadmaps", () =>
        HttpResponse.json({ roadmaps: [roadmapResponse] }),
      ),
      http.get(
        `/api/v1/tenants/dhcw/roadmaps/${roadmapResponse.id}/items`,
        () => HttpResponse.json({ items: [], revision: 4 }),
      ),
      http.get(scratchPath, () => HttpResponse.json({ scratch: null })),
      http.put(scratchPath, () => {
        putCalls += 1
        if (putCalls === 1) return errorEnvelope(401, "auth.unauthenticated")
        return HttpResponse.json({
          version: "0190f1c2-0000-7000-8000-0000000000b1",
          updatedAt: "2026-12-18T10:00:00Z",
        })
      }),
      http.delete(scratchPath, () => {
        deleteCalls += 1
        return HttpResponse.json({ status: "ok" })
      }),
    )

    const composed = await composeSignedIn()
    await composed.roadmapRepositoryFor("dhcw")?.listRoadmapItems("producta")
    const controller = composed.heldState.scratchSync.controllerFor(
      "dhcw",
      "producta",
    )
    expect(controller).not.toBeNull()
    await controller?.hydrate(roadmap, [])

    composed.heldState.pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Resumed edit" }),
      )

    await vi.waitFor(() => {
      expect(putCalls).toBe(1)
      expect(composed.authClient.getSnapshot().status).toBe("expired")
      expect(controller?.getSnapshot().phase).toBe("unauthenticated")
    })

    // Same person reconnects via focus check: paused PUT resumes automatically.
    vi.useFakeTimers({ now: Date.now() + 60_000, toFake: ["Date"] })
    window.dispatchEvent(new FocusEvent("focus"))

    await vi.waitFor(() => {
      expect(composed.authClient.getSnapshot().status).toBe("connected")
      expect(putCalls).toBe(2)
      expect(controller?.getSnapshot().phase).toBe("synced")
    })
    vi.useRealTimers()
    expect(deleteCalls).toBe(0)
  })

  it("detaches scratch sync cleanly with zero DELETE and no resume on 409 auth.person_mismatch (STY-186 D10, D15)", async () => {
    const roadmapResponse = createTestRoadmapResponse({
      id: "c0ffee00-0000-4000-8000-000000000043",
      slug: "producta",
    })
    const roadmap = createTestRoadmap("producta", "NHS Wales App", {
      itemsLocation: roadmapResponse.id,
      canEdit: true,
    })
    const scratchPath = `/api/v1/tenants/dhcw/roadmaps/${roadmapResponse.id}/scratch`
    let putCalls = 0
    let deleteCalls = 0
    server.use(
      http.get("/api/v1/tenants/dhcw/roadmaps", () =>
        HttpResponse.json({ roadmaps: [roadmapResponse] }),
      ),
      http.get(
        `/api/v1/tenants/dhcw/roadmaps/${roadmapResponse.id}/items`,
        () => HttpResponse.json({ items: [], revision: 4 }),
      ),
      http.get(scratchPath, () => HttpResponse.json({ scratch: null })),
      http.put(scratchPath, () => {
        putCalls += 1
        return errorEnvelope(409, "auth.person_mismatch")
      }),
      http.delete(scratchPath, () => {
        deleteCalls += 1
        return HttpResponse.json({ status: "ok" })
      }),
    )

    const composed = await composeSignedIn()
    await composed.roadmapRepositoryFor("dhcw")?.listRoadmapItems("producta")
    const controller = composed.heldState.scratchSync.controllerFor(
      "dhcw",
      "producta",
    )
    expect(controller).not.toBeNull()
    await controller?.hydrate(roadmap, [])

    composed.heldState.pendingChanges
      .storeFor("dhcw")
      .update("producta", () =>
        editRoadmap(NO_CHANGES, roadmap, { title: "Before person mismatch" }),
      )

    await vi.waitFor(() => {
      expect(putCalls).toBe(1)
      expect(composed.authClient.getSnapshot()).toMatchObject({
        status: "ready",
        lastError: "person-mismatch",
      })
      expect(controller?.getSnapshot()).toMatchObject({
        phase: "idle",
        version: null,
      })
    })
    expect(
      composed.heldState.pendingChanges.storeFor("dhcw").getSnapshot().changes
        .size,
    ).toBe(0)
    expect(composed.heldState.getSnapshot().notice).toEqual({
      reason: "person-mismatch",
      changesDiscarded: true,
    })
    expect(deleteCalls).toBe(0)
    expect(putCalls).toBe(1)
  })

  it("carries draftStatus on Roadmaps from listRoadmaps without a private snapshot cache on ApiRoadmapRepository (STY-227 S1, STY-187 D7)", async () => {
    const savedSnapshotId = "0190f1c2-0000-7000-8000-0000000000dd"
    const roadmapResponse = createTestRoadmapResponse({
      id: "c0ffee00-0000-4000-8000-000000000042",
      slug: "snapshot-sync",
      latestSnapshot: { id: savedSnapshotId, revision: 9 },
      publication: null,
      hasUnpublishedChanges: false,
    })
    const publishedBodies: unknown[] = []
    server.use(
      http.get("/api/v1/tenants/dhcw/roadmaps", () =>
        HttpResponse.json({ roadmaps: [roadmapResponse] }),
      ),
      http.post(
        `/api/v1/tenants/dhcw/roadmaps/${roadmapResponse.id}/publish`,
        async ({ request }) => {
          publishedBodies.push(await request.json())
          return HttpResponse.json(
            createTestRoadmapResponse({
              id: roadmapResponse.id,
              slug: roadmapResponse.slug,
              latestSnapshot: { id: savedSnapshotId, revision: 9 },
              publication: {
                snapshotId: savedSnapshotId,
                revision: 9,
                publishedAt: "2026-12-18T10:05:00Z",
              },
            }),
          )
        },
      ),
    )

    const composed = await composeSignedIn()
    const roadmaps = composed.roadmapRepositoryFor("dhcw")
    const [listed] = (await roadmaps?.listRoadmaps()) ?? []
    expect(listed?.draftStatus).toEqual({
      latestSnapshotId: savedSnapshotId,
      publication: null,
      hasUnpublishedChanges: false,
    })

    // Publishing with the listed Roadmap sends its draftStatus directly.
    if (!listed) throw new Error("Expected listed roadmap")
    await expect(
      roadmaps?.setRoadmapPublished(listed, { published: true }),
    ).resolves.toEqual({ status: "set" })
    expect(publishedBodies).toEqual([
      { snapshotId: savedSnapshotId, expectedPublishedSnapshotId: null },
    ])

    // Without draftStatus on the passed Roadmap, there is no hidden #snapshots fallback.
    const withoutStatus = createTestRoadmap("snapshot-sync", "NHS Wales App", {
      itemsLocation: roadmapResponse.id,
      published: false,
    })
    await expect(
      roadmaps?.setRoadmapPublished(withoutStatus, { published: true }),
    ).rejects.toMatchObject({ kind: "unknown" })
  })
})
