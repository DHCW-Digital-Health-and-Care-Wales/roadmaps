/**
 * What an API-mode tab holds for its session beside the pending edits (STY-109 D10, D14,
 * D17): the tenants it has held in its URL, and the last time it had to let go of its
 * held work without being asked, so the page can say whether changes went. In memory
 * only, like the pending-edit store, and never part of the auth state.
 */

import type { QueryClient } from "@tanstack/react-query"

import {
  type AuthClient,
  type AuthState,
  heldApiSessionOf,
} from "@/domain/auth/auth-client"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { RoadmapScratchRepositoryFor } from "@/domain/roadmap/roadmap-scratch-repository"
import { tenantQueryKey } from "@/features/auth/auth-scoped-queries"
import { createExternalStore } from "@/lib/external-store"

import {
  cachedRoadmapItems,
  cachedRoadmapListRevision,
  cachedRoadmaps,
  patchCachedScratchPresence,
} from "../hooks/roadmap-queries"
import {
  createWriteHoldStore,
  type WriteHoldStore,
} from "../write-hold/write-hold-store"
import {
  createDraftSessionStore,
  type DraftSessionStore,
} from "./draft-session-store"
import {
  createPendingChangesRegistry,
  type PendingChangesRegistry,
} from "./pending-changes-registry"
import { createPendingChangesStore } from "./pending-changes-store"
import {
  createScratchSyncRegistry,
  type ScratchSyncRegistry,
} from "./scratch-sync-registry"

/**
 * Why the tab let go of what it held: the person's own sign-out (confirmed first, when
 * changes were pending), another person's sign-in in this browser, or the tenant in the
 * tab's URL no longer being one of the person's.
 */
type DiscardReason = "sign-out" | "person-mismatch" | "tenant-removed"

/**
 * A discard the page tells the person about: destructive only if changes went (D17), and
 * a confirmation when they left the tenant themselves (STY-113 D14).
 */
type DiscardNotice =
  | {
      readonly reason: Exclude<DiscardReason, "sign-out">
      readonly changesDiscarded: boolean
    }
  | {
      readonly reason: "tenant-left"
      readonly organisation: LocalisedText
      readonly changesDiscarded: boolean
    }

export interface HeldStateSnapshot {
  readonly notice: DiscardNotice | null
  /** Tenants this tab has held in its URL as a member (D14), in the order it held them. */
  readonly tenants: ReadonlySet<string>
}

export interface HeldState {
  /** The pending edits, a store per tenant, which the providers render from. */
  readonly pendingChanges: PendingChangesRegistry
  /** The hold after a write the app couldn't read back. */
  readonly writeHold: WriteHoldStore
  /** API-mode private scratch sync controllers, one per `(tenant, roadmap)` (STY-226). */
  readonly scratchSync: ScratchSyncRegistry
  /** Per-tab draft inputs and same-roadmap snapshot return state (STY-188 D11, STY-229 S8). */
  readonly draftSession: DraftSessionStore
  readonly getSnapshot: () => HeldStateSnapshot
  readonly subscribe: (listener: () => void) => () => void
  /** Notes that the tab holds `tenantSlug` in its URL, as one of the person's tenants. */
  readonly holdTenant: (tenantSlug: string) => void
  /**
   * Notes that the person removed themselves from `tenantSlug`, so its discard, when a
   * session check no longer lists it, confirms what they did rather than telling them
   * news (STY-113 D14). Call the result to treat a removal as news again.
   */
  readonly noteLeaving: (
    tenantSlug: string,
    organisation: LocalisedText,
  ) => () => void
  /**
   * Lets go, unsent, of the pending changes, their notices and the writes held, for
   * `reason`. A sign-out or another person lets go of every tenant's, and forgets every
   * tenant held; a removed tenant (`tenantSlug`) lets go of that tenant's alone, and
   * forgets it and its cached data (STY-129 S3).
   */
  readonly discard: {
    (reason: Exclude<DiscardReason, "tenant-removed">): void
    (reason: "tenant-removed", tenantSlug: string): void
  }
  readonly dismissNotice: () => void
}

export interface HeldStateOptions {
  readonly pendingChanges: PendingChangesRegistry
  readonly writeHold: WriteHoldStore
  readonly scratchSync?: ScratchSyncRegistry | undefined
  /**
   * Whether the tenant's cached roadmap list holds any server private edits
   * (`hasScratch`, STY-198 D2–D3). Read before `forgetTenantData` clears the cache.
   */
  readonly hasCachedScratch?: ((tenantSlug: string) => boolean) | undefined
  /** Drops the data cached for one tenant. */
  readonly forgetTenantData: (tenantSlug: string) => void
}

export function createHeldState({
  pendingChanges,
  writeHold,
  scratchSync = createScratchSyncRegistry({
    pendingChanges,
    writeHold,
    scratchRepositoryFor: () => null,
    getPersonId: () => null,
  }),
  hasCachedScratch,
  forgetTenantData,
}: HeldStateOptions): HeldState {
  const draftSession = createDraftSessionStore()
  const held = createExternalStore<HeldStateSnapshot>({
    notice: null,
    tenants: new Set(),
  })
  const update = (next: Partial<HeldStateSnapshot>) => {
    held.setSnapshot({ ...held.getSnapshot(), ...next })
  }
  let leaving: {
    readonly tenantSlug: string
    readonly organisation: LocalisedText
  } | null = null

  return {
    pendingChanges,
    writeHold,
    scratchSync,
    draftSession,
    getSnapshot: held.getSnapshot,
    subscribe: held.subscribe,
    holdTenant(tenantSlug) {
      const { tenants } = held.getSnapshot()
      if (!tenants.has(tenantSlug)) {
        update({ tenants: new Set([...tenants, tenantSlug]) })
      }
    },
    noteLeaving(tenantSlug, organisation) {
      const left = { tenantSlug, organisation }
      leaving = left
      return () => {
        if (leaving === left) leaving = null
      }
    },
    discard(reason: DiscardReason, tenantSlug?: string) {
      const left = leaving
      leaving = null
      if (reason === "tenant-removed" && tenantSlug !== undefined) {
        // Read cached server scratch presence before detaching or clearing tenant queries
        // (STY-198 S2, D2–D3), then detach controllers before local discard so zero
        // DELETE is sent and late answers are ignored (STY-186 D15).
        const hadCachedScratch = hasCachedScratch?.(tenantSlug) ?? false
        scratchSync.detachTenant(tenantSlug)
        draftSession.discardTenant(tenantSlug)
        const store = pendingChanges.storeFor(tenantSlug)
        const changesDiscarded =
          store.getSnapshot().changes.size > 0 || hadCachedScratch
        store.discardAll()
        store.clearNotices()
        writeHold.discardTenant(tenantSlug)
        forgetTenantData(tenantSlug)
        const tenants = new Set(held.getSnapshot().tenants)
        tenants.delete(tenantSlug)
        const notice: DiscardNotice =
          left?.tenantSlug === tenantSlug
            ? {
                reason: "tenant-left",
                organisation: left.organisation,
                changesDiscarded,
              }
            : { reason, changesDiscarded }
        update({ notice, tenants })
        return
      }
      // Measure unsynced local edits before detaching controllers so person-mismatch only
      // claims edits were lost when unsynced local work existed (STY-198 S2), then detach
      // every controller before local discard so zero DELETE is sent (STY-186 D15).
      const notice: DiscardNotice | null =
        reason === "person-mismatch"
          ? {
              reason,
              changesDiscarded: scratchSync.unsyncedRoadmapCount() > 0,
            }
          : null
      scratchSync.detachAll()
      draftSession.discardAll()
      pendingChanges.discardAll()
      pendingChanges.clearNotices()
      writeHold.discardAll()
      update({ notice, tenants: new Set() })
    },
    dismissNotice() {
      update({ notice: null })
    },
  }
}

export interface AppHeldStateOptions {
  readonly scratchRepositoryFor?: RoadmapScratchRepositoryFor | undefined
  /** Late-bound auth client reader for same-person resume and 401 expiry reporting. */
  readonly getAuthClient?:
    | (() => Pick<AuthClient, "getSnapshot" | "reportUnauthenticated">)
    | undefined
}

/** The app's one held state, over the query cache its tenants' data lives in. */
export function createAppHeldState(
  queryClient: QueryClient,
  options: AppHeldStateOptions = {},
): HeldState {
  // Pending orders settle against a roadmap's items as cached under its own tenant
  // (STY-050, STY-129 S3).
  const pendingChanges = createPendingChangesRegistry((tenantSlug) =>
    createPendingChangesStore((roadmapId) =>
      cachedRoadmapItems(queryClient, tenantSlug, roadmapId),
    ),
  )
  const writeHold = createWriteHoldStore()
  const { getAuthClient } = options
  const scratchSync = createScratchSyncRegistry({
    pendingChanges,
    writeHold,
    scratchRepositoryFor: options.scratchRepositoryFor ?? (() => null),
    getPersonId: () =>
      getAuthClient
        ? (heldApiSessionOf(getAuthClient().getSnapshot())?.personId ?? null)
        : null,
    getItems: (tenantSlug, roadmapId) =>
      cachedRoadmapItems(queryClient, tenantSlug, roadmapId),
    getListRevision: (tenantSlug) =>
      cachedRoadmapListRevision(queryClient, tenantSlug),
    onScratchPresenceConfirmed: (
      tenantSlug,
      roadmapId,
      hasScratch,
      confirmation,
    ) => {
      patchCachedScratchPresence(
        queryClient,
        tenantSlug,
        roadmapId,
        hasScratch,
        confirmation,
      )
    },
    ...(getAuthClient && {
      onUnauthenticated: () => {
        getAuthClient().reportUnauthenticated()
      },
    }),
  })
  return createHeldState({
    pendingChanges,
    writeHold,
    scratchSync,
    hasCachedScratch: (tenantSlug) =>
      cachedRoadmaps(queryClient, tenantSlug)?.some(
        (roadmap) => roadmap.hasScratch,
      ) ?? false,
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

/**
 * Connects `heldState.scratchSync` to `authClient` state transitions (`expired →
 * connected` same-person auto-resume and let-go isolation, STY-186 D10, D15), returning
 * the unsubscribe handle.
 */
export function syncScratchWithAuth(
  authClient: Pick<AuthClient, "getSnapshot" | "subscribe">,
  heldState: HeldState,
): () => void {
  const unsubscribe = authClient.subscribe(() => {
    heldState.scratchSync.handleAuthState(authClient.getSnapshot())
  })
  heldState.scratchSync.handleAuthState(authClient.getSnapshot())
  return unsubscribe
}
