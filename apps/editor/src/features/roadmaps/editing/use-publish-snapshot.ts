import { useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import {
  useRoadmapWriteScope,
  useRoadmapWriteSettlement,
} from "../hooks/use-roadmap-write-scope"
import { countChanges, publishesNoItems } from "./pending-changes"
import {
  usePendingChanges,
  usePendingChangesStore,
} from "./pending-changes-context"
import { type PinnedDraftPublish } from "./pending-changes-store"
import { usePublicationNotice } from "./use-publication-notice"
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
  const { scopeChanged, notice, setNotice, dismissNotice } =
    usePublicationNotice<PublishSnapshotOutcome>(
      controller,
      scratchSnapshot?.generation ?? 0,
      (item) => item.kind === "failed" && item.error === "forbidden",
    )

  if (
    open &&
    !confirmed &&
    (scopeChanged || !roadmap.canPublish || controller === null)
  ) {
    setOpen(false)
  }
  const pending =
    writing ||
    scratchSnapshot?.phase === "saving" ||
    snapshot.publishing.has(roadmap.id)
  const latestId = roadmap.draftStatus?.latestSnapshotId
  const draftMovedAhead =
    latestId !== undefined && latestId !== target?.snapshotId
  const asked =
    confirmed ??
    (target && {
      ...target,
      draftMovedAhead,
      noItems:
        !draftMovedAhead &&
        items !== undefined &&
        publishesNoItems(items, undefined),
      privateEditCount: countChanges(snapshot.changes.get(roadmap.id)),
    })

  const askPinned = (pinned: PinnedDraftPublish) => {
    if (pending || !roadmap.canPublish || controller === null) return
    setTarget({
      snapshotId: pinned.snapshotId,
      expectedPublishedSnapshotId: pinned.expectedPublishedSnapshotId,
    })
    setConfirmed(null)
    setOpen(true)
  }

  const cancel = () => {
    if (!pending) setOpen(false)
  }

  const confirm = () => {
    if (
      !open ||
      pending ||
      !asked ||
      !roadmap.canPublish ||
      controller === null
    ) {
      return
    }
    const scope = startScope()
    dismissNotice()
    setConfirmed(asked)
    setWriting(true)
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
      setWriting(false)
      setOpen(false)
    })
  }

  return {
    pending,
    open,
    asked,
    askPinned,
    cancel,
    confirm,
    notice,
    dismissNotice,
  }
}
