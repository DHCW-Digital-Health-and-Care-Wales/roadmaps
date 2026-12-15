import { useQueryClient } from "@tanstack/svelte-query"

import { assignmentKeysFor } from "@/features/assignments/assignment-queries.svelte.ts"
import { getAuthContext } from "@/features/auth/auth-context.svelte.ts"
import { isAppError } from "@/lib/errors"

import { useRoadmapKeys, useRoadmapScope } from "../roadmap-scope.svelte.ts"
import { readBackAfterWrite, roadmapPageReads } from "../write-hold/read-back"
import {
  type ScopeWriteHoldRequest,
  useWriteHoldController,
  type WriteStart,
} from "../write-hold/write-hold-context.svelte.ts"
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
  const scope = useRoadmapScope()
  const keys = useRoadmapKeys()
  const store = useWriteHoldController()
  return () => {
    const tenantSlug = scope.current
    const boundKeys = keys.current
    const since = store.stamp(tenantSlug)
    return {
      tenantSlug,
      keys: boundKeys,
      hold: (request) => store.hold({ ...request, tenantSlug }),
      since,
      letGo: () => store.isLetGo(since, tenantSlug),
    }
  }
}

export interface RoadmapWriteCall {
  scope: RoadmapWriteScope
  /** Whether the roadmap page reads succeeded, excluding the extra access checks. */
  readBack: boolean
  /** Roadmap id bound at write start, when the hook's target can change while in flight. */
  roadmapId?: string
}

/**
 * Both kinds of write read the page again, including the items because a change
 * of publication state can change which row with the id is listed. A forbidden
 * write can mean a lost assignment or a changed role, so check both (STY-181).
 * The mutation still rejects, including on session expiry, which QueryClient handles.
 */
export function useRoadmapWriteSettlement(roadmapId: string | (() => string)) {
  const queryClient = useQueryClient()
  const auth = getAuthContext()
  const getId = typeof roadmapId === "function" ? roadmapId : () => roadmapId
  return async (
    _outcome: unknown,
    error: Error | null,
    call: RoadmapWriteCall,
  ) => {
    const { scope } = call
    if (scope.letGo()) return
    const targetId = call.roadmapId ?? getId()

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
      readBackAfterWrite(queryClient, scope.keys, roadmapPageReads(targetId)),
      ...checks,
    ])
    call.readBack = readBack
  }
}

/** Per-call callbacks accepted by tenant-scoped roadmap write mutation wrappers. */
export interface WriteCallbacks<Outcome> {
  onSuccess?: (outcome: Outcome) => void
  onError?: (error: Error) => void
  onSettled?: (outcome: Outcome | undefined, error: Error | null) => void
}

/**
 * Wraps caller write callbacks so `onSuccess` and `onError` do nothing once the write's
 * session or tenant has been let go of (`bound.letGo()`), preventing stale UI updates.
 */
export function guardWriteCallbacks<Outcome>(
  bound: WriteStart,
  callbacks?: WriteCallbacks<Outcome>,
) {
  if (!callbacks) return undefined
  return {
    ...(callbacks.onSuccess && {
      onSuccess: (outcome: Outcome) => {
        if (bound.letGo()) return
        callbacks.onSuccess?.(outcome)
      },
    }),
    ...(callbacks.onError && {
      onError: (error: Error) => {
        if (bound.letGo()) return
        callbacks.onError?.(error)
      },
    }),
    ...(callbacks.onSettled && {
      onSettled: (outcome: Outcome | undefined, error: Error | null) => {
        callbacks.onSettled?.(outcome, error)
      },
    }),
  }
}
