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
 * and roadmap unpublish writes (`STY-218` D6, D7): settles query cache and both snapshot
 * history filters, opens a `WriteHold` when read-back lags or a response is lost (`3W2`),
 * and invokes `onLanded` only once the hold releases (or immediately if no hold opened).
 */
export function createPublicationSettler<TOutcome>({
  roadmapId,
  writeKind,
  scope,
  settleWrite,
}: {
  readonly roadmapId: string
  readonly writeKind: PublicationWriteKind
  readonly scope: RoadmapWriteScope
  readonly settleWrite: (
    result: TOutcome | null,
    error: Error | null,
    call: RoadmapWriteCall,
  ) => Promise<void>
}) {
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
    settle,
    settleLanded: (result: TOutcome, onLanded: () => void): Promise<boolean> =>
      settle(result, null).then(({ readBack, letGo }) => {
        if (letGo) return true
        const holding = hold("landed", readBack)
        if (!holding) {
          onLanded()
          return true
        }
        void holding.then(() => {
          if (scope.letGo()) return
          onLanded()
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
  }
}
