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
 * Saves or publishes the roadmap's pending changes, once: never while a write of the
 * roadmap is under way, never retried (S13). Given `today`, sets `Last updated` to that
 * date in the same write ("Mark as updated today", STY-036 S6). Records what the write
 * came to in `PendingChangesStore` so leaving the page does not lose the outcome; on
 * success the changes it sent are no longer pending, and any made meanwhile stay. When
 * read-back fails or the answer was lost, opens a write hold until Refresh (DEF-015),
 * bound to the tenant and session it began in (STY-149 S3, as STY-142 S2).
 *
 * In API mode, routes exclusively through `ScratchSyncController` via `useControllerSave`:
 * `"save-draft"` (the default) writes to the shared draft (`POST …/save`, STY-187), and
 * `"save-and-publish"` writes and publishes atomically (`POST …/save-and-publish`, gated
 * on `roadmap.canPublish`, STY-217). In Google Sheets mode (`controller === null`,
 * retiring in `EPC-028`), delegates to `runSheetsPublish` (`sheets-publish.ts`).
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

    // EPC-028: Google Sheets-mode fallback (retires with `sheets-publish.ts`).
    // Bind the write scope synchronously before awaiting so a tab switch never crosses tenants.
    const scope = startScope()
    await runSheetsPublish({
      roadmapId: roadmap.id,
      sent,
      today,
      action,
      publish,
      scope,
      queryClient,
      store,
    })
  }
}
