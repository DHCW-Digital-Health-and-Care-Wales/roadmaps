import { useQueryClient } from "@tanstack/react-query"
import { use } from "react"

import { assignmentKeysFor } from "@/features/assignments/assignment-queries"
import { AuthContext } from "@/features/auth/auth-context"
import { isAppError } from "@/lib/errors"

import { RoadmapScopeContext, useRoadmapKeys } from "../roadmap-scope"
import { readBackAfterWrite, roadmapPageReads } from "../write-hold/read-back"
import {
  type ScopeWriteHoldRequest,
  useWriteHold,
  useWriteStart,
  type WriteStart,
} from "../write-hold/write-hold-context"
import type { RoadmapKeys } from "./roadmap-queries"

/** The tab may be showing another tenant by the time the write answers. */
export interface RoadmapWriteScope extends WriteStart {
  /** The tenant at the start of the write, or null in Sheets mode. */
  tenantSlug: string | null
  /** Only patch or read back that tenant's cache (STY-142 D4). */
  keys: RoadmapKeys
  /** Keep any hold with the starting tenant even after a switch. */
  hold: (request: ScopeWriteHoldRequest) => Promise<void>
}

/** Binds a roadmap write's reads and hold to the tenant it starts in (STY-142, STY-149). */
export function useRoadmapWriteScope(): () => RoadmapWriteScope {
  const tenantSlug = use(RoadmapScopeContext)
  const keys = useRoadmapKeys()
  const hold = useWriteHold()
  const startWrite = useWriteStart()
  return () => ({ tenantSlug, keys, hold, ...startWrite() })
}

export interface RoadmapWriteCall {
  scope: RoadmapWriteScope
  /** Whether the roadmap page reads succeeded, excluding the extra access checks. */
  readBack: boolean
}

/**
 * Both kinds of write read the page again, including the items because a change
 * of publication state can change which row with the id is listed. A forbidden
 * write can mean a lost assignment or a changed role, so check both (STY-181).
 * The mutation still rejects, including on session expiry, which QueryClient handles.
 */
export function useRoadmapWriteSettlement(roadmapId: string) {
  const queryClient = useQueryClient()
  const auth = use(AuthContext)
  return async (
    _outcome: unknown,
    error: Error | null,
    call: RoadmapWriteCall,
  ) => {
    const { scope } = call
    if (scope.letGo()) return

    const checks: Promise<void>[] = []
    if (
      scope.tenantSlug !== null &&
      isAppError(error) &&
      error.kind === "forbidden"
    ) {
      checks.push(
        queryClient.invalidateQueries({
          queryKey: assignmentKeysFor(scope.tenantSlug),
        }),
      )
      if (auth?.mode === "api") checks.push(auth.refreshSession())
    }
    const [readBack] = await Promise.all([
      readBackAfterWrite(queryClient, scope.keys, roadmapPageReads(roadmapId)),
      ...checks,
    ])
    call.readBack = readBack
  }
}
