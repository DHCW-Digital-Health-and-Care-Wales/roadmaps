import type { QueryClient } from "@tanstack/react-query"

import type { AuthClient } from "@/domain/auth/auth-client"
import type { OrganisationItemsRepositoryFor } from "@/domain/roadmap/organisation-items-repository"
import type { RoadmapScratchRepositoryFor } from "@/domain/roadmap/roadmap-scratch-repository"
import type { RoadmapSnapshotsRepositoryFor } from "@/domain/roadmap/roadmap-snapshots-repository"
import type { TenantListsAdminRepositoryFor } from "@/domain/roadmap/tenant-lists-admin-repository"
import {
  currentAuthSession,
  invalidateAuthScopedQueriesOnSessionEnd,
  removeAuthScopedQueries,
} from "@/features/auth/auth-scoped-queries"
import {
  createAppHeldState,
  discardOnSignOut,
  type HeldState,
  syncScratchWithAuth,
} from "@/features/roadmaps/editing/held-state"
import type { AssignmentsRepositoryFor } from "@/features/assignments/assignments-repository-context"
import type { MembersRepositoryFor } from "@/features/members/members-repository-context"
import type { RoadmapRepositoryFor } from "@/features/roadmaps/roadmap-repository-context"
import {
  createKeptSearch,
  type KeptSearch,
} from "@/features/search/kept-search"
import { forgetLostSearches } from "@/features/search/organisation-items"
import { forgetLostRecentSearches } from "@/features/search/recent-searches"
import { createI18n, resolveLanguage, syncDocumentLanguage } from "@/i18n"
import { createGoogleAuthClient } from "@/infrastructure/google-identity"
import {
  createSheetsClient,
  GoogleSheetsRoadmapRepository,
  SHEETS_SCOPE,
} from "@/infrastructure/google-sheets"
import {
  ApiMembersRepository,
  ApiOrganisationItemsRepository,
  ApiRoadmapAssignmentsRepository,
  ApiRoadmapRepository,
  ApiRoadmapScratchRepository,
  ApiRoadmapSnapshotsRepository,
  ApiTenantListsAdminRepository,
  createApiAuthClient,
  createApiHttpClient,
  createRoadmapItemsRevisionStore,
  type ApiHttpClient,
  type RoadmapItemsRevisionStore,
} from "@/infrastructure/roadmaps-api"
import { createQueryClient } from "@/lib/query-client"

import { config as defaultConfig, type AppConfig } from "./config"
import type { AppServices } from "./providers"

type SheetsConfig = Extract<AppConfig, { dataSource: "sheets" }>

interface DataSource {
  readonly authClient: AuthClient & { readonly dispose: () => void }
  readonly roadmapRepositoryFor: RoadmapRepositoryFor
  readonly scratchRepositoryFor: RoadmapScratchRepositoryFor
  readonly snapshotsRepositoryFor: RoadmapSnapshotsRepositoryFor
  readonly listsAdminRepositoryFor: TenantListsAdminRepositoryFor
  readonly membersRepositoryFor: MembersRepositoryFor
  readonly assignmentsRepositoryFor: AssignmentsRepositoryFor
  readonly organisationItemsRepositoryFor: OrganisationItemsRepositoryFor
}

/**
 * Google Sheets with Google Identity Services (ADR-003). The access token goes from the
 * auth client to the Sheets client here and nowhere else: the `AuthClient` port holds none.
 */
function composeSheets(
  config: SheetsConfig,
  queryClient: QueryClient,
): DataSource {
  const { getAccessToken, ...authClient } = createGoogleAuthClient({
    clientId: config.googleClientId,
    scopes: [SHEETS_SCOPE],
    // Data fetched with the session must not outlive it (ADR-003).
    onDisconnect: () => {
      removeAuthScopedQueries(queryClient)
    },
  })
  const roadmapRepository = new GoogleSheetsRoadmapRepository({
    client: createSheetsClient({ getAccessToken }),
    spreadsheetId: config.spreadsheetId,
  })
  // One spreadsheet, whatever the scope: Sheets mode has no tenants, scratches, members
  // nor assignments, nor a search, and its lists take no more than `RoadmapRepository`
  // offers.
  return {
    authClient,
    roadmapRepositoryFor: () => roadmapRepository,
    scratchRepositoryFor: () => null,
    snapshotsRepositoryFor: () => null,
    listsAdminRepositoryFor: () => null,
    membersRepositoryFor: () => null,
    assignmentsRepositoryFor: () => null,
    organisationItemsRepositoryFor: () => null,
  }
}

/**
 * Each tenant's repository made by `make`, the first time its scope asks, and kept, so
 * the same tenant always gives the same repository, and `null` outside any tenant
 * (STY-117 D1). A repository is bound to its tenant for good: it never reads another's.
 */
function perTenant<Repository>(
  make: (tenantSlug: string) => Repository,
): (tenantSlug: string | null) => Repository | null {
  const repositories = new Map<string, Repository>()
  return (tenantSlug) => {
    if (tenantSlug === null) return null
    let repository = repositories.get(tenantSlug)
    if (repository === undefined) {
      repository = make(tenantSlug)
      repositories.set(tenantSlug, repository)
    }
    return repository
  }
}

/**
 * Each tenant's roadmap and private scratch repositories paired over one per-tenant
 * items-revision store (`perTenant`, STY-225 S2, ADR-018), with `clearSessionCaches` to
 * drop every tenant's cached items revisions when the tab's session ends.
 */
export function apiTenantRoadmapsFor(http: ApiHttpClient): {
  readonly roadmapRepositoryFor: RoadmapRepositoryFor
  readonly scratchRepositoryFor: RoadmapScratchRepositoryFor
  readonly clearSessionCaches: () => void
} {
  const revisionStores: RoadmapItemsRevisionStore[] = []
  const tenantRoadmaps = perTenant((tenantSlug) => {
    const itemsRevisions = createRoadmapItemsRevisionStore()
    revisionStores.push(itemsRevisions)
    return {
      roadmap: new ApiRoadmapRepository({
        http,
        tenantSlug,
        itemsRevisions,
      }),
      scratch: new ApiRoadmapScratchRepository({
        http,
        tenantSlug,
        itemsRevisions,
      }),
    }
  })
  return {
    roadmapRepositoryFor: (tenantSlug) =>
      tenantRoadmaps(tenantSlug)?.roadmap ?? null,
    scratchRepositoryFor: (tenantSlug) =>
      tenantRoadmaps(tenantSlug)?.scratch ?? null,
    clearSessionCaches: () => {
      for (const revisions of revisionStores) revisions.clear()
    },
  }
}

/** Each tenant's roadmap snapshots repository (`perTenant`, STY-229 D1, STY-188 D17). */
function apiSnapshotsRepositoryFor(
  http: ApiHttpClient,
): RoadmapSnapshotsRepositoryFor {
  return perTenant(
    (tenantSlug) => new ApiRoadmapSnapshotsRepository({ http, tenantSlug }),
  )
}

/** Each tenant's lists admin repository (`perTenant`, STY-274). */
function apiListsAdminRepositoryFor(
  http: ApiHttpClient,
): TenantListsAdminRepositoryFor {
  return perTenant(
    (tenantSlug) => new ApiTenantListsAdminRepository({ http, tenantSlug }),
  )
}

/** Each tenant's members repository (`perTenant`, STY-113 D10). */
export function apiMembersRepositoryFor(
  http: ApiHttpClient,
): MembersRepositoryFor {
  return perTenant(
    (tenantSlug) => new ApiMembersRepository({ http, tenantSlug }),
  )
}

/** Each tenant's roadmap assignments repository (`perTenant`, STY-168 D5). */
function apiAssignmentsRepositoryFor(
  http: ApiHttpClient,
): AssignmentsRepositoryFor {
  return perTenant(
    (tenantSlug) => new ApiRoadmapAssignmentsRepository({ http, tenantSlug }),
  )
}

/** Each tenant's repository of all its items, for a search (`perTenant`, STY-320). */
function apiOrganisationItemsRepositoryFor(
  http: ApiHttpClient,
): OrganisationItemsRepositoryFor {
  return perTenant(
    (tenantSlug) => new ApiOrganisationItemsRepository({ http, tenantSlug }),
  )
}

/**
 * The API on the editor's own origin (ADR-018, ADR-020), with repositories per tenant:
 * one reads and writes the tenant's roadmaps, families, categories and organisations,
 * paired with one for its private scratches over a shared per-tenant items-revision
 * store, one reads what changing its shared lists affects, one its members, one reads
 * its roadmap assignments, and one all its items, for a search.
 * The HTTP client asserts the person the auth client last confirmed, reports each
 * signed-in call as activity, and signs the tab out when the API finds
 * another person's session (D8). When the tab's session ends, it lets go of what it held
 * for it, unsent, and clears every tenant's cached items revisions (STY-109 D10, STY-225).
 * As a sign-in starts, the search kept for another goes (STY-321 S4).
 */
function composeApi(
  queryClient: QueryClient,
  heldState: HeldState,
  keptSearch: KeptSearch,
): DataSource {
  // `authClient` is assigned below, before any answer arrives: the callbacks run only on
  // an answer.
  const http = createApiHttpClient({
    personId: () => authClient.personId(),
    onPersonMismatch: () => {
      authClient.notePersonMismatch()
    },
    onActivity: () => {
      authClient.noteActivity()
    },
  })
  const { roadmapRepositoryFor, scratchRepositoryFor, clearSessionCaches } =
    apiTenantRoadmapsFor(http)
  const authClient = createApiAuthClient({
    http,
    // Data fetched with the session must not outlive it, nor reach another person, and
    // nor must the changes held for it.
    onSignOut: () => {
      removeAuthScopedQueries(queryClient)
      discardOnSignOut(heldState, authClient.getSnapshot())
      clearSessionCaches()
    },
    onSignInStart: keptSearch.startSignIn,
  })
  return {
    authClient,
    roadmapRepositoryFor,
    scratchRepositoryFor,
    snapshotsRepositoryFor: apiSnapshotsRepositoryFor(http),
    listsAdminRepositoryFor: apiListsAdminRepositoryFor(http),
    membersRepositoryFor: apiMembersRepositoryFor(http),
    assignmentsRepositoryFor: apiAssignmentsRepositoryFor(http),
    organisationItemsRepositoryFor: apiOrganisationItemsRepositoryFor(http),
  }
}

/**
 * The composition root (ADR-002): the only place that picks concrete adapters, by the
 * build's data source (`VITE_DATA_SOURCE`). Call it once at startup, so Google's script
 * starts loading, or the API's session check starts, before the first click.
 */
export function composeApp(config: AppConfig = defaultConfig): AppServices {
  const i18n = createI18n({ language: resolveLanguage() })
  syncDocumentLanguage(i18n)

  const queryClient = createQueryClient({
    // A rejected session expires the session it was sent in (ADR-003, ADR-018).
    // `authClient` is assigned below, before any query can run.
    onUnauthenticated: () => {
      authClient.reportUnauthenticated()
    },
    currentSession: () => currentAuthSession(authClient),
  })
  const heldState = createAppHeldState(queryClient, {
    // Both callbacks read `scratchRepositoryFor` and `authClient` assigned immediately
    // below, before any controller is created or any request starts (STY-226).
    scratchRepositoryFor: (tenantSlug) => scratchRepositoryFor(tenantSlug),
    getAuthClient: () => authClient,
  })
  const keptSearch = createKeptSearch()
  const {
    authClient,
    roadmapRepositoryFor,
    scratchRepositoryFor,
    snapshotsRepositoryFor,
    listsAdminRepositoryFor,
    membersRepositoryFor,
    assignmentsRepositoryFor,
    organisationItemsRepositoryFor,
  } =
    config.dataSource === "api"
      ? composeApi(queryClient, heldState, keptSearch)
      : composeSheets(config, queryClient)
  invalidateAuthScopedQueriesOnSessionEnd(authClient, queryClient)
  forgetLostSearches(authClient, queryClient)
  forgetLostRecentSearches(authClient)
  keptSearch.follow(authClient)
  const unsubscribeScratchSync = syncScratchWithAuth(authClient, heldState)
  import.meta.hot?.dispose(() => {
    unsubscribeScratchSync()
    authClient.dispose()
  })

  const appInfo = {
    version: __APP_VERSION__,
    feedbackUrl: config.feedbackUrl,
    repositoryUrl: config.repositoryUrl,
  }

  return {
    i18n,
    queryClient,
    authClient,
    roadmapRepositoryFor,
    scratchRepositoryFor,
    snapshotsRepositoryFor,
    listsAdminRepositoryFor,
    membersRepositoryFor,
    assignmentsRepositoryFor,
    organisationItemsRepositoryFor,
    heldState,
    keptSearch,
    appInfo,
  }
}
