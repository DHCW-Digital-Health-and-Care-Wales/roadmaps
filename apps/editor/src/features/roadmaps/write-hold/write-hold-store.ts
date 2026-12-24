/**
 * The write hold (DEF-015): after a write the app couldn't read back, the whole app waits
 * behind one dialog until a Refresh reads what the data source now holds. One per app, in
 * memory only, so a reload ends it.
 */

import type { AppErrorKind } from "@/lib/errors"
import { createExternalStore } from "@/lib/external-store"

/** The write held, as its dialog names it. */
type HeldWrite =
  /** The Publish changes, Save changes or Save to shared draft of a roadmap's pending edits. */
  | "publish"
  | "save"
  | "draft"
  /** A roadmap published, with any pending edits, or unpublished. */
  | "published"
  | "unpublished"
  /** A roadmap added. */
  | "added"
  /** A family added or changed. */
  | "family"
  /** A category added or changed. */
  | "category"
  /** An organisation added. */
  | "organisation"
  /** A roadmap matched to its family and category. */
  | "matched"

/** What a Refresh reads: the roadmap list, a shared list or one roadmap's items. */
export type HoldRead =
  | "roadmaps"
  | "families"
  | "categories"
  | "organisations"
  | { readonly items: string }

export interface WriteHoldRequest {
  readonly write: HeldWrite
  /**
   * `true` once the write landed and the read after it failed; `false` once its answer
   * was lost, so it may or may not have landed.
   */
  readonly landed: boolean
  /**
   * The API tenant the write was made in, whose repository and keys a Refresh reads
   * through; `null` in Sheets mode (STY-129 S3).
   */
  readonly tenantSlug: string | null
  /** What a Refresh must read before the hold ends. */
  readonly reads: readonly HoldRead[]
  /**
   * When the write began (`WriteHoldStore.stamp`), for a write that can answer after
   * its session or tenant was let go of: one begun before that holds nothing.
   */
  readonly since?: WriteStamp | undefined
}

/** When a write began, as the hold counts the sessions and tenants let go of. */
export interface WriteStamp {
  readonly sessions: number
  readonly tenant: number
}

/** One read a Refresh makes, under the tenant whose data it reads. */
export interface ScopedHoldRead {
  readonly tenantSlug: string | null
  readonly read: HoldRead
}

type HoldRefresh =
  | { readonly status: "idle" }
  | { readonly status: "reading" }
  | { readonly status: "failed"; readonly error: AppErrorKind }

export interface WriteHold {
  /** The first write still held, which the dialog names. */
  readonly request: WriteHoldRequest
  /** What a Refresh reads: every held write's reads, each once, under its tenant. */
  readonly reads: readonly ScopedHoldRead[]
  /**
   * How many writes the hold has taken since it began, so a Refresh tells whether one
   * joined while it read.
   */
  readonly writes: number
  readonly refresh: HoldRefresh
}

export interface WriteHoldStore {
  readonly getSnapshot: () => WriteHold | null
  readonly subscribe: (listener: () => void) => () => void
  /**
   * Holds the app for `request`, or adds its reads to the hold under way; settles once
   * the hold ends, or once its tenant is let go of. A write begun before its session or
   * tenant was let go of (`since`) holds nothing, and settles at once (STY-129 S3).
   */
  readonly hold: (request: WriteHoldRequest) => Promise<void>
  /** Marks a write beginning in `tenantSlug`'s scope, for its `since`. */
  readonly stamp: (tenantSlug: string | null) => WriteStamp
  /**
   * Whether the session, or `tenantSlug`, of a write begun at `since` has been let go
   * of since: its answer then changes nothing the person held (STY-149 S3).
   */
  readonly isLetGo: (since: WriteStamp, tenantSlug: string | null) => boolean
  readonly setRefresh: (refresh: HoldRefresh) => void
  /**
   * Ends the hold, settling every `hold` made, unless more than `writes` are held: a
   * write held since the Refresh began may have changed what it read. Tells whether it
   * ended.
   */
  readonly release: (writes: number) => boolean
  /**
   * Lets go of the writes held for `tenantSlug`, and their reads, settling them: the
   * tenant is no longer the person's (D14). The hold ends once nothing else is held.
   */
  readonly discardTenant: (tenantSlug: string) => void
  /**
   * Lets go of every write held, settling them, and of any begun before: the session
   * ended, or another person signed in (STY-109 D10).
   */
  readonly discardAll: () => void
}

interface Held {
  readonly request: WriteHoldRequest
  readonly settle: () => void
}

export function createWriteHoldStore(): WriteHoldStore {
  const store = createExternalStore<WriteHold | null>(null)
  let held: Held[] = []
  // How many times every session's writes, or one tenant's, were let go of.
  let sessions = 0
  const tenants = new Map<string, number>()
  const stamp = (tenantSlug: string | null): WriteStamp => ({
    sessions,
    tenant: tenantSlug === null ? 0 : (tenants.get(tenantSlug) ?? 0),
  })
  const isLetGo = (since: WriteStamp, tenantSlug: string | null) => {
    const now = stamp(tenantSlug)
    return since.sessions !== now.sessions || since.tenant !== now.tenant
  }
  const stale = ({ since, tenantSlug }: WriteHoldRequest) =>
    since !== undefined && isLetGo(since, tenantSlug)

  /** The hold for what is `held`, keeping the count and the Refresh's status. */
  const show = (writes: number, refresh: HoldRefresh) => {
    const [first] = held
    if (!first) {
      store.setSnapshot(null)
      return
    }
    const reads: ScopedHoldRead[] = []
    for (const { request } of held) {
      for (const read of request.reads) {
        const scoped = { tenantSlug: request.tenantSlug, read }
        if (!reads.some((each) => sameRead(each, scoped))) reads.push(scoped)
      }
    }
    store.setSnapshot({ request: first.request, reads, writes, refresh })
  }

  return {
    getSnapshot: store.getSnapshot,
    subscribe: store.subscribe,
    hold(request) {
      if (stale(request)) return Promise.resolve()
      const current = store.getSnapshot()
      return new Promise((resolve) => {
        held = [...held, { request, settle: resolve }]
        show((current?.writes ?? 0) + 1, current?.refresh ?? { status: "idle" })
      })
    },
    setRefresh(refresh) {
      const current = store.getSnapshot()
      if (current) store.setSnapshot({ ...current, refresh })
    },
    release(writes) {
      if (store.getSnapshot()?.writes !== writes) return false
      const released = held
      held = []
      store.setSnapshot(null)
      for (const { settle } of released) settle()
      return true
    },
    stamp,
    isLetGo,
    discardTenant(tenantSlug) {
      tenants.set(tenantSlug, (tenants.get(tenantSlug) ?? 0) + 1)
      const current = store.getSnapshot()
      if (!current) return
      const discarded = held.filter(
        ({ request }) => request.tenantSlug === tenantSlug,
      )
      if (discarded.length === 0) return
      held = held.filter(({ request }) => request.tenantSlug !== tenantSlug)
      show(current.writes, current.refresh)
      for (const { settle } of discarded) settle()
    },
    discardAll() {
      sessions += 1
      const released = held
      held = []
      store.setSnapshot(null)
      for (const { settle } of released) settle()
    },
  }
}

function sameRead(a: ScopedHoldRead, b: ScopedHoldRead): boolean {
  if (a.tenantSlug !== b.tenantSlug) return false
  if (typeof a.read === "string" || typeof b.read === "string") {
    return a.read === b.read
  }
  return a.read.items === b.read.items
}
