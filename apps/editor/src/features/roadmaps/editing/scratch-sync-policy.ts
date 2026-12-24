/**
 * Pure policy, tag-bookkeeping and queue-settlement helpers for `ScratchSyncController`
 * (STY-226, STY-186 D2–D4, D9–D12, D14–D16). Extracted so phase-to-outcome rules and
 * tag resolution stay directly unit-testable without async controller scaffolding.
 */

import type { PinnedFootTone } from "@/components/layout/pinned-foot"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import { removalOf } from "@/domain/roadmap/item-removal"
import {
  type ItemChanges,
  type NewItem,
  pendingTags as pendingItemTags,
  pendingTitle,
  type RoadmapChanges,
  tagNameKey,
  tagsOf,
  type UnlistedItemChoices,
} from "@/domain/roadmap/roadmap-changes"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type {
  PublishSnapshotInput,
  PublishSnapshotOutcome,
  ResolvedTagMatch,
  SaveScratchMode,
  SaveScratchOutcome,
  ScratchTag,
  TagResolutionRequest,
  UnpublishRoadmapOutcome,
} from "@/domain/roadmap/roadmap-scratch-repository"
import { AppError, type AppErrorKind } from "@/lib/errors"

import type { EditingHoldReason } from "./editing-hold-context"
import type { PublishNotice } from "./pending-changes-store"
import type { PublishSnapshotOutcome as PublishSnapshotNoticeOutcome } from "./publish-snapshot-notice"
import type { UnpublishRoadmapNoticeOutcome } from "./unpublish-roadmap-notice"

export type ScratchSyncPhase =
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
export type ConflictServerState = "newer-scratch" | "absent" | "check-failed"

export type FailedOperation = "write" | "discard" | null

export type QueueSettleReason =
  "let-go" | "forbidden" | "unauthenticated" | "not-found"

export type DiscardActionOutcome =
  | { readonly status: "discarded" }
  | { readonly status: "already-saved" }
  | { readonly status: "version-conflict" }
  | { readonly status: "not-found" }
  | { readonly status: "forbidden" }
  | { readonly status: "blocked" }
  | { readonly status: "let-go" }

export type SaveActionOutcome =
  | SaveScratchOutcome
  | { readonly status: "already-saved"; readonly mode: SaveScratchMode }
  | { readonly status: "invalid" }
  | { readonly status: "blocked" }
  | { readonly status: "let-go" }

export type PublishSnapshotActionOutcome =
  | PublishSnapshotOutcome
  | { readonly status: "blocked" }
  | { readonly status: "let-go" }

export type UnpublishRoadmapActionOutcome =
  | UnpublishRoadmapOutcome
  | { readonly status: "blocked" }
  | { readonly status: "let-go" }

export type SaveSettlement =
  | {
      readonly settleNow: true
      readonly items?: readonly RoadmapItem[] | undefined
    }
  | { readonly settleNow: false }

export interface SaveActionOptions {
  /** Optional local calendar date (`YYYY-MM-DD`) for "Mark as updated today" (D9, D16). */
  readonly today?: string | undefined
  /** Optional save note sent only on Save; never written to `PUT …/scratch` (STY-187 D8, D10). */
  readonly note?: string | null | undefined
  /**
   * Optional hook invoked after `version` is cleared to `null` on Save success and
   * before sent edits settle in `PendingChangesStore`. Must not throw (callers catch
   * read-back errors inside the hook and return `{ settleNow: false }` when `WriteHold`
   * defers settlement).
   */
  readonly afterSaved?: (result: {
    readonly public: boolean
    readonly roadmap: Roadmap
    readonly replayed: boolean
  }) => Promise<SaveSettlement>
}

export type BlockedResult<T> =
  | { readonly kind: "resolve"; readonly outcome: T }
  | { readonly kind: "reject"; readonly error: AppError }

export type QueuedAction =
  | {
      readonly kind: "hydrate"
      readonly roadmap: Roadmap
      readonly items: readonly RoadmapItem[]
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
      readonly kind: "publish-snapshot"
      readonly roadmap: Pick<Roadmap, "id" | "itemsLocation" | "canPublish">
      readonly input: PublishSnapshotInput
      readonly resolve: (outcome: PublishSnapshotActionOutcome) => void
      readonly reject: (reason: unknown) => void
      settled: boolean
    }
  | {
      readonly kind: "unpublish-roadmap"
      readonly roadmap: Pick<Roadmap, "id" | "itemsLocation" | "canPublish">
      readonly resolve: (outcome: UnpublishRoadmapActionOutcome) => void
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

/** Phases where the controller itself holds page edit controls (`1A3`, `1A6`, initial load). */
export const EDITING_HELD_PHASES: ReadonlySet<ScratchSyncPhase> = new Set([
  "loading",
  "load-failed",
  "stale-conflict",
  "unreadable",
])

/**
 * Why page edit controls are held for a given sync phase and edit access (STY-186 D12).
 * Also holds `"idle"` while `canEdit` so a tab never accepts edits before initial
 * hydration starts (or after a detach before re-hydration finishes).
 */
export function editingHoldReason(
  phase: ScratchSyncPhase,
  canEdit: boolean,
): EditingHoldReason | null {
  if (!canEdit) return null
  switch (phase) {
    case "idle":
    case "loading":
      return "loading"
    case "load-failed":
    case "stale-conflict":
    case "unreadable":
      return phase
    default:
      return null
  }
}

/**
 * Whether API-mode scratch sync holds Publish / Save / Publish roadmap (STY-186 D4, D10,
 * D12, D16). Takes the derived `editingHeld` boolean (which already covers initial load,
 * remount fresh-read waits, `load-failed`, `stale-conflict` and `unreadable`) so every
 * caller shares one rule.
 */
export function holdsPublish(
  snapshot: { readonly phase: ScratchSyncPhase } | null,
  editingHeld: boolean,
): boolean {
  if (editingHeld) return true
  if (snapshot === null) return false
  return (
    snapshot.phase === "sync-failed" ||
    snapshot.phase === "sync-invalid" ||
    snapshot.phase === "discarding" ||
    snapshot.phase === "forbidden" ||
    snapshot.phase === "not-found"
  )
}

/** Whether API-mode scratch sync holds ordinary Discard (`1A3`, `1A6`, in-flight writes). */
export function holdsDiscard(
  snapshot: { readonly phase: ScratchSyncPhase } | null,
  editingHeld: boolean,
): boolean {
  if (editingHeld) return true
  if (snapshot === null) return false
  return snapshot.phase === "saving" || snapshot.phase === "discarding"
}

/** Whether the calm dismissible dropped-orphans note (`D8`) should show beside the current phase. */
export function showsOrphanNotice(snapshot: {
  readonly phase: ScratchSyncPhase
  readonly droppedOrphanCount: number
}): boolean {
  return (
    snapshot.droppedOrphanCount > 0 &&
    snapshot.phase !== "forbidden" &&
    snapshot.phase !== "not-found" &&
    snapshot.phase !== "unreadable"
  )
}

/** `PinnedFoot` top-border tone for the active API-mode sync phase (Design `1A`). */
export function scratchFootTone(
  phase: ScratchSyncPhase | null,
): PinnedFootTone {
  switch (phase) {
    case "load-failed":
    case "sync-failed":
    case "sync-invalid":
    case "unreadable":
    case "not-found":
      return "destructive"
    case "stale-conflict":
    case "forbidden":
      return "warning"
    default:
      return "info"
  }
}

/**
 * `PinnedFoot` top-border tone combining scratch sync phase with API-mode save and
 * standalone publish outcomes (STY-186 Design `1A`, STY-187 `2B3`).
 */
export function roadmapFootTone({
  phase,
  draftMode,
  outcomeKind,
  publishSnapshotKind,
  unpublishKind,
}: {
  readonly phase: ScratchSyncPhase | null
  readonly draftMode: boolean
  readonly outcomeKind?: PublishNotice["kind"] | undefined
  readonly publishSnapshotKind?:
    PublishSnapshotNoticeOutcome["kind"] | undefined
  readonly unpublishKind?: UnpublishRoadmapNoticeOutcome["kind"] | undefined
}): PinnedFootTone {
  const base = scratchFootTone(phase)
  if (base !== "info" || !draftMode) return base
  if (
    outcomeKind === "failed" ||
    outcomeKind === "snapshot-unreadable" ||
    publishSnapshotKind === "failed" ||
    publishSnapshotKind === "snapshot-unreadable" ||
    unpublishKind === "failed" ||
    unpublishKind === "refresh-failed" ||
    unpublishKind === "forbidden"
  ) {
    return "destructive"
  }
  if (
    outcomeKind === "refused" ||
    outcomeKind === "not-listed" ||
    outcomeKind === "tag-limit-reached" ||
    outcomeKind === "saved-not-published"
  ) {
    return "warning"
  }
  return "info"
}

function unauthenticatedError(): AppError {
  return new AppError("unauthenticated", { status: 401 })
}

function forbiddenError(): AppError {
  return new AppError("forbidden", { status: 403 })
}

/** Unlike Save, standalone publication needs no attachment, edit right or scratch. */
export function blockedPublicationOutcome(
  phase: ScratchSyncPhase,
  roadmap: Pick<Roadmap, "canPublish">,
): BlockedResult<{ readonly status: "blocked" }> | null {
  if (phase === "unauthenticated") {
    return { kind: "reject", error: unauthenticatedError() }
  }
  return roadmap.canPublish
    ? null
    : { kind: "resolve", outcome: { status: "blocked" } }
}

/** Single phase-to-outcome mapping for `discard()`, shared by enqueue and pump. */
export function blockedDiscardOutcome(
  state: {
    readonly phase: ScratchSyncPhase
    readonly failedOperation: FailedOperation
    readonly error: AppErrorKind | null
  },
  at: "enqueue" | "run",
): BlockedResult<DiscardActionOutcome> | null {
  switch (state.phase) {
    case "stale-conflict":
      return { kind: "resolve", outcome: { status: "version-conflict" } }
    case "not-found":
      return { kind: "resolve", outcome: { status: "not-found" } }
    case "unauthenticated":
      return { kind: "reject", error: unauthenticatedError() }
    case "idle":
    case "loading":
    case "load-failed":
    case "saving":
    case "discarding":
    case "unreadable":
      return { kind: "resolve", outcome: { status: "blocked" } }
    case "sync-failed":
      if (at === "run" && state.failedOperation === "write") {
        return { kind: "reject", error: new AppError(state.error ?? "network") }
      }
      return null
    case "synced":
    case "syncing":
    case "sync-invalid":
    case "forbidden":
      return null
  }
}

/** Single phase-to-outcome mapping for `saveDraft()` / `publishWithChanges()`. */
export function blockedSaveOutcome(
  state: {
    readonly phase: ScratchSyncPhase
    readonly error: AppErrorKind | null
    readonly canEdit: boolean
    readonly canPublish: boolean
  },
  mode: SaveScratchMode,
  at: "enqueue" | "run",
): BlockedResult<SaveActionOutcome> | null {
  const publishBlocked = mode === "save-and-publish" && !state.canPublish
  switch (state.phase) {
    case "stale-conflict":
      return { kind: "resolve", outcome: { status: "version-conflict" } }
    case "unreadable":
      return { kind: "resolve", outcome: { status: "unreadable" } }
    case "sync-invalid":
      return { kind: "resolve", outcome: { status: "invalid" } }
    case "not-found":
      return { kind: "resolve", outcome: { status: "roadmap-not-found" } }
    case "forbidden":
      return { kind: "reject", error: forbiddenError() }
    case "unauthenticated":
      return { kind: "reject", error: unauthenticatedError() }
    case "sync-failed":
      if (publishBlocked) {
        return { kind: "resolve", outcome: { status: "blocked" } }
      }
      if (at === "run") {
        return { kind: "reject", error: new AppError(state.error ?? "network") }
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
      if (!state.canEdit || publishBlocked) {
        return { kind: "resolve", outcome: { status: "blocked" } }
      }
      return null
  }
}

/** An edited or new item, and the names of the tags it was newly given. */
interface NewlyTagged {
  readonly entry: ItemChanges | NewItem
  readonly names: readonly string[]
}

/**
 * The items a Save newly gives tags to: an edited item's tags typed new, those it holds
 * already having an ID, and every tag of a new item. One removed is dormant, so left out.
 */
function newlyTaggedItems(changes: RoadmapChanges): NewlyTagged[] {
  const edited = changes.items.flatMap((entry): NewlyTagged[] => {
    const { tags } = entry.fields
    if (!tags || removalOf(changes, entry)) return []
    const typed = pendingItemTags(entry.item, tags.value).filter(
      ({ id }) => id === null,
    )
    return [{ entry, names: typed.map(({ en }) => en) }]
  })
  const added = changes.newItems.map((entry) => ({
    entry,
    names: tagsOf(entry.values.tags),
  }))
  return [...edited, ...added]
}

/** Collects active (non-dormant) unresolved tags for `POST /tags` at Save time (D2, D9). */
export function collectActiveUnresolvedTags(
  changes: RoadmapChanges,
  pendingTagsByKey: ReadonlyMap<string, ScratchTag>,
  resolvedTagsByKey: ReadonlyMap<string, ScratchTag>,
): TagResolutionRequest[] {
  const seen = new Set<string>()
  const requests: TagResolutionRequest[] = []
  for (const name of newlyTaggedItems(changes).flatMap(({ names }) => names)) {
    const key = tagNameKey(name)
    if (key === "" || seen.has(key) || resolvedTagsByKey.has(key)) continue
    seen.add(key)
    const pending = pendingTagsByKey.get(key)
    requests.push({ id: pending?.id ?? null, en: pending?.en ?? name })
  }
  return requests
}

/**
 * The items a Save newly gave any of the tags `retired`, refused as it resolved them,
 * each with those of them it was given (STY-271 S3): one that held a retired tag already
 * may keep it, so is not named.
 */
export function itemsGivenRetiredTags(
  changes: RoadmapChanges,
  retired: readonly LocalisedText[],
): UnlistedItemChoices[] {
  return newlyTaggedItems(changes).flatMap(({ entry, names }) => {
    const given = new Set(names.map(tagNameKey))
    const tags = retired.filter(({ en }) => given.has(tagNameKey(en)))
    return tags.length > 0
      ? [{ title: pendingTitle(entry), tags, organisationIds: [] }]
      : []
  })
}

export function mergeTagsByKey(
  target: Map<string, ScratchTag>,
  tags: readonly ScratchTag[],
): void {
  for (const tag of tags) {
    const key = tagNameKey(tag.en)
    if (key !== "") target.set(key, tag)
  }
}

export function replaceTagsByKey(
  target: Map<string, ScratchTag>,
  tags: readonly ScratchTag[],
): void {
  target.clear()
  mergeTagsByKey(target, tags)
}

/**
 * Applies `POST /tags` matches keyed by the requested English name (never trusting an
 * echoing mismatch or blank answered name to corrupt `resolvedTagsByKey`). Returns
 * `true` when any tag was newly resolved or swapped to an existing tenant UUID so a
 * follow-up `PUT …/scratch` must rewrite the stored scratch before Save.
 */
export function applyResolvedTags(
  matches: readonly ResolvedTagMatch[],
  pendingTagsByKey: Map<string, ScratchTag>,
  resolvedTagsByKey: Map<string, ScratchTag>,
): boolean {
  let rewritten = false
  for (const match of matches) {
    const requestedKey = tagNameKey(match.requestedEn)
    const answeredKey = tagNameKey(match.tag.en)
    if (requestedKey === "" || answeredKey === "") continue
    const wasPending = pendingTagsByKey.has(requestedKey)
    pendingTagsByKey.delete(requestedKey)
    if (answeredKey !== requestedKey) pendingTagsByKey.delete(answeredKey)
    const storedTag: ScratchTag =
      answeredKey === requestedKey
        ? match.tag
        : { ...match.tag, en: match.requestedEn }
    resolvedTagsByKey.set(requestedKey, storedTag)
    if (!wasPending || match.tag.id !== match.requestedId) {
      rewritten = true
    }
  }
  return rewritten
}

export function finishVoidAction(
  action: Extract<
    QueuedAction,
    { kind: "hydrate" | "load-latest" | "refresh" }
  >,
): void {
  if (action.settled) return
  action.settled = true
  if (action.kind === "hydrate") {
    for (const resolve of action.resolvers) resolve()
  } else {
    action.resolve()
  }
}

export function finishOutcome<T>(
  action: { settled: boolean; readonly resolve: (value: T) => void },
  outcome: T,
): void {
  if (action.settled) return
  action.settled = true
  action.resolve(outcome)
}

export function failAction(
  action: { settled: boolean; readonly reject: (reason: unknown) => void },
  reason: unknown,
): void {
  if (action.settled) return
  action.settled = true
  action.reject(reason)
}

export function applyBlocked<T>(
  action: {
    settled: boolean
    readonly resolve: (value: T) => void
    readonly reject: (reason: unknown) => void
  },
  blocked: BlockedResult<T> | null,
  fallback: T,
): void {
  if (blocked?.kind === "reject") failAction(action, blocked.error)
  else finishOutcome(action, blocked ? blocked.outcome : fallback)
}

function settleWriteAction(
  action: {
    settled: boolean
    readonly resolve: (
      outcome:
        | { readonly status: "let-go" }
        | { readonly status: "roadmap-not-found" },
    ) => void
    readonly reject: (reason: unknown) => void
  },
  reason: QueueSettleReason,
): void {
  if (reason === "let-go") {
    finishOutcome(action, { status: "let-go" })
  } else if (reason === "not-found") {
    finishOutcome(action, { status: "roadmap-not-found" })
  } else if (reason === "forbidden") {
    // Save and Publish reject on 403 to trigger STY-181 refetch.
    failAction(action, forbiddenError())
  } else {
    failAction(action, unauthenticatedError())
  }
}

export function settleAction(
  action: QueuedAction,
  reason: QueueSettleReason,
): void {
  if (action.settled) return
  switch (action.kind) {
    case "hydrate":
    case "load-latest":
    case "refresh":
      finishVoidAction(action)
      return
    case "discard":
    case "discard-unreadable":
      if (reason === "unauthenticated") {
        failAction(action, unauthenticatedError())
      } else {
        finishOutcome(action, { status: reason })
      }
      return
    case "save":
    case "publish-snapshot":
    case "unpublish-roadmap":
      settleWriteAction(action, reason)
      return
  }
}
