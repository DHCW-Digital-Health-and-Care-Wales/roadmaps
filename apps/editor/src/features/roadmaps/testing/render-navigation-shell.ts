import { render } from "@testing-library/svelte"
import { flushSync } from "svelte"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import { setMockPage } from "@/test/kit-mocks.svelte.ts"
import {
  createTestServices,
  type TestServicesOptions,
} from "@/test/test-services"

import { editRoadmap } from "../editing/pending-changes"
import NavigationTestHost from "./navigation-test-host.svelte"

export interface RenderNavigationShellOptions extends TestServicesOptions {
  /** Initial route URL, e.g. `"/roadmaps/beds"` or `"/dhcw/"`. Defaults to `"/"`. */
  url?: string
  /** Initial route params, e.g. `{ roadmapId: "beds" }` or `{ tenantSlug: "dhcw" }`. */
  params?: Record<string, string>
}

/** Updates `$app/state`'s `page` URL and params in place to test navigation persistence. */
export function navigateToPath(
  url: string,
  params: Record<string, string> = {},
): void {
  setMockPage({ url, params })
  flushSync()
}

/**
 * Renders the real `AppShell`, `provideNavigationSearch()`, `NavigationSearchBox`,
 * `RoadmapNavigation` and `OrganisationBand` against the minimal `$app/*` stub.
 */
export function renderNavigationShell({
  url = "/",
  params = {},
  ...options
}: RenderNavigationShellOptions = {}) {
  setMockPage({ url, params })
  const services = createTestServices(options)
  const rendered = render(NavigationTestHost, {
    queryClient: services.queryClient,
    authClient: services.authClient,
    heldState: services.heldState,
    roadmapRepositoryFor: services.roadmapRepositoryFor,
    i18n: services.i18n,
  })

  const markChanged = (
    roadmap: Roadmap,
    title = `${roadmap.title.en}, edited`,
    tenantSlug: string | null = null,
  ) => {
    flushSync(() => {
      services.heldState.pendingChanges
        .storeFor(tenantSlug)
        .update(roadmap.id, (current) =>
          editRoadmap(current, roadmap, { title }),
        )
    })
  }

  const clearChanged = (
    roadmapId: string,
    tenantSlug: string | null = null,
  ) => {
    flushSync(() => {
      services.heldState.pendingChanges.storeFor(tenantSlug).discard(roadmapId)
    })
  }

  return {
    ...rendered,
    ...services,
    markChanged,
    clearChanged,
  }
}
