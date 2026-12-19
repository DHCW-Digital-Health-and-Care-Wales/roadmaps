import { type QueryClient, useQueryClient } from "@tanstack/react-query"
import { use, useReducer } from "react"

import type { AuthClient } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { AuthContext } from "@/features/auth/auth-context"
import { toAppError } from "@/lib/errors"

import { cachedRoadmaps, type RefetchRoadmap } from "../hooks/roadmap-queries"
import {
  recheckRoadmapAccess,
  type RoadmapWriteCall,
  type RoadmapWriteScope,
  useRoadmapWriteScope,
  useRoadmapWriteSettlement,
} from "../hooks/use-roadmap-write-scope"
import {
  type SnapshotMetadataLookup,
  useSnapshotMetadataLookup,
} from "../hooks/use-snapshot-metadata-lookup"
import { useHasActiveWriteHold } from "../write-hold/write-hold-context"
import { countChanges } from "./pending-changes"
import {
  usePendingChanges,
  usePendingChangesStore,
} from "./pending-changes-context"
import type { PendingChangesStore } from "./pending-changes-store"
import {
  isSameControllerScope,
  type PublicationControllerScope,
  type PublicationDialogSettlement,
  retainPublicationNotice,
  type ScopedPublicationNotice,
} from "./publication-dialog-scope"
import type { PublishedStateTrigger } from "./published-state-action"
import type { ScratchSyncController } from "./scratch-sync-controller"
import type { UnpublishRoadmapActionOutcome } from "./scratch-sync-policy"
import { createPublicationSettler } from "./settle-publication-write"
import type { UnpublishRoadmapNoticeOutcome } from "./unpublish-roadmap-notice"
import {
  type PublicationRecheckStatus,
  settleRefreshedRoadmap,
  usePublicationRecheck,
} from "./use-publication-recheck"
import {
  useScratchSyncController,
  useScratchSyncSnapshot,
} from "./use-scratch-sync"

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

interface UnpublishState {
  readonly refreshing: boolean
  readonly writing: boolean
  readonly open: boolean
  readonly trigger: HTMLElement | null
  readonly target: Roadmap | null
  readonly confirmed: boolean
  readonly noticeState: ScopedPublicationNotice<UnpublishRoadmapNoticeOutcome> | null
  readonly seenScope: PublicationControllerScope
}

interface UnpublishSyncInput {
  readonly scope: PublicationControllerScope
  readonly noticeLetGo: boolean
  readonly canPublish: boolean
  readonly expired: boolean
}

type UnpublishAction =
  | { readonly type: "sync"; readonly input: UnpublishSyncInput }
  | { readonly type: "start-refresh"; readonly trigger: HTMLElement | null }
  | { readonly type: "finish-refresh" }
  | { readonly type: "open"; readonly target: Roadmap }
  | { readonly type: "update-target"; readonly target: Roadmap }
  | { readonly type: "close" }
  | { readonly type: "start-write" }
  | {
      readonly type: "finish-write"
      readonly outcome: PublicationDialogSettlement
    }
  | {
      readonly type: "set-notice"
      readonly notice: UnpublishRoadmapNoticeOutcome
      readonly scope: RoadmapWriteScope
    }
  | { readonly type: "dismiss-notice" }

const CLOSED_DIALOG = {
  open: false,
  target: null,
  confirmed: false,
} as const

function createInitialUnpublishState(
  scope: PublicationControllerScope,
): UnpublishState {
  return {
    refreshing: false,
    writing: false,
    ...CLOSED_DIALOG,
    trigger: null,
    noticeState: null,
    seenScope: scope,
  }
}

/**
 * Pure, idempotent render-time reconciliation for React's "adjusting state when a prop
 * changes" pattern: returns `state` by reference once converged so render-phase `sync`
 * dispatches settle in one pass without looping.
 */
function reconcileUnpublishState(
  state: UnpublishState,
  input: UnpublishSyncInput,
): UnpublishState {
  let next = state
  if (!isSameControllerScope(next.seenScope, input.scope)) {
    const closing = next.open && !next.confirmed
    next = {
      ...next,
      seenScope: input.scope,
      noticeState: retainPublicationNotice(
        next.noticeState,
        (notice) => notice.kind === "forbidden",
        input.noticeLetGo,
      ),
      ...(closing ? CLOSED_DIALOG : {}),
    }
  }
  // Close an unconfirmed dialog if the member switched or signed out cleanly.
  if (
    next.open &&
    !next.confirmed &&
    !input.expired &&
    (!input.canPublish || input.scope.controller === null)
  ) {
    return { ...next, ...CLOSED_DIALOG }
  }
  return next
}

function unpublishReducer(
  state: UnpublishState,
  action: UnpublishAction,
): UnpublishState {
  switch (action.type) {
    case "sync":
      return reconcileUnpublishState(state, action.input)
    case "start-refresh":
      return {
        ...state,
        trigger: action.trigger,
        noticeState: null,
        refreshing: true,
      }
    case "finish-refresh":
      return { ...state, refreshing: false }
    case "open":
      return { ...state, target: action.target, confirmed: false, open: true }
    case "update-target":
      return { ...state, target: action.target }
    case "close":
      return { ...state, ...CLOSED_DIALOG }
    case "start-write":
      return { ...state, noticeState: null, confirmed: true, writing: true }
    case "finish-write":
      if (action.outcome === "close") {
        return { ...state, writing: false, ...CLOSED_DIALOG }
      }
      if (action.outcome === "expired") {
        return { ...state, writing: false, confirmed: false }
      }
      return { ...state, writing: false }
    case "set-notice":
      return {
        ...state,
        noticeState: { notice: action.notice, scope: action.scope },
      }
    case "dismiss-notice":
      return { ...state, noticeState: null }
  }
}

interface UnpublishWriteDeps {
  readonly roadmapId: string
  readonly queryClient: QueryClient
  readonly store: PendingChangesStore
  readonly scope: RoadmapWriteScope
  readonly recordForbidden: (
    fresh: Roadmap | undefined,
    scope: RoadmapWriteScope,
  ) => void
  readonly setNotice: (
    notice: UnpublishRoadmapNoticeOutcome,
    scope: RoadmapWriteScope,
  ) => void
}

function refreshBeforeUnpublish(
  deps: UnpublishWriteDeps & {
    readonly refetchList: RefetchRoadmap
    readonly auth: AuthClient | null
    readonly onOpen: (fresh: Roadmap) => void
  },
): Promise<void> {
  const {
    roadmapId,
    refetchList,
    queryClient,
    auth,
    store,
    scope,
    recordForbidden,
    setNotice,
    onOpen,
  } = deps
  return refetchList().then((result) => {
    if (scope.letGo()) return undefined
    let waitForAccessRecheck: Promise<void> | undefined
    settleRefreshedRoadmap(result, {
      onUnauthenticated: () => {
        // 401 is reported centrally through QueryCache.onError.
      },
      onError: (appError) => {
        if (appError.kind === "forbidden") {
          waitForAccessRecheck = Promise.all(
            recheckRoadmapAccess(queryClient, auth, scope.tenantSlug),
          ).then(() => {
            if (scope.letGo()) return
            const refreshed = cachedRoadmaps(
              queryClient,
              scope.tenantSlug,
            )?.find((each) => each.id === roadmapId)
            recordForbidden(refreshed, scope)
          })
          return
        }
        setNotice({ kind: "refresh-failed", error: appError.kind }, scope)
      },
      onMissing: () => {
        store.removeRoadmap(roadmapId)
      },
      onForbidden: (fresh) => {
        recordForbidden(fresh, scope)
      },
      onFresh: (fresh) => {
        if (!fresh.published) {
          setNotice({ kind: "already-unpublished" }, scope)
          return
        }
        onOpen(fresh)
      },
    })
    return waitForAccessRecheck
  })
}

function executeUnpublishRoadmapWrite(
  deps: UnpublishWriteDeps & {
    readonly controller: ScratchSyncController
    readonly currentTarget: Roadmap
    readonly settleWrite: (
      result: UnpublishRoadmapActionOutcome | null,
      error: Error | null,
      call: RoadmapWriteCall,
    ) => Promise<void>
    readonly onUnauthenticated: () => void
  },
): Promise<PublicationDialogSettlement> {
  const {
    controller,
    roadmapId,
    currentTarget,
    queryClient,
    store,
    scope,
    settleWrite,
    recordForbidden,
    setNotice,
    onUnauthenticated,
  } = deps
  const basePublication = currentTarget.draftStatus?.publication ?? null
  const settler = createPublicationSettler<UnpublishRoadmapActionOutcome>({
    queryClient,
    roadmapId,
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
        return "close"
      }
      store.clearDraftNotice(roadmapId)
      switch (result.status) {
        case "unpublished":
          settler.patchListed(result.roadmap, {
            replayed: result.replayed,
            expectedPublishedAt: basePublication?.publishedAt,
            expectedPublishedSnapshotId: basePublication?.snapshotId ?? null,
          })
          return settler
            .settleLanded(result, (reconciled) => {
              // `D6`: announce unpublication only if no newer co-lead publication superseded it.
              if (!reconciled?.published) {
                setNotice({ kind: "unpublished" }, scope)
              }
            })
            .then(() => "close")
        case "unconfirmed":
          return settler.settleUnconfirmed(result).then(() => "close")
        case "roadmap-not-found":
          return settler
            .settleNotFound(result, () => {
              store.removeRoadmap(roadmapId)
            })
            .then(() => "close")
      }
    },
    (caught: unknown) => {
      const appError = toAppError(caught)
      if (scope.letGo()) return "close"
      if (appError.kind === "unauthenticated") {
        // `3R3`: keep the dialog open so the member can sign in again in a new tab
        // and recheck before reconfirming — 401 was already reported centrally.
        onUnauthenticated()
        return "expired"
      }
      return settler
        .settleFailure(appError, {
          onForbidden: (refreshed) => {
            store.clearDraftNotice(roadmapId)
            recordForbidden(refreshed, scope)
          },
          onFailed: (error) => {
            setNotice({ kind: "failed", error: error.kind }, scope)
          },
        })
        .then(() => "close")
    },
  )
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
  const auth = use(AuthContext)
  const startScope = useRoadmapWriteScope()
  const settleWrite = useRoadmapWriteSettlement(roadmap.id)
  const hasActiveWriteHold = useHasActiveWriteHold()
  const snapshot = usePendingChanges()
  const controller = useScratchSyncController(roadmap.id)
  const scratchSnapshot = useScratchSyncSnapshot(controller)

  const generation = scratchSnapshot?.generation ?? 0
  const currentScope: PublicationControllerScope = { controller, generation }
  const [state, dispatch] = useReducer(
    unpublishReducer,
    currentScope,
    createInitialUnpublishState,
  )

  const setNotice = (
    notice: UnpublishRoadmapNoticeOutcome,
    scope: RoadmapWriteScope,
  ) => {
    dispatch({ type: "set-notice", notice, scope })
  }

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
      setNotice({ kind: "forbidden", editLost }, scope)
    }
  }

  const recheckHandle = usePublicationRecheck({
    open: state.open,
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
        setNotice({ kind: "already-unpublished" }, scope)
        return
      }
      dispatch({ type: "update-target", target: fresh })
    },
  })

  const closeConfirmation = () => {
    dispatch({ type: "close" })
    recheckHandle.reset()
  }

  // React's "adjusting state when a prop changes" pattern: `reconcileUnpublishState` is
  // idempotent and returns `state` unchanged once settled, so this converges in one pass.
  const syncInput: UnpublishSyncInput = {
    scope: currentScope,
    noticeLetGo: state.noticeState?.scope.letGo() ?? false,
    canPublish: roadmap.canPublish,
    expired: recheckHandle.expired,
  }
  const synced = reconcileUnpublishState(state, syncInput)
  if (synced !== state) {
    dispatch({ type: "sync", input: syncInput })
    if (state.open && !synced.open) {
      recheckHandle.reset()
    }
  }

  const dismissNotice = () => {
    dispatch({ type: "dismiss-notice" })
  }

  const activeTarget = state.target ?? roadmap
  const publishedSnapshotId =
    activeTarget.draftStatus?.publication?.snapshotId ?? null
  const publishedSnapshot = useSnapshotMetadataLookup(
    state.open ? activeTarget : null,
    publishedSnapshotId,
    state.open && !recheckHandle.expired && publishedSnapshotId !== null,
  )

  const pending =
    state.writing ||
    scratchSnapshot?.phase === "saving" ||
    snapshot.publishing.has(roadmap.id)
  const privateEditCount = countChanges(snapshot.changes.get(roadmap.id))
  const hasServerPrivateEdits = activeTarget.hasScratch

  const canConfirm =
    state.open &&
    !pending &&
    !recheckHandle.expired &&
    recheckHandle.recheck !== "rechecking" &&
    recheckHandle.recheck !== "failed" &&
    !hasActiveWriteHold &&
    roadmap.canPublish &&
    controller !== null

  const available =
    !pending &&
    !state.refreshing &&
    !hasActiveWriteHold &&
    roadmap.published &&
    roadmap.canPublish &&
    controller !== null

  const ask = (from?: HTMLElement | null) => {
    if (!available) return
    const scope = startScope()
    dispatch({ type: "start-refresh", trigger: from ?? null })
    void refreshBeforeUnpublish({
      roadmapId: roadmap.id,
      refetchList,
      queryClient,
      auth,
      store,
      scope,
      recordForbidden,
      setNotice,
      onOpen: (fresh) => {
        recheckHandle.reset()
        dispatch({ type: "open", target: fresh })
      },
    }).finally(() => {
      dispatch({ type: "finish-refresh" })
    })
  }

  const cancel = () => {
    if (pending) return
    closeConfirmation()
  }

  const confirm = () => {
    if (!canConfirm) return
    const currentTarget = state.target ?? roadmap
    const scope = startScope()
    dispatch({ type: "start-write" })
    let outcome: PublicationDialogSettlement = "keep-open"
    void executeUnpublishRoadmapWrite({
      controller,
      roadmapId: roadmap.id,
      currentTarget,
      queryClient,
      store,
      scope,
      settleWrite,
      recordForbidden,
      setNotice,
      onUnauthenticated: () => {
        recheckHandle.markExpired()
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
    headerTrigger: {
      publishing: false,
      available,
      pending: state.refreshing || pending,
      ask,
    },
    open: state.open,
    pending,
    canConfirm,
    trigger: state.trigger,
    target: state.target,
    publishedSnapshot,
    privateEditCount,
    hasServerPrivateEdits,
    expired: recheckHandle.expired,
    recheck: recheckHandle.recheck,
    retryRecheck: recheckHandle.retryRecheck,
    cancel,
    confirm,
    notice: state.noticeState?.notice ?? null,
    dismissNotice,
  }
}
