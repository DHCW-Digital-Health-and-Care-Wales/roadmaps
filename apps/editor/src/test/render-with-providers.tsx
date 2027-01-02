import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
  type RouterHistory,
} from "@tanstack/react-router"
import {
  act,
  render,
  renderHook,
  type RenderHookResult,
  type RenderResult,
} from "@testing-library/react"
import type { ReactNode } from "react"

import { AppProviders, type AppServices } from "@/app/providers"
import { createAppRouter } from "@/app/router"
import type { AppInfo } from "@/components/layout/app-info"
import type {
  AuthMode,
  AuthState,
  SignInProviders,
} from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"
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
  createFakeAuthClient,
  type FakeAuthClient,
} from "@/features/auth/testing/fake-auth-client"
import {
  createAppHeldState,
  discardOnSignOut,
  type HeldState,
  syncScratchWithAuth,
} from "@/features/roadmaps/editing/held-state"
import {
  createInvitationTokenStore,
  type InvitationTokenStore,
} from "@/features/auth/invitation-token"
import type { AssignmentsRepositoryFor } from "@/features/assignments/assignments-repository-context"
import type { MembersRepositoryFor } from "@/features/members/members-repository-context"
import type { RoadmapRepositoryFor } from "@/features/roadmaps/roadmap-repository-context"
import { RoadmapScopeContext } from "@/features/roadmaps/roadmap-scope"
import {
  createInMemoryRoadmapRepository,
  type InMemoryRoadmapItems,
} from "@/features/roadmaps/testing/in-memory-roadmap-repository"
import { createKeptSearch } from "@/features/search/kept-search"
import { createI18n, type Language } from "@/i18n"
import { createQueryClient } from "@/lib/query-client"

interface TestServicesOptions {
  /** The fake auth client's starting state. Defaults to `ready` (not connected). */
  authState?: AuthState
  /** Which mode's auth client the fake stands in for. Defaults to `sheets`. */
  authMode?: AuthMode
  /** API mode: the sign-in providers the fake's API enables. Defaults to Google alone. */
  signInProviders?: SignInProviders | undefined
  /** Roadmaps in the in-memory repository; ignored when `repository` is given. */
  roadmaps?: readonly Roadmap[]
  /** Their items, by roadmap id; ignored when `repository` is given. */
  roadmapItems?: InMemoryRoadmapItems
  /** The repository for every scope; ignored when `repositoryFor` is given. */
  repository?: RoadmapRepository
  /** The repository for each scope, as API mode's composition gives it. */
  repositoryFor?: RoadmapRepositoryFor
  /** Each tenant's private scratch repository. Defaults to none, as Sheets mode has. */
  scratchRepositoryFor?: RoadmapScratchRepositoryFor
  /** Each tenant's snapshots repository. Defaults to none, as Sheets mode has. */
  snapshotsRepositoryFor?: RoadmapSnapshotsRepositoryFor
  /**
   * Each tenant's lists admin repository. Defaults to none, as Sheets mode has: a test of
   * the shared lists in API mode passes one, or runs Sheets mode's path.
   */
  listsAdminRepositoryFor?: TenantListsAdminRepositoryFor
  /** Each tenant's members repository. Defaults to none, as Sheets mode has. */
  membersRepositoryFor?: MembersRepositoryFor
  /** Each tenant's assignments repository. Defaults to none, as Sheets mode has. */
  assignmentsRepositoryFor?: AssignmentsRepositoryFor
  /** Each tenant's repository of all its items. Defaults to none, as Sheets mode has. */
  organisationItemsRepositoryFor?: OrganisationItemsRepositoryFor
  /** The shell's version and feedback address. Defaults to version `test`, no address. */
  appInfo?: AppInfo
  /** Defaults to English. */
  language?: Language
}

export interface RenderWithProvidersOptions extends TestServicesOptions {
  /** The initial route, e.g. `/roadmaps/producta`. Defaults to `/`. */
  path?: string
  /** Replaces the memory history at `path`, e.g. with `createHashHistory()`. */
  history?: RouterHistory
  /** The token an invitation link carried in (STY-112 D15). Defaults to none. */
  invitationToken?: InvitationTokenStore
}

/** The services a test renders with, and handles on the doubles among them. */
interface TestServices {
  services: AppServices
  authClient: FakeAuthClient
  queryClient: ReturnType<typeof createQueryClient>
  i18n: ReturnType<typeof createI18n>
  heldState: HeldState
}

/**
 * The app's services with test doubles for the outside world: a fake auth client and an
 * in-memory repository. Wired like `composeApp`: a 401 expires the session, the end of a
 * session marks auth-scoped data stale, and disconnecting removes it (and, in API mode,
 * what the tab held for the session). Retries run without delay.
 */
function createTestServices({
  authState,
  authMode,
  signInProviders,
  roadmaps,
  roadmapItems,
  repository = createInMemoryRoadmapRepository(roadmaps, roadmapItems),
  repositoryFor = () => repository,
  scratchRepositoryFor = () => null,
  snapshotsRepositoryFor = () => null,
  listsAdminRepositoryFor = () => null,
  membersRepositoryFor = () => null,
  assignmentsRepositoryFor = () => null,
  organisationItemsRepositoryFor = () => null,
  appInfo = { version: "test" },
  language,
}: TestServicesOptions): TestServices {
  const i18n = createI18n({ language })
  // Wired like the composition root: a 401 expires the session, disconnect drops data.
  const queryClient = createQueryClient({
    onUnauthenticated: () => {
      authClient.reportUnauthenticated()
    },
    currentSession: () => currentAuthSession(authClient),
  })
  const heldState = createAppHeldState(queryClient, {
    scratchRepositoryFor,
    getAuthClient: () => authClient,
  })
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
  invalidateAuthScopedQueriesOnSessionEnd(authClient, queryClient)
  syncScratchWithAuth(authClient, heldState)
  const keptSearch = createKeptSearch()
  keptSearch.follow(authClient)
  // Keep retry semantics, without waiting for the back-off.
  const defaults = queryClient.getDefaultOptions()
  queryClient.setDefaultOptions({
    ...defaults,
    queries: { ...defaults.queries, retryDelay: 0 },
  })
  return {
    services: {
      i18n,
      queryClient,
      authClient,
      roadmapRepositoryFor: repositoryFor,
      scratchRepositoryFor,
      snapshotsRepositoryFor,
      listsAdminRepositoryFor,
      membersRepositoryFor,
      assignmentsRepositoryFor,
      organisationItemsRepositoryFor,
      heldState,
      keptSearch,
      appInfo,
    },
    authClient,
    queryClient,
    i18n,
    heldState,
  }
}

/**
 * Renders the whole app at `path` with the real providers and routes, and the test
 * services (`createTestServices`) and memory history. Resolves once the route has
 * rendered.
 */
export async function renderWithProviders({
  path = "/",
  history = createMemoryHistory({ initialEntries: [path] }),
  invitationToken = createInvitationTokenStore(),
  ...options
}: RenderWithProvidersOptions = {}): Promise<
  RenderResult &
    Omit<TestServices, "services"> & {
      router: ReturnType<typeof createAppRouter>
    }
> {
  const { services, ...doubles } = createTestServices(options)
  const router = createAppRouter(
    {
      auth: services.authClient,
      heldState: services.heldState,
      keptSearch: services.keptSearch,
      invitationToken,
    },
    history,
  )

  await act(() => router.load())
  const result = render(
    <AppProviders services={services}>
      <RouterProvider router={router} />
    </AppProviders>,
  )
  return { ...result, ...doubles, router }
}

export interface RenderHookWithProvidersOptions extends TestServicesOptions {
  /**
   * The tab's scope (`RoadmapScopeContext`), read at each render, so a `rerender` after
   * it changes moves the hook to another tenant, as the router's root route would.
   * Defaults to none: Sheets mode's.
   */
  scope?: () => string | null
}

/** Renders a hook inside the real providers, with the test services and no router. */
export function renderHookWithProviders<Result>(
  hook: () => Result,
  { scope = () => null, ...options }: RenderHookWithProvidersOptions = {},
): RenderHookResult<Result, unknown> & Omit<TestServices, "services"> {
  const { services, ...doubles } = createTestServices(options)
  const result = renderHook(hook, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <AppProviders services={services}>
        <RoadmapScopeContext value={scope()}>{children}</RoadmapScopeContext>
      </AppProviders>
    ),
  })
  return { ...result, ...doubles }
}

export interface RenderInScopeOptions extends TestServicesOptions {
  /** The tab's scope (`RoadmapScopeContext`) around `ui`. Defaults to none. */
  scope?: string | null
}

/**
 * Renders `ui` alone inside the real providers, with the test services, in a router of
 * its own (so its links resolve) and the tab's scope `scope`: a component whose reads
 * follow a scope of its own, apart from the page's. Resolves once it has rendered.
 */
export async function renderInScope(
  ui: ReactNode,
  { scope = null, ...options }: RenderInScopeOptions = {},
): Promise<RenderResult & Omit<TestServices, "services">> {
  const { services, ...doubles } = createTestServices(options)
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <RoadmapScopeContext value={scope}>{ui}</RoadmapScopeContext>
      ),
    }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  })
  await act(() => router.load())
  const result = render(
    <AppProviders services={services}>
      <RouterProvider router={router} />
    </AppProviders>,
  )
  return { ...result, ...doubles }
}
