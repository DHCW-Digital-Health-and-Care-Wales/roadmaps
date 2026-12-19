import { useQueryClient } from "@tanstack/react-query"
import { use, useState } from "react"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import { applyPublicationUpdate } from "@/domain/roadmap/roadmap-snapshot"
import { AuthContext } from "@/features/auth/auth-context"
import { type AppErrorKind, toAppError } from "@/lib/errors"

import { cachedRoadmaps, type RefetchRoadmap } from "../hooks/roadmap-queries"
import { patchQueryData } from "../hooks/use-publish-roadmap-changes"
import {
  recheckRoadmapAccess,
  type RoadmapWriteScope,
  useRoadmapWriteScope,
  useRoadmapWriteSettlement,
} from "../hooks/use-roadmap-write-scope"
import {
  type SnapshotMetadataLookup,
  useSnapshotMetadataLookup,
} from "../hooks/use-snapshot-metadata-lookup"
import { RoadmapScopeContext } from "../roadmap-scope"
import { useHasActiveWriteHold } from "../write-hold/write-hold-context"
import { countChanges } from "./pending-changes"
import {
  usePendingChanges,
  usePendingChangesStore,
} from "./pending-changes-context"
import type { PublishedStateTrigger } from "./published-state-action"
import type { UnpublishRoadmapActionOutcome } from "./scratch-sync-policy"
import { createPublicationSettler } from "./settle-publication-write"
import {
  type PublicationRecheckStatus,
  settleRefreshedRoadmap,
  usePublicationRecheck,
} from "./use-publication-recheck"
import {
  useScratchSyncController,
  useScratchSyncSnapshot,
} from "./use-scratch-sync"

export type UnpublishRoadmapNoticeOutcome =
  | { readonly kind: "unpublished" }
  | { readonly kind: "already-unpublished" }
  | { readonly kind: "refresh-failed"; readonly error: AppErrorKind }
  | { readonly kind: "forbidden"; readonly editLost: boolean }
  | { readonly kind: "failed"; readonly error: AppErrorKind }

export interface UnpublishRoadmapState {
  /** Header trigger wired into `More -> Unpublish roadmap` (`STY-218` D5). */
  readonly headerTrigger: PublishedStateTrigger
  readonly open: boolean
  readonly pending: boolean
  /** Single source of truth for enabling and executing Confirm (`STY-218` D5, D7). */
  readonly canConfirm: boolean
  /** Trigger element that opened the confirmation (e.g. `More`), where Cancel returns focus. */
  readonly trigger: HTMLElement | null
  /** Roadmap snapshot refreshed right before opening confirmation. */
  readonly target: Roadmap | null
  /** Metadata of the currently published snapshot (`2B5` summary), fetched by ID if off-page. */
  readonly publishedSnapshot: SnapshotMetadataLookup
  /** Number of local private edits in this tab (plus whether server holds private edits). */
  readonly privateEditCount: number
  readonly hasServerPrivateEdits: boolean
  /** Whether the session expired while the dialog is open (`3R3`, never auto-submitting). */
  readonly expired: boolean
  readonly recheck: PublicationRecheckStatus
  readonly retryRecheck: () => void
  readonly cancel: () => void
  readonly confirm: () => void
  readonly notice: UnpublishRoadmapNoticeOutcome | null
  readonly dismissNotice: () => void
}

/**
 * API-mode `More -> Unpublish roadmap` flow (`STY-218` S3, S7, D5–D7):
 *
 * 1. Refreshes the roadmap's current publication status before opening confirmation,
 *    handling already-unpublished or lost access cleanly without opening the dialog.
 * 2. Resolves currently published snapshot metadata (from cache or by ID) for `2B5`.
 * 3. Sends `POST …/unpublish` (`{}`) through `ScratchSyncController.unpublishRoadmap`
 *    under single-replay idempotency and start-bound tenant/person scope, never writing
 *    private scratch or touching the Google Sheets toggle.
 * 4. Reconciles cached roadmap status (respecting server-timestamp publication
 *    precedence), announces unpublication only if no newer publication superseded it
 *    (`D6`), reconciles both snapshot history filters (`all` and `published`), and
 *    applies Pass 2 recovery (`3W2`, `3W3`, `3R3`).
 */
export function useUnpublishRoadmap(
  roadmap: Roadmap,
  refetchList: RefetchRoadmap,
): UnpublishRoadmapState {
  const store = usePendingChangesStore()
  const queryClient = useQueryClient()
  const tenantSlug = use(RoadmapScopeContext)
  const auth = use(AuthContext)
  const startScope = useRoadmapWriteScope()
  const settleWrite = useRoadmapWriteSettlement(roadmap.id)
  const hasActiveWriteHold = useHasActiveWriteHold()
  const snapshot = usePendingChanges()
  const controller = useScratchSyncController(roadmap.id)
  const scratchSnapshot = useScratchSyncSnapshot(controller)

  const [refreshing, setRefreshing] = useState(false)
  const [writing, setWriting] = useState(false)
  const [open, setOpen] = useState(false)
  const [trigger, setTrigger] = useState<HTMLElement | null>(null)
  const [target, setTarget] = useState<Roadmap | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [noticeState, setNoticeState] = useState<{
    readonly notice: UnpublishRoadmapNoticeOutcome
    readonly scope: RoadmapWriteScope
  } | null>(null)

  const recordForbidden = (
    fresh: Roadmap | undefined,
    scope: RoadmapWriteScope,
  ) => {
    const editLost = fresh ? !fresh.canEdit : false
    if (fresh !== undefined && !fresh.canEdit) {
      void controller?.syncAccess(fresh, [])
    }
    // When edit access was lost while local edits remain on the draft page, `1A4`
    // ScratchSyncNotice carries STY-181's private-copy removal notice; when only
    // `canPublish` ended (or no local edits exist), show our targeted notice.
    if (!(
      editLost && countChanges(store.getSnapshot().changes.get(roadmap.id)) > 0
    )) {
      setNoticeState({
        notice: { kind: "forbidden", editLost },
        scope,
      })
    }
  }

  const recheckHandle = usePublicationRecheck({
    open,
    refetchRoadmap: refetchList,
    onMissing: () => {
      closeConfirmation()
      store.removeRoadmap(roadmap.id)
    },
    onForbidden: (fresh, scope) => {
      closeConfirmation()
      recordForbidden(fresh, scope)
    },
    onFresh: (fresh, scope) => {
      if (!fresh.published) {
        closeConfirmation()
        setNoticeState({
          notice: { kind: "already-unpublished" },
          scope,
        })
        return
      }
      setTarget(fresh)
    },
  })

  const closeConfirmation = () => {
    setOpen(false)
    setTarget(null)
    setConfirmed(false)
    recheckHandle.reset()
  }

  const generation = scratchSnapshot?.generation ?? 0
  const [seenScope, setSeenScope] = useState({ controller, generation })
  if (
    seenScope.controller !== controller ||
    seenScope.generation !== generation
  ) {
    setSeenScope({ controller, generation })
    if (
      noticeState !== null &&
      (noticeState.notice.kind !== "forbidden" || noticeState.scope.letGo())
    ) {
      setNoticeState(null)
    }
    if (open && !confirmed) {
      closeConfirmation()
    }
  }

  // Close an unconfirmed dialog if the member switched or signed out cleanly.
  if (
    open &&
    !confirmed &&
    !recheckHandle.expired &&
    (!roadmap.canPublish || controller === null)
  ) {
    closeConfirmation()
  }

  const dismissNotice = () => {
    setNoticeState(null)
  }

  const activeTarget = target ?? roadmap
  const publishedSnapshotId =
    activeTarget.draftStatus?.publication?.snapshotId ?? null
  const publishedSnapshot = useSnapshotMetadataLookup(
    open ? activeTarget : null,
    publishedSnapshotId,
    open && !recheckHandle.expired && publishedSnapshotId !== null,
  )

  const pending =
    writing ||
    scratchSnapshot?.phase === "saving" ||
    snapshot.publishing.has(roadmap.id)
  const privateEditCount = countChanges(snapshot.changes.get(roadmap.id))
  const hasServerPrivateEdits = activeTarget.hasScratch

  const canConfirm =
    open &&
    !pending &&
    !recheckHandle.expired &&
    recheckHandle.recheck !== "rechecking" &&
    recheckHandle.recheck !== "failed" &&
    !hasActiveWriteHold &&
    roadmap.canPublish &&
    controller !== null

  const ask = (from?: HTMLElement | null) => {
    if (
      pending ||
      refreshing ||
      hasActiveWriteHold ||
      !roadmap.published ||
      !roadmap.canPublish ||
      controller === null
    ) {
      return
    }
    const scope = startScope()
    setTrigger(from ?? null)
    setNoticeState(null)
    setRefreshing(true)
    void refetchList()
      .then((result) => {
        if (scope.letGo()) return undefined
        let waitForAccessRecheck: Promise<void> | undefined
        settleRefreshedRoadmap(result, {
          onUnauthenticated: () => {
            // 401 is reported centrally through QueryCache.onError.
          },
          onError: (appError) => {
            if (appError.kind === "forbidden") {
              waitForAccessRecheck = Promise.all(
                recheckRoadmapAccess(queryClient, auth, tenantSlug),
              ).then(() => {
                if (scope.letGo()) return
                const refreshed = cachedRoadmaps(
                  queryClient,
                  scope.tenantSlug,
                )?.find((each) => each.id === roadmap.id)
                recordForbidden(refreshed, scope)
              })
              return
            }
            setNoticeState({
              notice: { kind: "refresh-failed", error: appError.kind },
              scope,
            })
          },
          onMissing: () => {
            store.removeRoadmap(roadmap.id)
          },
          onForbidden: (fresh) => {
            recordForbidden(fresh, scope)
          },
          onFresh: (fresh) => {
            if (!fresh.published) {
              setNoticeState({
                notice: { kind: "already-unpublished" },
                scope,
              })
              return
            }
            setTarget(fresh)
            setConfirmed(false)
            recheckHandle.reset()
            setOpen(true)
          },
        })
        return waitForAccessRecheck
      })
      .finally(() => {
        setRefreshing(false)
      })
  }

  const write = (currentTarget: Roadmap): Promise<boolean> => {
    if (controller === null) return Promise.resolve(true)
    const scope = startScope()
    const basePublication = currentTarget.draftStatus?.publication ?? null
    const settler = createPublicationSettler<UnpublishRoadmapActionOutcome>({
      queryClient,
      roadmapId: roadmap.id,
      writeKind: "unpublished",
      scope,
      settleWrite,
    })

    return controller.unpublishRoadmap(currentTarget).then(
      (result) => {
        if (
          scope.letGo() ||
          result.status === "blocked" ||
          result.status === "let-go"
        ) {
          return true
        }
        store.clearDraftNotice(roadmap.id)
        switch (result.status) {
          case "unpublished":
            patchQueryData<readonly Roadmap[]>(
              queryClient,
              scope.keys.list(),
              (roadmaps) =>
                applyPublicationUpdate(roadmaps, result.roadmap, {
                  replayed: result.replayed,
                  expectedPublishedAt: basePublication?.publishedAt,
                  expectedPublishedSnapshotId:
                    basePublication?.snapshotId ?? null,
                }),
            )
            return settler.settleLanded(result, (reconciled) => {
              // `D6`: announce unpublication only if no newer co-lead publication superseded it.
              if (!reconciled?.published) {
                setNoticeState({ notice: { kind: "unpublished" }, scope })
              }
            })
          case "unconfirmed":
            return settler.settleUnconfirmed(result)
          case "roadmap-not-found":
            return settler.settleNotFound(result, () => {
              store.removeRoadmap(roadmap.id)
            })
        }
      },
      (caught: unknown) => {
        const appError = toAppError(caught)
        if (scope.letGo()) return true
        if (appError.kind === "unauthenticated") {
          // `3R3`: keep the dialog open so the member can sign in again in a new tab
          // and recheck before reconfirming — 401 was already reported centrally.
          recheckHandle.markExpired()
          setConfirmed(false)
          return false
        }
        return settler.settleFailure(appError, {
          onForbidden: (refreshed) => {
            store.clearDraftNotice(roadmap.id)
            recordForbidden(refreshed, scope)
          },
          onFailed: (error) => {
            setNoticeState({
              notice: { kind: "failed", error: error.kind },
              scope,
            })
          },
        })
      },
    )
  }

  const cancel = () => {
    if (pending) return
    closeConfirmation()
  }

  const confirm = () => {
    if (!canConfirm) return
    const currentTarget = target ?? roadmap
    setNoticeState(null)
    setConfirmed(true)
    setWriting(true)
    void write(currentTarget)
      .then((shouldClose) => {
        if (shouldClose) {
          closeConfirmation()
        }
      })
      .finally(() => {
        setWriting(false)
      })
  }

  const available =
    !pending &&
    !refreshing &&
    !hasActiveWriteHold &&
    roadmap.published &&
    roadmap.canPublish &&
    controller !== null

  return {
    headerTrigger: {
      publishing: false,
      available,
      pending: refreshing || pending,
      ask,
    },
    open,
    pending,
    canConfirm,
    trigger,
    target,
    publishedSnapshot,
    privateEditCount,
    hasServerPrivateEdits,
    expired: recheckHandle.expired,
    recheck: recheckHandle.recheck,
    retryRecheck: recheckHandle.retryRecheck,
    cancel,
    confirm,
    notice: noticeState?.notice ?? null,
    dismissNotice,
  }
}
