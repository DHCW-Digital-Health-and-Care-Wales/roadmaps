import { useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import type { PublishProblem } from "@/domain/roadmap/published-state"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import {
  markedUpdated,
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import { toAppError, type AppErrorKind } from "@/lib/errors"
import { localToday } from "@/lib/local-today"

import {
  patchQueryData,
  readBefore,
  showCurrentText,
} from "../hooks/use-publish-roadmap-changes"
import {
  type RoadmapWriteCall,
  useRoadmapWriteScope,
  useRoadmapWriteSettlement,
} from "../hooks/use-roadmap-write-scope"
import { useSetRoadmapPublished } from "../hooks/use-set-roadmap-published"
import { holdAfterWrite, writeAnswer } from "../write-hold/hold-after-write"
import { roadmapPageReads } from "../write-hold/read-back"
import { discardItems, openConflicts } from "./conflicts"
import {
  countChanges,
  publishesNoItems,
  settleReadBack,
} from "./pending-changes"
import {
  usePendingChanges,
  usePendingChangesStore,
} from "./pending-changes-context"
import { publishAction, type PublishNotice } from "./pending-changes-store"
import type { ScratchSyncController } from "./scratch-sync-controller"
import type { SaveActionOutcome } from "./scratch-sync-policy"
import { cachedChoiceLists, unlistedNames } from "./unlisted-names"
import { CURRENT_TEXT } from "./use-publish"
import {
  useScratchSyncController,
  useScratchSyncSnapshot,
} from "./use-scratch-sync"

/** What the last publish or unpublish of the roadmap came to, as its page says it. */
export type PublishedStateOutcomeNotice =
  | { kind: "set"; published: boolean; withChanges: boolean }
  /** Nothing was written: the roadmap changed since it was shown. */
  | { kind: "changed" }
  /** Publishing was refused, as the public site's sync would fail (S4). */
  | { kind: "unpublishable"; problems: PublishProblem[]; kept: boolean }
  | { kind: "failed"; published: boolean; error: AppErrorKind; kept: boolean }

/** What the action asks, as its dialog says it. */
interface PublishedStateQuestion {
  /** Publish, the roadmap not being published, or unpublish. */
  publishing: boolean
  /** The pending changes: they go with a publish, or stay with an unpublish. */
  changes: RoadmapChanges
  /**
   * Whether a publish leaves the public site none of the roadmap's items to show
   * (STY-042 S3): never while its items are not read.
   */
  noItems: boolean
}

export interface PublishedState {
  /** What the action now offers: publish, the roadmap not being published. */
  publishing: boolean
  /** Whether the action can be chosen now. */
  available: boolean
  /**
   * Whether the dialog offers "Mark as updated today" (STY-036 D10): when publishing,
   * unless a date is pending, which is published instead (S7), as `asked` has it.
   */
  offersMarkUpdated: boolean
  /** Whether it is ticked: unticked each time the dialog opens. */
  markUpdated: boolean
  setMarkUpdated: (checked: boolean) => void
  /** Whether a write is under way. */
  pending: boolean
  /** Whether the dialog asking is open. */
  open: boolean
  /**
   * What the dialog asks. Whether it publishes is fixed when it opens, though the
   * roadmap's state flips under it. What goes with it follows the pending changes, as a
   * read that lands while it is open can drop one, until it is confirmed: the whole
   * question is then kept while the write runs and the dialog closes.
   */
  asked: PublishedStateQuestion
  ask: () => void
  cancel: () => void
  confirm: () => void
  notice: PublishedStateOutcomeNotice | null
  dismissNotice: () => void
}

/**
 * Publishing or unpublishing a roadmap from its page (STY-035): asked first, then
 * written at once. In API mode, publishing with pending edits or `Last updated` marked
 * today routes exclusively through `ScratchSyncController.publishWithChanges` (STY-186
 * D16, D18); standalone publish (without edits or `today`) and unpublish stay on
 * `useSetRoadmapPublished`.
 */
export function usePublishedState(
  roadmap: Roadmap,
  items: readonly RoadmapItem[] | undefined,
): PublishedState {
  const store = usePendingChangesStore()
  const queryClient = useQueryClient()
  const startScope = useRoadmapWriteScope()
  const settleWrite = useRoadmapWriteSettlement(roadmap.id)
  const snapshot = usePendingChanges()
  const controller = useScratchSyncController(roadmap.id)
  const scratchSnapshot = useScratchSyncSnapshot(controller)
  const { setPublished, writing } = useSetRoadmapPublished(roadmap, {
    currentText: CURRENT_TEXT,
  })
  const [open, setOpen] = useState(false)
  const [askedPublishing, setAskedPublishing] = useState<boolean | null>(null)
  const [confirmed, setConfirmed] = useState<PublishedStateQuestion | null>(
    null,
  )
  const [markUpdated, setMarkUpdated] = useState(false)
  const [savingWithController, setSavingWithController] = useState(false)
  const [notice, setNotice] = useState<PublishedStateOutcomeNotice | null>(null)
  // React Compiler keeps this stable so a confirmation's dwell does not restart.
  const dismissNotice = () => {
    setNotice(null)
  }

  const publishing = !roadmap.published
  const changes = snapshot.changes.get(roadmap.id)
  const asksToPublish = askedPublishing ?? publishing
  const asked: PublishedStateQuestion = confirmed ?? {
    publishing: asksToPublish,
    changes: changes ?? NO_CHANGES,
    noItems:
      asksToPublish && items !== undefined && publishesNoItems(items, changes),
  }
  const outcome = snapshot.notices.get(roadmap.id)
  const reviewing =
    outcome?.kind === "refused" &&
    openConflicts(outcome.conflicts, changes).length > 0
  const scratchBlocksPublish =
    publishing &&
    scratchSnapshot !== null &&
    (scratchSnapshot.editingHeld ||
      (scratchSnapshot.phase === "idle" && roadmap.canEdit) ||
      scratchSnapshot.phase === "sync-failed" ||
      scratchSnapshot.phase === "sync-invalid" ||
      scratchSnapshot.phase === "discarding")
  const pending =
    writing ||
    savingWithController ||
    scratchSnapshot?.phase === "saving" ||
    snapshot.publishing.has(roadmap.id)
  // Keep a confirmed dialog mounted until its outcome can take focus.
  if (open && !confirmed && !roadmap.canPublish) setOpen(false)

  const writeViaController = async (
    activeController: ScratchSyncController,
    sent: RoadmapChanges | undefined,
    today: string | undefined,
  ) => {
    if (sent && !store.startPublish(roadmap.id)) return
    setSavingWithController(true)
    const kept = sent !== undefined
    const action = publishAction(roadmap)
    const scope = startScope()
    const lists = cachedChoiceLists(queryClient, scope.keys)
    const before = readBefore(queryClient, scope.keys, roadmap.id)
    const clearPublish = () => {
      if (sent) store.finishPublish(roadmap.id, null)
    }
    const markRoadmapPublished = () => {
      patchQueryData<readonly Roadmap[]>(
        queryClient,
        scope.keys.list(),
        (roadmaps) =>
          roadmaps.map((each) =>
            each.id === roadmap.id ? { ...each, published: true } : each,
          ),
      )
    }
    const saved: { held: Promise<void> | null } = { held: null }
    let result: SaveActionOutcome

    try {
      result = await activeController.publishWithChanges({
        today,
        afterSaved: async () => {
          if (scope.letGo()) return { settleNow: false }
          markRoadmapPublished()
          const call: RoadmapWriteCall = { scope, readBack: false }
          await settleWrite(null, null, call)
          if (scope.letGo()) return { settleNow: false }
          saved.held = holdAfterWrite(
            scope.hold,
            {
              write: "published",
              reads: roadmapPageReads(roadmap.id),
              since: scope.since,
            },
            "landed",
            call.readBack,
          )
          if (saved.held) return { settleNow: false }
          return {
            settleNow: true,
            items: queryClient.getQueryData(scope.keys.items(roadmap.id)),
          }
        },
      })
    } catch (error) {
      const appError = toAppError(error)
      if (!scope.letGo() && appError.kind !== "unauthenticated") {
        await settleWrite(null, appError, { scope, readBack: false })
      }
      clearPublish()
      if (scope.letGo()) return
      const phaseAfter = activeController.getSnapshot().phase
      const handledByController =
        appError.kind === "forbidden" ||
        appError.kind === "unauthenticated" ||
        phaseAfter === "sync-failed"
      setNotice(
        handledByController
          ? null
          : {
              kind: "failed",
              published: true,
              error: appError.kind,
              kept,
            },
      )
      return
    } finally {
      setSavingWithController(false)
    }

    if (scope.letGo()) {
      clearPublish()
      return
    }

    let stored: PublishNotice | null = null
    let shown: PublishedStateOutcomeNotice | null = null
    switch (result.status) {
      case "saved": {
        const set: PublishedStateOutcomeNotice = {
          kind: "set",
          published: true,
          withChanges: kept,
        }
        if (!saved.held) {
          shown = set
          break
        }
        void saved.held.then(() => {
          if (scope.letGo()) return
          if (sent) {
            store.update(
              roadmap.id,
              (latest) =>
                settleReadBack(
                  latest,
                  sent,
                  queryClient.getQueryData(scope.keys.items(roadmap.id)),
                ),
              { source: "reconcile" },
            )
          }
          setNotice(set)
        })
        break
      }
      case "already-saved": {
        markRoadmapPublished()
        const call: RoadmapWriteCall = { scope, readBack: false }
        await settleWrite(result, null, call)
        if (scope.letGo()) {
          clearPublish()
          return
        }
        const set: PublishedStateOutcomeNotice = {
          kind: "set",
          published: true,
          withChanges: kept,
        }
        const holding = holdAfterWrite(
          scope.hold,
          {
            write: "published",
            reads: roadmapPageReads(roadmap.id),
            since: scope.since,
          },
          "landed",
          call.readBack,
        )
        if (!holding) {
          shown = set
          break
        }
        void holding.then(() => {
          if (scope.letGo()) return
          setNotice(set)
        })
        break
      }
      case "unconfirmed": {
        const call: RoadmapWriteCall = { scope, readBack: false }
        await settleWrite(result, null, call)
        if (scope.letGo()) {
          clearPublish()
          return
        }
        void holdAfterWrite(
          scope.hold,
          {
            write: "published",
            reads: roadmapPageReads(roadmap.id),
            since: scope.since,
          },
          "lost",
          call.readBack,
        )
        break
      }
      case "refused": {
        showCurrentText(queryClient, {
          keys: scope.keys,
          roadmapId: roadmap.id,
          conflicts: result.conflicts,
          currentText: CURRENT_TEXT,
          before,
        })
        const call: RoadmapWriteCall = { scope, readBack: false }
        await settleWrite(result, null, call)
        if (scope.letGo()) {
          clearPublish()
          return
        }
        store.update(
          roadmap.id,
          (later) => discardItems(later, result.missingItems),
          { source: "reconcile" },
        )
        stored = {
          action,
          kind: "refused",
          conflicts: result.conflicts,
          removed: result.missingItems.map(({ item, position }) => ({
            item,
            position,
          })),
        }
        break
      }
      case "not-listed": {
        const call: RoadmapWriteCall = { scope, readBack: false }
        await settleWrite(result, null, call)
        if (scope.letGo()) {
          clearPublish()
          return
        }
        stored = {
          action,
          kind: "not-listed",
          unlisted: unlistedNames(result.unlisted, lists),
        }
        break
      }
      case "roadmap-not-found": {
        const call: RoadmapWriteCall = { scope, readBack: false }
        await settleWrite(result, null, call)
        if (scope.letGo()) {
          clearPublish()
          return
        }
        if (sent) store.removeRoadmap(roadmap.id)
        break
      }
      case "version-conflict":
      case "unreadable":
      case "invalid":
      case "blocked":
      case "let-go":
        break
    }
    if (sent) store.finishPublish(roadmap.id, stored)
    setNotice(shown)
  }

  const write = async (
    { publishing }: PublishedStateQuestion,
    today: string | undefined,
  ) => {
    const now = store.getSnapshot().changes.get(roadmap.id)
    const sent = publishing && countChanges(now) > 0 ? now : undefined
    if (
      controller !== null &&
      publishing &&
      (sent !== undefined || today !== undefined)
    ) {
      await writeViaController(controller, sent, today)
      return
    }
    if (sent && !store.startPublish(roadmap.id)) return
    const kept = sent !== undefined
    const action = publishAction(roadmap)
    // The scope it is made in, for its answer, though the tab may move (STY-142 S2).
    const scope = startScope()
    const lists = cachedChoiceLists(queryClient, scope.keys)
    /** Clears the in-flight publish slot without recording a store notice. */
    const clearPublish = () => {
      if (sent) store.finishPublish(roadmap.id, null)
    }
    const request = publishing
      ? {
          published: true as const,
          changes:
            today === undefined
              ? sent
              : markedUpdated(sent ?? NO_CHANGES, today),
        }
      : { published: false as const }
    let setResult: Awaited<ReturnType<typeof setPublished>>
    try {
      setResult = await setPublished(request, scope)
    } catch (error) {
      clearPublish()
      if (scope.letGo()) return
      setNotice({
        kind: "failed",
        published: publishing,
        error: toAppError(error).kind,
        kept,
      })
      return
    }
    const { outcome: result, readBack } = setResult
    if (scope.letGo()) {
      clearPublish()
      return
    }
    const holding = holdAfterWrite(
      scope.hold,
      {
        write: publishing ? "published" : "unpublished",
        reads: roadmapPageReads(roadmap.id),
        since: scope.since,
      },
      writeAnswer(result.status, "set"),
      readBack,
    )
    let stored: PublishNotice | null = null
    let shown: PublishedStateOutcomeNotice | null = null
    switch (result.status) {
      case "set": {
        const set: PublishedStateOutcomeNotice = {
          kind: "set",
          published: publishing,
          withChanges: kept,
        }
        const settle = () => {
          if (sent) {
            store.update(
              roadmap.id,
              (changes) =>
                settleReadBack(
                  changes,
                  sent,
                  queryClient.getQueryData(scope.keys.items(roadmap.id)),
                ),
              { source: "reconcile" },
            )
          }
        }
        if (!holding) {
          settle()
          shown = set
          break
        }
        void holding.then(() => {
          if (scope.letGo()) return
          settle()
          setNotice(set)
        })
        break
      }
      case "unconfirmed":
        // Held above, by `holdAfterWrite` (DEF-015).
        break
      case "refused":
        store.update(
          roadmap.id,
          (later) => discardItems(later, result.missingItems),
          { source: "reconcile" },
        )
        stored = {
          action,
          kind: "refused",
          conflicts: result.conflicts,
          removed: result.missingItems.map(({ item, position }) => ({
            item,
            position,
          })),
        }
        break
      case "not-listed":
        // Only edits sent can name a choice, kept pending as a publish of them keeps them.
        stored = {
          action,
          kind: "not-listed",
          unlisted: unlistedNames(result.unlisted, lists),
        }
        break
      case "roadmap-not-found":
        // Its page says so in place of the roadmap, as a publish of its edits does.
        if (sent) store.removeRoadmap(roadmap.id)
        break
      case "changed":
        shown = { kind: "changed" }
        break
      case "unpublishable":
        shown = { kind: "unpublishable", problems: result.problems, kept }
        break
    }
    if (sent) store.finishPublish(roadmap.id, stored)
    setNotice(shown)
  }

  return {
    publishing,
    available: !pending && !reviewing && !scratchBlocksPublish,
    offersMarkUpdated: asked.publishing && !asked.changes.roadmap.lastUpdated,
    markUpdated,
    setMarkUpdated,
    pending,
    open,
    asked,
    ask: () => {
      setAskedPublishing(publishing)
      setConfirmed(null)
      setMarkUpdated(false)
      setOpen(true)
    },
    cancel: () => {
      if (!pending) setOpen(false)
    },
    confirm: () => {
      if (!open || pending || !roadmap.canPublish) return
      setNotice(null)
      setConfirmed(asked)
      const today = asked.publishing && markUpdated ? localToday() : undefined
      void write(asked, today).finally(() => {
        setOpen(false)
      })
    },
    notice,
    dismissNotice,
  }
}
