/**
 * The pending-edit store (EPC-005 "The pending-edit store"): every roadmap's pending
 * edits, which publishes are under way and what the last one came to. One per app, in
 * memory only: never written to storage or the URL, so a reload loses it (the browser
 * asks first). Not auth-scoped: Disconnect keeps it unless the Product Lead discards.
 */

import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  type Conflict,
  type ItemTarget,
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { AppErrorKind } from "@/lib/errors"
import { createExternalStore } from "@/lib/external-store"

import { openConflicts } from "./conflicts"
import { countChanges } from "./pending-changes"
import { settleOrders } from "./pending-orders"
import type { RetiredTags, UnlistedNames } from "./unlisted-names"

/**
 * What saving pending edits is called: `"publish"` or `"save"` in Google Sheets mode
 * (STY-025 S11), or `"draft"` in API mode where Save writes only to the shared draft
 * without publishing (STY-187 D7).
 */
export type PublishAction = "publish" | "save" | "draft"

/** What publishing changes is called in Google Sheets mode (S11). */
export function actionWhile(published: boolean): "publish" | "save" {
  return published ? "publish" : "save"
}

/** What publishing `roadmap` is called on cards and in Google Sheets mode (S11, STY-187 D7). */
export function publishAction(roadmap: Roadmap): "publish" | "save" {
  return actionWhile(roadmap.published)
}

/** What editing and saving `roadmap`'s pending changes is called in this mode (STY-187 D7). */
export function editAction(
  roadmap: Roadmap,
  draftMode: boolean,
): PublishAction {
  return draftMode ? "draft" : publishAction(roadmap)
}

/**
 * Confirmed saved snapshot pinned by `POST …/save` for post-save `Publish now…` (`2C2`,
 * STY-187 D8, D9): `expectedPublishedSnapshotId` stays frozen from the save response so
 * a co-lead publish in the meantime still trips `409 roadmap.publication_conflict`.
 */
export interface PinnedDraftPublish {
  readonly snapshotId: string
  readonly expectedPublishedSnapshotId: string | null
}

/**
 * Whether `notice` is a draft-save outcome (`2C2` confirmation or `not-published`
 * incomplete-publication warning) that carries a draft-scoped `Publish now…` lifecycle
 * (cleared on a new user edit, controller reset, or once its pinned snapshot publishes;
 * STY-187 D9, STY-217).
 */
function isDraftSavedNotice(
  notice: PublishNotice | undefined,
): notice is
  | (Extract<PublishNotice, { kind: "published" }> & { action: "draft" })
  | Extract<PublishNotice, { kind: "saved-not-published" }> {
  return (
    notice?.kind === "saved-not-published" ||
    (notice?.kind === "published" &&
      notice.action === "draft" &&
      !notice.savedAndPublished)
  )
}

/** Returns the pinned publish target of a draft-save notice (`2C2` or `saved-not-published`), or `undefined`. */
export function pinnedDraftPublish(
  notice: PublishNotice | undefined,
): PinnedDraftPublish | undefined {
  return isDraftSavedNotice(notice) ? notice.pinnedPublish : undefined
}

/**
 * What the last publish or draft save of a roadmap came to, as its page says it.
 * Note: `kind: "published"` means the write succeeded — published, saved, or saved to
 * the shared draft according to `action` (`"draft"` never makes anything public).
 */
export type PublishNotice = { action: PublishAction } & (
  | {
      kind: "published"
      readonly pinnedPublish?: PinnedDraftPublish | undefined
      /** True for API-mode atomic `POST …/save-and-publish` (`2B4`, STY-217). */
      readonly savedAndPublished?: true | undefined
    }
  /**
   * An earlier draft save had already landed when `Save and publish` ran, so nothing was
   * published yet (`Publish now…` offers guarded confirmation when pinned, STY-217).
   */
  | {
      kind: "saved-not-published"
      readonly pinnedPublish?: PinnedDraftPublish | undefined
    }
  /**
   * Nothing was written: a co-lead changed what was edited or reordered (`conflicts`,
   * those still to decide in the review), or edited items are gone (`removed`, as
   * loaded; their changes are already discarded). Gone once nothing is left of
   * either.
   */
  | {
      kind: "refused"
      conflicts: readonly Conflict[]
      removed: readonly ItemTarget[]
    }
  /**
   * Nothing was written: choices it sent are no longer listed, by name as the lists
   * named them when it began (STY-149 S3). The changes stay pending, to be changed.
   */
  | { kind: "not-listed"; unlisted: readonly UnlistedNames[] }
  /**
   * API mode alone: nothing was saved, the tenant being at its limit of tags, which left
   * the new tags `overLimit` out; `retired` names any retired ones too, by item (CHO-082
   * S2, STY-271 S3). The changes stay pending, to be changed.
   */
  | {
      kind: "tag-limit-reached"
      overLimit: readonly LocalisedText[]
      retired: readonly RetiredTags[]
    }
  /** Stored snapshot could not be read on atomic `POST …/save-and-publish` (`409 roadmap.snapshot_unreadable`). */
  | { kind: "snapshot-unreadable" }
  | {
      kind: "failed"
      error: AppErrorKind
      /** True when an API-mode atomic `POST …/save-and-publish` failed (`STY-217`). */
      readonly savedAndPublished?: true | undefined
    }
)

export interface PendingChangesSnapshot {
  readonly changes: ReadonlyMap<string, RoadmapChanges>
  readonly publishing: ReadonlySet<string>
  readonly notices: ReadonlyMap<string, PublishNotice>
  /**
   * Roadmaps found gone from the list while they had changes, which were discarded
   * (S6): until a list holds them again, their page says so.
   */
  readonly removed: ReadonlySet<string>
}

/**
 * Whether a roadmap's changes can be discarded: not while a publish of them is under way.
 */
export function discardable(
  snapshot: PendingChangesSnapshot,
  roadmapId: string,
): boolean {
  return !snapshot.publishing.has(roadmapId)
}

/**
 * Whether a `store.update` came from a user edit/undo (`"user"`, the default) or from
 * non-user reconciliation/settlement (`"reconcile"`). Every write that is not a user's
 * edit or undo must pass `{ source: "reconcile" }`.
 */
export type PendingUpdateSource = "user" | "reconcile"

interface RoadmapChangeHandlers {
  readonly onUpdate: (
    changes: RoadmapChanges | undefined,
    previous: RoadmapChanges | undefined,
    source: PendingUpdateSource,
  ) => void
  readonly onDiscard: () => void
}

export interface PendingChangesStore {
  readonly getSnapshot: () => PendingChangesSnapshot
  readonly subscribe: (listener: () => void) => () => void
  /**
   * Subscribes to per-roadmap edit updates and lifecycle discards: `onUpdate` fires on
   * `update(roadmapId, ...)` (including when an edit or undo leaves none), while
   * `onDiscard` fires on `discard`, `discardAll` and `removeRoadmap` so an attached
   * scratch controller detaches synchronously without sending a zero-edit delete
   * (STY-186 D15).
   */
  readonly subscribeChanges: (
    roadmapId: string,
    handlers: RoadmapChangeHandlers,
  ) => () => void
  /**
   * Replaces a roadmap's changes with `edit`'s result, its pending orders settled
   * against the roadmap's items as last read (`settleOrders`); none left removes the
   * entry. Defaults to `source: "user"`; every write that is not a user edit or undo
   * (read reconciliation, publish settlement, refusal clean-up) must pass
   * `{ source: "reconcile" }`.
   */
  readonly update: (
    roadmapId: string,
    edit: (changes: RoadmapChanges) => RoadmapChanges,
    options?: { readonly source?: PendingUpdateSource | undefined },
  ) => void
  /** Forgets a roadmap's changes. */
  readonly discard: (roadmapId: string) => void
  readonly discardAll: () => void
  /** Marks a publish as under way: `false`, and nothing changes, when one already is. */
  readonly startPublish: (roadmapId: string) => boolean
  /** Ends a publish and records what it came to, if its page should say. */
  readonly finishPublish: (
    roadmapId: string,
    notice: PublishNotice | null,
  ) => void
  /** Records what a publish came to, once it is read back after a hold (DEF-015). */
  readonly showNotice: (roadmapId: string, notice: PublishNotice) => void
  readonly clearNotice: (roadmapId: string) => void
  /**
   * Clears a post-save `2C2` draft confirmation for `roadmapId` (optionally only when it
   * pins `snapshotId`), leaving non-draft and error/refusal notices untouched (STY-187 D9).
   */
  readonly clearDraftNotice: (roadmapId: string, snapshotId?: string) => void
  /** Forgets every roadmap's notice, as Disconnect does. */
  readonly clearNotices: () => void
  /** Discards the changes of a roadmap gone from the list, and remembers it gone. */
  readonly removeRoadmap: (roadmapId: string) => void
  /** Forgets that these roadmaps were gone, now a list holds them again. */
  readonly restoreRoadmaps: (roadmapIds: Iterable<string>) => void
}

const EMPTY: PendingChangesSnapshot = {
  changes: new Map(),
  publishing: new Set(),
  notices: new Map(),
  removed: new Set(),
}

/**
 * The store. `itemsOf` gives a roadmap's items as last read, if they are read: every
 * change is settled against them, so a pending order follows a move, a new item, a
 * decision in the review or a read as soon as it is made, whatever made it (STY-050
 * S5, S9, S13). Without them, as while disconnected, an order waits as it is.
 */
export function createPendingChangesStore(
  itemsOf: (roadmapId: string) => readonly RoadmapItem[] | undefined = () =>
    undefined,
): PendingChangesStore {
  const store = createExternalStore(EMPTY)
  const changeListeners = new Map<string, Set<RoadmapChangeHandlers>>()
  const notifyUpdate = (
    roadmapId: string,
    changes: RoadmapChanges | undefined,
    previous: RoadmapChanges | undefined,
    source: PendingUpdateSource,
  ) => {
    const listeners = changeListeners.get(roadmapId)
    if (!listeners) return
    for (const listener of [...listeners]) {
      listener.onUpdate(changes, previous, source)
    }
  }
  const notifyDiscard = (roadmapId: string) => {
    const listeners = changeListeners.get(roadmapId)
    if (!listeners) return
    for (const listener of [...listeners]) listener.onDiscard()
  }
  const notifyDiscardAll = () => {
    for (const roadmapId of [...changeListeners.keys()]) {
      notifyDiscard(roadmapId)
    }
  }
  const patch = (next: Partial<PendingChangesSnapshot>) => {
    const snapshot = { ...store.getSnapshot(), ...next }
    store.setSnapshot({
      ...snapshot,
      notices: retireDecided(snapshot.notices, snapshot.changes),
    })
  }

  return {
    getSnapshot: store.getSnapshot,
    subscribe: store.subscribe,
    subscribeChanges(roadmapId, handlers) {
      let listeners = changeListeners.get(roadmapId)
      if (!listeners) {
        listeners = new Set()
        changeListeners.set(roadmapId, listeners)
      }
      listeners.add(handlers)
      return () => {
        const current = changeListeners.get(roadmapId)
        if (!current) return
        current.delete(handlers)
        if (current.size === 0) changeListeners.delete(roadmapId)
      }
    },
    update(roadmapId, edit, options) {
      const { changes, notices } = store.getSnapshot()
      const current = changes.get(roadmapId)
      const edited = edit(current ?? NO_CHANGES)
      const items = itemsOf(roadmapId)
      const next = items ? settleOrders(edited, items) : edited
      const emptied = countChanges(next) === 0
      if (next === current || (emptied && current === undefined)) return
      const source = options?.source ?? "user"
      const updated = new Map(changes)
      if (emptied) updated.delete(roadmapId)
      else updated.set(roadmapId, next)
      const notice = notices.get(roadmapId)
      const clearDraftNotice = source === "user" && isDraftSavedNotice(notice)
      if (clearDraftNotice) {
        const remainingNotices = new Map(notices)
        remainingNotices.delete(roadmapId)
        patch({ changes: updated, notices: remainingNotices })
      } else {
        patch({ changes: updated })
      }
      notifyUpdate(roadmapId, emptied ? undefined : next, current, source)
    },
    discard(roadmapId) {
      const { changes } = store.getSnapshot()
      if (changes.has(roadmapId)) {
        const remaining = new Map(changes)
        remaining.delete(roadmapId)
        patch({ changes: remaining })
      }
      notifyDiscard(roadmapId)
    },
    discardAll() {
      if (store.getSnapshot().changes.size > 0) patch({ changes: new Map() })
      notifyDiscardAll()
    },
    startPublish(roadmapId) {
      const { publishing, notices } = store.getSnapshot()
      if (publishing.has(roadmapId)) return false
      const remaining = new Map(notices)
      remaining.delete(roadmapId)
      patch({
        publishing: new Set([...publishing, roadmapId]),
        notices: remaining,
      })
      return true
    },
    finishPublish(roadmapId, notice) {
      const { publishing, notices } = store.getSnapshot()
      const stillPublishing = new Set(publishing)
      stillPublishing.delete(roadmapId)
      const updated = new Map(notices)
      if (notice) updated.set(roadmapId, notice)
      patch({ publishing: stillPublishing, notices: updated })
    },
    showNotice(roadmapId, notice) {
      const updated = new Map(store.getSnapshot().notices)
      updated.set(roadmapId, notice)
      patch({ notices: updated })
    },
    clearNotice(roadmapId) {
      const { notices } = store.getSnapshot()
      if (!notices.has(roadmapId)) return
      const remaining = new Map(notices)
      remaining.delete(roadmapId)
      patch({ notices: remaining })
    },
    clearDraftNotice(roadmapId, snapshotId) {
      const { notices } = store.getSnapshot()
      const current = notices.get(roadmapId)
      if (!isDraftSavedNotice(current)) return
      if (
        snapshotId !== undefined &&
        current.pinnedPublish?.snapshotId !== snapshotId
      ) {
        return
      }
      const remaining = new Map(notices)
      remaining.delete(roadmapId)
      patch({ notices: remaining })
    },
    clearNotices() {
      if (store.getSnapshot().notices.size > 0) patch({ notices: new Map() })
    },
    removeRoadmap(roadmapId) {
      const { changes, notices, removed } = store.getSnapshot()
      if (changes.has(roadmapId)) {
        const remaining = new Map(changes)
        remaining.delete(roadmapId)
        const otherNotices = new Map(notices)
        otherNotices.delete(roadmapId)
        patch({
          changes: remaining,
          notices: otherNotices,
          removed: new Set([...removed, roadmapId]),
        })
      }
      notifyDiscard(roadmapId)
    },
    restoreRoadmaps(roadmapIds) {
      const { removed } = store.getSnapshot()
      const back = [...roadmapIds].filter((id) => removed.has(id))
      if (back.length === 0) return
      patch({
        removed: new Set([...removed].filter((id) => !back.includes(id))),
      })
    },
  }
}

/**
 * `notices` without each refusal's conflicts that are decided, however (a decision in the
 * review, Undo, a discard or a read), so a later edit of the field cannot reopen one; a
 * refusal left with nothing to say is gone. `notices` itself when nothing changes. What
 * is still open is `openConflicts`' rule, which the review shows by too.
 */
function retireDecided(
  notices: ReadonlyMap<string, PublishNotice>,
  changes: ReadonlyMap<string, RoadmapChanges>,
): ReadonlyMap<string, PublishNotice> {
  let retired: Map<string, PublishNotice> | undefined
  for (const [roadmapId, notice] of notices) {
    if (notice.kind !== "refused") continue
    const open = new Set<Conflict>(
      openConflicts(notice.conflicts, changes.get(roadmapId)).map(
        ({ conflict }) => conflict,
      ),
    )
    if (open.size === notice.conflicts.length) continue
    retired ??= new Map(notices)
    const conflicts = notice.conflicts.filter((each) => open.has(each))
    if (conflicts.length === 0 && notice.removed.length === 0) {
      retired.delete(roadmapId)
    } else {
      retired.set(roadmapId, { ...notice, conflicts })
    }
  }
  return retired ?? notices
}
