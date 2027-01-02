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
  createTestSnapshotMetadataResponse,
  createTestSnapshotRoadmapResponse,
  createTestSnapshotsPageResponse,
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
      abbreviation: { en: "OLDHB", cy: null },
      shortName: { en: "Retired Board", cy: null },
      name: { en: "Retired Health Board", cy: "Bwrdd Iechyd wedi Ymddeol" },
      national: false,
      retiredAt: "2026-12-01T10:00:00Z",
    }
    const allWales = {
      id: "019b0000-0000-7000-8000-000000004001",
      abbreviation: null,
      shortName: { en: "All Wales", cy: "Cymru gyfan" },
      name: { en: "All Wales", cy: "Cymru Gyfan" },
      national: true,
      retiredAt: null,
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
          retiredAt: "2026-12-01T10:00:00Z",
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
        abbreviation: null,
        shortName: { en: "All Wales", cy: "Cymru gyfan" },
        name: { en: "All Wales", cy: "Cymru Gyfan" },
        national: true,
        retiredAt: null,
      },
      {
        id: retiredOrg.id,
        abbreviation: { en: "OLDHB", cy: "" },
        shortName: { en: "Retired Board", cy: "" },
        name: { en: "Retired Health Board", cy: "Bwrdd Iechyd wedi Ymddeol" },
        national: false,
        retiredAt: retiredOrg.retiredAt,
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

  describe("listSnapshots (STY-188 D2, D12, D15, D17)", () => {
    it("requests ten snapshots by default without beforeRevision or publishedOnly and maps metadata", async () => {
      let seenSearch = ""
      const snap2 = createTestSnapshotMetadataResponse({
        id: "019b0000-0000-7000-8000-000000001002",
        revision: 6,
        createdAt: "2026-12-14T09:35:00Z",
        author: { kind: "person", displayName: "Carys Evans" },
        note: "Updated reminders",
        isLatestDraft: true,
        isPublished: false,
        lastPublishedAt: null,
      })
      const snap1 = createTestSnapshotMetadataResponse({
        id: SNAPSHOT_UUID,
        revision: 3,
        kind: "import",
        createdAt: "2026-11-18T14:20:00Z",
        author: { kind: "platform_job", displayName: null },
        note: null,
        isLatestDraft: false,
        isPublished: true,
        lastPublishedAt: "2026-12-10T09:20:00Z",
      })
      server.use(
        http.get(
          `/api/v1/tenants/${TENANT_SLUG}/roadmaps/${ROADMAP_UUID}/snapshots`,
          ({ request }) => {
            seenSearch = new URL(request.url).search
            return HttpResponse.json(
              createTestSnapshotsPageResponse({
                snapshots: [snap2, snap1],
                nextBeforeRevision: 3,
              }),
            )
          },
        ),
      )

      const outcome = await makeRepository().listSnapshots({
        itemsLocation: ROADMAP_UUID,
      })

      expect(seenSearch).toBe("?limit=10")
      expect(outcome).toEqual({
        status: "loaded",
        page: {
          snapshots: [snap2, snap1],
          nextBeforeRevision: 3,
        },
      })
    })

    it("passes publishedOnly=true and beforeRevision for published-versions pagination without confusing publish cursor with snapshot revision", async () => {
      let seenParams: Record<string, string> = {}
      // November (snapshot revision 2) was republished at publish revision 15 after December.
      const november = createTestSnapshotMetadataResponse({
        id: SNAPSHOT_UUID,
        revision: 2,
        createdAt: "2026-11-18T14:20:00Z",
        isPublished: true,
        isLatestDraft: false,
        lastPublishedAt: "2026-12-15T10:00:00Z",
      })
      server.use(
        http.get(
          `/api/v1/tenants/${TENANT_SLUG}/roadmaps/${ROADMAP_UUID}/snapshots`,
          ({ request }) => {
            seenParams = Object.fromEntries(new URL(request.url).searchParams)
            return HttpResponse.json(
              createTestSnapshotsPageResponse({
                snapshots: [november],
                nextBeforeRevision: 15,
              }),
            )
          },
        ),
      )

      const outcome = await makeRepository().listSnapshots(
        { itemsLocation: ROADMAP_UUID },
        { filter: "published", beforeRevision: 20, limit: 10 },
      )

      expect(seenParams).toEqual({
        limit: "10",
        beforeRevision: "20",
        publishedOnly: "true",
      })
      expect(outcome).toEqual({
        status: "loaded",
        page: {
          snapshots: [november],
          nextBeforeRevision: 15,
        },
      })
    })

    it("accepts an empty published-only page with a null cursor", async () => {
      server.use(
        http.get(
          `/api/v1/tenants/${TENANT_SLUG}/roadmaps/${ROADMAP_UUID}/snapshots`,
          () =>
            HttpResponse.json(
              createTestSnapshotsPageResponse({
                snapshots: [],
                nextBeforeRevision: null,
              }),
            ),
        ),
      )

      await expect(
        makeRepository().listSnapshots(
          { itemsLocation: ROADMAP_UUID },
          { filter: "published" },
        ),
      ).resolves.toEqual({
        status: "loaded",
        page: { snapshots: [], nextBeforeRevision: null },
      })
    })

    it.each([
      { status: 404, code: "request.not_found" as const },
      { status: 403, code: "authz.forbidden" as const },
    ])(
      "maps $status ($code) to non-disclosing not-found",
      async ({ status, code }) => {
        server.use(
          http.get(
            `/api/v1/tenants/${TENANT_SLUG}/roadmaps/${ROADMAP_UUID}/snapshots`,
            () => errorEnvelope(status, code),
          ),
        )

        await expect(
          makeRepository().listSnapshots({ itemsLocation: ROADMAP_UUID }),
        ).resolves.toEqual({ status: "not-found" })
      },
    )

    it("rethrows 401 unauthenticated and 500 retryable server errors", async () => {
      server.use(
        http.get(
          `/api/v1/tenants/${TENANT_SLUG}/roadmaps/${ROADMAP_UUID}/snapshots`,
          () => errorEnvelope(401, "auth.unauthenticated"),
        ),
      )
      await expect(
        makeRepository().listSnapshots({ itemsLocation: ROADMAP_UUID }),
      ).rejects.toMatchObject({ kind: "unauthenticated", retryable: false })

      server.use(
        http.get(
          `/api/v1/tenants/${TENANT_SLUG}/roadmaps/${ROADMAP_UUID}/snapshots`,
          () => errorEnvelope(500, "server.internal_error"),
        ),
      )
      await expect(
        makeRepository().listSnapshots({ itemsLocation: ROADMAP_UUID }),
      ).rejects.toMatchObject({ kind: "unknown", retryable: true })
    })

    it.each([
      {
        label: "non-positive snapshot revision",
        beforeRevision: undefined,
        body: createTestSnapshotsPageResponse({
          snapshots: [createTestSnapshotMetadataResponse({ revision: 0 })],
          nextBeforeRevision: null,
        }),
      },
      {
        label: "non-positive nextBeforeRevision cursor",
        beforeRevision: undefined,
        body: createTestSnapshotsPageResponse({
          snapshots: [createTestSnapshotMetadataResponse()],
          nextBeforeRevision: 0,
        }),
      },
      {
        label: "non-progressing nextBeforeRevision >= requested beforeRevision",
        beforeRevision: 10,
        body: createTestSnapshotsPageResponse({
          snapshots: [createTestSnapshotMetadataResponse({ revision: 9 })],
          nextBeforeRevision: 10,
        }),
      },
      {
        label: "non-null cursor on an empty page",
        beforeRevision: undefined,
        body: createTestSnapshotsPageResponse({
          snapshots: [],
          nextBeforeRevision: 5,
        }),
      },
    ])(
      "rejects $label as invalid-response",
      async ({ beforeRevision, body }) => {
        server.use(
          http.get(
            `/api/v1/tenants/${TENANT_SLUG}/roadmaps/${ROADMAP_UUID}/snapshots`,
            () => HttpResponse.json(body),
          ),
        )

        await expect(
          makeRepository().listSnapshots(
            { itemsLocation: ROADMAP_UUID },
            { beforeRevision },
          ),
        ).rejects.toMatchObject({ kind: "invalid-response" })
      },
    )

    it("rejects invalid client limit or beforeRevision without calling the API", async () => {
      let called = false
      server.use(
        http.all("*", () => {
          called = true
          return HttpResponse.json({}, { status: 500 })
        }),
      )

      await expect(
        makeRepository().listSnapshots(
          { itemsLocation: ROADMAP_UUID },
          { limit: 0 },
        ),
      ).rejects.toBeInstanceOf(RangeError)
      await expect(
        makeRepository().listSnapshots(
          { itemsLocation: ROADMAP_UUID },
          { beforeRevision: 0 },
        ),
      ).rejects.toBeInstanceOf(RangeError)
      expect(called).toBe(false)
    })
  })

  describe("listItemHistory (STY-282 S2, S4)", () => {
    const ITEM_UUID = "019b0000-0000-7000-8000-000000002001"
    const HISTORY = `/api/v1/tenants/${TENANT_SLUG}/roadmaps/${ROADMAP_UUID}/items/${ITEM_UUID}/history`
    const read = (beforeRevision?: number) =>
      makeRepository().listItemHistory(
        { itemsLocation: ROADMAP_UUID },
        ITEM_UUID,
        { beforeRevision },
      )
    const save = (revision: number) =>
      createTestSnapshotMetadataResponse({ revision })
    const item = createTestSnapshotItemResponse({ placement: "next" })

    it("reads ten saves at a time from a cursor, what each changed marked", async () => {
      let search = ""
      server.use(
        http.get(HISTORY, ({ request }) => {
          search = new URL(request.url).search
          return HttpResponse.json({
            saves: [
              {
                snapshot: save(8),
                change: { kind: "removed", item },
              },
              {
                snapshot: save(6),
                change: {
                  kind: "edited",
                  placement: { before: "next", after: "now" },
                  texts: [
                    {
                      field: "title",
                      language: "en",
                      hadWelsh: true,
                      before: "Reminders",
                      after: "Appointment reminders",
                    },
                  ],
                  tags: { removed: item.tags, added: [] },
                  organisations: { removed: [], added: item.organisations },
                },
              },
              { snapshot: save(3), change: { kind: "added", item } },
            ],
            nextBeforeRevision: 3,
          })
        }),
      )

      const outcome = await read(9)

      expect(search).toBe("?limit=10&beforeRevision=9")
      if (outcome.status !== "loaded") throw new Error("Expected a page")
      const { saves, nextBeforeRevision } = outcome.page
      expect(nextBeforeRevision).toBe(3)
      expect(saves.map(({ snapshot }) => snapshot)).toEqual([
        save(8),
        save(6),
        save(3),
      ])
      const [removed, edited, added] = saves.map(({ change }) => change)
      expect(removed).toEqual({
        kind: "removed",
        placement: "next",
        title: { en: item.title.en, cy: item.title.cy ?? "" },
      })
      expect(edited).toMatchObject({
        kind: "edited",
        route: { from: "next", to: "now" },
        fields: [
          { field: "title", hasWelsh: true, changed: true },
          {
            field: "tags",
            removed: [{ en: "Patients", cy: "Cleifion" }],
            added: [],
          },
          {
            field: "organisations",
            removed: [],
            added: [{ shortName: { en: "All Wales" } }],
          },
        ],
      })
      expect(added).toMatchObject({ kind: "added", placement: "next" })
      if (added?.kind !== "added") throw new Error("Expected the added save")
      expect(added.fields.map(({ field }) => field)).toContain("organisations")
      expect(added.fields.some(({ changed }) => changed)).toBe(false)
    })

    it.each([
      { status: 404, code: "request.not_found" as const },
      { status: 403, code: "authz.forbidden" as const },
    ])("answers not-found for $status", async ({ status, code }) => {
      server.use(http.get(HISTORY, () => errorEnvelope(status, code)))
      await expect(read()).resolves.toEqual({ status: "not-found" })
    })

    it("rejects a cursor that doesn't go on through the list", async () => {
      server.use(
        http.get(HISTORY, () =>
          HttpResponse.json({
            saves: [{ snapshot: save(9), change: { kind: "added", item } }],
            nextBeforeRevision: 9,
          }),
        ),
      )
      await expect(read(9)).rejects.toMatchObject({ kind: "invalid-response" })
    })
  })

  it("listProductDetailsHistory reads the saves that changed the product details, what each changed marked (STY-289 S8)", async () => {
    const save = (revision: number) =>
      createTestSnapshotMetadataResponse({ revision })
    const details = createTestSnapshotRoadmapResponse()
    let search = ""
    server.use(
      http.get(
        `/api/v1/tenants/${TENANT_SLUG}/roadmaps/${ROADMAP_UUID}/product-details/history`,
        ({ request }) => {
          search = new URL(request.url).search
          return HttpResponse.json({
            saves: [
              {
                snapshot: save(6),
                change: {
                  kind: "edited",
                  texts: [
                    {
                      field: "vision",
                      language: "en",
                      hadWelsh: true,
                      before: null,
                      after: "Everyone books online",
                    },
                  ],
                  family: { before: details.family, after: null },
                  category: null,
                  productLead: { before: null, after: "Rhys Pritchard" },
                },
              },
              { snapshot: save(1), change: { kind: "created", details } },
            ],
            nextBeforeRevision: null,
          })
        },
      ),
    )

    const outcome = await makeRepository().listProductDetailsHistory(
      { itemsLocation: ROADMAP_UUID },
      { beforeRevision: 9 },
    )

    expect(search).toBe("?limit=10&beforeRevision=9")
    if (outcome.status !== "loaded") throw new Error("Expected a page")
    const { saves, nextBeforeRevision } = outcome.page
    expect(nextBeforeRevision).toBeNull()
    expect(saves.map(({ snapshot }) => snapshot)).toEqual([save(6), save(1)])
    const [edited, created] = saves.map(({ change }) => change)
    expect(edited).toMatchObject({
      kind: "edited",
      fields: [
        {
          field: "family",
          before: { en: details.family?.name.en },
          after: null,
        },
        {
          field: "productLead",
          words: [{ mark: "added", text: "Rhys Pritchard" }],
        },
        { field: "vision", language: "en", hasWelsh: true, changed: true },
      ],
    })
    expect(created).toMatchObject({ kind: "created" })
    expect(created?.fields.map(({ field }) => field)).toContain("category")
    expect(created?.fields.some(({ changed }) => changed)).toBe(false)
  })
})
