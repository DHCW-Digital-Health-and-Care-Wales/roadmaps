import { useAuth } from "@/features/auth/use-auth"

import { useRoadmapRepository } from "../roadmap-repository-context"

/**
 * Adds `enabled` to these roadmap query options, true only while connected with a
 * roadmap repository in the tab's scope: API mode outside any tenant has none, so reads
 * nothing (STY-117 D1). For roadmap reads only, under `RoadmapRepositoryProvider`.
 * Cached data stays readable while the session is expired; disconnecting removes it, as
 * all roadmap data is auth-scoped.
 */
export function useEnabledWhileConnected<Options extends object>(
  options: Options,
): Options & { enabled: boolean } {
  const connected = useAuth().state.status === "connected"
  const inScope = useRoadmapRepository() !== null
  return { ...options, enabled: connected && inScope }
}
