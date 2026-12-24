import { type QueryClient, useQueryClient } from "@tanstack/react-query"
import { use } from "react"

import { type AuthClient, heldApiSessionOf } from "@/domain/auth/auth-client"
import {
  type Conflict,
  isChoiceField,
  type NotListedRefusal,
} from "@/domain/roadmap/roadmap-changes"
import { assignmentKeysFor } from "@/features/assignments/assignment-queries"
import { AuthContext } from "@/features/auth/auth-context"
import { useAuth } from "@/features/auth/use-auth"
import { isAppError } from "@/lib/errors"

import { RoadmapScopeContext, useRoadmapKeys } from "../roadmap-scope"
import { readBackAfterWrite, roadmapPageReads } from "../write-hold/read-back"
import {
  type ScopeWriteHoldRequest,
  useWriteHold,
  useWriteStart,
  type WriteStart,
} from "../write-hold/write-hold-context"
import { invalidateTags, type RoadmapKeys } from "./roadmap-queries"
import { invalidateRoadmapSnapshots } from "./snapshot-queries"

/** The tab may be showing another tenant by the time the write answers. */
export interface RoadmapWriteScope extends WriteStart {
  /** The tenant at the start of the write, or null in Sheets mode. */
  tenantSlug: string | null
  /** The signed-in person at the start of the write in API mode, or null in Sheets mode. */
  personId: string | null
  /** Only patch or read back that tenant's cache (STY-142 D4). */
  keys: RoadmapKeys
  /** Keep any hold with the starting tenant even after a switch. */
  hold: (request: ScopeWriteHoldRequest) => Promise<void>
}

/** Binds a roadmap write's reads and hold to the tenant it starts in (STY-142, STY-149). */
export function useRoadmapWriteScope(): () => RoadmapWriteScope {
  const tenantSlug = use(RoadmapScopeContext)
  const { state } = useAuth()
  const personId = heldApiSessionOf(state)?.personId ?? null
  const keys = useRoadmapKeys()
  const hold = useWriteHold()
  const startWrite = useWriteStart()
  return () => ({ tenantSlug, personId, keys, hold, ...startWrite() })
}

export interface RoadmapWriteCall {
  scope: RoadmapWriteScope
  /** Whether the roadmap page reads succeeded, excluding the extra access checks. */
  readBack: boolean
}

/**
 * Rechecks assignments and session role after a `403` access-loss refusal (STY-181,
 * STY-186 S5): shared by write settlement (`useRoadmapWriteSettlement`) and background
 * scratch sync (`useRoadmapScratchSync`).
 */
export function recheckRoadmapAccess(
  queryClient: QueryClient,
  auth: AuthClient | null,
  tenantSlug: string | null,
): Promise<void>[] {
  const checks: Promise<void>[] = []
  if (tenantSlug !== null) {
    checks.push(
      queryClient.invalidateQueries({
        queryKey: assignmentKeysFor(tenantSlug),
      }),
    )
  }
  if (auth?.mode === "api") checks.push(auth.refreshSession())
  return checks
}

/** What a write came to, as far as reading the page again needs to know. */
interface RoadmapWriteOutcome {
  readonly status: string
  readonly conflicts?: readonly Conflict[]
}

/** Whether `outcome` tells that the family or category list may have changed. */
function mayHaveStaleLists(
  outcome: RoadmapWriteOutcome | null | undefined,
): boolean {
  const notListed: NotListedRefusal["status"] = "not-listed"
  if (outcome?.status === notListed) return true
  return (
    outcome?.conflicts?.some(
      (each) => each.subject === "roadmap" && isChoiceField(each.field),
    ) ?? false
  )
}

/**
 * Both kinds of write read the page again, including the items because a change
 * of publication state can change which row with the id is listed. A forbidden
 * write can mean a lost assignment or a changed role, so check both (STY-181).
 * The mutation still rejects, including on session expiry, which QueryClient handles.
 * A choice refused, or a family or category someone else changed, may come of a list read
 * before they changed it, so both lists are read again too; not awaited, since neither the
 * notice nor the review waits for them (STY-271 S3).
 */
export function useRoadmapWriteSettlement(roadmapId: string) {
  const queryClient = useQueryClient()
  const auth = use(AuthContext)
  return async (
    outcome: RoadmapWriteOutcome | null | undefined,
    error: Error | null,
    call: RoadmapWriteCall,
  ) => {
    const { scope } = call
    if (scope.letGo()) return

    const checks =
      scope.tenantSlug !== null &&
      isAppError(error) &&
      error.kind === "forbidden"
        ? recheckRoadmapAccess(queryClient, auth, scope.tenantSlug)
        : []
    if (error === null) {
      // Reconcile cached snapshot history under the start-bound person/tenant without
      // delaying write-hold read-back on an open panel's refetch (`STY-188` D14).
      void invalidateRoadmapSnapshots(
        queryClient,
        scope.personId,
        scope.tenantSlug,
        roadmapId,
      )
      invalidateTags(queryClient, scope.keys)
    }
    if (mayHaveStaleLists(outcome)) {
      for (const queryKey of [scope.keys.families(), scope.keys.categories()]) {
        void queryClient.invalidateQueries({ queryKey })
      }
    }
    const [readBack] = await Promise.all([
      readBackAfterWrite(queryClient, scope.keys, roadmapPageReads(roadmapId)),
      ...checks,
    ])
    call.readBack = readBack
  }
}
