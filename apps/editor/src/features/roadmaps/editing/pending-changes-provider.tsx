import {
  useQueryClient,
  type Query,
  type QueryClient,
} from "@tanstack/react-query"
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react"

import type { AuthMode } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { DisconnectRequestContext } from "@/features/auth/disconnect-request"
import { useAuth } from "@/features/auth/use-auth"

import { isKey, roadmapKeyScope } from "../hooks/roadmap-queries"
import { DisconnectQuestionContext } from "./disconnect-question-context"
import { useHeldState } from "./held-state-context"
import { reconcileItems, reconcileRoadmap } from "./pending-changes"
import { PendingChangesContext } from "./pending-changes-context"
import type { PendingChangesRegistry } from "./pending-changes-registry"
import type { ScratchSyncRegistry } from "./scratch-sync-registry"

export interface PendingChangesProviderProps {
  /** The app's stores, one per scope, from `createAppHeldState`. */
  registry: PendingChangesRegistry
  children: ReactNode
}

/**
 * Holds every roadmap's pending edits for the life of the tab (ADR-012), outside the
 * query cache so Disconnect does not drop them. It drops, after each fresh read, every
 * change the data source already holds; asks before the tab is closed while unsaved work
 * is at risk; and holds the question Disconnect asks, whether to keep them, which
 * `DisconnectQuestion` puts to the Product Lead from inside the router. In API mode,
 * closing the tab and Sign out warn only while local edits are still unsynced or
 * stranded in this tab (STY-198 S1), and Sign out offers no Keep (STY-109 D10): another
 * person may sign in next, so local state clears once sign-out is confirmed. Each
 * tenant's roadmaps have a store of their own (STY-129 S3); what Disconnect and leaving
 * the tab ask about is every store's.
 */
export function PendingChangesProvider({
  registry,
  children,
}: PendingChangesProviderProps) {
  const queryClient = useQueryClient()
  const [asking, setAsking] = useState(false)
  const { mode, disconnect } = useAuth()
  const { scratchSync } = useHeldState()

  useEffect(
    () => reconcileOnRead(queryClient, registry),
    [queryClient, registry],
  )
  useLeaveWarning(mode, registry, scratchSync)

  const leave = () => {
    setAsking(false)
    // In API mode the session's end lets go of the changes and their notices; a
    // sign-out that fails keeps both.
    if (mode === "sheets") registry.clearNotices()
    disconnect()
  }
  const requestDisconnect = () => {
    const count =
      mode === "api"
        ? scratchSync.unsyncedRoadmapCount()
        : registry.changedRoadmapCount()
    if (count === 0) {
      leave()
      return
    }
    setAsking(true)
  }

  return (
    <PendingChangesContext value={registry}>
      <DisconnectRequestContext value={requestDisconnect}>
        <DisconnectQuestionContext
          value={{
            open: asking,
            onKeep: leave,
            onDiscard: () => {
              if (mode === "sheets") registry.discardAll()
              leave()
            },
            onCancel: () => {
              setAsking(false)
            },
          }}
        >
          {children}
        </DisconnectQuestionContext>
      </DisconnectRequestContext>
    </PendingChangesContext>
  )
}

/**
 * After each successful read of the roadmap list or of a roadmap's items, drops from the
 * pending edits of the scope it was read under whatever the data source already holds,
 * and moves each item's edits to where its item now is. A roadmap gone from the list
 * loses its edits (STY-026 S6), and only a read brings it back: data set by hand, such as
 * a refusal's text, may still hold a roadmap a publish found removed (DEF-003). Another
 * tenant's list or items never touch them (STY-129 S3). Returns the unsubscribe.
 */
function reconcileOnRead(
  queryClient: QueryClient,
  registry: PendingChangesRegistry,
): () => void {
  return queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success") return
    const { queryKey: key } = event.query as Query
    const scope = roadmapKeyScope(key)
    if (!scope) return
    const { tenantSlug, tail } = scope
    const store = registry.storeFor(tenantSlug)
    if (isKey(tail, ["roadmaps", "list"])) {
      const roadmaps = event.action.data as unknown as readonly Roadmap[]
      // `setQueryData` dispatches `success` too, with `manual`: it is no read.
      if (!event.action.manual) {
        store.restoreRoadmaps(roadmaps.map((each) => each.id))
      }
      for (const id of [...store.getSnapshot().changes.keys()]) {
        const roadmap = roadmaps.find((each) => each.id === id)
        if (roadmap) {
          store.update(id, (changes) => reconcileRoadmap(changes, roadmap), {
            source: "reconcile",
          })
        } else {
          store.removeRoadmap(id)
        }
      }
      return
    }
    const roadmapId =
      tail.length === 3 && tail[1] === "items" ? tail[2] : undefined
    if (typeof roadmapId === "string") {
      const items = event.action.data as unknown as readonly RoadmapItem[]
      store.update(roadmapId, (changes) => reconcileItems(changes, items), {
        source: "reconcile",
      })
    }
  })
}

/**
 * The browser's "Leave site?" question: while any pending edit exists in Sheets mode
 * (S8), or while any local edit is still unsynced, failing or stranded in API mode
 * (STY-198 S1). Re-checks as the tab leaves so changes discarded just before leaving, as
 * accepting an invitation does (STY-112 D12), never trigger a stale prompt.
 */
function useLeaveWarning(
  mode: AuthMode,
  registry: PendingChangesRegistry,
  scratchSync: ScratchSyncRegistry,
) {
  const pending = useSyncExternalStore(
    mode === "api" ? scratchSync.subscribe : registry.subscribe,
    () =>
      mode === "api"
        ? scratchSync.unsyncedRoadmapCount() > 0
        : registry.changedRoadmapCount() > 0,
  )
  useEffect(() => {
    if (!pending) return
    const ask = (event: BeforeUnloadEvent) => {
      const stillPending =
        mode === "api"
          ? scratchSync.unsyncedRoadmapCount() > 0
          : registry.changedRoadmapCount() > 0
      if (stillPending) event.preventDefault()
    }
    window.addEventListener("beforeunload", ask)
    return () => {
      window.removeEventListener("beforeunload", ask)
    }
  }, [pending, mode, registry, scratchSync])
}
