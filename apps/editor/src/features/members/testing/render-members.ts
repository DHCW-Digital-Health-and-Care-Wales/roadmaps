import { render } from "@testing-library/svelte"
import { flushSync } from "svelte"

import { renderWithProviders } from "@/test/render-with-providers"
import {
  createTestServices,
  type TestServicesOptions,
} from "@/test/test-services"

import MembersPage from "../pages/members-page.svelte"
import MembersTestHost from "./members-test-host.svelte"

export interface RenderMembersHookOptions extends TestServicesOptions {
  scope?: () => string | null
}

/** Renders a members composable inside the real providers, without a router. */
export function renderMembersHook<Result>(
  hook: () => Result,
  {
    scope = () => null,
    authMode = "api",
    ...options
  }: RenderMembersHookOptions = {},
) {
  const services = createTestServices({ authMode, ...options })
  let captured: Result | undefined
  const run = () => {
    captured = hook()
  }
  const rendered = render(MembersTestHost, {
    queryClient: services.queryClient,
    authClient: services.authClient,
    heldState: services.heldState,
    roadmapRepositoryFor: services.roadmapRepositoryFor,
    membersRepositoryFor: services.membersRepositoryFor,
    assignmentsRepositoryFor: services.assignmentsRepositoryFor,
    i18n: services.i18n,
    scope: scope(),
    run,
  })
  if (captured === undefined) throw new Error("Hook did not run")
  const value = captured

  return {
    ...rendered,
    ...services,
    result: {
      get current() {
        return value
      },
    },
    syncScope: async () => {
      await rendered.rerender({
        queryClient: services.queryClient,
        authClient: services.authClient,
        heldState: services.heldState,
        roadmapRepositoryFor: services.roadmapRepositoryFor,
        membersRepositoryFor: services.membersRepositoryFor,
        assignmentsRepositoryFor: services.assignmentsRepositoryFor,
        i18n: services.i18n,
        scope: scope(),
        run,
      })
      flushSync()
    },
  }
}

export interface RenderMembersPageOptions extends TestServicesOptions {
  tenantSlug?: string | undefined
}

/**
 * Mounts `MembersPage` inside the real `AppProviders`, `RootLayout`, and
 * `[tenantSlug]/+layout.svelte` against the minimal `$app/*` stub.
 */
export function renderMembersPage({
  tenantSlug = "dhcw",
  authMode = "api",
  ...options
}: RenderMembersPageOptions = {}) {
  return renderWithProviders(MembersPage, {
    authMode,
    url: `/${tenantSlug}/members`,
    routeId: "/[tenantSlug]/members",
    params: { tenantSlug },
    ...options,
  })
}
