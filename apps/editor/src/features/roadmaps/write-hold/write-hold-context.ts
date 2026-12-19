import { createContext, use, useSyncExternalStore } from "react"

import { useRoadmapScope } from "../roadmap-scope"
import type {
  WriteHoldRequest,
  WriteHoldStore,
  WriteStamp,
} from "./write-hold-store"

/** Provided by `WriteHoldProvider`; read it through `useWriteHold`. */
export const WriteHoldContext = createContext<WriteHoldStore | null>(null)

function useWriteHoldStore(): WriteHoldStore {
  const store = use(WriteHoldContext)
  if (!store) {
    throw new Error("useWriteHoldStore must be used within a WriteHoldProvider")
  }
  return store
}

/** A write to hold the app for, made in the tab's scope. */
export type ScopeWriteHoldRequest = Omit<WriteHoldRequest, "tenantSlug">

/**
 * Holds the whole app after a write it couldn't read back, until a Refresh reads it
 * (DEF-015); what it returns settles once the hold ends. The write is held under the
 * tab's scope, so the Refresh reads that tenant's data (STY-129 S3).
 */
export function useWriteHold(): (
  request: ScopeWriteHoldRequest,
) => Promise<void> {
  const { hold } = useWriteHoldStore()
  const tenantSlug = useRoadmapScope()
  return (request) => hold({ ...request, tenantSlug })
}

/**
 * Marks a write beginning in the tab's scope, for the `since` of a hold its answer may
 * make, so a write whose session or tenant is let go of before it answers holds nothing
 * (STY-129 S3).
 */
export function useWriteStamp(): () => WriteStamp {
  const { stamp } = useWriteHoldStore()
  const tenantSlug = useRoadmapScope()
  return () => stamp(tenantSlug)
}

/** A write beginning in the tab's scope, as `useWriteStart` marks it. */
export interface WriteStart {
  /** When it began, for the `since` of a hold its answer may make. */
  since: WriteStamp
  /**
   * Whether the session or tenant it began in has been let go of since: its answer then
   * leaves the person's changes and notices as they are (STY-149 S3).
   */
  letGo: () => boolean
}

/** Whether an unresolved `WriteHold` is currently blocking further writes (`STY-218` D4). */
export function useHasActiveWriteHold(): boolean {
  const store = useWriteHoldStore()
  return useSyncExternalStore(store.subscribe, store.getSnapshot) !== null
}

/**
 * Marks a write beginning in the tab's scope, as `useWriteStamp` does, with how to tell,
 * once it answers, that its session or tenant has been let go of meanwhile.
 */
export function useWriteStart(): () => WriteStart {
  const { stamp, isLetGo } = useWriteHoldStore()
  const tenantSlug = useRoadmapScope()
  return () => {
    const since = stamp(tenantSlug)
    return { since, letGo: () => isLetGo(since, tenantSlug) }
  }
}
