import { useQueryClient } from "@tanstack/react-query"
import { use, useEffect, useRef, useState } from "react"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import { AuthContext } from "@/features/auth/auth-context"
import { type AppErrorKind, toAppError } from "@/lib/errors"

import type { RefetchRoadmap } from "../hooks/roadmap-queries"
import {
  recheckRoadmapAccess,
  type RoadmapWriteScope,
  useRoadmapWriteScope,
} from "../hooks/use-roadmap-write-scope"
import { RoadmapScopeContext } from "../roadmap-scope"
import { countChanges } from "./pending-changes"
import { usePendingChangesStore } from "./pending-changes-context"
import type { ScratchSyncController } from "./scratch-sync-controller"
import { settleRefreshedRoadmap } from "./use-publication-recheck"

export type SnapshotPrivateEditsStatus =
  | { readonly kind: "none" }
  | { readonly kind: "checking" }
  | { readonly kind: "local-synced"; readonly count: number }
  | { readonly kind: "local-unsynced"; readonly count: number }
  | { readonly kind: "server-present" }
  /** Direct-visit private-edit read failed while access and publication are known (`S8`). */
  | { readonly kind: "check-failed" }

export interface SnapshotPrivateEditsOptions {
  readonly open: boolean
  readonly roadmap: Roadmap
  readonly controller: ScratchSyncController | null
  readonly hasActiveWriteHold: boolean
  readonly refetchRoadmap: RefetchRoadmap
  readonly onExpired: () => void
  readonly onMissing: (roadmapId: string) => void
  readonly onForbidden: (
    fresh: Roadmap | undefined,
    scope: RoadmapWriteScope,
  ) => void
  readonly onFailed: (error: AppErrorKind, scope: RoadmapWriteScope) => void
}

/**
 * Checks local (`PendingChangesStore`) and server (`GET …/scratch`) private edits for
 * `useSnapshotPublicationReview` (`STY-218` S4, S8, D4):
 *
 * - Enters `S8` retryable warning (`check-failed`) only when access and publication status
 *   are known, the session is not expired, and no write hold is active.
 * - On `401` delegates to `3R3` (`onExpired`); on `403` rechecks rights via
 *   `settleRefreshedRoadmap` (`3W3`), keeping `check-failed` if `canEdit` remains held.
 * - Aborts any in-flight check on dialog close or unmount without aborting the check
 *   started when opening (`false -> true`).
 */
export function useSnapshotPrivateEdits({
  open,
  roadmap,
  controller,
  hasActiveWriteHold,
  refetchRoadmap,
  onExpired,
  onMissing,
  onForbidden,
  onFailed,
}: SnapshotPrivateEditsOptions) {
  const queryClient = useQueryClient()
  const tenantSlug = use(RoadmapScopeContext)
  const auth = use(AuthContext)
  const store = usePendingChangesStore()
  const startScope = useRoadmapWriteScope()

  const [privateEdits, setPrivateEdits] = useState<SnapshotPrivateEditsStatus>({
    kind: "none",
  })
  const checkAbortRef = useRef<AbortController | null>(null)

  // Keep close and unmount in separate effects so opening (`false -> true`) never aborts
  // the fresh check started inside `ask()`.
  useEffect(() => {
    if (!open) {
      checkAbortRef.current?.abort()
      checkAbortRef.current = null
    }
  }, [open])
  useEffect(
    () => () => {
      checkAbortRef.current?.abort()
      checkAbortRef.current = null
    },
    [],
  )

  const check = (
    targetRoadmap: Roadmap = roadmap,
    scopeOverride?: RoadmapWriteScope,
  ) => {
    checkAbortRef.current?.abort()
    checkAbortRef.current = null

    const localChanges = store.getSnapshot().changes.get(targetRoadmap.id)
    const localCount = countChanges(localChanges)
    const phase = controller?.getSnapshot().phase ?? null

    if (localCount > 0) {
      setPrivateEdits(
        phase === "sync-failed" || phase === "sync-invalid"
          ? { kind: "local-unsynced", count: localCount }
          : { kind: "local-synced", count: localCount },
      )
      return
    }
    if (phase === "unreadable" || phase === "stale-conflict") {
      setPrivateEdits({ kind: "server-present" })
      return
    }
    if (!targetRoadmap.canEdit || controller === null) {
      setPrivateEdits({ kind: "none" })
      return
    }
    if (hasActiveWriteHold) {
      // Never leave a stuck "checking" state or silently claim no private edits while
      // a write hold blocks server checks; once the hold clears, S8 exposes Retry.
      setPrivateEdits({ kind: "check-failed" })
      return
    }

    const scope = scopeOverride ?? startScope()
    const abort = new AbortController()
    checkAbortRef.current = abort
    setPrivateEdits({ kind: "checking" })

    void controller
      .checkPrivateEdits(targetRoadmap, { signal: abort.signal })
      .then(
        (outcome) => {
          if (abort.signal.aborted || scope.letGo()) return
          switch (outcome.status) {
            case "present":
            case "unreadable":
              setPrivateEdits({ kind: "server-present" })
              return
            case "absent":
              setPrivateEdits({ kind: "none" })
              return
            case "not-found":
              onMissing(targetRoadmap.id)
              return
          }
        },
        (caught: unknown) => {
          if (abort.signal.aborted || scope.letGo()) return
          const appError = toAppError(caught)
          if (appError.kind === "unauthenticated") {
            // `D4`: S8 never bypasses an expired session (401 already reported centrally).
            setPrivateEdits({ kind: "none" })
            onExpired()
            return
          }
          if (appError.kind === "forbidden") {
            // `D4`: S8 never bypasses access checks; recheck rights (`3W3`).
            void Promise.all([
              refetchRoadmap(),
              ...recheckRoadmapAccess(queryClient, auth, tenantSlug),
            ]).then(([refreshedResult]) => {
              if (abort.signal.aborted || scope.letGo()) return
              settleRefreshedRoadmap(refreshedResult, {
                onUnauthenticated: () => {
                  setPrivateEdits({ kind: "none" })
                  onExpired()
                },
                onError: () => {
                  onForbidden(undefined, scope)
                },
                onMissing: () => {
                  onMissing(targetRoadmap.id)
                },
                onForbidden: (refreshed) => {
                  onForbidden(refreshed, scope)
                },
                onFresh: (refreshed) => {
                  // Edit access ended while publish remained: no server private edits can
                  // exist. If edit access still holds, private edits could still exist (`S8`).
                  setPrivateEdits(
                    refreshed.canEdit
                      ? { kind: "check-failed" }
                      : { kind: "none" },
                  )
                },
              })
            })
            return
          }
          // `S8`: only allow publishing with warning when access and publication status
          // are known (`hasActiveWriteHold` was already ruled out before starting, `D4`).
          if (
            targetRoadmap.canPublish &&
            targetRoadmap.draftStatus !== undefined
          ) {
            setPrivateEdits({ kind: "check-failed" })
            return
          }
          onFailed(appError.kind, scope)
        },
      )
      .finally(() => {
        if (checkAbortRef.current === abort) checkAbortRef.current = null
      })
  }

  return { privateEdits, check }
}
