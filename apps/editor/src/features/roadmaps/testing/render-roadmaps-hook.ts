import { render } from "@testing-library/svelte"

import {
  createTestServices,
  type TestServicesOptions,
} from "@/test/test-services"

import WriteHoldTestHost from "./write-hold-test-host.svelte"

export interface RenderRoadmapsHookOptions extends TestServicesOptions {
  /** Initial tenant scope (`RoadmapScope`); defaults to `null` (Sheets mode). */
  scope?: string | null
}

/**
 * Renders a roadmaps hook inside the real query, auth, repository, pending-changes,
 * write-hold and scope providers. `setScope` moves the mounted hook to another tenant
 * without unmounting it, matching a tenant switch in the app.
 */
export function renderRoadmapsHook<Result>(
  hook: () => Result,
  { scope = null, ...options }: RenderRoadmapsHookOptions = {},
) {
  const services = createTestServices(options)
  let current!: Result
  const run = () => {
    current = hook()
  }
  const baseProps = {
    queryClient: services.queryClient,
    authClient: services.authClient,
    heldState: services.heldState,
    roadmapRepositoryFor: services.roadmapRepositoryFor,
    assignmentsRepositoryFor: services.assignmentsRepositoryFor,
    i18n: services.i18n,
    run,
  }
  const rendered = render(WriteHoldTestHost, {
    ...baseProps,
    scope,
  })
  return {
    ...rendered,
    ...services,
    result: {
      get current() {
        return current
      },
    },
    setScope: (nextScope: string | null) =>
      rendered.rerender({
        ...baseProps,
        scope: nextScope,
      }),
  }
}
