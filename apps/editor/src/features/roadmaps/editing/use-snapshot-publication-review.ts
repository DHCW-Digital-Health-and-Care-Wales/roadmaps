import { useQueryClient } from "@tanstack/react-query"
import { use, useLayoutEffect, useRef, useState } from "react"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap, RoadmapDraftStatus } from "@/domain/roadmap/roadmap"
import {
  publicSnapshotItemCount,
  type EffectiveSnapshotStatus,
  type RoadmapSnapshotDetail,
  type RoadmapSnapshotMetadata,
} from "@/domain/roadmap/roadmap-snapshot"
import { useAuth } from "@/features/auth/use-auth"
import type { AppErrorKind } from "@/lib/errors"

import type { RefetchRoadmap } from "../hooks/roadmap-queries"
import {
  cachedSnapshotMetadata,
  snapshotKeysFor,
} from "../hooks/snapshot-queries"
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
import { usePublicationNotice } from "./use-publication-notice"
import { executePublishSnapshotWrite } from "./publish-snapshot-write"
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

type ActivePublication = RoadmapDraftStatus["publication"]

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
  readonly unreadable: boolean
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

function classifyPublishConflict(
  publication: ActivePublication,
  snapshotId: string,
): SnapshotPublishConflict {
  if (publication === null) return { kind: "unpublished" }
  if (publication.snapshotId === snapshotId) {
    return { kind: "already-published" }
  }
  return {
    kind: "replaced",
    publishedSnapshotId: publication.snapshotId,
    publishedAt: publication.publishedAt,
  }
}

/**
 * A conflict or reconnect can reveal a newer draft before the roadmap query catches up.
 * Once the list changes again, its latest version takes precedence.
 */
function useLatestDraft(
  roadmap: Roadmap,
  snapshotId: string,
  isLatestDraft: boolean,
  open: boolean,
) {
  const queryClient = useQueryClient()
  const tenantSlug = use(RoadmapScopeContext)
  const { state: authState } = useAuth()
  const personId = heldApiSessionOf(authState)?.personId ?? null
  const keys = snapshotKeysFor(personId, tenantSlug)
  const [discoveredLatestId, setDiscoveredLatestId] = useState<
    string | undefined
  >(undefined)
  const latestId = roadmap.draftStatus?.latestSnapshotId
  const [seenLatestId, setSeenLatestId] = useState(latestId)
  if (seenLatestId !== latestId) {
    setSeenLatestId(latestId)
    setDiscoveredLatestId(undefined)
  }

  const liveLatestId = discoveredLatestId ?? latestId
  const effectiveIsLatestDraft =
    liveLatestId !== undefined ? liveLatestId === snapshotId : isLatestDraft
  const latestDraftMetadata =
    open && !effectiveIsLatestDraft && liveLatestId !== undefined
      ? cachedSnapshotMetadata(queryClient, keys, roadmap.id, liveLatestId)
      : undefined

  return { effectiveIsLatestDraft, latestDraftMetadata, setDiscoveredLatestId }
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
 * - Handles publication conflicts in place for individual saves. A comparison instead
 *   closes confirmation so the original pair stays fixed. Other outcomes include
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
  review,
}: {
  readonly roadmap: Roadmap
  readonly snapshot: RoadmapSnapshotDetail
  /** Comparison only. Neither end of this pair may be replaced by a fresh read. */
  readonly review?: {
    readonly baselineId: string
    readonly verified: boolean
    readonly check: RefetchRoadmap
  }
  readonly refreshCount?: number | undefined
  readonly status: EffectiveSnapshotStatus
  readonly refetchRoadmap: RefetchRoadmap
}): SnapshotPublicationReviewState {
  const queryClient = useQueryClient()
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
  const [expectedPublication, setExpectedPublication] =
    useState<ActivePublication>(null)
  const expectedPublishedId = expectedPublication?.snapshotId ?? null
  const [openedAsLatestDraft, setOpenedAsLatestDraft] = useState(false)
  const { effectiveIsLatestDraft, latestDraftMetadata, setDiscoveredLatestId } =
    useLatestDraft(roadmap, snapshot.id, status.isLatestDraft, open)
  const [unreadable, setUnreadable] = useState(false)
  const [conflict, setConflict] = useState<SnapshotPublishConflict | null>(null)
  const { scopeChanged, notice, setNotice, dismissNotice } =
    usePublicationNotice<SnapshotPublishNoticeOutcome>(
      controller,
      scratchSnapshot?.generation ?? 0,
      (item) => item.kind === "forbidden",
    )
  const [seenSnapshotStamp, setSeenSnapshotStamp] = useState({
    id: snapshot.id,
    refreshCount,
  })

  if (
    seenSnapshotStamp.id !== snapshot.id ||
    seenSnapshotStamp.refreshCount !== refreshCount
  ) {
    setSeenSnapshotStamp({ id: snapshot.id, refreshCount })
    setUnreadable(false)
  }

  const matchesReview = (current: Roadmap) =>
    !review ||
    (current.published &&
      current.draftStatus?.publication?.snapshotId === review.baselineId &&
      current.draftStatus.latestSnapshotId === snapshot.id)

  const recordForbidden = (
    fresh: Roadmap | undefined,
    scope: RoadmapWriteScope,
  ) => {
    const targetId = fresh?.id ?? roadmap.id
    const hasLocalEdits =
      countChanges(store.getSnapshot().changes.get(targetId)) > 0
    if (fresh !== undefined && !fresh.canEdit) {
      void controller?.syncAccess(fresh, [])
    }
    setNotice(
      {
        kind: "forbidden",
        editLost: fresh ? !fresh.canEdit : false,
        hasLocalEdits,
      },
      scope,
    )
  }

  const recheckHandle = usePublicationRecheck({
    open,
    refetchRoadmap: review?.check ?? refetchRoadmap,
    onMissing: () => {
      closeConfirmation()
      store.removeRoadmap(roadmap.id)
    },
    onForbidden: (fresh, scope) => {
      closeConfirmation()
      recordForbidden(fresh, scope)
    },
    onFresh: (fresh, scope) => {
      if (!matchesReview(fresh)) {
        closeConfirmation()
        return
      }
      const freshPublication = fresh.draftStatus?.publication ?? null
      setDiscoveredLatestId(fresh.draftStatus?.latestSnapshotId)
      setExpectedPublication(freshPublication)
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
      setNotice({ kind: "failed", error }, scope)
    },
  })

  const canPublish = roadmap.canPublish && controller !== null
  const livePublication = roadmap.draftStatus?.publication ?? null
  const reviewing = open && !writing
  const lostAccess = !recheckHandle.expired && !canPublish
  if (reviewing && (scopeChanged || lostAccess || !matchesReview(roadmap))) {
    closeConfirmation()
  } else if (
    reviewing &&
    livePublication?.snapshotId === snapshot.id &&
    conflict?.kind !== "already-published"
  ) {
    setConflict({ kind: "already-published" })
    setExpectedPublication(livePublication)
  }

  const staleLatestWording = openedAsLatestDraft && !effectiveIsLatestDraft

  const replacedSnapshot = useSnapshotMetadataLookup(
    open ? roadmap : null,
    expectedPublishedId,
    open &&
      !recheckHandle.expired &&
      expectedPublishedId !== null &&
      expectedPublishedId !== snapshot.id,
  )

  const pending =
    writing ||
    scratchSnapshot?.phase === "saving" ||
    pendingSnapshot.publishing.has(roadmap.id)

  const canOpen =
    (!review || (review.verified && matchesReview(roadmap))) &&
    canPublish &&
    !status.isPublished &&
    !unreadable &&
    !hasActiveWriteHold

  const canConfirm =
    open &&
    (!review ||
      (canOpen &&
        expectedPublishedId === review.baselineId &&
        recheckHandle.recheck === "rechecked")) &&
    !pending &&
    !recheckHandle.expired &&
    recheckHandle.recheck !== "rechecking" &&
    recheckHandle.recheck !== "failed" &&
    !hasActiveWriteHold &&
    canPublish &&
    conflict?.kind !== "already-published" &&
    privateEditsState.privateEdits.kind !== "checking" &&
    replacedSnapshot.status !== "loading"

  const ask = (from?: HTMLElement | null) => {
    if (pending || !canOpen) return
    const publication = roadmap.draftStatus?.publication ?? null
    setTrigger(from ?? null)
    dismissNotice()
    setConflict(null)
    recheckHandle.reset()
    setExpectedPublication(publication)
    setOpenedAsLatestDraft(status.isLatestDraft)
    setDiscoveredLatestId(undefined)
    setOpen(true)
    if (review) recheckHandle.check()
    else privateEditsState.check(roadmap)
  }

  const retryPrivateEditsCheck = () => {
    if (
      !open ||
      pending ||
      recheckHandle.expired ||
      hasActiveWriteHold ||
      recheckHandle.recheck === "rechecking"
    )
      return
    privateEditsState.check(roadmap)
  }

  const cancel = () => {
    if (pending) return
    closeConfirmation()
  }

  const submit = () => {
    if (controller === null) return
    dismissNotice()
    setWriting(true)
    const scope = startScope()
    void executePublishSnapshotWrite({
      controller,
      roadmap,
      input: {
        snapshotId: snapshot.id,
        expectedPublishedSnapshotId: expectedPublishedId,
      },
      queryClient,
      store,
      scope,
      settleWrite,
      handlers: {
        onPublished: (writeScope) => {
          setNotice({ kind: "published" }, writeScope)
        },
        onChanged: (freshRoadmap) => {
          // The comparison still shows the original baseline. Leave confirmation
          // and offer the reconciled pair on the page instead of accepting a new guard.
          if (review) return "close"
          // `S7` (`3W1`/`3W4`, `D6`): keep this snapshot selected in the dialog and
          // require fresh confirmation (or show already-published calmly).
          const publication = freshRoadmap.draftStatus?.publication ?? null
          setDiscoveredLatestId(freshRoadmap.draftStatus?.latestSnapshotId)
          setExpectedPublication(publication)
          setConflict(classifyPublishConflict(publication, snapshot.id))
          return "keep-open"
        },
        onUnreadable: (writeScope) => {
          // `3R2` (`D7`): disable repeated submission for this unreadable snapshot until refresh.
          setUnreadable(true)
          setNotice({ kind: "snapshot-unreadable" }, writeScope)
        },
        onUnauthenticated: () => {
          // `3R3`: keep the selected version and confirmation on screen while the member
          // signs in again in a new tab; 401 was already reported centrally by the controller.
          recheckHandle.markExpired()
          return "keep-open"
        },
        onForbidden: recordForbidden,
        onFailed: (error, writeScope) => {
          setNotice({ kind: "failed", error }, writeScope)
        },
      },
    })
      .then((outcome) => {
        if (outcome === "close") closeConfirmation()
      })
      .finally(() => {
        setWriting(false)
      })
  }

  // A second list read on explicit submit catches saves made while the dialog
  // was open. Never carry submission into a retry, reconnect or another page.
  const maySubmitRef = useRef(false)
  useLayoutEffect(() => {
    maySubmitRef.current = open && canOpen && !pending && !recheckHandle.expired
    return () => {
      maySubmitRef.current = false
    }
  })
  const confirm = () => {
    if (!canConfirm) return
    if (!review) {
      submit()
      return
    }
    recheckHandle.check((fresh) => {
      if (maySubmitRef.current && matchesReview(fresh)) submit()
      else closeConfirmation()
    })
  }

  return {
    open,
    pending,
    canOpen,
    unreadable,
    canConfirm,
    publicItemCount: publicSnapshotItemCount(snapshot.items),
    expectedPublishedSnapshotId: expectedPublishedId,
    expectedPublishedAt: expectedPublication?.publishedAt,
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
    notice,
    dismissNotice,
  }
}
