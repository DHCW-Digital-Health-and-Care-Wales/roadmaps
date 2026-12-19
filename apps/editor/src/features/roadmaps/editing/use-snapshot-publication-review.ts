import { useQueryClient } from "@tanstack/react-query"
import { use, useReducer } from "react"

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
import {
  isSameControllerScope,
  type PublicationControllerScope,
  type PublicationDialogSettlement,
  retainPublicationNotice,
  type ScopedPublicationNotice,
} from "./publication-dialog-scope"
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

interface ReviewState {
  readonly open: boolean
  readonly writing: boolean
  readonly trigger: HTMLElement | null
  readonly expectedPublishedId: string | null
  readonly expectedPublishedAt: string | undefined
  readonly openedAsLatestDraft: boolean
  readonly discoveredLatestId: string | undefined
  readonly unreadable: boolean
  readonly conflict: SnapshotPublishConflict | null
  readonly noticeState: ScopedPublicationNotice<SnapshotPublishNoticeOutcome> | null
  readonly seenScope: PublicationControllerScope
  readonly seenLatestId: string | undefined
  readonly seenSnapshotStamp: {
    readonly id: string
    readonly refreshCount: number
  }
}

interface ReviewSyncInput {
  readonly scope: PublicationControllerScope
  readonly noticeLetGo: boolean
  readonly latestSnapshotId: string | undefined
  readonly snapshotId: string
  readonly refreshCount: number
  readonly canPublish: boolean
  readonly expired: boolean
  readonly livePublication: ActivePublication
}

type ReviewAction =
  | { readonly type: "sync"; readonly input: ReviewSyncInput }
  | {
      readonly type: "open"
      readonly trigger: HTMLElement | null
      readonly publication: ActivePublication
      readonly openedAsLatestDraft: boolean
    }
  | { readonly type: "close" }
  | { readonly type: "start-write" }
  | {
      readonly type: "finish-write"
      readonly outcome: PublicationDialogSettlement
    }
  | {
      readonly type: "apply-rechecked"
      readonly roadmap: Roadmap
      readonly snapshotId: string
    }
  | {
      readonly type: "apply-conflict"
      readonly roadmap: Roadmap
      readonly snapshotId: string
    }
  | { readonly type: "mark-unreadable"; readonly scope: RoadmapWriteScope }
  | {
      readonly type: "set-notice"
      readonly notice: SnapshotPublishNoticeOutcome
      readonly scope: RoadmapWriteScope
    }
  | { readonly type: "dismiss-notice" }

function createInitialReviewState(initial: {
  readonly scope: PublicationControllerScope
  readonly latestSnapshotId: string | undefined
  readonly snapshotId: string
  readonly refreshCount: number
}): ReviewState {
  return {
    open: false,
    writing: false,
    trigger: null,
    expectedPublishedId: null,
    expectedPublishedAt: undefined,
    openedAsLatestDraft: false,
    discoveredLatestId: undefined,
    unreadable: false,
    conflict: null,
    noticeState: null,
    seenScope: initial.scope,
    seenLatestId: initial.latestSnapshotId,
    seenSnapshotStamp: {
      id: initial.snapshotId,
      refreshCount: initial.refreshCount,
    },
  }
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

function syncTrackedInputs(
  state: ReviewState,
  input: ReviewSyncInput,
): ReviewState {
  let next = state
  if (next.seenLatestId !== input.latestSnapshotId) {
    next = {
      ...next,
      seenLatestId: input.latestSnapshotId,
      discoveredLatestId: undefined,
    }
  }
  if (
    next.seenSnapshotStamp.id !== input.snapshotId ||
    next.seenSnapshotStamp.refreshCount !== input.refreshCount
  ) {
    next = {
      ...next,
      seenSnapshotStamp: {
        id: input.snapshotId,
        refreshCount: input.refreshCount,
      },
      unreadable: false,
    }
  }
  if (!isSameControllerScope(next.seenScope, input.scope)) {
    const closing = next.open && !next.writing
    next = {
      ...next,
      seenScope: input.scope,
      noticeState: retainPublicationNotice(
        next.noticeState,
        (notice) => notice.kind === "forbidden",
        input.noticeLetGo,
      ),
      open: closing ? false : next.open,
      conflict: closing ? null : next.conflict,
    }
  }
  return next
}

/**
 * Pure, idempotent render-time reconciliation for React's "adjusting state when a prop
 * changes" pattern: returns `state` by reference once converged so render-phase `sync`
 * dispatches settle in one pass without looping.
 */
function reconcileReviewState(
  state: ReviewState,
  input: ReviewSyncInput,
): ReviewState {
  const next = syncTrackedInputs(state, input)
  if (!next.open || next.writing) return next
  if (
    !input.expired &&
    (!input.canPublish || input.scope.controller === null)
  ) {
    return { ...next, open: false, conflict: null }
  }
  // If a background read confirms this snapshot is already published while the dialog is
  // open, switch calmly to the already-published conflict state without claiming a new
  // publication.
  if (
    input.livePublication?.snapshotId === input.snapshotId &&
    next.conflict?.kind !== "already-published"
  ) {
    return {
      ...next,
      conflict: { kind: "already-published" },
      expectedPublishedId: input.livePublication.snapshotId,
      expectedPublishedAt: input.livePublication.publishedAt,
    }
  }
  return next
}

function applyRefreshedPublication(
  state: ReviewState,
  roadmap: Roadmap,
  conflict: SnapshotPublishConflict | null,
): ReviewState {
  const publication = roadmap.draftStatus?.publication ?? null
  return {
    ...state,
    discoveredLatestId: roadmap.draftStatus?.latestSnapshotId,
    expectedPublishedId: publication?.snapshotId ?? null,
    expectedPublishedAt: publication?.publishedAt,
    conflict,
  }
}

function reviewReducer(state: ReviewState, action: ReviewAction): ReviewState {
  switch (action.type) {
    case "sync":
      return reconcileReviewState(state, action.input)
    case "open":
      return {
        ...state,
        open: true,
        trigger: action.trigger,
        noticeState: null,
        conflict: null,
        expectedPublishedId: action.publication?.snapshotId ?? null,
        expectedPublishedAt: action.publication?.publishedAt,
        openedAsLatestDraft: action.openedAsLatestDraft,
        discoveredLatestId: undefined,
      }
    case "close":
      return { ...state, open: false, conflict: null }
    case "start-write":
      return { ...state, noticeState: null, writing: true }
    case "finish-write":
      return action.outcome === "close"
        ? { ...state, writing: false, open: false, conflict: null }
        : { ...state, writing: false }
    case "apply-rechecked": {
      const publication = action.roadmap.draftStatus?.publication ?? null
      return applyRefreshedPublication(
        state,
        action.roadmap,
        publication?.snapshotId === action.snapshotId
          ? { kind: "already-published" }
          : null,
      )
    }
    case "apply-conflict":
      return applyRefreshedPublication(
        state,
        action.roadmap,
        classifyPublishConflict(
          action.roadmap.draftStatus?.publication ?? null,
          action.snapshotId,
        ),
      )
    case "mark-unreadable":
      return {
        ...state,
        unreadable: true,
        noticeState: {
          notice: { kind: "snapshot-unreadable" },
          scope: action.scope,
        },
      }
    case "set-notice":
      return {
        ...state,
        noticeState: { notice: action.notice, scope: action.scope },
      }
    case "dismiss-notice":
      return { ...state, noticeState: null }
  }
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

  const generation = scratchSnapshot?.generation ?? 0
  const currentScope: PublicationControllerScope = { controller, generation }
  const [state, dispatch] = useReducer(
    reviewReducer,
    {
      scope: currentScope,
      latestSnapshotId: roadmap.draftStatus?.latestSnapshotId,
      snapshotId: snapshot.id,
      refreshCount,
    },
    createInitialReviewState,
  )

  const setNotice = (
    notice: SnapshotPublishNoticeOutcome,
    scope: RoadmapWriteScope,
  ) => {
    dispatch({ type: "set-notice", notice, scope })
  }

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
    open: state.open,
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
      dispatch({
        type: "apply-rechecked",
        roadmap: fresh,
        snapshotId: snapshot.id,
      })
      privateEditsState.check(fresh, scope)
    },
  })

  const closeConfirmation = () => {
    dispatch({ type: "close" })
    recheckHandle.reset()
  }

  const privateEditsState = useSnapshotPrivateEdits({
    open: state.open,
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

  // React's "adjusting state when a prop changes" pattern: `reconcileReviewState` is
  // idempotent and returns `state` unchanged once settled, so this converges in one pass.
  const syncInput: ReviewSyncInput = {
    scope: currentScope,
    noticeLetGo: state.noticeState?.scope.letGo() ?? false,
    latestSnapshotId: roadmap.draftStatus?.latestSnapshotId,
    snapshotId: snapshot.id,
    refreshCount,
    canPublish: roadmap.canPublish,
    expired: recheckHandle.expired,
    livePublication: roadmap.draftStatus?.publication ?? null,
  }
  const synced = reconcileReviewState(state, syncInput)
  if (synced !== state) {
    dispatch({ type: "sync", input: syncInput })
    if (state.open && !synced.open) {
      recheckHandle.reset()
    }
  }

  const liveLatestId =
    state.discoveredLatestId ?? roadmap.draftStatus?.latestSnapshotId
  const effectiveIsLatestDraft =
    liveLatestId !== undefined
      ? liveLatestId === snapshot.id
      : status.isLatestDraft
  const staleLatestWording =
    state.openedAsLatestDraft && !effectiveIsLatestDraft

  const replacedSnapshot = useSnapshotMetadataLookup(
    state.open ? roadmap : null,
    state.expectedPublishedId,
    state.open &&
      !recheckHandle.expired &&
      state.expectedPublishedId !== null &&
      state.expectedPublishedId !== snapshot.id,
  )

  const latestDraftMetadata =
    state.open && !effectiveIsLatestDraft && liveLatestId !== undefined
      ? cachedSnapshotMetadata(queryClient, keys, roadmap.id, liveLatestId)
      : undefined

  const dismissNotice = () => {
    dispatch({ type: "dismiss-notice" })
  }

  const pending =
    state.writing ||
    scratchSnapshot?.phase === "saving" ||
    pendingSnapshot.publishing.has(roadmap.id)

  const canOpen =
    roadmap.canPublish &&
    !status.isPublished &&
    !state.unreadable &&
    controller !== null &&
    !hasActiveWriteHold

  const canConfirm =
    state.open &&
    !pending &&
    !recheckHandle.expired &&
    recheckHandle.recheck !== "rechecking" &&
    recheckHandle.recheck !== "failed" &&
    !hasActiveWriteHold &&
    roadmap.canPublish &&
    controller !== null &&
    state.conflict?.kind !== "already-published" &&
    privateEditsState.privateEdits.kind !== "checking" &&
    replacedSnapshot.status !== "loading"

  const ask = (from?: HTMLElement | null) => {
    if (pending || !canOpen) return
    recheckHandle.reset()
    dispatch({
      type: "open",
      trigger: from ?? null,
      publication: roadmap.draftStatus?.publication ?? null,
      openedAsLatestDraft: status.isLatestDraft,
    })
    privateEditsState.check(roadmap)
  }

  const retryPrivateEditsCheck = () => {
    if (!state.open || pending || recheckHandle.expired || hasActiveWriteHold) {
      return
    }
    privateEditsState.check(roadmap)
  }

  const cancel = () => {
    if (pending) return
    closeConfirmation()
  }

  const confirm = () => {
    if (!canConfirm) return
    dispatch({ type: "start-write" })
    const scope = startScope()
    let outcome: PublicationDialogSettlement = "keep-open"
    void executePublishSnapshotWrite({
      controller,
      roadmap,
      input: {
        snapshotId: snapshot.id,
        expectedPublishedSnapshotId: state.expectedPublishedId,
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
          // `S7` (`3W1`/`3W4`, `D6`): keep this snapshot selected in the dialog and
          // require fresh confirmation (or show already-published calmly).
          dispatch({
            type: "apply-conflict",
            roadmap: freshRoadmap,
            snapshotId: snapshot.id,
          })
          return "keep-open"
        },
        onUnreadable: (writeScope) => {
          // `3R2` (`D7`): disable repeated submission for this unreadable snapshot until refresh.
          dispatch({ type: "mark-unreadable", scope: writeScope })
        },
        onUnauthenticated: () => {
          // `3R3`: keep the selected version and confirmation on screen while the member
          // signs in again in a new tab; 401 was already reported centrally by the controller.
          recheckHandle.markExpired()
          return "expired"
        },
        onForbidden: recordForbidden,
        onFailed: (error, writeScope) => {
          setNotice({ kind: "failed", error }, writeScope)
        },
      },
    })
      .then((settled) => {
        outcome = settled
      })
      .finally(() => {
        dispatch({ type: "finish-write", outcome })
        if (outcome === "close") recheckHandle.reset()
      })
  }

  return {
    open: state.open,
    pending,
    canOpen,
    canConfirm,
    publicItemCount: publicSnapshotItemCount(snapshot.items),
    expectedPublishedSnapshotId: state.expectedPublishedId,
    expectedPublishedAt: state.expectedPublishedAt,
    effectiveIsLatestDraft,
    staleLatestWording,
    replacedSnapshot,
    latestDraftMetadata,
    privateEdits: privateEditsState.privateEdits,
    conflict: state.conflict,
    expired: recheckHandle.expired,
    recheck: recheckHandle.recheck,
    hasActiveWriteHold,
    trigger: state.trigger,
    ask,
    retryPrivateEditsCheck,
    retryRecheck: recheckHandle.retryRecheck,
    cancel,
    confirm,
    notice: state.noticeState?.notice ?? null,
    dismissNotice,
  }
}
