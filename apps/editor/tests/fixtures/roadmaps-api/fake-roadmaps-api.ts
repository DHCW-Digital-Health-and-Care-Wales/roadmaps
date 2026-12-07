import {
  zCategoriesResponse,
  zChangeFamilyRequest,
  zCreateFamilyRequest,
  zCreateRoadmapRequest,
  zErrorResponse,
  zFamiliesResponse,
  zMatchOrAddTagRequest,
  zOrganisationsResponse,
  zPutRoadmapScratchRequest,
  zRoadmapFamilyResponse,
  zRoadmapItemsResponse,
  zRoadmapResponse,
  zRoadmapScratchResponse,
  zRoadmapsResponse,
  zRoadmapTagResponse,
  zSaveAndPublishRoadmapRequest,
  zSaveRoadmapRequest,
  type CategoriesResponse,
  type ErrorCode,
  type FamiliesResponse,
  type LocalisedTextResponse,
  type OrganisationsResponse,
  type RoadmapItemResponse,
  type RoadmapResponse,
  type RoadmapTagResponse,
} from "@roadmaps/api-types"

import {
  type Draft,
  type DraftText,
  type FieldValue,
  isIdSet,
  type ItemContent,
  type MergeRefused,
  type MergeWrites,
  mergeScratch,
  PLACEMENTS,
  type ScratchChanges,
} from "./scratch-merge"
import {
  collapsed,
  type Read,
  readScratch,
  readTag,
  scratchFault,
  UUID7,
} from "./scratch-request"

/** Who is signed in: the person and what their role allows in each tenant they hold. */
export interface FakeSession {
  readonly personId: string
  readonly memberships: readonly {
    readonly tenantSlug: string
    readonly permissions: readonly string[]
  }[]
}

/** A request as the transport received it. */
export interface FakeRequest {
  readonly method: string
  /** Its path after `/api/v1`, each segment still encoded. */
  readonly path: string
  /** A header's value by its name, in any case; `null` when not sent. */
  header(name: string): string | null
  /** The body as sent, `null` with none. */
  readonly body: string | null
}

/** What the transport sends back. */
export interface FakeAnswer {
  readonly status: number
  readonly json: unknown
}

/** A tenant's tag: listed, or retired, which an item keeps but no write may add. */
export interface FakeTag extends RoadmapTagResponse {
  readonly retired?: boolean
}

/** The header a signed-in write asserts its person by (STY-107 D8). */
export const PERSON_HEADER = "x-roadmaps-person-id"

export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A refusal as the API answers it, its envelope passing the contract's schema. */
export function refusal(
  status: number,
  code: ErrorCode,
  params: Record<string, unknown> = {},
): FakeAnswer {
  return {
    status,
    json: zErrorResponse.parse({ code, detail: code, params }),
  }
}

function ok(json: unknown, status = 200): FakeAnswer {
  return { status, json }
}

/**
 * A roadmap as the API lists it, with nothing optional unless `roadmap` gives it, and
 * assigned to whoever signs in (see `FakeRoadmapsApi.roadmaps`).
 */
export function listed(
  roadmap: Pick<RoadmapResponse, "id" | "slug" | "title"> &
    Partial<RoadmapResponse>,
): RoadmapResponse {
  return {
    shortName: roadmap.title.en,
    revision: 1,
    published: true,
    family: null,
    category: null,
    statusLabel: null,
    productLead: null,
    lastUpdated: null,
    vision: null,
    serviceDescription: null,
    canEdit: true,
    canPublish: true,
    ...roadmap,
  }
}

/** An item as the API lists it, with nothing optional unless `fields` gives it. */
export function item(
  fields: Pick<RoadmapItemResponse, "id" | "placement" | "position" | "title"> &
    Partial<RoadmapItemResponse>,
): RoadmapItemResponse {
  return {
    description: null,
    expectedOutcome: null,
    phase: null,
    details: null,
    tags: [],
    organisationIds: [],
    ...fields,
  }
}

/** The caller's own scratch of a roadmap: its version and what it keeps. */
interface Scratch {
  version: string
  changes: ScratchChanges
}

/** A signed-in call, checked so far: who makes it, and what they may do in the tenant. */
interface Caller {
  personId: string
  permissions: readonly string[]
}

/** The route a save takes: saving alone, republishing if published, or publishing too. */
type SaveMode = "save" | "republish-if-published" | "save-and-publish"

/**
 * A write kept under its `Idempotency-Key`, as the API's change set keeps it: the call
 * (its scope, kind and request), the person who made it, and whether it published.
 */
interface KeptWrite {
  call: string
  personId: string
  published: boolean
}

const ROADMAP_ROUTE = /^\/tenants\/([^/]+)\/roadmaps\/([^/]+)\/([a-z-]+)$/

/**
 * The Roadmaps API's tenant routes (`/api/v1/tenants/…`), faked without a transport, so
 * one fake answers API mode's E2E suite (`tests/e2e/api/fixtures/fake-api.ts`, through
 * Playwright) and the `RoadmapRepository` contract run against `ApiRoadmapRepository`
 * (through MSW) alike (test code only). It answers as the API does, in the API's order
 * and with its codes: a write's media type, the session and the person it asserts, the
 * tenant, the role's permission, the body and the `Idempotency-Key`, then the roadmap and
 * the caller's right
 * to edit it (ADR-017, ADR-019). Its answers pass the contract's generated schemas
 * (`@roadmaps/api-types`) before they are sent, and anything the real API would refuse
 * that the editor should never send is also a violation, which fails the test.
 *
 * Its state is public, so a test can stand in for a co-lead: each tenant's roadmaps,
 * lists and tags, by its slug, and each roadmap's items, by its UUID.
 */
export class FakeRoadmapsApi {
  /**
   * Each tenant's roadmaps that are not retired, by slug. A seeded roadmap's `canEdit`
   * stands in for its assignment to whoever signs in; one the fake creates is assigned to
   * its creator alone. Each answer gives `canEdit` and `canPublish` as the caller's role
   * and assignment allow them (`edit_rights.py`).
   */
  readonly roadmaps = new Map<string, readonly RoadmapResponse[]>()
  /** Each tenant's lists that are not retired, by slug, as the API lists them. */
  readonly families = new Map<string, FamiliesResponse["families"]>()
  readonly categories = new Map<string, CategoriesResponse["categories"]>()
  readonly organisations = new Map<
    string,
    OrganisationsResponse["organisations"]
  >()
  /** Each tenant's tags, retired ones too, by slug. */
  readonly tags = new Map<string, readonly FakeTag[]>()
  /**
   * Each roadmap's items, by its UUID, each placement's numbered from 1 in its order, as
   * the database holds them (`roadmap_items.position >= 1`); a roadmap with none has
   * none. Read only through a tenant that lists the roadmap.
   */
  readonly items = new Map<string, readonly RoadmapItemResponse[]>()
  readonly violations: string[]

  /** Each person's scratch of a roadmap, by tenant, person and roadmap UUID. */
  private readonly scratches = new Map<string, Scratch>()
  /** Each write's key, by tenant: one key space across every route, as the API's. */
  private readonly keys = new Map<string, KeptWrite>()
  /** The people assigned to each roadmap the fake created, by its UUID. */
  private readonly assignees = new Map<string, ReadonlySet<string>>()
  /** The roadmaps published at an older snapshot than their latest, by UUID. */
  private readonly olderPublications = new Set<string>()

  constructor(violations: string[] = []) {
    this.violations = violations
  }

  /**
   * The answer to a tenant route, `null` for any other path. `session` is the browser's,
   * `null` with none.
   */
  answer(request: FakeRequest, session: FakeSession | null): FakeAnswer | null {
    const { method, path } = request
    const tenantRoute = /^\/tenants\/([^/]+)\/(.+)$/.exec(path)
    if (!tenantRoute) return null
    const [, slug = "", rest = ""] = tenantRoute
    const tenantSlug = decodeURIComponent(slug)
    const call = `${method} ${rest}`
    const roadmapRoute = ROADMAP_ROUTE.exec(path)
    if (method !== "GET") {
      const bodyless = /^(un)?publish$/.test(roadmapRoute?.[3] ?? "")
      const refused = this.mediaRefusal(request, !bodyless)
      if (refused) return refused
    }
    if (roadmapRoute) {
      const [, , encodedId = "", action = ""] = roadmapRoute
      const roadmapId = decodeURIComponent(encodedId)
      const roadmapCall = `${method} ${action}`
      switch (roadmapCall) {
        case "GET items":
          if (!UUID.test(roadmapId)) {
            this.violations.push("the items of a roadmap id that is no UUID")
            return refusal(422, "request.invalid")
          }
          return this.read(request, session, tenantSlug, () =>
            this.listItems(tenantSlug, roadmapId),
          )
        case "POST publish":
        case "POST unpublish":
          return this.setPublished(
            request,
            session,
            tenantSlug,
            roadmapId,
            action === "publish",
          )
        case "PUT scratch":
          return this.putScratch(request, session, tenantSlug, roadmapId)
        case "POST save":
          return this.save(request, session, tenantSlug, roadmapId, "save")
        case "POST save-and-publish":
          return this.save(
            request,
            session,
            tenantSlug,
            roadmapId,
            "save-and-publish",
          )
      }
    }
    const familyRoute = /^PATCH families\/([^/]+)$/.exec(call)
    if (familyRoute) {
      const [, familyId = ""] = familyRoute
      return this.changeFamily(
        request,
        session,
        tenantSlug,
        decodeURIComponent(familyId),
      )
    }
    switch (call) {
      case "GET roadmaps":
        return this.read(request, session, tenantSlug, (reader) =>
          zRoadmapsResponse.parse({
            roadmaps: [...(this.roadmaps.get(tenantSlug) ?? [])]
              .sort((a, b) => (a.slug < b.slug ? -1 : 1))
              .map((roadmap) => this.seenBy(roadmap, reader)),
          }),
        )
      case "GET families":
        return this.read(request, session, tenantSlug, () =>
          zFamiliesResponse.parse({
            families: this.families.get(tenantSlug) ?? [],
          }),
        )
      case "GET categories":
        return this.read(request, session, tenantSlug, () =>
          zCategoriesResponse.parse({
            categories: this.categories.get(tenantSlug) ?? [],
          }),
        )
      case "GET organisations":
        return this.read(request, session, tenantSlug, () =>
          zOrganisationsResponse.parse({
            organisations: this.organisations.get(tenantSlug) ?? [],
          }),
        )
      case "POST roadmaps":
        return this.createRoadmap(request, session, tenantSlug)
      case "POST families":
        return this.addFamily(request, session, tenantSlug)
      case "POST tags":
        return this.matchOrAddTag(request, session, tenantSlug)
    }
    this.violations.push(`${method} ${path}: not a route this fake serves`)
    return refusal(404, "request.not_found")
  }

  /**
   * Takes the roadmap at `slug` from whoever signs in, as an Admin unassigns a Product
   * Lead: a role without `roadmaps:edit-any` may then only read it (ADR-019, STY-139).
   */
  readOnly(slug: string, tenantSlug = "dhcw"): void {
    const roadmap = this.roadmapAt(slug, tenantSlug)
    this.assignees.delete(roadmap.id)
    this.roadmaps.set(
      tenantSlug,
      (this.roadmaps.get(tenantSlug) ?? []).map((roadmap) =>
        roadmap.slug === slug
          ? { ...roadmap, canEdit: false, canPublish: false }
          : roadmap,
      ),
    )
  }

  /** The tenant's roadmap with `slug`, which a test names it by. */
  roadmapAt(slug: string, tenantSlug = "dhcw"): RoadmapResponse {
    const roadmap = (this.roadmaps.get(tenantSlug) ?? []).find(
      (each) => each.slug === slug,
    )
    if (!roadmap) throw new Error(`No roadmap at ${slug} in ${tenantSlug}`)
    return roadmap
  }

  /**
   * A write's media type, refused `request.unsupported_media_type` before anything else,
   * as `enforce_json_media_type` refuses it: a route that takes a body needs JSON; a
   * bodyless one (publish, unpublish) takes no type and no body, or JSON. The editor
   * sends each so, so anything else is also a violation.
   */
  private mediaRefusal(
    request: FakeRequest,
    takesBody: boolean,
  ): FakeAnswer | null {
    const contentType = request.header("content-type")
    const bytes = request.body?.length ?? 0
    const json = mediaOf(contentType) === "application/json"
    if (takesBody ? json : contentType === null && bytes === 0) return null
    this.violations.push(
      `${request.method} ${request.path} sent type ${contentType ?? "none"}, body ${String(bytes)} bytes`,
    )
    const refused = takesBody || (contentType === null ? bytes > 0 : !json)
    return refused ? refusal(415, "request.unsupported_media_type") : null
  }

  /**
   * A signed-in GET, which asserts no person (STY-107 D4), to a member of the tenant:
   * `answer`'s, or `null` when it finds nothing.
   */
  private read(
    request: FakeRequest,
    session: FakeSession | null,
    tenantSlug: string,
    answer: (reader: Caller) => unknown,
  ): FakeAnswer {
    if (request.header(PERSON_HEADER) !== null) {
      this.violations.push("a GET asserted a person")
    }
    if (!session) return refusal(401, "auth.unauthenticated")
    const membership = membershipOf(session, tenantSlug)
    if (!membership) {
      this.violations.push(`a read from a tenant not held: ${tenantSlug}`)
      return refusal(404, "request.not_found")
    }
    const json = answer({
      personId: session.personId,
      permissions: membership.permissions,
    })
    return json === null ? refusal(404, "request.not_found") : ok(json)
  }

  /**
   * A roadmap's items (STY-137), at the roadmap's revision, in page order: by placement,
   * then position. A roadmap the tenant doesn't list, another tenant's included, is
   * `request.not_found`.
   */
  private listItems(tenantSlug: string, roadmapId: string): unknown {
    const roadmap = this.roadmapOf(tenantSlug, roadmapId)
    if (!roadmap) return null
    return zRoadmapItemsResponse.parse({
      items: this.itemsOf(roadmapId),
      revision: roadmap.revision,
    })
  }

  /** The roadmap's items in page order, checked to be numbered as the database numbers them. */
  private itemsOf(roadmapId: string): RoadmapItemResponse[] {
    const items = [...(this.items.get(roadmapId) ?? [])].sort(
      (a, b) =>
        placementIndex(a.placement) - placementIndex(b.placement) ||
        a.position - b.position,
    )
    for (const placement of PLACEMENTS) {
      const positions = items
        .filter((each) => each.placement === placement)
        .map(({ position }) => position)
      if (positions.some((position, i) => position !== i + 1)) {
        throw new Error(
          `The ${placement} items of ${roadmapId} are not numbered from 1: ${positions.join(", ")}`,
        )
      }
    }
    return items.map((each) => ({
      ...each,
      tags: byTagName(each.tags),
      organisationIds: [...each.organisationIds].sort(),
    }))
  }

  /**
   * A signed-in write's caller, in the API's order: the session; the person it asserts,
   * a violation when none and `auth.person_mismatch` when another; then the tenant, held;
   * and `permission`, when the route needs one. `FakeAnswer`, refused, otherwise.
   */
  private caller(
    request: FakeRequest,
    session: FakeSession | null,
    tenantSlug: string,
    permission?: string,
  ): Caller | FakeAnswer {
    if (!session) return refusal(401, "auth.unauthenticated")
    const asserted = request.header(PERSON_HEADER)
    if (asserted === null) {
      this.violations.push("a signed-in call asserted no person")
    }
    if (asserted !== session.personId) {
      return refusal(409, "auth.person_mismatch")
    }
    const membership = membershipOf(session, tenantSlug)
    if (!membership) {
      this.violations.push(`a write to a tenant not held: ${tenantSlug}`)
      return refusal(404, "request.not_found")
    }
    if (permission && !membership.permissions.includes(permission)) {
      return refusal(403, "authz.forbidden")
    }
    return { personId: session.personId, permissions: membership.permissions }
  }

  /**
   * The body the request sent: read as the route's model reads it (`read`, which may
   * refuse it first), parsed by `schema`, with no field it doesn't declare
   * (`extra_forbidden`); and with `keyed`, an `Idempotency-Key` that is a UUID.
   * `FakeAnswer`, refused as the API's request models refuse it, and a violation,
   * otherwise.
   */
  private body<T>(
    request: FakeRequest,
    schema: {
      safeParse: (data: unknown) => { success: boolean; data?: T }
    },
    route: string,
    {
      keyed = true,
      read: reading = (sent: unknown): Read => ({ sent }),
    }: { keyed?: boolean; read?: (sent: unknown) => Read } = {},
  ): { body: T; sent: unknown; key: string } | FakeAnswer {
    const sent = parseJson(request.body)
    const read = reading(sent)
    const body = schema.safeParse("sent" in read ? read.sent : undefined)
    const key = request.header("idempotency-key") ?? ""
    if (
      "fault" in read ||
      !body.success ||
      !declares(body.data, sent) ||
      (keyed && !UUID.test(key))
    ) {
      this.violations.push(`${route} sent ${String(request.body)}, key ${key}`)
      return refusal(422, "request.invalid")
    }
    return { body: body.data as T, sent, key }
  }

  private roadmapOf(
    tenantSlug: string,
    roadmapId: string,
  ): RoadmapResponse | undefined {
    return (this.roadmaps.get(tenantSlug) ?? []).find(
      ({ id }) => id === roadmapId,
    )
  }

  /**
   * The roadmap as `caller` sees it (`edit_rights.py`): editable with
   * `roadmaps:edit-any`, or with `roadmaps:edit` and its assignment to them; publishable
   * when editable with `roadmaps:publish`.
   */
  private seenBy(roadmap: RoadmapResponse, caller: Caller): RoadmapResponse {
    const { permissions } = caller
    const assigned =
      this.assignees.get(roadmap.id)?.has(caller.personId) ?? roadmap.canEdit
    const canEdit =
      permissions.includes("roadmaps:edit-any") ||
      (permissions.includes("roadmaps:edit") && assigned)
    return {
      ...roadmap,
      canEdit,
      canPublish: canEdit && permissions.includes("roadmaps:publish"),
    }
  }

  /**
   * The roadmap a write to it names, as the API finds it: its id a UUID, else
   * `request.invalid`; among the tenant's that are not retired, else
   * `request.not_found`; then the caller's right to edit it (`refuse_unless_editable`),
   * else `authz.forbidden` (STY-141 D3).
   */
  private editable(
    tenantSlug: string,
    roadmapId: string,
    caller: Caller,
    route: string,
  ): RoadmapResponse | FakeAnswer {
    if (!UUID.test(roadmapId)) {
      this.violations.push(`${route} of a roadmap id that is no UUID`)
      return refusal(422, "request.invalid")
    }
    const roadmap = this.roadmapOf(tenantSlug, roadmapId)
    if (!roadmap) return refusal(404, "request.not_found")
    if (!this.seenBy(roadmap, caller).canEdit) {
      return refusal(403, "authz.forbidden")
    }
    return roadmap
  }

  /**
   * The write kept under `key` in the tenant, `undefined` with none; `null`, a
   * violation, when it was kept for another call or person, which the API answers
   * `request.idempotency_conflict` (`open_change_set_internal`).
   */
  private keptUnder(
    tenantSlug: string,
    key: string,
    call: string,
    caller: Caller,
  ): KeptWrite | undefined | null {
    const kept = this.keys.get(`${tenantSlug} ${key}`)
    if (kept && (kept.call !== call || kept.personId !== caller.personId)) {
      this.violations.push(`a key sent again for another write: ${call}`)
      return null
    }
    return kept
  }

  /** Keeps `key` in the tenant for the write just made. */
  private keep(
    tenantSlug: string,
    key: string,
    call: string,
    caller: Caller,
    published = false,
  ): void {
    this.keys.set(`${tenantSlug} ${key}`, {
      call,
      personId: caller.personId,
      published,
    })
  }

  /** Replaces the tenant's roadmap with `roadmap`, as written. */
  private write(tenantSlug: string, roadmap: RoadmapResponse): void {
    this.roadmaps.set(
      tenantSlug,
      (this.roadmaps.get(tenantSlug) ?? []).map((each) =>
        each.id === roadmap.id ? roadmap : each,
      ),
    )
  }

  /**
   * A new roadmap (STY-128), to a member whose role holds `roadmaps:create`, under an
   * id that is a UUIDv7. A key sent again for the same request by the same person
   * answers the roadmap as it is now; then a family or category not listed is
   * `roadmap.choice_not_listed`, an id another roadmap holds
   * `request.idempotency_conflict` and its short name's address taken
   * `roadmap.short_name_taken`; otherwise it joins the tenant's roadmaps, not published,
   * assigned to its creator when their role holds `roadmaps:edit`.
   */
  private createRoadmap(
    request: FakeRequest,
    session: FakeSession | null,
    tenantSlug: string,
  ): FakeAnswer {
    const caller = this.caller(request, session, tenantSlug, "roadmaps:create")
    if (!isCaller(caller)) return caller
    const sent = this.body(request, zCreateRoadmapRequest, "a new roadmap")
    if (!("body" in sent)) return sent
    const { id, shortName, title, familyId, categoryId, productLead } =
      sent.body
    if (!UUID7.test(id)) {
      this.violations.push(`a roadmap id that is no UUIDv7: ${id}`)
      return refusal(422, "request.invalid")
    }
    const call = callOf(request, sent.body)
    const kept = this.keptUnder(tenantSlug, sent.key, call, caller)
    if (kept === null) return refusal(409, "request.idempotency_conflict")
    const roadmaps = this.roadmaps.get(tenantSlug) ?? []
    const held = roadmaps.find((each) => each.id === id)
    if (kept) {
      return held
        ? ok(zRoadmapResponse.parse(this.seenBy(held, caller)), 201)
        : refusal(404, "request.not_found")
    }
    const family = (this.families.get(tenantSlug) ?? []).find(
      (each) => each.id === familyId,
    )
    const category = (this.categories.get(tenantSlug) ?? []).find(
      (each) => each.id === categoryId,
    )
    const fields = [
      ...(familyId && !family ? ["familyId"] : []),
      ...(categoryId && !category ? ["categoryId"] : []),
    ]
    if (fields.length > 0) {
      return refusal(409, "roadmap.choice_not_listed", { fields, items: [] })
    }
    if (held) return refusal(409, "request.idempotency_conflict")
    const slug = slugOf(shortName)
    if (roadmaps.some((each) => each.slug === slug)) {
      return refusal(409, "roadmap.short_name_taken")
    }
    const created = zRoadmapResponse.parse(
      listed({
        id,
        slug,
        shortName,
        title: { en: title.en, cy: title.cy ?? null },
        published: false,
        family: family ?? null,
        category: category ?? null,
        productLead: productLead ?? null,
        canEdit: false,
      }),
    )
    this.assignees.set(
      id,
      new Set(
        caller.permissions.includes("roadmaps:edit") ? [caller.personId] : [],
      ),
    )
    this.roadmaps.set(tenantSlug, [...roadmaps, created])
    this.keep(tenantSlug, sent.key, call, caller)
    return ok(zRoadmapResponse.parse(this.seenBy(created, caller)), 201)
  }

  /**
   * A roadmap published or unpublished, its state alone (STY-141), in the API's order:
   * a bodyless request, as the route's media-type guard allows; the session and person;
   * the tenant; the role's `roadmaps:publish`; an `Idempotency-Key` and a roadmap id that
   * are UUIDs; the roadmap, among the tenant's that are not retired; then the caller's
   * right to edit it. A key sent again for the same write by the same person answers the
   * roadmap as it is now, and one taken for another is `request.idempotency_conflict`. A
   * roadmap already as
   * asked, published at its latest snapshot, is answered as it is, its revision kept and
   * no key taken; otherwise its state changes and its revision moves on.
   */
  private setPublished(
    request: FakeRequest,
    session: FakeSession | null,
    tenantSlug: string,
    roadmapId: string,
    published: boolean,
  ): FakeAnswer {
    const caller = this.caller(request, session, tenantSlug, "roadmaps:publish")
    if (!isCaller(caller)) return caller
    const key = request.header("idempotency-key")
    if (key === null || !UUID.test(key)) {
      this.violations.push(`a publish or unpublish keyed ${String(key)}`)
      return refusal(422, "request.invalid")
    }
    const roadmap = this.editable(tenantSlug, roadmapId, caller, "a publish")
    if (!isRoadmap(roadmap)) return roadmap
    const call = `${published ? "publish" : "unpublish"} ${roadmapId}`
    const kept = this.keptUnder(tenantSlug, key, call, caller)
    if (kept === null) return refusal(409, "request.idempotency_conflict")
    const asAsked = published
      ? roadmap.published && !this.olderPublications.has(roadmapId)
      : !roadmap.published
    if (kept || asAsked) {
      return ok(zRoadmapResponse.parse(this.seenBy(roadmap, caller)))
    }
    const written = zRoadmapResponse.parse({
      ...roadmap,
      published,
      revision: roadmap.revision + 1,
    })
    this.olderPublications.delete(roadmapId)
    this.write(tenantSlug, written)
    this.keep(tenantSlug, key, call, caller, published)
    return ok(zRoadmapResponse.parse(this.seenBy(written, caller)))
  }

  /**
   * The caller's scratch of a roadmap (STY-153), to any member who may edit it: a body
   * the contract and `scratchFault` allow, kept as the API keeps it (`keptScratch`) in
   * place of any they kept, with no key and no version to match. Each write answers a
   * fresh `version`.
   */
  private putScratch(
    request: FakeRequest,
    session: FakeSession | null,
    tenantSlug: string,
    roadmapId: string,
  ): FakeAnswer {
    const caller = this.caller(request, session, tenantSlug)
    if (!isCaller(caller)) return caller
    if (request.header("idempotency-key") !== null) {
      this.violations.push("a scratch write sent an Idempotency-Key")
    }
    const sent = this.body(request, zPutRoadmapScratchRequest, "a scratch", {
      keyed: false,
      read: readScratch,
    })
    if (!("body" in sent)) return sent
    const fault = scratchFault(sent.body)
    if (fault) {
      this.violations.push(`a scratch the API refuses: ${fault}`)
      return refusal(422, "request.invalid")
    }
    const roadmap = this.editable(tenantSlug, roadmapId, caller, "a scratch")
    if (!isRoadmap(roadmap)) return roadmap
    const version = crypto.randomUUID()
    this.scratches.set(scratchKey(tenantSlug, caller.personId, roadmapId), {
      version,
      changes: sent.body,
    })
    return ok(
      zRoadmapScratchResponse.parse({
        version,
        updatedAt: new Date().toISOString(),
      }),
    )
  }

  /**
   * Saves the caller's scratch of a roadmap into its draft (STY-147, STY-154), whole or
   * not at all, as `RoadmapSaveService` does: `save` to any member, republishing a
   * roadmap published as it saves with `republishIfPublished` (STY-148), and
   * `save-and-publish` to a role holding `roadmaps:publish`, publishing it whether or
   * not the save changed it. In order: the body and key; the roadmap and the caller's
   * right to edit it; a key kept already, which replays only its own call by the same
   * person and answers the roadmap as it is now; a publish the caller may not make (`authz.forbidden`); the
   * scratch at the version named (`scratch.version_conflict`); a new item's id held
   * elsewhere (`request.idempotency_conflict`); the merge (`roadmap.conflict`); and the
   * choices newly made, listed (`roadmap.choice_not_listed`). A save that writes nothing
   * keeps no key, unless it publishes.
   */
  private save(
    request: FakeRequest,
    session: FakeSession | null,
    tenantSlug: string,
    roadmapId: string,
    route: "save" | "save-and-publish",
  ): FakeAnswer {
    const caller = this.caller(
      request,
      session,
      tenantSlug,
      route === "save-and-publish" ? "roadmaps:publish" : undefined,
    )
    if (!isCaller(caller)) return caller
    const sent =
      route === "save"
        ? this.body(request, zSaveRoadmapRequest, "a save")
        : this.body(request, zSaveAndPublishRoadmapRequest, "a save")
    if (!("body" in sent)) return sent
    const { scratchVersion } = sent.body
    const mode: SaveMode =
      route === "save-and-publish"
        ? route
        : "republishIfPublished" in sent.body && sent.body.republishIfPublished
          ? "republish-if-published"
          : "save"
    const roadmap = this.editable(tenantSlug, roadmapId, caller, "a save")
    if (!isRoadmap(roadmap)) return roadmap
    const mayPublish = caller.permissions.includes("roadmaps:publish")
    const answer = (answered: RoadmapResponse) =>
      ok(zRoadmapResponse.parse(this.seenBy(answered, caller)))

    const call = `save ${roadmapId} ${mode} ${scratchVersion}`
    const kept = this.keptUnder(tenantSlug, sent.key, call, caller)
    if (kept === null) return refusal(409, "request.idempotency_conflict")
    if (kept) {
      if (kept.published && !mayPublish) return refusal(403, "authz.forbidden")
      return answer(roadmap)
    }
    const publishes =
      mode === "save-and-publish" ||
      (mode === "republish-if-published" && roadmap.published)
    if (publishes && !mayPublish) return refusal(403, "authz.forbidden")

    const scratchAt = scratchKey(tenantSlug, caller.personId, roadmapId)
    const scratch = this.scratches.get(scratchAt)
    if (scratch?.version !== scratchVersion) {
      return refusal(409, "scratch.version_conflict")
    }
    const newIds = (scratch.changes.newItems ?? []).map(({ id }) => id)
    const heldElsewhere = [...this.items].some(
      ([id, items]) =>
        id !== roadmapId && items.some((each) => newIds.includes(each.id)),
    )
    if (heldElsewhere) return refusal(409, "request.idempotency_conflict")

    const items = this.itemsOf(roadmapId)
    const outcome = mergeScratch(draftOf(roadmap, items), scratch.changes)
    if (outcome.status === "refused") {
      return refusal(409, "roadmap.conflict", conflictParams(outcome, items))
    }
    if (outcome.status === "converged") {
      this.scratches.delete(scratchAt)
      const latest = roadmap.published && !this.olderPublications.has(roadmapId)
      if (!publishes || latest) return answer(roadmap)
      const published = this.publish(tenantSlug, roadmap)
      this.keep(tenantSlug, sent.key, call, caller, true)
      return answer(published)
    }
    const unlisted = this.unlisted(tenantSlug, items, outcome)
    if (unlisted) return refusal(409, "roadmap.choice_not_listed", unlisted)

    const saved = this.applyWrites(tenantSlug, roadmap, items, outcome)
    const answered = publishes
      ? this.publish(tenantSlug, saved)
      : this.savedOnly(tenantSlug, saved)
    this.scratches.delete(scratchAt)
    this.keep(tenantSlug, sent.key, call, caller, publishes)
    return answer(answered)
  }

  /** The roadmap saved, its publication, if any, now of an older snapshot. */
  private savedOnly(
    tenantSlug: string,
    roadmap: RoadmapResponse,
  ): RoadmapResponse {
    if (roadmap.published) this.olderPublications.add(roadmap.id)
    this.write(tenantSlug, roadmap)
    return zRoadmapResponse.parse(roadmap)
  }

  /** The roadmap published at its latest snapshot, in a change set of its own. */
  private publish(
    tenantSlug: string,
    roadmap: RoadmapResponse,
  ): RoadmapResponse {
    const published = zRoadmapResponse.parse({
      ...roadmap,
      published: true,
      revision: roadmap.revision + 1,
    })
    this.olderPublications.delete(roadmap.id)
    this.write(tenantSlug, published)
    return published
  }

  /**
   * The choices a merge newly makes that the tenant doesn't list, as
   * `roadmap.choice_not_listed` names them (STY-147 D4), or `null` with none: a family
   * or category written; a tag or organisation added to an item; and every one a new
   * item names. One an item holds already, retired or not, is kept.
   */
  private unlisted(
    tenantSlug: string,
    items: readonly RoadmapItemResponse[],
    writes: MergeWrites,
  ): Record<string, unknown> | null {
    const listedIds = (entries: readonly { id: string }[] | undefined) =>
      new Set((entries ?? []).map(({ id }) => id))
    const families = listedIds(this.families.get(tenantSlug))
    const categories = listedIds(this.categories.get(tenantSlug))
    const organisations = listedIds(this.organisations.get(tenantSlug))
    const tags = listedIds(
      (this.tags.get(tenantSlug) ?? []).filter(({ retired }) => !retired),
    )
    const fields = writes.roadmap.flatMap(({ field, value }) =>
      (field === "familyId" &&
        typeof value === "string" &&
        !families.has(value)) ||
      (field === "categoryId" &&
        typeof value === "string" &&
        !categories.has(value))
        ? [field]
        : [],
    )
    // Each list's entries added per item, as `_link_changes` finds them: the items
    // written, then the new ones; the items named, those gaining a tag first.
    const tagsAdded = linksAdded(items, writes, "tagIds", (each) =>
      each.tags.map(({ id }) => id),
    )
    const organisationsAdded = linksAdded(
      items,
      writes,
      "organisationIds",
      (each) => each.organisationIds,
    )
    const itemIds = new Set([...tagsAdded.keys(), ...organisationsAdded.keys()])
    const unlistedItems = [...itemIds].flatMap((itemId) => {
      const tagIds = [...(tagsAdded.get(itemId) ?? [])]
        .filter((id) => !tags.has(id))
        .sort()
      const organisationIds = [...(organisationsAdded.get(itemId) ?? [])]
        .filter((id) => !organisations.has(id))
        .sort()
      return tagIds.length + organisationIds.length > 0
        ? [{ itemId, tagIds, organisationIds }]
        : []
    })
    return fields.length + unlistedItems.length > 0
      ? { fields, items: unlistedItems }
      : null
  }

  /**
   * The roadmap and its items with a merge's writes made, as a save makes them: each
   * field written in English, its Welsh kept, but cleared with an optional field cleared
   * (STY-147 D4); items removed; new items added in English alone; each placement whose
   * items change numbered from 1 in its new order; and the revision moved on.
   */
  private applyWrites(
    tenantSlug: string,
    roadmap: RoadmapResponse,
    items: readonly RoadmapItemResponse[],
    writes: MergeWrites,
  ): RoadmapResponse {
    let saved: RoadmapResponse = { ...roadmap, revision: roadmap.revision + 1 }
    for (const { field, value } of writes.roadmap) {
      saved = this.withRoadmapField(tenantSlug, saved, field, value)
    }

    const removed = new Set(writes.removals)
    const written = new Map(
      items
        .filter(({ id }) => !removed.has(id))
        .map((each) => [each.id, { ...each }]),
    )
    for (const { itemId, field, value } of writes.items) {
      const held = written.get(itemId)
      if (held)
        written.set(itemId, this.withItemField(tenantSlug, held, field, value))
    }
    for (const newItem of writes.newItems) {
      const english = (value: string | null | undefined) =>
        value ? { en: value, cy: null } : null
      written.set(newItem.id, {
        id: newItem.id,
        placement: newItem.placement,
        position: 0,
        title: { en: newItem.title, cy: null },
        description: english(newItem.description),
        expectedOutcome: english(newItem.expectedOutcome),
        phase: english(newItem.phase),
        details: english(newItem.details),
        tags: (newItem.tagIds ?? []).map((id) => this.tagOf(tenantSlug, id)),
        organisationIds: [...(newItem.organisationIds ?? [])],
      })
    }
    for (const { placement, items: ordered } of writes.placements) {
      ordered.forEach((itemId, i) => {
        const held = written.get(itemId)
        if (held) written.set(itemId, { ...held, placement, position: i + 1 })
      })
    }
    // A placement an item left, or one with an item removed, is numbered again in order.
    for (const placement of PLACEMENTS) {
      if (writes.placements.some((each) => each.placement === placement)) {
        continue
      }
      const kept = [...written.values()]
        .filter((each) => each.placement === placement)
        .sort((a, b) => a.position - b.position)
      kept.forEach((each, i) =>
        written.set(each.id, { ...each, position: i + 1 }),
      )
    }
    this.items.set(roadmap.id, [...written.values()])
    return zRoadmapResponse.parse(saved)
  }

  private withRoadmapField(
    tenantSlug: string,
    roadmap: RoadmapResponse,
    field: keyof Draft["roadmap"],
    value: FieldValue,
  ): RoadmapResponse {
    const text = typeof value === "string" ? value : null
    switch (field) {
      case "title":
        return { ...roadmap, title: { ...roadmap.title, en: text ?? "" } }
      case "productLead":
        return { ...roadmap, productLead: text }
      case "lastUpdated":
        return { ...roadmap, lastUpdated: text }
      case "familyId":
        return {
          ...roadmap,
          family:
            (this.families.get(tenantSlug) ?? []).find(
              ({ id }) => id === text,
            ) ?? null,
        }
      case "categoryId":
        return {
          ...roadmap,
          category:
            (this.categories.get(tenantSlug) ?? []).find(
              ({ id }) => id === text,
            ) ?? null,
        }
      default:
        return { ...roadmap, [field]: withEnglish(roadmap[field], text) }
    }
  }

  private withItemField(
    tenantSlug: string,
    held: RoadmapItemResponse,
    field: keyof ItemContent,
    value: FieldValue,
  ): RoadmapItemResponse {
    if (field === "tagIds") {
      const ids = isIdSet(value) ? value : []
      return {
        ...held,
        tags: ids.map((id) => this.tagOf(tenantSlug, id, held)),
      }
    }
    if (field === "organisationIds") {
      return { ...held, organisationIds: isIdSet(value) ? [...value] : [] }
    }
    const text = typeof value === "string" ? value : null
    if (field === "placement") return { ...held, placement: text ?? "" }
    if (field === "title") {
      return { ...held, title: { ...held.title, en: text ?? "" } }
    }
    return { ...held, [field]: withEnglish(held[field], text) }
  }

  /** The tenant's tag by its id, or the one `held` keeps by it, retired since. */
  private tagOf(
    tenantSlug: string,
    id: string,
    held?: RoadmapItemResponse,
  ): RoadmapTagResponse {
    const tag =
      (this.tags.get(tenantSlug) ?? []).find((each) => each.id === id) ??
      held?.tags.find((each) => each.id === id)
    if (!tag) throw new Error(`No tag ${id} in ${tenantSlug}`)
    return { id: tag.id, name: tag.name }
  }

  /**
   * A tag matched by its name or added (STY-144), to a member whose role holds
   * `tags:edit`, under an id that is a UUIDv7: an exact replay answers the tag it added
   * as it is now (`201`); the tenant's listed tag of the name, folded as its unique index
   * folds it, answers as it is (`200`), keeping no key; a retired one is `tag.retired`;
   * otherwise it is added (`201`). A key the tenant took for another write, or another
   * person's, is `request.idempotency_conflict`.
   */
  private matchOrAddTag(
    request: FakeRequest,
    session: FakeSession | null,
    tenantSlug: string,
  ): FakeAnswer {
    const caller = this.caller(request, session, tenantSlug, "tags:edit")
    if (!isCaller(caller)) return caller
    const sent = this.body(request, zMatchOrAddTagRequest, "a tag", {
      read: readTag,
    })
    if (!("body" in sent)) return sent
    const { id, name } = sent.body
    if (!UUID7.test(id)) {
      this.violations.push(`a tag id that is no UUIDv7: ${id}`)
      return refusal(422, "request.invalid")
    }
    const call = callOf(request, sent.body)
    const kept = this.keptUnder(tenantSlug, sent.key, call, caller)
    if (kept === null) return refusal(409, "request.idempotency_conflict")
    const tags = this.tags.get(tenantSlug) ?? []
    if (kept) {
      const added = tags.find((tag) => tag.id === id)
      return added && !added.retired
        ? ok(zRoadmapTagResponse.parse({ id, name: added.name }), 201)
        : refusal(404, "request.not_found")
    }
    const en = collapsed(name.en)
    const named = tags.find((tag) => sameName(tag.name.en, en))
    if (named?.retired) return refusal(409, "tag.retired")
    if (named) {
      return ok(zRoadmapTagResponse.parse({ id: named.id, name: named.name }))
    }
    if (tags.some((tag) => tag.id === id)) {
      return refusal(409, "request.idempotency_conflict")
    }
    const added = zRoadmapTagResponse.parse({
      id,
      name: { en, cy: name.cy ? collapsed(name.cy) : null },
    })
    this.tags.set(tenantSlug, [...tags, added])
    this.keep(tenantSlug, sent.key, call, caller)
    return ok(added, 201)
  }

  /**
   * A new family (STY-132), to a member whose role holds `lists:edit`, under a new UUIDv7
   * id. Its name in use, as the API folds names (trimmed, in any case), is
   * `family.name_taken`; otherwise it joins the tenant's families. A key sent again with
   * the same request answers the family as it is now.
   */
  private addFamily(
    request: FakeRequest,
    session: FakeSession | null,
    tenantSlug: string,
  ): FakeAnswer {
    const caller = this.caller(request, session, tenantSlug, "lists:edit")
    if (!isCaller(caller)) return caller
    const sent = this.body(request, zCreateFamilyRequest, "a lists write")
    if (!("body" in sent)) return sent
    const { id, name, colour } = sent.body
    if (!UUID7.test(id)) {
      this.violations.push(`a family id that is no UUIDv7: ${id}`)
      return refusal(422, "request.invalid")
    }
    const call = callOf(request, sent.body)
    const kept = this.keptUnder(tenantSlug, sent.key, call, caller)
    if (kept === null) return refusal(409, "request.idempotency_conflict")
    const families = this.families.get(tenantSlug) ?? []
    if (kept) {
      const found = families.find((family) => family.id === id)
      return found ? ok(found, 201) : refusal(404, "request.not_found")
    }
    if (families.some((family) => family.id === id)) {
      return refusal(409, "request.idempotency_conflict")
    }
    const en = name.en.trim()
    if (families.some((family) => sameName(family.name.en, en))) {
      return refusal(409, "family.name_taken")
    }
    const added = zRoadmapFamilyResponse.parse({
      id,
      name: { en, cy: name.cy?.trim() ?? null },
      colour,
    })
    this.families.set(tenantSlug, byName([...families, added]))
    this.keep(tenantSlug, sent.key, call, caller)
    return ok(added, 201)
  }

  /**
   * A family's new English name or colour (STY-132), to a member whose role holds
   * `lists:edit`, changing at least one field from its base. A family not listed is
   * `request.not_found`; a field changed since its base to another value is
   * `family.conflict`, naming its value now; a change already made answers the family,
   * keeping no key; a name in use by another family is `family.name_taken`. Its roadmaps
   * follow it. A key sent again with the same request answers the family as it is now.
   */
  private changeFamily(
    request: FakeRequest,
    session: FakeSession | null,
    tenantSlug: string,
    familyId: string,
  ): FakeAnswer {
    const caller = this.caller(request, session, tenantSlug, "lists:edit")
    if (!isCaller(caller)) return caller
    const sent = this.body(request, zChangeFamilyRequest, "a lists write")
    if (!("body" in sent)) return sent
    const call = callOf(request, sent.body)
    const kept = this.keptUnder(tenantSlug, sent.key, call, caller)
    if (kept === null) return refusal(409, "request.idempotency_conflict")
    // The API's own checks, which the contract can't state: a UUID, and a field at least.
    if (!UUID.test(familyId) || (!sent.body.nameEn && !sent.body.colour)) {
      this.violations.push(`family change ${familyId} ${String(request.body)}`)
      return refusal(422, "request.invalid")
    }
    const families = this.families.get(tenantSlug) ?? []
    const family = families.find(({ id }) => id === familyId)
    if (!family) return refusal(404, "request.not_found")
    if (kept) return ok(family)
    const nameEn = sent.body.nameEn && {
      base: sent.body.nameEn.base.trim(),
      value: sent.body.nameEn.value.trim(),
    }
    const { colour } = sent.body
    const conflicts = [
      ...(nameEn && ![nameEn.base, nameEn.value].includes(family.name.en)
        ? [{ field: "nameEn", current: family.name.en }]
        : []),
      ...(colour && ![colour.base, colour.value].includes(family.colour)
        ? [{ field: "colour", current: family.colour }]
        : []),
    ]
    if (conflicts.length > 0) {
      return refusal(409, "family.conflict", { conflicts })
    }
    // A change already made writes nothing and keeps no key, so a retry is judged afresh.
    if (
      (!nameEn || nameEn.value === family.name.en) &&
      (!colour || colour.value === family.colour)
    ) {
      return ok(family)
    }
    if (
      nameEn &&
      families.some(
        ({ id, name }) => id !== familyId && sameName(name.en, nameEn.value),
      )
    ) {
      return refusal(409, "family.name_taken")
    }
    const changed = zRoadmapFamilyResponse.parse({
      ...family,
      name: { ...family.name, en: nameEn?.value ?? family.name.en },
      colour: colour?.value ?? family.colour,
    })
    this.families.set(
      tenantSlug,
      byName(families.map((each) => (each.id === familyId ? changed : each))),
    )
    this.roadmaps.set(
      tenantSlug,
      (this.roadmaps.get(tenantSlug) ?? []).map((roadmap) =>
        roadmap.family?.id === familyId
          ? { ...roadmap, family: changed }
          : roadmap,
      ),
    )
    this.keep(tenantSlug, sent.key, call, caller)
    return ok(changed)
  }
}

function membershipOf(session: FakeSession, tenantSlug: string) {
  return session.memberships.find(
    (membership) => membership.tenantSlug === tenantSlug,
  )
}

function isCaller(caller: Caller | FakeAnswer): caller is Caller {
  return "personId" in caller
}

function isRoadmap(
  roadmap: RoadmapResponse | FakeAnswer,
): roadmap is RoadmapResponse {
  return "slug" in roadmap
}

function scratchKey(tenantSlug: string, personId: string, roadmapId: string) {
  return `${tenantSlug} ${personId} ${roadmapId}`
}

/**
 * Whether `parsed` declares every field `sent` holds, at every depth: a schema strips a
 * field it doesn't declare, which the API's request models refuse (`extra_forbidden`).
 */
function declares(parsed: unknown, sent: unknown): boolean {
  if (Array.isArray(sent)) {
    return (
      Array.isArray(parsed) &&
      sent.every((each, i) => declares(parsed[i], each))
    )
  }
  if (typeof sent === "object" && sent !== null) {
    if (typeof parsed !== "object" || parsed === null) return false
    return Object.entries(sent).every(
      ([field, value]) =>
        field in parsed &&
        declares((parsed as Record<string, unknown>)[field], value),
    )
  }
  return true
}

/** A content type's media type, folded as the API's guard folds it. */
function mediaOf(contentType: string | null): string | undefined {
  return contentType?.split(";", 1)[0]?.trim().toLowerCase()
}

/** A write's call as its key keeps it: the route, its target and its request. */
function callOf(request: FakeRequest, body: unknown): string {
  return `${request.method} ${request.path} ${JSON.stringify(body)}`
}

function parseJson(body: string | null): unknown {
  if (body === null || body === "") return undefined
  try {
    return JSON.parse(body)
  } catch {
    return undefined
  }
}

/** Where a placement's items come on the page, as the API lists them. */
export function placementIndex(placement: string): number {
  return (PLACEMENTS as readonly string[]).indexOf(placement)
}

/** Optional text with its English written: `null` clears it, Welsh and all. */
function withEnglish(
  held: LocalisedTextResponse | null,
  en: string | null,
): LocalisedTextResponse | null {
  return en === null ? null : { en, cy: held?.cy ?? null }
}

/** Tags as an item lists them: by English name, folded, then id (STY-155). */
function byTagName(tags: readonly RoadmapTagResponse[]): RoadmapTagResponse[] {
  const folded = (tag: RoadmapTagResponse) => tag.name.en.trim().toLowerCase()
  return [...tags].sort((a, b) =>
    folded(a) === folded(b)
      ? a.id < b.id
        ? -1
        : 1
      : folded(a) < folded(b)
        ? -1
        : 1,
  )
}

/** The draft a save merges into: the roadmap's English fields and its items' content. */
function draftOf(
  roadmap: RoadmapResponse,
  items: readonly RoadmapItemResponse[],
): Draft {
  return {
    roadmap: {
      title: roadmap.title.en,
      statusLabel: roadmap.statusLabel?.en ?? null,
      productLead: roadmap.productLead,
      vision: roadmap.vision?.en ?? null,
      serviceDescription: roadmap.serviceDescription?.en ?? null,
      familyId: roadmap.family?.id ?? null,
      categoryId: roadmap.category?.id ?? null,
      lastUpdated: roadmap.lastUpdated,
    },
    items: items.map((each) => ({
      id: each.id,
      placement: each.placement,
      title: text(each.title) ?? { en: "", cy: null },
      description: text(each.description),
      expectedOutcome: text(each.expectedOutcome),
      phase: text(each.phase),
      details: text(each.details),
      tagIds: each.tags.map(({ id }) => id),
      organisationIds: each.organisationIds,
    })),
  }
}

function text(value: LocalisedTextResponse | null): DraftText | null {
  return value ? { en: value.en, cy: value.cy } : null
}

/**
 * `roadmap.conflict`'s params (STY-147 D4, STY-154): the draft's values alone, tags as
 * entries and organisations as ids, an item removed in conflict as it is now.
 */
function conflictParams(
  refused: MergeRefused,
  items: readonly RoadmapItemResponse[],
): Record<string, unknown> {
  const held = (itemId: string) => {
    const found = items.find(({ id }) => id === itemId)
    if (!found) throw new Error(`No item ${itemId} in the draft`)
    return found
  }
  return {
    roadmapConflicts: refused.roadmapConflicts,
    itemConflicts: refused.itemConflicts.map(({ itemId, field, current }) => ({
      itemId,
      field,
      current:
        field === "tagIds"
          ? held(itemId).tags
          : field === "organisationIds"
            ? held(itemId).organisationIds
            : current,
    })),
    orderConflicts: refused.orderConflicts,
    removalConflicts: refused.removalConflicts.map((itemId) => ({
      itemId,
      current: held(itemId),
    })),
    missingItemIds: refused.missingItemIds,
  }
}

/**
 * A short name's address, as the API derives a roadmap's slug: accents folded, `a`–`z`
 * and digits kept, anything else one hyphen (the shared vectors in
 * `fixtures/short-names/vectors.json`).
 */
function slugOf(shortName: string): string {
  return shortName
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

/** Whether two names are one, as the API folds them: trimmed, in any case. */
function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

/** Families as the API lists them: by English name (STY-128). */
function byName(
  families: FamiliesResponse["families"],
): FamiliesResponse["families"] {
  return [...families].sort((a, b) => a.name.en.localeCompare(b.name.en))
}

/**
 * The entries of one list a merge's writes add to each item, by item, in the API's
 * order (`roadmap_save.py`'s `_link_changes`): each item written whose set gains one,
 * then each new item naming any.
 */
function linksAdded(
  items: readonly RoadmapItemResponse[],
  writes: MergeWrites,
  field: "tagIds" | "organisationIds",
  held: (item: RoadmapItemResponse) => readonly string[],
): Map<string, Set<string>> {
  const added = new Map<string, Set<string>>()
  for (const { itemId, field: written, value } of writes.items) {
    if (written !== field || !isIdSet(value)) continue
    const item = items.find(({ id }) => id === itemId)
    const had = new Set(item ? held(item) : [])
    const entries = new Set(value.filter((id) => !had.has(id)))
    if (entries.size > 0) added.set(itemId, entries)
  }
  for (const newItem of writes.newItems) {
    const entries = new Set(newItem[field] ?? [])
    if (entries.size > 0) added.set(newItem.id, entries)
  }
  return added
}
