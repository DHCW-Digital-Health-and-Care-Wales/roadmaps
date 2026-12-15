import { onTestFinished } from "vitest"

import type { AppServices } from "@/app/composition"
import type { AppInfo } from "@/components/layout/app-info"
import type {
  AuthMode,
  AuthState,
  SignInProviders,
} from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"
import type { AssignmentsRepositoryFor } from "@/features/assignments/assignments-repository-context.svelte.ts"
import {
  currentAuthSession,
  invalidateAuthScopedQueriesOnSessionEnd,
  removeAuthScopedQueries,
} from "@/features/auth/auth-scoped-queries"
import {
  createFakeAuthClient,
  type FakeAuthClient,
} from "@/features/auth/testing/fake-auth-client"
import type { MembersRepositoryFor } from "@/features/members/members-repository-context.svelte.ts"
import {
  createAppHeldState,
  discardOnSignOut,
  type HeldState,
} from "@/features/roadmaps/editing/held-state"
import type { RoadmapRepositoryFor } from "@/features/roadmaps/roadmap-repository-context.svelte.ts"
import {
  createInMemoryRoadmapRepository,
  type InMemoryRoadmapItems,
} from "@/features/roadmaps/testing/in-memory-roadmap-repository"
import { createI18n, type Language } from "@/i18n"
import { createQueryClient } from "@/lib/query-client"

export interface TestServicesOptions {
  /** The fake auth client's starting state. Defaults to `ready` (not connected). */
  authState?: AuthState | undefined
  /** Which mode's auth client the fake stands in for. Defaults to `sheets`. */
  authMode?: AuthMode | undefined
  /** API mode: the sign-in providers the fake's API enables. Defaults to Google alone. */
  signInProviders?: SignInProviders | undefined
  /** Roadmaps in the in-memory repository; ignored when `repository` is given. */
  roadmaps?: readonly Roadmap[] | undefined
  /** Their items, by roadmap id; ignored when `repository` is given. */
  roadmapItems?: InMemoryRoadmapItems | undefined
  /** The repository for every scope; ignored when `repositoryFor` is given. */
  repository?: RoadmapRepository | undefined
  /** The repository for each scope, as API mode's composition gives it. */
  repositoryFor?: RoadmapRepositoryFor | undefined
  /** Each tenant's members repository. Defaults to none, as Sheets mode has. */
  membersRepositoryFor?: MembersRepositoryFor | undefined
  /** Each tenant's assignments repository. Defaults to none, as Sheets mode has. */
  assignmentsRepositoryFor?: AssignmentsRepositoryFor | undefined
  /** The shell's version and feedback address. Defaults to version `test`, no address. */
  appInfo?: AppInfo | undefined
  /** Defaults to English. */
  language?: Language | undefined
}

export interface TestServices {
  readonly services: AppServices
  readonly authClient: FakeAuthClient
  readonly queryClient: ReturnType<typeof createQueryClient>
  readonly i18n: ReturnType<typeof createI18n>
  readonly heldState: HeldState
  readonly roadmapRepositoryFor: RoadmapRepositoryFor
  readonly membersRepositoryFor: MembersRepositoryFor
  readonly assignmentsRepositoryFor: AssignmentsRepositoryFor
  /** Releases query subscriptions and clears the query cache (also registered with `onTestFinished`). */
  readonly dispose: () => void
}

/**
 * The app's services with test doubles for the outside world: a fake auth client and an
 * in-memory repository. Wired like `composeApp`: a 401 expires the session, the end of a
 * session marks auth-scoped data stale, and disconnecting removes it (and, in API mode,
 * what the tab held for the session). Retries run without delay, and subscriptions and
 * cached queries are cleaned up automatically in `onTestFinished`.
 */
export function createTestServices({
  authState,
  authMode,
  signInProviders,
  roadmaps,
  roadmapItems,
  repository = createInMemoryRoadmapRepository(roadmaps, roadmapItems),
  repositoryFor = () => repository,
  membersRepositoryFor = () => null,
  assignmentsRepositoryFor = () => null,
  appInfo = { version: "test" },
  language,
}: TestServicesOptions = {}): TestServices {
  const i18n = createI18n({ language })
  const queryClient = createQueryClient({
    onUnauthenticated: () => {
      authClient.reportUnauthenticated()
    },
    currentSession: () => currentAuthSession(authClient),
  })
  const heldState = createAppHeldState(queryClient)
  const authClient = createFakeAuthClient(authState, {
    mode: authMode,
    providers: signInProviders,
    onDisconnect: () => {
      removeAuthScopedQueries(queryClient)
      // API mode lets go of what the tab held for the session (STY-109 D10).
      if (authClient.mode === "api") {
        discardOnSignOut(heldState, authClient.getSnapshot())
      }
    },
  })
  const unsubscribeQueries = invalidateAuthScopedQueriesOnSessionEnd(
    authClient,
    queryClient,
  )
  // Keep retry semantics, without waiting for the back-off.
  queryClient.setDefaultOptions({
    queries: { ...queryClient.getDefaultOptions().queries, retryDelay: 0 },
  })
  const services: AppServices = {
    i18n,
    queryClient,
    authClient,
    roadmapRepositoryFor: repositoryFor,
    membersRepositoryFor,
    assignmentsRepositoryFor,
    heldState,
    appInfo,
  }

  let disposed = false
  function dispose(): void {
    if (disposed) return
    disposed = true
    unsubscribeQueries()
    queryClient.clear()
  }
  onTestFinished(dispose)

  return {
    services,
    authClient,
    queryClient,
    i18n,
    heldState,
    roadmapRepositoryFor: repositoryFor,
    membersRepositoryFor,
    assignmentsRepositoryFor,
    dispose,
  }
}
