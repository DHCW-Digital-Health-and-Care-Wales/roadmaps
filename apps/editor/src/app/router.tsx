import {
  createHashHistory,
  createRouter,
  type RouterHistory,
} from "@tanstack/react-router"

import { heldApiSessionOf, type AuthState } from "@/domain/auth/auth-client"
import { LoadingPage } from "@/features/auth/pages/loading-page"
import type { AppRouteContext } from "@/features/auth/route-context"
import { routeTree } from "@/routeTree.gen"

/**
 * What decides where a tab may be (`features/auth/route-guards.ts`): the status, the
 * person and their tenants. An extension or a slid expiry changes none of it.
 */
function whereKey(state: AuthState): string {
  const session = heldApiSessionOf(state)
  return [
    state.status,
    session?.personId ?? "",
    ...(session?.memberships.map((each) => each.tenantSlug) ?? []),
  ].join(" ")
}

/**
 * The app router. Hash history by default, so deep links survive a refresh on GitHub
 * Pages (ADR-004); tests pass a memory history. Each route's `beforeLoad` reads the auth
 * client and the held state from its context, and in API mode runs again whenever a
 * change to the session could move the tab (STY-109 D10, D14): a sign-out, another person, an expiry, or
 * a tenant gained or lost. While the startup session check answers, a page waiting on it
 * shows "Loading…" (D16).
 */
export function createAppRouter(
  context: AppRouteContext,
  history: RouterHistory = createHashHistory(),
) {
  const router = createRouter({
    routeTree,
    history,
    context,
    scrollRestoration: true,
    defaultPendingComponent: LoadingPage,
  })
  // Sheets mode's routes don't depend on the session (S5).
  if (context.auth.mode !== "api") return router
  let where = whereKey(context.auth.getSnapshot())
  context.auth.subscribe(() => {
    const next = whereKey(context.auth.getSnapshot())
    if (next === where) return
    where = next
    void router.invalidate()
  })
  return router
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>
  }
  interface StaticDataRouteOption {
    /**
     * `gate` for a page outside any tenant (sign-in and what follows it), drawn in the
     * header-only shell (STY-109 D4).
     */
    shell?: "gate"
  }
}
