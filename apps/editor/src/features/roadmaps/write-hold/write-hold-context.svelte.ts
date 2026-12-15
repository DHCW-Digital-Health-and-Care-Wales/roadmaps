import { getContext, setContext } from "svelte"

import { useRoadmapScope } from "../roadmap-scope.svelte.ts"
import type {
  WriteHoldRequest,
  WriteHoldStore,
  WriteStamp,
} from "./write-hold-store"

const WRITE_HOLD_KEY = Symbol("WriteHoldContext")

/** Provides the app's write-hold store to descendant components. */
export function setWriteHoldStore(store: WriteHoldStore): WriteHoldStore {
  return setContext(WRITE_HOLD_KEY, store)
}

/** Reads the raw write-hold store from context; throws outside `setWriteHoldStore()`. */
export function useWriteHoldController(): WriteHoldStore {
  const store = getContext<WriteHoldStore | undefined>(WRITE_HOLD_KEY)
  if (!store) {
    throw new Error(
      "useWriteHoldController must be used after setWriteHoldStore()",
    )
  }
  return store
}

/** A write to hold the app for, made in the tab's scope. */
export type ScopeWriteHoldRequest = Omit<WriteHoldRequest, "tenantSlug">

/**
 * Holds the whole app after a write it couldn't read back, until a Refresh reads it
 * (DEF-015); what it returns settles once the hold ends. The write is held under the
 * tab's scope at call time, so the Refresh reads that tenant's data (STY-129 S3).
 */
export function useWriteHold(): (
  request: ScopeWriteHoldRequest,
) => Promise<void> {
  const store = useWriteHoldController()
  const scope = useRoadmapScope()
  return (request) => store.hold({ ...request, tenantSlug: scope.current })
}

/**
 * Marks a write beginning in the tab's scope, for the `since` of a hold its answer may
 * make, so a write whose session or tenant is let go of before it answers holds nothing
 * (STY-129 S3).
 */
export function useWriteStamp(): () => WriteStamp {
  const store = useWriteHoldController()
  const scope = useRoadmapScope()
  return () => store.stamp(scope.current)
}

/** A write beginning in the tab's scope, as `useWriteStart` marks it. */
export interface WriteStart {
  /** When it began, for the `since` of a hold its answer may make. */
  readonly since: WriteStamp
  /**
   * Whether the session or tenant it began in has been let go of since: its answer then
   * leaves the person's changes and notices as they are (STY-149 S3).
   */
  readonly letGo: () => boolean
}

/**
 * Marks a write beginning in the tab's scope, as `useWriteStamp` does, with how to tell,
 * once it answers, that its session or tenant has been let go of meanwhile. Captures
 * `tenantSlug` at write start so switching tenants never mixes scopes.
 */
export function useWriteStart(): () => WriteStart {
  const store = useWriteHoldController()
  const scope = useRoadmapScope()
  return () => {
    const tenantSlug = scope.current
    const since = store.stamp(tenantSlug)
    return { since, letGo: () => store.isLetGo(since, tenantSlug) }
  }
}
