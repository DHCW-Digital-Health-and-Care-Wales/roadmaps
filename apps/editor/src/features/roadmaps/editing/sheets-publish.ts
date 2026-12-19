import type { QueryClient } from "@tanstack/react-query"

import {
  markedUpdated,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import { toAppError } from "@/lib/errors"

import type { PublishResult } from "../hooks/use-publish-roadmap-changes"
import type { RoadmapWriteScope } from "../hooks/use-roadmap-write-scope"
import { holdAfterWrite, writeAnswer } from "../write-hold/hold-after-write"
import { roadmapPageReads } from "../write-hold/read-back"
import { discardItems } from "./conflicts"
import { settleReadBack } from "./pending-changes"
import {
  actionWhile,
  type PendingChangesStore,
  type PublishNotice,
} from "./pending-changes-store"
import { cachedChoiceLists, unlistedNames } from "./unlisted-names"

interface SheetsPublishParams {
  readonly roadmapId: string
  readonly sent: RoadmapChanges
  readonly today?: string | undefined
  readonly action: "publish" | "save"
  readonly publish: (
    changes: RoadmapChanges,
    scope: RoadmapWriteScope,
  ) => Promise<PublishResult>
  readonly scope: RoadmapWriteScope
  readonly queryClient: QueryClient
  readonly store: PendingChangesStore
}

/**
 * Isolated Google Sheets-mode publish path (retires in `EPC-028` alongside
 * `usePublishRoadmapChanges`; kept separate from the API-mode draft save path in
 * `use-publish.ts` without reworking Sheets internals per `CHO-119` D4).
 *
 * Settles pending changes against read-back once the roadmap and its items are read
 * again, opening a write hold if read-back fails or the answer was lost (DEF-015), with
 * the changes sent still pending; a publish that landed then settles and says so once
 * the hold lifts. A refusal discards changes to missing items and leaves conflicts for
 * review; unlisted choices are named from the lists cached at start (STY-149 S3); a gone
 * roadmap loses its changes (STY-026). The notice says "published" or "saved" as the data
 * source answered, when it says (STY-148 D1), and once `scope` is let go of nothing
 * settles, shows or is held (STY-149 S3, as STY-142 S2).
 */
export async function runSheetsPublish({
  roadmapId,
  sent,
  today,
  action,
  publish,
  scope,
  queryClient,
  store,
}: SheetsPublishParams): Promise<void> {
  const lists = cachedChoiceLists(queryClient, scope.keys)
  let publishedResult: PublishResult
  try {
    // Settles once the roadmap and its items are read again, or have failed to be.
    publishedResult = await publish(markedUpdated(sent, today), scope)
  } catch (error) {
    store.finishPublish(
      roadmapId,
      scope.letGo()
        ? null
        : { action, kind: "failed", error: toAppError(error).kind },
    )
    return
  }
  const { outcome, readBack } = publishedResult
  if (scope.letGo()) {
    store.finishPublish(roadmapId, null)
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
      reads: roadmapPageReads(roadmapId),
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
          roadmapId,
          (changes) =>
            settleReadBack(
              changes,
              sent,
              queryClient.getQueryData(scope.keys.items(roadmapId)),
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
        store.showNotice(roadmapId, published)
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
        roadmapId,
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
      store.removeRoadmap(roadmapId)
      notice = null
      break
  }
  store.finishPublish(roadmapId, notice)
}
