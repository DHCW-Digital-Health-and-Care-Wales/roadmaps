import { useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { type AppErrorKind, toAppError } from "@/lib/errors"

import { patchQueryData } from "../hooks/use-publish-roadmap-changes"
import {
  type RoadmapWriteCall,
  type RoadmapWriteScope,
  useRoadmapWriteScope,
  useRoadmapWriteSettlement,
} from "../hooks/use-roadmap-write-scope"
import { holdAfterWrite } from "../write-hold/hold-after-write"
import { roadmapPageReads } from "../write-hold/read-back"
import { openConflicts } from "./conflicts"
import { countChanges, publishesNoItems } from "./pending-changes"
import {
  usePendingChanges,
  usePendingChangesStore,
} from "./pending-changes-context"
import type { PinnedDraftPublish } from "./pending-changes-store"
import type { PublishSnapshotActionOutcome } from "./scratch-sync-policy"
import {
  useScratchSyncController,
  useScratchSyncSnapshot,
} from "./use-scratch-sync"

/** Outcome notice for standalone API-mode snapshot publication (STY-187 S6, D8–D9). */
export type PublishSnapshotNotice =
  | { readonly kind: "published" }
  /** `409 roadmap.publication_conflict`: someone else changed what is published; refreshed. */
  | { readonly kind: "changed" }
  /** `409 roadmap.snapshot_unreadable`: the saved snapshot could not be read for publishing. */
  | { readonly kind: "snapshot-unreadable" }
  | { readonly kind: "failed"; readonly error: AppErrorKind }

interface PinnedTarget {
  readonly source: "unpublished" | "post-save"
  readonly snapshotId: string
  readonly expectedPublishedSnapshotId: string | null
}

/** What the standalone publish confirmation dialog asks, frozen once confirmed. */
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
  /** Whether `"Save to shared draft first…"` can open `2A1` right now. */
  readonly canSaveDraftFirst: boolean
}

export interface PublishSnapshotState {
  /** Whether standalone `"Publish roadmap"` on an unpublished roadmap can run right now. */
  readonly available: boolean
  /** Whether a snapshot publish (or competing Save) is under way. */
  readonly pending: boolean
  /** Whether the standalone confirmation dialog is open. */
  readonly open: boolean
  /** What the dialog asks, fixed while the write runs and the dialog closes. */
  readonly asked: PublishSnapshotQuestion | null
  /** Element that opened the dialog, for focus return after `"Save to shared draft first…"`. */
  readonly trigger: HTMLElement | null
  /** Opens confirmation to publish an unpublished roadmap's latest saved shared draft. */
  readonly askUnpublished: (from?: HTMLElement | null) => void
  /** Opens confirmation for a `POST …/save`-pinned snapshot (`2C2` `Publish now…`). */
  readonly askPinned: (
    pinned: PinnedDraftPublish,
    from?: HTMLElement | null,
  ) => void
  readonly cancel: () => void
  readonly confirm: () => void
  readonly notice: PublishSnapshotNotice | null
  readonly dismissNotice: () => void
}

/**
 * Standalone API-mode publication of a saved shared-draft version (`POST …/publish`,
 * STY-187 S6, D4, D8–D9, D13): shared by post-save `2C2` `Publish now…` and unpublished
 * `"Publish roadmap"` (`NotPublishedNotice` and stuck `More`).
 *
 * Routes exclusively through `ScratchSyncController.publishSnapshot` — never writes
 * private scratch, never calls `POST /tags`, never modifies `last_updated`, and never
 * touches Google Sheets' `usePublishedState`. Freezes `expectedPublishedSnapshotId` from
 * the pinning point so a co-lead publish in the meantime still trips `409`.
 */
export function usePublishSnapshot(
  roadmap: Roadmap,
  items: readonly RoadmapItem[] | undefined,
  options: { readonly scratchPublishHeld: boolean },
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
  const [trigger, setTrigger] = useState<HTMLElement | null>(null)
  const [noticeState, setNoticeState] = useState<{
    readonly notice: PublishSnapshotNotice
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
  const outcome = snapshot.notices.get(roadmap.id)
  const reviewing =
    outcome?.kind === "refused" &&
    openConflicts(outcome.conflicts, changes).length > 0
  const canSaveDraftFirst =
    privateEditCount > 0 &&
    roadmap.canEdit &&
    !options.scratchPublishHeld &&
    !reviewing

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
      canSaveDraftFirst,
    }
  }

  const asked: PublishSnapshotQuestion | null =
    confirmed ?? (target !== null ? buildQuestion(target) : null)

  // Keep a confirmed dialog mounted until its outcome can take focus.
  if (open && !confirmed && (!roadmap.canPublish || controller === null)) {
    setOpen(false)
  }

  const clearDraftPostSaveNotice = () => {
    const current = store.getSnapshot().notices.get(roadmap.id)
    if (current?.kind === "published" && current.action === "draft") {
      store.clearNotice(roadmap.id)
    }
  }

  const write = async (question: PublishSnapshotQuestion) => {
    if (controller === null) return
    const scope = startScope()
    const settle = async (
      result: PublishSnapshotActionOutcome | null,
      error: Error | null,
    ): Promise<{ readonly readBack: boolean; readonly letGo: boolean }> => {
      const call: RoadmapWriteCall = { scope, readBack: false }
      await settleWrite(result, error, call)
      return { readBack: call.readBack, letGo: scope.letGo() }
    }

    let result: PublishSnapshotActionOutcome
    try {
      result = await controller.publishSnapshot(roadmap, {
        snapshotId: question.snapshotId,
        expectedPublishedSnapshotId: question.expectedPublishedSnapshotId,
      })
    } catch (caught) {
      const appError = toAppError(caught)
      if (!scope.letGo() && appError.kind !== "unauthenticated") {
        await settle(null, appError)
      }
      if (scope.letGo() || appError.kind === "unauthenticated") return
      if (appError.kind === "forbidden") {
        clearDraftPostSaveNotice()
      }
      setNoticeState({
        notice: { kind: "failed", error: appError.kind },
        scope,
      })
      return
    }

    if (scope.letGo()) return

    switch (result.status) {
      case "published": {
        clearDraftPostSaveNotice()
        patchQueryData<readonly Roadmap[]>(
          queryClient,
          scope.keys.list(),
          (roadmaps) =>
            roadmaps.map((each) =>
              each.id === roadmap.id ? result.roadmap : each,
            ),
        )
        const { readBack, letGo } = await settle(result, null)
        if (letGo) return
        const holding = holdAfterWrite(
          scope.hold,
          {
            write: "published",
            reads: roadmapPageReads(roadmap.id),
            since: scope.since,
          },
          "landed",
          readBack,
        )
        if (!holding) {
          setNoticeState({ notice: { kind: "published" }, scope })
          return
        }
        void holding.then(() => {
          if (scope.letGo()) return
          setNoticeState({ notice: { kind: "published" }, scope })
        })
        return
      }
      case "changed": {
        clearDraftPostSaveNotice()
        patchQueryData<readonly Roadmap[]>(
          queryClient,
          scope.keys.list(),
          (roadmaps) =>
            roadmaps.map((each) =>
              each.id === roadmap.id ? result.roadmap : each,
            ),
        )
        const { letGo } = await settle(result, null)
        if (letGo) return
        setNoticeState({ notice: { kind: "changed" }, scope })
        return
      }
      case "snapshot-unreadable": {
        clearDraftPostSaveNotice()
        const { letGo } = await settle(result, null)
        if (letGo) return
        setNoticeState({ notice: { kind: "snapshot-unreadable" }, scope })
        return
      }
      case "unconfirmed": {
        clearDraftPostSaveNotice()
        const { readBack, letGo } = await settle(result, null)
        if (letGo) return
        void holdAfterWrite(
          scope.hold,
          {
            write: "published",
            reads: roadmapPageReads(roadmap.id),
            since: scope.since,
          },
          "lost",
          readBack,
        )
        return
      }
      case "roadmap-not-found": {
        clearDraftPostSaveNotice()
        const { letGo } = await settle(result, null)
        if (letGo) return
        store.removeRoadmap(roadmap.id)
        return
      }
      case "blocked":
      case "let-go":
        return
    }
  }

  const latestSnapshotId = roadmap.draftStatus?.latestSnapshotId
  const available =
    !pending &&
    roadmap.canPublish &&
    controller !== null &&
    latestSnapshotId !== undefined

  return {
    available,
    pending,
    open,
    asked,
    trigger,
    askUnpublished: (from) => {
      if (
        pending ||
        roadmap.published ||
        !roadmap.canPublish ||
        controller === null ||
        latestSnapshotId === undefined
      ) {
        return
      }
      setTarget({
        source: "unpublished",
        snapshotId: latestSnapshotId,
        expectedPublishedSnapshotId: null,
      })
      setConfirmed(null)
      setTrigger(from ?? null)
      setOpen(true)
    },
    askPinned: (pinned, from) => {
      if (pending || !roadmap.canPublish || controller === null) return
      setTarget({
        source: "post-save",
        snapshotId: pinned.snapshotId,
        expectedPublishedSnapshotId: pinned.expectedPublishedSnapshotId,
      })
      setConfirmed(null)
      setTrigger(from ?? null)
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
