import type { QueryClient } from "@tanstack/react-query"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import { type AppErrorKind, toAppError } from "@/lib/errors"

import type {
  RoadmapWriteCall,
  RoadmapWriteScope,
} from "../hooks/use-roadmap-write-scope"
import type { PendingChangesStore } from "./pending-changes-store"
import type { PublicationDialogSettlement } from "./publication-dialog-scope"
import type { ScratchSyncController } from "./scratch-sync-controller"
import type { PublishSnapshotActionOutcome } from "./scratch-sync-policy"
import { createPublicationSettler } from "./settle-publication-write"

interface PublishSnapshotWriteHandlers {
  readonly onPublished: (scope: RoadmapWriteScope) => void
  readonly onChanged: (
    roadmap: Roadmap,
    scope: RoadmapWriteScope,
  ) => Extract<PublicationDialogSettlement, "close" | "keep-open">
  readonly onUnreadable: (scope: RoadmapWriteScope) => void
  readonly onUnauthenticated: () => Extract<
    PublicationDialogSettlement,
    "close" | "expired"
  >
  readonly onForbidden: (
    refreshed: Roadmap | undefined,
    scope: RoadmapWriteScope,
  ) => void
  readonly onFailed: (error: AppErrorKind, scope: RoadmapWriteScope) => void
}

interface ExecutePublishSnapshotWriteOptions {
  readonly controller: ScratchSyncController
  readonly roadmap: Roadmap
  readonly input: {
    readonly snapshotId: string
    readonly expectedPublishedSnapshotId: string | null
  }
  readonly queryClient: QueryClient
  readonly store: PendingChangesStore
  readonly scope: RoadmapWriteScope
  readonly settleWrite: (
    result: PublishSnapshotActionOutcome | null,
    error: Error | null,
    call: RoadmapWriteCall,
  ) => Promise<void>
  readonly handlers: PublishSnapshotWriteHandlers
}

function isSnapshotStillPublished(
  reconciled: Roadmap | undefined,
  snapshotId: string,
): boolean {
  return (
    reconciled === undefined ||
    reconciled.draftStatus?.publication?.snapshotId === snapshotId
  )
}

function settlePublishSnapshotResult(
  result: PublishSnapshotActionOutcome,
  options: ExecutePublishSnapshotWriteOptions,
  settler: ReturnType<
    typeof createPublicationSettler<PublishSnapshotActionOutcome>
  >,
): Promise<PublicationDialogSettlement> {
  const { roadmap, input, store, scope, handlers } = options
  if (
    scope.letGo() ||
    result.status === "blocked" ||
    result.status === "let-go"
  ) {
    return Promise.resolve("close")
  }
  // Clear any prior `2C2` post-save notice before settling this standalone publish so
  // it never stacks beside the outcome notice or stays stale under a `WriteHold`.
  store.clearDraftNotice(roadmap.id)

  switch (result.status) {
    case "published":
      settler.patchListed(result.roadmap, { replayed: result.replayed })
      return settler
        .settleLanded(result, (reconciled) => {
          // `D6`: announce publication only if no newer publication superseded it.
          if (isSnapshotStillPublished(reconciled, input.snapshotId)) {
            handlers.onPublished(scope)
          }
        })
        .then(() => "close")
    case "changed":
      settler.patchListed(result.roadmap, { replayed: false })
      return settler
        .settle(result, null)
        .then(({ letGo }) =>
          letGo ? "close" : handlers.onChanged(result.roadmap, scope),
        )
    case "snapshot-unreadable":
      return settler.settle(result, null).then(({ letGo }) => {
        if (!letGo) handlers.onUnreadable(scope)
        return "close"
      })
    case "unconfirmed":
      return settler.settleUnconfirmed(result).then(() => "close")
    case "roadmap-not-found":
      return settler
        .settleNotFound(result, () => {
          store.removeRoadmap(roadmap.id)
        })
        .then(() => "close")
  }
}

/**
 * Shared `POST …/publish` execution and settlement for `useSnapshotPublicationReview`
 * and `usePublishSnapshot` (`STY-187` D8–D9, `STY-218` D6–D7).
 */
export function executePublishSnapshotWrite(
  options: ExecutePublishSnapshotWriteOptions,
): Promise<PublicationDialogSettlement> {
  const {
    controller,
    roadmap,
    input,
    queryClient,
    store,
    scope,
    settleWrite,
    handlers,
  } = options
  const settler = createPublicationSettler<PublishSnapshotActionOutcome>({
    queryClient,
    roadmapId: roadmap.id,
    writeKind: "published",
    scope,
    settleWrite,
  })

  return controller.publishSnapshot(roadmap, input).then(
    (result) => settlePublishSnapshotResult(result, options, settler),
    (caught: unknown) => {
      const appError = toAppError(caught)
      if (scope.letGo()) return "close"
      if (appError.kind === "unauthenticated") {
        return handlers.onUnauthenticated()
      }
      return settler
        .settleFailure(appError, {
          onForbidden: (refreshed) => {
            store.clearDraftNotice(roadmap.id)
            handlers.onForbidden(refreshed, scope)
          },
          onFailed: (error) => {
            handlers.onFailed(error.kind, scope)
          },
        })
        .then(() => "close")
    },
  )
}
