import { useQueryClient } from "@tanstack/react-query"
import { useReducer } from "react"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import {
  type RoadmapWriteScope,
  useRoadmapWriteScope,
  useRoadmapWriteSettlement,
} from "../hooks/use-roadmap-write-scope"
import { countChanges, publishesNoItems } from "./pending-changes"
import {
  usePendingChanges,
  usePendingChangesStore,
} from "./pending-changes-context"
import { type PinnedDraftPublish } from "./pending-changes-store"
import {
  isSameControllerScope,
  type PublicationControllerScope,
  retainPublicationNotice,
  type ScopedPublicationNotice,
} from "./publication-dialog-scope"
import type { PublishSnapshotOutcome } from "./publish-snapshot-notice"
import { executePublishSnapshotWrite } from "./publish-snapshot-write"
import {
  useScratchSyncController,
  useScratchSyncSnapshot,
} from "./use-scratch-sync"

interface PinnedTarget {
  readonly snapshotId: string
  readonly expectedPublishedSnapshotId: string | null
}

/** What the post-save `Publish now…` confirmation dialog asks, frozen once confirmed. */
interface PublishSnapshotQuestion extends PinnedTarget {
  /** Whether cached `latestSnapshotId` moved ahead of `snapshotId` since it was pinned. */
  readonly draftMovedAhead: boolean
  /**
   * Whether the saved shared draft has zero public items (never counting private edits),
   * only when cached `items` correspond to `snapshotId` (`!draftMovedAhead`).
   */
  readonly noItems: boolean
  /** Number of private edits held in this tab that stay private and are not published. */
  readonly privateEditCount: number
}

export interface PublishSnapshotState {
  /** Whether a snapshot publish (or competing Save) is under way. */
  readonly pending: boolean
  /** Whether the confirmation dialog is open. */
  readonly open: boolean
  /** What the dialog asks, fixed while the write runs and the dialog closes. */
  readonly asked: PublishSnapshotQuestion | null
  /** Opens confirmation for a `POST …/save`-pinned snapshot (`2C2` `Publish now…`). */
  readonly askPinned: (pinned: PinnedDraftPublish) => void
  readonly cancel: () => void
  readonly confirm: () => void
  readonly notice: PublishSnapshotOutcome | null
  readonly dismissNotice: () => void
}

interface PublishSnapshotReducerState {
  readonly open: boolean
  readonly writing: boolean
  readonly target: PinnedTarget | null
  readonly confirmed: PublishSnapshotQuestion | null
  readonly noticeState: ScopedPublicationNotice<PublishSnapshotOutcome> | null
  readonly seenScope: PublicationControllerScope
}

interface PublishSnapshotSyncInput {
  readonly scope: PublicationControllerScope
  readonly noticeLetGo: boolean
  readonly canPublish: boolean
}

type PublishSnapshotAction =
  | { readonly type: "sync"; readonly input: PublishSnapshotSyncInput }
  | { readonly type: "open"; readonly target: PinnedTarget }
  | { readonly type: "cancel" }
  | {
      readonly type: "start-write"
      readonly confirmed: PublishSnapshotQuestion
    }
  | { readonly type: "finish-write" }
  | {
      readonly type: "set-notice"
      readonly notice: PublishSnapshotOutcome
      readonly scope: RoadmapWriteScope
    }
  | { readonly type: "dismiss-notice" }

function createInitialPublishSnapshotState(
  scope: PublicationControllerScope,
): PublishSnapshotReducerState {
  return {
    open: false,
    writing: false,
    target: null,
    confirmed: null,
    noticeState: null,
    seenScope: scope,
  }
}

function buildPublishSnapshotQuestion(
  pinned: PinnedTarget,
  latestSnapshotId: string | undefined,
  items: readonly RoadmapItem[] | undefined,
  privateEditCount: number,
): PublishSnapshotQuestion {
  const draftMovedAhead =
    latestSnapshotId !== undefined && latestSnapshotId !== pinned.snapshotId
  const noItems =
    !draftMovedAhead &&
    items !== undefined &&
    publishesNoItems(items, undefined)
  return {
    ...pinned,
    draftMovedAhead,
    noItems,
    privateEditCount,
  }
}

/**
 * Pure, idempotent render-time reconciliation for React's "adjusting state when a prop
 * changes" pattern: returns `state` by reference once converged so render-phase `sync`
 * dispatches settle in one pass without looping.
 */
function reconcilePublishSnapshotState(
  state: PublishSnapshotReducerState,
  input: PublishSnapshotSyncInput,
): PublishSnapshotReducerState {
  let next = state
  if (!isSameControllerScope(next.seenScope, input.scope)) {
    next = {
      ...next,
      seenScope: input.scope,
      noticeState: retainPublicationNotice(
        next.noticeState,
        (notice) => notice.kind === "failed" && notice.error === "forbidden",
        input.noticeLetGo,
      ),
      open: next.open && next.confirmed === null ? false : next.open,
    }
  }
  // Keep a confirmed dialog mounted until its outcome can take focus.
  if (
    next.open &&
    next.confirmed === null &&
    (!input.canPublish || input.scope.controller === null)
  ) {
    return { ...next, open: false }
  }
  return next
}

function publishSnapshotReducer(
  state: PublishSnapshotReducerState,
  action: PublishSnapshotAction,
): PublishSnapshotReducerState {
  switch (action.type) {
    case "sync":
      return reconcilePublishSnapshotState(state, action.input)
    case "open":
      return { ...state, target: action.target, confirmed: null, open: true }
    case "cancel":
      return { ...state, open: false }
    case "start-write":
      return {
        ...state,
        noticeState: null,
        confirmed: action.confirmed,
        writing: true,
      }
    case "finish-write":
      return { ...state, writing: false, open: false }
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
 * Post-save `2C2` `Publish now…` shortcut (`POST …/publish`, STY-187 S6, D4, D8–D9;
 * STY-218 D2, D8): publishes the just-saved shared-draft snapshot through
 * `ScratchSyncController.publishSnapshot` without writing private scratch, calling
 * `POST /tags`, modifying `last_updated`, or touching Google Sheets' `usePublishedState`.
 * Freezes `expectedPublishedSnapshotId` from the save so a co-lead publish in the
 * meantime still trips `409`. Header `"Publish roadmap"` and `"Publish latest"` open
 * the saved snapshot page directly (`STY-218` D2) rather than this shortcut dialog.
 */
export function usePublishSnapshot(
  roadmap: Roadmap,
  items: readonly RoadmapItem[] | undefined,
): PublishSnapshotState {
  const store = usePendingChangesStore()
  const queryClient = useQueryClient()
  const startScope = useRoadmapWriteScope()
  const settleWrite = useRoadmapWriteSettlement(roadmap.id)
  const snapshot = usePendingChanges()
  const controller = useScratchSyncController(roadmap.id)
  const scratchSnapshot = useScratchSyncSnapshot(controller)

  const generation = scratchSnapshot?.generation ?? 0
  const currentScope: PublicationControllerScope = { controller, generation }
  const [state, dispatch] = useReducer(
    publishSnapshotReducer,
    currentScope,
    createInitialPublishSnapshotState,
  )

  // React's "adjusting state when a prop changes" pattern: `reconcilePublishSnapshotState`
  // is idempotent and returns `state` unchanged once settled, converging in one pass.
  const syncInput: PublishSnapshotSyncInput = {
    scope: currentScope,
    noticeLetGo: state.noticeState?.scope.letGo() ?? false,
    canPublish: roadmap.canPublish,
  }
  const synced = reconcilePublishSnapshotState(state, syncInput)
  if (synced !== state) {
    dispatch({ type: "sync", input: syncInput })
  }

  const setNotice = (
    notice: PublishSnapshotOutcome,
    scope: RoadmapWriteScope,
  ) => {
    dispatch({ type: "set-notice", notice, scope })
  }

  // React Compiler keeps this stable so a confirmation's dwell does not restart.
  const dismissNotice = () => {
    dispatch({ type: "dismiss-notice" })
  }

  const privateEditCount = countChanges(snapshot.changes.get(roadmap.id))
  const pending =
    state.writing ||
    scratchSnapshot?.phase === "saving" ||
    snapshot.publishing.has(roadmap.id)

  const asked: PublishSnapshotQuestion | null =
    state.confirmed ??
    (state.target !== null
      ? buildPublishSnapshotQuestion(
          state.target,
          roadmap.draftStatus?.latestSnapshotId,
          items,
          privateEditCount,
        )
      : null)

  const askPinned = (pinned: PinnedDraftPublish) => {
    if (pending || !roadmap.canPublish || controller === null) return
    dispatch({
      type: "open",
      target: {
        snapshotId: pinned.snapshotId,
        expectedPublishedSnapshotId: pinned.expectedPublishedSnapshotId,
      },
    })
  }

  const cancel = () => {
    if (!pending) dispatch({ type: "cancel" })
  }

  const confirm = () => {
    if (
      !state.open ||
      pending ||
      !asked ||
      !roadmap.canPublish ||
      controller === null
    ) {
      return
    }
    const scope = startScope()
    dispatch({ type: "start-write", confirmed: asked })
    void executePublishSnapshotWrite({
      controller,
      roadmap,
      input: {
        snapshotId: asked.snapshotId,
        expectedPublishedSnapshotId: asked.expectedPublishedSnapshotId,
      },
      queryClient,
      store,
      scope,
      settleWrite,
      handlers: {
        onPublished: (writeScope) => {
          setNotice({ kind: "published" }, writeScope)
        },
        onChanged: (_freshRoadmap, writeScope) => {
          setNotice({ kind: "changed" }, writeScope)
          return "close"
        },
        onUnreadable: (writeScope) => {
          setNotice({ kind: "snapshot-unreadable" }, writeScope)
        },
        onUnauthenticated: () => "close",
        onForbidden: (_refreshed, writeScope) => {
          setNotice({ kind: "failed", error: "forbidden" }, writeScope)
        },
        onFailed: (error, writeScope) => {
          setNotice({ kind: "failed", error }, writeScope)
        },
      },
    }).finally(() => {
      dispatch({ type: "finish-write" })
    })
  }

  return {
    pending,
    open: state.open,
    asked,
    askPinned,
    cancel,
    confirm,
    notice: state.noticeState?.notice ?? null,
    dismissNotice,
  }
}
