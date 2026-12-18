/**
 * Single-writer private server scratch sync, Save and Discard controller for one
 * `(tenantSlug, roadmapId)` pair in API mode (STY-226, STY-186 D2–D6, D8–D16).
 *
 * Lives outside React (`useSyncExternalStore` compatible) so React StrictMode double
 * renders never start duplicate `GET`/`PUT` requests or self-`409`. At most one
 * scratch/save request runs at a time per roadmap, coalescing edits while a `PUT` is
 * in flight and handing every returned `version` forward.
 */

import { removalOf } from "@/domain/roadmap/item-removal"
import {
  EDITABLE_ITEM_FIELDS,
  EDITABLE_ROADMAP_FIELDS,
  type EditableItemField,
  type EditableRoadmapField,
  type FieldChange,
  type ItemChanges,
  type ItemRemoval,
  markedUpdated,
  NO_CHANGES,
  type NotListedRefusal,
  pendingTags as pendingItemTags,
  type RoadmapChanges,
  sameTarget,
  tagNameKey,
  tagsOf,
  type Conflict,
} from "@/domain/roadmap/roadmap-changes"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type {
  RoadmapScratchRepository,
  SaveScratchMode,
  ScratchTag,
  TagResolutionRequest,
  WriteScratchOutcome,
} from "@/domain/roadmap/roadmap-scratch-repository"
import { unsyncedChanges } from "@/domain/roadmap/unsynced-changes"
import { AppError, type AppErrorKind, toAppError } from "@/lib/errors"

import type { WriteHoldStore, WriteStamp } from "../write-hold/write-hold-store"
import {
  applyItemChanges,
  countChanges,
  reconcileItems,
  reconcileRoadmap,
  settlePublished,
  settleReadBack,
  shownNewItem,
} from "./pending-changes"
import type { PendingChangesStore } from "./pending-changes-store"
import { settleOrders } from "./pending-orders"

type ScratchSyncPhase =
  | "idle"
  | "loading"
  | "load-failed"
  | "synced"
  | "syncing"
  | "saving"
  | "discarding"
  | "sync-failed"
  | "sync-invalid"
  | "stale-conflict"
  | "unreadable"
  | "forbidden"
  | "not-found"
  | "unauthenticated"

/** What `GET …/scratch` found after `409 scratch.version_conflict` (`1A3`, D2–D3). */
type ConflictServerState = "newer-scratch" | "absent" | "check-failed"

interface ScratchSyncSnapshot {
  readonly phase: ScratchSyncPhase
  /** Server scratch version currently tracked by this controller, or `null`. */
  readonly version: string | null
  /** Items revision the tracked scratch's bases were read at, or `null`. */
  readonly baseRevision: number | null
  /** Epoch milliseconds of the last confirmed server scratch write, or `null`. */
  readonly updatedAt: number | null
  /** User-visible unsynced edit count vs `lastSyncedChanges` (including undo, D11). */
  readonly unsyncedCount: number
  /**
   * Whether the tab holds unsynced or in-flight work for this roadmap (including
   * dormant diffs, pending tag rewrites, failed syncs, in-flight requests or `403`
   * tab-only edits; STY-198 S1).
   */
  readonly hasUnsyncedWork: boolean
  /**
   * Whether page edit controls must be held (`aria-disabled`, D12): `true` during
   * initial `GET`, initial-load failure, `1A3` stale-tab `409` and `1A6` unreadable.
   */
  readonly editingHeld: boolean
  /** Active error kind for `load-failed`, `sync-failed` (`1A2`) or `unreadable` discard failure. */
  readonly error: AppErrorKind | null
  /** Server state discovered after `409 scratch.version_conflict` (`1A3`), else `null`. */
  readonly conflictServerState: ConflictServerState | null
  /** Active orphan item edits dropped on hydration/Refresh (D8). */
  readonly droppedOrphanCount: number
  /** Private pending tags known for this roadmap (stable UUIDv7s keyed by `tagNameKey`, D9). */
  readonly pendingTags: readonly ScratchTag[]
  /** Resolved tenant tags preserved across private scratch writes (STY-225 S1). */
  readonly resolvedTags: readonly ScratchTag[]
}

type DiscardActionOutcome =
  | { readonly status: "discarded" }
  | { readonly status: "version-conflict" }
  | { readonly status: "not-found" }
  | { readonly status: "forbidden" }
  | { readonly status: "blocked" }
  | { readonly status: "let-go" }

type SaveActionOutcome =
  | { readonly status: "saved"; readonly public: boolean }
  | { readonly status: "unconfirmed" }
  | { readonly status: "version-conflict" }
  | { readonly status: "unreadable" }
  | { readonly status: "invalid" }
  | { readonly status: "roadmap-not-found" }
  | {
      readonly status: "refused"
      readonly conflicts: Conflict[]
      readonly missingItems: (ItemChanges | ItemRemoval)[]
    }
  | NotListedRefusal
  | { readonly status: "blocked" }
  | { readonly status: "let-go" }

interface SaveActionOptions {
  /** Optional local calendar date (`YYYY-MM-DD`) for "Mark as updated today" (D9, D16). */
  readonly today?: string | undefined
  /**
   * Optional hook invoked after `version` is cleared to `null` on Save success and
   * before sent edits settle in `PendingChangesStore`. Must not throw (callers catch
   * read-back errors inside the hook and return `{ settleNow: false }` when `WriteHold`
   * defers settlement).
   */
  readonly afterSaved?: (result: { readonly public: boolean }) => Promise<
    | {
        readonly settleNow: true
        readonly items?: readonly RoadmapItem[] | undefined
      }
    | { readonly settleNow: false }
  >
}

export interface ScratchSyncController {
  readonly getSnapshot: () => ScratchSyncSnapshot
  readonly subscribe: (listener: () => void) => () => void
  readonly hydrate: (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ) => Promise<void>
  readonly refresh: (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ) => Promise<void>
  readonly syncAccess: (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ) => Promise<void>
  readonly dismissDroppedOrphans: () => void
  readonly retry: () => Promise<void>
  readonly loadLatest: (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ) => Promise<void>
  readonly discard: () => Promise<DiscardActionOutcome>
  readonly discardUnreadable: () => Promise<DiscardActionOutcome>
  readonly save: (options?: SaveActionOptions) => Promise<SaveActionOutcome>
  readonly publishWithChanges: (
    options?: SaveActionOptions,
  ) => Promise<SaveActionOutcome>
  readonly resumeForPerson: (personId: string | null) => void
  readonly detach: () => void
}

export interface ScratchSyncControllerOptions {
  readonly tenantSlug: string
  readonly roadmapId: string
  readonly store: PendingChangesStore
  readonly repository: RoadmapScratchRepository
  readonly writeHold: WriteHoldStore
  readonly getItems?: () => readonly RoadmapItem[] | undefined
  readonly getPersonId: () => string | null
  readonly onUnauthenticated?: (() => void) | undefined
}

type ResumeKind =
  "none" | "none-unreadable" | "hydrate" | "sync" | "conflict-check"

type FailedOperation = "write" | "discard" | null

type QueueSettleReason =
  "let-go" | "forbidden" | "unauthenticated" | "not-found"

interface ReverseEdits {
  readonly roadmap: Partial<Record<EditableRoadmapField, FieldChange>>
  readonly items: readonly ItemChanges[]
  readonly removals: readonly ItemRemoval[]
}

interface UncertainSaveState {
  readonly version: string
  readonly sent: RoadmapChanges
  readonly undosDuringSave: ReverseEdits | null
}

type QueuedAction =
  | {
      readonly kind: "hydrate"
      roadmap: Roadmap
      items: readonly RoadmapItem[]
      readonly resolvers: (() => void)[]
      settled: boolean
    }
  | {
      readonly kind: "load-latest"
      readonly roadmap: Roadmap
      readonly items: readonly RoadmapItem[]
      readonly resolve: () => void
      settled: boolean
    }
  | {
      readonly kind: "discard-unreadable"
      readonly resolve: (outcome: DiscardActionOutcome) => void
      readonly reject: (reason: unknown) => void
      settled: boolean
    }
  | {
      readonly kind: "discard"
      readonly resolve: (outcome: DiscardActionOutcome) => void
      readonly reject: (reason: unknown) => void
      settled: boolean
    }
  | {
      readonly kind: "save"
      readonly mode: SaveScratchMode
      readonly options: SaveActionOptions
      readonly resolve: (outcome: SaveActionOutcome) => void
      readonly reject: (reason: unknown) => void
      settled: boolean
    }
  | {
      readonly kind: "refresh"
      readonly roadmap: Roadmap
      readonly items: readonly RoadmapItem[]
      readonly resolve: () => void
      settled: boolean
    }

const EDITING_HELD_PHASES: ReadonlySet<ScratchSyncPhase> = new Set([
  "loading",
  "load-failed",
  "stale-conflict",
  "unreadable",
])

const IN_FLIGHT_PHASES: ReadonlySet<ScratchSyncPhase> = new Set([
  "loading",
  "syncing",
  "saving",
  "discarding",
])

const ACCESS_LOSS_WORK_PHASES: ReadonlySet<ScratchSyncPhase> = new Set([
  "syncing",
  "saving",
  "discarding",
  "sync-failed",
  "sync-invalid",
  "stale-conflict",
  "unreadable",
  "unauthenticated",
])

const AUTO_SYNC_ALLOWED_PHASES: ReadonlySet<ScratchSyncPhase> = new Set([
  "synced",
  "syncing",
])

const INITIAL_SNAPSHOT: ScratchSyncSnapshot = {
  phase: "idle",
  version: null,
  baseRevision: null,
  updatedAt: null,
  unsyncedCount: 0,
  hasUnsyncedWork: false,
  editingHeld: false,
  error: null,
  conflictServerState: null,
  droppedOrphanCount: 0,
  pendingTags: [],
  resolvedTags: [],
}

/** Collects active (non-dormant) unresolved tags for `POST /tags` at Save time (D2, D9). */
function collectActiveUnresolvedTags(
  changes: RoadmapChanges,
  pendingTagsByKey: ReadonlyMap<string, ScratchTag>,
  resolvedTagsByKey: ReadonlyMap<string, ScratchTag>,
): TagResolutionRequest[] {
  const seen = new Set<string>()
  const requests: TagResolutionRequest[] = []

  const consider = (name: string) => {
    const key = tagNameKey(name)
    if (key === "" || seen.has(key) || resolvedTagsByKey.has(key)) return
    seen.add(key)
    const pending = pendingTagsByKey.get(key)
    requests.push({ id: pending?.id ?? null, en: pending?.en ?? name })
  }

  for (const entry of changes.items) {
    if (removalOf(changes, entry)) continue
    if (!entry.fields.tags) continue
    for (const tag of pendingItemTags(entry.item, entry.fields.tags.value)) {
      if (tag.id === null) consider(tag.en)
    }
  }
  for (const newItem of changes.newItems) {
    for (const name of tagsOf(newItem.values.tags)) {
      consider(name)
    }
  }

  return requests
}

function mergeTagsByKey(
  target: Map<string, ScratchTag>,
  tags: readonly ScratchTag[],
): void {
  for (const tag of tags) {
    const key = tagNameKey(tag.en)
    if (key !== "") target.set(key, tag)
  }
}

function replaceTagsByKey(
  target: Map<string, ScratchTag>,
  tags: readonly ScratchTag[],
): void {
  target.clear()
  mergeTagsByKey(target, tags)
}

/**
 * Computes reverse edits for fields or new items the user explicitly undid while a
 * Save was in flight (STY-226 S1), so Save settlement never discards those undos.
 */
function computeUndosDuringSave(
  current: RoadmapChanges,
  sent: RoadmapChanges,
): ReverseEdits | null {
  const roadmap: Partial<Record<EditableRoadmapField, FieldChange>> = {}
  for (const field of EDITABLE_ROADMAP_FIELDS) {
    const sentField = sent.roadmap[field]
    if (sentField !== undefined && current.roadmap[field] === undefined) {
      roadmap[field] = { base: sentField.value, value: sentField.base }
    }
  }

  const items: ItemChanges[] = []
  for (const sentEntry of sent.items) {
    if (removalOf(sent, sentEntry) || removalOf(current, sentEntry)) continue
    const currentEntry = current.items.find((each) =>
      sameTarget(each, sentEntry),
    )
    const reversed: Partial<Record<EditableItemField, FieldChange>> = {}
    for (const field of EDITABLE_ITEM_FIELDS) {
      const sentField = sentEntry.fields[field]
      if (
        sentField !== undefined &&
        currentEntry?.fields[field] === undefined
      ) {
        reversed[field] = { base: sentField.value, value: sentField.base }
      }
    }
    if (Object.keys(reversed).length > 0) {
      items.push({
        item: applyItemChanges(sentEntry.item, sentEntry),
        position: sentEntry.position,
        fields: reversed,
      })
    }
  }

  const removals: ItemRemoval[] = []
  for (const sentNew of sent.newItems) {
    if (!current.newItems.some((each) => each.id === sentNew.id)) {
      removals.push({ item: shownNewItem(sentNew), position: -1 })
    }
  }

  if (
    Object.keys(roadmap).length === 0 &&
    items.length === 0 &&
    removals.length === 0
  ) {
    return null
  }
  return { roadmap, items, removals }
}

function mergeReverseEdits(
  settled: RoadmapChanges,
  undos: ReverseEdits | null,
): RoadmapChanges {
  if (!undos) return settled
  const roadmap: RoadmapChanges["roadmap"] = { ...settled.roadmap }
  for (const [field, change] of Object.entries(undos.roadmap) as [
    EditableRoadmapField,
    FieldChange,
  ][]) {
    roadmap[field] ??= change
  }

  const items = settled.items.map((entry) => ({
    ...entry,
    fields: { ...entry.fields },
  }))
  for (const reversed of undos.items) {
    const existing = items.find((each) => sameTarget(each, reversed))
    if (existing) {
      for (const [field, change] of Object.entries(reversed.fields) as [
        EditableItemField,
        FieldChange,
      ][]) {
        existing.fields[field] ??= change
      }
    } else {
      items.push(reversed)
    }
  }

  const removals = [...settled.removals]
  for (const removal of undos.removals) {
    if (!removals.some((each) => sameTarget(each, removal))) {
      removals.push(removal)
    }
  }

  return { ...settled, roadmap, items, removals }
}

function settleAfterSave(
  changes: RoadmapChanges,
  sent: RoadmapChanges,
  undos: ReverseEdits | null,
  readBackItems?: readonly RoadmapItem[],
): RoadmapChanges {
  if (!undos) {
    return readBackItems
      ? settleReadBack(changes, sent, readBackItems)
      : settlePublished(changes, sent)
  }
  const merged = mergeReverseEdits(settlePublished(changes, sent), undos)
  return readBackItems ? reconcileItems(merged, readBackItems) : merged
}

function settleAction(action: QueuedAction, reason: QueueSettleReason): void {
  if (action.settled) return
  action.settled = true
  switch (action.kind) {
    case "hydrate":
      for (const resolve of action.resolvers) resolve()
      return
    case "load-latest":
    case "refresh":
      action.resolve()
      return
    case "discard":
    case "discard-unreadable":
      if (reason === "unauthenticated") {
        action.reject(new AppError("unauthenticated", { status: 401 }))
      } else {
        action.resolve({ status: reason })
      }
      return
    case "save":
      if (reason === "let-go") {
        action.resolve({ status: "let-go" })
      } else if (reason === "not-found") {
        action.resolve({ status: "roadmap-not-found" })
      } else if (reason === "forbidden") {
        // Save rejects on 403 to match `usePublish` and trigger STY-181 refetch.
        action.reject(new AppError("forbidden", { status: 403 }))
      } else {
        action.reject(new AppError("unauthenticated", { status: 401 }))
      }
      return
  }
}

export function createScratchSyncController({
  tenantSlug,
  roadmapId,
  store,
  repository,
  writeHold,
  getItems,
  getPersonId,
  onUnauthenticated,
}: ScratchSyncControllerOptions): ScratchSyncController {
  const listeners = new Set<() => void>()

  let generation = 0
  let attached = false
  let hydrated = false
  let busy = false
  let internalStoreMutation = false
  let unsubscribeStore: (() => void) | null = null
  let readAbort: AbortController | null = null

  let phase: ScratchSyncPhase = "idle"
  let version: string | null = null
  let baseRevision: number | null = null
  let updatedAt: number | null = null
  let lastSyncedChanges: RoadmapChanges = NO_CHANGES
  let needsReconcileWriteBack = false
  let needsTagRewrite = false
  let pausedForUnconfirmed = false
  let uncertainSave: UncertainSaveState | null = null
  let inFlightSave: {
    readonly sent: RoadmapChanges
    userUpdated: boolean
  } | null = null
  let failedOperation: FailedOperation = null
  let error: AppErrorKind | null = null
  let conflictServerState: ConflictServerState | null = null
  let droppedOrphanCount = 0
  let resumeKind: ResumeKind = "none"
  let expiredPersonId: string | null = null

  let latestRoadmap: Roadmap | null = null
  let latestItems: readonly RoadmapItem[] = []

  const pendingTagsByKey = new Map<string, ScratchTag>()
  const resolvedTagsByKey = new Map<string, ScratchTag>()

  let pendingConflictCheck = false
  let activeAction: QueuedAction | null = null
  let queue: QueuedAction[] = []

  let snapshot: ScratchSyncSnapshot = INITIAL_SNAPSHOT

  const storeChanges = (): RoadmapChanges =>
    store.getSnapshot().changes.get(roadmapId) ?? NO_CHANGES

  const currentItems = (): readonly RoadmapItem[] => getItems?.() ?? latestItems

  const applyInternal = (fn: () => void): void => {
    internalStoreMutation = true
    try {
      fn()
    } finally {
      internalStoreMutation = false
    }
  }

  const stillCurrentOrDetach = (runGen: number, stamp: WriteStamp): boolean => {
    if (generation !== runGen) return false
    if (writeHold.isLetGo(stamp, tenantSlug)) {
      detach()
      return false
    }
    return true
  }

  const computeSnapshot = (): ScratchSyncSnapshot => {
    if (!attached) return INITIAL_SNAPSHOT
    const current = storeChanges()
    const delta = unsyncedChanges(current, lastSyncedChanges)
    const unsyncedCount =
      phase === "forbidden" ? countChanges(current) : delta.count
    const hasUnsyncedWork =
      phase === "forbidden"
        ? countChanges(current) > 0
        : delta.hasChanges ||
          needsReconcileWriteBack ||
          needsTagRewrite ||
          IN_FLIGHT_PHASES.has(phase) ||
          phase === "sync-failed" ||
          phase === "sync-invalid" ||
          (phase === "unauthenticated" && countChanges(current) > 0)
    return {
      phase,
      version,
      baseRevision,
      updatedAt,
      unsyncedCount,
      hasUnsyncedWork,
      editingHeld: EDITING_HELD_PHASES.has(phase),
      error,
      conflictServerState,
      droppedOrphanCount,
      pendingTags: [...pendingTagsByKey.values()],
      resolvedTags: [...resolvedTagsByKey.values()],
    }
  }

  const publish = (): void => {
    snapshot = computeSnapshot()
    for (const listener of [...listeners]) listener()
  }

  const clearTrackedServerState = (): void => {
    version = null
    baseRevision = null
    updatedAt = null
    lastSyncedChanges = NO_CHANGES
    needsReconcileWriteBack = false
    needsTagRewrite = false
    pausedForUnconfirmed = false
    uncertainSave = null
    failedOperation = null
    pendingTagsByKey.clear()
    resolvedTagsByKey.clear()
  }

  const settleQueue = (reason: QueueSettleReason): void => {
    pendingConflictCheck = false
    const active = activeAction
    activeAction = null
    const pending = queue
    queue = []
    if (active) settleAction(active, reason)
    for (const entry of pending) settleAction(entry, reason)
  }

  const haltRun = (
    nextPhase: ScratchSyncPhase,
    reason: QueueSettleReason,
  ): void => {
    generation += 1
    busy = false
    readAbort?.abort()
    readAbort = null
    inFlightSave = null
    clearTrackedServerState()
    error = null
    conflictServerState = null
    resumeKind = "none"
    expiredPersonId = null
    phase = nextPhase
    settleQueue(reason)
    publish()
  }

  const enterForbidden = (): void => {
    haltRun("forbidden", "forbidden")
  }

  const enterNotFound = (): void => {
    clearTrackedServerState()
    inFlightSave = null
    error = null
    conflictServerState = null
    resumeKind = "none"
    expiredPersonId = null
    phase = "not-found"
    settleQueue("not-found")
    publish()
  }

  const enterUnreadable = (): void => {
    error = null
    conflictServerState = null
    resumeKind = "none"
    expiredPersonId = null
    phase = "unreadable"
    publish()
  }

  const enterUnauthenticated = (nextResume: ResumeKind): void => {
    const alreadyExpired = phase === "unauthenticated"
    if (!alreadyExpired) {
      expiredPersonId = getPersonId()
      resumeKind = nextResume
    } else if (resumeKind === "none" && nextResume !== "none") {
      resumeKind = nextResume
    }
    inFlightSave = null
    error = null
    phase = "unauthenticated"
    settleQueue("unauthenticated")
    publish()
    if (!alreadyExpired) onUnauthenticated?.()
  }

  const detach = (): void => {
    attached = false
    hydrated = false
    unsubscribeStore?.()
    unsubscribeStore = null
    droppedOrphanCount = 0
    latestRoadmap = null
    latestItems = []
    haltRun("idle", "let-go")
  }

  const discardLocally = (
    { clearDroppedOrphans }: { readonly clearDroppedOrphans: boolean } = {
      clearDroppedOrphans: false,
    },
  ): void => {
    clearTrackedServerState()
    if (clearDroppedOrphans) droppedOrphanCount = 0
    applyInternal(() => {
      store.discard(roadmapId)
    })
    error = null
    conflictServerState = null
    phase = "synced"
    publish()
  }

  const reconcileAgainst = (
    changes: RoadmapChanges,
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): RoadmapChanges =>
    settleOrders(
      reconcileItems(reconcileRoadmap(changes, roadmap), items),
      items,
    )

  const absorbWritten = (
    outcome: Extract<WriteScratchOutcome, { status: "written" }>,
    sent: RoadmapChanges,
    rev: number,
  ): void => {
    version = outcome.version
    baseRevision = rev
    updatedAt = outcome.updatedAt
    lastSyncedChanges = sent
    needsReconcileWriteBack = false
    needsTagRewrite = false
    uncertainSave = null
    mergeTagsByKey(resolvedTagsByKey, outcome.resolvedTags)
    for (const key of resolvedTagsByKey.keys()) {
      pendingTagsByKey.delete(key)
    }
    mergeTagsByKey(pendingTagsByKey, outcome.pendingTags)
  }

  /**
   * Handles generation/let-go and shared `401`/`403`/`404` errors in one place.
   * Returns `null` when handled (or already let go), else the converted `AppError`.
   */
  const triageCaught = (
    caught: unknown,
    runGen: number,
    stamp: WriteStamp,
    resumeOn401: ResumeKind,
  ): AppError | null => {
    if (!stillCurrentOrDetach(runGen, stamp)) return null
    const appError = toAppError(caught)
    if (appError.kind === "unauthenticated") {
      enterUnauthenticated(resumeOn401)
      return null
    }
    if (appError.kind === "forbidden") {
      enterForbidden()
      return null
    }
    if (appError.kind === "not-found") {
      enterNotFound()
      return null
    }
    return appError
  }

  const canAutoSync = (): boolean =>
    attached &&
    hydrated &&
    !pausedForUnconfirmed &&
    latestRoadmap !== null &&
    latestRoadmap.canEdit &&
    AUTO_SYNC_ALLOWED_PHASES.has(phase)

  const hasAutoSyncWork = (): boolean => {
    const current = storeChanges()
    const isEmpty = countChanges(current) === 0
    if (isEmpty) {
      return (
        version !== null &&
        (needsReconcileWriteBack ||
          unsyncedChanges(current, lastSyncedChanges).hasChanges)
      )
    }
    const roadmap = latestRoadmap
    if (!roadmap) return false
    const rev = baseRevision ?? repository.itemsRevision(roadmap)
    if (rev === undefined && uncertainSave === null) return false
    return (
      version === null ||
      needsReconcileWriteBack ||
      needsTagRewrite ||
      unsyncedChanges(current, lastSyncedChanges).hasChanges
    )
  }

  const onStoreUpdate = (): void => {
    if (internalStoreMutation || !attached) return
    if (inFlightSave !== null) {
      inFlightSave.userUpdated = true
    }
    pausedForUnconfirmed = false
    if (phase === "sync-invalid") {
      phase = "synced"
      error = null
    }
    publish()
    if (canAutoSync() && hasAutoSyncWork()) {
      schedulePump()
    }
  }

  const onStoreDiscard = (): void => {
    if (internalStoreMutation || !attached) return
    // Any external local discard (sign-out, tenant removal, self-unassignment or
    // roadmap removal) detaches synchronously so zero DELETE .../scratch is sent (D15).
    detach()
  }

  const ensureSubscribed = (): void => {
    if (unsubscribeStore) return
    unsubscribeStore = store.subscribeChanges(roadmapId, {
      onUpdate: onStoreUpdate,
      onDiscard: onStoreDiscard,
    })
  }

  const adoptHydratedScratch = (
    scratch: Extract<
      Awaited<ReturnType<RoadmapScratchRepository["readScratch"]>>,
      { status: "loaded" }
    >["scratch"],
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): void => {
    version = scratch.version
    baseRevision = scratch.baseRevision
    updatedAt = scratch.updatedAt
    uncertainSave = null
    needsTagRewrite = false
    replaceTagsByKey(pendingTagsByKey, scratch.pendingTags)
    replaceTagsByKey(resolvedTagsByKey, scratch.resolvedTags)
    if (scratch.reconciliation.droppedOrphanCount > 0) {
      droppedOrphanCount = scratch.reconciliation.droppedOrphanCount
    }

    const reconciled = reconcileAgainst(scratch.changes, roadmap, items)
    applyInternal(() => {
      store.update(roadmapId, () => reconciled)
    })
    const stored = storeChanges()
    const storeChanged = unsyncedChanges(stored, scratch.changes).hasChanges
    const isEmpty = countChanges(stored) === 0
    needsReconcileWriteBack =
      scratch.reconciliation.changed || storeChanged || isEmpty
    lastSyncedChanges = needsReconcileWriteBack ? scratch.changes : stored

    error = null
    conflictServerState = null
    pausedForUnconfirmed = false
    failedOperation = null
    phase = "synced"
    publish()
  }

  const handleVersionConflict = async (
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    const roadmap = latestRoadmap
    if (!roadmap) {
      phase = "stale-conflict"
      conflictServerState = "check-failed"
      publish()
      return
    }
    const abort = new AbortController()
    readAbort = abort
    try {
      const outcome = await repository.readScratch(roadmap, currentItems(), {
        signal: abort.signal,
      })
      if (!stillCurrentOrDetach(runGen, stamp)) return
      switch (outcome.status) {
        case "loaded":
          phase = "stale-conflict"
          conflictServerState = "newer-scratch"
          error = null
          publish()
          return
        case "absent":
          phase = "stale-conflict"
          conflictServerState = "absent"
          error = null
          publish()
          return
        case "unreadable":
          enterUnreadable()
          return
        case "not-found":
          enterNotFound()
          return
      }
    } catch (caught) {
      const appError = triageCaught(caught, runGen, stamp, "conflict-check")
      if (!appError) return
      phase = "stale-conflict"
      conflictServerState = "check-failed"
      error = appError.kind
      publish()
    } finally {
      if (readAbort === abort) readAbort = null
    }
  }

  const settleConsumedUncertainSave = (uncertain: UncertainSaveState): void => {
    clearTrackedServerState()
    droppedOrphanCount = 0
    if (countChanges(uncertain.sent) > 0) {
      applyInternal(() => {
        store.update(roadmapId, (changes) =>
          settleAfterSave(changes, uncertain.sent, uncertain.undosDuringSave),
        )
      })
    }
    phase = "synced"
    publish()
  }

  /**
   * After an unconfirmed or 5xx/network Save, checks `GET …/scratch` before issuing
   * another versioned write so a Save the server actually committed does not send a
   * stale `expectedVersion` into a false `1A3` conflict.
   */
  const reconcileUncertainSave = async (
    runGen: number,
    stamp: WriteStamp,
  ): Promise<"continue" | "stopped"> => {
    const uncertain = uncertainSave
    const roadmap = latestRoadmap
    if (!uncertain || !roadmap) {
      uncertainSave = null
      return "continue"
    }
    phase = "syncing"
    error = null
    publish()
    const abort = new AbortController()
    readAbort = abort
    try {
      const outcome = await repository.readScratch(roadmap, currentItems(), {
        signal: abort.signal,
      })
      if (!stillCurrentOrDetach(runGen, stamp)) return "stopped"
      switch (outcome.status) {
        case "loaded":
          uncertainSave = null
          if (outcome.scratch.version === uncertain.version) {
            phase = "synced"
            publish()
            return "continue"
          }
          phase = "stale-conflict"
          conflictServerState = "newer-scratch"
          error = null
          publish()
          return "stopped"
        case "absent":
          // Our Save consumed `uncertain.version`: clear tracked version and settle
          // sent edits while keeping any edits or undos made afterward.
          settleConsumedUncertainSave(uncertain)
          return "continue"
        case "unreadable":
          uncertainSave = null
          enterUnreadable()
          return "stopped"
        case "not-found":
          uncertainSave = null
          enterNotFound()
          return "stopped"
      }
    } catch (caught) {
      const appError = triageCaught(caught, runGen, stamp, "sync")
      if (!appError) return "stopped"
      phase = "sync-failed"
      failedOperation = "write"
      error = appError.kind
      publish()
      return "stopped"
    } finally {
      if (readAbort === abort) readAbort = null
    }
  }

  const runInitialHydrate = async (
    req: Extract<QueuedAction, { kind: "hydrate" }>,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    if (hydrated || !req.roadmap.canEdit) return
    const abort = new AbortController()
    readAbort = abort
    phase = "loading"
    error = null
    conflictServerState = null
    publish()

    try {
      const outcome = await repository.readScratch(req.roadmap, req.items, {
        signal: abort.signal,
      })
      if (!stillCurrentOrDetach(runGen, stamp)) return
      switch (outcome.status) {
        case "absent":
          hydrated = true
          clearTrackedServerState()
          phase = "synced"
          publish()
          return
        case "loaded":
          hydrated = true
          adoptHydratedScratch(outcome.scratch, req.roadmap, req.items)
          return
        case "unreadable":
          hydrated = true
          clearTrackedServerState()
          enterUnreadable()
          return
        case "not-found":
          hydrated = true
          enterNotFound()
          return
      }
    } catch (caught) {
      const appError = triageCaught(caught, runGen, stamp, "hydrate")
      if (!appError) return
      phase = "load-failed"
      error = appError.kind
      publish()
    } finally {
      if (readAbort === abort) readAbort = null
    }
  }

  const runRefreshCheck = async (
    req: Extract<QueuedAction, { kind: "refresh" }>,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    latestRoadmap = req.roadmap
    latestItems = req.items
    if (!req.roadmap.canEdit) {
      handleAccessLost()
      return
    }
    if (
      phase === "forbidden" ||
      phase === "not-found" ||
      phase === "unauthenticated"
    ) {
      return
    }

    const abort = new AbortController()
    readAbort = abort
    try {
      const outcome = await repository.readScratch(req.roadmap, req.items, {
        signal: abort.signal,
      })
      if (!stillCurrentOrDetach(runGen, stamp)) return
      const current = storeChanges()
      const dirty =
        unsyncedChanges(current, lastSyncedChanges).hasChanges ||
        needsTagRewrite
      switch (outcome.status) {
        case "loaded": {
          hydrated = true
          if (uncertainSave !== null) {
            const uncertain = uncertainSave
            uncertainSave = null
            if (outcome.scratch.version !== uncertain.version) {
              phase = "stale-conflict"
              conflictServerState = "newer-scratch"
              error = null
              publish()
              return
            }
          }
          if (version === outcome.scratch.version) {
            if (!dirty) {
              adoptHydratedScratch(outcome.scratch, req.roadmap, req.items)
              return
            }
            const reconciled = reconcileAgainst(current, req.roadmap, req.items)
            const changed = unsyncedChanges(reconciled, current).hasChanges
            if (outcome.scratch.reconciliation.droppedOrphanCount > 0) {
              droppedOrphanCount =
                outcome.scratch.reconciliation.droppedOrphanCount
            }
            if (changed) {
              applyInternal(() => {
                store.update(roadmapId, () => reconciled)
              })
            }
            if (outcome.scratch.reconciliation.changed || changed) {
              needsReconcileWriteBack = true
            }
            publish()
            return
          }
          if (!dirty) {
            adoptHydratedScratch(outcome.scratch, req.roadmap, req.items)
          } else {
            phase = "stale-conflict"
            conflictServerState = "newer-scratch"
            error = null
            publish()
          }
          return
        }
        case "absent":
          hydrated = true
          if (uncertainSave !== null) {
            settleConsumedUncertainSave(uncertainSave)
            return
          }
          if (version !== null && dirty) {
            phase = "stale-conflict"
            conflictServerState = "absent"
            error = null
            publish()
            return
          }
          if (version !== null) {
            discardLocally()
            return
          }
          if (phase === "stale-conflict" || phase === "unreadable") {
            publish()
            return
          }
          phase = "synced"
          error = null
          publish()
          return
        case "unreadable":
          hydrated = true
          enterUnreadable()
          return
        case "not-found":
          hydrated = true
          enterNotFound()
          return
      }
    } catch (caught) {
      const appError = triageCaught(
        caught,
        runGen,
        stamp,
        hydrated ? "none" : "hydrate",
      )
      if (!appError) return
      if (!hydrated) {
        phase = "load-failed"
        error = appError.kind
        publish()
      }
    } finally {
      if (readAbort === abort) readAbort = null
    }
  }

  const runLoadLatest = async (
    req: Extract<QueuedAction, { kind: "load-latest" }>,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    latestRoadmap = req.roadmap
    latestItems = req.items
    if (!req.roadmap.canEdit) {
      handleAccessLost()
      return
    }
    const abort = new AbortController()
    readAbort = abort
    phase = "loading"
    error = null
    publish()

    try {
      const outcome = await repository.readScratch(req.roadmap, req.items, {
        signal: abort.signal,
      })
      if (!stillCurrentOrDetach(runGen, stamp)) return
      hydrated = true
      switch (outcome.status) {
        case "loaded":
          adoptHydratedScratch(outcome.scratch, req.roadmap, req.items)
          return
        case "absent":
          discardLocally({ clearDroppedOrphans: true })
          return
        case "unreadable":
          clearTrackedServerState()
          enterUnreadable()
          return
        case "not-found":
          enterNotFound()
          return
      }
    } catch (caught) {
      const appError = triageCaught(caught, runGen, stamp, "conflict-check")
      if (!appError) return
      phase = "stale-conflict"
      conflictServerState = "check-failed"
      error = appError.kind
      publish()
    } finally {
      if (readAbort === abort) readAbort = null
    }
  }

  const runAutoSyncStep = async (
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    const roadmap = latestRoadmap
    if (!roadmap?.canEdit) return

    if (uncertainSave !== null) {
      const result = await reconcileUncertainSave(runGen, stamp)
      if (result === "stopped") return
      if (!canAutoSync() || !hasAutoSyncWork()) return
    }

    const current = storeChanges()
    const isEmpty = countChanges(current) === 0

    // Zero-edit auto-DELETE (D5, D15): only when user edit/undo or reconcile dropped
    // net edits to zero while tracking a server scratch version.
    if (isEmpty) {
      if (version === null) {
        needsReconcileWriteBack = false
        needsTagRewrite = false
        lastSyncedChanges = NO_CHANGES
        phase = "synced"
        publish()
        return
      }
      const expectedVersion = version
      phase = "syncing"
      error = null
      publish()
      try {
        const outcome = await repository.discardScratch(roadmap, {
          mode: "versioned",
          expectedVersion,
        })
        if (!stillCurrentOrDetach(runGen, stamp)) return
        switch (outcome.status) {
          case "discarded":
            clearTrackedServerState()
            phase = "synced"
            publish()
            return
          case "version-conflict":
            await handleVersionConflict(runGen, stamp)
            return
          case "not-found":
            enterNotFound()
            return
        }
      } catch (caught) {
        const appError = triageCaught(caught, runGen, stamp, "sync")
        if (!appError) return
        phase = "sync-failed"
        failedOperation = "write"
        error = appError.kind
        publish()
        return
      }
    }

    const rev = baseRevision ?? repository.itemsRevision(roadmap)
    if (rev === undefined) return

    phase = "syncing"
    error = null
    publish()
    try {
      const outcome = await repository.writeScratch(roadmap, {
        changes: current,
        baseRevision: rev,
        expectedVersion: version,
        pendingTags: [...pendingTagsByKey.values()],
        resolvedTags: [...resolvedTagsByKey.values()],
      })
      if (!stillCurrentOrDetach(runGen, stamp)) return
      switch (outcome.status) {
        case "written":
          absorbWritten(outcome, current, rev)
          phase = "synced"
          publish()
          return
        case "version-conflict":
          await handleVersionConflict(runGen, stamp)
          return
        case "invalid":
          phase = "sync-invalid"
          error = null
          publish()
          return
        case "not-found":
          enterNotFound()
          return
      }
    } catch (caught) {
      const appError = triageCaught(caught, runGen, stamp, "sync")
      if (!appError) return
      phase = "sync-failed"
      failedOperation = "write"
      error = appError.kind
      publish()
    }
  }

  /** Single phase-to-outcome mapping for `discard()`, shared by enqueue and pump. */
  const blockedDiscardOutcome = (
    forEnqueue: boolean,
  ):
    | { readonly kind: "resolve"; readonly outcome: DiscardActionOutcome }
    | { readonly kind: "reject"; readonly error: AppError }
    | null => {
    switch (phase) {
      case "stale-conflict":
        return { kind: "resolve", outcome: { status: "version-conflict" } }
      case "not-found":
        return { kind: "resolve", outcome: { status: "not-found" } }
      case "unauthenticated":
        return {
          kind: "reject",
          error: new AppError("unauthenticated", { status: 401 }),
        }
      case "loading":
      case "load-failed":
      case "saving":
      case "discarding":
      case "unreadable":
        return { kind: "resolve", outcome: { status: "blocked" } }
      case "sync-failed":
        if (!forEnqueue && failedOperation === "write") {
          return { kind: "reject", error: new AppError(error ?? "network") }
        }
        return null
      case "idle":
      case "synced":
      case "syncing":
      case "sync-invalid":
      case "forbidden":
        return null
    }
  }

  /** Single phase-to-outcome mapping for `save()` / `publishWithChanges()`. */
  const blockedSaveOutcome = (
    forEnqueue: boolean,
  ):
    | { readonly kind: "resolve"; readonly outcome: SaveActionOutcome }
    | { readonly kind: "reject"; readonly error: AppError }
    | null => {
    switch (phase) {
      case "stale-conflict":
        return { kind: "resolve", outcome: { status: "version-conflict" } }
      case "unreadable":
        return { kind: "resolve", outcome: { status: "unreadable" } }
      case "sync-invalid":
        return { kind: "resolve", outcome: { status: "invalid" } }
      case "not-found":
        return { kind: "resolve", outcome: { status: "roadmap-not-found" } }
      case "forbidden":
        return {
          kind: "reject",
          error: new AppError("forbidden", { status: 403 }),
        }
      case "unauthenticated":
        return {
          kind: "reject",
          error: new AppError("unauthenticated", { status: 401 }),
        }
      case "sync-failed":
        if (!forEnqueue) {
          return { kind: "reject", error: new AppError(error ?? "network") }
        }
        return null
      case "idle":
      case "loading":
      case "load-failed":
      case "saving":
      case "discarding":
        return { kind: "resolve", outcome: { status: "blocked" } }
      case "synced":
      case "syncing":
        if (!latestRoadmap?.canEdit) {
          return { kind: "resolve", outcome: { status: "blocked" } }
        }
        return null
    }
  }

  const runConfirmedDiscard = async (
    req: Extract<QueuedAction, { kind: "discard" }>,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    if (phase === "forbidden") {
      // Tab-only discard after 403 access loss: zero DELETE .../scratch (S5, D14).
      applyInternal(() => {
        store.discard(roadmapId)
      })
      droppedOrphanCount = 0
      publish()
      req.settled = true
      req.resolve({ status: "discarded" })
      return
    }

    const blocked = blockedDiscardOutcome(false)
    if (blocked) {
      req.settled = true
      if (blocked.kind === "resolve") req.resolve(blocked.outcome)
      else req.reject(blocked.error)
      return
    }

    if (uncertainSave !== null) {
      const result = await reconcileUncertainSave(runGen, stamp)
      if (result === "stopped") {
        const afterCheck = blockedDiscardOutcome(false)
        if (!req.settled) {
          req.settled = true
          if (afterCheck?.kind === "resolve") req.resolve(afterCheck.outcome)
          else if (afterCheck?.kind === "reject") req.reject(afterCheck.error)
          else req.resolve({ status: "blocked" })
        }
        return
      }
    }

    const roadmap = latestRoadmap
    if (version === null || !roadmap) {
      discardLocally({ clearDroppedOrphans: true })
      req.settled = true
      req.resolve({ status: "discarded" })
      return
    }

    phase = "discarding"
    error = null
    publish()

    try {
      const outcome = await repository.discardScratch(roadmap, {
        mode: "versioned",
        expectedVersion: version,
      })
      if (!stillCurrentOrDetach(runGen, stamp)) return
      switch (outcome.status) {
        case "discarded":
          discardLocally({ clearDroppedOrphans: true })
          req.settled = true
          req.resolve({ status: "discarded" })
          return
        case "version-conflict":
          await handleVersionConflict(runGen, stamp)
          if (!req.settled) {
            req.settled = true
            req.resolve({ status: "version-conflict" })
          }
          return
        case "not-found":
          enterNotFound()
          return
      }
    } catch (caught) {
      const appError = triageCaught(caught, runGen, stamp, "none")
      if (!appError) return
      phase = "sync-failed"
      failedOperation = "discard"
      error = appError.kind
      publish()
      req.settled = true
      req.reject(appError)
    }
  }

  const runDiscardUnreadable = async (
    req: Extract<QueuedAction, { kind: "discard-unreadable" }>,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    const roadmap = latestRoadmap
    if (phase !== "unreadable" || !roadmap) {
      req.settled = true
      req.resolve({ status: "blocked" })
      return
    }

    phase = "discarding"
    error = null
    publish()

    try {
      const outcome = await repository.discardScratch(roadmap, {
        mode: "unconditional",
      })
      if (!stillCurrentOrDetach(runGen, stamp)) return
      switch (outcome.status) {
        case "discarded":
          discardLocally({ clearDroppedOrphans: true })
          req.settled = true
          req.resolve({ status: "discarded" })
          return
        case "version-conflict":
          await handleVersionConflict(runGen, stamp)
          if (!req.settled) {
            req.settled = true
            req.resolve({ status: "version-conflict" })
          }
          return
        case "not-found":
          enterNotFound()
          return
      }
    } catch (caught) {
      // Never auto-resume an unconditional 1A6 DELETE across 401 (D10).
      const appError = triageCaught(caught, runGen, stamp, "none-unreadable")
      if (!appError) return
      phase = "unreadable"
      error = appError.kind
      publish()
      req.settled = true
      req.reject(appError)
    }
  }

  const runSave = async (
    req: Extract<QueuedAction, { kind: "save" }>,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    const blocked = blockedSaveOutcome(false)
    if (blocked) {
      req.settled = true
      if (blocked.kind === "resolve") req.resolve(blocked.outcome)
      else req.reject(blocked.error)
      return
    }

    if (uncertainSave !== null) {
      const result = await reconcileUncertainSave(runGen, stamp)
      if (result === "stopped") {
        const afterCheck = blockedSaveOutcome(false)
        if (!req.settled) {
          req.settled = true
          if (afterCheck?.kind === "resolve") req.resolve(afterCheck.outcome)
          else if (afterCheck?.kind === "reject") req.reject(afterCheck.error)
          else req.resolve({ status: "blocked" })
        }
        return
      }
    }

    const roadmap = latestRoadmap
    if (!roadmap?.canEdit) {
      req.settled = true
      req.resolve({ status: "blocked" })
      return
    }

    // Capture `sent` when Save actually runs so prior queued operations (such as
    // Discard or an in-flight PUT) have already settled against the store.
    const sent = storeChanges()
    const toSave = markedUpdated(sent, req.options.today)
    if (countChanges(toSave) === 0) {
      req.settled = true
      req.resolve({ status: "blocked" })
      return
    }

    inFlightSave = { sent, userUpdated: false }
    phase = "saving"
    error = null
    publish()

    let reachedSaveCall = false
    try {
      // 1. Resolve active (non-dormant) pending tags via POST /tags (D2, D9).
      const tagRequests = collectActiveUnresolvedTags(
        toSave,
        pendingTagsByKey,
        resolvedTagsByKey,
      )
      if (tagRequests.length > 0) {
        const tagOutcome = await repository.resolveTags(tagRequests)
        if (!stillCurrentOrDetach(runGen, stamp)) return
        const resolvedMatches =
          tagOutcome.status === "resolved"
            ? tagOutcome.tags
            : tagOutcome.resolved
        for (const match of resolvedMatches) {
          const key = tagNameKey(match.tag.en)
          const wasPending = pendingTagsByKey.has(key)
          pendingTagsByKey.delete(key)
          resolvedTagsByKey.set(key, match.tag)
          if (!wasPending || match.tag.id !== match.requestedId) {
            needsTagRewrite = true
          }
        }
        if (tagOutcome.status === "retired") {
          inFlightSave = null
          phase = "synced"
          publish()
          req.settled = true
          req.resolve({
            status: "not-listed",
            unlisted: {
              fields: [],
              tags: [...tagOutcome.retired],
              organisationIds: [],
            },
          })
          return
        }
      }

      // 2. Sync scratch before Save only when needed (missing version, unsynced edits,
      //    transient lastUpdated overwrite, reconcile write-back, or swapped tag ID).
      const needsPut =
        version === null ||
        needsTagRewrite ||
        needsReconcileWriteBack ||
        unsyncedChanges(toSave, lastSyncedChanges).hasChanges

      if (needsPut) {
        const rev = baseRevision ?? repository.itemsRevision(roadmap)
        if (rev === undefined) {
          throw new AppError("unknown", {
            message: "No items revision is known for saving the scratch",
          })
        }
        const writeOutcome = await repository.writeScratch(roadmap, {
          changes: toSave,
          baseRevision: rev,
          expectedVersion: version,
          pendingTags: [...pendingTagsByKey.values()],
          resolvedTags: [...resolvedTagsByKey.values()],
        })
        if (!stillCurrentOrDetach(runGen, stamp)) return
        switch (writeOutcome.status) {
          case "written":
            absorbWritten(writeOutcome, toSave, rev)
            break
          case "version-conflict":
            inFlightSave = null
            await handleVersionConflict(runGen, stamp)
            if (!req.settled) {
              req.settled = true
              req.resolve({ status: "version-conflict" })
            }
            return
          case "invalid":
            inFlightSave = null
            phase = "sync-invalid"
            publish()
            req.settled = true
            req.resolve({ status: "invalid" })
            return
          case "not-found":
            enterNotFound()
            return
        }
      }

      if (version === null) {
        throw new AppError("unknown", {
          message: "Scratch version is missing before save",
        })
      }

      // 3. Call POST .../save (D9) or POST .../save-and-publish (D16).
      const savedVersion = version
      reachedSaveCall = true
      const saveOutcome = await repository.saveScratch(roadmap, {
        mode: req.mode,
        scratchVersion: savedVersion,
        changes: toSave,
        pendingTags: [...pendingTagsByKey.values()],
        resolvedTags: [...resolvedTagsByKey.values()],
      })
      if (!stillCurrentOrDetach(runGen, stamp)) return

      const undosDuringSave = inFlightSave.userUpdated
        ? computeUndosDuringSave(storeChanges(), sent)
        : null
      inFlightSave = null

      switch (saveOutcome.status) {
        case "saved": {
          // Clear tracked version before settling sent edits so Save never triggers a
          // redundant DELETE, and edits or undos made during Save sync with
          // expectedVersion: null (D5, D9).
          clearTrackedServerState()
          droppedOrphanCount = 0
          if (req.options.afterSaved) {
            const after = await req.options.afterSaved({
              public: saveOutcome.public,
            })
            if (!stillCurrentOrDetach(runGen, stamp)) return
            if (after.settleNow) {
              if (countChanges(sent) > 0) {
                applyInternal(() => {
                  store.update(roadmapId, (changes) =>
                    settleAfterSave(
                      changes,
                      sent,
                      undosDuringSave,
                      after.items,
                    ),
                  )
                })
              }
            } else {
              pausedForUnconfirmed = true
            }
          } else if (countChanges(sent) > 0) {
            applyInternal(() => {
              store.update(roadmapId, (changes) =>
                settleAfterSave(changes, sent, undosDuringSave),
              )
            })
          }
          phase = "synced"
          publish()
          req.settled = true
          req.resolve(saveOutcome)
          return
        }
        case "unconfirmed":
          uncertainSave = { version: savedVersion, sent, undosDuringSave }
          pausedForUnconfirmed = true
          phase = "synced"
          publish()
          req.settled = true
          req.resolve(saveOutcome)
          return
        case "version-conflict":
          await handleVersionConflict(runGen, stamp)
          if (!req.settled) {
            req.settled = true
            req.resolve(saveOutcome)
          }
          return
        case "unreadable":
          enterUnreadable()
          req.settled = true
          req.resolve(saveOutcome)
          return
        case "roadmap-not-found":
          enterNotFound()
          return
        case "refused":
        case "not-listed":
          phase = "synced"
          publish()
          req.settled = true
          req.resolve(saveOutcome)
          return
      }
    } catch (caught) {
      const undosDuringSave = inFlightSave?.userUpdated
        ? computeUndosDuringSave(storeChanges(), sent)
        : null
      inFlightSave = null
      // Never auto-resume an interrupted Save or Publish across 401; only clean up any
      // unsynced scratch delta (such as a transient lastUpdated overwrite) on reconnect.
      const appError = triageCaught(
        caught,
        runGen,
        stamp,
        hasAutoSyncWork() ? "sync" : "none",
      )
      if (!appError) return
      if (!reachedSaveCall && (hasAutoSyncWork() || needsTagRewrite)) {
        phase = "sync-failed"
        failedOperation = "write"
        error = appError.kind
      } else {
        if (reachedSaveCall && version !== null) {
          uncertainSave = { version, sent, undosDuringSave }
        }
        phase = "synced"
      }
      publish()
      req.settled = true
      req.reject(appError)
    }
  }

  const schedulePump = (): void => {
    if (busy || !attached) return
    busy = true
    const runGen = generation
    const stamp = writeHold.stamp(tenantSlug)

    void (async () => {
      try {
        while (stillCurrentOrDetach(runGen, stamp)) {
          if (pendingConflictCheck) {
            pendingConflictCheck = false
            await handleVersionConflict(runGen, stamp)
            continue
          }
          const next = queue.shift()
          if (next !== undefined) {
            activeAction = next
            switch (next.kind) {
              case "hydrate":
                await runInitialHydrate(next, runGen, stamp)
                if (!next.settled) {
                  next.settled = true
                  for (const resolve of next.resolvers) resolve()
                }
                break
              case "load-latest":
                await runLoadLatest(next, runGen, stamp)
                if (!next.settled) {
                  next.settled = true
                  next.resolve()
                }
                break
              case "discard-unreadable":
                await runDiscardUnreadable(next, runGen, stamp)
                break
              case "discard":
                await runConfirmedDiscard(next, runGen, stamp)
                break
              case "save":
                await runSave(next, runGen, stamp)
                break
              case "refresh":
                await runRefreshCheck(next, runGen, stamp)
                if (!next.settled) {
                  next.settled = true
                  next.resolve()
                }
                break
            }
            if (activeAction === next) activeAction = null
            continue
          }
          if (canAutoSync() && hasAutoSyncWork()) {
            await runAutoSyncStep(runGen, stamp)
            continue
          }
          break
        }
      } finally {
        if (generation === runGen) busy = false
      }
    })()
  }

  const handleAccessLost = (): void => {
    const hadWork =
      countChanges(storeChanges()) > 0 ||
      version !== null ||
      ACCESS_LOSS_WORK_PHASES.has(phase)
    if (phase === "forbidden") return
    if (hadWork) {
      enterForbidden()
      return
    }
    if (phase === "idle" && queue.length === 0 && activeAction === null) return
    hydrated = false
    haltRun("idle", "forbidden")
  }

  const enqueueHydrate = (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): Promise<void> => {
    if (phase === "unauthenticated") return Promise.resolve()
    attached = true
    latestRoadmap = roadmap
    latestItems = items
    ensureSubscribed()
    const current = activeAction
    if (current?.kind === "hydrate") {
      return new Promise((resolve) => {
        current.resolvers.push(resolve)
      })
    }
    const queued = queue.find(
      (entry): entry is Extract<QueuedAction, { kind: "hydrate" }> =>
        entry.kind === "hydrate",
    )
    if (queued) {
      return new Promise((resolve) => {
        queued.resolvers.push(resolve)
      })
    }
    return new Promise((resolve) => {
      queue.push({
        kind: "hydrate",
        roadmap,
        items,
        resolvers: [resolve],
        settled: false,
      })
      schedulePump()
    })
  }

  const enqueueRefresh = (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): Promise<void> => {
    if (phase === "unauthenticated") return Promise.resolve()
    attached = true
    latestRoadmap = roadmap
    latestItems = items
    ensureSubscribed()
    return new Promise((resolve) => {
      queue.push({
        kind: "refresh",
        roadmap,
        items,
        resolve,
        settled: false,
      })
      schedulePump()
    })
  }

  const enqueueSave = (
    mode: SaveScratchMode,
    options: SaveActionOptions,
  ): Promise<SaveActionOutcome> => {
    const blocked = blockedSaveOutcome(true)
    if (blocked) {
      return blocked.kind === "resolve"
        ? Promise.resolve(blocked.outcome)
        : Promise.reject(blocked.error)
    }
    if (phase === "sync-failed" && !busy) {
      phase = "synced"
      error = null
      failedOperation = null
      publish()
    }
    return new Promise((resolve, reject) => {
      queue.push({
        kind: "save",
        mode,
        options,
        resolve,
        reject,
        settled: false,
      })
      schedulePump()
    })
  }

  const discard = (): Promise<DiscardActionOutcome> => {
    if (phase === "forbidden") {
      applyInternal(() => {
        store.discard(roadmapId)
      })
      droppedOrphanCount = 0
      publish()
      return Promise.resolve({ status: "discarded" })
    }
    const blocked = blockedDiscardOutcome(true)
    if (blocked) {
      return blocked.kind === "resolve"
        ? Promise.resolve(blocked.outcome)
        : Promise.reject(blocked.error)
    }
    if (phase === "sync-failed" && !busy) {
      phase = "synced"
      error = null
      failedOperation = null
      publish()
    }
    return new Promise((resolve, reject) => {
      queue.push({
        kind: "discard",
        resolve,
        reject,
        settled: false,
      })
      schedulePump()
    })
  }

  const hydrate = (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): Promise<void> => {
    latestRoadmap = roadmap
    latestItems = items
    if (!roadmap.canEdit) {
      handleAccessLost()
      return Promise.resolve()
    }
    // Hydrate once per tab on first mount; remounts compare versions via Refresh (D14).
    if (!hydrated) {
      return enqueueHydrate(roadmap, items)
    }
    return enqueueRefresh(roadmap, items)
  }

  const refresh = (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): Promise<void> => {
    latestRoadmap = roadmap
    latestItems = items
    if (!roadmap.canEdit) {
      handleAccessLost()
      return Promise.resolve()
    }
    if (!hydrated) return enqueueHydrate(roadmap, items)
    return enqueueRefresh(roadmap, items)
  }

  const syncAccess = (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): Promise<void> => {
    latestRoadmap = roadmap
    latestItems = items
    if (!roadmap.canEdit) {
      handleAccessLost()
      return Promise.resolve()
    }
    if (phase === "forbidden") {
      hydrated = false
      phase = "idle"
      error = null
      publish()
    }
    if (!hydrated) {
      return enqueueHydrate(roadmap, items)
    }
    return Promise.resolve()
  }

  const dismissDroppedOrphans = (): void => {
    if (droppedOrphanCount === 0) return
    droppedOrphanCount = 0
    publish()
  }

  const retry = (): Promise<void> => {
    const roadmap = latestRoadmap
    if (!roadmap?.canEdit) return Promise.resolve()
    if (phase === "load-failed") {
      return enqueueHydrate(roadmap, latestItems)
    }
    if (phase === "sync-failed") {
      const retryDiscard = failedOperation === "discard"
      failedOperation = null
      error = null
      phase = "synced"
      publish()
      if (retryDiscard) {
        return discard().then(
          () => undefined,
          () => undefined,
        )
      }
      if (hasAutoSyncWork()) schedulePump()
    }
    return Promise.resolve()
  }

  const loadLatest = (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): Promise<void> => {
    if (phase === "unauthenticated") return Promise.resolve()
    latestRoadmap = roadmap
    latestItems = items
    if (!roadmap.canEdit) {
      handleAccessLost()
      return Promise.resolve()
    }
    attached = true
    ensureSubscribed()
    return new Promise((resolve) => {
      queue.push({
        kind: "load-latest",
        roadmap,
        items,
        resolve,
        settled: false,
      })
      schedulePump()
    })
  }

  const discardUnreadable = (): Promise<DiscardActionOutcome> => {
    if (phase !== "unreadable") {
      return Promise.resolve({ status: "blocked" })
    }
    return new Promise((resolve, reject) => {
      queue.push({
        kind: "discard-unreadable",
        resolve,
        reject,
        settled: false,
      })
      schedulePump()
    })
  }

  const save = (options: SaveActionOptions = {}): Promise<SaveActionOutcome> =>
    enqueueSave("save", options)

  const publishWithChanges = (
    options: SaveActionOptions = {},
  ): Promise<SaveActionOutcome> => enqueueSave("save-and-publish", options)

  const resumeForPerson = (personId: string | null): void => {
    if (phase !== "unauthenticated") return
    // Fail closed if another person (or no person) signed in (D10, ADR-018).
    if (
      expiredPersonId === null ||
      personId === null ||
      personId !== expiredPersonId
    ) {
      detach()
      return
    }
    const kind = resumeKind
    resumeKind = "none"
    expiredPersonId = null

    switch (kind) {
      case "none":
        phase = "synced"
        publish()
        return
      case "none-unreadable":
        phase = "unreadable"
        publish()
        return
      case "hydrate":
        phase = "idle"
        publish()
        if (latestRoadmap?.canEdit) {
          void enqueueHydrate(latestRoadmap, latestItems)
        }
        return
      case "conflict-check":
        phase = "stale-conflict"
        pendingConflictCheck = true
        publish()
        schedulePump()
        return
      case "sync":
        phase = "synced"
        publish()
        if (canAutoSync() && hasAutoSyncWork()) schedulePump()
        return
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    hydrate,
    refresh,
    syncAccess,
    dismissDroppedOrphans,
    retry,
    loadLatest,
    discard,
    discardUnreadable,
    save,
    publishWithChanges,
    resumeForPerson,
    detach,
  }
}
