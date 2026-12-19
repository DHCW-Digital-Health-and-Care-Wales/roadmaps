import { useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { applyPublicationUpdate } from "@/domain/roadmap/roadmap-snapshot"
import { toAppError } from "@/lib/errors"

import { patchQueryData } from "../hooks/use-publish-roadmap-changes"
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
import type { PublishSnapshotOutcome } from "./publish-snapshot-notice"
import type { PublishSnapshotActionOutcome } from "./scratch-sync-policy"
import { createPublicationSettler } from "./settle-publication-write"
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

  const [open, setOpen] = useState(false)
  const [writing, setWriting] = useState(false)
  const [target, setTarget] = useState<PinnedTarget | null>(null)
  const [confirmed, setConfirmed] = useState<PublishSnapshotQuestion | null>(
    null,
  )
  const [noticeState, setNoticeState] = useState<{
    readonly notice: PublishSnapshotOutcome
    readonly scope: RoadmapWriteScope
  } | null>(null)

  const generation = scratchSnapshot?.generation ?? 0
  const [seenScope, setSeenScope] = useState({ controller, generation })
  if (
    seenScope.controller !== controller ||
    seenScope.generation !== generation
  ) {
    setSeenScope({ controller, generation })
    // Clear stale notices across controller resets/let-go, keeping a same-session 403
    // publish refusal visible when its access recheck subsequently removes edit rights.
    if (
      noticeState !== null &&
      (noticeState.notice.kind !== "failed" ||
        noticeState.notice.error !== "forbidden" ||
        noticeState.scope.letGo())
    ) {
      setNoticeState(null)
    }
    if (open && !confirmed) setOpen(false)
  }

  // React Compiler keeps this stable so a confirmation's dwell does not restart.
  const dismissNotice = () => {
    setNoticeState(null)
  }

  const changes = snapshot.changes.get(roadmap.id)
  const privateEditCount = countChanges(changes)

  const pending =
    writing ||
    scratchSnapshot?.phase === "saving" ||
    snapshot.publishing.has(roadmap.id)

  const buildQuestion = (pinned: PinnedTarget): PublishSnapshotQuestion => {
    const latestSnapshotId = roadmap.draftStatus?.latestSnapshotId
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

  const asked: PublishSnapshotQuestion | null =
    confirmed ?? (target !== null ? buildQuestion(target) : null)

  // Keep a confirmed dialog mounted until its outcome can take focus.
  if (open && !confirmed && (!roadmap.canPublish || controller === null)) {
    setOpen(false)
  }

  const write = (question: PublishSnapshotQuestion): Promise<void> => {
    if (controller === null) return Promise.resolve()
    const scope = startScope()
    const settler = createPublicationSettler<PublishSnapshotActionOutcome>({
      queryClient,
      roadmapId: roadmap.id,
      writeKind: "published",
      scope,
      settleWrite,
    })
    const replaceListed = (fresh: Roadmap, replayed: boolean) => {
      patchQueryData<readonly Roadmap[]>(
        queryClient,
        scope.keys.list(),
        (roadmaps) => applyPublicationUpdate(roadmaps, fresh, { replayed }),
      )
    }

    return controller
      .publishSnapshot(roadmap, {
        snapshotId: question.snapshotId,
        expectedPublishedSnapshotId: question.expectedPublishedSnapshotId,
      })
      .then(
        (result) => {
          if (
            scope.letGo() ||
            result.status === "blocked" ||
            result.status === "let-go"
          ) {
            return
          }
          // Clear any prior `2C2` post-save notice before settling this standalone publish so
          // it never stacks beside `PublishSnapshotNotice` or stays stale under a `WriteHold`.
          store.clearDraftNotice(roadmap.id)

          switch (result.status) {
            case "published":
              replaceListed(result.roadmap, result.replayed)
              return settler
                .settleLanded(result, (reconciled) => {
                  if (
                    reconciled === undefined ||
                    reconciled.draftStatus?.publication?.snapshotId ===
                      question.snapshotId
                  ) {
                    setNoticeState({ notice: { kind: "published" }, scope })
                  }
                })
                .then(() => undefined)
            case "changed":
              replaceListed(result.roadmap, false)
              return settler.settle(result, null).then(({ letGo }) => {
                if (letGo) return
                setNoticeState({ notice: { kind: "changed" }, scope })
              })
            case "snapshot-unreadable":
              return settler.settle(result, null).then(({ letGo }) => {
                if (letGo) return
                setNoticeState({
                  notice: { kind: "snapshot-unreadable" },
                  scope,
                })
              })
            case "unconfirmed":
              return settler.settleUnconfirmed(result).then(() => undefined)
            case "roadmap-not-found":
              return settler
                .settleNotFound(result, () => {
                  store.removeRoadmap(roadmap.id)
                })
                .then(() => undefined)
          }
        },
        (caught: unknown) => {
          const appError = toAppError(caught)
          if (scope.letGo() || appError.kind === "unauthenticated") return
          return settler
            .settleFailure(appError, {
              onForbidden: () => {
                store.clearDraftNotice(roadmap.id)
                setNoticeState({
                  notice: { kind: "failed", error: appError.kind },
                  scope,
                })
              },
              onFailed: (error) => {
                setNoticeState({
                  notice: { kind: "failed", error: error.kind },
                  scope,
                })
              },
            })
            .then(() => undefined)
        },
      )
  }

  return {
    pending,
    open,
    asked,
    askPinned: (pinned) => {
      if (pending || !roadmap.canPublish || controller === null) return
      setTarget({
        snapshotId: pinned.snapshotId,
        expectedPublishedSnapshotId: pinned.expectedPublishedSnapshotId,
      })
      setConfirmed(null)
      setOpen(true)
    },
    cancel: () => {
      if (!pending) setOpen(false)
    },
    confirm: () => {
      if (!open || pending || !asked || !roadmap.canPublish || !controller) {
        return
      }
      setNoticeState(null)
      setConfirmed(asked)
      setWriting(true)
      void write(asked).finally(() => {
        setWriting(false)
        setOpen(false)
      })
    },
    notice: noticeState?.notice ?? null,
    dismissNotice,
  }
}
