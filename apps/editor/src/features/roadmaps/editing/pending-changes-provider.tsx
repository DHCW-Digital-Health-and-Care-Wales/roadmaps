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

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { DisconnectRequestContext } from "@/features/auth/disconnect-request"
import { useAuth } from "@/features/auth/use-auth"

import { isKey, roadmapKeyScope } from "../hooks/roadmap-queries"
import { DisconnectQuestionContext } from "./disconnect-question-context"
import { reconcileItems, reconcileRoadmap } from "./pending-changes"
import { PendingChangesContext } from "./pending-changes-context"
import type { PendingChangesRegistry } from "./pending-changes-registry"

export interface PendingChangesProviderProps {
  /** The app's stores, one per scope, from `createAppHeldState`. */
  registry: PendingChangesRegistry
  children: ReactNode
}

/**
 * Holds every roadmap's pending edits for the life of the tab (ADR-012), outside the
 * query cache so Disconnect does not drop them. It drops, after each fresh read, every
 * change the data source already holds; asks before the tab is closed while any change
 * is pending; and holds the question Disconnect asks, whether to keep them, which
 * `DisconnectQuestion` puts to the Product Lead from inside the router. In API mode, Sign
 * out asks only whether to discard them (STY-109 D10): another person may sign in next,
 * so they can't be kept, and they go once the sign-out is confirmed, not before. Each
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

  useEffect(
    () => reconcileOnRead(queryClient, registry),
    [queryClient, registry],
  )
  useLeaveWarning(registry)

  const leave = () => {
    setAsking(false)
    // In API mode the session's end lets go of the changes and their notices; a
    // sign-out that fails keeps both.
    if (mode === "sheets") registry.clearNotices()
    disconnect()
  }
  const requestDisconnect = () => {
    if (registry.changedRoadmapCount() === 0) {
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
 * The browser's "Leave site?" question, only while any change is pending (S8). It asks
 * the registry again as the tab leaves: changes discarded just before leaving, as
 * accepting an invitation does (STY-112 D12), are gone before this listener is removed.
 */
function useLeaveWarning(registry: PendingChangesRegistry) {
  const pending = useSyncExternalStore(
    registry.subscribe,
    () => registry.changedRoadmapCount() > 0,
  )
  useEffect(() => {
    if (!pending) return
    const ask = (event: BeforeUnloadEvent) => {
      if (registry.changedRoadmapCount() > 0) event.preventDefault()
    }
    window.addEventListener("beforeunload", ask)
    return () => {
      window.removeEventListener("beforeunload", ask)
    }
  }, [pending, registry])
}
