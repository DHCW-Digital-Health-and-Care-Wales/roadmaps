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
import { type AppErrorKind, toAppError } from "@/lib/errors"
import { localToday } from "@/lib/local-today"

import { cachedRoadmaps } from "../hooks/roadmap-queries"
import { patchQueryData } from "../hooks/use-publish-roadmap-changes"
import {
  type RoadmapWriteScope,
  useRoadmapWriteScope,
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
import { cachedChoiceLists, unlistedNames } from "./unlisted-names"
import { CURRENT_TEXT, useControllerSave } from "./use-controller-save"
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
 * written at once. Publishing sends the roadmap's pending edits with it, through the
 * pending-edit store as a publish of them goes, so a conflict opens its review (S5, S6);
 * unpublishing leaves them pending (S7). Once the roadmap and its items are not read
 * back after a write that landed, or its answer was lost, the app is held until a
 * Refresh reads them (DEF-015), any edits sent still pending; one that landed then
 * settles and says so. What its answer reads again and holds is the tenant it was made
 * in, and once that session or tenant is let go of it changes nothing the person held:
 * no changes settle, no notice shows and nothing is held (STY-142 S2, STY-149 S3).
 * Publishing can also set the roadmap's `Last updated` to today (STY-036 D10). It is
 * still allowed when the public would see no items, which the question then says, going
 * by `items`, the roadmap's items once read (STY-042 D3). Unavailable while a write of the
 * roadmap is under way, and while a conflict is still to decide.
 *
 * In API mode, standalone publishing of a saved shared-draft version (`2C2` `Publish now…`
 * and unpublished `"Publish roadmap"`) lives in `usePublishSnapshot` (STY-187 S6, D8);
 * this hook handles API-mode `"Unpublish roadmap"` via `useSetRoadmapPublished` and retains
 * its `ScratchSyncController.publishWithChanges` (`mode: "save-and-publish"`) branch for
 * `STY-217`'s atomic `"Save and publish"` shortcut (STY-186 D16, D18).
 */
export function usePublishedState(
  roadmap: Roadmap,
  items: readonly RoadmapItem[] | undefined,
  options: { readonly scratchPublishHeld: boolean },
): PublishedState {
  const store = usePendingChangesStore()
  const queryClient = useQueryClient()
  const startScope = useRoadmapWriteScope()
  const snapshot = usePendingChanges()
  const controller = useScratchSyncController(roadmap.id)
  const scratchSnapshot = useScratchSyncSnapshot(controller)
  const runControllerSave = useControllerSave(roadmap)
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
  const scratchBlocksPublish = publishing && options.scratchPublishHeld
  const pending =
    writing ||
    savingWithController ||
    scratchSnapshot?.phase === "saving" ||
    snapshot.publishing.has(roadmap.id)
  // Keep a confirmed dialog mounted until its outcome can take focus.
  if (open && !confirmed && (!roadmap.canPublish || scratchBlocksPublish)) {
    setOpen(false)
  }

  const writeViaRepository = async (
    publishingTarget: boolean,
    sent: RoadmapChanges | undefined,
    today: string | undefined,
    boundScope?: RoadmapWriteScope,
    target?: Roadmap,
  ) => {
    if (sent && !store.startPublish(roadmap.id)) return
    const kept = sent !== undefined
    const action = publishAction(roadmap)
    // The scope it is made in, for its answer, though the tab may move (STY-142 S2).
    const scope = boundScope ?? startScope()
    const lists = cachedChoiceLists(queryClient, scope.keys)
    /** Clears the in-flight publish slot without recording a store notice. */
    const clearPublish = () => {
      if (sent) store.finishPublish(roadmap.id, null)
    }
    const request = publishingTarget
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
      setResult = await setPublished(request, scope, target)
    } catch (error) {
      clearPublish()
      if (scope.letGo()) return
      setNotice({
        kind: "failed",
        published: publishingTarget,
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
        write: publishingTarget ? "published" : "unpublished",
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
          published: publishingTarget,
          withChanges: kept,
        }
        const settle = () => {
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

  const write = async (
    { publishing: publishingTarget }: PublishedStateQuestion,
    today: string | undefined,
  ) => {
    const now = store.getSnapshot().changes.get(roadmap.id)
    const sent = publishingTarget && countChanges(now) > 0 ? now : undefined
    if (
      controller !== null &&
      publishingTarget &&
      (sent !== undefined || today !== undefined)
    ) {
      if (sent && !store.startPublish(roadmap.id)) return
      setSavingWithController(true)
      const kept = sent !== undefined
      const action = publishAction(roadmap)
      const result = await runControllerSave({
        controller,
        mode: "save-and-publish",
        today,
        removeStoreOnNotFound: sent !== undefined,
        beforeReadBack: (scope) => {
          patchQueryData<readonly Roadmap[]>(
            queryClient,
            scope.keys.list(),
            (roadmaps) =>
              roadmaps.map((each) =>
                each.id === roadmap.id ? { ...each, published: true } : each,
              ),
          )
        },
        writeLabel: () => "published",
        onDeferredSettled: () => {
          setNotice({ kind: "set", published: true, withChanges: kept })
        },
      }).finally(() => {
        setSavingWithController(false)
      })

      let stored: PublishNotice | null = null
      let shown: PublishedStateOutcomeNotice | null = null
      switch (result.kind) {
        case "saved":
          shown = result.deferred
            ? null
            : { kind: "set", published: true, withChanges: kept }
          break
        case "already-saved": {
          if (result.mode === "save-and-publish") {
            shown = result.deferred
              ? null
              : { kind: "set", published: true, withChanges: kept }
            break
          }
          // An earlier uncertain `save-draft` committed the edits without publishing: release
          // the pending-changes slot and follow with standalone `POST …/publish`.
          if (sent) store.finishPublish(roadmap.id, null)
          if (!result.readBack) {
            void holdAfterWrite(
              result.scope.hold,
              {
                write: "published",
                reads: roadmapPageReads(roadmap.id),
                since: result.scope.since,
              },
              "lost",
              false,
            )
            return
          }
          const freshList = cachedRoadmaps(queryClient, result.scope.tenantSlug)
          const fresh = freshList?.find((each) => each.id === roadmap.id)
          if (freshList !== undefined && fresh === undefined) return
          if (fresh?.published) {
            setNotice({ kind: "changed" })
            return
          }
          await writeViaRepository(
            true,
            undefined,
            undefined,
            result.scope,
            fresh ?? roadmap,
          )
          return
        }
        case "refused":
          stored = {
            action,
            kind: "refused",
            conflicts: result.conflicts,
            removed: result.removed,
          }
          break
        case "not-listed":
          stored = { action, kind: "not-listed", unlisted: result.unlisted }
          break
        case "failed":
          shown = {
            kind: "failed",
            published: true,
            error: result.error,
            kept,
          }
          break
        case "unconfirmed":
        case "roadmap-not-found":
        case "handled-by-controller":
        case "let-go":
          break
      }
      if (sent) store.finishPublish(roadmap.id, stored)
      setNotice(shown)
      return
    }
    await writeViaRepository(publishingTarget, sent, today)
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
