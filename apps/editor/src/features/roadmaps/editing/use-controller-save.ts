import { useQueryClient } from "@tanstack/react-query"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { Conflict, ItemTarget } from "@/domain/roadmap/roadmap-changes"
import type { SaveScratchMode } from "@/domain/roadmap/roadmap-scratch-repository"
import { type AppErrorKind, toAppError } from "@/lib/errors"

import { cachedRoadmapItems, cachedRoadmaps } from "../hooks/roadmap-queries"
import {
  type CurrentText,
  patchQueryData,
  readBefore,
  showCurrentText,
} from "../hooks/use-publish-roadmap-changes"
import {
  type RoadmapWriteCall,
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
import type { ScratchSyncController } from "./scratch-sync-controller"
import type { SaveActionOutcome } from "./scratch-sync-policy"
import {
  cachedChoiceLists,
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
      readonly mode: SaveScratchMode
      readonly public: boolean
      readonly roadmap: Roadmap
      /** Required whenever `roadmap` is present so replay withholding fails closed (STY-187 D9). */
      readonly replayed: boolean
    }
  | {
      readonly mode: SaveScratchMode
      readonly public: boolean
      readonly roadmap?: undefined
      readonly replayed?: undefined
    }

export interface ControllerSaveRequest {
  readonly controller: ScratchSyncController
  readonly mode: SaveScratchMode
  readonly today?: string | undefined
  /** Optional save note sent only on Save; never placed in `PUT …/scratch` (STY-187 D8, D10). */
  readonly note?: string | null | undefined
  /** Whether the pending-changes store has edits that should be dropped on `roadmap-not-found`. */
  readonly removeStoreOnNotFound: boolean
  /** `WriteHold` label for the save mode (`"draft"` or `"published"`). */
  readonly writeLabel: (mode: SaveScratchMode) => ScopeWriteHoldRequest["write"]
  /** Invoked once a deferred `WriteHold` finishes so the caller can show its notice. */
  readonly onDeferredSettled: (settled: DeferredSaveSettlement) => void
}

export type ControllerSaveResult =
  | {
      readonly kind: "saved"
      readonly public: boolean
      readonly roadmap: Roadmap
      readonly replayed: boolean
      readonly deferred: boolean
    }
  | {
      readonly kind: "already-saved"
      readonly mode: SaveScratchMode
      readonly public: boolean
      readonly deferred: boolean
    }
  | { readonly kind: "unconfirmed" }
  | {
      readonly kind: "refused"
      readonly conflicts: readonly Conflict[]
      readonly removed: readonly ItemTarget[]
    }
  | { readonly kind: "not-listed"; readonly unlisted: readonly UnlistedNames[] }
  | { readonly kind: "snapshot-unreadable" }
  | { readonly kind: "roadmap-not-found" }
  | { readonly kind: "failed"; readonly error: AppErrorKind }
  | { readonly kind: "handled-by-controller" }
  | { readonly kind: "let-go" }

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

  return async ({
    controller,
    mode,
    today,
    note,
    removeStoreOnNotFound,
    writeLabel,
    onDeferredSettled,
  }) => {
    const scope = startScope()
    const lists = cachedChoiceLists(queryClient, scope.keys)
    const before = readBefore(queryClient, scope.keys, roadmap.id)
    const saved: { held: Promise<void> | null; isPublic: boolean } = {
      held: null,
      isPublic: roadmap.published,
    }
    const readBackFor = async (
      outcome: SaveActionOutcome | null,
      error: Error | null,
    ): Promise<{ readonly readBack: boolean; readonly letGo: boolean }> => {
      const call: RoadmapWriteCall = { scope, readBack: false }
      await settleWrite(outcome, error, call)
      return { readBack: call.readBack, letGo: scope.letGo() }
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
        afterSaved: async ({ public: isPublic, roadmap: savedRoadmap }) => {
          if (scope.letGo()) return { settleNow: false }
          saved.isPublic = isPublic
          // Patch the starting tenant's cached roadmap list from the authoritative save
          // response before read-back so header cues (3A1/3A2) update immediately even
          // when the follow-up list refetch is slow or fails into WriteHold (STY-228 S2).
          patchQueryData<readonly Roadmap[]>(
            queryClient,
            scope.keys.list(),
            (roadmaps) =>
              roadmaps.map((each) =>
                each.id === roadmap.id ? savedRoadmap : each,
              ),
          )
          const { readBack, letGo } = await readBackFor(null, null)
          if (letGo) return { settleNow: false }
          saved.held = holdAfterWrite(
            scope.hold,
            {
              write: writeLabel(mode),
              reads: roadmapPageReads(roadmap.id),
              since: scope.since,
            },
            "landed",
            readBack,
          )
          if (saved.held) return { settleNow: false }
          return {
            settleNow: true,
            items: cachedRoadmapItems(
              queryClient,
              scope.tenantSlug,
              roadmap.id,
            ),
          }
        },
      })
    } catch (error) {
      const appError = toAppError(error)
      if (!scope.letGo() && appError.kind !== "unauthenticated") {
        await readBackFor(null, appError)
      }
      if (scope.letGo()) return { kind: "let-go" }
      const phaseAfter = controller.getSnapshot().phase
      const freshRoadmap = cachedRoadmaps(queryClient, scope.tenantSlug)?.find(
        (each) => each.id === roadmap.id,
      )
      const editAccessEnded =
        phaseAfter === "forbidden" ||
        (appError.kind === "forbidden" && freshRoadmap?.canEdit === false)
      const handledByController =
        editAccessEnded ||
        appError.kind === "unauthenticated" ||
        phaseAfter === "sync-failed"
      return handledByController
        ? { kind: "handled-by-controller" }
        : { kind: "failed", error: appError.kind }
    }

    if (scope.letGo()) return { kind: "let-go" }

    switch (outcome.status) {
      case "saved": {
        if (!saved.held) {
          return {
            kind: "saved",
            public: saved.isPublic,
            roadmap: outcome.roadmap,
            replayed: outcome.replayed,
            deferred: false,
          }
        }
        const didPublic = saved.isPublic
        const savedRoadmap = outcome.roadmap
        const wasReplayed = outcome.replayed
        void saved.held.then(() => {
          if (scope.letGo()) return
          controller.settleDeferredSave(
            cachedRoadmapItems(queryClient, scope.tenantSlug, roadmap.id),
          )
          onDeferredSettled({
            mode,
            public: didPublic,
            roadmap: savedRoadmap,
            replayed: wasReplayed,
          })
        })
        return {
          kind: "saved",
          public: didPublic,
          roadmap: outcome.roadmap,
          replayed: outcome.replayed,
          deferred: true,
        }
      }
      case "already-saved": {
        const { readBack, letGo } = await readBackFor(outcome, null)
        if (letGo) return { kind: "let-go" }
        const didPublic = outcome.mode === "save-and-publish"
        const holding = holdAfterWrite(
          scope.hold,
          {
            write: writeLabel(outcome.mode),
            reads: roadmapPageReads(roadmap.id),
            since: scope.since,
          },
          "landed",
          readBack,
        )
        if (holding) {
          void holding.then(() => {
            if (scope.letGo()) return
            onDeferredSettled({ mode: outcome.mode, public: didPublic })
          })
        }
        return {
          kind: "already-saved",
          mode: outcome.mode,
          public: didPublic,
          deferred: holding !== null,
        }
      }
      case "unconfirmed": {
        const { readBack, letGo } = await readBackFor(outcome, null)
        if (letGo) return { kind: "let-go" }
        const holding = holdAfterWrite(
          scope.hold,
          {
            write: writeLabel(mode),
            reads: roadmapPageReads(roadmap.id),
            since: scope.since,
          },
          "lost",
          readBack,
        )
        // STY-187 D11 / STY-227 S2: run GET .../scratch adopt-or-1A3 check only once the
        // hold's Refresh finishes AND the original write scope is still live (never after
        // person-mismatch or tenant-removed discards the hold). `holdAfterWrite(..., "lost")`
        // always returns a hold promise.
        void holding?.then(() => {
          if (scope.letGo()) return
          const freshList = cachedRoadmaps(queryClient, scope.tenantSlug)
          if (freshList === undefined) return
          const freshRoadmap = freshList.find(({ id }) => id === roadmap.id)
          if (!freshRoadmap) {
            if (removeStoreOnNotFound) store.removeRoadmap(roadmap.id)
            return
          }
          const freshItems = cachedRoadmapItems(
            queryClient,
            scope.tenantSlug,
            roadmap.id,
          )
          if (freshItems === undefined) return
          void controller.recheckUnconfirmedSave(freshRoadmap, freshItems)
        })
        return { kind: "unconfirmed" }
      }
      case "refused": {
        showCurrentText(queryClient, {
          keys: scope.keys,
          roadmapId: roadmap.id,
          conflicts: outcome.conflicts,
          currentText: CURRENT_TEXT,
          before,
        })
        const { letGo } = await readBackFor(outcome, null)
        if (letGo) return { kind: "let-go" }
        store.update(
          roadmap.id,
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
      case "not-listed": {
        const { letGo } = await readBackFor(outcome, null)
        if (letGo) return { kind: "let-go" }
        return {
          kind: "not-listed",
          unlisted: unlistedNames(outcome.unlisted, lists),
        }
      }
      case "snapshot-unreadable": {
        const { letGo } = await readBackFor(outcome, null)
        if (letGo) return { kind: "let-go" }
        return { kind: "snapshot-unreadable" }
      }
      case "roadmap-not-found": {
        const { letGo } = await readBackFor(outcome, null)
        if (letGo) return { kind: "let-go" }
        if (removeStoreOnNotFound) store.removeRoadmap(roadmap.id)
        return { kind: "roadmap-not-found" }
      }
      case "version-conflict":
      case "unreadable":
      case "invalid":
      case "blocked":
        return { kind: "handled-by-controller" }
      case "let-go":
        return { kind: "let-go" }
    }
  }
}
