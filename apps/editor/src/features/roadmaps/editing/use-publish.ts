import { useQueryClient } from "@tanstack/react-query"

import type { Roadmap, RoadmapDraftStatus } from "@/domain/roadmap/roadmap"
import type { SaveScratchMode } from "@/domain/roadmap/roadmap-scratch-repository"

import { usePublishRoadmapChanges } from "../hooks/use-publish-roadmap-changes"
import { useRoadmapWriteScope } from "../hooks/use-roadmap-write-scope"
import { countChanges } from "./pending-changes"
import { usePendingChangesStore } from "./pending-changes-context"
import {
  type PendingChangesStore,
  type PinnedDraftPublish,
  publishAction,
  type PublishNotice,
} from "./pending-changes-store"
import type { ScratchSyncController } from "./scratch-sync-controller"
import { runSheetsPublish } from "./sheets-publish"
import {
  type ControllerSaveRequest,
  type ControllerSaveResult,
  CURRENT_TEXT,
  useControllerSave,
} from "./use-controller-save"
import { useScratchSyncController } from "./use-scratch-sync"

/** Returns the pinned target when `status` holds an unpublished latest snapshot. */
function unpublishedDraftPin(
  status: RoadmapDraftStatus | undefined,
): PinnedDraftPublish | undefined {
  if (
    status === undefined ||
    status.publication?.snapshotId === status.latestSnapshotId
  ) {
    return undefined
  }
  return {
    snapshotId: status.latestSnapshotId,
    expectedPublishedSnapshotId: status.publication?.snapshotId ?? null,
  }
}

/**
 * Builds the `2C2` post-save notice for an API-mode Save to shared draft (STY-187 D8, D9):
 * pins `{ snapshotId, expectedPublishedSnapshotId }` from the `POST …/save` response only
 * when `replayed === false` (failing closed when omitted) and the saved version is not
 * already the active publication.
 */
function draftSavedNotice(
  savedRoadmap?: Roadmap,
  replayed?: boolean,
): PublishNotice {
  const pinnedPublish =
    replayed === false
      ? unpublishedDraftPin(savedRoadmap?.draftStatus)
      : undefined
  return {
    action: "draft",
    kind: "published",
    ...(pinnedPublish !== undefined ? { pinnedPublish } : {}),
  }
}

/** Builds the `2B4` post-save-and-publish notice (STY-217 S1, D2). */
function savedAndPublishedNotice(): PublishNotice {
  return { action: "draft", kind: "published", savedAndPublished: true }
}

function savedNotice(
  mode: SaveScratchMode,
  savedRoadmap?: Roadmap,
  replayed?: boolean,
): PublishNotice {
  return mode === "save-and-publish"
    ? savedAndPublishedNotice()
    : draftSavedNotice(savedRoadmap, replayed)
}

/**
 * Builds the notice when an uncertain earlier save had already consumed the scratch.
 * If the lead explicitly asked for `Save and publish` while only an earlier `save-draft`
 * landed, never silently publish an unwitnessed snapshot — explicitly warn that nothing
 * was published yet (`saved-not-published`) and pin `Publish now…` to the freshly read
 * shared draft so the lead can confirm publication through `PublishSnapshotDialog` (STY-217).
 */
function alreadySavedNotice(
  requestedMode: SaveScratchMode,
  earlierMode: SaveScratchMode,
  freshRoadmap?: Roadmap,
): PublishNotice {
  if (earlierMode === "save-and-publish") return savedAndPublishedNotice()
  if (requestedMode !== "save-and-publish") return draftSavedNotice()
  const status = freshRoadmap?.draftStatus
  const pinnedPublish = unpublishedDraftPin(status)
  if (status !== undefined && pinnedPublish === undefined) {
    return draftSavedNotice()
  }
  return {
    action: "draft",
    kind: "saved-not-published",
    ...(pinnedPublish !== undefined ? { pinnedPublish } : {}),
  }
}

function mapControllerSaveResult(
  result: ControllerSaveResult,
  mode: SaveScratchMode,
): { readonly notice: PublishNotice | null; readonly clearInputs: boolean } {
  switch (result.kind) {
    case "saved":
      return result.deferred
        ? { notice: null, clearInputs: false }
        : {
            notice: savedNotice(mode, result.roadmap, result.replayed),
            clearInputs: true,
          }
    case "already-saved":
      return result.deferred
        ? { notice: null, clearInputs: false }
        : {
            notice: alreadySavedNotice(mode, result.mode, result.roadmap),
            clearInputs: true,
          }
    case "refused":
      return {
        notice: {
          action: "draft",
          kind: "refused",
          conflicts: result.conflicts,
          removed: result.removed,
        },
        clearInputs: false,
      }
    case "not-listed":
      return {
        notice: {
          action: "draft",
          kind: "not-listed",
          unlisted: result.unlisted,
        },
        clearInputs: false,
      }
    case "snapshot-unreadable":
      return {
        notice: { action: "draft", kind: "snapshot-unreadable" },
        clearInputs: false,
      }
    case "failed":
      return {
        notice: {
          action: "draft",
          kind: "failed",
          error: result.error,
          ...(mode === "save-and-publish" ? { savedAndPublished: true } : {}),
        },
        clearInputs: false,
      }
    case "unconfirmed":
    case "roadmap-not-found":
    case "handled-by-controller":
    case "let-go":
      return { notice: null, clearInputs: false }
  }
}

async function runApiDraftSave({
  roadmapId,
  controller,
  mode,
  today,
  note,
  onSaved,
  runControllerSave,
  store,
}: {
  readonly roadmapId: string
  readonly controller: ScratchSyncController
  readonly mode: SaveScratchMode
  readonly today?: string | undefined
  readonly note?: string | null | undefined
  readonly onSaved?: (() => void) | undefined
  readonly runControllerSave: (
    request: ControllerSaveRequest,
  ) => Promise<ControllerSaveResult>
  readonly store: PendingChangesStore
}): Promise<void> {
  const result = await runControllerSave({
    controller,
    mode,
    today,
    note,
    onDeferredSettled: (settled) => {
      onSaved?.()
      store.showNotice(
        roadmapId,
        settled.kind === "saved"
          ? savedNotice(settled.mode, settled.roadmap, settled.replayed)
          : alreadySavedNotice(mode, settled.mode, settled.roadmap),
      )
    },
  })
  const { notice, clearInputs } = mapControllerSaveResult(result, mode)
  if (clearInputs) onSaved?.()
  store.finishPublish(roadmapId, notice)
}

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
 * In API mode, routes exclusively through `ScratchSyncController` via `useControllerSave`:
 * `"save-draft"` (the default) writes to the shared draft (`POST …/save`, STY-187), and
 * `"save-and-publish"` writes and publishes atomically (`POST …/save-and-publish`, gated
 * on `roadmap.canPublish`, STY-217). In Google Sheets mode (no scratch controller), uses
 * `runSheetsPublish` (`sheets-publish.ts`, retiring in `EPC-028`).
 */
export function usePublish(
  roadmap: Roadmap,
  options?: { readonly onSaved?: (() => void) | undefined },
): (
  today?: string,
  note?: string | null,
  mode?: SaveScratchMode,
) => Promise<void> {
  const store = usePendingChangesStore()
  const queryClient = useQueryClient()
  const startScope = useRoadmapWriteScope()
  const controller = useScratchSyncController(roadmap.id)
  const runControllerSave = useControllerSave(roadmap)
  const { publish } = usePublishRoadmapChanges(roadmap.id, {
    currentText: CURRENT_TEXT,
  })
  const action = publishAction(roadmap)

  return async (today, note, mode = "save-draft") => {
    const sent = store.getSnapshot().changes.get(roadmap.id)
    if (!sent || countChanges(sent) === 0) return
    if (
      controller !== null &&
      mode === "save-and-publish" &&
      !roadmap.canPublish
    ) {
      return
    }
    if (!store.startPublish(roadmap.id)) return

    if (controller !== null) {
      await runApiDraftSave({
        roadmapId: roadmap.id,
        controller,
        mode,
        today,
        note,
        onSaved: options?.onSaved,
        runControllerSave,
        store,
      })
      return
    }

    await runSheetsPublish({
      roadmapId: roadmap.id,
      sent,
      today,
      action,
      publish,
      startScope,
      queryClient,
      store,
    })
  }
}
