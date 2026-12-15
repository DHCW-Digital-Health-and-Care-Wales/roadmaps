import {
  useQueryClient,
  type Query,
  type QueryClient,
} from "@tanstack/svelte-query"
import { getContext, setContext } from "svelte"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapChanges } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import {
  setDisconnectQuestion,
  setDisconnectRequest,
} from "@/features/auth/disconnect-request.svelte.ts"
import { useAuth } from "@/features/auth/use-auth.svelte.ts"
import { fromExternalStore } from "@/lib/from-external-store.svelte.ts"

import { isKey, roadmapKeyScope } from "../hooks/roadmap-queries"
import { useRoadmapScope } from "../roadmap-scope.svelte.ts"
import { reconcileItems, reconcileRoadmap } from "./pending-changes"
import type { PendingChangesRegistry } from "./pending-changes-registry"
import type {
  PendingChangesSnapshot,
  PendingChangesStore,
} from "./pending-changes-store"

const PENDING_CHANGES_KEY = Symbol("PendingChangesContext")

/**
 * After each successful read of the roadmap list or of a roadmap's items, drops from
 * the pending edits of the scope it was read under whatever the data source already
 * holds, and moves each item's edits to where its item now is. A roadmap gone from the
 * list loses its edits (STY-026 S6), and only a read brings it back: data set by hand,
 * such as a refusal's text, may still hold a roadmap a publish found removed (DEF-003).
 * Another tenant's list or items never touch them (STY-129 S3). Returns the unsubscribe.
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
          store.update(id, (changes) => reconcileRoadmap(changes, roadmap))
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
      store.update(roadmapId, (changes) => reconcileItems(changes, items))
    }
  })
}

/**
 * Provides the tab's pending-edit stores, reconciles them on fresh reads, gates
 * disconnect behind `DisconnectQuestion`, and guards tab unload while any change is
 * pending (S8, STY-112 D12, STY-129 S3). Must be called inside `QueryClientProvider`
 * and after `provideAuth()`.
 */
export function providePendingChanges(
  registry: PendingChangesRegistry,
): PendingChangesRegistry {
  const queryClient = useQueryClient()
  const auth = useAuth()
  let asking = $state(false)

  setContext(PENDING_CHANGES_KEY, registry)

  const leave = () => {
    asking = false
    // In API mode the session's end lets go of the changes and their notices; a
    // sign-out that fails keeps both.
    if (auth.mode === "sheets") registry.clearNotices()
    auth.disconnect()
  }

  const requestDisconnect = () => {
    if (registry.changedRoadmapCount() === 0) {
      leave()
      return
    }
    asking = true
  }

  setDisconnectRequest(requestDisconnect)
  setDisconnectQuestion({
    get open() {
      return asking
    },
    onKeep: leave,
    onDiscard: () => {
      if (auth.mode === "sheets") registry.discardAll()
      leave()
    },
    onCancel: () => {
      asking = false
    },
  })

  $effect(() => reconcileOnRead(queryClient, registry))

  // The browser's "Leave site?" question, only while any change is pending (S8). It asks
  // the registry again as the tab leaves: changes discarded just before leaving, as
  // accepting an invitation does (STY-112 D12), are gone before this listener is removed.
  const hasPending = fromExternalStore(
    registry.subscribe,
    () => registry.changedRoadmapCount() > 0,
  )

  $effect(() => {
    if (!hasPending.current) return
    const ask = (event: BeforeUnloadEvent) => {
      if (registry.changedRoadmapCount() > 0) event.preventDefault()
    }
    window.addEventListener("beforeunload", ask)
    return () => {
      window.removeEventListener("beforeunload", ask)
    }
  })

  return registry
}

/** The tab's pending-edit stores, one per scope (STY-129 S3). */
function usePendingChangesRegistry(): PendingChangesRegistry {
  const registry = getContext<PendingChangesRegistry | undefined>(
    PENDING_CHANGES_KEY,
  )
  if (!registry) {
    throw new Error(
      "usePendingChangesRegistry must be used after providePendingChanges()",
    )
  }
  return registry
}

/**
 * The pending-edit store of the tab's scope (`RoadmapScope`): Sheets mode's, or the
 * tenant's whose workspace this is, for changing it. Another tenant's roadmap of the
 * same id is another roadmap, with its own (STY-129 S3).
 */
export function usePendingChangesStore(): {
  readonly current: PendingChangesStore
} {
  const registry = usePendingChangesRegistry()
  const scope = useRoadmapScope()
  const store = $derived(registry.storeFor(scope.current))
  return {
    get current() {
      return store
    },
  }
}

/** Every roadmap's pending edits, publishes and notices in the scope, updating reactively. */
export function usePendingChanges(): {
  readonly current: PendingChangesSnapshot
} {
  const registry = usePendingChangesRegistry()
  const scope = useRoadmapScope()
  const raw = fromExternalStore(registry.subscribe, () =>
    registry.storeFor(scope.current).getSnapshot(),
  )
  const snapshot = $derived(raw.current)
  return {
    get current() {
      return snapshot
    },
  }
}

/** One roadmap's pending edits, if it has any. */
export function useRoadmapChanges(roadmapId: string | (() => string)): {
  readonly current: RoadmapChanges | undefined
} {
  const pending = usePendingChanges()
  const getId = typeof roadmapId === "function" ? roadmapId : () => roadmapId
  return {
    get current() {
      return pending.current.changes.get(getId())
    },
  }
}

/**
 * How many roadmaps of the scope have pending changes, updating only when that number
 * changes: for what shows the count and nothing of the changes (STY-055).
 */
export function useChangedRoadmapCount(): { readonly current: number } {
  const registry = usePendingChangesRegistry()
  const scope = useRoadmapScope()
  const raw = fromExternalStore(
    registry.subscribe,
    () => registry.storeFor(scope.current).getSnapshot().changes.size,
  )
  const count = $derived(raw.current)
  return {
    get current() {
      return count
    },
  }
}

/**
 * How many roadmaps have pending changes in the tab, every tenant's: what signing out
 * discards (STY-129 S3). Updates only when that number changes.
 */
export function useChangedRoadmapCountInTab(): { readonly current: number } {
  const registry = usePendingChangesRegistry()
  const raw = fromExternalStore(
    registry.subscribe,
    registry.changedRoadmapCount,
  )
  const count = $derived(raw.current)
  return {
    get current() {
      return count
    },
  }
}
