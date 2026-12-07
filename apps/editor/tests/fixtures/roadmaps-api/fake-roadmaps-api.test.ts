import { beforeEach, describe, expect, it } from "vitest"

import {
  type FakeAnswer,
  type FakeRequest,
  FakeRoadmapsApi,
  type FakeSession,
  item,
  listed,
  PERSON_HEADER,
} from "./fake-roadmaps-api"

/**
 * The fake's own rules that no editor journey reaches on cue: whose role may write what,
 * one key space across every route, and the scratch bodies the API's request models
 * refuse (`apps/api/src/roadmaps_api/services/edit_rights.py`, `change_set.py`,
 * `scratch_payload.py`).
 */

const PERSON = "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40"
const CO_LEAD = "0d9b2c11-5f3e-4a7d-8b21-7e6f5a4c3b20"
const ROADMAP = "c0ffee00-0000-4000-8000-000000000001"
const ROADMAPS = `/tenants/dhcw/roadmaps/${ROADMAP}`
const FIRST = "c0ffee00-0000-4000-8000-0000000000a1"
const SECOND = "c0ffee00-0000-4000-8000-0000000000a2"
const LISTED_TAG = "c0ffee00-0000-4000-8000-0000000000b1"
const UNLISTED_TAG = "c0ffee00-0000-4000-8000-0000000000b2"
const UNLISTED_ORGANISATION = "c0ffee00-0000-4000-8000-0000000000c1"
const NEW_ITEM = "019a0000-0000-7000-8000-000000000001"

/** The shipped roles' permissions (ADR-019 _The catalogue and the shipped roles_). */
const PRODUCT_LEAD = [
  "roadmaps:create",
  "roadmaps:edit",
  "roadmaps:publish",
  "tags:edit",
]
const ADMIN = [...PRODUCT_LEAD, "roadmaps:edit-any", "lists:edit"]
const EDITOR_ONLY = ["roadmaps:edit"]
const VIEWER: string[] = []

let api: FakeRoadmapsApi
let violations: string[]

beforeEach(() => {
  violations = []
  api = new FakeRoadmapsApi(violations)
  api.roadmaps.set("dhcw", [
    listed({ id: ROADMAP, slug: "producta", title: { en: "A", cy: null } }),
  ])
  api.items.set(ROADMAP, [
    item({ id: FIRST, placement: "now", position: 1, title: text("First") }),
    item({ id: SECOND, placement: "now", position: 2, title: text("Second") }),
  ])
  api.tags.set("dhcw", [{ id: LISTED_TAG, name: text("Listed") }])
})

function text(en: string) {
  return { en, cy: null }
}

function session(permissions: readonly string[], personId = PERSON) {
  return {
    personId,
    memberships: [{ tenantSlug: "dhcw", permissions }],
  } satisfies FakeSession
}

/** A signed-in write as the editor sends it: asserting its person, its body as JSON. */
function write(
  method: string,
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): FakeRequest {
  const sent: Record<string, string> = {
    ...(body !== undefined && { "content-type": "application/json" }),
    [PERSON_HEADER]: PERSON,
    ...headers,
  }
  return {
    method,
    path,
    body: body === undefined ? null : JSON.stringify(body),
    header: (name) => sent[name.toLowerCase()] ?? null,
  }
}

function answer(
  request: FakeRequest,
  permissions: readonly string[] = PRODUCT_LEAD,
  personId = PERSON,
): FakeAnswer {
  const answered = api.answer(request, session(permissions, personId))
  if (!answered) throw new Error(`No route: ${request.path}`)
  return answered
}

function codeOf(answered: FakeAnswer): unknown {
  return (answered.json as { code?: unknown }).code
}

/** The caller's scratch, kept, and its version. */
function putScratch(
  changes: Record<string, unknown> = { baseRevision: 1 },
  permissions = PRODUCT_LEAD,
): string {
  const answered = answer(
    write("PUT", `${ROADMAPS}/scratch`, changes),
    permissions,
  )
  expect(answered.status).toBe(200)
  return (answered.json as { version: string }).version
}

function save(
  scratchVersion: string,
  key: string,
  { route = "save", republishIfPublished = false } = {},
): FakeRequest {
  return write(
    "POST",
    `${ROADMAPS}/${route}`,
    route === "save"
      ? { scratchVersion, republishIfPublished }
      : { scratchVersion },
    { "idempotency-key": key },
  )
}

/** A scratch writing `phase` on the first item, from no phase. */
const PHASE_EDIT = {
  baseRevision: 1,
  items: [{ itemId: FIRST, fields: { phase: { base: null, value: "Beta" } } }],
}

describe("whose role may write a roadmap (edit_rights.py)", () => {
  it.each([
    {
      who: "a Product Lead assigned to it",
      permissions: PRODUCT_LEAD,
      assigned: true,
      canEdit: true,
      canPublish: true,
    },
    {
      who: "a Product Lead not assigned to it",
      permissions: PRODUCT_LEAD,
      assigned: false,
      canEdit: false,
      canPublish: false,
    },
    {
      who: "an Admin, assigned or not",
      permissions: ADMIN,
      assigned: false,
      canEdit: true,
      canPublish: true,
    },
    {
      who: "a role that may edit and not publish",
      permissions: EDITOR_ONLY,
      assigned: true,
      canEdit: true,
      canPublish: false,
    },
    {
      who: "a Viewer",
      permissions: VIEWER,
      assigned: true,
      canEdit: false,
      canPublish: false,
    },
  ])(
    "lists its roadmap to $who as their role and assignment allow",
    ({ permissions, assigned, canEdit, canPublish }) => {
      if (!assigned) api.readOnly("producta")
      const answered = api.answer(
        {
          method: "GET",
          path: "/tenants/dhcw/roadmaps",
          body: null,
          header: () => null,
        },
        session(permissions),
      )

      expect(answered?.json).toMatchObject({
        roadmaps: [{ id: ROADMAP, canEdit, canPublish }],
      })
    },
  )

  it.each([
    {
      refused: "a save by a Product Lead no longer assigned",
      permissions: PRODUCT_LEAD,
      unassigned: true,
      sent: {},
      status: 403,
    },
    {
      refused: "a save by a role that may not edit",
      permissions: VIEWER,
      unassigned: false,
      sent: {},
      status: 403,
    },
    {
      refused: "a save and publish by a role that may not publish",
      permissions: EDITOR_ONLY,
      unassigned: false,
      sent: { route: "save-and-publish" },
      status: 403,
    },
    {
      refused:
        "a save republishing a published roadmap by a role that may not publish",
      permissions: EDITOR_ONLY,
      unassigned: false,
      sent: { republishIfPublished: true },
      status: 403,
    },
    {
      refused: "nothing: a save by an Admin not assigned",
      permissions: ADMIN,
      unassigned: true,
      sent: {},
      status: 200,
    },
    {
      refused: "nothing: a save alone by a role that may not publish",
      permissions: EDITOR_ONLY,
      unassigned: false,
      sent: {},
      status: 200,
    },
  ])(
    "refuses $refused, keeping the items",
    ({ permissions, unassigned, sent, status }) => {
      const version = putScratch(PHASE_EDIT)
      if (unassigned) api.readOnly("producta")
      const before = structuredClone(api.items.get(ROADMAP))

      const answered = answer(
        save(version, crypto.randomUUID(), sent),
        permissions,
      )

      expect(answered.status).toBe(status)
      if (status === 403) {
        expect(codeOf(answered)).toBe("authz.forbidden")
        expect(api.items.get(ROADMAP)).toEqual(before)
      }
      expect(violations).toEqual([])
    },
  )

  it("refuses a scratch to a role that may not edit", () => {
    const answered = answer(
      write("PUT", `${ROADMAPS}/scratch`, PHASE_EDIT),
      VIEWER,
    )

    expect(answered.status).toBe(403)
    expect(codeOf(answered)).toBe("authz.forbidden")
  })

  it("refuses a tag to a role without tags:edit", () => {
    const answered = answer(
      write(
        "POST",
        "/tenants/dhcw/tags",
        { id: crypto.randomUUID(), name: { en: "New" } },
        { "idempotency-key": crypto.randomUUID() },
      ),
      EDITOR_ONLY,
    )

    expect(answered.status).toBe(403)
    expect(codeOf(answered)).toBe("authz.forbidden")
  })

  it("replays a save that published only to who may still publish", () => {
    const key = crypto.randomUUID()
    const version = putScratch(PHASE_EDIT)
    expect(
      answer(save(version, key, { route: "save-and-publish" })).status,
    ).toBe(200)

    const replayed = answer(save(version, key, { route: "save-and-publish" }), [
      ...EDITOR_ONLY,
      "roadmaps:publish",
    ])
    const refused = answer(save(version, key, { route: "save-and-publish" }), [
      ...EDITOR_ONLY,
    ])

    expect(replayed.status).toBe(200)
    expect(refused.status).toBe(403)
  })
})

describe("the tenant's one key space (change_set.py)", () => {
  /** A tag new to the tenant, under `key`. */
  function addTag(key: string, personId = PERSON) {
    return answer(
      write(
        "POST",
        "/tenants/dhcw/tags",
        { id: "019a0000-0000-7000-8000-0000000000f1", name: { en: "New" } },
        { "idempotency-key": key, [PERSON_HEADER]: personId },
      ),
      PRODUCT_LEAD,
      personId,
    )
  }

  it.each([
    {
      reused: "a save's key for a tag",
      first: (key: string) => answer(save(putScratch(PHASE_EDIT), key)),
      second: (key: string) => addTag(key),
    },
    {
      reused: "a tag's key for a save",
      first: (key: string) => addTag(key),
      second: (key: string) => answer(save(putScratch(PHASE_EDIT), key)),
    },
    {
      reused: "a tag's key for a publish",
      first: (key: string) => addTag(key),
      second: (key: string) =>
        answer(
          write("POST", `${ROADMAPS}/unpublish`, undefined, {
            "idempotency-key": key,
          }),
        ),
    },
    {
      reused: "a tag's key by another person",
      first: (key: string) => addTag(key),
      second: (key: string) => addTag(key, CO_LEAD),
    },
  ])("refuses $reused", ({ first, second }) => {
    const key = crypto.randomUUID()
    expect(first(key).status).toBeLessThan(300)

    const answered = second(key)

    expect(answered.status).toBe(409)
    expect(codeOf(answered)).toBe("request.idempotency_conflict")
    expect(violations).toHaveLength(1)
  })

  it("replays a tag's own key to its own person as the tag it added", () => {
    const key = crypto.randomUUID()
    const added = addTag(key)

    expect(addTag(key)).toEqual(added)
    expect(violations).toEqual([])
  })
})

describe("a scratch's body (scratch_payload.py)", () => {
  const order = (placement: string) => ({
    placement,
    base: [FIRST, SECOND],
    items: [SECOND, FIRST],
  })
  const newItem = (id: string) => ({ id, placement: "now", title: "New" })
  const removal = (itemId: string) => ({
    itemId,
    baseline: { placement: "now", title: { en: "First", cy: null } },
  })

  it.each([
    { refused: "a field it doesn't declare", extra: { colour: "red" } },
    {
      refused: "a field a new item doesn't declare",
      extra: { newItems: [{ ...newItem(NEW_ITEM), owner: "me" }] },
    },
    {
      refused: "a new item's id that is no UUIDv7",
      extra: { newItems: [newItem(crypto.randomUUID())] },
    },
    {
      refused: "a new item named twice",
      extra: { newItems: [newItem(NEW_ITEM), newItem(NEW_ITEM)] },
    },
    {
      refused: "an item removed twice",
      extra: { removals: [removal(FIRST), removal(FIRST)] },
    },
    {
      refused: "an item changed twice",
      extra: { items: [...PHASE_EDIT.items, ...PHASE_EDIT.items] },
    },
    {
      refused: "a placement ordered twice",
      extra: { orders: [order("now"), order("now")] },
    },
    {
      refused: "an id set naming one tag twice",
      extra: {
        newItems: [{ ...newItem(NEW_ITEM), tagIds: [LISTED_TAG, LISTED_TAG] }],
      },
    },
    {
      refused: "a title blank once trimmed",
      extra: { newItems: [{ ...newItem(NEW_ITEM), title: "   " }] },
    },
    {
      refused: "a Last updated later than today anywhere",
      extra: {
        roadmap: { lastUpdated: { base: null, value: "2999-01-01" } },
      },
    },
  ])("refuses $refused as request.invalid", ({ extra }) => {
    const answered = answer(
      write("PUT", `${ROADMAPS}/scratch`, { baseRevision: 1, ...extra }),
    )

    expect(answered.status).toBe(422)
    expect(codeOf(answered)).toBe("request.invalid")
    expect(violations).toHaveLength(1)
  })

  it("refuses a body not sent as JSON", () => {
    const answered = answer(
      write(
        "PUT",
        `${ROADMAPS}/scratch`,
        { baseRevision: 1 },
        { "content-type": "text/plain" },
      ),
    )

    expect(answered.status).toBe(415)
    expect(codeOf(answered)).toBe("request.unsupported_media_type")
  })

  it("keeps each value trimmed, details by line, as the API keeps it", () => {
    const version = putScratch({
      baseRevision: 1,
      items: [
        {
          itemId: FIRST,
          fields: {
            phase: { base: null, value: "  Beta " },
            details: { base: null, value: "- One \r\n-  Two" },
          },
        },
      ],
    })

    expect(answer(save(version, crypto.randomUUID())).status).toBe(200)
    expect(api.items.get(ROADMAP)?.[0]).toMatchObject({
      phase: { en: "Beta" },
      details: { en: "- One\n- Two" },
    })
  })
})

it("names the items whose choices aren't listed, those gaining a tag first (roadmap_save.py)", () => {
  const version = putScratch({
    baseRevision: 1,
    items: [
      {
        itemId: FIRST,
        fields: {
          organisationIds: { base: [], value: [UNLISTED_ORGANISATION] },
        },
      },
      {
        itemId: SECOND,
        fields: { tagIds: { base: [], value: [UNLISTED_TAG, LISTED_TAG] } },
      },
    ],
  })

  const answered = answer(save(version, crypto.randomUUID()))

  expect(answered.status).toBe(409)
  expect(answered.json).toMatchObject({
    code: "roadmap.choice_not_listed",
    params: {
      fields: [],
      items: [
        { itemId: SECOND, tagIds: [UNLISTED_TAG], organisationIds: [] },
        {
          itemId: FIRST,
          tagIds: [],
          organisationIds: [UNLISTED_ORGANISATION],
        },
      ],
    },
  })
})
