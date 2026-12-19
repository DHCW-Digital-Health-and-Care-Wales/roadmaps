import type { QueryClient } from "@tanstack/react-query"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  applyPublicationUpdate,
  type PublicationUpdateOptions,
} from "@/domain/roadmap/roadmap-snapshot"
import type { AppError } from "@/lib/errors"

import { cachedRoadmaps } from "../hooks/roadmap-queries"
import { patchQueryData } from "../hooks/use-publish-roadmap-changes"
import type {
  RoadmapWriteCall,
  RoadmapWriteScope,
} from "../hooks/use-roadmap-write-scope"
import { holdAfterWrite } from "../write-hold/hold-after-write"
import { roadmapPageReads } from "../write-hold/read-back"

type PublicationWriteKind = "published" | "unpublished"

export interface SettledPublicationWrite {
  readonly readBack: boolean
  readonly letGo: boolean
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
    ): Promise<void> =>
      settle(result, null).then(({ readBack, letGo }) => {
        if (letGo) return
        const holding = hold("landed", readBack)
        if (!holding) {
          onLanded(cachedRoadmap())
          return
        }
        void holding.then(() => {
          if (scope.letGo()) return
          onLanded(cachedRoadmap())
        })
      }),
    settleUnconfirmed: (result: TOutcome): Promise<void> =>
      settle(result, null).then(({ readBack, letGo }) => {
        if (letGo) return
        void hold("lost", readBack)
      }),
    settleNotFound: (result: TOutcome, onRemoved: () => void): Promise<void> =>
      settle(result, null).then(({ letGo }) => {
        if (letGo) return
        onRemoved()
      }),
    settleFailure: (
      appError: AppError,
      handlers: {
        readonly onForbidden: (refreshed: Roadmap | undefined) => void
        readonly onFailed: (error: AppError) => void
      },
    ): Promise<void> =>
      settle(null, appError).then(({ letGo }) => {
        if (letGo) return
        if (appError.kind === "forbidden") {
          handlers.onForbidden(cachedRoadmap())
          return
        }
        handlers.onFailed(appError)
      }),
  }
}
