import { useAuth } from "@/features/auth/use-auth.svelte.ts"

import { useRoadmapRepository } from "../roadmap-repository-context.svelte.ts"

/**
 * Reactive gate for roadmap reads: `current` is `true` only while connected with a
 * roadmap repository in the tab's scope: API mode outside any tenant has none, so reads
 * nothing (STY-117 D1). Cached data stays readable while the session is expired;
 * disconnecting removes it, as all roadmap data is auth-scoped.
 */
export function useCanReadRoadmaps(): { readonly current: boolean } {
  const auth = useAuth()
  const repository = useRoadmapRepository()
  return {
    get current() {
      return auth.state.status === "connected" && repository.current !== null
    },
  }
}

/**
 * Adds `enabled` to roadmap query options returned by `getOptions`, true only while
 * connected with a roadmap repository in the tab's scope. Returns an accessor suitable
 * for `@tanstack/svelte-query`'s `createQuery(...)`.
 */
export function useEnabledWhileConnected<Options extends object>(
  getOptions: () => Options,
): () => Options & { enabled: boolean } {
  const canRead = useCanReadRoadmaps()
  return () => ({
    ...getOptions(),
    enabled: canRead.current,
  })
}
