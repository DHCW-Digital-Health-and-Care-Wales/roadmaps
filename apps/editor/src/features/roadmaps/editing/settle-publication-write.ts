import type { QueryClient } from "@tanstack/react-query"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  applyPublicationUpdate,
  type PublicationUpdateOptions,
} from "@/domain/roadmap/roadmap-snapshot"
import { type AppError, type AppErrorKind, toAppError } from "@/lib/errors"

import { cachedRoadmaps } from "../hooks/roadmap-queries"
import { patchQueryData } from "../hooks/use-publish-roadmap-changes"
import type {
  RoadmapWriteCall,
  RoadmapWriteScope,
} from "../hooks/use-roadmap-write-scope"
import { holdAfterWrite } from "../write-hold/hold-after-write"
import { roadmapPageReads } from "../write-hold/read-back"
import type { PendingChangesStore } from "./pending-changes-store"
import type { ScratchSyncController } from "./scratch-sync-controller"
import type { PublishSnapshotActionOutcome } from "./scratch-sync-policy"

type PublicationWriteKind = "published" | "unpublished"

export interface SettledPublicationWrite {
  readonly readBack: boolean
  readonly letGo: boolean
}

/** Controller identity and reset generation tracked by publication dialog reducers. */
export interface PublicationControllerScope {
  readonly controller: ScratchSyncController | null
  readonly generation: number
}

export function isSameControllerScope(
  a: PublicationControllerScope,
  b: PublicationControllerScope,
): boolean {
  return a.controller === b.controller && a.generation === b.generation
}

/** Publication outcome notice paired with the write scope that produced it. */
export interface ScopedPublicationNotice<TNotice> {
  readonly notice: TNotice
  readonly scope: RoadmapWriteScope
}

/**
 * Clears stale notices across controller resets/let-go while keeping a same-session
 * `403` publish refusal visible when its access recheck subsequently removes edit
 * rights and detaches the controller (`STY-187` D9, `STY-218` D7).
 */
export function retainPublicationNotice<TNotice>(
  current: ScopedPublicationNotice<TNotice> | null,
  isForbiddenNotice: (notice: TNotice) => boolean,
): ScopedPublicationNotice<TNotice> | null {
  if (current === null) return null
  return isForbiddenNotice(current.notice) && !current.scope.letGo()
    ? current
    : null
}

/**
 * Shared settlement + post-write read-back hold helper for API-mode snapshot publication
 * and roadmap unpublish writes (`STY-218` D6, D7): patches the cached roadmap list under
 * server-timestamp precedence, settles query cache and both snapshot history filters,
 * opens a `WriteHold` when read-back lags or a response is lost (`3W2`), reads the
 * reconciled cached roadmap after settlement/hold release so completion notices never
 * contradict a later publication (`D6`), and handles the shared forbidden/failed error
 * tail.
 */
export function createPublicationSettler<TOutcome>({
  queryClient,
  roadmapId,
  writeKind,
  scope,
  settleWrite,
}: {
  readonly queryClient: QueryClient
  readonly roadmapId: string
  readonly writeKind: PublicationWriteKind
  readonly scope: RoadmapWriteScope
  readonly settleWrite: (
    result: TOutcome | null,
    error: Error | null,
    call: RoadmapWriteCall,
  ) => Promise<void>
}) {
  const cachedRoadmap = (): Roadmap | undefined =>
    cachedRoadmaps(queryClient, scope.tenantSlug)?.find(
      (each) => each.id === roadmapId,
    )

  const patchListed = (
    fresh: Roadmap,
    options: PublicationUpdateOptions,
  ): void => {
    patchQueryData<readonly Roadmap[]>(
      queryClient,
      scope.keys.list(),
      (roadmaps) => applyPublicationUpdate(roadmaps, fresh, options),
    )
  }

  const settle = (
    result: TOutcome | null,
    error: Error | null,
  ): Promise<SettledPublicationWrite> => {
    const call: RoadmapWriteCall = { scope, readBack: false }
    return settleWrite(result, error, call).then(() => ({
      readBack: call.readBack,
      letGo: scope.letGo(),
    }))
  }

  const hold = (answer: "landed" | "lost", readBack: boolean) =>
    holdAfterWrite(
      scope.hold,
      {
        write: writeKind,
        reads: roadmapPageReads(roadmapId),
        since: scope.since,
      },
      answer,
      readBack,
    )

  return {
    patchListed,
    settle,
    settleLanded: (
      result: TOutcome,
      onLanded: (reconciled: Roadmap | undefined) => void,
    ): Promise<boolean> =>
      settle(result, null).then(({ readBack, letGo }) => {
        if (letGo) return true
        const holding = hold("landed", readBack)
        if (!holding) {
          onLanded(cachedRoadmap())
          return true
        }
        void holding.then(() => {
          if (scope.letGo()) return
          onLanded(cachedRoadmap())
        })
        return true
      }),
    settleUnconfirmed: (result: TOutcome): Promise<boolean> =>
      settle(result, null).then(({ readBack, letGo }) => {
        if (letGo) return true
        void hold("lost", readBack)
        return true
      }),
    settleNotFound: (
      result: TOutcome,
      onRemoved: () => void,
    ): Promise<boolean> =>
      settle(result, null).then(({ letGo }) => {
        if (letGo) return true
        onRemoved()
        return true
      }),
    settleFailure: (
      appError: AppError,
      handlers: {
        readonly onForbidden: (refreshed: Roadmap | undefined) => void
        readonly onFailed: (error: AppError) => void
      },
    ): Promise<boolean> =>
      settle(null, appError).then(({ letGo }) => {
        if (letGo) return true
        if (appError.kind === "forbidden") {
          handlers.onForbidden(cachedRoadmap())
          return true
        }
        handlers.onFailed(appError)
        return true
      }),
  }
}

interface PublishSnapshotWriteHandlers {
  readonly onPublished: (scope: RoadmapWriteScope) => void
  /** Return `false` to keep the dialog open for in-place conflict review, `true` to close. */
  readonly onChanged: (roadmap: Roadmap, scope: RoadmapWriteScope) => boolean
  readonly onUnreadable: (scope: RoadmapWriteScope) => void
  /** Return `false` to keep the dialog open for `3R3` recheck, `true` to close. */
  readonly onUnauthenticated: () => boolean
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
): Promise<boolean> {
  const { roadmap, input, store, scope, handlers } = options
  if (
    scope.letGo() ||
    result.status === "blocked" ||
    result.status === "let-go"
  ) {
    return Promise.resolve(true)
  }
  // Clear any prior `2C2` post-save notice before settling this standalone publish so
  // it never stacks beside the outcome notice or stays stale under a `WriteHold`.
  store.clearDraftNotice(roadmap.id)

  switch (result.status) {
    case "published":
      settler.patchListed(result.roadmap, { replayed: result.replayed })
      return settler.settleLanded(result, (reconciled) => {
        // `D6`: announce publication only if no newer publication superseded it.
        if (isSnapshotStillPublished(reconciled, input.snapshotId)) {
          handlers.onPublished(scope)
        }
      })
    case "changed":
      settler.patchListed(result.roadmap, { replayed: false })
      return settler
        .settle(result, null)
        .then(({ letGo }) =>
          letGo ? true : handlers.onChanged(result.roadmap, scope),
        )
    case "snapshot-unreadable":
      return settler.settle(result, null).then(({ letGo }) => {
        if (!letGo) handlers.onUnreadable(scope)
        return true
      })
    case "unconfirmed":
      return settler.settleUnconfirmed(result)
    case "roadmap-not-found":
      return settler.settleNotFound(result, () => {
        store.removeRoadmap(roadmap.id)
      })
  }
}

/**
 * Shared `POST …/publish` execution and settlement for `useSnapshotPublicationReview`
 * and `usePublishSnapshot` (`STY-187` D8–D9, `STY-218` D6–D7). Resolves `true` when
 * the caller should close its confirmation dialog and `false` to keep it open.
 */
export function executePublishSnapshotWrite(
  options: ExecutePublishSnapshotWriteOptions,
): Promise<boolean> {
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
      if (scope.letGo()) return true
      if (appError.kind === "unauthenticated") {
        return handlers.onUnauthenticated()
      }
      return settler.settleFailure(appError, {
        onForbidden: (refreshed) => {
          store.clearDraftNotice(roadmap.id)
          handlers.onForbidden(refreshed, scope)
        },
        onFailed: (error) => {
          handlers.onFailed(error.kind, scope)
        },
      })
    },
  )
}
