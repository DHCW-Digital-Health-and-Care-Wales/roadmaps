import { HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it } from "vitest"

import { AppError } from "@/lib/errors"
import { server } from "@/test/msw-server"

import { createApiHttpClient } from "./api-http-client"
import { ApiRoadmapSnapshotsRepository } from "./api-roadmap-snapshots-repository"
import { errorEnvelope } from "./testing/error-envelope"
import {
  createTestSnapshotDetailResponse,
  createTestSnapshotItemResponse,
  createTestSnapshotRoadmapResponse,
} from "./testing/roadmap-snapshot-response"

const ROADMAP_UUID = "c0ffee00-0000-4000-8000-000000000011"
const SNAPSHOT_UUID = "019b0000-0000-7000-8000-000000001001"
const TENANT_SLUG = "dhcw"

function makeRepository(tenantSlug = TENANT_SLUG) {
  return new ApiRoadmapSnapshotsRepository({
    http: createApiHttpClient({
      personId: () => "019b0000-0000-7000-8000-000000000001",
      onPersonMismatch: () => undefined,
      onActivity: () => undefined,
    }),
    tenantSlug,
  })
}

describe("ApiRoadmapSnapshotsRepository", () => {
  it("maps a saved snapshot detail response with ordered items, retired list labels and deduplicated organisations", async () => {
    const retiredOrg = {
      id: "019b0000-0000-7000-8000-000000004099",
      code: "OLDHB",
      shortName: "Retired Board",
      name: { en: "Retired Health Board", cy: "Bwrdd Iechyd wedi Ymddeol" },
      national: false,
    }
    const allWales = {
      id: "019b0000-0000-7000-8000-000000004001",
      code: "ALLWALES",
      shortName: "All Wales",
      name: { en: "All Wales", cy: "Cymru Gyfan" },
      national: true,
    }
    const payload = createTestSnapshotDetailResponse({
      id: SNAPSHOT_UUID,
      revision: 7,
      kind: "save",
      createdAt: "2026-12-10T09:15:00Z",
      author: { kind: "person", displayName: "Carys Evans" },
      note: "Agreed at December board",
      isPublished: true,
      isLatestDraft: false,
      lastPublishedAt: "2026-12-10T09:20:00Z",
      roadmap: createTestSnapshotRoadmapResponse({
        family: {
          id: "019b0000-0000-7000-8000-000000000199",
          name: { en: "Retired Family", cy: null },
          colour: "#1b365d",
        },
        category: {
          id: "019b0000-0000-7000-8000-000000000299",
          name: { en: "Retired Category", cy: "Categori wedi ymddeol" },
        },
      }),
      items: [
        createTestSnapshotItemResponse({
          id: "019b0000-0000-7000-8000-000000002001",
          placement: "now",
          position: 0,
          organisations: [allWales, retiredOrg],
          tags: [
            {
              id: "019b0000-0000-7000-8000-000000003099",
              name: { en: "Retired Tag", cy: "" },
            },
          ],
          details: {
            en: "- First bullet\n- Second bullet",
            cy: "- Pwynt cyntaf",
          },
        }),
        createTestSnapshotItemResponse({
          id: "019b0000-0000-7000-8000-000000002002",
          placement: "next",
          position: 1,
          title: { en: "GP summary", cy: null },
          organisations: [retiredOrg],
          tags: [],
          details: null,
        }),
      ],
    })
    server.use(
      http.get(
        `/api/v1/tenants/${TENANT_SLUG}/roadmaps/${ROADMAP_UUID}/snapshots/${SNAPSHOT_UUID}`,
        () => HttpResponse.json(payload),
      ),
    )

    const outcome = await makeRepository().getSnapshot(
      { itemsLocation: ROADMAP_UUID },
      SNAPSHOT_UUID,
    )

    expect(outcome.status).toBe("loaded")
    if (outcome.status !== "loaded") return
    expect(outcome.snapshot.id).toBe(SNAPSHOT_UUID)
    expect(outcome.snapshot.revision).toBe(7)
    expect(outcome.snapshot.isPublished).toBe(true)
    expect(outcome.snapshot.isLatestDraft).toBe(false)
    expect(outcome.snapshot.lastPublishedAt).toBe("2026-12-10T09:20:00Z")
    expect(outcome.snapshot.author).toEqual({
      kind: "person",
      displayName: "Carys Evans",
    })
    expect(outcome.snapshot.note).toBe("Agreed at December board")
    expect(outcome.snapshot.roadmap).toMatchObject({
      id: "nhs-wales-app",
      shortName: "NHS Wales App",
      title: { en: "NHS Wales App", cy: "Ap GIG Cymru" },
      family: { en: "Retired Family", cy: "" },
      colour: "#1b365d",
      category: { en: "Retired Category", cy: "Categori wedi ymddeol" },
      productLead: "Citizen Services team",
      lastUpdated: "2026-11-18",
    })
    expect(outcome.snapshot.items).toHaveLength(2)
    expect(outcome.snapshot.items[0]).toMatchObject({
      id: "019b0000-0000-7000-8000-000000002001",
      placement: "now",
      organisationIds: [allWales.id, retiredOrg.id],
      tags: [
        {
          id: "019b0000-0000-7000-8000-000000003099",
          en: "Retired Tag",
          cy: "",
        },
      ],
      details: {
        en: [{ text: "First bullet" }, { text: "Second bullet" }],
        cy: [{ text: "Pwynt cyntaf" }],
      },
    })
    // Organisations are deduplicated across items while keeping retired entries.
    expect(outcome.snapshot.organisations).toEqual([
      {
        id: allWales.id,
        code: "ALLWALES",
        shortName: "All Wales",
        name: { en: "All Wales", cy: "Cymru Gyfan" },
        national: true,
      },
      {
        id: retiredOrg.id,
        code: "OLDHB",
        shortName: "Retired Board",
        name: { en: "Retired Health Board", cy: "Bwrdd Iechyd wedi Ymddeol" },
        national: false,
      },
    ])
  })

  it.each([
    { kind: "system" as const, displayName: null },
    { kind: "platform_job" as const, displayName: null },
    { kind: "person" as const, displayName: null },
  ])(
    "accepts 0-item snapshots and author kind $kind with null displayName",
    async (author) => {
      server.use(
        http.get(
          `/api/v1/tenants/${TENANT_SLUG}/roadmaps/${ROADMAP_UUID}/snapshots/${SNAPSHOT_UUID}`,
          () =>
            HttpResponse.json(
              createTestSnapshotDetailResponse({
                id: SNAPSHOT_UUID,
                author,
                note: null,
                items: [],
                roadmap: createTestSnapshotRoadmapResponse({
                  family: null,
                  category: null,
                  statusLabel: null,
                  productLead: null,
                  lastUpdated: null,
                  vision: null,
                  serviceDescription: null,
                }),
              }),
            ),
        ),
      )

      const outcome = await makeRepository().getSnapshot(
        { itemsLocation: ROADMAP_UUID },
        SNAPSHOT_UUID,
      )

      expect(outcome.status).toBe("loaded")
      if (outcome.status !== "loaded") return
      expect(outcome.snapshot.author).toEqual(author)
      expect(outcome.snapshot.note).toBeNull()
      expect(outcome.snapshot.items).toEqual([])
      expect(outcome.snapshot.organisations).toEqual([])
      expect(outcome.snapshot.roadmap.family).toBeNull()
      expect(outcome.snapshot.roadmap.colour).toBeNull()
      expect(outcome.snapshot.roadmap.lastUpdated).toBeNull()
    },
  )

  it.each(["not-a-uuid", "../other", "019b0000", ""])(
    "returns not-found without calling the API for malformed snapshot ID %j",
    async (malformed) => {
      let called = false
      server.use(
        http.all("*", () => {
          called = true
          return HttpResponse.json({}, { status: 500 })
        }),
      )

      const outcome = await makeRepository().getSnapshot(
        { itemsLocation: ROADMAP_UUID },
        malformed,
      )

      expect(outcome).toEqual({ status: "not-found" })
      expect(called).toBe(false)
    },
  )

  it.each([
    { status: 404, code: "request.not_found" as const },
    { status: 403, code: "authz.forbidden" as const },
  ])(
    "maps $status ($code) to non-disclosing not-found",
    async ({ status, code }) => {
      server.use(
        http.get(
          `/api/v1/tenants/${TENANT_SLUG}/roadmaps/${ROADMAP_UUID}/snapshots/${SNAPSHOT_UUID}`,
          () => errorEnvelope(status, code),
        ),
      )

      await expect(
        makeRepository().getSnapshot(
          { itemsLocation: ROADMAP_UUID },
          SNAPSHOT_UUID,
        ),
      ).resolves.toEqual({ status: "not-found" })
    },
  )

  it("maps 409 roadmap.snapshot_unreadable to unreadable (3R2)", async () => {
    server.use(
      http.get(
        `/api/v1/tenants/${TENANT_SLUG}/roadmaps/${ROADMAP_UUID}/snapshots/${SNAPSHOT_UUID}`,
        () => errorEnvelope(409, "roadmap.snapshot_unreadable"),
      ),
    )

    await expect(
      makeRepository().getSnapshot(
        { itemsLocation: ROADMAP_UUID },
        SNAPSHOT_UUID,
      ),
    ).resolves.toEqual({ status: "unreadable" })
  })

  it("rethrows 401 unauthenticated and 500 retryable server errors", async () => {
    server.use(
      http.get(
        `/api/v1/tenants/${TENANT_SLUG}/roadmaps/${ROADMAP_UUID}/snapshots/${SNAPSHOT_UUID}`,
        () => errorEnvelope(401, "auth.unauthenticated"),
      ),
    )
    await expect(
      makeRepository().getSnapshot(
        { itemsLocation: ROADMAP_UUID },
        SNAPSHOT_UUID,
      ),
    ).rejects.toMatchObject({ kind: "unauthenticated", retryable: false })

    server.use(
      http.get(
        `/api/v1/tenants/${TENANT_SLUG}/roadmaps/${ROADMAP_UUID}/snapshots/${SNAPSHOT_UUID}`,
        () => errorEnvelope(500, "server.internal_error"),
      ),
    )
    await expect(
      makeRepository().getSnapshot(
        { itemsLocation: ROADMAP_UUID },
        SNAPSHOT_UUID,
      ),
    ).rejects.toMatchObject({ kind: "unknown", retryable: true })
  })

  it("rejects mismatched snapshot IDs or non-positive revisions as invalid-response", async () => {
    server.use(
      http.get(
        `/api/v1/tenants/${TENANT_SLUG}/roadmaps/${ROADMAP_UUID}/snapshots/${SNAPSHOT_UUID}`,
        () =>
          HttpResponse.json(
            createTestSnapshotDetailResponse({
              id: "019b0000-0000-7000-8000-000000009999",
            }),
          ),
      ),
    )
    await expect(
      makeRepository().getSnapshot(
        { itemsLocation: ROADMAP_UUID },
        SNAPSHOT_UUID,
      ),
    ).rejects.toBeInstanceOf(AppError)

    server.use(
      http.get(
        `/api/v1/tenants/${TENANT_SLUG}/roadmaps/${ROADMAP_UUID}/snapshots/${SNAPSHOT_UUID}`,
        () =>
          HttpResponse.json(
            createTestSnapshotDetailResponse({
              id: SNAPSHOT_UUID,
              revision: 0,
            }),
          ),
      ),
    )
    await expect(
      makeRepository().getSnapshot(
        { itemsLocation: ROADMAP_UUID },
        SNAPSHOT_UUID,
      ),
    ).rejects.toMatchObject({ kind: "invalid-response" })
  })

  it("sorts items by API position when responses arrive out of order", async () => {
    server.use(
      http.get(
        `/api/v1/tenants/${TENANT_SLUG}/roadmaps/${ROADMAP_UUID}/snapshots/${SNAPSHOT_UUID}`,
        () =>
          HttpResponse.json(
            createTestSnapshotDetailResponse({
              id: SNAPSHOT_UUID,
              items: [
                createTestSnapshotItemResponse({
                  id: "019b0000-0000-7000-8000-000000002002",
                  position: 2,
                  title: { en: "Second", cy: null },
                }),
                createTestSnapshotItemResponse({
                  id: "019b0000-0000-7000-8000-000000002001",
                  position: 0,
                  title: { en: "First", cy: null },
                }),
              ],
            }),
          ),
      ),
    )

    const outcome = await makeRepository().getSnapshot(
      { itemsLocation: ROADMAP_UUID },
      SNAPSHOT_UUID,
    )

    expect(outcome.status).toBe("loaded")
    if (outcome.status !== "loaded") return
    expect(outcome.snapshot.items.map((item) => item.title.en)).toEqual([
      "First",
      "Second",
    ])
  })
})
