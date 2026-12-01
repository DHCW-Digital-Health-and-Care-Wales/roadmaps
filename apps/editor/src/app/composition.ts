import type { QueryClient } from "@tanstack/react-query"

import type { AuthClient } from "@/domain/auth/auth-client"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"
import {
  currentAuthSession,
  invalidateAuthScopedQueriesOnSessionEnd,
  removeAuthScopedQueries,
} from "@/features/auth/auth-scoped-queries"
import {
  createAppHeldState,
  discardOnSignOut,
  type HeldState,
} from "@/features/roadmaps/editing/held-state"
import type { RoadmapRepositoryFor } from "@/features/roadmaps/roadmap-repository-context"
import { createI18n, resolveLanguage, syncDocumentLanguage } from "@/i18n"
import { createGoogleAuthClient } from "@/infrastructure/google-identity"
import {
  createSheetsClient,
  GoogleSheetsRoadmapRepository,
  SHEETS_SCOPE,
} from "@/infrastructure/google-sheets"
import {
  ApiRoadmapRepository,
  createApiAuthClient,
  createApiHttpClient,
  type ApiHttpClient,
} from "@/infrastructure/roadmaps-api"
import { createQueryClient } from "@/lib/query-client"

import { config as defaultConfig, type AppConfig } from "./config"
import type { AppServices } from "./providers"

type SheetsConfig = Extract<AppConfig, { dataSource: "sheets" }>
type ApiConfig = Extract<AppConfig, { dataSource: "api" }>

interface DataSource {
  readonly authClient: AuthClient & { readonly dispose: () => void }
  readonly roadmapRepositoryFor: RoadmapRepositoryFor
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
  // One spreadsheet, whatever the scope: Sheets mode has no tenants.
  return { authClient, roadmapRepositoryFor: () => roadmapRepository }
}

/**
 * Each tenant's roadmap repository, made the first time its scope asks and kept, so the
 * same tenant always gives the same repository, and `null` outside any tenant (STY-117
 * D1). A repository is bound to its tenant for good: it never reads another's.
 */
export function apiRoadmapRepositoryFor(
  http: ApiHttpClient,
): RoadmapRepositoryFor {
  const repositories = new Map<string, RoadmapRepository>()
  return (tenantSlug) => {
    if (tenantSlug === null) return null
    let repository = repositories.get(tenantSlug)
    if (!repository) {
      repository = new ApiRoadmapRepository({ http, tenantSlug })
      repositories.set(tenantSlug, repository)
    }
    return repository
  }
}

/**
 * The API on the editor's own origin (ADR-018, ADR-020), with a repository per tenant,
 * which reads the tenant's roadmaps and stubs the rest until EPC-026 and EPC-027 serve
 * it. The HTTP client asserts the person the auth client last confirmed,
 * reports each signed-in call as activity, and signs the tab out when the API finds
 * another person's session (D8). When the tab's session ends, it lets go of what it held
 * for it, unsent (STY-109 D10).
 */
function composeApi(
  config: ApiConfig,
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
    provider: config.authProvider,
    // Data fetched with the session must not outlive it, nor reach another person, and
    // nor must the changes held for it.
    onSignOut: () => {
      removeAuthScopedQueries(queryClient)
      discardOnSignOut(heldState, authClient.getSnapshot())
    },
  })
  return { authClient, roadmapRepositoryFor: apiRoadmapRepositoryFor(http) }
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
  const { authClient, roadmapRepositoryFor } =
    config.dataSource === "api"
      ? composeApi(config, queryClient, heldState)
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
    heldState,
    appInfo,
  }
}
