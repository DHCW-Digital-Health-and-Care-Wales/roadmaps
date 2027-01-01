import {
  zAuthProvidersResponse,
  zCategoriesResponse,
  zFamiliesResponse,
  zGetRoadmapScratchResponse,
  zInvitationLookupRequest,
  zInvitationLookupResponse,
  zInvitationsResponse,
  zMeResponse,
  zMembersResponse,
  zOrganisationsResponse,
  zRoadmapAssignmentsResponse,
  zRoadmapItemsResponse,
  zRoadmapsResponse,
  zRolesResponse,
  zSignInStartRequest,
  zSignInStartResponse,
  zTagsResponse,
  zTenantItemsResponse,
  type InvitationLookupResponse,
  type ListedInvitationResponse,
  type MeResponse,
  type RoadmapResponse,
} from "@roadmaps/api-types"
import type { BrowserContext, Route } from "@playwright/test"

import {
  assertNoPersonHeader,
  isReadRefusal,
  MINUTE,
  readRefusal,
  redirect,
  refuse,
} from "./fake-api/http"
import {
  CARYS,
  DHCW_INVITATIONS,
  DHCW_MEMBERS,
  DHCW_MEMBERSHIP,
  DHCW_ORGANISATIONS,
  DHCW_ROADMAPS,
  DHCW_ROLES,
  DHCW_TAGS,
  GARETH,
  listed,
  NHS_WALES_APP,
  NHS_WALES_APP_DRAFT_SNAPSHOT,
  NHS_WALES_APP_ITEMS,
  NIA,
  NIA_MEMBER,
  PUBLIC_HEALTH,
  PUBLIC_SERVICES,
  type FakeMember,
  type FakePerson,
} from "./fake-api/seed"
import {
  listRoadmapSnapshots,
  parseSnapshotsQuery,
  readItemHistory,
  readProductDetailsHistory,
  readRoadmapSnapshotDetail,
} from "./fake-api/snapshots"

export {
  BETHAN,
  CARYS,
  GARETH,
  type FakePerson,
  NHS_WALES_APP,
  NHS_WALES_APP_DRAFT_SNAPSHOT,
  NHS_WALES_APP_EARLIER_SNAPSHOT,
  NHS_WALES_APP_PUBLISHED_SNAPSHOT,
  NHS_WALES_APP_UNREADABLE_SNAPSHOT,
} from "./fake-api/seed"

/** The fake provider's origin: loopback http, as the local mock provider's (STY-106). */
const PROVIDER_ORIGIN = "http://127.0.0.1:9"

/** The refusals the API's callback sends back to sign-in (`STY-106` D9). */
export type Refusal =
  | "not_invited"
  | "person_disabled"
  | "entra_required"
  | "sign_in_cancelled"
  | "sign_in_failed"

/** The token of the one invitation this fake holds (`FakeApi.invite`). */
export const INVITATION_TOKEN = "fake-invitation-token-0123456789abcdefghijk"

/** The sign-in providers the API enables (STY-123): the local mock provider, as the API's own E2E setup enables. */
const PROVIDERS = zAuthProvidersResponse.parse({
  providers: [{ id: "local_mock", allowedEmailDomains: ["*.example"] }],
})

/** A session's idle limit, from each answer that sets it. */
const IDLE_MS = 60 * MINUTE

type Permissions = MeResponse["memberships"][number]["permissions"]
type ScratchOverride = "present" | "failed"

const SNAPSHOTS_LIST_ROUTE =
  /^GET \/tenants\/([^/]+)\/roadmaps\/([^/]+)\/snapshots$/
const SNAPSHOT_READ_ROUTE =
  /^GET \/tenants\/([^/]+)\/roadmaps\/([^/]+)\/snapshots\/([^/]+)$/
const ITEM_HISTORY_ROUTE =
  /^GET \/tenants\/([^/]+)\/roadmaps\/([^/]+)\/items\/([^/]+)\/history$/
const PRODUCT_HISTORY_ROUTE =
  /^GET \/tenants\/([^/]+)\/roadmaps\/([^/]+)\/product-details\/history$/
const ROADMAP_SUBRESOURCE_ROUTE =
  /^GET \/tenants\/([^/]+)\/roadmaps\/([^/]+)\/(items|scratch)$/
const TENANT_COLLECTION_ROUTE = /^GET \/tenants\/([^/]+)\/([a-z-]+)$/

/**
 * The Roadmaps API and its sign-in provider, stubbed in the browser for API mode's E2E
 * suite (STY-109 D20): the session, sign-in and its provider's callback, an invitation's
 * lookup (STY-112), and a tenant's reads, its members (STY-178) and roadmap
 * assignments (STY-180) included, for the browser, clock, refusal and read-only states
 * the real API cannot reach on cue. One per browser context, so a tab it opens shares
 * its session, as a real cookie would. Its answers pass the contract's generated schemas
 * (`@roadmaps/api-types`) before they are sent. It serves no write: the API's writes,
 * and the rules they keep, are tested against the real API (`tests/e2e/full-stack/`).
 * Any route it doesn't serve, a sign-in body outside the contract, and a GET or a
 * sign-in asserting a person, which the editor never sends (STY-107 D4), is a violation,
 * which fails the test.
 */
export class FakeApi {
  /** The person the browser's session belongs to, or `null` with none. */
  signedIn: FakePerson | null = null
  /** Who the provider signs in next. */
  nextPerson: FakePerson = CARYS
  /** A refusal the provider's callback answers with, in place of signing in. */
  nextRefusal: Refusal | null = null
  /** DHCW's roadmaps: the API's answer to a person who holds it. */
  private roadmaps: readonly RoadmapResponse[] = DHCW_ROADMAPS
  /** DHCW's members, by name. */
  private members: readonly FakeMember[] = DHCW_MEMBERS
  /** Who may lead DHCW's roadmaps, by name. */
  private leads: readonly FakePerson[] = [CARYS, GARETH]
  /** DHCW's invitations, answered only to a person who may manage members; set it to show another list. */
  invitations: ListedInvitationResponse[] = [...DHCW_INVITATIONS]
  /** The `returnPath` each sign-in started with, in order. */
  readonly returnPaths: string[] = []
  /** The pending invitation `INVITATION_TOKEN` names, or `null` for none. */
  private invitation: InvitationLookupResponse | null = null
  readonly violations: string[] = []
  private signInAt = Date.now() - 5 * MINUTE
  private readonly pending = new Map<string, string>()
  /** Sign-ins started, so each gets its own `state`. */
  private signIns = 0
  /** Extra older snapshots appended to the NHS Wales App's read-only history stub (`STY-188`). */
  private extraSnapshots = 0
  /** Items the NHS Wales App's shared draft removes besides the seed's one (`STY-304`). */
  private extraRemovals = 0
  /** Per-slug read-only stub override for `GET …/scratch` (`STY-218` S4, S8). */
  private readonly scratchOverrides = new Map<string, ScratchOverride>()
  /** Tenant-collection read dispatch table, keyed by route segment. */
  private readonly collections = new Map<
    string,
    (permissions: Permissions) => unknown
  >([
    ["roadmaps", () => zRoadmapsResponse.parse({ roadmaps: this.roadmaps })],
    [
      "items",
      () =>
        zTenantItemsResponse.parse({
          roadmaps: this.roadmaps.map(({ id, revision }) => ({
            id,
            revision,
            items: id === NHS_WALES_APP ? NHS_WALES_APP_ITEMS : [],
          })),
        }),
    ],
    ["roadmap-assignments", (permissions) => this.assignments(permissions)],
    [
      "members",
      (permissions) => {
        const manages = permissions.includes("members:manage")
        return zMembersResponse.parse({
          members: this.members.map(({ managed, ...member }) => ({
            ...member,
            management: manages ? managed : null,
          })),
        })
      },
    ],
    [
      "invitations",
      (permissions) =>
        this.managed(permissions, () =>
          zInvitationsResponse.parse({ invitations: this.invitations }),
        ),
    ],
    [
      "roles",
      (permissions) =>
        this.managed(permissions, () =>
          zRolesResponse.parse({ roles: DHCW_ROLES }),
        ),
    ],
    [
      "families",
      () => zFamiliesResponse.parse({ families: [PUBLIC_SERVICES] }),
    ],
    [
      "categories",
      () => zCategoriesResponse.parse({ categories: [PUBLIC_HEALTH] }),
    ],
    [
      "organisations",
      () => zOrganisationsResponse.parse({ organisations: DHCW_ORGANISATIONS }),
    ],
    ["tags", () => zTagsResponse.parse({ tags: DHCW_TAGS })],
  ])

  private readonly appUrl: string

  /** `appUrl`: the app's address with its base path, where the provider sends tabs back. */
  constructor(appUrl: string) {
    this.appUrl = appUrl
  }

  /** Signs `person` in before the page loads, as a session already in the browser. */
  signIn(person: FakePerson = CARYS): void {
    this.signedIn = person
    this.signInAt = Date.now() - 5 * MINUTE
  }

  /**
   * Holds a pending invitation to DHCW under `INVITATION_TOKEN`, as the API's lookup
   * previews it (STY-112): from Gareth, as a Product Lead, signing in with the local mock
   * provider unless `overrides` say otherwise. Any other token is unavailable.
   */
  invite(overrides: Partial<InvitationLookupResponse> = {}): void {
    this.invitation = zInvitationLookupResponse.parse({
      tenant: { slug: DHCW_MEMBERSHIP.tenantSlug, name: DHCW_MEMBERSHIP.name },
      invitedByKind: "person",
      invitedByDisplayName: GARETH.displayName,
      role: { name: "Product Lead", systemKey: "product_lead" },
      provider: "local_mock",
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * MINUTE).toISOString(),
      ...overrides,
    })
  }

  async install(context: BrowserContext): Promise<void> {
    await context.route("**/api/v1/**", (route) => this.answer(route))
    await context.route(`${PROVIDER_ORIGIN}/**`, (route) =>
      this.provider(route),
    )
  }

  /**
   * Lists Nia Williams among DHCW's members and those who may be assigned, a Product
   * Lead who leads no roadmap yet (STY-182). Reads' answers only: nothing is written.
   */
  addUnassignedLead(): void {
    this.members = [...DHCW_MEMBERS, NIA_MEMBER]
    this.leads = [CARYS, GARETH, NIA]
  }

  /**
   * Lists `count` more roadmaps, untitled in Welsh, each led by Carys and titled `name`
   * and its number, as a tenant with many roadmaps answers (STY-182: more than three
   * shows `Show all`). A read's answer only: nothing is written.
   */
  moreRoadmaps(count: number, name = "Clinical service"): void {
    this.roadmaps = [
      ...this.roadmaps,
      ...Array.from({ length: count }, (_, index) => {
        const number = String(index + 1)
        return listed({
          id: `c0ffee00-0000-4000-8000-${number.padStart(12, "9")}`,
          slug: `service-${number}`,
          title: { en: `${name} ${number}`, cy: null },
        })
      }),
    ]
  }

  /**
   * Names the product family `name` in English and Welsh on the roadmaps listed in it,
   * as the list answers once an admin renames it (STY-196: a long name on a card). A
   * read's answer only: nothing is written.
   */
  familyNamed(name: string): void {
    this.roadmaps = this.roadmaps.map((roadmap) =>
      roadmap.family?.id === PUBLIC_SERVICES.id
        ? {
            ...roadmap,
            family: { ...roadmap.family, name: { en: name, cy: name } },
          }
        : roadmap,
    )
  }

  /**
   * Lists the roadmap at `slug` as one the person signed in may only read, as the API
   * answers a Viewer or a Product Lead not assigned to it (ADR-019, STY-139).
   */
  readOnly(slug: string): void {
    this.roadmaps = this.roadmaps.map((roadmap) =>
      roadmap.slug === slug
        ? { ...roadmap, canEdit: false, canPublish: false, hasScratch: false }
        : roadmap,
    )
  }

  /**
   * Lists the published roadmap at `slug` with unpublished shared-draft changes ahead of
   * its active publication (STY-228 `3A2`/`3A3`). Read-only stub: nothing is written.
   */
  draftAhead(slug: string): void {
    this.roadmaps = this.roadmaps.map((roadmap) =>
      roadmap.slug === slug && roadmap.publication !== null
        ? {
            ...roadmap,
            revision: roadmap.revision + 1,
            latestSnapshot: {
              id: NHS_WALES_APP_DRAFT_SNAPSHOT,
              revision: roadmap.revision + 1,
            },
            hasUnpublishedChanges: true,
          }
        : roadmap,
    )
  }

  /**
   * Adds `count` older snapshots to the NHS Wales App's read-only history list so
   * pagination (`Load older versions`, `STY-188` D15, `STY-251`) is reachable in API-mode tests
   * and screenshots. Read-only stub: nothing is written.
   */
  moreSnapshots(count: number): void {
    this.extraSnapshots = Math.max(0, count)
  }

  /**
   * Has the NHS Wales App's shared draft remove `count` more of the published version's
   * items (`STY-304` S2). Read-only stub: nothing is written.
   */
  moreRemovals(count: number): void {
    this.extraRemovals = count
  }

  /**
   * Answers `GET …/scratch` for `slug` with a stored private edit (and sets
   * `hasScratch: true`) so API-mode accessibility and screenshot runs can inspect
   * `PublishVersionDialog` and `UnpublishRoadmapDialog` private-edits warnings (`STY-218` S4).
   */
  withPrivateScratch(slug: string): void {
    this.scratchOverrides.set(slug, "present")
    this.roadmaps = this.roadmaps.map((roadmap) =>
      roadmap.slug === slug ? { ...roadmap, hasScratch: true } : roadmap,
    )
  }

  /**
   * Refuses `GET …/scratch` for `slug` with `503 service.unavailable` so API-mode
   * accessibility and screenshot runs can inspect the `S8` retryable warning (`STY-218` S8).
   */
  failScratchRead(slug: string): void {
    this.scratchOverrides.set(slug, "failed")
  }

  /** `/me`'s answer for `person`, as the API would give it now. */
  me(person: FakePerson): MeResponse {
    const { signInAt } = this
    return zMeResponse.parse({
      personId: person.personId,
      displayName: person.displayName,
      identities: [
        {
          id: `${person.personId.slice(0, 8)}-0000-4000-8000-000000000001`,
          provider: "local_mock",
          email: person.email,
          lastSignInAt: new Date(signInAt).toISOString(),
          linkedAt: new Date(signInAt - 100 * MINUTE).toISOString(),
        },
      ],
      memberships: person.memberships ?? [DHCW_MEMBERSHIP],
      session: {
        idleExpiresAt: new Date(Date.now() + IDLE_MS).toISOString(),
        absoluteExpiresAt: new Date(signInAt + 600 * MINUTE).toISOString(),
        signedInAt: new Date(signInAt).toISOString(),
        provider: "local_mock",
      },
    })
  }

  private answer(route: Route): Promise<void> {
    const request = route.request()
    const path = new URL(request.url()).pathname.replace(/^.*\/api\/v1/, "")
    const call = `${request.method()} ${path}`
    const handled =
      this.answerPublicRoute(route, call) ??
      this.answerSnapshotRoute(route, call) ??
      this.answerTenantResourceRoute(route, call)
    if (handled !== null) return handled
    this.violations.push(`${call}: not a route this suite fakes`)
    return refuse(route, 404, "request.not_found")
  }

  private answerPublicRoute(route: Route, call: string): Promise<void> | null {
    switch (call) {
      case "GET /me":
        return this.signedIn
          ? route.fulfill({ json: this.me(this.signedIn) })
          : refuse(route, 401, "auth.unauthenticated")
      case "GET /auth/providers":
        return this.listProviders(route)
      case "POST /auth/sign-in":
        return this.startSignIn(route)
      case "POST /invitations/lookup":
        return this.lookUpInvitation(route)
      default:
        return null
    }
  }

  private async listProviders(route: Route): Promise<void> {
    await assertNoPersonHeader(
      route.request(),
      this.violations,
      "a GET asserted a person",
    )
    return route.fulfill({ json: PROVIDERS })
  }

  private async lookUpInvitation(route: Route): Promise<void> {
    const request = route.request()
    const body = zInvitationLookupRequest.safeParse(request.postDataJSON())
    if (!body.success) {
      this.violations.push(`lookup body ${String(request.postData())}`)
      return refuse(route, 422, "request.invalid")
    }
    await assertNoPersonHeader(
      request,
      this.violations,
      "a lookup asserted a person",
    )
    return this.invitation && body.data.token === INVITATION_TOKEN
      ? route.fulfill({ json: this.invitation })
      : refuse(route, 404, "invitation.unavailable")
  }

  private async startSignIn(route: Route): Promise<void> {
    const request = route.request()
    const body = zSignInStartRequest.safeParse(request.postDataJSON())
    if (
      !body.success ||
      !PROVIDERS.providers.some(({ id }) => id === body.data.provider)
    ) {
      this.violations.push(`sign-in body ${String(request.postData())}`)
      return refuse(route, 422, "request.invalid")
    }
    await assertNoPersonHeader(
      request,
      this.violations,
      "a sign-in asserted a person",
    )
    if (body.data.purpose === "redeem") {
      this.violations.push(
        "a redeeming sign-in, which runs only in full-stack/",
      )
      return refuse(route, 422, "request.invalid")
    }
    this.signIns += 1
    const state = String(this.signIns)
    const { returnPath } = body.data
    this.pending.set(state, returnPath)
    this.returnPaths.push(returnPath)
    return route.fulfill({
      json: zSignInStartResponse.parse({
        authorizationUrl: `${PROVIDER_ORIGIN}/authorize?state=${state}`,
      }),
    })
  }

  private provider(route: Route): Promise<void> {
    const state = new URL(route.request().url()).searchParams.get("state") ?? ""
    const returnPath = this.pending.get(state)
    if (returnPath === undefined) {
      this.violations.push("the provider was reached with no sign-in started")
      return route.abort()
    }
    this.pending.delete(state)
    const refusal = this.nextRefusal
    this.nextRefusal = null
    if (refusal) {
      return redirect(route, `${this.appUrl}#/sign-in?error=${refusal}`)
    }
    this.signIn(this.nextPerson)
    const query =
      returnPath === "/" ? "" : `?returnTo=${encodeURIComponent(returnPath)}`
    return redirect(route, `${this.appUrl}#/auth/callback${query}`)
  }

  private answerSnapshotRoute(
    route: Route,
    call: string,
  ): Promise<void> | null {
    const snapshotsList = SNAPSHOTS_LIST_ROUTE.exec(call)
    if (snapshotsList) {
      const [, listSlug = "", listRoadmapId = ""] = snapshotsList
      const query = parseSnapshotsQuery(route.request().url(), this.violations)
      if (query === null) return refuse(route, 422, "request.invalid")
      const id = decodeURIComponent(listRoadmapId)
      return this.read(route, decodeURIComponent(listSlug), () =>
        listRoadmapSnapshots(this.roadmaps, this.extraSnapshots, id, query),
      )
    }
    const itemHistory = ITEM_HISTORY_ROUTE.exec(call)
    if (itemHistory) {
      const [slug = "", roadmapId = "", itemId = ""] = itemHistory
        .slice(1)
        .map(decodeURIComponent)
      const query = parseSnapshotsQuery(route.request().url(), this.violations)
      if (query === null) return refuse(route, 422, "request.invalid")
      return this.read(route, slug, () =>
        readItemHistory(
          this.roadmaps,
          this.extraSnapshots,
          roadmapId,
          itemId,
          query,
        ),
      )
    }
    const productHistory = PRODUCT_HISTORY_ROUTE.exec(call)
    if (productHistory) {
      const [slug = "", roadmapId = ""] = productHistory
        .slice(1)
        .map(decodeURIComponent)
      const query = parseSnapshotsQuery(route.request().url(), this.violations)
      if (query === null) return refuse(route, 422, "request.invalid")
      return this.read(route, slug, () =>
        readProductDetailsHistory(
          this.roadmaps,
          this.extraSnapshots,
          roadmapId,
          query,
        ),
      )
    }
    const snapshotRead = SNAPSHOT_READ_ROUTE.exec(call)
    if (snapshotRead) {
      const [, snapSlug = "", snapRoadmapId = "", snapId = ""] = snapshotRead
      const roadmapId = decodeURIComponent(snapRoadmapId)
      const snapshotId = decodeURIComponent(snapId)
      return this.read(route, decodeURIComponent(snapSlug), () =>
        readRoadmapSnapshotDetail(
          this.roadmaps,
          this.extraSnapshots,
          this.extraRemovals,
          roadmapId,
          snapshotId,
        ),
      )
    }
    return null
  }

  private answerTenantResourceRoute(
    route: Route,
    call: string,
  ): Promise<void> | null {
    const subResource = ROADMAP_SUBRESOURCE_ROUTE.exec(call)
    if (subResource) {
      const [, slug = "", roadmapId = "", kind] = subResource
      const id = decodeURIComponent(roadmapId)
      return this.read(route, decodeURIComponent(slug), () => {
        const roadmap = this.roadmaps.find((entry) => entry.id === id)
        if (!roadmap) return null
        if (kind === "scratch") return this.scratch(roadmap)
        return zRoadmapItemsResponse.parse({
          items: id === NHS_WALES_APP ? NHS_WALES_APP_ITEMS : [],
          revision: roadmap.revision,
        })
      })
    }
    const collection = TENANT_COLLECTION_ROUTE.exec(call)
    if (!collection) return null
    const [, slug = "", resource = ""] = collection
    const answer = this.collections.get(resource)
    return answer ? this.read(route, decodeURIComponent(slug), answer) : null
  }

  private scratch(roadmap: RoadmapResponse) {
    if (!roadmap.canEdit) {
      this.violations.push(
        `GET …/scratch called for read-only roadmap ${roadmap.slug}`,
      )
    }
    const override = this.scratchOverrides.get(roadmap.slug)
    if (override === "failed") {
      return readRefusal(503, "service.unavailable")
    }
    if (override === "present") {
      return privateScratchResponse(roadmap)
    }
    return zGetRoadmapScratchResponse.parse({ scratch: null })
  }

  /** Serves a member-management read only when the tenant membership grants `members:manage`. */
  private managed(permissions: Permissions, build: () => unknown) {
    if (!permissions.includes("members:manage")) {
      this.violations.push("a management read without permission")
      return null
    }
    return build()
  }

  /** Carys leads each editable roadmap, Gareth the NHS Wales App. */
  private assignments(permissions: Permissions) {
    return zRoadmapAssignmentsResponse.parse({
      assignments: [...this.roadmaps]
        .sort((a, b) => a.slug.localeCompare(b.slug))
        .flatMap((roadmap) =>
          [CARYS, GARETH]
            .filter((lead) =>
              lead === CARYS ? roadmap.canEdit : roadmap.id === NHS_WALES_APP,
            )
            .map(({ personId, displayName }) => ({
              roadmapId: roadmap.id,
              personId,
              displayName,
            })),
        ),
      assignableMembers:
        permissions.includes("assignments:manage") ||
        permissions.includes("roadmaps:edit")
          ? this.leads.map(({ personId, displayName }) => ({
              personId,
              displayName,
            }))
          : null,
    })
  }

  /**
   * A tenant's read, to a member, as a signed-in GET, which asserts no person (STY-107
   * D4): `answer`'s, given the signed-in person's permissions in `tenantSlug`, or
   * `request.not_found` when it finds nothing. Only DHCW is seeded, so a read from
   * another tenant a person holds is a violation, not DHCW's answer.
   */
  private async read(
    route: Route,
    tenantSlug: string,
    answer: (permissions: Permissions) => unknown,
  ): Promise<void> {
    await assertNoPersonHeader(
      route.request(),
      this.violations,
      "a GET asserted a person",
    )
    if (!this.signedIn) return refuse(route, 401, "auth.unauthenticated")
    const membership = this.me(this.signedIn).memberships.find(
      (entry) => entry.tenantSlug === tenantSlug,
    )
    if (!membership) {
      this.violations.push(`a read from a tenant not held: ${tenantSlug}`)
      return refuse(route, 404, "request.not_found")
    }
    if (tenantSlug !== DHCW_MEMBERSHIP.tenantSlug) {
      this.violations.push(
        `a read from a tenant this suite doesn't seed: ${tenantSlug}`,
      )
      return refuse(route, 404, "request.not_found")
    }
    const json = answer(membership.permissions)
    if (json === null) return refuse(route, 404, "request.not_found")
    if (isReadRefusal(json)) {
      return refuse(route, json.status, json.code)
    }
    return route.fulfill({ json })
  }
}

function privateScratchResponse(roadmap: RoadmapResponse) {
  return zGetRoadmapScratchResponse.parse({
    scratch: {
      version: "0190f1c2-0000-7000-8000-0000000000b1",
      baseRevision: roadmap.revision,
      updatedAt: "2026-12-18T09:30:00Z",
      payload: {
        roadmap: {
          title: null,
          statusLabel: {
            base: roadmap.statusLabel?.en ?? null,
            value: "Private draft status",
          },
          productLead: null,
          vision: null,
          serviceDescription: null,
          familyId: null,
          categoryId: null,
          lastUpdated: null,
        },
        items: [],
        newItems: [],
        orders: [],
        removals: [],
        newTags: [],
      },
      tags: [],
    },
  })
}
