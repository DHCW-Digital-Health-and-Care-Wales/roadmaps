import { useAuth } from "@/features/auth/use-auth.svelte.ts"
import { AppError, toAppError } from "@/lib/errors"

/** Stands in for any query error while the session is expired or reconnecting. */
const SESSION_EXPIRED = new AppError("unauthenticated")

/**
 * Why the data on screen, a page's roadmaps or a tenant's members, may not be current:
 * an expired session (until reconnected), otherwise the list query's last error. `null`
 * when nothing is wrong.
 */
export function useRoadmapsProblem(getError: () => Error | null): {
  readonly current: AppError | null
} {
  const auth = useAuth()
  return {
    get current() {
      if (auth.state.status !== "connected") return SESSION_EXPIRED
      const error = getError()
      const problem = error ? toAppError(error) : null
      // A rejected token ends the session at once, so while connected such an error is left
      // over from the previous session; the refetch after reconnecting replaces it.
      return problem?.kind === "unauthenticated" ? null : problem
    },
  }
}
