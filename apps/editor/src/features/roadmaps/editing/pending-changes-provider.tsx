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

import { isKey, roadmapKeyTail } from "../hooks/roadmap-queries"
import { DisconnectQuestionContext } from "./disconnect-question-context"
import { reconcileItems, reconcileRoadmap } from "./pending-changes"
import { PendingChangesContext } from "./pending-changes-context"
import type { PendingChangesStore } from "./pending-changes-store"

export interface PendingChangesProviderProps {
  /** The app's one store, from `createAppHeldState`. */
  store: PendingChangesStore
  children: ReactNode
}

/**
 * Holds every roadmap's pending edits for the life of the tab (ADR-012), outside the
 * query cache so Disconnect does not drop them. It drops, after each fresh read, every
 * change the data source already holds; asks before the tab is closed while any change
 * is pending; and holds the question Disconnect asks, whether to keep them, which
 * `DisconnectQuestion` puts to the Product Lead from inside the router. In API mode, Sign
 * out asks only whether to discard them (STY-109 D10): another person may sign in next,
 * so they can't be kept, and they go once the sign-out is confirmed, not before.
 */
export function PendingChangesProvider({
  store,
  children,
}: PendingChangesProviderProps) {
  const queryClient = useQueryClient()
  const [asking, setAsking] = useState(false)
  const { mode, disconnect } = useAuth()

  useEffect(() => reconcileOnRead(queryClient, store), [queryClient, store])
  useLeaveWarning(store)

  const leave = () => {
    setAsking(false)
    // In API mode the session's end lets go of the changes and their notices; a
    // sign-out that fails keeps both.
    if (mode === "sheets") store.clearNotices()
    disconnect()
  }
  const requestDisconnect = () => {
    if (store.getSnapshot().changes.size === 0) {
      leave()
      return
    }
    setAsking(true)
  }

  return (
    <PendingChangesContext value={store}>
      <DisconnectRequestContext value={requestDisconnect}>
        <DisconnectQuestionContext
          value={{
            open: asking,
            onKeep: leave,
            onDiscard: () => {
              if (mode === "sheets") store.discardAll()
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
 * pending edits whatever the data source already holds, and moves each item's edits to
 * where its item now is. A roadmap gone from the list loses its edits (STY-026 S6), and
 * only a read brings it back: data set by hand, such as a refusal's text, may still hold
 * a roadmap a publish found removed (DEF-003). Returns the unsubscribe.
 */
function reconcileOnRead(
  queryClient: QueryClient,
  store: PendingChangesStore,
): () => void {
  return queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success") return
    const { queryKey: key } = event.query as Query
    const tail = roadmapKeyTail(key)
    if (tail && isKey(tail, ["roadmaps", "list"])) {
      const roadmaps = event.action.data as unknown as readonly Roadmap[]
      // `setQueryData` dispatches `success` too, with `manual`: it is no read.
      if (!event.action.manual) {
        store.restoreRoadmaps(roadmaps.map((each) => each.id))
      }
      for (const id of [...store.getSnapshot().changes.keys()]) {
        const roadmap = roadmaps.find((each) => each.id === id)
        if (roadmap) {
          store.update(id, (changes) => reconcileRoadmap(changes, roadmap))
        } else {
          store.removeRoadmap(id)
        }
      }
      return
    }
    const roadmapId =
      tail?.length === 3 && tail[1] === "items" ? tail[2] : undefined
    if (typeof roadmapId === "string") {
      const items = event.action.data as unknown as readonly RoadmapItem[]
      store.update(roadmapId, (changes) => reconcileItems(changes, items))
    }
  })
}

/** The browser's "Leave site?" question, only while any change is pending (S8). */
function useLeaveWarning(store: PendingChangesStore) {
  const pending = useSyncExternalStore(
    store.subscribe,
    () => store.getSnapshot().changes.size > 0,
  )
  useEffect(() => {
    if (!pending) return
    const ask = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener("beforeunload", ask)
    return () => {
      window.removeEventListener("beforeunload", ask)
    }
  }, [pending])
}
