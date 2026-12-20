import type {
  InvitationLookupResponse,
  ListedInvitationResponse,
  MeResponse,
  RoadmapResponse,
} from "@roadmaps/api-types"
import type { BrowserContext, Request, Route } from "@playwright/test"

import {
  assertNoPersonHeader,
  isReadRefusal,
  MINUTE,
  refuse,
} from "./fake-api/http"
import {
  readCategoriesList,
  readFamiliesList,
  readOrganisationsList,
} from "./fake-api/lists"
import {
  managesMembers,
  readInvitationsList,
  readMembersList,
  readRolesList,
} from "./fake-api/members"
import {
  CARYS,
  DHCW_INVITATIONS,
  DHCW_MEMBERS,
  DHCW_MEMBERSHIP,
  GARETH,
  NIA,
  NIA_MEMBER,
  type FakeMember,
  type FakePerson,
} from "./fake-api/people"
import {
  appendMoreRoadmaps,
  DHCW_ROADMAPS,
  markRoadmapDraftAhead,
  markRoadmapHasScratch,
  markRoadmapReadOnly,
  readRoadmapAssignments,
  readRoadmapItems,
  readRoadmapScratch,
  readRoadmapsList,
  renamePublicServicesFamily,
  type ScratchOverride,
} from "./fake-api/roadmaps"
import {
  buildMeResponse,
  buildPendingInvitation,
  listProvidersRoute,
  lookUpInvitationRoute,
  PROVIDER_ORIGIN,
  providerCallbackRoute,
  startSignInRoute,
  type Refusal,
} from "./fake-api/session"
import {
  listRoadmapSnapshots,
  parseSnapshotsQuery,
  readRoadmapSnapshotDetail,
} from "./fake-api/snapshots"

export { BETHAN, CARYS, GARETH, type FakePerson } from "./fake-api/people"
export {
  NHS_WALES_APP_DRAFT_SNAPSHOT,
  NHS_WALES_APP_EARLIER_SNAPSHOT,
  NHS_WALES_APP_PUBLISHED_SNAPSHOT,
  NHS_WALES_APP_UNREADABLE_SNAPSHOT,
} from "./fake-api/roadmaps"
export { INVITATION_TOKEN, type Refusal } from "./fake-api/session"

const SNAPSHOTS_LIST_ROUTE =
  /^GET \/tenants\/([^/]+)\/roadmaps\/([^/]+)\/snapshots$/
const SNAPSHOT_READ_ROUTE =
  /^GET \/tenants\/([^/]+)\/roadmaps\/([^/]+)\/snapshots\/([^/]+)$/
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
  /** Per-slug read-only stub override for `GET …/scratch` (`STY-218` S4, S8). */
  private readonly scratchOverrides = new Map<string, ScratchOverride>()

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
    this.invitation = buildPendingInvitation(overrides)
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
    this.roadmaps = appendMoreRoadmaps(this.roadmaps, count, name)
  }

  /**
   * Names the product family `name` in English and Welsh on the roadmaps listed in it,
   * as the list answers once an admin renames it (STY-196: a long name on a card). A
   * read's answer only: nothing is written.
   */
  familyNamed(name: string): void {
    this.roadmaps = renamePublicServicesFamily(this.roadmaps, name)
  }

  /**
   * Lists the roadmap at `slug` as one the person signed in may only read, as the API
   * answers a Viewer or a Product Lead not assigned to it (ADR-019, STY-139).
   */
  readOnly(slug: string): void {
    this.roadmaps = markRoadmapReadOnly(this.roadmaps, slug)
  }

  /**
   * Lists the published roadmap at `slug` with unpublished shared-draft changes ahead of
   * its active publication (STY-228 `3A2`/`3A3`). Read-only stub: nothing is written.
   */
  draftAhead(slug: string): void {
    this.roadmaps = markRoadmapDraftAhead(this.roadmaps, slug)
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
   * Answers `GET …/scratch` for `slug` with a stored private edit (and sets
   * `hasScratch: true`) so API-mode accessibility and screenshot runs can inspect
   * `PublishVersionDialog` and `UnpublishRoadmapDialog` private-edits warnings (`STY-218` S4).
   */
  withPrivateScratch(slug: string): void {
    this.scratchOverrides.set(slug, "present")
    this.roadmaps = markRoadmapHasScratch(this.roadmaps, slug)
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
    return buildMeResponse(person, this.signInAt, Date.now())
  }

  private answer(route: Route): Promise<void> {
    const request = route.request()
    const path = new URL(request.url()).pathname.replace(/^.*\/api\/v1/, "")
    const call = `${request.method()} ${path}`
    const handled =
      this.answerPublicRoute(route, request, call) ??
      this.answerSnapshotRoute(route, call) ??
      this.answerTenantResourceRoute(route, call)
    if (handled !== null) return handled
    this.violations.push(`${call}: not a route this suite fakes`)
    return refuse(route, 404, "request.not_found")
  }

  private answerPublicRoute(
    route: Route,
    request: Request,
    call: string,
  ): Promise<void> | null {
    switch (call) {
      case "GET /me":
        return this.signedIn
          ? route.fulfill({ json: this.me(this.signedIn) })
          : refuse(route, 401, "auth.unauthenticated")
      case "GET /auth/providers":
        return listProvidersRoute(route, this.violations)
      case "POST /auth/sign-in":
        return startSignInRoute(route, request, {
          pending: this.pending,
          returnPaths: this.returnPaths,
          nextState: () => {
            this.signIns += 1
            return String(this.signIns)
          },
          violations: this.violations,
        })
      case "POST /invitations/lookup":
        return lookUpInvitationRoute(
          route,
          request,
          this.invitation,
          this.violations,
        )
      default:
        return null
    }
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
    const snapshotRead = SNAPSHOT_READ_ROUTE.exec(call)
    if (snapshotRead) {
      const [, snapSlug = "", snapRoadmapId = "", snapId = ""] = snapshotRead
      const roadmapId = decodeURIComponent(snapRoadmapId)
      const snapshotId = decodeURIComponent(snapId)
      return this.read(route, decodeURIComponent(snapSlug), () =>
        readRoadmapSnapshotDetail(
          this.roadmaps,
          this.extraSnapshots,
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
      return this.read(route, decodeURIComponent(slug), () =>
        kind === "scratch"
          ? readRoadmapScratch(
              this.roadmaps,
              this.scratchOverrides,
              id,
              this.violations,
            )
          : readRoadmapItems(this.roadmaps, id),
      )
    }
    const collection = TENANT_COLLECTION_ROUTE.exec(call)
    if (!collection) return null
    const [, slug = "", resource = ""] = collection
    return this.answerTenantCollection(
      route,
      decodeURIComponent(slug),
      resource,
    )
  }

  private answerTenantCollection(
    route: Route,
    tenantSlug: string,
    resource: string,
  ): Promise<void> | null {
    switch (resource) {
      case "roadmaps":
        return this.read(route, tenantSlug, () =>
          readRoadmapsList(this.roadmaps),
        )
      case "roadmap-assignments":
        return this.read(route, tenantSlug, (memberships) =>
          readRoadmapAssignments(
            this.roadmaps,
            this.leads,
            memberships,
            tenantSlug,
          ),
        )
      case "members":
        return this.read(route, tenantSlug, (memberships) =>
          readMembersList(
            this.members,
            managesMembers(memberships, tenantSlug),
          ),
        )
      case "invitations":
        return this.read(route, tenantSlug, (memberships) =>
          readInvitationsList(
            this.invitations,
            managesMembers(memberships, tenantSlug),
            this.violations,
          ),
        )
      case "roles":
        return this.read(route, tenantSlug, (memberships) =>
          readRolesList(
            managesMembers(memberships, tenantSlug),
            this.violations,
          ),
        )
      case "families":
        return this.read(route, tenantSlug, readFamiliesList)
      case "categories":
        return this.read(route, tenantSlug, readCategoriesList)
      case "organisations":
        return this.read(route, tenantSlug, readOrganisationsList)
      default:
        return null
    }
  }

  /**
   * A tenant's read, to a member, as a signed-in GET, which asserts no person (STY-107
   * D4): `answer`'s, or `request.not_found` when it finds nothing. Only DHCW is seeded,
   * so a read from another tenant a person holds is a violation, not DHCW's answer.
   */
  private async read(
    route: Route,
    tenantSlug: string,
    answer: (memberships: MeResponse["memberships"]) => unknown,
  ): Promise<void> {
    await assertNoPersonHeader(
      route.request(),
      this.violations,
      "a GET asserted a person",
    )
    if (!this.signedIn) return refuse(route, 401, "auth.unauthenticated")
    const { memberships } = this.me(this.signedIn)
    const held = memberships.some(
      (membership) => membership.tenantSlug === tenantSlug,
    )
    if (!held) {
      this.violations.push(`a read from a tenant not held: ${tenantSlug}`)
      return refuse(route, 404, "request.not_found")
    }
    if (tenantSlug !== DHCW_MEMBERSHIP.tenantSlug) {
      this.violations.push(
        `a read from a tenant this suite doesn't seed: ${tenantSlug}`,
      )
      return refuse(route, 404, "request.not_found")
    }
    const json = answer(memberships)
    if (json === null) return refuse(route, 404, "request.not_found")
    if (isReadRefusal(json)) {
      return refuse(route, json.status, json.code)
    }
    return route.fulfill({ json })
  }

  private provider(route: Route): Promise<void> {
    return providerCallbackRoute(route, {
      appUrl: this.appUrl,
      pending: this.pending,
      takeRefusal: () => {
        const refusal = this.nextRefusal
        this.nextRefusal = null
        return refusal
      },
      signInNextPerson: () => {
        this.signIn(this.nextPerson)
      },
      violations: this.violations,
    })
  }
}
