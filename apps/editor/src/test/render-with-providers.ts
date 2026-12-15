import { render, type RenderResult } from "@testing-library/svelte"
import { flushSync, type Component } from "svelte"
import { onTestFinished } from "vitest"

import { clearAppRuntime, createAppRuntime, setAppRuntime } from "@/app/runtime"
import {
  createInvitationTokenStore,
  type InvitationTokenStore,
} from "@/features/auth/invitation-token"
import type { FakeAuthClient } from "@/features/auth/testing/fake-auth-client"
import type { HeldState } from "@/features/roadmaps/editing/held-state"
import type { createI18n } from "@/i18n"
import type { createQueryClient } from "@/lib/query-client"

import { setMockPage } from "./kit-mocks.svelte.ts"
import PageTestHost from "./page-test-host.svelte"
import { createTestServices, type TestServicesOptions } from "./test-services"

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Svelte components with required props have contravariant prop types.
type AnyComponent = Component<any>

export interface PageLocationOptions {
  /** Hash route URL set on `$app/state`'s `page.url` (e.g. `"/roadmaps/producta"`). */
  url?: string | URL | undefined
  /** Route ID set on `$app/state`'s `page.route.id` (e.g. `"/roadmaps/[roadmapId]"`). */
  routeId?: string | null | undefined
  /** Route params set on `$app/state`'s `page.params` (e.g. `{ tenantSlug: "dhcw", roadmapId: "producta" }`). */
  params?: Record<string, string> | undefined
  /** Route data set on `$app/state`'s `page.data` (e.g. `{ shell: "gate" }`). */
  data?: Record<string, unknown> | undefined
  /** History state set on `$app/state`'s `page.state` (e.g. `{ roadmapAdded: true }`). */
  state?: Record<string, unknown> | undefined
  /** HTTP status set on `$app/state`'s `page.status`. Defaults to `200`. */
  status?: number | undefined
  /** Props forwarded to the mounted page component. */
  props?: Record<string, unknown> | undefined
  /** Wrap the page in `src/routes/[tenantSlug]/+layout.svelte` (defaults to `Boolean(params?.tenantSlug)`). */
  inTenantLayout?: boolean | undefined
}

export interface RenderWithProvidersOptions
  extends TestServicesOptions, PageLocationOptions {
  /** The token an invitation link carried in (STY-112 D15). Defaults to none. */
  invitationToken?: InvitationTokenStore | undefined
}

export type RenderWithProvidersResult = RenderResult<typeof PageTestHost> & {
  readonly authClient: FakeAuthClient
  readonly queryClient: ReturnType<typeof createQueryClient>
  readonly i18n: ReturnType<typeof createI18n>
  readonly heldState: HeldState
  readonly invitationToken: InvitationTokenStore
  /**
   * Swaps the mounted page component and `$app/state`'s `page` while keeping `AppProviders`
   * and `RootLayout` (query cache, pending changes, notices, shell state) mounted.
   */
  readonly visit: (
    nextComponent: AnyComponent,
    next?: PageLocationOptions,
  ) => Promise<void>
}

function applyLocation(location: PageLocationOptions): {
  readonly inTenantLayout: boolean
  readonly componentProps: Record<string, unknown>
} {
  const params = location.params ?? {}
  setMockPage({
    url: location.url ?? "/",
    route: { id: location.routeId ?? null },
    params,
    data: location.data ?? {},
    state: location.state ?? {},
    status: location.status ?? 200,
    error: null,
  })
  return {
    inTenantLayout: location.inTenantLayout ?? Boolean(params.tenantSlug),
    componentProps: location.props ?? {},
  }
}

/**
 * Mounts `component` directly inside the real `AppProviders`, `RootLayout` (and
 * `[tenantSlug]/+layout.svelte` when `params.tenantSlug` or `inTenantLayout` is set)
 * against the minimal `$app/*` stub and `createTestServices`.
 */
export function renderWithProviders(
  component: AnyComponent,
  {
    url,
    routeId,
    params,
    data,
    state,
    status,
    props,
    inTenantLayout,
    invitationToken = createInvitationTokenStore(),
    ...serviceOptions
  }: RenderWithProvidersOptions = {},
): RenderWithProvidersResult {
  const {
    services,
    authClient,
    queryClient,
    i18n,
    heldState,
    dispose: disposeServices,
  } = createTestServices(serviceOptions)
  const runtime = createAppRuntime(services, invitationToken)
  setAppRuntime(runtime)

  const initial = applyLocation({
    url,
    routeId,
    params,
    data,
    state,
    status,
    props,
    inTenantLayout,
  })
  if (
    params?.tenantSlug &&
    authClient.mode === "api" &&
    authClient.getSnapshot().status === "connected"
  ) {
    heldState.holdTenant(params.tenantSlug)
  }

  let disposed = false
  function dispose(): void {
    if (disposed) return
    disposed = true
    runtime.dispose()
    clearAppRuntime(runtime)
    disposeServices()
  }
  onTestFinished(dispose)

  const rendered = render(PageTestHost, {
    runtime,
    component: component as Component<Record<string, unknown>>,
    componentProps: initial.componentProps,
    inTenantLayout: initial.inTenantLayout,
  })

  async function visit(
    nextComponent: AnyComponent,
    next: PageLocationOptions = {},
  ): Promise<void> {
    const applied = applyLocation(next)
    if (
      next.params?.tenantSlug &&
      authClient.mode === "api" &&
      authClient.getSnapshot().status === "connected"
    ) {
      heldState.holdTenant(next.params.tenantSlug)
    }
    await rendered.rerender({
      runtime,
      component: nextComponent as Component<Record<string, unknown>>,
      componentProps: applied.componentProps,
      inTenantLayout: applied.inTenantLayout,
    })
    flushSync()
  }

  return {
    ...rendered,
    unmount() {
      rendered.unmount()
      dispose()
    },
    authClient,
    queryClient,
    i18n,
    heldState,
    invitationToken,
    visit,
  }
}
