import { useQueryClient } from "@tanstack/react-query"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import { markedUpdated } from "@/domain/roadmap/roadmap-changes"
import { toAppError } from "@/lib/errors"

import {
  type CurrentText,
  readBefore,
  showCurrentText,
  usePublishRoadmapChanges,
} from "../hooks/use-publish-roadmap-changes"
import {
  type RoadmapWriteCall,
  useRoadmapWriteScope,
  useRoadmapWriteSettlement,
} from "../hooks/use-roadmap-write-scope"
import { holdAfterWrite, writeAnswer } from "../write-hold/hold-after-write"
import { roadmapPageReads } from "../write-hold/read-back"
import {
  discardItems,
  withCurrentItemText,
  withCurrentRoadmapText,
} from "./conflicts"
import { countChanges, settleReadBack } from "./pending-changes"
import { usePendingChangesStore } from "./pending-changes-context"
import {
  actionWhile,
  publishAction,
  type PublishNotice,
} from "./pending-changes-store"
import type { ScratchSyncController } from "./scratch-sync-controller"
import type { SaveActionOutcome } from "./scratch-sync-policy"
import { cachedChoiceLists, unlistedNames } from "./unlisted-names"
import { useScratchSyncController } from "./use-scratch-sync"

/** How a refusal shows the text it found, in the roadmap and its items as cached. */
export const CURRENT_TEXT: CurrentText = {
  roadmap: withCurrentRoadmapText,
  items: withCurrentItemText,
}

/**
 * Publishes (or saves) the roadmap's pending changes, once: never while a publish of the
 * roadmap is under way, never retried (S13). Given `today`, its date, the roadmap's
 * `Last updated` is set to it in the same write ("Mark as updated today", STY-036 S6).
 *
 * In API mode, routes exclusively through `ScratchSyncController.save` (STY-186 D9, D18)
 * so every write shares one per-roadmap version owner; in Google Sheets mode (no scratch
 * controller), uses `usePublishRoadmapChanges`.
 */
export function usePublish(
  roadmap: Roadmap,
): (today?: string) => Promise<void> {
  const store = usePendingChangesStore()
  const queryClient = useQueryClient()
  const startScope = useRoadmapWriteScope()
  const settleWrite = useRoadmapWriteSettlement(roadmap.id)
  const controller = useScratchSyncController(roadmap.id)
  const { publish } = usePublishRoadmapChanges(roadmap.id, {
    currentText: CURRENT_TEXT,
  })
  const action = publishAction(roadmap)

  const publishViaController = async (
    activeController: ScratchSyncController,
    today: string | undefined,
  ) => {
    const sent = store.getSnapshot().changes.get(roadmap.id)
    if (!sent || countChanges(sent) === 0) return
    if (!store.startPublish(roadmap.id)) return
    // The scope it is made in, for its answer, though the tab may move (STY-149 S3).
    const scope = startScope()
    const lists = cachedChoiceLists(queryClient, scope.keys)
    const before = readBefore(queryClient, scope.keys, roadmap.id)
    const saved: { held: Promise<void> | null; action: typeof action } = {
      held: null,
      action,
    }
    let outcome: SaveActionOutcome

    try {
      outcome = await activeController.save({
        today,
        afterSaved: async ({ public: isPublic }) => {
          if (scope.letGo()) return { settleNow: false }
          saved.action = actionWhile(isPublic)
          const call: RoadmapWriteCall = { scope, readBack: false }
          await settleWrite(null, null, call)
          if (scope.letGo()) return { settleNow: false }
          saved.held = holdAfterWrite(
            scope.hold,
            {
              write: saved.action,
              reads: roadmapPageReads(roadmap.id),
              since: scope.since,
            },
            "landed",
            call.readBack,
          )
          if (saved.held) return { settleNow: false }
          return {
            settleNow: true,
            items: queryClient.getQueryData(scope.keys.items(roadmap.id)),
          }
        },
      })
    } catch (error) {
      const appError = toAppError(error)
      if (!scope.letGo() && appError.kind !== "unauthenticated") {
        await settleWrite(null, appError, { scope, readBack: false })
      }
      const phaseAfter = activeController.getSnapshot().phase
      const handledByController =
        appError.kind === "forbidden" ||
        appError.kind === "unauthenticated" ||
        phaseAfter === "sync-failed"
      store.finishPublish(
        roadmap.id,
        scope.letGo() || handledByController
          ? null
          : { action, kind: "failed", error: appError.kind },
      )
      return
    }

    if (scope.letGo()) {
      store.finishPublish(roadmap.id, null)
      return
    }

    let notice: PublishNotice | null = null
    switch (outcome.status) {
      case "saved": {
        const published: PublishNotice = {
          action: saved.action,
          kind: "published",
        }
        if (!saved.held) {
          notice = published
          break
        }
        void saved.held.then(() => {
          if (scope.letGo()) return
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
          store.showNotice(roadmap.id, published)
        })
        notice = null
        break
      }
      case "already-saved": {
        const call: RoadmapWriteCall = { scope, readBack: false }
        await settleWrite(outcome, null, call)
        if (scope.letGo()) {
          store.finishPublish(roadmap.id, null)
          return
        }
        const published: PublishNotice = { action, kind: "published" }
        const holding = holdAfterWrite(
          scope.hold,
          {
            write: action,
            reads: roadmapPageReads(roadmap.id),
            since: scope.since,
          },
          "landed",
          call.readBack,
        )
        if (!holding) {
          notice = published
          break
        }
        void holding.then(() => {
          if (scope.letGo()) return
          store.showNotice(roadmap.id, published)
        })
        notice = null
        break
      }
      case "unconfirmed": {
        const call: RoadmapWriteCall = { scope, readBack: false }
        await settleWrite(outcome, null, call)
        if (scope.letGo()) {
          store.finishPublish(roadmap.id, null)
          return
        }
        void holdAfterWrite(
          scope.hold,
          {
            write: action,
            reads: roadmapPageReads(roadmap.id),
            since: scope.since,
          },
          "lost",
          call.readBack,
        )
        notice = null
        break
      }
      case "refused": {
        showCurrentText(queryClient, {
          keys: scope.keys,
          roadmapId: roadmap.id,
          conflicts: outcome.conflicts,
          currentText: CURRENT_TEXT,
          before,
        })
        const call: RoadmapWriteCall = { scope, readBack: false }
        await settleWrite(outcome, null, call)
        if (scope.letGo()) {
          store.finishPublish(roadmap.id, null)
          return
        }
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
      }
      case "not-listed": {
        const call: RoadmapWriteCall = { scope, readBack: false }
        await settleWrite(outcome, null, call)
        if (scope.letGo()) {
          store.finishPublish(roadmap.id, null)
          return
        }
        notice = {
          action,
          kind: "not-listed",
          unlisted: unlistedNames(outcome.unlisted, lists),
        }
        break
      }
      case "roadmap-not-found": {
        const call: RoadmapWriteCall = { scope, readBack: false }
        await settleWrite(outcome, null, call)
        if (scope.letGo()) {
          store.finishPublish(roadmap.id, null)
          return
        }
        store.removeRoadmap(roadmap.id)
        notice = null
        break
      }
      case "version-conflict":
      case "unreadable":
      case "invalid":
      case "blocked":
      case "let-go":
        notice = null
        break
    }
    store.finishPublish(roadmap.id, notice)
  }

  return async (today) => {
    if (controller !== null) {
      await publishViaController(controller, today)
      return
    }
    const sent = store.getSnapshot().changes.get(roadmap.id)
    if (!sent || countChanges(sent) === 0) return
    if (!store.startPublish(roadmap.id)) return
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
