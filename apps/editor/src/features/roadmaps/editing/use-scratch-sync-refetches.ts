import { useQueryClient } from "@tanstack/react-query"
import { use, useEffect, useRef } from "react"

import { AuthContext } from "@/features/auth/auth-context"

import { JOIN_READ } from "../hooks/roadmap-queries"
import { recheckRoadmapAccess } from "../hooks/use-roadmap-write-scope"
import { useRoadmapKeys, useRoadmapScope } from "../roadmap-scope"
import type { FreshRoadmapReads } from "./roadmap-scratch-sync-lifecycle"
import type {
  ScratchSyncController,
  ScratchSyncSnapshot,
} from "./scratch-sync-controller"

interface UseScratchSyncRefetchesOptions extends FreshRoadmapReads {
  readonly controller: ScratchSyncController | null
  readonly phase: ScratchSyncSnapshot["phase"] | null
  readonly staleCacheAfterUnconfirmedSave: boolean
  readonly canEdit: boolean
}

/**
 * Edge-triggered cache invalidations and refetches driven by scratch-sync recovery
 * transitions: `403` access loss (`S5`), `404` retirement, and consumed unconfirmed
 * Save (`D14`). Save/Publish `403`s already run `useRoadmapWriteSettlement`.
 */
export function useScratchSyncRefetches({
  controller,
  phase,
  staleCacheAfterUnconfirmedSave,
  canEdit,
  refetchList,
  refetchItems,
}: UseScratchSyncRefetchesOptions): void {
  const tenantSlug = useRoadmapScope()
  const keys = useRoadmapKeys()
  const queryClient = useQueryClient()
  const auth = use(AuthContext)

  const prevPhaseRef = useRef<ScratchSyncSnapshot["phase"] | null>(phase)
  const prevStaleCacheRef = useRef(staleCacheAfterUnconfirmedSave)

  useEffect(() => {
    const prevPhase = prevPhaseRef.current
    prevPhaseRef.current = phase

    if (controller === null) return

    if (
      phase === "forbidden" &&
      prevPhase !== "forbidden" &&
      prevPhase !== "saving" &&
      canEdit
    ) {
      void queryClient.invalidateQueries({ queryKey: keys.list() })
      void Promise.all(recheckRoadmapAccess(queryClient, auth, tenantSlug))
    } else if (phase === "not-found" && prevPhase !== "not-found") {
      void queryClient.invalidateQueries({ queryKey: keys.list() })
    }
  }, [controller, phase, canEdit, queryClient, keys, tenantSlug, auth])

  useEffect(() => {
    const wasStale = prevStaleCacheRef.current
    prevStaleCacheRef.current = staleCacheAfterUnconfirmedSave
    if (controller === null || !staleCacheAfterUnconfirmedSave || wasStale) {
      return
    }
    void refetchList(JOIN_READ)
    void refetchItems(JOIN_READ)
  }, [controller, staleCacheAfterUnconfirmedSave, refetchList, refetchItems])
}
