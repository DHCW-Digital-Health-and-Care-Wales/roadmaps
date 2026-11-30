/**
 * What an API-mode tab holds for its session beside the pending edits (STY-109 D10, D14,
 * D17): the tenants it has held in its URL, and the last time it had to let go of its
 * held work without being asked, so the page can say whether changes went. In memory
 * only, like the pending-edit store, and never part of the auth state.
 */

import type { QueryClient } from "@tanstack/react-query"

import type { AuthState } from "@/domain/auth/auth-client"
import { createExternalStore } from "@/lib/external-store"

import { cachedRoadmapItems, tenantQueryKey } from "../hooks/roadmap-queries"
import {
  createWriteHoldStore,
  type WriteHoldStore,
} from "../write-hold/write-hold-store"
import {
  createPendingChangesStore,
  type PendingChangesStore,
} from "./pending-changes-store"

/**
 * Why the tab let go of what it held: the person's own sign-out (confirmed first, when
 * changes were pending), another person's sign-in in this browser, or the tenant in the
 * tab's URL no longer being one of the person's.
 */
export type DiscardReason = "sign-out" | "person-mismatch" | "tenant-removed"

/** A discard the page tells the person about: destructive only if changes went (D17). */
export interface DiscardNotice {
  readonly reason: Exclude<DiscardReason, "sign-out">
  readonly changesDiscarded: boolean
}

export interface HeldStateSnapshot {
  readonly notice: DiscardNotice | null
  /** Tenants this tab has held in its URL as a member (D14), in the order it held them. */
  readonly tenants: ReadonlySet<string>
}

export interface HeldState {
  /** The pending edits, which the providers render from. */
  readonly pendingChanges: PendingChangesStore
  /** The hold after a write the app couldn't read back. */
  readonly writeHold: WriteHoldStore
  readonly getSnapshot: () => HeldStateSnapshot
  readonly subscribe: (listener: () => void) => () => void
  /** Notes that the tab holds `tenantSlug` in its URL, as one of the person's tenants. */
  readonly holdTenant: (tenantSlug: string) => void
  /**
   * Lets go, unsent, of the pending changes, their notices and any write hold, for
   * `reason`. A sign-out or another person forgets every tenant held; a removed tenant
   * (`tenantSlug`) forgets that one and its cached data.
   */
  readonly discard: (reason: DiscardReason, tenantSlug?: string) => void
  readonly dismissNotice: () => void
}

export interface HeldStateOptions {
  readonly pendingChanges: PendingChangesStore
  readonly writeHold: WriteHoldStore
  /** Drops the data cached for one tenant. */
  readonly forgetTenantData: (tenantSlug: string) => void
}

export function createHeldState({
  pendingChanges,
  writeHold,
  forgetTenantData,
}: HeldStateOptions): HeldState {
  const store = createExternalStore<HeldStateSnapshot>({
    notice: null,
    tenants: new Set(),
  })
  const update = (next: Partial<HeldStateSnapshot>) => {
    store.setSnapshot({ ...store.getSnapshot(), ...next })
  }

  return {
    pendingChanges,
    writeHold,
    getSnapshot: store.getSnapshot,
    subscribe: store.subscribe,
    holdTenant(tenantSlug) {
      const { tenants } = store.getSnapshot()
      if (!tenants.has(tenantSlug)) {
        update({ tenants: new Set([...tenants, tenantSlug]) })
      }
    },
    discard(reason, tenantSlug) {
      const changesDiscarded = pendingChanges.getSnapshot().changes.size > 0
      pendingChanges.discardAll()
      pendingChanges.clearNotices()
      const hold = writeHold.getSnapshot()
      if (hold) writeHold.release(hold.writes)

      if (reason === "tenant-removed") {
        const tenants = new Set(store.getSnapshot().tenants)
        if (tenantSlug !== undefined) {
          tenants.delete(tenantSlug)
          forgetTenantData(tenantSlug)
        }
        update({ notice: { reason, changesDiscarded }, tenants })
        return
      }
      update({
        notice: reason === "sign-out" ? null : { reason, changesDiscarded },
        tenants: new Set(),
      })
    },
    dismissNotice() {
      update({ notice: null })
    },
  }
}

/** The app's one held state, over the query cache its tenants' data lives in. */
export function createAppHeldState(queryClient: QueryClient): HeldState {
  return createHeldState({
    // Pending orders settle against a roadmap's items as cached, under whichever tenant
    // read them (STY-050).
    pendingChanges: createPendingChangesStore((roadmapId) =>
      cachedRoadmapItems(queryClient, roadmapId),
    ),
    writeHold: createWriteHoldStore(),
    forgetTenantData: (tenantSlug) => {
      queryClient.removeQueries({ queryKey: tenantQueryKey(tenantSlug) })
    },
  })
}

/**
 * Wires `discard` to the end of an API session (STY-109 D10): a confirmed sign-out, a 401
 * while signing out, or another person's session. Call it from the auth client's
 * `onSignOut`, once the state says which.
 */
export function discardOnSignOut(heldState: HeldState, state: AuthState): void {
  heldState.discard(
    state.status === "ready" && state.lastError === "person-mismatch"
      ? "person-mismatch"
      : "sign-out",
  )
}
