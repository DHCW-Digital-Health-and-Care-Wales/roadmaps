import { useQueryClient } from "@tanstack/react-query"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import { markedUpdated } from "@/domain/roadmap/roadmap-changes"
import { toAppError } from "@/lib/errors"

import { usePublishRoadmapChanges } from "../hooks/use-publish-roadmap-changes"
import { useRoadmapWriteScope } from "../hooks/use-roadmap-write-scope"
import { holdAfterWrite, writeAnswer } from "../write-hold/hold-after-write"
import { roadmapPageReads } from "../write-hold/read-back"
import { discardItems } from "./conflicts"
import { countChanges, settleReadBack } from "./pending-changes"
import { usePendingChangesStore } from "./pending-changes-context"
import {
  actionWhile,
  publishAction,
  type PublishNotice,
} from "./pending-changes-store"
import { cachedChoiceLists, unlistedNames } from "./unlisted-names"
import { CURRENT_TEXT, useControllerSave } from "./use-controller-save"
import { useScratchSyncController } from "./use-scratch-sync"

/**
 * Publishes (or saves) the roadmap's pending changes, once: never while a publish of the
 * roadmap is under way, never retried (S13). Given `today`, its date, the roadmap's
 * `Last updated` is set to it in the same write ("Mark as updated today", STY-036 S6).
 * What it came to is the roadmap's notice; on success the changes it sent are no longer
 * pending, and any made meanwhile stay. Once the roadmap and its items are not read
 * back after it, or its answer was lost, the app is held until a Refresh reads them
 * (DEF-015), the changes sent still pending; a publish that landed then settles and
 * says so.
 * A refusal discards the changes to items that are gone and leaves each conflict to the
 * review, showing the co-lead's text even if the read after it fails; a roadmap gone
 * from the list loses its changes (STY-026). Choices no longer listed are named, by the
 * lists as they were when it began, and every change stays pending (STY-149 S3).
 * What its answer reads again and holds is the tenant it was made in, and once that
 * session or tenant is let go of it changes nothing the person held: no changes settle,
 * no notice shows and nothing is held (STY-149 S3, as STY-142 S2). The notice says
 * "published" or "saved" as the data source answered, when it says (STY-148 D1).
 * Works through the store alone, so leaving the page does not lose the outcome.
 *
 * In API mode, routes exclusively through `ScratchSyncController.save` via
 * `useControllerSave` (STY-186 D9, D18) so every write shares one per-roadmap version
 * owner; in Google Sheets mode (no scratch controller), uses `usePublishRoadmapChanges`.
 */
export function usePublish(
  roadmap: Roadmap,
): (today?: string) => Promise<void> {
  const store = usePendingChangesStore()
  const queryClient = useQueryClient()
  const startScope = useRoadmapWriteScope()
  const controller = useScratchSyncController(roadmap.id)
  const runControllerSave = useControllerSave(roadmap)
  const { publish } = usePublishRoadmapChanges(roadmap.id, {
    currentText: CURRENT_TEXT,
  })
  const action = publishAction(roadmap)

  return async (today) => {
    const sent = store.getSnapshot().changes.get(roadmap.id)
    if (!sent || countChanges(sent) === 0) return
    if (!store.startPublish(roadmap.id)) return

    if (controller !== null) {
      const result = await runControllerSave({
        controller,
        mode: "save",
        today,
        removeStoreOnNotFound: true,
        writeLabel: actionWhile,
        onDeferredSettled: (didPublic) => {
          store.showNotice(roadmap.id, {
            action: actionWhile(didPublic),
            kind: "published",
          })
        },
      })
      let notice: PublishNotice | null = null
      switch (result.kind) {
        case "saved":
          notice = result.deferred
            ? null
            : { action: actionWhile(result.public), kind: "published" }
          break
        case "already-saved":
          notice = result.deferred
            ? null
            : {
                action:
                  result.mode === "save-and-publish"
                    ? actionWhile(true)
                    : action,
                kind: "published",
              }
          break
        case "refused":
          notice = {
            action,
            kind: "refused",
            conflicts: result.conflicts,
            removed: result.removed,
          }
          break
        case "not-listed":
          notice = { action, kind: "not-listed", unlisted: result.unlisted }
          break
        case "failed":
          notice = { action, kind: "failed", error: result.error }
          break
        case "unconfirmed":
        case "roadmap-not-found":
        case "handled-by-controller":
        case "let-go":
          notice = null
          break
      }
      store.finishPublish(roadmap.id, notice)
      return
    }

    // The scope it is made in, for its answer, though the tab may move (STY-149 S3).
    const scope = startScope()
    const lists = cachedChoiceLists(queryClient, scope.keys)
    let publishedResult: Awaited<ReturnType<typeof publish>>
    try {
      // Settles once the roadmap and its items are read again, or have failed to be.
      publishedResult = await publish(markedUpdated(sent, today), scope)
    } catch (error) {
      store.finishPublish(
        roadmap.id,
        scope.letGo()
          ? null
          : { action, kind: "failed", error: toAppError(error).kind },
      )
      return
    }
    const { outcome, readBack } = publishedResult
    if (scope.letGo()) {
      store.finishPublish(roadmap.id, null)
      return
    }
    // What it did, as the data source answered, when it says (STY-148 D1).
    const did =
      outcome.status === "published" && outcome.public !== undefined
        ? actionWhile(outcome.public)
        : action
    const holding = holdAfterWrite(
      scope.hold,
      {
        write: did,
        reads: roadmapPageReads(roadmap.id),
        since: scope.since,
      },
      writeAnswer(outcome.status, "published"),
      readBack,
    )
    let notice: PublishNotice | null
    switch (outcome.status) {
      case "published": {
        const published: PublishNotice = { action: did, kind: "published" }
        const settle = () => {
          store.update(
            roadmap.id,
            (changes) =>
              settleReadBack(
                changes,
                sent,
                queryClient.getQueryData(scope.keys.items(roadmap.id)),
              ),
            { source: "reconcile" },
          )
        }
        if (!holding) {
          settle()
          notice = published
          break
        }
        void holding.then(() => {
          if (scope.letGo()) return
          settle()
          store.showNotice(roadmap.id, published)
        })
        notice = null
        break
      }
      case "unconfirmed":
        // Held above, by `holdAfterWrite` (DEF-015).
        notice = null
        break
      case "refused":
        store.update(
          roadmap.id,
          (changes) => discardItems(changes, outcome.missingItems),
          { source: "reconcile" },
        )
        notice = {
          action,
          kind: "refused",
          conflicts: outcome.conflicts,
          removed: outcome.missingItems.map(({ item, position }) => ({
            item,
            position,
          })),
        }
        break
      case "not-listed":
        notice = {
          action,
          kind: "not-listed",
          unlisted: unlistedNames(outcome.unlisted, lists),
        }
        break
      case "roadmap-not-found":
        // Its page says so in place of the roadmap (S6).
        store.removeRoadmap(roadmap.id)
        notice = null
        break
    }
    store.finishPublish(roadmap.id, notice)
  }
}
