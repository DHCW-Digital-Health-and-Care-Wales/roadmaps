import type { QueryClient } from "@tanstack/svelte-query"
import type { i18n } from "i18next"

import type { AppInfo } from "@/components/layout/app-info"
import type { AuthClient } from "@/domain/auth/auth-client"
import type { AssignmentsRepositoryFor } from "@/features/assignments/assignments-repository-context.svelte.ts"
import {
  currentAuthSession,
  invalidateAuthScopedQueriesOnSessionEnd,
  removeAuthScopedQueries,
} from "@/features/auth/auth-scoped-queries"
import type { MembersRepositoryFor } from "@/features/members/members-repository-context.svelte.ts"
import {
  createAppHeldState,
  discardOnSignOut,
  type HeldState,
} from "@/features/roadmaps/editing/held-state"
import type { RoadmapRepositoryFor } from "@/features/roadmaps/roadmap-repository-context.svelte.ts"
import { createI18n, resolveLanguage, syncDocumentLanguage } from "@/i18n"
import { createGoogleAuthClient } from "@/infrastructure/google-identity"
import {
  createSheetsClient,
  GoogleSheetsRoadmapRepository,
  SHEETS_SCOPE,
} from "@/infrastructure/google-sheets"
import {
  ApiMembersRepository,
  ApiRoadmapAssignmentsRepository,
  ApiRoadmapRepository,
  createApiAuthClient,
  createApiHttpClient,
  type ApiHttpClient,
} from "@/infrastructure/roadmaps-api"
import { createQueryClient } from "@/lib/query-client"

import { config as defaultConfig, type AppConfig } from "./config"

/** What the providers need: built by `composeApp()`, or by tests with fakes. */
export interface AppServices {
  readonly i18n: i18n
  readonly queryClient: QueryClient
  readonly authClient: AuthClient
  /** The roadmap repository for the tab's scope: Sheets mode's, or a tenant's. */
  readonly roadmapRepositoryFor: RoadmapRepositoryFor
  /** A tenant's members repository; none in Sheets mode or outside a tenant (STY-113 D10). */
  readonly membersRepositoryFor: MembersRepositoryFor
  /** A tenant's roadmap assignments repository; none in Sheets mode or outside a tenant (STY-168 D5). */
  readonly assignmentsRepositoryFor: AssignmentsRepositoryFor
  /** The pending edits, the write hold and what else the tab holds for its session. */
  readonly heldState: HeldState
  readonly appInfo: AppInfo
}

type SheetsConfig = Extract<AppConfig, { dataSource: "sheets" }>

interface DataSource {
  readonly authClient: AuthClient & { readonly dispose: () => void }
  readonly roadmapRepositoryFor: RoadmapRepositoryFor
  readonly membersRepositoryFor: MembersRepositoryFor
  readonly assignmentsRepositoryFor: AssignmentsRepositoryFor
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
  // One spreadsheet, whatever the scope: Sheets mode has no tenants, members nor
  // assignments.
  return {
    authClient,
    roadmapRepositoryFor: () => roadmapRepository,
    membersRepositoryFor: () => null,
    assignmentsRepositoryFor: () => null,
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

/** Each tenant's roadmap repository (`perTenant`). */
export function apiRoadmapRepositoryFor(
  http: ApiHttpClient,
): RoadmapRepositoryFor {
  return perTenant(
    (tenantSlug) => new ApiRoadmapRepository({ http, tenantSlug }),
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

/**
 * The API on the editor's own origin (ADR-018, ADR-020), with repositories per tenant:
 * one reads and writes the tenant's roadmaps, families, categories and organisations,
 * one its members, and one reads its roadmap assignments.
 * The HTTP client asserts the person the auth client last confirmed, reports each
 * signed-in call as activity, and signs the tab out when the API finds
 * another person's session (D8). When the tab's session ends, it lets go of what it held
 * for it, unsent (STY-109 D10).
 */
function composeApi(
  queryClient: QueryClient,
  heldState: HeldState,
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
  const authClient = createApiAuthClient({
    http,
    // Data fetched with the session must not outlive it, nor reach another person, and
    // nor must the changes held for it.
    onSignOut: () => {
      removeAuthScopedQueries(queryClient)
      discardOnSignOut(heldState, authClient.getSnapshot())
    },
  })
  return {
    authClient,
    roadmapRepositoryFor: apiRoadmapRepositoryFor(http),
    membersRepositoryFor: apiMembersRepositoryFor(http),
    assignmentsRepositoryFor: apiAssignmentsRepositoryFor(http),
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
  const heldState = createAppHeldState(queryClient)
  const {
    authClient,
    roadmapRepositoryFor,
    membersRepositoryFor,
    assignmentsRepositoryFor,
  } =
    config.dataSource === "api"
      ? composeApi(queryClient, heldState)
      : composeSheets(config, queryClient)
  invalidateAuthScopedQueriesOnSessionEnd(authClient, queryClient)
  import.meta.hot?.dispose(() => {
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
    membersRepositoryFor,
    assignmentsRepositoryFor,
    heldState,
    appInfo,
  }
}
