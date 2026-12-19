import { useQueryClient } from "@tanstack/react-query"
import { use, useState } from "react"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  applyPublicationUpdate,
  publicSnapshotItemCount,
  type EffectiveSnapshotStatus,
  type RoadmapSnapshotDetail,
  type RoadmapSnapshotMetadata,
} from "@/domain/roadmap/roadmap-snapshot"
import { useAuth } from "@/features/auth/use-auth"
import { type AppErrorKind, toAppError } from "@/lib/errors"

import type { RefetchRoadmap } from "../hooks/roadmap-queries"
import {
  cachedSnapshotMetadata,
  snapshotKeysFor,
} from "../hooks/snapshot-queries"
import { patchQueryData } from "../hooks/use-publish-roadmap-changes"
import {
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
import type { PublishSnapshotActionOutcome } from "./scratch-sync-policy"
import { createPublicationSettler } from "./settle-publication-write"
import {
  type PublicationRecheckStatus,
  usePublicationRecheck,
} from "./use-publication-recheck"
import {
  useScratchSyncController,
  useScratchSyncSnapshot,
} from "./use-scratch-sync"
import {
  type SnapshotPrivateEditsStatus,
  useSnapshotPrivateEdits,
} from "./use-snapshot-private-edits"

type SnapshotPublishConflict =
  | {
      readonly kind: "replaced"
      readonly publishedSnapshotId: string
      readonly publishedAt: string
    }
  | { readonly kind: "unpublished" }
  | { readonly kind: "already-published" }

export type SnapshotPublishNoticeOutcome =
  | { readonly kind: "published" }
  | { readonly kind: "snapshot-unreadable" }
  | {
      readonly kind: "forbidden"
      readonly editLost: boolean
      readonly hasLocalEdits: boolean
    }
  | { readonly kind: "failed"; readonly error: AppErrorKind }

export interface SnapshotPublicationReviewState {
  readonly open: boolean
  readonly pending: boolean
  readonly canOpen: boolean
  /** Single source of truth for enabling and executing Confirm (`STY-218` D3–D7). */
  readonly canConfirm: boolean
  readonly publicItemCount: number
  readonly expectedPublishedSnapshotId: string | null
  readonly expectedPublishedAt: string | undefined
  readonly effectiveIsLatestDraft: boolean
  /** `true` when a newer shared draft was saved after this dialog opened (`D6`). */
  readonly staleLatestWording: boolean
  readonly replacedSnapshot: SnapshotMetadataLookup
  readonly latestDraftMetadata: RoadmapSnapshotMetadata | undefined
  readonly privateEdits: SnapshotPrivateEditsStatus
  readonly conflict: SnapshotPublishConflict | null
  readonly expired: boolean
  readonly recheck: PublicationRecheckStatus
  readonly hasActiveWriteHold: boolean
  readonly trigger: HTMLElement | null
  readonly ask: (from?: HTMLElement | null) => void
  readonly retryPrivateEditsCheck: () => void
  readonly retryRecheck: () => void
  readonly cancel: () => void
  readonly confirm: () => void
  readonly notice: SnapshotPublishNoticeOutcome | null
  readonly dismissNotice: () => void
}

/**
 * Exact-version publication confirmation and Pass 2 recovery on a saved snapshot page
 * (`STY-218` S3, S4, S7, S8, D3–D7):
 *
 * - Resolves replaced-version metadata from cache or by ID (`D3`) without blocking on a
 *   non-`401` lookup failure.
 * - Delegates local + server private-edit checks (including `S8` retryable warning) to
 *   `useSnapshotPrivateEdits` (`S4`, `S8`, `D4`).
 * - Sends `POST …/publish` with `{ snapshotId, expectedPublishedSnapshotId }` (explicit
 *   `null` on first publish) through `ScratchSyncController.publishSnapshot` under
 *   single-replay idempotency (`D6`, `D7`), reconciling completion notices against the
 *   latest cached publication so a stale/replayed answer never contradicts a newer one.
 * - Handles `409 roadmap.publication_conflict` (`3W1`/`3W4`/already-published) in-place,
 *   `409 roadmap.snapshot_unreadable` (`3R2`, dropping `canOpen` until refreshed), `401`
 *   expired session (`3R3`, via `usePublicationRecheck`, never auto-submitting), `403`
 *   access loss (`3W3`), and `3W2` lost-answer write holds.
 */
export function useSnapshotPublicationReview({
  roadmap,
  snapshot,
  refreshCount = 0,
  status,
  refetchRoadmap,
}: {
  readonly roadmap: Roadmap
  readonly snapshot: RoadmapSnapshotDetail
  readonly refreshCount?: number | undefined
  readonly status: EffectiveSnapshotStatus
  readonly refetchRoadmap: RefetchRoadmap
}): SnapshotPublicationReviewState {
  const queryClient = useQueryClient()
  const tenantSlug = use(RoadmapScopeContext)
  const { state: authState } = useAuth()
  const personId = heldApiSessionOf(authState)?.personId ?? null
  const keys = snapshotKeysFor(personId, tenantSlug)
  const store = usePendingChangesStore()
  const pendingSnapshot = usePendingChanges()
  const controller = useScratchSyncController(roadmap.id)
  const scratchSnapshot = useScratchSyncSnapshot(controller)
  const startScope = useRoadmapWriteScope()
  const settleWrite = useRoadmapWriteSettlement(roadmap.id)
  const hasActiveWriteHold = useHasActiveWriteHold()

  const [open, setOpen] = useState(false)
  const [writing, setWriting] = useState(false)
  const [trigger, setTrigger] = useState<HTMLElement | null>(null)
  const [expectedPublishedId, setExpectedPublishedId] = useState<string | null>(
    null,
  )
  const [expectedPublishedAt, setExpectedPublishedAt] = useState<
    string | undefined
  >(undefined)
  const [openedAsLatestDraft, setOpenedAsLatestDraft] = useState(false)
  const [discoveredLatestId, setDiscoveredLatestId] = useState<
    string | undefined
  >(undefined)
  const [unreadable, setUnreadable] = useState(false)
  const [conflict, setConflict] = useState<SnapshotPublishConflict | null>(null)
  const [noticeState, setNoticeState] = useState<{
    readonly notice: SnapshotPublishNoticeOutcome
    readonly scope: RoadmapWriteScope
  } | null>(null)

  const generation = scratchSnapshot?.generation ?? 0
  const [seenScope, setSeenScope] = useState({ controller, generation })
  const [seenLatestId, setSeenLatestId] = useState(
    roadmap.draftStatus?.latestSnapshotId,
  )
  const [seenSnapshotStamp, setSeenSnapshotStamp] = useState({
    id: snapshot.id,
    refreshCount,
  })

  if (seenLatestId !== roadmap.draftStatus?.latestSnapshotId) {
    setSeenLatestId(roadmap.draftStatus?.latestSnapshotId)
    setDiscoveredLatestId(undefined)
  }

  if (
    seenSnapshotStamp.id !== snapshot.id ||
    seenSnapshotStamp.refreshCount !== refreshCount
  ) {
    setSeenSnapshotStamp({ id: snapshot.id, refreshCount })
    setUnreadable(false)
  }

  const recordForbidden = (
    fresh: Roadmap | undefined,
    scope: RoadmapWriteScope,
  ) => {
    const targetId = fresh?.id ?? roadmap.id
    const hasLocal = countChanges(store.getSnapshot().changes.get(targetId)) > 0
    if (fresh !== undefined && !fresh.canEdit) {
      void controller?.syncAccess(fresh, [])
    }
    setNoticeState({
      notice: {
        kind: "forbidden",
        editLost: fresh ? !fresh.canEdit : false,
        hasLocalEdits: hasLocal,
      },
      scope,
    })
  }

  const recheckHandle = usePublicationRecheck({
    open,
    refetchRoadmap,
    onMissing: () => {
      closeConfirmation()
      store.removeRoadmap(roadmap.id)
    },
    onForbidden: (fresh, scope) => {
      closeConfirmation()
      recordForbidden(fresh, scope)
    },
    onFresh: (fresh, scope) => {
      const freshPublication = fresh.draftStatus?.publication ?? null
      setDiscoveredLatestId(fresh.draftStatus?.latestSnapshotId)
      setExpectedPublishedId(freshPublication?.snapshotId ?? null)
      setExpectedPublishedAt(freshPublication?.publishedAt)
      if (freshPublication?.snapshotId === snapshot.id) {
        setConflict({ kind: "already-published" })
      } else {
        setConflict(null)
      }
      privateEditsState.check(fresh, scope)
    },
  })

  const closeConfirmation = () => {
    setOpen(false)
    setConflict(null)
    recheckHandle.reset()
  }

  const privateEditsState = useSnapshotPrivateEdits({
    open,
    roadmap,
    controller,
    hasActiveWriteHold,
    refetchRoadmap,
    onExpired: () => {
      recheckHandle.markExpired()
    },
    onMissing: (roadmapId) => {
      closeConfirmation()
      store.removeRoadmap(roadmapId)
    },
    onForbidden: (fresh, scope) => {
      closeConfirmation()
      recordForbidden(fresh, scope)
    },
    onFailed: (error, scope) => {
      closeConfirmation()
      setNoticeState({ notice: { kind: "failed", error }, scope })
    },
  })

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
    if (open && !writing) {
      closeConfirmation()
    }
  }

  if (
    open &&
    !writing &&
    !recheckHandle.expired &&
    (!roadmap.canPublish || controller === null)
  ) {
    closeConfirmation()
  }

  const liveLatestId =
    discoveredLatestId ?? roadmap.draftStatus?.latestSnapshotId
  const effectiveIsLatestDraft =
    liveLatestId !== undefined
      ? liveLatestId === snapshot.id
      : status.isLatestDraft
  const staleLatestWording = openedAsLatestDraft && !effectiveIsLatestDraft

  // If a background read confirms this snapshot is already published while the dialog is open,
  // switch calmly to the already-published conflict state without claiming a new publication.
  const livePublication = roadmap.draftStatus?.publication ?? null
  if (
    open &&
    !writing &&
    livePublication?.snapshotId === snapshot.id &&
    conflict?.kind !== "already-published"
  ) {
    setConflict({ kind: "already-published" })
    setExpectedPublishedId(livePublication.snapshotId)
    setExpectedPublishedAt(livePublication.publishedAt)
  }

  const replacedSnapshot = useSnapshotMetadataLookup(
    open ? roadmap : null,
    expectedPublishedId,
    open &&
      !recheckHandle.expired &&
      expectedPublishedId !== null &&
      expectedPublishedId !== snapshot.id,
  )

  const latestDraftMetadata =
    open && !effectiveIsLatestDraft && liveLatestId !== undefined
      ? cachedSnapshotMetadata(queryClient, keys, roadmap.id, liveLatestId)
      : undefined

  const dismissNotice = () => {
    setNoticeState(null)
  }

  const pending =
    writing ||
    scratchSnapshot?.phase === "saving" ||
    pendingSnapshot.publishing.has(roadmap.id)

  const canOpen =
    roadmap.canPublish &&
    !status.isPublished &&
    !unreadable &&
    controller !== null &&
    !hasActiveWriteHold

  const canConfirm =
    open &&
    !pending &&
    !recheckHandle.expired &&
    recheckHandle.recheck !== "rechecking" &&
    recheckHandle.recheck !== "failed" &&
    !hasActiveWriteHold &&
    roadmap.canPublish &&
    controller !== null &&
    conflict?.kind !== "already-published" &&
    privateEditsState.privateEdits.kind !== "checking" &&
    replacedSnapshot.status !== "loading"

  const ask = (from?: HTMLElement | null) => {
    if (pending || !canOpen) return
    const publication = roadmap.draftStatus?.publication ?? null
    setTrigger(from ?? null)
    setNoticeState(null)
    setConflict(null)
    recheckHandle.reset()
    setExpectedPublishedId(publication?.snapshotId ?? null)
    setExpectedPublishedAt(publication?.publishedAt)
    setOpenedAsLatestDraft(status.isLatestDraft)
    setDiscoveredLatestId(undefined)
    setOpen(true)
    privateEditsState.check(roadmap)
  }

  const retryPrivateEditsCheck = () => {
    if (!open || pending || recheckHandle.expired || hasActiveWriteHold) return
    privateEditsState.check(roadmap)
  }

  const write = (expectedId: string | null): Promise<boolean> => {
    if (controller === null) return Promise.resolve(true)
    const scope = startScope()
    const settler = createPublicationSettler<PublishSnapshotActionOutcome>({
      queryClient,
      roadmapId: roadmap.id,
      writeKind: "published",
      scope,
      settleWrite,
    })

    return controller
      .publishSnapshot(roadmap, {
        snapshotId: snapshot.id,
        expectedPublishedSnapshotId: expectedId,
      })
      .then(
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
            case "published":
              patchQueryData<readonly Roadmap[]>(
                queryClient,
                scope.keys.list(),
                (roadmaps) =>
                  applyPublicationUpdate(roadmaps, result.roadmap, {
                    replayed: result.replayed,
                  }),
              )
              return settler.settleLanded(result, (reconciled) => {
                // `D6`: announce publication only if no newer publication superseded it.
                if (
                  reconciled === undefined ||
                  reconciled.draftStatus?.publication?.snapshotId ===
                    snapshot.id
                ) {
                  setNoticeState({ notice: { kind: "published" }, scope })
                }
              })
            case "changed": {
              // `S7` (`3W1`/`3W4`, `D6`): refresh current status, keep this snapshot
              // selected in the dialog and require fresh confirmation (or show
              // already-published calmly without claiming a new publication).
              patchQueryData<readonly Roadmap[]>(
                queryClient,
                scope.keys.list(),
                (roadmaps) =>
                  applyPublicationUpdate(roadmaps, result.roadmap, {
                    replayed: false,
                  }),
              )
              return settler.settle(result, null).then(({ letGo }) => {
                if (letGo) return true
                const freshPublication =
                  result.roadmap.draftStatus?.publication ?? null
                setDiscoveredLatestId(
                  result.roadmap.draftStatus?.latestSnapshotId,
                )
                setExpectedPublishedId(freshPublication?.snapshotId ?? null)
                setExpectedPublishedAt(freshPublication?.publishedAt)
                if (freshPublication === null) {
                  setConflict({ kind: "unpublished" })
                } else if (freshPublication.snapshotId === snapshot.id) {
                  setConflict({ kind: "already-published" })
                } else {
                  setConflict({
                    kind: "replaced",
                    publishedSnapshotId: freshPublication.snapshotId,
                    publishedAt: freshPublication.publishedAt,
                  })
                }
                return false
              })
            }
            case "snapshot-unreadable":
              // `3R2` (`D7`): disable repeated submission for this unreadable snapshot until refresh.
              return settler.settle(result, null).then(({ letGo }) => {
                if (letGo) return true
                setUnreadable(true)
                setNoticeState({
                  notice: { kind: "snapshot-unreadable" },
                  scope,
                })
                return true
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
            // `3R3`: keep the selected version and confirmation on screen while the member
            // signs in again in a new tab; 401 was already reported centrally by the controller.
            recheckHandle.markExpired()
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
    setNoticeState(null)
    setWriting(true)
    void write(expectedPublishedId)
      .then((shouldClose) => {
        if (shouldClose) {
          closeConfirmation()
        }
      })
      .finally(() => {
        setWriting(false)
      })
  }

  return {
    open,
    pending,
    canOpen,
    canConfirm,
    publicItemCount: publicSnapshotItemCount(snapshot.items),
    expectedPublishedSnapshotId: expectedPublishedId,
    expectedPublishedAt,
    effectiveIsLatestDraft,
    staleLatestWording,
    replacedSnapshot,
    latestDraftMetadata,
    privateEdits: privateEditsState.privateEdits,
    conflict,
    expired: recheckHandle.expired,
    recheck: recheckHandle.recheck,
    hasActiveWriteHold,
    trigger,
    ask,
    retryPrivateEditsCheck,
    retryRecheck: recheckHandle.retryRecheck,
    cancel,
    confirm,
    notice: noticeState?.notice ?? null,
    dismissNotice,
  }
}
