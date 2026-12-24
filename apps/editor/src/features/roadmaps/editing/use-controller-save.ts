import { type QueryClient, useQueryClient } from "@tanstack/react-query"

import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { Conflict, ItemTarget } from "@/domain/roadmap/roadmap-changes"
import type { SaveScratchMode } from "@/domain/roadmap/roadmap-scratch-repository"
import { type AppErrorKind, toAppError } from "@/lib/errors"

import { cachedRoadmapItems, cachedRoadmaps } from "../hooks/roadmap-queries"
import {
  type CurrentText,
  patchQueryData,
  type ReadBefore,
  readBefore,
  showCurrentText,
} from "../hooks/use-publish-roadmap-changes"
import {
  type RoadmapWriteCall,
  type RoadmapWriteScope,
  useRoadmapWriteScope,
  useRoadmapWriteSettlement,
} from "../hooks/use-roadmap-write-scope"
import { holdAfterWrite } from "../write-hold/hold-after-write"
import { roadmapPageReads } from "../write-hold/read-back"
import type { ScopeWriteHoldRequest } from "../write-hold/write-hold-context"
import {
  discardItems,
  withCurrentItemText,
  withCurrentRoadmapText,
} from "./conflicts"
import { usePendingChangesStore } from "./pending-changes-context"
import type { PendingChangesStore } from "./pending-changes-store"
import type { ScratchSyncController } from "./scratch-sync-controller"
import type { SaveActionOutcome, SaveSettlement } from "./scratch-sync-policy"
import {
  cachedChoiceLists,
  type ChoiceLists,
  type PageOfItems,
  type RetiredTags,
  retiredTags,
  type UnlistedNames,
  unlistedNames,
} from "./unlisted-names"

/** How a refusal shows the text it found, in the roadmap and its items as cached. */
export const CURRENT_TEXT: CurrentText = {
  roadmap: withCurrentRoadmapText,
  items: withCurrentItemText,
}

type DeferredSaveSettlement =
  | {
      readonly kind: "saved"
      readonly mode: SaveScratchMode
      readonly roadmap: Roadmap
      /** Required whenever a fresh save settles so replay withholding fails closed (STY-187 D9). */
      readonly replayed: boolean
    }
  | {
      readonly kind: "already-saved"
      readonly mode: SaveScratchMode
      /** Refreshed roadmap from read-back after an earlier uncertain save already landed. */
      readonly roadmap?: Roadmap | undefined
    }

export interface ControllerSaveRequest {
  readonly controller: ScratchSyncController
  readonly mode: SaveScratchMode
  readonly today?: string | undefined
  /** Optional save note sent only on Save; never placed in `PUT …/scratch` (STY-187 D8, D10). */
  readonly note?: string | null | undefined
  /** Invoked once a deferred `WriteHold` finishes so the caller can show its notice. */
  readonly onDeferredSettled: (settled: DeferredSaveSettlement) => void
}

export type ControllerSaveResult =
  | {
      readonly kind: "saved"
      readonly roadmap: Roadmap
      readonly replayed: boolean
      readonly deferred: boolean
    }
  | {
      readonly kind: "already-saved"
      readonly mode: SaveScratchMode
      /** Refreshed roadmap from read-back when settled immediately. */
      readonly roadmap?: Roadmap | undefined
      readonly deferred: boolean
    }
  | { readonly kind: "unconfirmed" }
  | {
      readonly kind: "refused"
      readonly conflicts: readonly Conflict[]
      readonly removed: readonly ItemTarget[]
    }
  | { readonly kind: "not-listed"; readonly unlisted: readonly UnlistedNames[] }
  | {
      readonly kind: "tag-limit-reached"
      readonly overLimit: readonly LocalisedText[]
      readonly retired: readonly RetiredTags[]
    }
  | { readonly kind: "snapshot-unreadable" }
  | { readonly kind: "roadmap-not-found" }
  | { readonly kind: "failed"; readonly error: AppErrorKind }
  | { readonly kind: "handled-by-controller" }
  | { readonly kind: "let-go" }

interface SaveRunContext {
  readonly roadmapId: string
  readonly scope: RoadmapWriteScope
  readonly lists: ChoiceLists
  readonly before: ReadBefore
  readonly queryClient: QueryClient
  readonly store: PendingChangesStore
  readonly controller: ScratchSyncController
  readonly mode: SaveScratchMode
  readonly onDeferredSettled: (settled: DeferredSaveSettlement) => void
  readonly readBackFor: (
    outcome: SaveActionOutcome | null,
    error: Error | null,
  ) => Promise<{ readonly readBack: boolean; readonly letGo: boolean }>
}

function holdLabel(mode: SaveScratchMode): ScopeWriteHoldRequest["write"] {
  return mode === "save-and-publish" ? "published" : "draft"
}

function cachedRoadmapInScope(ctx: SaveRunContext): Roadmap | undefined {
  return cachedRoadmaps(ctx.queryClient, ctx.scope.tenantSlug)?.find(
    (each) => each.id === ctx.roadmapId,
  )
}

function freshRoadmapSince(
  ctx: SaveRunContext,
  since: number,
): Roadmap | undefined {
  const state = ctx.queryClient.getQueryState(ctx.scope.keys.list())
  return state?.status === "success" && state.dataUpdatedAt >= since
    ? cachedRoadmapInScope(ctx)
    : undefined
}

function openSaveWriteHold(
  ctx: SaveRunContext,
  write: ScopeWriteHoldRequest["write"],
  answer: "landed" | "lost",
  readBack: boolean,
): Promise<void> | null {
  return holdAfterWrite(
    ctx.scope.hold,
    {
      write,
      reads: roadmapPageReads(ctx.roadmapId),
      since: ctx.scope.since,
    },
    answer,
    readBack,
  )
}

async function handleAfterSaved(
  ctx: SaveRunContext,
  savedRoadmap: Roadmap,
  saved: { held: Promise<void> | null },
): Promise<SaveSettlement> {
  if (ctx.scope.letGo()) return { settleNow: false }
  // Patch the starting tenant's cached roadmap list from the authoritative save
  // response before read-back so header cues (3A1/3A2) update immediately even
  // when the follow-up list refetch is slow or fails into WriteHold (STY-228 S2).
  patchQueryData<readonly Roadmap[]>(
    ctx.queryClient,
    ctx.scope.keys.list(),
    (roadmaps) =>
      roadmaps.map((each) => (each.id === ctx.roadmapId ? savedRoadmap : each)),
  )
  const { readBack, letGo } = await ctx.readBackFor(null, null)
  if (letGo) return { settleNow: false }
  saved.held = openSaveWriteHold(ctx, holdLabel(ctx.mode), "landed", readBack)
  if (saved.held) return { settleNow: false }
  return {
    settleNow: true,
    items: cachedRoadmapItems(
      ctx.queryClient,
      ctx.scope.tenantSlug,
      ctx.roadmapId,
    ),
  }
}

async function settleSaveError(
  ctx: SaveRunContext,
  error: unknown,
): Promise<ControllerSaveResult> {
  const appError = toAppError(error)
  if (!ctx.scope.letGo() && appError.kind !== "unauthenticated") {
    await ctx.readBackFor(null, appError)
  }
  if (ctx.scope.letGo()) return { kind: "let-go" }
  const phaseAfter = ctx.controller.getSnapshot().phase
  const editAccessEnded =
    phaseAfter === "forbidden" ||
    (appError.kind === "forbidden" &&
      cachedRoadmapInScope(ctx)?.canEdit === false)
  const handledByController =
    editAccessEnded ||
    appError.kind === "unauthenticated" ||
    phaseAfter === "sync-failed"
  return handledByController
    ? { kind: "handled-by-controller" }
    : { kind: "failed", error: appError.kind }
}

function settleSavedOutcome(
  ctx: SaveRunContext,
  outcome: Extract<SaveActionOutcome, { status: "saved" }>,
  held: Promise<void> | null,
): ControllerSaveResult {
  if (held) {
    void held.then(() => {
      if (ctx.scope.letGo()) return
      ctx.controller.settleDeferredSave(
        cachedRoadmapItems(
          ctx.queryClient,
          ctx.scope.tenantSlug,
          ctx.roadmapId,
        ),
      )
      ctx.onDeferredSettled({
        kind: "saved",
        mode: ctx.mode,
        roadmap: outcome.roadmap,
        replayed: outcome.replayed,
      })
    })
  }
  return {
    kind: "saved",
    roadmap: outcome.roadmap,
    replayed: outcome.replayed,
    deferred: held !== null,
  }
}

async function settleAlreadySavedOutcome(
  ctx: SaveRunContext,
  outcome: Extract<SaveActionOutcome, { status: "already-saved" }>,
): Promise<ControllerSaveResult> {
  const readBackStartedAt = Date.now()
  const { readBack, letGo } = await ctx.readBackFor(outcome, null)
  if (letGo) return { kind: "let-go" }
  const holding = openSaveWriteHold(
    ctx,
    holdLabel(outcome.mode),
    "landed",
    readBack,
  )
  if (holding) {
    void holding.then(() => {
      if (ctx.scope.letGo()) return
      ctx.onDeferredSettled({
        kind: "already-saved",
        mode: outcome.mode,
        roadmap: freshRoadmapSince(ctx, readBackStartedAt),
      })
    })
  }
  return {
    kind: "already-saved",
    mode: outcome.mode,
    roadmap: holding ? undefined : freshRoadmapSince(ctx, readBackStartedAt),
    deferred: holding !== null,
  }
}

function recheckAfterUnconfirmedHold(ctx: SaveRunContext): void {
  if (ctx.scope.letGo()) return
  const freshList = cachedRoadmaps(ctx.queryClient, ctx.scope.tenantSlug)
  if (freshList === undefined) return
  const freshRoadmap = freshList.find(({ id }) => id === ctx.roadmapId)
  if (!freshRoadmap) {
    ctx.store.removeRoadmap(ctx.roadmapId)
    return
  }
  const freshItems = cachedRoadmapItems(
    ctx.queryClient,
    ctx.scope.tenantSlug,
    ctx.roadmapId,
  )
  if (freshItems === undefined) return
  void ctx.controller.recheckUnconfirmedSave(freshRoadmap, freshItems)
}

async function settleUnconfirmedOutcome(
  ctx: SaveRunContext,
  outcome: Extract<SaveActionOutcome, { status: "unconfirmed" }>,
): Promise<ControllerSaveResult> {
  const { readBack, letGo } = await ctx.readBackFor(outcome, null)
  if (letGo) return { kind: "let-go" }
  const holding = openSaveWriteHold(ctx, holdLabel(ctx.mode), "lost", readBack)
  // STY-187 D11 / STY-227 S2: run GET .../scratch adopt-or-1A3 check only once the
  // hold's Refresh finishes AND the original write scope is still live (never after
  // person-mismatch or tenant-removed discards the hold). `holdAfterWrite(..., "lost")`
  // always returns a hold promise.
  void holding?.then(() => {
    recheckAfterUnconfirmedHold(ctx)
  })
  return { kind: "unconfirmed" }
}

async function settleRefusedOutcome(
  ctx: SaveRunContext,
  outcome: Extract<SaveActionOutcome, { status: "refused" }>,
): Promise<ControllerSaveResult> {
  showCurrentText(ctx.queryClient, {
    keys: ctx.scope.keys,
    roadmapId: ctx.roadmapId,
    conflicts: outcome.conflicts,
    currentText: CURRENT_TEXT,
    before: ctx.before,
  })
  const { letGo } = await ctx.readBackFor(outcome, null)
  if (letGo) return { kind: "let-go" }
  ctx.store.update(
    ctx.roadmapId,
    (changes) => discardItems(changes, outcome.missingItems),
    { source: "reconcile" },
  )
  return {
    kind: "refused",
    conflicts: outcome.conflicts,
    removed: outcome.missingItems.map(({ item, position }) => ({
      item,
      position,
    })),
  }
}

/** The roadmap's items as its page shows them now, to name them as their cards do. */
function pageNow({
  queryClient,
  scope,
  roadmapId,
  store,
}: SaveRunContext): PageOfItems {
  return {
    items: cachedRoadmapItems(queryClient, scope.tenantSlug, roadmapId),
    changes: store.getSnapshot().changes.get(roadmapId),
  }
}

/** An outcome that saved nothing and needs only the roadmap read back. */
async function settleUnsavedOutcome(
  ctx: SaveRunContext,
  outcome: Extract<
    SaveActionOutcome,
    {
      status:
        | "not-listed"
        | "tag-limit-reached"
        | "roadmap-not-found"
        | "snapshot-unreadable"
    }
  >,
): Promise<ControllerSaveResult> {
  const { letGo } = await ctx.readBackFor(outcome, null)
  if (letGo) return { kind: "let-go" }
  switch (outcome.status) {
    case "not-listed":
      return {
        kind: "not-listed",
        unlisted: unlistedNames(outcome.unlisted, ctx.lists, pageNow(ctx)),
      }
    case "tag-limit-reached":
      return {
        kind: "tag-limit-reached",
        overLimit: outcome.overLimit,
        retired: retiredTags(outcome.retired, pageNow(ctx)),
      }
    case "roadmap-not-found":
      ctx.store.removeRoadmap(ctx.roadmapId)
      return { kind: "roadmap-not-found" }
    case "snapshot-unreadable":
      return { kind: "snapshot-unreadable" }
  }
}

/**
 * Shared API-mode save runner for `usePublish` (`mode: "save-draft"` and atomic
 * `mode: "save-and-publish"`, STY-187 D7–D11, STY-217): binds write scope at start,
 * patches `scope.keys.list()` from the authoritative save response before read-back
 * (`3A1`/`3A2` immediate header cues, STY-228), coordinates `WriteHold` deferred
 * settlement (`controller.settleDeferredSave`), re-checks unconfirmed saves after
 * Refresh only while `!scope.letGo()`, and settles refusals and `403` access rechecks.
 */
export function useControllerSave(
  roadmap: Roadmap,
): (request: ControllerSaveRequest) => Promise<ControllerSaveResult> {
  const store = usePendingChangesStore()
  const queryClient = useQueryClient()
  const startScope = useRoadmapWriteScope()
  const settleWrite = useRoadmapWriteSettlement(roadmap.id)

  return async ({ controller, mode, today, note, onDeferredSettled }) => {
    const scope = startScope()
    const saved: { held: Promise<void> | null } = { held: null }
    const ctx: SaveRunContext = {
      roadmapId: roadmap.id,
      scope,
      lists: cachedChoiceLists(queryClient, scope.keys),
      before: readBefore(queryClient, scope.keys, roadmap.id),
      queryClient,
      store,
      controller,
      mode,
      onDeferredSettled,
      readBackFor: async (
        outcome: SaveActionOutcome | null,
        error: Error | null,
      ) => {
        const call: RoadmapWriteCall = { scope, readBack: false }
        await settleWrite(outcome, error, call)
        return { readBack: call.readBack, letGo: scope.letGo() }
      },
    }

    const runSave =
      mode === "save-draft"
        ? controller.saveDraft
        : controller.publishWithChanges
    let outcome: SaveActionOutcome
    try {
      outcome = await runSave({
        today,
        note,
        afterSaved: ({ roadmap: savedRoadmap }) =>
          handleAfterSaved(ctx, savedRoadmap, saved),
      })
    } catch (error) {
      return settleSaveError(ctx, error)
    }

    if (scope.letGo()) return { kind: "let-go" }
    switch (outcome.status) {
      case "saved":
        return settleSavedOutcome(ctx, outcome, saved.held)
      case "already-saved":
        return settleAlreadySavedOutcome(ctx, outcome)
      case "unconfirmed":
        return settleUnconfirmedOutcome(ctx, outcome)
      case "refused":
        return settleRefusedOutcome(ctx, outcome)
      case "version-conflict":
      case "unreadable":
      case "invalid":
      case "blocked":
        return { kind: "handled-by-controller" }
      case "let-go":
        return { kind: "let-go" }
      case "not-listed":
      case "tag-limit-reached":
      case "roadmap-not-found":
      case "snapshot-unreadable":
        return settleUnsavedOutcome(ctx, outcome)
    }
  }
}
