import { createContext, use, useCallback } from "react"

import { RoadmapScopeContext } from "../roadmap-scope"
import type { WriteHoldRequest, WriteHoldStore } from "./write-hold-store"

/** Provided by `WriteHoldProvider`; read it through `useWriteHold`. */
export const WriteHoldContext = createContext<WriteHoldStore | null>(null)

function useWriteHoldStore(): WriteHoldStore {
  const store = use(WriteHoldContext)
  if (!store) {
    throw new Error("useWriteHold must be used within a WriteHoldProvider")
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
  const tenantSlug = use(RoadmapScopeContext)
  return useCallback(
    (request) => hold({ ...request, tenantSlug }),
    [hold, tenantSlug],
  )
}
